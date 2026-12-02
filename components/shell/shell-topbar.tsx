"use client";

import { Globe2, Menu, Moon, Sun } from "lucide-react";
import type { ReactNode } from "react";

type Locale = "ar" | "en";
type ThemeMode = "light" | "dark";

type Props = {
  locale: Locale;
  theme: ThemeMode;
  title: ReactNode;
  eyebrow?: ReactNode;
  sidebarOpen: boolean;
  onOpenSidebar: () => void;
  onToggleLocale: () => void;
  onToggleTheme: () => void;
  actions?: ReactNode;
};

export function ShellTopbar({
  locale,
  theme,
  title,
  eyebrow,
  sidebarOpen,
  onOpenSidebar,
  onToggleLocale,
  onToggleTheme,
  actions,
}: Props) {
  return (
    <header className="topbar">
      <div className="topbar-title">
        <button
          type="button"
          className="mobile-menu"
          onClick={onOpenSidebar}
          aria-label={locale === "ar" ? "فتح القائمة" : "Open menu"}
          aria-expanded={sidebarOpen}
        >
          <Menu size={22} />
        </button>
        <div>
          {eyebrow ? <p className="eyebrow">{eyebrow}</p> : null}
          <h1>{title}</h1>
        </div>
      </div>
      <div className="topbar-actions">
        <button
          className="language-button"
          onClick={onToggleLocale}
          aria-label="Change language"
          type="button"
        >
          <Globe2 size={17} />
          <span>{locale === "ar" ? "EN" : "عربي"}</span>
        </button>
        <button
          type="button"
          className="icon-button"
          onClick={onToggleTheme}
          aria-label={
            theme === "dark"
              ? locale === "ar"
                ? "النهار"
                : "Light mode"
              : locale === "ar"
                ? "الليل"
                : "Dark mode"
          }
          title={theme === "dark" ? (locale === "ar" ? "النهار" : "Day") : locale === "ar" ? "الليل" : "Night"}
        >
          {theme === "dark" ? <Sun size={17} /> : <Moon size={17} />}
        </button>
        {actions}
      </div>
    </header>
  );
}
