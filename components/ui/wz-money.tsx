"use client";

import { OmrAmount } from "../brand/OmrSymbol";
import { currencyScale } from "../../lib/money";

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

/** Number-only amount; OMR gets ر.ع. via OmrAmount (no double currency). */
function formatAmountDigits(minor: number, currency: string, locale: "ar" | "en", compact: boolean) {
  const scale = currencyScale(currency);
  const amount = Number(minor) || 0;
  const formatted = new Intl.NumberFormat(locale === "ar" ? "ar-OM" : "en-OM", {
    minimumFractionDigits: scale,
    maximumFractionDigits: scale,
    numberingSystem: "latn",
    useGrouping: true,
    notation: compact ? "compact" : "standard",
  }).format(Math.abs(amount) / 10 ** scale);
  return amount < 0 ? `(${formatted})` : formatted;
}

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
  const code = (currency || "OMR").toUpperCase();
  const formatted = formatAmountDigits(minor, code, locale, compact);
  const toneClass = tone === "default" ? "" : ` wz-money--${tone}`;
  const sizeClass = size === "md" ? "" : ` wz-money--${size}`;
  const classes = `wz-money${toneClass}${sizeClass}${className ? ` ${className}` : ""}`;

  if (code === "OMR") {
    return (
      <OmrAmount className={classes} showMark={showOmrMark}>
        {formatted}
      </OmrAmount>
    );
  }

  return (
    <span className={classes}>
      <span>{formatted}</span>
      <span className="wz-money__code" aria-hidden="true">{code}</span>
    </span>
  );
}
