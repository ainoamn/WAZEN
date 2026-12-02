"use client";

import { OmrAmount } from "../brand/OmrSymbol";
import { formatMoneyMinor } from "../../lib/money";

export type WzMoneyTone = "default" | "income" | "expense" | "muted";
export type WzMoneySize = "md" | "lg" | "xl";

type Props = {
  minor: number;
  currency?: string;
  locale?: "ar" | "en";
  compact?: boolean;
  tone?: WzMoneyTone;
  size?: WzMoneySize;
  showOmrMark?: boolean;
  className?: string;
};

export function WzMoney({
  minor,
  currency = "OMR",
  locale = "ar",
  compact = false,
  tone = "default",
  size = "md",
  showOmrMark = false,
  className = "",
}: Props) {
  const formatted = formatMoneyMinor(minor, currency || "OMR", locale, { compact });
  const toneClass = tone === "default" ? "" : ` wz-money--${tone}`;
  const sizeClass = size === "md" ? "" : ` wz-money--${size}`;
  const classes = `wz-money${toneClass}${sizeClass}${className ? ` ${className}` : ""}`;

  if ((currency || "OMR").toUpperCase() === "OMR") {
    return (
      <OmrAmount className={classes} showMark={showOmrMark}>
        {formatted}
      </OmrAmount>
    );
  }

  return (
    <span className={classes}>
      <span>{formatted}</span>
      <span className="wz-money__code" aria-hidden="true">{currency}</span>
    </span>
  );
}
