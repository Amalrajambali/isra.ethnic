"use client";

import { useEffect, useState } from "react";
import { IndianRupee, Snowflake } from "lucide-react";
import { FESTIVE_OFFER as OFFER, isActive } from "@/lib/festive";

// The ₹ text glyph renders as the wrong symbol in the body font, so draw it as an icon.
function Rupees({ amount, className = "" }: { amount: number; className?: string }) {
  return (
    <span className={`inline-flex items-center whitespace-nowrap ${className}`}>
      <IndianRupee aria-label="Rupees" className="h-[0.85em] w-[0.85em]" strokeWidth={2.75} />
      {amount.toLocaleString("en-IN")}
    </span>
  );
}

// Small Christmas & New Year voucher card above the latest collection, shown only while the offer is running.
export function FestiveOffer() {
  const [active, setActive] = useState(false);

  useEffect(() => setActive(isActive(OFFER)), []);

  if (!active) return null;

  return (
    <div id="offer" className="pt-8 sm:pt-14">
      <div className="relative mx-auto flex max-w-2xl overflow-hidden rounded-2xl border border-primary/30 bg-white shadow-[0_10px_30px_-12px_rgba(90,15,31,0.35)]">
        {/* Voucher stub. Letter-spaced labels get matching left padding so they sit truly centred. */}
        <div className="flex w-24 shrink-0 flex-col items-center justify-center gap-0.5 bg-gradient-to-br from-[#6b1426] to-[#4a0c19] px-2 py-3 text-center text-[#f3d892] sm:w-44">
          <span className="pl-[0.3em] text-[9px] font-bold uppercase leading-none tracking-[0.3em] text-[#e8c987] sm:text-[10px]">
            Voucher
          </span>
          {/* Phones: amount above OFF. Larger screens: "₹100 OFF" on one line to keep the card short. */}
          <span className="flex flex-col items-center leading-none sm:flex-row sm:items-baseline sm:gap-1.5">
            <Rupees amount={OFFER.voucherValue} className="font-headline text-[26px] font-bold leading-none sm:text-[34px]" />
            <span className="pl-[0.15em] font-headline text-sm font-bold leading-none tracking-[0.15em] sm:text-lg">OFF</span>
          </span>
        </div>

        {/* Ticket notches on the tear line */}
        <span className="absolute -top-2.5 left-24 h-5 w-5 -translate-x-1/2 rounded-full border border-primary/30 bg-background sm:left-44" />
        <span className="absolute -bottom-2.5 left-24 h-5 w-5 -translate-x-1/2 rounded-full border border-primary/30 bg-background sm:left-44" />

        <div className="flex min-w-0 flex-1 flex-col justify-center gap-0.5 border-l-2 border-dashed border-primary/30 px-3 py-3 sm:gap-1 sm:px-6">
          <p className="flex items-start gap-1.5 font-headline text-[15px] italic leading-snug text-[#6b1426] sm:items-center sm:text-lg">
            <Snowflake className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary sm:mt-0 sm:h-4 sm:w-4" />
            Merry Christmas & Happy New Year
          </p>
          <p className="text-[13px] leading-snug text-foreground sm:text-base">
            Shop above <Rupees amount={OFFER.earnAbove} className="font-bold text-[#6b1426]" /> & get a{" "}
            <Rupees amount={OFFER.voucherValue} className="font-bold text-[#6b1426]" /> voucher
          </p>
          <p className="text-[11px] leading-snug text-muted-foreground sm:text-xs">
            Voucher valid on purchases of <Rupees amount={OFFER.redeemAbove} className="font-semibold text-foreground" /> or above
            <span className="whitespace-nowrap"> • Till 31 Jan • T&C apply</span>
          </p>
        </div>
      </div>
    </div>
  );
}
