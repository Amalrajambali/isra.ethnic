import { NextResponse } from "next/server";
import { loadCatalogItems } from "@/lib/catalog";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json(await loadCatalogItems(), {
    headers: { "Cache-Control": "no-store" },
  });
}
