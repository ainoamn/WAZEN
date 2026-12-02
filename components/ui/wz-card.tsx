"use client";

import type { HTMLAttributes, ReactNode } from "react";

type Props = HTMLAttributes<HTMLElement> & {
  as?: "article" | "section" | "div";
  variant?: "default" | "flush" | "soft";
  children?: ReactNode;
};

export function WzCard({
  as: Tag = "article",
  variant = "default",
  className = "",
  children,
  ...rest
}: Props) {
  const variantClass = variant === "default" ? "" : ` wz-card--${variant}`;
  return (
    <Tag className={`wz-card${variantClass}${className ? ` ${className}` : ""}`} {...rest}>
      {children}
    </Tag>
  );
}
