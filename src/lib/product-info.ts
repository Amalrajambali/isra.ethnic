import { timingSafeEqual } from "node:crypto";

// Prices and product names live in Redis hashes (post id -> value), set from /admin or by the AI namer.
// Hidden posts (greetings, announcements) are a Redis set of post ids.
// Vercel's Upstash integration sets KV_REST_API_*; a direct Upstash database sets UPSTASH_REDIS_REST_*.
const PRICES_KEY = "isra:prices";
const NAMES_KEY = "isra:names";
const HIDDEN_KEY = "isra:hidden";
// Pinned posts: post id -> pin time (ms). They go first in Latest Collection, most recently pinned first.
const PINNED_KEY = "isra:pinned";

export type ProductInfo = {
  prices: Record<string, string>;
  names: Record<string, string>;
  hidden: Set<string>;
  pinned: Record<string, number>;
};

function getRedisConfig() {
  const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
  return url && token ? { url, token } : null;
}

export async function redis<T>(command: string[]): Promise<T> {
  const config = getRedisConfig();
  if (!config) throw new Error("Price storage is not configured (KV_REST_API_URL / KV_REST_API_TOKEN)");

  const response = await fetch(config.url, {
    method: "POST",
    headers: { Authorization: `Bearer ${config.token}` },
    body: JSON.stringify(command),
    cache: "no-store",
  });
  const body = await response.json().catch(() => null);
  if (!response.ok || body?.error) throw new Error(body?.error || `Redis request failed: ${response.status}`);
  return body.result as T;
}

async function getHash(key: string) {
  const flat = await redis<string[]>(["HGETALL", key]);
  const values: Record<string, string> = {};
  for (let index = 0; index < flat.length; index += 2) values[flat[index]] = flat[index + 1];
  return values;
}

async function setField(key: string, id: string, value: string | null) {
  if (value) await redis(["HSET", key, id, value]);
  else await redis(["HDEL", key, id]);
}

export async function getProductInfo(): Promise<ProductInfo> {
  const [prices, names, hidden, pinned] = await Promise.all([
    getHash(PRICES_KEY),
    getHash(NAMES_KEY),
    redis<string[]>(["SMEMBERS", HIDDEN_KEY]),
    getHash(PINNED_KEY),
  ]);
  return {
    prices,
    names,
    hidden: new Set(hidden),
    pinned: Object.fromEntries(Object.entries(pinned).map(([id, time]) => [id, Number(time) || 0])),
  };
}

// The website must keep working when storage is down or not set up yet, just without prices and names.
export async function getProductInfoSafe(): Promise<ProductInfo> {
  try {
    return await getProductInfo();
  } catch (error) {
    console.error("Price storage error:", error instanceof Error ? error.message : error);
    return { prices: {}, names: {}, hidden: new Set(), pinned: {} };
  }
}

// Counts AI calls per day across all server instances; returns false once today's limit is used up.
export async function takeDailyAiQuota(limit: number) {
  const key = `isra:ai-calls:${new Date().toISOString().slice(0, 10)}`;
  const count = await redis<number>(["INCR", key]);
  if (count === 1) await redis(["EXPIRE", key, String(2 * 24 * 60 * 60)]);
  return count <= limit;
}

export const setPrice = (id: string, price: string | null) => setField(PRICES_KEY, id, price);
export const setName = (id: string, name: string | null) => setField(NAMES_KEY, id, name);
export const setHidden = (id: string, hidden: boolean) => redis([hidden ? "SADD" : "SREM", HIDDEN_KEY, id]);
export const setPinned = (id: string, pinned: boolean) => setField(PINNED_KEY, id, pinned ? String(Date.now()) : null);

// Pinned posts first (most recently pinned on top), then the rest in their original (newest-first) order.
export function pinnedFirst<T extends { id: string }>(items: T[], pinned: Record<string, number>) {
  return items
    .map((item, index) => ({ item, index, pin: pinned[item.id] || 0 }))
    .sort((a, b) => b.pin - a.pin || a.index - b.index)
    .map(({ item }) => item);
}

// AI names only fill an empty slot (HSETNX), so a name typed in /admin is never overwritten.
export const setAiName = (id: string, name: string) => redis(["HSETNX", NAMES_KEY, id, name]);

export function isAdminRequest(request: Request) {
  const expected = process.env.ADMIN_PASSWORD;
  const given = request.headers.get("x-admin-password");
  if (!expected || !given) return false;

  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}
