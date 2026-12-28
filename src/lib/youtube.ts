import { createHmac, timingSafeEqual } from "node:crypto";
import { getCaption, getRecentReels, type InstagramReel } from "@/lib/instagram";
import { redis } from "@/lib/product-info";

// Instagram reels are copied to YouTube as Shorts. State lives in Redis:
//   refresh token  - saved once when the admin connects YouTube in /admin
//   since          - when YouTube was first connected; only reels posted after this are uploaded,
//                    so connecting doesn't flood the channel with every old reel
//   posted         - reel id -> YouTube video id, so a reel is never uploaded twice
const TOKEN_KEY = "isra:youtube:refresh-token";
const CHANNEL_KEY = "isra:youtube:channel";
const SINCE_KEY = "isra:youtube:since";
const POSTED_KEY = "isra:youtube:posted";
const ATTEMPTS_KEY = "isra:youtube:attempts";
const LOG_KEY = "isra:youtube:log";
// reel id -> JSON ReviewEntry: uploads go up private and wait here for YouTube's own copyright scan.
const REVIEW_KEY = "isra:youtube:review";
const LAST_RUN_KEY = "isra:youtube:last-run";
const LOCK_PREFIX = "isra:youtube:lock:";
const GLOBAL_SYNC_LOCK = "isra:youtube:sync-lock";

// Off until Google approves the API audit: uploads then stay private. Turning it on also makes
// "Connect YouTube" ask for the extra permission needed to change a video, so reconnect afterwards.
const isPublishEnabled = () => process.env.YOUTUBE_AUTO_PUBLISH?.trim().toLowerCase() === "true";

const getScopes = () => [
  "https://www.googleapis.com/auth/youtube.upload",
  "https://www.googleapis.com/auth/youtube.readonly",
  ...(isPublishEnabled() ? ["https://www.googleapis.com/auth/youtube.force-ssl"] : []),
];
// Time YouTube gets to scan a private upload. Under 24h because the daily cron can run up to an hour early.
const REVIEW_WAIT_MS = 20 * 60 * 60 * 1000;
// Keeps a backlog from going public all at once.
const MAX_PUBLISH_PER_RUN = 2;
const MAX_ATTEMPTS = 3;
const STATE_MAX_AGE_MS = 15 * 60 * 1000;
const TITLE_LIMIT = 100;
const DESCRIPTION_LIMIT = 4500;
// Category 26 = "Howto & Style", which is where fashion content lives on YouTube.
const CATEGORY_ID = "26";

export type UploadLogEntry = { reelId: string; videoId: string; title: string; permalink: string; at: string };
export type ReviewEntry = UploadLogEntry & {
  // waiting: private, not published yet; blocked: YouTube blocked or rejected it;
  // stuck: YouTube repeatedly refused to make it public; public: done
  state: "waiting" | "blocked" | "stuck" | "public";
  reason?: string;
  attempts?: number;
};
export type SyncResult = {
  at: string;
  published?: UploadLogEntry[];
  uploaded: UploadLogEntry[];
  failed: { reelId: string; error: string }[];
  skipped: { reelId: string; reason: string }[];
  message?: string;
};

function getClient() {
  const clientId = process.env.YOUTUBE_CLIENT_ID?.trim();
  const clientSecret = process.env.YOUTUBE_CLIENT_SECRET?.trim();
  return clientId && clientSecret ? { clientId, clientSecret } : null;
}

export const isYouTubeConfigured = () => Boolean(getClient());

function requireClient() {
  const client = getClient();
  if (!client) throw new Error("YOUTUBE_CLIENT_ID / YOUTUBE_CLIENT_SECRET are not set");
  return client;
}

// SITE_URL pins the address (e.g. https://israethnic.com) so the Google redirect URI is the same
// whether the request came through the custom domain or the *.vercel.app one.
export const getSiteOrigin = (request: Request) =>
  process.env.SITE_URL?.trim().replace(/\/+$/, "") || new URL(request.url).origin;

export const getRedirectUri = (origin: string) => `${origin}/api/youtube/callback`;

// The OAuth "state" proves the callback came from a connect started in /admin: a timestamp signed with the admin password.
function sign(value: string) {
  return createHmac("sha256", process.env.ADMIN_PASSWORD || "").update(value).digest("hex");
}

export function verifyState(state: string | null) {
  const [timestamp, signature] = (state || "").split(".");
  if (!timestamp || !signature || !process.env.ADMIN_PASSWORD) return false;
  if (Date.now() - Number(timestamp) > STATE_MAX_AGE_MS) return false;

  const a = Buffer.from(signature);
  const b = Buffer.from(sign(timestamp));
  return a.length === b.length && timingSafeEqual(a, b);
}

export function getConnectUrl(origin: string) {
  const { clientId } = requireClient();
  const timestamp = String(Date.now());
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: getRedirectUri(origin),
    response_type: "code",
    scope: getScopes().join(" "),
    // offline + consent makes Google return a refresh token every time, so the sync can run without the admin.
    access_type: "offline",
    prompt: "consent",
    include_granted_scopes: "true",
    state: `${timestamp}.${sign(timestamp)}`,
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${params}`;
}

async function requestToken(params: Record<string, string>) {
  const { clientId, clientSecret } = requireClient();
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: clientId, client_secret: clientSecret, ...params }),
    cache: "no-store",
  });
  const body = await response.json().catch(() => null);
  if (!response.ok) {
    if (body?.error === "invalid_grant") {
      throw new Error("YouTube connection expired or was revoked. Reconnect YouTube in /admin.");
    }
    throw new Error(body?.error_description || body?.error || `Google token request failed: ${response.status}`);
  }
  return body as { access_token: string; refresh_token?: string };
}

async function getChannelTitle(accessToken: string) {
  const response = await fetch("https://www.googleapis.com/youtube/v3/channels?part=snippet&mine=true", {
    headers: { Authorization: `Bearer ${accessToken}` },
    cache: "no-store",
  });
  const body = await response.json().catch(() => null);
  return (body?.items?.[0]?.snippet?.title as string | undefined) || "";
}

// Called from the OAuth callback: stores the refresh token and starts the "only new reels" clock on first connect.
export async function completeConnect(code: string, origin: string) {
  const tokens = await requestToken({
    code,
    grant_type: "authorization_code",
    redirect_uri: getRedirectUri(origin),
  });
  if (!tokens.refresh_token) throw new Error("Google did not return a refresh token. Try connecting again.");

  const channel = await getChannelTitle(tokens.access_token);
  if (!channel) throw new Error("This Google account has no YouTube channel. Pick the ISRA channel when signing in.");

  await Promise.all([
    redis(["SET", TOKEN_KEY, tokens.refresh_token]),
    redis(["SET", CHANNEL_KEY, channel]),
    redis(["SET", SINCE_KEY, new Date().toISOString(), "NX"]),
  ]);
  return channel;
}

export async function disconnectYouTube() {
  await Promise.all([redis(["DEL", TOKEN_KEY]), redis(["DEL", CHANNEL_KEY])]);
}

export async function getYouTubeStatus() {
  const [token, channel, since, lastRun, log, review] = await Promise.all([
    redis<string | null>(["GET", TOKEN_KEY]),
    redis<string | null>(["GET", CHANNEL_KEY]),
    redis<string | null>(["GET", SINCE_KEY]),
    redis<string | null>(["GET", LAST_RUN_KEY]),
    redis<string[]>(["LRANGE", LOG_KEY, "0", "9"]),
    redis<string[]>(["HVALS", REVIEW_KEY]),
  ]);
  const reviews = review.map((entry) => JSON.parse(entry) as ReviewEntry);
  const publicIds = new Set(reviews.filter((entry) => entry.state === "public").map((entry) => entry.videoId));
  return {
    configured: isYouTubeConfigured(),
    connected: Boolean(token),
    channel: channel || "",
    since,
    lastRun: lastRun ? (JSON.parse(lastRun) as SyncResult) : null,
    publishEnabled: isPublishEnabled(),
    recent: log
      .map((entry) => JSON.parse(entry) as UploadLogEntry)
      .map((entry) => ({ ...entry, isPublic: publicIds.has(entry.videoId) })),
    review: reviews
      .filter((entry) => entry.state !== "public")
      .sort((a, b) => Date.parse(b.at) - Date.parse(a.at)),
  };
}

// YouTube rejects "<" and ">" in titles and descriptions.
const clean = (text: string) => text.replace(/[<>]/g, "");

function buildMetadata(reel: InstagramReel, siteUrl: string) {
  const caption = getCaption(reel);
  const baseTitle = clean(caption === "ISRA Ethnic on Instagram" ? "ISRA Ethnic" : caption);
  const suffix = " #Shorts";
  const title = baseTitle.slice(0, TITLE_LIMIT - suffix.length).trim() + suffix;

  const description = [
    clean(reel.caption).slice(0, DESCRIPTION_LIMIT),
    "",
    `Shop ISRA Ethnic: ${siteUrl}`,
    "#Shorts #ISRAEthnic",
  ].join("\n");

  return {
    snippet: { title, description, categoryId: CATEGORY_ID },
    // Always private first; reviewUploads makes it public once YouTube has scanned it.
    status: { privacyStatus: "private", selfDeclaredMadeForKids: false, embeddable: true },
  };
}

async function downloadReel(reel: InstagramReel) {
  const video = await fetch(reel.mediaUrl!, { cache: "no-store" });
  if (!video.ok) throw new Error(`Could not download the reel from Instagram: ${video.status}`);
  const contentType = video.headers.get("content-type") || "video/mp4";
  return { contentType, bytes: await video.arrayBuffer() };
}

// Resumable upload: one request with the metadata returns an upload URL, a second sends the video bytes.
async function uploadReel(
  reel: InstagramReel,
  { contentType, bytes }: { contentType: string; bytes: ArrayBuffer },
  accessToken: string,
  siteUrl: string
) {
  const metadata = buildMetadata(reel, siteUrl);
  const start = await fetch(
    "https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status",
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json; charset=UTF-8",
        "X-Upload-Content-Type": contentType,
        "X-Upload-Content-Length": String(bytes.byteLength),
      },
      body: JSON.stringify(metadata),
      cache: "no-store",
    }
  );
  const uploadUrl = start.headers.get("location");
  if (!start.ok || !uploadUrl) throw new Error(await youTubeError(start));

  const upload = await fetch(uploadUrl, {
    method: "PUT",
    headers: { "Content-Type": contentType },
    body: bytes,
    cache: "no-store",
  });
  if (!upload.ok) throw new Error(await youTubeError(upload));

  const body = (await upload.json()) as { id: string };
  return { videoId: body.id, title: metadata.snippet.title };
}

class QuotaError extends Error {}

async function youTubeError(response: Response) {
  const body = await response.json().catch(() => null);
  const reason = body?.error?.errors?.[0]?.reason;
  if (reason === "quotaExceeded" || reason === "uploadLimitExceeded") {
    throw new QuotaError("YouTube daily upload limit reached. The rest will upload tomorrow.");
  }
  return body?.error?.message || `YouTube upload failed: ${response.status}`;
}

type YouTubeVideo = {
  id: string;
  status: {
    uploadStatus: string;
    privacyStatus: string;
    rejectionReason?: string;
    failureReason?: string;
    embeddable?: boolean;
    license?: string;
    publicStatsViewable?: boolean;
    selfDeclaredMadeForKids?: boolean;
    containsSyntheticMedia?: boolean;
  };
  contentDetails?: { regionRestriction?: { allowed?: string[]; blocked?: string[] } };
};

async function getVideos(ids: string[], accessToken: string) {
  const videos = new Map<string, YouTubeVideo>();
  for (let i = 0; i < ids.length; i += 50) {
    const params = new URLSearchParams({ part: "status,contentDetails", id: ids.slice(i, i + 50).join(",") });
    const response = await fetch(`https://www.googleapis.com/youtube/v3/videos?${params}`, {
      headers: { Authorization: `Bearer ${accessToken}` },
      cache: "no-store",
    });
    if (!response.ok) throw new Error(await youTubeError(response));
    const body = (await response.json()) as { items?: YouTubeVideo[] };
    for (const video of body.items || []) videos.set(video.id, video);
  }
  return videos;
}

// Why a video must not go public, or "" if YouTube reports no block. The API does not expose ordinary
// Content ID claims (video stays up, the owner may earn from ads), so those are not caught here.
function getBlockReason(video: YouTubeVideo | undefined) {
  if (!video) return "The video is no longer on YouTube";
  const { uploadStatus, rejectionReason, failureReason } = video.status;
  if (uploadStatus === "rejected") return `YouTube rejected it (${rejectionReason || "no reason given"})`;
  if (uploadStatus === "failed") return `YouTube could not process it (${failureReason || "no reason given"})`;
  if (uploadStatus === "deleted") return "The video was deleted from YouTube";
  const region = video.contentDetails?.regionRestriction;
  if (region?.allowed || region?.blocked?.length) return "YouTube blocks it in some or all countries (copyright)";
  return "";
}

class PermissionError extends Error {}

async function publishVideo(video: YouTubeVideo, accessToken: string) {
  // An update resets any status field that is left out, so send the current values back.
  const { embeddable, license, publicStatsViewable, selfDeclaredMadeForKids, containsSyntheticMedia } = video.status;
  const response = await fetch("https://www.googleapis.com/youtube/v3/videos?part=status", {
    method: "PUT",
    headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      id: video.id,
      status: {
        privacyStatus: "public",
        embeddable,
        license,
        publicStatsViewable,
        selfDeclaredMadeForKids: selfDeclaredMadeForKids ?? false,
        containsSyntheticMedia,
      },
    }),
    cache: "no-store",
  });
  if (!response.ok) {
    const message = await youTubeError(response);
    if (/insufficient.*scope/i.test(message)) {
      throw new PermissionError("Reconnect YouTube in /admin to allow making Shorts public.");
    }
    throw new Error(message);
  }
  const body = (await response.json()) as YouTubeVideo;
  if (body.status?.privacyStatus !== "public") throw new Error("YouTube kept the video private");
}

// Checks earlier private uploads: blocked ones stay private, clean ones go public (when enabled).
async function reviewUploads(getAccessToken: () => Promise<string>, result: SyncResult) {
  const entries = (await redis<string[]>(["HVALS", REVIEW_KEY]))
    .map((entry) => JSON.parse(entry) as ReviewEntry)
    .filter((entry) => entry.state !== "public" && Date.now() - Date.parse(entry.at) >= REVIEW_WAIT_MS)
    .sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  if (!entries.length) return;

  const save = (entry: ReviewEntry) => redis(["HSET", REVIEW_KEY, entry.reelId, JSON.stringify(entry)]);
  const accessToken = await getAccessToken();
  const videos = await getVideos(entries.map((entry) => entry.videoId), accessToken);
  const published: UploadLogEntry[] = [];
  result.published = published;
  let canPublish = isPublishEnabled();

  for (const entry of entries) {
    const video = videos.get(entry.videoId);
    const reason = getBlockReason(video);
    if (reason) {
      if (entry.state !== "blocked" || entry.reason !== reason) await save({ ...entry, state: "blocked", reason });
      continue;
    }
    // Made public by hand in YouTube Studio.
    if (video!.status.privacyStatus === "public") {
      await save({ ...entry, state: "public", reason: undefined });
      continue;
    }
    // Once blocked or stuck, only a person can publish it. Also wait if YouTube is still processing.
    if (entry.state !== "waiting" || video!.status.uploadStatus !== "processed") continue;
    if (!canPublish || published.length >= MAX_PUBLISH_PER_RUN) continue;

    try {
      await publishVideo(video!, accessToken);
      published.push({
        reelId: entry.reelId,
        videoId: entry.videoId,
        title: entry.title,
        permalink: entry.permalink,
        at: entry.at,
      });
      await save({ ...entry, state: "public", reason: undefined });
    } catch (error) {
      if (error instanceof QuotaError) throw error;
      const message = error instanceof Error ? error.message : "Could not make the Short public";
      result.failed.push({ reelId: entry.reelId, error: message });
      if (error instanceof PermissionError) {
        canPublish = false;
        continue;
      }
      const attempts = (entry.attempts || 0) + 1;
      await save({ ...entry, attempts, reason: message, state: attempts >= MAX_ATTEMPTS ? "stuck" : "waiting" });
    }
  }
}

export async function syncReelsToYouTube({ siteUrl, maxUploads = 1 }: { siteUrl: string; maxUploads?: number }) {
  const result: SyncResult = { at: new Date().toISOString(), uploaded: [], failed: [], skipped: [] };

  // Bound each invocation to one upload and reject invalid caller overrides. The daily cron and
  // manual admin action share this lock so concurrent requests cannot trigger burst uploads.
  if (!Number.isInteger(maxUploads) || maxUploads < 1 || maxUploads > 1) {
    throw new Error("YouTube sync is limited to one Short per run.");
  }
  const syncLocked = await redis<string | null>(["SET", GLOBAL_SYNC_LOCK, "1", "NX", "EX", "600"]);
  if (!syncLocked) {
    result.message = "A YouTube sync is already running. Try again later.";
    return result;
  }

  try {

  const instagramToken = process.env.INSTAGRAM_ACCESS_TOKEN?.trim();
  if (!instagramToken) throw new Error("INSTAGRAM_ACCESS_TOKEN is not set");
  requireClient();

  const [refreshToken, since] = await Promise.all([
    redis<string | null>(["GET", TOKEN_KEY]),
    redis<string | null>(["GET", SINCE_KEY]),
  ]);
  if (!refreshToken || !since) throw new Error("YouTube is not connected yet. Connect it in /admin.");

  let accessToken = "";
  const getAccessToken = async () =>
    (accessToken ||= (await requestToken({ refresh_token: refreshToken, grant_type: "refresh_token" })).access_token);

  // A problem while checking earlier uploads must not stop new reels from uploading.
  try {
    await reviewUploads(getAccessToken, result);
  } catch (error) {
    const message = error instanceof Error ? error.message : "unknown error";
    result.failed.push({ reelId: "", error: `Could not check earlier Shorts: ${message}` });
  }
  const reviewFailures = result.failed.length;

  const [reels, postedFlat, attemptsFlat] = await Promise.all([
    getRecentReels(instagramToken),
    redis<string[]>(["HKEYS", POSTED_KEY]),
    redis<string[]>(["HGETALL", ATTEMPTS_KEY]),
  ]);
  const posted = new Set(postedFlat);
  const attempts: Record<string, number> = {};
  for (let i = 0; i < attemptsFlat.length; i += 2) attempts[attemptsFlat[i]] = Number(attemptsFlat[i + 1]);

  // Oldest first, so the Shorts appear on YouTube in the same order as on Instagram.
  const sinceMs = Date.parse(since);
  const pending = reels
    .filter((reel) => Date.parse(reel.timestamp) > sinceMs && !posted.has(reel.id))
    .sort((a, b) => Date.parse(a.timestamp) - Date.parse(b.timestamp));

  for (const reel of pending) {
    if (result.uploaded.length >= maxUploads) break;
    if (!reel.mediaUrl) {
      result.skipped.push({ reelId: reel.id, reason: "Instagram blocks downloading this reel (copyrighted music)" });
      continue;
    }
    if ((attempts[reel.id] || 0) >= MAX_ATTEMPTS) {
      result.skipped.push({ reelId: reel.id, reason: `Failed ${MAX_ATTEMPTS} times, gave up` });
      continue;
    }

    // The lock stops two overlapping runs (cron + "Sync now") from uploading the same reel twice.
    const locked = await redis<string | null>(["SET", `${LOCK_PREFIX}${reel.id}`, "1", "NX", "EX", "600"]);
    if (!locked) continue;

    try {
      const video = await downloadReel(reel);
      const { videoId, title } = await uploadReel(reel, video, await getAccessToken(), siteUrl);
      const entry: UploadLogEntry = { reelId: reel.id, videoId, title, permalink: reel.permalink, at: result.at };

      await Promise.all([
        redis(["HSET", POSTED_KEY, reel.id, videoId]),
        redis(["HSET", REVIEW_KEY, reel.id, JSON.stringify({ ...entry, state: "waiting" } satisfies ReviewEntry)]),
        redis(["LPUSH", LOG_KEY, JSON.stringify(entry)]),
      ]);
      await redis(["LTRIM", LOG_KEY, "0", "49"]);
      result.uploaded.push(entry);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Upload failed";
      if (error instanceof QuotaError) {
        result.message = message;
        break;
      }
      await redis(["HINCRBY", ATTEMPTS_KEY, reel.id, "1"]);
      result.failed.push({ reelId: reel.id, error: message });
      // A broken connection fails every reel the same way, so stop instead of burning attempts.
      if (message.includes("Reconnect YouTube")) break;
    } finally {
      await redis(["DEL", `${LOCK_PREFIX}${reel.id}`]);
    }
  }

  if (!result.message) {
    const left = pending.length - result.uploaded.length - result.skipped.length - (result.failed.length - reviewFailures);
    result.message = left > 0 ? `${left} more reel(s) will upload on the next run` : "Up to date";
  }
  await redis(["SET", LAST_RUN_KEY, JSON.stringify(result)]);
  return result;
  } finally {
    await redis(["DEL", GLOBAL_SYNC_LOCK]);
  }
}
