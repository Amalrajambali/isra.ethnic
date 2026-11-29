// Seasonal settings. Dates are inclusive and checked in India time (IST, UTC+05:30).
export const SNOWFALL = { start: "2026-11-28", end: "2027-01-15" }; // TODO: set start back to "2026-12-01" after testing

export const FESTIVE_OFFER = {
  start: "2026-11-28",
  end: "2027-01-31",
  // Shop for more than this amount to receive the voucher.
  earnAbove: 799,
  // What the voucher is worth, and the minimum bill it can be used on.
  voucherValue: 100,
  redeemAbove: 1099,
};

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

function istDate(now: Date) {
  return new Date(now.getTime() + IST_OFFSET_MS).toISOString().slice(0, 10);
}

// Add ?festive=1 to the URL to preview the seasonal design before it starts.
function previewRequested() {
  if (typeof window === "undefined") return false;
  return new URLSearchParams(window.location.search).get("festive") === "1";
}

export function isActive(range: { start: string; end: string }, now = new Date()) {
  if (previewRequested()) return true;
  const today = istDate(now);
  return today >= range.start && today <= range.end;
}
