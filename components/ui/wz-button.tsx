"use client";

import type { ButtonHTMLAttributes, ReactNode } from "react";

export type WzButtonVariant = "primary" | "secondary" | "ghost" | "danger";
export type WzButtonSize = "sm" | "md" | "lg" | "icon";

type Props = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: WzButtonVariant;
  size?: WzButtonSize;
  children?: ReactNode;
};

export function WzButton({
  variant = "primary",
  size = "md",
  className = "",
  type = "button",
  children,
  ...rest
}: Props) {
  const sizeClass = size === "md" ? "" : ` wz-btn--${size}`;
  return (
    <button
      type={type}
      className={`wz-btn wz-btn--${variant}${sizeClass}${className ? ` ${className}` : ""}`}
      {...rest}
    >
      {children}
    </button>
  );
}
