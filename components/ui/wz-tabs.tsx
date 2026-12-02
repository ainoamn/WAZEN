"use client";

import type { ReactNode } from "react";

export type WzTabItem<T extends string = string> = {
  id: T;
  label: ReactNode;
  disabled?: boolean;
};

type Props<T extends string> = {
  items: WzTabItem<T>[];
  value: T;
  onChange: (id: T) => void;
  className?: string;
  "aria-label"?: string;
};

export function WzTabs<T extends string>({
  items,
  value,
  onChange,
  className = "",
  "aria-label": ariaLabel,
}: Props<T>) {
  return (
    <div
      className={`wz-tabs${className ? ` ${className}` : ""}`}
      role="tablist"
      aria-label={ariaLabel}
    >
      {items.map((item) => (
        <button
          key={item.id}
          type="button"
          role="tab"
          aria-selected={value === item.id}
          disabled={item.disabled}
          className="wz-tabs__btn"
          onClick={() => onChange(item.id)}
        >
          {item.label}
        </button>
      ))}
    </div>
  );
}
