import { NextResponse } from "next/server";
import { getInstagramFeed } from "@/lib/instagram";
import { getProductInfo, isAdminRequest } from "@/lib/product-info";
import { fillMissingNames } from "@/lib/ai-names";
import { parseGoogleSheet } from "@/lib/catalog";
import { PlaceHolderImages } from "@/app/lib/placeholder-images";

export const dynamic = "force-dynamic";

function error(message: string, status: number) {
  return NextResponse.json({ error: message }, { status, headers: { "Cache-Control": "no-store" } });
}

export async function GET(request: Request) {
  if (!isAdminRequest(request)) return error("Wrong password", 401);
  const token = process.env.INSTAGRAM_ACCESS_TOKEN?.trim();
  if (!token) return error("INSTAGRAM_ACCESS_TOKEN is not set", 500);

  try {
    const [feed, info] = await Promise.all([getInstagramFeed(token), getProductInfo()]);
    const photos = feed.photos.filter((photo) => !info.hidden.has(photo.id));
    const generated: Record<string, string> = await fillMissingNames(photos, info.names, 8).catch((): Record<string, string> => ({}));
    const instagram = photos.map((photo) => ({
      name: info.names[photo.id] || generated[photo.id] || "ISRA Ethnic Design",
      price: info.prices[photo.id] || null,
      imageUrl: photo.imageUrl || "",
      permalink: photo.permalink || "https://www.instagram.com/isra.ethnic/",
    }));

    let signature = PlaceHolderImages.filter((item) => item.id.startsWith("catalog-"));
    const sheetId = process.env.GOOGLE_SHEET_ID || process.env.NEXT_PUBLIC_GOOGLE_SHEET_ID;
    const sheetGid = process.env.GOOGLE_SHEET_GID || process.env.NEXT_PUBLIC_GOOGLE_SHEET_GID || "0";
    if (sheetId) {
      const response = await fetch(`https://docs.google.com/spreadsheets/d/${sheetId}/export?format=csv&gid=${sheetGid}`, { cache: "no-store" });
      if (!response.ok) throw new Error("Could not load the Signature Series sheet");
      signature = parseGoogleSheet(await response.text());
    }

    return NextResponse.json({
      instagram,
      signature: signature.filter((item) => item.imageUrl).map((item) => ({
        name: item.description || "ISRA Ethnic Design",
        price: item.price || null,
        imageUrl: item.imageUrl || "",
      })),
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return error(err instanceof Error ? err.message : "Could not prepare catalog", 500);
  }
}
