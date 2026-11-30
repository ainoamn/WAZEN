"use client";

import { useState, type ReactNode } from "react";
import {
  Download,
  Plus,
  Search,
  Upload,
  WalletCards,
} from "lucide-react";
import { formatMoneyMinor } from "../../lib/money";

type Locale = "ar" | "en";

type Space = {
  id: string;
  name_ar: string;
  name_en: string;
  type: string;
  currency: string;
  balance_minor: number;
  goal_minor: number;
  accent?: string;
  status?: string;
};

type Member = {
  id: string;
  space_id: string;
  display_name: string;
  due_minor: number;
  paid_minor: number;
  extra_minor: number;
  addon_minor?: number;
  status?: string;
  avatar?: string;
};

type Transaction = {
  id: string;
  space_id: string;
  kind: string;
  amount_minor: number;
  occurred_at: string;
  description_ar: string;
  description_en: string;
  status?: string;
};

type PersonalAccount = { id: string; space_id: string; name: string; kind: string; opening_minor: number; balance_minor?: number };
type PersonalRule = {
  id: string;
  space_id: string;
  kind: string;
  name: string;
  amount_minor: number;
  schedule?: string;
  due_day: number;
  paid_minor: number;
  total_minor: number;
  status: string;
  category?: string | null;
};
type PersonalOccurrence = {
  id: string;
  rule_id: string;
  space_id: string;
  period_key: string;
  due_at: string;
  expected_minor: number;
  actual_minor?: number | null;
  status: string;
  rule_name?: string;
  rule_kind?: string;
  rule_category?: string | null;
};
type Holding = { id: string; space_id: string; name: string; kind: string; amount_minor: number; status?: string };

export type FbDashboardSlice = {
  spaces: Space[];
  members: Member[];
  transactions: Transaction[];
  personalAccounts?: PersonalAccount[];
  personalRules?: PersonalRule[];
  personalOccurrences?: PersonalOccurrence[];
  spaceHoldings?: Holding[];
};

function money(minor: number, currency: string, locale: Locale) {
  return formatMoneyMinor(minor, currency, locale);
}

function spaceName(space: Space, locale: Locale) {
  return locale === "ar" ? space.name_ar : space.name_en;
}

function txnName(txn: Transaction, locale: Locale) {
  return locale === "ar" ? txn.description_ar : txn.description_en;
}

function isLive(txn: Transaction) {
  return (txn.status ?? "approved") === "approved";
}

function monthKey(d = new Date()) {
  return d.toISOString().slice(0, 7);
}

function FbCard({ title, actions, children }: { title?: string; actions?: ReactNode; children: ReactNode }) {
  return (
    <article className="fb-card">
      {(title || actions) ? (
        <div className="fb-card-head">
          {title ? <h3>{title}</h3> : <span />}
          {actions}
        </div>
      ) : null}
      {children}
    </article>
  );
}

export function FbAccountsPage({
  data,
  locale,
  onOpenSpace,
  onAddWallet,
  defaultSpaceId,
  onSetDefault,
}: {
  data: FbDashboardSlice;
  locale: Locale;
  onOpenSpace: (space: Space) => void;
  onAddWallet: () => void;
  defaultSpaceId?: string;
  onSetDefault?: (spaceId: string | "all") => void;
}) {
  const spaces = data.spaces.filter((space) => (space.status ?? "active") !== "archived");
  const total = spaces.reduce((sum, space) => sum + space.balance_minor, 0);
  const currency = spaces[0]?.currency ?? "OMR";
  const typeLabel = (type: string) => {
    if (locale === "ar") {
      if (type === "personal") return "شخصية";
      if (type === "household") return "منزل";
      if (type === "trip") return "سفر";
      if (type === "society" || type === "group") return "جمعية";
    }
    return type;
  };
  return (
    <div className="dashboard-stack fb-page fb-accounts-page">
      <article className="fb-card fb-accounts-total">
        <div className="fb-card-head">
          <h3>{locale === "ar" ? "المجموع" : "Total"}</h3>
          <button type="button" className="secondary-button compact" onClick={onAddWallet}><Plus size={14} />{locale === "ar" ? "حساب" : "Account"}</button>
        </div>
        <b className={`fb-total-balance${total < 0 ? " amount-negative" : " amount-positive"}`}>{money(total, currency, locale)}</b>
        <small className="fb-card-note">{locale === "ar" ? "كل جمعية/محفظة حساب منفصل — بلا خلط" : "Each circle/wallet is a separate account"}</small>
      </article>
      <div className="fb-account-cards">
        {spaces.map((space) => {
          const isDefault = defaultSpaceId === space.id;
          return (
            <article key={space.id} className={`fb-account-card is-static${isDefault ? " is-default" : ""}`}>
              <button type="button" className="fb-account-card-main" onClick={() => onOpenSpace(space)}>
                <div className="fb-txn-line">
                  <strong>{spaceName(space, locale)}</strong>
                  <b className={space.balance_minor < 0 ? "amount-negative" : "amount-positive"}>{money(space.balance_minor, space.currency, locale)}</b>
                </div>
                <small>{typeLabel(space.type)}</small>
              </button>
              <footer className="fb-account-card-footer">
                <label className="fb-default-toggle">
                  <input
                    type="checkbox"
                    checked={isDefault}
                    onChange={() => onSetDefault?.(isDefault ? "all" : space.id)}
                  />
                  <span>{locale === "ar" ? "الافتراضي" : "Default"}</span>
                </label>
                <button type="button" className="item-mini" aria-label={locale === "ar" ? "فتح" : "Open"} onClick={() => onOpenSpace(space)}><Search size={16} /></button>
              </footer>
            </article>
          );
        })}
        {!spaces.length ? (
          <div className="empty-state"><WalletCards size={22} /><span>{locale === "ar" ? "لا حسابات بعد." : "No accounts yet."}</span></div>
        ) : null}
      </div>
    </div>
  );
}

export function FbDebtsPage({ data, locale }: { data: FbDashboardSlice; locale: Locale }) {
  const currency = data.spaces[0]?.currency ?? "OMR";
  const rows = data.members
    .map((member) => {
      const remain = member.due_minor - member.paid_minor;
      const base = Math.max(member.due_minor, member.paid_minor, 1);
      const progress = Math.min(100, Math.round((member.paid_minor / base) * 100));
      return { member, remain, progress };
    })
    .filter((row) => row.remain !== 0 || row.member.due_minor > 0);
  const total = rows.reduce((sum, row) => sum + row.remain, 0);
  return (
    <div className="dashboard-stack fb-page">
      {rows.map((row) => (
        <article key={row.member.id} className="fb-debt-card">
          <header>
            <strong>{row.remain >= 0
              ? (locale === "ar" ? `دين: ${row.member.display_name} ➜ الحساب` : `Debt: ${row.member.display_name} → account`)
              : (locale === "ar" ? `سلف: الحساب ➜ ${row.member.display_name}` : `Credit: account → ${row.member.display_name}`)}</strong>
            <span>{row.progress}%</span>
          </header>
          <div className="fb-debt-progress"><span style={{ width: `${row.progress}%` }} /></div>
          <div className="fb-budget-amounts">
            <span>{money(0, currency, locale)}</span>
            <b>{money(row.member.paid_minor, currency, locale)}</b>
            <b>{money(row.member.due_minor, currency, locale)}</b>
          </div>
          <p className="fb-debt-remain">{locale === "ar" ? "المبلغ المتبقي:" : "Remaining:"} <strong>{money(Math.abs(row.remain), currency, locale)}</strong></p>
        </article>
      ))}
      {!rows.length ? <p className="modal-note">{locale === "ar" ? "لا ديون أو سلف ظاهرة." : "No debts or credits yet."}</p> : null}
      <div className="fb-ledger-total">
        <b>{locale === "ar" ? "المبلغ المتبقي (المجموع):" : "Remaining (total):"} {money(-Math.abs(total), currency, locale)}</b>
      </div>
    </div>
  );
}

export function FbCreditCardsPage({ data, locale }: { data: FbDashboardSlice; locale: Locale }) {
  const cards = (data.personalAccounts ?? []).filter((account) => /card|credit|بطاقة/i.test(`${account.kind} ${account.name}`));
  const due = cards.reduce((sum, account) => sum + Math.min(0, account.balance_minor ?? account.opening_minor), 0);
  const currency = data.spaces.find((space) => space.type === "personal")?.currency ?? data.spaces[0]?.currency ?? "OMR";
  return (
    <div className="dashboard-stack fb-page">
      <FbCard title={locale === "ar" ? "بطاقات الائتمان" : "Credit cards"}>
        <div className="fb-summary-row fb-summary-total">
          <span>{locale === "ar" ? "المبلغ المستحق" : "Amount due"}</span>
          <b className={due < 0 ? "amount-negative" : ""}>{money(due, currency, locale)}</b>
        </div>
        {cards.length ? cards.map((card) => {
          const bal = card.balance_minor ?? card.opening_minor;
          return (
            <div key={card.id} className="fb-debt-card" style={{ marginTop: 10 }}>
              <header>
                <strong>{card.name}</strong>
                <small>{card.kind}</small>
              </header>
              <small>{new Date(new Date().getFullYear(), new Date().getMonth(), 1).toLocaleDateString(locale === "ar" ? "ar-OM" : "en-GB")} — {new Date(new Date().getFullYear(), new Date().getMonth() + 1, 0).toLocaleDateString(locale === "ar" ? "ar-OM" : "en-GB")}</small>
              <p className={`fb-debt-remain${bal < 0 ? " is-debit" : ""}`}>
                {locale === "ar" ? "المبلغ المستحق:" : "Amount due:"} <strong>{money(Math.abs(Math.min(0, bal)), currency, locale)}</strong>
              </p>
              <b className={bal < 0 ? "amount-negative" : "amount-positive"}>{money(bal, currency, locale)}</b>
            </div>
          );
        }) : (
          <p className="modal-note">{locale === "ar" ? "لا بطاقات ائتمان مسجّلة بعد. أضف حساباً من نوع بطاقة في المحفظة الشخصية." : "No credit cards yet. Add a card-type account in the personal wallet."}</p>
        )}
      </FbCard>
    </div>
  );
}

export function FbSubscriptionsPage({ data, locale }: { data: FbDashboardSlice; locale: Locale }) {
  const rules = (data.personalRules ?? []).filter((rule) => rule.status === "active" && (rule.kind === "expense" || rule.kind === "bill" || /اشتراك|sub/i.test(rule.name)));
  const month = rules.reduce((sum, rule) => sum + rule.amount_minor, 0);
  const currency = data.spaces.find((space) => space.type === "personal")?.currency ?? "OMR";
  return (
    <div className="dashboard-stack fb-page">
      <FbCard title={locale === "ar" ? "الاشتراكات" : "Subscriptions"}>
        <div className="fb-summary-row"><span>{locale === "ar" ? "رقم" : "Count"}</span><b>{rules.length}</b></div>
        <div className="fb-summary-row"><span>{locale === "ar" ? "الأيام الـ 30 القادمة" : "Next 30 days"}</span><b className="amount-negative">{money(-Math.abs(month), currency, locale)}</b></div>
        <div className="fb-summary-row"><span>{locale === "ar" ? "المتوسط الشهري" : "Monthly average"}</span><b className="amount-negative">{money(-Math.abs(month), currency, locale)}</b></div>
        <div className="fb-summary-row fb-summary-total"><span>{locale === "ar" ? "الأيام الـ 365 القادمة" : "Next 365 days"}</span><b className="amount-negative">{money(-Math.abs(month) * 12, currency, locale)}</b></div>
        <p className="modal-note">{locale === "ar" ? "الاشتراكات تستند إلى المعاملات المجدولة." : "Subscriptions come from scheduled transactions."}</p>
      </FbCard>
      {rules.map((rule) => {
        const progress = rule.total_minor > 0 ? Math.min(100, Math.round((rule.paid_minor / rule.total_minor) * 100)) : 0;
        return (
          <article key={rule.id} className="fb-debt-card">
            <header>
              <strong>{rule.name}</strong>
              <small>{rule.schedule || (locale === "ar" ? `يوم ${rule.due_day}` : `Day ${rule.due_day}`)}</small>
            </header>
            <div className="fb-debt-progress"><span style={{ width: `${progress}%` }} /></div>
            <div className="fb-debt-meta">
              <span>{progress}%</span>
              <b>{money(rule.amount_minor, currency, locale)} / {locale === "ar" ? "شهر" : "mo"}</b>
            </div>
          </article>
        );
      })}
      {!rules.length ? <p className="modal-note">{locale === "ar" ? "لا اشتراكات متكررة بعد. أضف قواعد مصروف في المحفظة الشخصية." : "No subscriptions yet. Add recurring expense rules in the personal wallet."}</p> : null}
    </div>
  );
}

export function FbScheduledPage({ data, locale }: { data: FbDashboardSlice; locale: Locale }) {
  const rows = [...(data.personalOccurrences ?? [])]
    .filter((row) => row.status !== "skipped")
    .sort((a, b) => String(a.due_at).localeCompare(String(b.due_at)))
    .slice(0, 80);
  const currency = data.spaces[0]?.currency ?? "OMR";
  const signed = (row: PersonalOccurrence) => row.rule_kind === "income" ? row.expected_minor : -Math.abs(row.expected_minor);
  const thisKey = monthKey();
  const nextDate = new Date();
  nextDate.setUTCMonth(nextDate.getUTCMonth() + 1);
  const nextKey = nextDate.toISOString().slice(0, 7);
  const total = rows.reduce((sum, row) => sum + signed(row), 0);
  const thisMonth = rows.filter((row) => String(row.due_at).startsWith(thisKey)).reduce((sum, row) => sum + signed(row), 0);
  const nextMonth = rows.filter((row) => String(row.due_at).startsWith(nextKey)).reduce((sum, row) => sum + signed(row), 0);
  return (
    <div className="dashboard-stack fb-page">
      <article className="fb-card fb-ledger-card">
        <div className="fb-ledger-total">
          <span>{locale === "ar" ? `معاملات: ${rows.length}` : `Transactions: ${rows.length}`}</span>
          <b className={total < 0 ? "amount-negative" : "amount-positive"}>{locale === "ar" ? "المجموع:" : "Total:"} {money(total, currency, locale)}</b>
        </div>
        <div className="fb-ledger-list">
          {rows.map((row) => {
            const positive = row.rule_kind === "income";
            const space = data.spaces.find((item) => item.id === row.space_id);
            return (
              <div key={row.id} className={`fb-ledger-row is-${positive ? "income" : "expense"}`}>
                <div>
                  <strong>{row.rule_name || row.period_key}{row.rule_category ? ` (${locale === "ar" ? "اشتراك" : "subscription"})` : ""}</strong>
                  <small>{space ? spaceName(space, locale) : ""} · {new Date(row.due_at).toLocaleDateString(locale === "ar" ? "ar-OM" : "en-GB")}</small>
                </div>
                <b className={positive ? "amount-positive" : "amount-negative"}>{money(positive ? row.expected_minor : -Math.abs(row.expected_minor), currency, locale)}</b>
              </div>
            );
          })}
          {!rows.length ? <p className="modal-note">{locale === "ar" ? "لا معاملات مجدولة." : "No scheduled items."}</p> : null}
        </div>
        <div className="fb-ledger-total"><span>{locale === "ar" ? "هذا الشهر" : "This month"}</span><b className={thisMonth < 0 ? "amount-negative" : "amount-positive"}>{money(thisMonth, currency, locale)}</b></div>
        <div className="fb-ledger-total"><span>{locale === "ar" ? "الشهر القادم" : "Next month"}</span><b className={nextMonth < 0 ? "amount-negative" : "amount-positive"}>{money(nextMonth, currency, locale)}</b></div>
      </article>
    </div>
  );
}

export function FbBudgetsPage({ data, locale }: { data: FbDashboardSlice; locale: Locale }) {
  const currency = data.spaces[0]?.currency ?? "OMR";
  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const monthEnd = new Date(now.getFullYear(), now.getMonth() + 1, 0);
  const weekStart = new Date(now);
  weekStart.setDate(now.getDate() - ((now.getDay() + 6) % 7));
  const weekEnd = new Date(weekStart);
  weekEnd.setDate(weekStart.getDate() + 6);
  const spendBetween = (from: Date, to: Date, name: string) => data.transactions
    .filter((row) => isLive(row) && row.kind === "expense")
    .filter((row) => {
      const at = new Date(row.occurred_at);
      const label = `${row.description_ar} ${row.description_en}`;
      return at >= from && at <= to && label.includes(name);
    })
    .reduce((sum, row) => sum + Math.abs(row.amount_minor), 0);
  const rules = (data.personalRules ?? []).filter((rule) => rule.status === "active" && rule.kind !== "income");
  const cards = (period: "week" | "month") => {
    const from = period === "week" ? weekStart : monthStart;
    const to = period === "week" ? weekEnd : monthEnd;
    const source = rules.filter((rule) => period === "week" ? /week|أسبوع/i.test(`${rule.schedule ?? ""}`) : !/week|أسبوع/i.test(`${rule.schedule ?? ""}`));
    const list = (source.length ? source : period === "month" ? rules : []).map((rule) => {
      const limit = period === "week" ? Math.round((rule.amount_minor || 0) / 4) : (rule.amount_minor || rule.total_minor || 0);
      const spent = spendBetween(from, to, rule.name) || (period === "month" ? rule.paid_minor : 0);
      const safeLimit = Math.max(limit, 1);
      return {
        id: `${period}-${rule.id}`,
        name: rule.name,
        from,
        to,
        spent,
        limit: limit || spent,
        progress: Math.min(100, Math.round((spent / safeLimit) * 100)),
        remain: Math.max(0, (limit || spent) - spent),
      };
    });
    return list;
  };
  const weekly = cards("week");
  const monthly = cards("month");
  const monthSpent = monthly.reduce((sum, row) => sum + row.spent, 0);
  const monthLimit = monthly.reduce((sum, row) => sum + row.limit, 0);
  const section = (title: string, rows: ReturnType<typeof cards>) => (
    <section className="fb-budget-section">
      <div className="fb-ledger-month"><strong>{title}</strong></div>
      {rows.map((row) => (
        <article key={row.id} className="fb-budget-card">
          <header>
            <strong>{row.name}</strong>
            <span>{row.progress}%</span>
          </header>
          <small>{row.from.toLocaleDateString(locale === "ar" ? "ar-OM" : "en-GB")} — {row.to.toLocaleDateString(locale === "ar" ? "ar-OM" : "en-GB")}</small>
          <div className="fb-debt-progress"><span style={{ width: `${row.progress}%` }} /></div>
          <div className="fb-budget-amounts">
            <span>{money(0, currency, locale)}</span>
            <b className="amount-negative">{money(row.spent, currency, locale)}</b>
            <b>{money(row.limit, currency, locale)}</b>
          </div>
          <p>{locale === "ar" ? "المبلغ المتبقي:" : "Remaining:"} <strong>{money(row.remain, currency, locale)}</strong></p>
        </article>
      ))}
      {!rows.length ? <p className="modal-note">{locale === "ar" ? "لا ميزانيات في هذا القسم." : "No budgets in this section."}</p> : null}
    </section>
  );
  return (
    <div className="dashboard-stack fb-page">
      {section(locale === "ar" ? "الميزانيات الأسبوعية" : "Weekly budgets", weekly)}
      {section(locale === "ar" ? "الميزانيات الشهرية" : "Monthly budgets", monthly)}
      <div className="fb-ledger-total">
        <b>{money(monthSpent, currency, locale)} / {money(monthLimit, currency, locale)}</b>
      </div>
    </div>
  );
}

export function FbGoalsPage({ data, locale, onOpenSpace }: { data: FbDashboardSlice; locale: Locale; onOpenSpace: (space: Space) => void }) {
  const goals = data.spaces.filter((space) => Number(space.goal_minor) > 0);
  return (
    <div className="dashboard-stack fb-page">
      <FbCard title={locale === "ar" ? "الأهداف" : "Goals"}>
        {goals.map((space) => {
          const progress = Math.min(100, Math.round((Math.max(0, space.balance_minor) / Math.max(1, space.goal_minor)) * 100));
          const remain = Math.max(0, space.goal_minor - Math.max(0, space.balance_minor));
          return (
            <article key={space.id} className="fb-goal-square">
              <header>
                <strong>{spaceName(space, locale)}</strong>
                <small>{locale === "ar" ? "كل الحسابات" : "All accounts"}</small>
              </header>
              <div className="fb-goal-body">
                <div>
                  <small>{locale === "ar" ? "المبلغ المراد الوصول إليه" : "Target"}</small>
                  <b>{money(space.goal_minor, space.currency, locale)}</b>
                  <small>{locale === "ar" ? "المبلغ المتبقي" : "Remaining"}</small>
                  <b>{progress >= 100 ? (locale === "ar" ? "تم تحقيق الهدف!" : "Goal reached!") : money(remain, space.currency, locale)}</b>
                </div>
                <div className="fb-goal-donut" aria-hidden="true">
                  <svg width="100" height="100" viewBox="0 0 36 36">
                    <path stroke="#E0E0E0" strokeWidth="3.2" fill="none" d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831" />
                    <path stroke="#4CAF50" strokeWidth="3.2" strokeLinecap="round" fill="none" strokeDasharray={`${progress}, 100`} d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831" />
                  </svg>
                  <span>{progress}%</span>
                  <b>{money(Math.max(0, space.balance_minor), space.currency, locale)}</b>
                </div>
              </div>
              <button type="button" className="item-mini" onClick={() => onOpenSpace(space)}><Search size={16} /></button>
            </article>
          );
        })}
        {!goals.length ? <p className="modal-note">{locale === "ar" ? "لا أهداف مالية على المحافظ بعد." : "No wallet goals yet."}</p> : null}
      </FbCard>
    </div>
  );
}

export function FbCalendarPage({ data, locale }: { data: FbDashboardSlice; locale: Locale }) {
  const now = new Date();
  const [cursor, setCursor] = useState(() => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)));
  const year = cursor.getUTCFullYear();
  const month = cursor.getUTCMonth();
  const keyPrefix = `${year}-${String(month + 1).padStart(2, "0")}`;
  const daysInMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const startWeekday = new Date(Date.UTC(year, month, 1)).getUTCDay();
  const byDay = new Map<number, number>();
  for (const txn of data.transactions.filter((row) => isLive(row) && row.occurred_at.startsWith(keyPrefix))) {
    const day = Number(txn.occurred_at.slice(8, 10));
    const signed = ["income", "contribution"].includes(txn.kind) ? txn.amount_minor : -txn.amount_minor;
    byDay.set(day, (byDay.get(day) ?? 0) + signed);
  }
  const currency = data.spaces[0]?.currency ?? "OMR";
  const [selected, setSelected] = useState(now.getUTCDate());
  const dayTxns = data.transactions.filter((row) => isLive(row) && row.occurred_at.startsWith(`${keyPrefix}-${String(selected).padStart(2, "0")}`));
  const label = new Intl.DateTimeFormat(locale === "ar" ? "ar-OM" : "en-GB", { month: "long", year: "numeric", timeZone: "UTC" }).format(cursor);
  const cells: Array<number | null> = [];
  for (let i = 0; i < ((startWeekday + 6) % 7); i += 1) cells.push(null);
  for (let d = 1; d <= daysInMonth; d += 1) cells.push(d);
  return (
    <div className="dashboard-stack fb-page">
      <FbCard
        title={label}
        actions={(
          <div className="section-title-actions">
            <button type="button" className="secondary-button compact" onClick={() => setCursor(new Date(Date.UTC(year, month - 1, 1)))}>‹</button>
            <button type="button" className="secondary-button compact" onClick={() => setCursor(new Date(Date.UTC(year, month + 1, 1)))}>›</button>
          </div>
        )}
      >
        <div className="fb-cal-grid">
          {(locale === "ar" ? ["اثن", "ثلا", "أرب", "خمي", "جمع", "سبت", "أحد"] : ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]).map((d) => <span key={d} className="fb-cal-head">{d}</span>)}
          {cells.map((day, index) => (
            <button
              type="button"
              key={`${index}-${day}`}
              className={`fb-cal-cell${!day ? " is-empty" : ""}${day === selected ? " is-selected" : ""}`}
              disabled={!day}
              onClick={() => day && setSelected(day)}
            >
              {day ? <b>{day}</b> : null}
              {day && byDay.has(day) ? <small className={(byDay.get(day) ?? 0) < 0 ? "amount-negative" : "amount-positive"}>{money(byDay.get(day) ?? 0, currency, locale)}</small> : null}
            </button>
          ))}
        </div>
      </FbCard>
      <FbCard title={locale === "ar" ? `يوم ${selected}` : `Day ${selected}`}>
        <div className="fb-summary-row"><span>{locale === "ar" ? "الإيرادات" : "Income"}</span><b className="amount-positive">{money(dayTxns.filter((row) => ["income", "contribution"].includes(row.kind)).reduce((sum, row) => sum + row.amount_minor, 0), currency, locale)}</b></div>
        <div className="fb-summary-row"><span>{locale === "ar" ? "المصاريف" : "Expenses"}</span><b className="amount-negative">{money(-dayTxns.filter((row) => row.kind === "expense").reduce((sum, row) => sum + row.amount_minor, 0), currency, locale)}</b></div>
        <div className="transaction-list">
          {dayTxns.map((txn) => {
            const space = data.spaces.find((item) => item.id === txn.space_id);
            const positive = ["income", "contribution"].includes(txn.kind);
            return (
              <div key={txn.id} className="transaction-row">
                <div>
                  <strong>{txnName(txn, locale)}</strong>
                  <small>{space ? spaceName(space, locale) : txn.space_id}</small>
                </div>
                <b className={positive ? "amount-positive" : "amount-negative"}>
                  {money(positive ? txn.amount_minor : -txn.amount_minor, space?.currency ?? currency, locale)}
                </b>
              </div>
            );
          })}
          {!dayTxns.length ? <p className="modal-note">{locale === "ar" ? "لا عمليات في هذا اليوم." : "No transactions on this day."}</p> : null}
        </div>
      </FbCard>
    </div>
  );
}

type LocalPersonDebt = {
  id: string;
  kind: "debt" | "loan";
  person: string;
  amountMinor: number;
  paidMinor: number;
  spaceId?: string;
};

function readLocalPersonDebts(): LocalPersonDebt[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem("wazen-person-debts");
    if (!raw) return [];
    const parsed = JSON.parse(raw) as LocalPersonDebt[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function isFbCreditCard(account: PersonalAccount) {
  return account.kind === "credit" || /card|credit|بطاقة/i.test(`${account.kind} ${account.name}`);
}

export function FbNetWorthPage({ data, locale }: { data: FbDashboardSlice; locale: Locale }) {
  const [personDebts] = useState<LocalPersonDebt[]>(() => readLocalPersonDebts());
  const currency = data.spaces[0]?.currency ?? "OMR";
  const you = locale === "ar" ? "أنت" : "You";
  const activeSpaces = data.spaces.filter((space) => (space.status ?? "active") !== "archived");
  const spaceIds = new Set(activeSpaces.map((space) => space.id));
  const creditCards = (data.personalAccounts ?? []).filter((account) => spaceIds.has(account.space_id) && isFbCreditCard(account));
  const liquidity = activeSpaces.reduce((sum, space) => sum + Math.max(0, space.balance_minor), 0);
  const holdingRows = (data.spaceHoldings ?? []).filter((row) => spaceIds.has(row.space_id) && (row.status ?? "active") === "active");
  const holdings = holdingRows.reduce((sum, row) => sum + row.amount_minor, 0);
  const scopedPersonDebts = personDebts.filter((row) => {
    if (row.spaceId) return spaceIds.has(row.spaceId);
    return spaceIds.size !== 1;
  });

  const memberLoans = data.members
    .filter((member) => spaceIds.has(member.space_id))
    .map((member) => {
      const remain = member.paid_minor + member.extra_minor + Number(member.addon_minor ?? 0) - member.due_minor;
      return { id: member.id, name: member.display_name, remain, paid: member.paid_minor, due: member.due_minor };
    })
    .filter((row) => row.remain > 0);
  const memberDebts = data.members
    .filter((member) => spaceIds.has(member.space_id))
    .map((member) => {
      const remain = member.due_minor - member.paid_minor;
      return { id: member.id, name: member.display_name, remain, paid: member.paid_minor, due: member.due_minor };
    })
    .filter((row) => row.remain > 0);

  const personLoans = scopedPersonDebts.filter((row) => row.kind === "loan").map((row) => ({
    id: row.id,
    name: row.person,
    remain: Math.max(0, row.amountMinor - row.paidMinor),
    paid: row.paidMinor,
    due: row.amountMinor,
  })).filter((row) => row.remain > 0 || row.due > 0);
  const personOwed = scopedPersonDebts.filter((row) => row.kind === "debt").map((row) => ({
    id: row.id,
    name: row.person,
    remain: Math.max(0, row.amountMinor - row.paidMinor),
    paid: row.paidMinor,
    due: row.amountMinor,
  })).filter((row) => row.remain > 0 || row.due > 0);

  const lendingRows = [
    ...memberLoans.map((row) => ({
      id: `m-loan-${row.id}`,
      title: locale === "ar" ? `${you} ➜ ${row.name}` : `${you} → ${row.name}`,
      remain: row.remain,
      progress: Math.min(100, Math.round((row.paid / Math.max(row.due, row.paid, 1)) * 100)),
    })),
    ...personLoans.map((row) => ({
      id: `p-loan-${row.id}`,
      title: locale === "ar" ? `${you} ➜ ${row.name}` : `${you} → ${row.name}`,
      remain: row.remain,
      progress: Math.min(100, Math.round((row.paid / Math.max(row.due, 1)) * 100)),
    })),
  ];
  const debtRows = [
    ...memberDebts.map((row) => ({
      id: `m-debt-${row.id}`,
      title: locale === "ar" ? `${row.name} ➜ ${you}` : `${row.name} → ${you}`,
      remain: row.remain,
      paid: row.paid,
      due: row.due,
      progress: Math.min(100, Math.round((row.paid / Math.max(row.due, 1)) * 100)),
    })),
    ...personOwed.map((row) => ({
      id: `p-debt-${row.id}`,
      title: locale === "ar" ? `${row.name} ➜ ${you}` : `${row.name} → ${you}`,
      remain: row.remain,
      paid: row.paid,
      due: row.due,
      progress: Math.min(100, Math.round((row.paid / Math.max(row.due, 1)) * 100)),
    })),
  ];

  const lending = lendingRows.reduce((sum, row) => sum + row.remain, 0);
  const debtsTotal = debtRows.reduce((sum, row) => sum + row.remain, 0);
  const cardLiability = creditCards.reduce((sum, card) => sum + Math.max(0, -(card.balance_minor ?? card.opening_minor)), 0);
  const assets = Math.max(0, liquidity) + holdings + lending;
  const liabilities = debtsTotal + cardLiability;
  const net = assets - liabilities;

  const dayNets = new Map<string, number>();
  for (const txn of data.transactions.filter((row) => isLive(row) && spaceIds.has(row.space_id))) {
    const key = txn.occurred_at.slice(0, 10);
    const signed = ["income", "contribution"].includes(txn.kind)
      ? Math.abs(txn.amount_minor)
      : (txn.kind === "expense" || txn.kind === "reimbursement" ? -Math.abs(txn.amount_minor) : 0);
    dayNets.set(key, (dayNets.get(key) ?? 0) + signed);
  }
  const days: string[] = [];
  const cursor = new Date();
  for (let i = 29; i >= 0; i -= 1) {
    const d = new Date(cursor.getFullYear(), cursor.getMonth(), cursor.getDate() - i);
    days.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`);
  }
  let running = net - days.reduce((sum, key) => sum + (dayNets.get(key) ?? 0), 0);
  const series = days.map((key) => {
    running += dayNets.get(key) ?? 0;
    return { key, value: running, label: key.replace(/-/g, "/") };
  });
  const minV = Math.min(...series.map((row) => row.value));
  const maxV = Math.max(...series.map((row) => row.value), minV + 1);
  const span = Math.max(1, maxV - minV);
  const points = series.map((row, index) => ({
    x: series.length <= 1 ? 0 : (index / (series.length - 1)) * 320,
    y: 120 - ((row.value - minV) / span) * 100,
  }));
  const line = points.map((point, index) => `${index === 0 ? "M" : "L"}${point.x},${point.y}`).join(" ");
  const area = `${line} L${points[points.length - 1]?.x ?? 0},130 L0,130 Z`;

  return (
    <div className="dashboard-stack fb-page fb-networth-page">
      <div className="fb-networth-top">
        <article className="fb-card fb-networth-hero">
          <h3>{locale === "ar" ? "صافي الثروة" : "Net worth"}</h3>
          <b className={`fb-networth-total${net < 0 ? " amount-negative" : " amount-positive"}`}>{money(net, currency, locale)}</b>
          <p className="modal-note">
            {locale === "ar"
              ? "صافي الثروة هو قيمة كل ما تملكه (الأصول) مطروحاً منه كل ما عليك (الالتزامات)."
              : "Net worth is everything you own (assets) minus everything you owe (liabilities)."}
          </p>
        </article>
        <article className="fb-card fb-networth-chart">
          <h3>{locale === "ar" ? "صافي الثروة عبر الوقت" : "Net worth over time"}</h3>
          <svg className="fb-area-svg" viewBox="0 0 320 130" preserveAspectRatio="none" aria-hidden>
            <defs>
              <linearGradient id="fbNetFill" x1="0" x2="0" y1="0" y2="1">
                <stop offset="0%" stopColor="#43a047" stopOpacity="0.35" />
                <stop offset="100%" stopColor="#43a047" stopOpacity="0.04" />
              </linearGradient>
            </defs>
            <path d={area} fill="url(#fbNetFill)" />
            <path d={line} fill="none" stroke="#43a047" strokeWidth="2.5" />
          </svg>
          <div className="fb-area-labels">
            <span>{series[0]?.label}</span>
            <span>{series[series.length - 1]?.label}</span>
          </div>
        </article>
      </div>

      <div className="fb-networth-cols">
        <article className="fb-card fb-networth-col is-assets">
          <header className="fb-networth-col-head">
            <h3>{locale === "ar" ? "الأصول" : "Assets"}</h3>
            <b className="amount-positive">{money(assets, currency, locale)}</b>
          </header>

          <section className="fb-networth-section">
            <div className="fb-summary-row"><span>{locale === "ar" ? "السيولة / الاستثمارات" : "Liquidity / investments"}</span><b>{money(Math.max(0, liquidity), currency, locale)}</b></div>
            {activeSpaces.slice(0, 8).map((space) => (
              <div key={space.id} className="fb-networth-sub"><span>{spaceName(space, locale)}</span><b>{money(space.balance_minor, space.currency, locale)}</b></div>
            ))}
          </section>

          <section className="fb-networth-section">
            <div className="fb-summary-row"><span>{locale === "ar" ? "سلف" : "Lending"}</span><b className="amount-positive">{money(lending, currency, locale)}</b></div>
            {lendingRows.map((row) => (
              <div key={row.id} className="fb-networth-progress">
                <div className="fb-summary-row"><span>{row.title}</span><b>{money(row.remain, currency, locale)}</b></div>
                <div className="fb-debt-progress"><span style={{ width: `${row.progress}%` }} /></div>
                <small>{row.progress}%</small>
              </div>
            ))}
            {!lendingRows.length ? <p className="modal-note">{locale === "ar" ? "لا سلف مسجّلة." : "No lending yet."}</p> : null}
          </section>

          <section className="fb-networth-section">
            <div className="fb-summary-row"><span>{locale === "ar" ? "الممتلكات" : "Properties"}</span><b>{money(holdings, currency, locale)}</b></div>
            {holdingRows.map((row) => (
              <div key={row.id} className="fb-networth-sub"><span>{row.name}</span><b>{money(row.amount_minor, currency, locale)}</b></div>
            ))}
            {!holdingRows.length ? <p className="modal-note">{locale === "ar" ? "أضف ممتلكات من إعداد المحفظة." : "Add holdings from wallet setup."}</p> : null}
          </section>
        </article>

        <article className="fb-card fb-networth-col is-liabilities">
          <header className="fb-networth-col-head">
            <h3>{locale === "ar" ? "الالتزامات" : "Liabilities"}</h3>
            <b className="amount-negative">{money(-liabilities, currency, locale)}</b>
          </header>

          <section className="fb-networth-section">
            <div className="fb-summary-row"><span>{locale === "ar" ? "بطاقات الائتمان" : "Credit cards"}</span><b className="amount-negative">{money(-cardLiability, currency, locale)}</b></div>
            {creditCards.map((card) => {
              const bal = card.balance_minor ?? card.opening_minor;
              return (
                <div key={card.id} className="fb-networth-sub">
                  <span>{card.name}</span>
                  <b className={bal < 0 ? "amount-negative" : ""}>{money(bal < 0 ? bal : -Math.abs(bal), currency, locale)}</b>
                </div>
              );
            })}
            {!creditCards.length ? <p className="modal-note">{locale === "ar" ? "لا بطاقات ائتمان." : "No credit cards."}</p> : null}
          </section>

          <section className="fb-networth-section">
            <div className="fb-summary-row"><span>{locale === "ar" ? "ديون" : "Debts"}</span><b className="amount-negative">{money(-debtsTotal, currency, locale)}</b></div>
            {debtRows.map((row) => (
              <div key={row.id} className="fb-networth-progress">
                <div className="fb-summary-row"><span>{row.title}</span><b className="amount-negative">{money(-row.remain, currency, locale)}</b></div>
                <div className="fb-debt-progress is-debt"><span style={{ width: `${row.progress}%` }} /></div>
                <small>{row.progress}% · {money(row.paid, currency, locale)} / {money(row.due, currency, locale)}</small>
              </div>
            ))}
            {!debtRows.length ? <p className="modal-note">{locale === "ar" ? "لا ديون مسجّلة." : "No debts yet."}</p> : null}
          </section>
        </article>
      </div>
    </div>
  );
}

const CHART_COLORS = ["#e53935", "#fb8c00", "#43a047", "#1e88e5", "#8e24aa", "#00897b", "#6d4c41", "#3949ab", "#f4511e", "#7e57c2", "#546e7a", "#c0ca33"];

function presetRange(preset: "7" | "month" | "30" | "prev") {
  const now = new Date();
  if (preset === "prev") {
    const start = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const end = new Date(now.getFullYear(), now.getMonth(), 0, 23, 59, 59);
    return { start, end };
  }
  const end = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59);
  const start = new Date(end);
  if (preset === "7") start.setDate(end.getDate() - 6);
  else if (preset === "30") start.setDate(end.getDate() - 29);
  else start.setDate(1);
  start.setHours(0, 0, 0, 0);
  return { start, end };
}

function inRange(iso: string, start: Date, end: Date) {
  const at = new Date(iso);
  return at >= start && at <= end;
}

function regress(values: number[]) {
  const n = values.length;
  if (n < 2) return { slope: 0, intercept: values[0] ?? 0 };
  const xMean = (n - 1) / 2;
  const yMean = values.reduce((sum, value) => sum + value, 0) / n;
  let num = 0;
  let den = 0;
  for (let index = 0; index < n; index += 1) {
    num += (index - xMean) * (values[index] - yMean);
    den += (index - xMean) ** 2;
  }
  const slope = den ? num / den : 0;
  return { slope, intercept: yMean - slope * xMean };
}

export function FbFinanceAlerts({ data, locale }: { data: FbDashboardSlice; locale: Locale }) {
  const currency = data.spaces[0]?.currency ?? "OMR";
  const now = Date.now();
  const alerts: Array<{ id: string; tone: "danger" | "warning" | "info"; text: string }> = [];
  for (const space of data.spaces) {
    if (space.balance_minor < 0) {
      alerts.push({
        id: `bal-${space.id}`,
        tone: "danger",
        text: locale === "ar"
          ? `رصيد «${spaceName(space, locale)}» سالب: ${money(space.balance_minor, space.currency, locale)}`
          : `“${spaceName(space, locale)}” is negative: ${money(space.balance_minor, space.currency, locale)}`,
      });
    }
  }
  for (const rule of data.personalRules ?? []) {
    if (rule.status !== "active" || rule.kind === "income") continue;
    const limit = rule.amount_minor || rule.total_minor;
    if (limit > 0 && rule.paid_minor > limit) {
      alerts.push({
        id: `budget-${rule.id}`,
        tone: "warning",
        text: locale === "ar"
          ? `تجاوزت ميزانية «${rule.name}»: ${money(rule.paid_minor, currency, locale)} من ${money(limit, currency, locale)}`
          : `Budget “${rule.name}” is over: ${money(rule.paid_minor, currency, locale)} of ${money(limit, currency, locale)}`,
      });
    }
  }
  for (const row of data.personalOccurrences ?? []) {
    if (row.status === "skipped" || row.status === "paid" || row.actual_minor) continue;
    const due = new Date(row.due_at).getTime();
    if (!Number.isFinite(due)) continue;
    const days = Math.ceil((due - now) / 86_400_000);
    if (days >= 0 && days <= 7) {
      alerts.push({
        id: `due-${row.id}`,
        tone: "info",
        text: locale === "ar"
          ? `موعد «${row.rule_name || row.period_key}» خلال ${days} يوم — ${money(row.expected_minor, currency, locale)}`
          : `“${row.rule_name || row.period_key}” is due in ${days} day(s) — ${money(row.expected_minor, currency, locale)}`,
      });
    }
  }
  if (!alerts.length) return null;
  return (
    <article className="fb-card fb-alerts">
      <h3>{locale === "ar" ? "تنبيهات" : "Alerts"}</h3>
      {alerts.slice(0, 6).map((alert) => <p key={alert.id} className={`fb-alert is-${alert.tone}`}>{alert.text}</p>)}
    </article>
  );
}

const CHART_CATS: Array<{ id: string; ar: string; en: string; color: string; keys: string[] }> = [
  { id: "shopping", ar: "تسوّق", en: "Shopping", color: "#e53935", keys: ["تسوق", "تسوّق", "shopping", "clothes", "ملابس"] },
  { id: "home", ar: "المنزل", en: "Home", color: "#fb8c00", keys: ["منزل", "home", "rent", "إيجار", "كهرباء", "electric"] },
  { id: "food", ar: "الطعام/المشروبات", en: "Food/Drinks", color: "#fdd835", keys: ["طعام", "مشروب", "food", "dining", "مطعم"] },
  { id: "transport", ar: "وسائل النقل", en: "Transport", color: "#43a047", keys: ["نقل", "transport", "بنزين", "fuel", "taxi", "سيارة"] },
  { id: "health", ar: "الصحة/الرياضة", en: "Health", color: "#1e88e5", keys: ["صحة", "رياضة", "health", "sport", "دواء"] },
  { id: "pets", ar: "حيوانات أليفة", en: "Pets", color: "#8d6e63", keys: ["حيوان", "pet", "كلب", "قطة"] },
  { id: "travel", ar: "الرحلات", en: "Travel", color: "#039be5", keys: ["رحلة", "سفر", "travel", "flight"] },
  { id: "fun", ar: "ترفيه", en: "Entertainment", color: "#8e24aa", keys: ["ترفيه", "fun", "هدية", "gift"] },
  { id: "salary", ar: "الرواتب", en: "Salary", color: "#2e7d32", keys: ["راتب", "salary", "income", "دخل"] },
  { id: "other", ar: "أخرى", en: "Other", color: "#757575", keys: [] },
];

function chartCategoryLabel(name: string, locale: Locale) {
  const text = name.toLowerCase();
  const hit = CHART_CATS.find((item) => item.keys.some((key) => text.includes(key.toLowerCase())));
  if (!hit || hit.id === "other") return { id: "other", label: locale === "ar" ? "أخرى (مصاريف)" : "Other (expenses)", color: "#757575" };
  return { id: hit.id, label: locale === "ar" ? hit.ar : hit.en, color: hit.color };
}

function toDateInput(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function parseDateInput(value: string, endOfDay = false) {
  const [y, m, d] = value.split("-").map(Number);
  if (!y || !m || !d) return new Date();
  return endOfDay ? new Date(y, m - 1, d, 23, 59, 59) : new Date(y, m - 1, d, 0, 0, 0);
}

function daysBetween(start: Date, end: Date) {
  const out: Date[] = [];
  const cursor = new Date(start.getFullYear(), start.getMonth(), start.getDate());
  const last = new Date(end.getFullYear(), end.getMonth(), end.getDate());
  while (cursor <= last) {
    out.push(new Date(cursor));
    cursor.setDate(cursor.getDate() + 1);
  }
  return out;
}

function signedTxnMinor(txn: Transaction) {
  if (["income", "contribution"].includes(txn.kind)) return Math.abs(txn.amount_minor);
  if (txn.kind === "expense" || txn.kind === "reimbursement") return -Math.abs(txn.amount_minor);
  return txn.amount_minor;
}

function AreaPath({ points, width, height, fill }: { points: Array<{ x: number; y: number }>; width: number; height: number; fill: boolean }) {
  if (points.length < 2) return null;
  const line = points.map((point, index) => `${index === 0 ? "M" : "L"}${point.x},${point.y}`).join(" ");
  const area = `${line} L${points[points.length - 1].x},${height} L${points[0].x},${height} Z`;
  return (
    <>
      {fill ? <path d={area} fill="url(#fbFlowFill)" opacity="0.35" /> : null}
      <path d={line} fill="none" stroke="#2196f3" strokeWidth="2" />
    </>
  );
}

export function FbChartsPage({
  data,
  locale,
  mode,
}: {
  data: FbDashboardSlice;
  locale: Locale;
  mode: "categories" | "time" | "future" | "forecasts";
}) {
  const monthRange = presetRange("month");
  const [kind, setKind] = useState<"expense" | "income" | "both">("expense");
  const [chartType, setChartType] = useState<"pie" | "bar">("pie");
  const [from, setFrom] = useState(toDateInput(monthRange.start));
  const [to, setTo] = useState(toDateInput(monthRange.end));
  const [spaceId, setSpaceId] = useState("all");
  const [includeDebts, setIncludeDebts] = useState(true);
  const [includeCreditAtCreate, setIncludeCreditAtCreate] = useState(true);
  const [timeMode, setTimeMode] = useState<"flow" | "balance">("flow");
  const [periodUnit, setPeriodUnit] = useState<"months" | "days">("months");
  const [periods, setPeriods] = useState(mode === "forecasts" ? 12 : 6);
  const [includeFuture, setIncludeFuture] = useState(true);
  const [includeScheduled, setIncludeScheduled] = useState(true);
  const [includeDebtFuture, setIncludeDebtFuture] = useState(true);
  const [includeCardPay, setIncludeCardPay] = useState(true);
  const [shown, setShown] = useState(true);
  const spaces = data.spaces.filter((space) => (space.status ?? "active") !== "archived");
  const currency = spaces[0]?.currency ?? "OMR";
  const creditSpaceIds = new Set((data.personalAccounts ?? []).filter((row) => /credit|بطاقة|card/i.test(`${row.kind} ${row.name}`)).map((row) => row.space_id));
  const start = parseDateInput(from);
  const end = parseDateInput(to, true);

  const scopedTxns = data.transactions.filter((row) => {
    if (!isLive(row)) return false;
    if (spaceId !== "all" && row.space_id !== spaceId) return false;
    if (!includeCreditAtCreate && creditSpaceIds.has(row.space_id)) return false;
    return true;
  });

  const ranged = scopedTxns.filter((row) => inRange(row.occurred_at, start, end));
  const matched = ranged.filter((row) => {
    if (kind === "both") return true;
    if (kind === "income") return ["income", "contribution"].includes(row.kind);
    return row.kind === "expense" || (includeDebts && /دين|سلف|debt|loan/i.test(txnName(row, locale)));
  });

  const buckets = new Map<string, { label: string; value: number; color: string }>();
  for (const txn of matched) {
    const cat = chartCategoryLabel(txnName(txn, locale), locale);
    const prev = buckets.get(cat.id);
    buckets.set(cat.id, { label: cat.label, color: cat.color, value: (prev?.value ?? 0) + Math.abs(txn.amount_minor) });
  }
  const slices = [...buckets.values()].sort((a, b) => b.value - a.value);
  const sliceTotal = slices.reduce((sum, row) => sum + row.value, 0) || 1;
  let cursor = 0;
  const donut = slices.map((row) => {
    const begin = cursor;
    cursor += (row.value / sliceTotal) * 100;
    return `${row.color} ${begin}% ${cursor}%`;
  }).join(", ");

  const dayRows = daysBetween(start, end).map((day) => {
    const key = toDateInput(day);
    const rows = ranged.filter((txn) => txn.occurred_at.slice(0, 10) === key);
    const income = rows.filter((row) => ["income", "contribution"].includes(row.kind)).reduce((sum, row) => sum + Math.abs(row.amount_minor), 0);
    const expense = rows.filter((row) => row.kind === "expense").reduce((sum, row) => sum + Math.abs(row.amount_minor), 0);
    const net = income - expense;
    return { key, label: `${String(day.getMonth() + 1).padStart(2, "0")}/${String(day.getDate()).padStart(2, "0")}`, income, expense, net };
  });
  const dayMax = Math.max(1, ...dayRows.flatMap((row) => timeMode === "balance" ? [Math.abs(row.net)] : [row.income, row.expense, Math.abs(row.net)]));
  let running = 0;
  const flowPoints = dayRows.map((row, index) => {
    running += row.net;
    return { ...row, balance: running, x: dayRows.length <= 1 ? 0 : (index / (dayRows.length - 1)) * 100 };
  });
  const flowMin = Math.min(0, ...flowPoints.map((row) => row.balance));
  const flowMax = Math.max(1, ...flowPoints.map((row) => row.balance));
  const flowSpan = Math.max(1, flowMax - flowMin);
  const flowSvg = flowPoints.map((row, index) => ({
    x: dayRows.length <= 1 ? 0 : (index / Math.max(1, flowPoints.length - 1)) * 320,
    y: 120 - ((row.balance - flowMin) / flowSpan) * 110,
  }));

  const openingBalance = spaces
    .filter((space) => spaceId === "all" || space.id === spaceId)
    .reduce((sum, space) => sum + space.balance_minor, 0)
    - scopedTxns.filter((row) => new Date(row.occurred_at) > end).reduce((sum, row) => sum + signedTxnMinor(row), 0);

  const futureBuckets = Array.from({ length: periods }, (_, index) => {
    const date = new Date();
    if (periodUnit === "months") {
      date.setDate(1);
      date.setMonth(date.getMonth() + index);
    } else {
      date.setDate(date.getDate() + index);
    }
    const key = periodUnit === "months"
      ? `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`
      : toDateInput(date);
    const occ = (data.personalOccurrences ?? []).filter((row) => {
      if (row.status === "skipped") return false;
      if (spaceId !== "all" && row.space_id !== spaceId) return false;
      return String(row.due_at).startsWith(key);
    });
    const scheduled = includeScheduled
      ? occ.filter((row) => row.rule_kind !== "income").reduce((sum, row) => sum + Math.abs(row.expected_minor), 0)
      : 0;
    const income = includeFuture
      ? occ.filter((row) => row.rule_kind === "income").reduce((sum, row) => sum + Math.abs(row.expected_minor), 0)
      : 0;
    const debts = includeDebtFuture
      ? occ.filter((row) => /دين|سلف|debt|loan/i.test(`${row.rule_name ?? ""} ${row.rule_category ?? ""}`)).reduce((sum, row) => sum + Math.abs(row.expected_minor), 0)
      : 0;
    const cards = includeCardPay
      ? occ.filter((row) => /بطاقة|credit|card/i.test(`${row.rule_name ?? ""} ${row.rule_category ?? ""}`)).reduce((sum, row) => sum + Math.abs(row.expected_minor), 0)
      : 0;
    const registered = includeFuture
      ? scopedTxns.filter((row) => row.occurred_at.startsWith(key) && new Date(row.occurred_at) > new Date()).reduce((sum, row) => sum + Math.abs(signedTxnMinor(row)), 0)
      : 0;
    return {
      key,
      label: periodUnit === "months"
        ? `${date.getFullYear()}/${String(date.getMonth() + 1).padStart(2, "0")}`
        : `${String(date.getMonth() + 1).padStart(2, "0")}/${String(date.getDate()).padStart(2, "0")}`,
      registered,
      scheduled: Math.max(0, scheduled - debts - cards),
      debts,
      cards,
      income,
      net: income - (scheduled + debts + cards + registered),
    };
  });
  const futureStackMax = Math.max(1, ...futureBuckets.map((row) => row.registered + row.scheduled + row.debts + row.cards + row.income));
  let futureRunning = openingBalance;
  const futureBalances = futureBuckets.map((row) => {
    futureRunning += row.net;
    return { ...row, balance: futureRunning };
  });
  const futureBalMin = Math.min(...futureBalances.map((row) => row.balance), openingBalance);
  const futureBalMax = Math.max(...futureBalances.map((row) => row.balance), openingBalance, futureBalMin + 1);
  const futureBalSpan = Math.max(1, futureBalMax - futureBalMin);
  const futureBalSvg = [{ key: "now", balance: openingBalance }, ...futureBalances].map((row, index, arr) => ({
    x: arr.length <= 1 ? 0 : (index / (arr.length - 1)) * 320,
    y: 120 - ((row.balance - futureBalMin) / futureBalSpan) * 110,
  }));

  const upcoming = (data.personalOccurrences ?? [])
    .filter((row) => {
      if (row.status === "skipped" || row.status === "paid") return false;
      if (spaceId !== "all" && row.space_id !== spaceId) return false;
      const due = new Date(row.due_at);
      return due >= new Date();
    })
    .sort((a, b) => new Date(a.due_at).getTime() - new Date(b.due_at).getTime())
    .slice(0, 24);

  const histMonths = Array.from({ length: 6 }, (_, index) => {
    const date = new Date();
    date.setDate(1);
    date.setMonth(date.getMonth() - (5 - index));
    const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
    const rows = scopedTxns.filter((txn) => txn.occurred_at.startsWith(key));
    const net = rows.reduce((sum, row) => sum + signedTxnMinor(row), 0);
    return { key, label: `${String(date.getMonth() + 1).padStart(2, "0")}/${String(date.getFullYear()).slice(2)}`, net };
  });
  let histBalance = openingBalance - scopedTxns
    .filter((row) => row.occurred_at >= histMonths[0]?.key)
    .reduce((sum, row) => sum + signedTxnMinor(row), 0);
  const histSeries = histMonths.map((row) => {
    histBalance += row.net;
    return { ...row, balance: histBalance, forecast: false };
  });
  const fit = regress(histSeries.map((row) => row.balance));
  const forecastSeries = Array.from({ length: periods }, (_, index) => {
    const date = new Date();
    date.setDate(1);
    date.setMonth(date.getMonth() + index + 1);
    const at = histSeries.length + index;
    return {
      key: `f-${index}`,
      label: `${String(date.getMonth() + 1).padStart(2, "0")}/${String(date.getFullYear()).slice(2)}`,
      balance: Math.round(fit.intercept + fit.slope * at),
      forecast: true,
      net: 0,
    };
  });
  const forecastAll = [...histSeries, ...forecastSeries];
  const forecastMin = Math.min(...forecastAll.map((row) => row.balance));
  const forecastMax = Math.max(...forecastAll.map((row) => row.balance), forecastMin + 1);
  const forecastSpan = Math.max(1, forecastMax - forecastMin);
  const forecastSvg = forecastAll.map((row, index) => ({
    x: forecastAll.length <= 1 ? 0 : (index / (forecastAll.length - 1)) * 320,
    y: 140 - ((row.balance - forecastMin) / forecastSpan) * 120,
    forecast: row.forecast,
  }));
  const splitAt = histSeries.length ? ((histSeries.length - 1) / Math.max(1, forecastAll.length - 1)) * 320 : 0;

  const applyPreset = (id: "30" | "month" | "7" | "prev") => {
    const range = presetRange(id);
    setFrom(toDateInput(range.start));
    setTo(toDateInput(range.end));
  };

  const title = mode === "categories"
    ? (locale === "ar" ? "رسم بياني: الفئات" : "Charts: categories")
    : mode === "time"
      ? (locale === "ar" ? "رسم بياني: الوقت" : "Charts: time")
      : mode === "future"
        ? (locale === "ar" ? "رسم بياني: المستقبل" : "Charts: future")
        : (locale === "ar" ? "رسم بياني: التنبؤات" : "Charts: forecasts");

  return (
    <div className="dashboard-stack fb-page fb-charts-page">
      <article className="fb-card fb-report-form">
        <h3 className="fb-report-title">{title}</h3>
        {mode === "categories" ? (
          <>
            <div className="fb-report-field">
              <span>{locale === "ar" ? "عرض كل الفئات لـ" : "Show all categories for"}</span>
              <div className="fb-filter-group">
                {(["expense", "income", "both"] as const).map((id) => (
                  <label key={id}><input type="radio" checked={kind === id} onChange={() => setKind(id)} />{id === "expense" ? (locale === "ar" ? "مصاريف" : "Expenses") : id === "income" ? (locale === "ar" ? "إيرادات" : "Income") : (locale === "ar" ? "معاً" : "Both")}</label>
                ))}
              </div>
            </div>
            <div className="fb-report-field fb-report-dates">
              <label><span>{locale === "ar" ? "من" : "From"}</span><input type="date" value={from} onChange={(event) => setFrom(event.target.value)} /></label>
              <label><span>{locale === "ar" ? "إلى" : "To"}</span><input type="date" value={to} onChange={(event) => setTo(event.target.value)} /></label>
              <button type="button" className="secondary-button compact" onClick={() => applyPreset("30")}>{locale === "ar" ? "آخر 30 يوماً" : "Last 30 days"}</button>
            </div>
            <label className="fb-report-field">
              <span>{locale === "ar" ? "الحساب" : "Account"}</span>
              <select value={spaceId} onChange={(event) => setSpaceId(event.target.value)}>
                <option value="all">{locale === "ar" ? "جميع الحسابات" : "All accounts"}</option>
                {spaces.map((space) => <option key={space.id} value={space.id}>{spaceName(space, locale)}</option>)}
              </select>
            </label>
            <label className="fb-check-row"><input type="checkbox" checked={includeDebts} onChange={(event) => setIncludeDebts(event.target.checked)} />{locale === "ar" ? "ديون / تسليف" : "Debts / loans"}</label>
            <div className="fb-report-field">
              <span>{locale === "ar" ? "نوع الرسم" : "Chart type"}</span>
              <div className="fb-filter-group">
                <label><input type="radio" checked={chartType === "pie"} onChange={() => setChartType("pie")} />{locale === "ar" ? "مخطط دائري" : "Pie chart"}</label>
                <label><input type="radio" checked={chartType === "bar"} onChange={() => setChartType("bar")} />{locale === "ar" ? "مخطط عمودي" : "Bar chart"}</label>
              </div>
            </div>
          </>
        ) : null}
        {mode === "time" ? (
          <>
            <div className="fb-report-field">
              <span>{locale === "ar" ? "النوع" : "Type"}</span>
              <div className="fb-filter-group">
                <label><input type="radio" checked={timeMode === "flow"} onChange={() => setTimeMode("flow")} />{locale === "ar" ? "إيرادات / مصاريف" : "Income / expenses"}</label>
                <label><input type="radio" checked={timeMode === "balance"} onChange={() => setTimeMode("balance")} />{locale === "ar" ? "رصيد" : "Balance"}</label>
              </div>
            </div>
            <div className="fb-report-field fb-report-dates">
              <label><span>{locale === "ar" ? "من" : "From"}</span><input type="date" value={from} onChange={(event) => setFrom(event.target.value)} /></label>
              <label><span>{locale === "ar" ? "إلى" : "To"}</span><input type="date" value={to} onChange={(event) => setTo(event.target.value)} /></label>
              <button type="button" className="secondary-button compact" onClick={() => applyPreset("30")}>{locale === "ar" ? "آخر 30 يوماً" : "Last 30 days"}</button>
            </div>
            <label className="fb-report-field">
              <span>{locale === "ar" ? "الحساب" : "Account"}</span>
              <select value={spaceId} onChange={(event) => setSpaceId(event.target.value)}>
                <option value="all">{locale === "ar" ? "جميع الحسابات" : "All accounts"}</option>
                {spaces.map((space) => <option key={space.id} value={space.id}>{spaceName(space, locale)}</option>)}
              </select>
            </label>
            <label className="fb-check-row">
              <input type="checkbox" checked={includeCreditAtCreate} onChange={(event) => setIncludeCreditAtCreate(event.target.checked)} />
              {locale === "ar" ? "المعاملات المتعلقة ببطاقة الائتمان معروضة في وقت إنشائها وليس في يوم دفع البطاقة" : "Show credit-card transactions at creation time, not on payment day"}
            </label>
          </>
        ) : null}
        {mode === "future" || mode === "forecasts" ? (
          <>
            {mode === "forecasts" ? <p className="modal-note">{locale === "ar" ? "النوع: إجمالي الرصيد" : "Type: total balance"}</p> : null}
            <div className="fb-report-field">
              <span>{locale === "ar" ? "المدة" : "Period"}</span>
              <div className="fb-filter-group">
                <label><input type="radio" checked={periodUnit === "months"} onChange={() => setPeriodUnit("months")} />{locale === "ar" ? "أشهر" : "Months"}</label>
                <label><input type="radio" checked={periodUnit === "days"} onChange={() => setPeriodUnit("days")} />{locale === "ar" ? "أيام" : "Days"}</label>
              </div>
            </div>
            <label className="fb-report-field">
              <span>{locale === "ar" ? "عدد الفترات" : "Number of periods"}</span>
              <select value={periods} onChange={(event) => setPeriods(Number(event.target.value))}>
                {[3, 6, 12, 18, 24].map((count) => <option key={count} value={count}>{count}</option>)}
              </select>
            </label>
            <label className="fb-report-field">
              <span>{locale === "ar" ? "الحساب" : "Account"}</span>
              <select value={spaceId} onChange={(event) => setSpaceId(event.target.value)}>
                <option value="all">{locale === "ar" ? "جميع الحسابات" : "All accounts"}</option>
                {spaces.map((space) => <option key={space.id} value={space.id}>{spaceName(space, locale)}</option>)}
              </select>
            </label>
            {mode === "future" ? (
              <div className="fb-filter-group">
                <label><input type="checkbox" checked={includeFuture} onChange={(event) => setIncludeFuture(event.target.checked)} />{locale === "ar" ? "المعاملات المستقبلية" : "Future transactions"}</label>
                <label><input type="checkbox" checked={includeScheduled} onChange={(event) => setIncludeScheduled(event.target.checked)} />{locale === "ar" ? "المعاملات المجدولة" : "Scheduled transactions"}</label>
                <label><input type="checkbox" checked={includeDebtFuture} onChange={(event) => setIncludeDebtFuture(event.target.checked)} />{locale === "ar" ? "ديون / سلف" : "Debts / loans"}</label>
                <label><input type="checkbox" checked={includeCardPay} onChange={(event) => setIncludeCardPay(event.target.checked)} />{locale === "ar" ? "مدفوعات بطاقة الائتمان" : "Credit card payments"}</label>
              </div>
            ) : null}
          </>
        ) : null}
        <div className="fb-add-actions">
          <button type="button" className="primary-button" onClick={() => setShown(true)}>{locale === "ar" ? "عرض التقرير" : "Show report"}</button>
        </div>
      </article>

      {shown && mode === "categories" ? (
        <article className="fb-card fb-chart-result">
          {chartType === "pie" && slices.length ? (
            <div className="fb-chart-donut-wrap">
              <div className="fb-chart-donut" style={{ background: `conic-gradient(${donut})` }} />
              <ul className="fb-chart-legend">
                {slices.map((row) => (
                  <li key={row.label}><i className="fb-swatch" style={{ background: row.color }} />{row.label}</li>
                ))}
              </ul>
            </div>
          ) : null}
          <div className="fb-cat-result-list">
            {slices.map((row) => {
              const pct = Math.round((row.value / sliceTotal) * 10000) / 100;
              return (
                <div key={row.label} className="fb-cat-result-row">
                  <span><i className="fb-swatch" style={{ background: row.color }} />{row.label}</span>
                  {chartType === "bar" ? <div className="fb-bar-track"><i style={{ width: `${Math.round((row.value / sliceTotal) * 100)}%`, background: row.color }} /></div> : <em>{pct}%</em>}
                  <b className="amount-negative">-{money(row.value, currency, locale)}</b>
                </div>
              );
            })}
            {slices.length ? (
              <div className="fb-cat-result-row is-total">
                <span>{locale === "ar" ? "المجموع" : "Total"}</span>
                <span />
                <b className="amount-negative">-{money(slices.reduce((sum, row) => sum + row.value, 0), currency, locale)}</b>
              </div>
            ) : <p className="modal-note">{locale === "ar" ? "لا بيانات في هذه الفترة." : "No data in this range."}</p>}
          </div>
        </article>
      ) : null}

      {shown && mode === "time" ? (
        <>
          <article className="fb-card fb-chart-result">
            <h3>{locale === "ar" ? "معاملات" : "Transactions"}</h3>
            <div className="fb-day-chart">
              {dayRows.map((row) => {
                const value = timeMode === "balance" ? row.net : row.net;
                const height = Math.max(2, Math.round((Math.abs(value) / dayMax) * 140));
                return (
                  <div key={row.key} className="fb-day-col">
                    <b className={value < 0 ? "amount-negative" : "amount-positive"}>{value ? money(value, currency, locale) : ""}</b>
                    <i className={value < 0 ? "is-out" : "is-in"} style={{ height }} />
                    <small>{row.label}</small>
                  </div>
                );
              })}
            </div>
          </article>
          <article className="fb-card fb-chart-result">
            <h3>{locale === "ar" ? "التدفق النقدي على مدار الوقت" : "Cash flow over time"}</h3>
            <svg className="fb-area-svg" viewBox="0 0 320 130" preserveAspectRatio="none" aria-hidden>
              <defs>
                <linearGradient id="fbFlowFill" x1="0" x2="0" y1="0" y2="1">
                  <stop offset="0%" stopColor="#2196f3" stopOpacity="0.45" />
                  <stop offset="100%" stopColor="#2196f3" stopOpacity="0.05" />
                </linearGradient>
              </defs>
              <AreaPath points={flowSvg} width={320} height={120} fill />
            </svg>
            <div className="fb-area-labels">
              <span>{flowPoints[0]?.label}</span>
              <span>{flowPoints[flowPoints.length - 1]?.label}</span>
            </div>
          </article>
        </>
      ) : null}

      {shown && mode === "future" ? (
        <>
          <article className="fb-card fb-chart-result">
            <h3>{title}</h3>
            <div className="fb-day-chart fb-future-chart">
              {futureBuckets.map((row) => {
                const total = row.registered + row.scheduled + row.debts + row.cards || 1;
                return (
                  <div key={row.key} className="fb-day-col">
                    <div className="fb-stack-bar" style={{ height: `${Math.max(8, Math.round((total / futureStackMax) * 140))}px` }}>
                      {row.cards ? <i style={{ flex: row.cards, background: "#e53935" }} title={money(row.cards, currency, locale)} /> : null}
                      {row.debts ? <i style={{ flex: row.debts, background: "#fb8c00" }} title={money(row.debts, currency, locale)} /> : null}
                      {row.scheduled ? <i style={{ flex: row.scheduled, background: "#9e9e9e" }} title={money(row.scheduled, currency, locale)} /> : null}
                      {row.registered ? <i style={{ flex: row.registered, background: "#fdd835" }} title={money(row.registered, currency, locale)} /> : null}
                    </div>
                    <small>{row.label}</small>
                  </div>
                );
              })}
            </div>
            <div className="fb-chart-legend-row">
              <span><i className="fb-swatch" style={{ background: "#fdd835" }} />{locale === "ar" ? "المعاملات المسجّلة" : "Registered"}</span>
              <span><i className="fb-swatch" style={{ background: "#9e9e9e" }} />{locale === "ar" ? "المجدولة" : "Scheduled"}</span>
              <span><i className="fb-swatch" style={{ background: "#fb8c00" }} />{locale === "ar" ? "ديون / سلف" : "Debts"}</span>
              <span><i className="fb-swatch" style={{ background: "#e53935" }} />{locale === "ar" ? "بطاقة ائتمان" : "Credit card"}</span>
            </div>
          </article>
          <article className="fb-card fb-chart-result">
            <h3>{locale === "ar" ? "إجمالي الرصيد على مدار الوقت" : "Total balance over time"}</h3>
            <svg className="fb-area-svg" viewBox="0 0 320 130" preserveAspectRatio="none" aria-hidden>
              <defs>
                <linearGradient id="fbFutureFill" x1="0" x2="0" y1="0" y2="1">
                  <stop offset="0%" stopColor="#2196f3" stopOpacity="0.35" />
                  <stop offset="100%" stopColor="#2196f3" stopOpacity="0.04" />
                </linearGradient>
              </defs>
              <path d={`${futureBalSvg.map((point, index) => `${index === 0 ? "M" : "L"}${point.x},${point.y}`).join(" ")} L${futureBalSvg[futureBalSvg.length - 1]?.x ?? 0},120 L0,120 Z`} fill="url(#fbFutureFill)" />
              <path d={futureBalSvg.map((point, index) => `${index === 0 ? "M" : "L"}${point.x},${point.y}`).join(" ")} fill="none" stroke="#2196f3" strokeWidth="2" strokeDasharray="4 3" />
            </svg>
          </article>
          <article className="fb-card fb-chart-result">
            <h3>{locale === "ar" ? "المعاملات القادمة" : "Upcoming"}</h3>
            <div className="fb-upcoming-list">
              {upcoming.map((row) => {
                const positive = row.rule_kind === "income";
                const space = spaces.find((item) => item.id === row.space_id);
                return (
                  <div key={row.id} className={`fb-upcoming-row${positive ? " is-in" : " is-out"}`}>
                    <div>
                      <strong>{row.rule_name || row.period_key}</strong>
                      <small>{space ? spaceName(space, locale) : "—"} · {String(row.due_at).slice(0, 10).replace(/-/g, "/")}</small>
                    </div>
                    <b className={positive ? "amount-positive" : "amount-negative"}>{positive ? "" : "-"}{money(Math.abs(row.expected_minor), currency, locale)}</b>
                  </div>
                );
              })}
              {!upcoming.length ? <p className="modal-note">{locale === "ar" ? "لا معاملات قادمة." : "No upcoming items."}</p> : null}
            </div>
          </article>
        </>
      ) : null}

      {shown && mode === "forecasts" ? (
        <article className="fb-card fb-chart-result">
          <h3>{locale === "ar" ? "إجمالي الرصيد" : "Total balance"}</h3>
          <svg className="fb-area-svg is-tall" viewBox="0 0 320 150" preserveAspectRatio="none" aria-hidden>
            <defs>
              <linearGradient id="fbForecastFill" x1="0" x2="0" y1="0" y2="1">
                <stop offset="0%" stopColor="#2196f3" stopOpacity="0.3" />
                <stop offset="100%" stopColor="#2196f3" stopOpacity="0.04" />
              </linearGradient>
            </defs>
            <line x1={splitAt} x2={splitAt} y1="0" y2="150" stroke="#bdbdbd" strokeDasharray="4 4" />
            <path
              d={`${forecastSvg.map((point, index) => `${index === 0 ? "M" : "L"}${point.x},${point.y}`).join(" ")} L${forecastSvg[forecastSvg.length - 1]?.x ?? 0},145 L0,145 Z`}
              fill="url(#fbForecastFill)"
            />
            <path
              d={forecastSvg.filter((point) => !point.forecast).map((point, index) => `${index === 0 ? "M" : "L"}${point.x},${point.y}`).join(" ")}
              fill="none"
              stroke="#2196f3"
              strokeWidth="2.5"
            />
            <path
              d={forecastSvg.filter((point) => point.forecast || point.x >= splitAt - 0.01).map((point, index) => `${index === 0 ? "M" : "L"}${point.x},${point.y}`).join(" ")}
              fill="none"
              stroke="#2196f3"
              strokeWidth="2.5"
              strokeDasharray="5 4"
            />
          </svg>
          <div className="fb-area-labels">
            <span>{forecastAll[0]?.label}</span>
            <span>{forecastAll[forecastAll.length - 1]?.label}</span>
          </div>
          <p className="modal-note">{locale === "ar" ? "الخط المتقطع تنبؤ بعد آخر رصيد مسجّل." : "Dashed line is the forecast after the latest recorded balance."}</p>
        </article>
      ) : null}
    </div>
  );
}

export function FbImportExportPage({
  locale,
  canExport,
  onExportJson,
  onExportCsv,
  onImportCsv,
}: {
  locale: Locale;
  canExport: boolean;
  onExportJson: () => void;
  onExportCsv: () => void;
  onImportCsv: (file: File | undefined) => void;
}) {
  return (
    <div className="dashboard-stack fb-page">
      <FbCard title={locale === "ar" ? "إنشاء ملف - PDF" : "Create PDF"}>
        <p className="modal-note">{locale === "ar" ? "تقرير المعاملات والحسابات للطباعة." : "Printable report of transactions and accounts."}</p>
        <button type="button" className="primary-button" onClick={() => window.print()}><Download size={16} />{locale === "ar" ? "تصدير إلى ملف PDF" : "Export PDF"}</button>
      </FbCard>
      <FbCard title={locale === "ar" ? "تصدير إلى ملف CSV" : "Export CSV"}>
        <div className="section-title-actions wrap">
          <button type="button" className="primary-button" disabled={!canExport} onClick={onExportCsv}><Download size={16} />{locale === "ar" ? "تصدير إلى ملف CSV" : "Export CSV"}</button>
          <button type="button" className="secondary-button" disabled={!canExport} onClick={onExportJson}><Download size={16} />JSON</button>
        </div>
      </FbCard>
      <FbCard title={locale === "ar" ? "استيراد ملف CSV/XLS" : "Import CSV/XLS"}>
        <label className="secondary-button" style={{ cursor: canExport ? "pointer" : "not-allowed" }}>
          <Upload size={16} />{locale === "ar" ? "استيراد ملف CSV/XLS" : "Import CSV/XLS"}
          <input type="file" accept=".csv,.xls,.xlsx,text/csv" hidden disabled={!canExport} onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ""; onImportCsv(file); }} />
        </label>
      </FbCard>
      <FbCard title={locale === "ar" ? "تسوية الحسابات المصرفية" : "Bank reconciliation"}>
        <p className="modal-note">{locale === "ar" ? "قارن المعاملات المحفوظة مع ملف CSV/XLS المستورد." : "Compare saved transactions with an imported CSV/XLS file."}</p>
        <label className="secondary-button" style={{ cursor: canExport ? "pointer" : "not-allowed" }}>
          <Upload size={16} />{locale === "ar" ? "مقارنة المعاملات" : "Compare transactions"}
          <input type="file" accept=".csv,.xls,.xlsx,text/csv" hidden disabled={!canExport} onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ""; onImportCsv(file); }} />
        </label>
      </FbCard>
      {!canExport ? <p className="modal-note">{locale === "ar" ? "التصدير يحتاج ترقية الباقة." : "Export needs a plan upgrade."}</p> : null}
    </div>
  );
}

export function FbOptionsPage({
  locale,
  theme,
  accent,
  onToggleTheme,
  onAccent,
  accentOptions,
}: {
  locale: Locale;
  theme: "light" | "dark";
  accent: string;
  onToggleTheme: () => void;
  onAccent: (id: string) => void;
  accentOptions: Array<{ id: string; labelAr: string; labelEn: string; swatch: string }>;
}) {
  return (
    <div className="dashboard-stack fb-page">
      <FbCard title={locale === "ar" ? "خيارات" : "Options"}>
        <div className="fb-summary-row">
          <span>{locale === "ar" ? "الوضع المظلم" : "Dark mode"}</span>
          <button type="button" className="secondary-button compact" onClick={onToggleTheme}>
            {theme === "dark" ? (locale === "ar" ? "مفعّل" : "On") : (locale === "ar" ? "إيقاف" : "Off")}
          </button>
        </div>
        <div className="accent-grid" style={{ marginTop: 12 }}>
          {accentOptions.map((item) => (
            <button key={item.id} type="button" className={accent === item.id ? "active" : ""} onClick={() => onAccent(item.id)} style={{ borderColor: item.swatch }}>
              <i style={{ background: item.swatch }} />
              {locale === "ar" ? item.labelAr : item.labelEn}
            </button>
          ))}
        </div>
      </FbCard>
    </div>
  );
}
