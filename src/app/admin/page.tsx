"use client";

import { useEffect, useState } from "react";
import { Check, Download, Eye, EyeOff, IndianRupee, Loader2, Pin, PinOff, Sparkles, X } from "lucide-react";
import { YouTubeShortsPanel } from "@/components/YouTubeShortsPanel";

type Filter = "all" | "pinned" | "missing" | "hidden";

type Post = {
  id: string;
  caption: string;
  name: string;
  imageUrl?: string;
  permalink?: string;
  price: string | null;
  hidden: boolean;
  pinned: boolean;
};

type RowState = {
  name: string;
  price: string;
  status: "idle" | "saving" | "saved" | "error";
  message?: string;
};

const PASSWORD_KEY = "isra-admin-password";

function readSavedPassword() {
  try {
    return sessionStorage.getItem(PASSWORD_KEY) || "";
  } catch {
    return "";
  }
}

function rememberPassword(password: string | null) {
  try {
    if (password) sessionStorage.setItem(PASSWORD_KEY, password);
    else sessionStorage.removeItem(PASSWORD_KEY);
  } catch {
    // Private browsing can block storage; the admin just has to log in again.
  }
}

function rowFromPost(post: Post): RowState {
  return { name: post.name, price: post.price || "", status: "idle" };
}

export default function AdminPricesPage() {
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [posts, setPosts] = useState<Post[] | null>(null);
  const [rows, setRows] = useState<Record<string, RowState>>({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [exporting, setExporting] = useState(false);

  async function exportCatalog() {
    setExporting(true);
    setError("");
    try {
      const response = await fetch("/api/admin/catalog", { headers: { "x-admin-password": password }, cache: "no-store" });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "Could not prepare catalog");

      const popup = window.open("", "_blank");
      if (!popup) throw new Error("Allow pop-ups to open the printable catalog.");
      const entries = [
        ...body.instagram.map((post: { name: string; price: string | null; imageUrl: string; permalink: string }) => ({ ...post, collection: "Latest Collection", orderUrl: `https://wa.me/918113081120?text=${encodeURIComponent(["Interested in this design!", "", post.name, post.price ? `Price: Rs. ${post.price}` : "Please share the price.", `Link: ${post.permalink}`, "Can you confirm available sizes?"].join("\n"))}` })),
        ...body.signature.map((item: { name: string; price?: string | number | null; imageUrl: string; permalink?: string }) => ({ ...item, collection: "Signature Series", orderUrl: `https://wa.me/918113081120?text=${encodeURIComponent(["Interested in this design!", "", item.name, item.price ? `Price: Rs. ${item.price}` : "Please share the price.", `Link: ${item.permalink || `${window.location.origin}/#catalog`}`, "Can you confirm available sizes?"].join("\n"))}` })),
      ];
      const cards = entries.map((item: { name: string; price?: string | number | null; imageUrl: string; collection: string; orderUrl: string }, index: number) => `<article class="product ${index % 2 === 0 ? "page-start" : ""}"><div class="photo"><img src="${escapeHtml(item.imageUrl)}"></div><div class="detail"><small>${escapeHtml(item.collection)}</small><h2>${escapeHtml(item.name)}</h2><p class="price">${item.price ? `₹${escapeHtml(String(item.price))}` : "Price on request"}</p><a class="order" href="${escapeHtml(item.orderUrl)}">Order this dress on WhatsApp <span>→</span></a></div></article>`).join("");
      popup.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>ISRA Ethnic | Collections</title><style>
        @page{size:A4;margin:13mm}*{box-sizing:border-box}body{font:14px Arial,sans-serif;color:#32131c;margin:0;background:#fff}
        header{display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid #d8b775;padding:0 0 12px;margin-bottom:14px}
        .brand{display:flex;align-items:center;gap:12px}.mark{width:38px;height:38px;border:1px solid #b7924d;border-radius:50%;display:grid;place-items:center;color:#8b6330;font:18px Georgia,serif}
        h1{font:26px Georgia,serif;letter-spacing:.04em;margin:0;color:#6d2035}.subtitle{margin:4px 0 0;color:#80666b;font-size:10px;letter-spacing:.16em;text-transform:uppercase}
        header button{background:#76253b;color:white;border:0;border-radius:20px;padding:10px 16px;font-weight:bold;cursor:pointer}
        .grid{display:grid;grid-template-columns:1fr;gap:12px}.product{height:calc((269mm - 12px)/2);border:1px solid #eadde0;border-radius:12px;overflow:hidden;break-inside:avoid;display:grid;grid-template-columns:43% 57%;background:#fff}
        .photo{background:#f7f1f1;min-height:0;overflow:hidden}.photo img{width:100%;height:100%;object-fit:cover;display:block}
        .detail{padding:22px 24px;display:flex;flex-direction:column;justify-content:center;position:relative}.detail:before{content:"";width:34px;height:2px;background:#c4a15e;margin-bottom:18px}
        small{color:#a27b42;text-transform:uppercase;letter-spacing:.18em;font-size:10px;font-weight:bold}h2{font:25px Georgia,serif;line-height:1.2;margin:9px 0 12px;color:#46202a}
        .price{font:20px Georgia,serif;color:#8a263e;margin:0 0 22px}.order{display:inline-flex;align-items:center;justify-content:space-between;gap:12px;border:1px solid #b7924d;border-radius:5px;padding:11px 13px;color:#72233a;font-size:12px;font-weight:bold;text-decoration:none}.order span{font-size:17px}
        footer{text-align:center;color:#9a8585;font-size:9px;letter-spacing:.12em;text-transform:uppercase;padding-top:9px}
        @media print{header button{display:none}.page-start:not(:first-of-type){break-before:page}.product{height:calc((269mm - 12px)/2)}a{print-color-adjust:exact;-webkit-print-color-adjust:exact}img{-webkit-print-color-adjust:exact}}
        @media screen{body{max-width:900px;margin:24px auto;padding:0 20px}.product{height:520px}.grid{gap:16px}footer{padding:16px}}
        </style></head><body><header><div class="brand"><div class="mark">I</div><div><h1>ISRA ETHNIC</h1><p class="subtitle">Signature & Latest Collections</p></div></div><button onclick="window.print()">Save catalog as PDF</button></header><main class="grid">${cards}</main><footer>Curated with care · Tirur, Kerala</footer><script>window.addEventListener('load',()=>setTimeout(()=>window.print(),500))</script></body></html>`);
      popup.document.close();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not prepare catalog");
    } finally {
      setExporting(false);
    }
  }

  function escapeHtml(value: string) {
    return value.replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]!);
  }

  async function load(pass: string) {
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/admin/prices", { headers: { "x-admin-password": pass } });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "Could not load posts");

      rememberPassword(pass);
      setPosts(body.posts);
      setRows(Object.fromEntries((body.posts as Post[]).map((post) => [post.id, rowFromPost(post)])));
    } catch (err) {
      if (err instanceof Error && err.message === "Wrong password") rememberPassword(null);
      setError(err instanceof Error ? err.message : "Could not load posts");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    const saved = readSavedPassword();
    if (saved) {
      setPassword(saved);
      load(saved);
    }
  }, []);

  function updateRow(id: string, changes: Partial<RowState>) {
    setRows((current) => ({ ...current, [id]: { ...current[id], status: "idle", ...changes } }));
  }

  // Sends only the fields given, e.g. { price: "" } from Clear leaves the name alone.
  async function save(post: Post, fields: { name?: string; price?: string; hidden?: boolean; pinned?: boolean }) {
    const { hidden: _hidden, pinned: _pinned, ...rowFields } = fields;
    updateRow(post.id, { ...rowFields, status: "saving" });

    try {
      const response = await fetch("/api/admin/prices", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-admin-password": password },
        body: JSON.stringify({ id: post.id, ...fields }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "Could not save");

      const saved: Partial<Post> = {};
      if ("price" in body) saved.price = body.price;
      if ("name" in body) saved.name = body.name || "";
      if ("hidden" in body) saved.hidden = body.hidden;
      if ("pinned" in body) saved.pinned = body.pinned;

      const updated = { ...post, ...saved };
      setPosts((current) => {
        const next = current?.map((p) => (p.id === post.id ? updated : p)) ?? null;
        if (!next || !("pinned" in body)) return next;
        // Mirror the website order: a newly pinned post goes to the top; an unpinned one drops below the pins.
        const others = next.filter((p) => p.id !== post.id);
        if (updated.pinned) return [updated, ...others];
        const lastPin = others.reduce((last, p, index) => (p.pinned ? index : last), -1);
        return [...others.slice(0, lastPin + 1), updated, ...others.slice(lastPin + 1)];
      });
      setRows((current) => ({ ...current, [post.id]: { ...rowFromPost(updated), status: "saved" } }));
    } catch (err) {
      updateRow(post.id, { status: "error", message: err instanceof Error ? err.message : "Could not save" });
    }
  }

  if (!posts) {
    return (
      <main className="min-h-screen bg-background flex items-center justify-center px-4">
        <form
          onSubmit={(event) => {
            event.preventDefault();
            load(password);
          }}
          className="w-full max-w-sm space-y-4 rounded-2xl border border-border bg-white p-6 shadow-sm"
        >
          <h1 className="font-headline text-2xl text-primary">Price Admin</h1>
          <div className="relative">
            <input
              type={showPassword ? "text" : "password"}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder="Admin password"
              autoFocus
              className="w-full rounded-lg border border-border px-3 py-2 pr-10"
            />
            <button
              type="button"
              onClick={() => setShowPassword((shown) => !shown)}
              aria-label={showPassword ? "Hide password" : "Show password"}
              className="absolute inset-y-0 right-0 flex items-center px-3 text-muted-foreground hover:text-primary"
            >
              {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
          {error && <p className="text-sm text-red-600">{error}</p>}
          <button
            type="submit"
            disabled={loading || !password}
            className="flex w-full items-center justify-center gap-2 rounded-full bg-primary px-4 py-2.5 font-semibold text-primary-foreground disabled:opacity-50"
          >
            {loading && <Loader2 className="h-4 w-4 animate-spin" />}
            {loading ? "Loading posts (naming new ones)..." : "Log in"}
          </button>
        </form>
      </main>
    );
  }

  const shownPosts = posts.filter((post) => !post.hidden);
  const hiddenPosts = posts.filter((post) => post.hidden);
  const pinnedPosts = shownPosts.filter((post) => post.pinned);
  const missingPosts = shownPosts.filter((post) => !post.price);
  const filters: Record<Filter, { label: string; posts: Post[] }> = {
    all: { label: `All (${posts.length})`, posts },
    pinned: { label: `Pinned (${pinnedPosts.length})`, posts: pinnedPosts },
    missing: { label: `No price (${missingPosts.length})`, posts: missingPosts },
    hidden: { label: `Hidden (${hiddenPosts.length})`, posts: hiddenPosts },
  };
  const visiblePosts = filters[filter].posts;

  return (
    <main className="min-h-screen bg-background px-4 py-8">
      <div className="mx-auto max-w-3xl space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-headline text-2xl sm:text-3xl text-primary">Instagram Prices</h1>
            <p className="text-sm text-muted-foreground">
              Names are suggested by AI. Edit them if needed, or clear a name and reload for a new suggestion.
              Pinned posts show first in Latest Collection. Changes appear on the website within a minute.
            </p>
          </div>
          <div className="flex items-center gap-3">
          <button type="button" onClick={exportCatalog} disabled={exporting} className="inline-flex items-center gap-2 rounded-full bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-50">
            {exporting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
            {exporting ? "Preparing…" : "Download catalog PDF"}
          </button>
          <button
            type="button"
            onClick={() => {
              rememberPassword(null);
              setPosts(null);
              setPassword("");
            }}
            className="text-sm font-semibold text-muted-foreground hover:text-primary"
          >
            Log out
          </button>
          </div>
        </div>
        {error && <p className="text-sm text-red-600">{error}</p>}

        <YouTubeShortsPanel password={password} />

        <div className="flex flex-wrap gap-2 text-sm">
          {(Object.keys(filters) as Filter[]).map((option) => (
            <button
              key={option}
              type="button"
              onClick={() => setFilter(option)}
              className={`rounded-full border px-4 py-1.5 font-semibold ${
                filter === option ? "border-primary bg-primary text-primary-foreground" : "border-border bg-white"
              }`}
            >
              {filters[option].label}
            </button>
          ))}
        </div>

        <ul className="space-y-3">
          {visiblePosts.map((post) => {
            const row = rows[post.id] || rowFromPost(post);
            const nameChanged = row.name.trim() !== post.name;
            const priceChanged = row.price.trim() !== (post.price || "");
            const saving = row.status === "saving";

            return (
              <li
                key={post.id}
                className={`flex gap-3 rounded-xl border p-3 ${post.hidden ? "border-border bg-muted/60 opacity-70" : post.pinned ? "border-primary/50 bg-white" : "border-border bg-white"}`}
              >
                <a href={post.permalink} target="_blank" rel="noreferrer" className="shrink-0">
                  <img src={post.imageUrl} alt="" className="h-28 w-20 rounded-lg object-cover bg-muted" />
                </a>
                <form
                  onSubmit={(event) => {
                    event.preventDefault();
                    save(post, {
                      ...(nameChanged && { name: row.name.trim() }),
                      ...(priceChanged && { price: row.price.trim() }),
                    });
                  }}
                  className="min-w-0 flex-1 space-y-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <p className="line-clamp-1 text-xs text-muted-foreground" title={post.caption}>
                      {post.hidden && <span className="mr-1 font-bold text-red-600">HIDDEN ·</span>}
                      {post.pinned && !post.hidden && <span className="mr-1 font-bold text-primary">PINNED ·</span>}
                      Caption: {post.caption}
                    </p>
                    <div className="flex shrink-0 gap-1.5">
                    {!post.hidden && (
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => save(post, { pinned: !post.pinned })}
                        title={post.pinned ? "Remove from the top of Latest Collection" : "Show this post first in Latest Collection"}
                        className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-semibold disabled:opacity-40 ${
                          post.pinned
                            ? "border-primary bg-primary text-primary-foreground"
                            : "border-border bg-white text-muted-foreground hover:border-primary hover:text-primary"
                        }`}
                      >
                        {post.pinned ? <PinOff className="h-3.5 w-3.5" /> : <Pin className="h-3.5 w-3.5" />}
                        {post.pinned ? "Unpin" : "Pin to top"}
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => save(post, { hidden: !post.hidden })}
                      title={post.hidden ? "Show this post on the website" : "Hide this post from the website (e.g. greetings)"}
                      className="inline-flex shrink-0 items-center gap-1 rounded-full border border-border bg-white px-2.5 py-1 text-xs font-semibold text-muted-foreground hover:border-primary hover:text-primary disabled:opacity-40"
                    >
                      {post.hidden ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                      {post.hidden ? "Show on website" : "Hide from website"}
                    </button>
                    </div>
                  </div>

                  <label className="flex items-center gap-2">
                    <Sparkles className="h-4 w-4 shrink-0 text-primary" aria-label="Name" />
                    <input
                      value={row.name}
                      onChange={(event) => updateRow(post.id, { name: event.target.value })}
                      placeholder="Name (AI suggestion pending)"
                      maxLength={40}
                      className="w-full min-w-0 rounded-lg border border-border px-3 py-1.5 text-sm font-semibold"
                    />
                  </label>

                  <div className="flex flex-wrap items-center gap-2">
                    <div className="relative">
                      <IndianRupee className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                      <input
                        inputMode="numeric"
                        value={row.price}
                        onChange={(event) => updateRow(post.id, { price: event.target.value })}
                        placeholder="Price"
                        className="w-32 rounded-lg border border-border py-1.5 pl-8 pr-3"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={(!nameChanged && !priceChanged) || saving}
                      className="rounded-full bg-primary px-4 py-1.5 text-sm font-semibold text-primary-foreground disabled:opacity-40"
                    >
                      {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : "Save"}
                    </button>
                    {(post.price || row.price) && (
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => (post.price ? save(post, { price: "" }) : updateRow(post.id, { price: "" }))}
                        className="inline-flex items-center gap-1 rounded-full border border-border px-3 py-1.5 text-sm font-semibold text-muted-foreground hover:border-red-300 hover:text-red-600 disabled:opacity-40"
                      >
                        <X className="h-3.5 w-3.5" />
                        Clear price
                      </button>
                    )}
                    {row.status === "saved" && !nameChanged && !priceChanged && (
                      <Check className="h-4 w-4 text-green-600" aria-label="Saved" />
                    )}
                  </div>
                  {row.status === "error" && <p className="text-xs text-red-600">{row.message}</p>}
                </form>
              </li>
            );
          })}
        </ul>
      </div>
    </main>
  );
}
