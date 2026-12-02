"use client";

export type ScopeSpace = {
  id: string;
  name_ar: string;
  name_en: string;
};

export type AccountScope = "all" | string;

type Locale = "ar" | "en";

type Props = {
  locale: Locale;
  spaces: ScopeSpace[];
  scope: AccountScope;
  onChange: (scope: AccountScope) => void;
};

export function AccountScopeBar({ locale, spaces, scope, onChange }: Props) {
  return (
    <label className="account-scope-bar">
      <span>{locale === "ar" ? "عرض" : "Show"}</span>
      <select
        value={scope}
        onChange={(event) => onChange(event.target.value as AccountScope)}
        aria-label={locale === "ar" ? "تصفية الحساب" : "Filter account"}
      >
        <option value="all">{locale === "ar" ? "الكل" : "All"}</option>
        {spaces.map((space) => (
          <option key={space.id} value={space.id}>
            {locale === "ar" ? space.name_ar : space.name_en}
          </option>
        ))}
      </select>
    </label>
  );
}
