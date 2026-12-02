"use client";

import type { ReactNode } from "react";

type Props = {
  children: ReactNode;
  /** Keep FastBudget layout classes while applying Wazen chrome. */
  className?: string;
};

/** Dashboard root: Material layout + Wazen design tokens. */
export function AppShell({ children, className = "" }: Props) {
  return (
    <div className={`app-shell fast-shell wz-shell${className ? ` ${className}` : ""}`}>
      {children}
    </div>
  );
}
