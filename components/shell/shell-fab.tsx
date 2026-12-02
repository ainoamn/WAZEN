"use client";

type Locale = "ar" | "en";

type Props = {
  locale: Locale;
  onIncome: () => void;
  onExpense: () => void;
};

export function ShellFab({ locale, onIncome, onExpense }: Props) {
  return (
    <div className="dashboard-fab" role="group" aria-label={locale === "ar" ? "إضافة سريعة" : "Quick add"}>
      <button
        type="button"
        className="fab-income"
        title={locale === "ar" ? "إيراد / مساهمة" : "Income / contribution"}
        aria-label={locale === "ar" ? "إيراد أو مساهمة" : "Income or contribution"}
        onClick={onIncome}
      >
        +
      </button>
      <button
        type="button"
        className="fab-expense"
        title={locale === "ar" ? "مصروف" : "Expense"}
        aria-label={locale === "ar" ? "مصروف" : "Expense"}
        onClick={onExpense}
      >
        −
      </button>
    </div>
  );
}
