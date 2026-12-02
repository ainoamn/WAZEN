"use client";

import OmrSymbol from "../components/brand/OmrSymbol";
import { WazenIcon } from "../components/brand/WazenLogo";
import WazenPageLoader from "../components/brand/WazenPageLoader";
import { ReportsPanel } from "../components/reports/ReportsPanel";
import { MemberDetailModal, MemberPersonProfile, MemberStatementEmailModal, ReceiptChannelModal, RemainingInvoiceGrid, SmartAccountantModal, memberAccruedDueMinor, memberInstallments, personIdentityKey } from "../components/members/association-members";
import { DuplicateMergePanel } from "../components/members/duplicate-merge-panel";
import { ContactSourceBar } from "../components/members/contact-source-bar";
import { SpaceRolePermissionsPanel } from "../components/members/space-role-permissions";
import { SocietyImportModal } from "../components/society/SocietyImportModal";
import { SpaceHoldingsPanel } from "../components/society/SpaceHoldingsPanel";
import { MembersRosterExportModal, MembersRosterToolbar } from "../components/society/MembersRosterExport";
import type { RosterSort } from "../lib/member-roster-export";
import { PersonalRulesSetup, PersonalWalletPanel, confirmResetWalletData } from "../components/personal/personal-wallet";
import { DateField } from "../components/ui/date-field";
import { FoldWrap } from "../components/ui/collapsible-panel";
import { WzButton, WzCard, WzEmpty, WzMoney } from "../components/ui";
import { AppShell, AccountScopeBar, ShellFab, ShellTopbar } from "../components/shell";
import { HouseholdFamilyPanel } from "../components/household/household-family";
import { WalletForecastPanel } from "../components/forecast/wallet-forecast";
import { projectCashflow } from "../lib/wallet-forecast";
import {
  FbChartsPage,
  FbFinanceAlerts,
  FbImportExportPage,
  FbNetWorthPage,
  FbOptionsPage,
} from "../components/fast/fb-pages";
import { isPeriodLocked } from "../lib/accounting-periods";
import { buildReportHtml, printWazenHtml, buildReceiptBodyHtml, buildReceiptQrDataUrl } from "../lib/reports";
import { wrapPrintDocument } from "../lib/print-document";
import { composeWhatsAppPhone, splitPhoneParts, toWhatsAppNumber } from "../lib/phone";
import {
  findMemberContactConflictInRows,
  isMemberContactTakenError,
  memberContactConflictMessage,
  memberContactTakenField,
} from "../lib/member-contact-unique";
import { openWhatsAppUrl } from "../lib/receipt-share";
import { apiFetch } from "../lib/client-api";
import { type StatementTxnFilter } from "../lib/account-statement";
import { StatementExportModal } from "../components/society/StatementExportModal";
import { StatementCopySettings } from "../components/society/StatementCopySettings";
import type { RosterMemberRow } from "../lib/member-roster-export";
import { mapBankCsvRow, parseBankCsv } from "../lib/ledger-csv";
import { PwaInstallCard } from "../components/pwa/PwaInstallCard";
import { PushNotifyCard } from "../components/pwa/PushNotifyCard";
import { allocateOldestFirst, periodKeyFromDate, remainingInstallmentMinor, selectByAmount, selectThroughOldest, totalRemainingMinor } from "../lib/installments";
import { formatMoneyMinor, currencyScale, parseMoneyToMinor, parseNonNegativeMoneyToMinor, applyTypedFundShare, finalizeTypedFundShare } from "../lib/money";
import { isFundId, tripHasBillActivity, tripMemberPosition } from "../lib/trip-net";
import { filterTripExpenses, type TripExpenseSort } from "../lib/trip-expense-filter";
import { composeSharedRemainder, coverBillFromFundCash, inferSharedRemainder, isFundPaidExpense, isPeerSettlementTransfer, memberDisplayCreditMinor, memberExtraCreditMinor, memberFundPoolNet, memberTripPaidMinor, memberTripPocketMinor, netMemberClaim, pendingSettlementsWithCredit, spacePostedSpendMinor, splitEvenly, tripPostedSpendMinor, tripWalletUsesFundCash } from "../lib/finance";
import { memberRemainingSettlementOwe } from "../lib/settlement-posting";
import { canConfirmSettlement, settlementConfirmLabel } from "../lib/settlement-pay-instructions";
import { dashboardNavLocked, formatQuota, planAllowsSpaceType, planHasFeature, PLAN_FEATURE_CATALOG, quotaRemaining, quotaWarningCopy, upgradeNoticeFor, canPrintSpaceArtifacts } from "../lib/plan-features";
import { clientCanSpaceTxnAction, spaceRoleLabel } from "../lib/space-role-permissions";
import { userGraceWarningCopy } from "../lib/plan-retention-rules";
import { canOpenPlatformConsole } from "../lib/platform-console";
import { consumePlanQuota } from "../lib/plan-quota-client";
import { TRANSACTION_PAGE_SIZES, pageTransactions } from "../lib/transaction-page";
import { dialCodesForSelect, DEFAULT_DIAL_CODE, DEFAULT_DIAL_ISO2 } from "../lib/country-dial-codes";
import type { MemberLedgerFocus } from "../lib/member-ledger";
import { occurrenceVarianceCopy } from "../lib/personal-finance";
import {
  Archive,
  ArrowDownLeft,
  ArrowUpRight,
  Banknote,
  BarChart3,
  Bell,
  Bus,
  Fuel,
  Gift,
  Heart,
  Laptop,
  PawPrint,
  ShoppingBag,
  Utensils,
  CalendarDays,
  Camera,
  Check,
  CheckCircle2,
  ChevronDown,
  CircleDollarSign,
  Clock3,
  CreditCard,
  Download,
  Eye,
  FileSpreadsheet,
  Printer,
  Trash2,
  Palette,
  Pencil,
  PiggyBank,
  MessageCircle,
  Globe2,
  HandCoins,
  History,
  House,
  Landmark,
  LayoutDashboard,
  LogOut,
  Mail,
  Menu,
  MoreVertical,
  Plane,
  Plus,
  ReceiptText,
  Repeat2,
  RotateCcw,
  Scale,
  ArrowLeftRight,
  Search,
  Settings,
  ShieldCheck,
  Sparkles,
  Target,
  TrendingDown,
  TrendingUp,
  Unlock,
  Upload,
  UserPlus,
  Users,
  WalletCards,
  X,
  Lock,
} from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { FormEvent, ReactNode, CSSProperties, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, startTransition } from "react";
import { createPortal } from "react-dom";
import { prefetchAppRoutes, warmAppCaches } from "../lib/app-prefetch";
import { completeClientLogout, isClientLogoutInProgress } from "../lib/client-logout";
import { clientSignInPath } from "../lib/client-sign-in";
import { BhdSignedInSwitcher } from "../components/bhd/BhdSignedInSwitcher";
import { fetchDashboardSession, readDashboardCache, writeDashboardCache } from "../lib/dashboard-session";
import { notifyLiveRefresh, suppressLiveRefresh, useLiveDashboard } from "../lib/live-sync";

type Locale = "ar" | "en";
type ThemeMode = "light" | "dark";
type AccentId = "emerald" | "teal" | "navy" | "amber" | "rose" | "purple" | "forest";
const ACCENTS: { id: AccentId; labelAr: string; labelEn: string; swatch: string }[] = [
  { id: "emerald", labelAr: "زمردي", labelEn: "Emerald", swatch: "#0d7a65" },
  { id: "teal", labelAr: "فيروزي", labelEn: "Teal", swatch: "#0e7c86" },
  { id: "navy", labelAr: "كحلي", labelEn: "Navy", swatch: "#1e5a6e" },
  { id: "amber", labelAr: "ذهبي", labelEn: "Amber", swatch: "#b6751f" },
  { id: "rose", labelAr: "وردي", labelEn: "Rose", swatch: "#a84d58" },
  { id: "purple", labelAr: "بنفسجي", labelEn: "Purple", swatch: "#7356aa" },
  { id: "forest", labelAr: "زيتي", labelEn: "Forest", swatch: "#4a6b32" },
];
function isAccentId(value: string | null | undefined): value is AccentId {
  return Boolean(value && ACCENTS.some((item) => item.id === value));
}
type ViewId =
  | "overview"
  | "transactions"
  | "scheduled"
  | "subscriptions"
  | "accounts"
  | "account"
  | "ccards"
  | "budgets"
  | "debts"
  | "goals"
  | "charts_categories"
  | "charts_time"
  | "charts_future"
  | "charts_forecasts"
  | "calendar"
  | "net_worth"
  | "import_export"
  | "options"
  | "category_admin"
  | "txn_templates"
  | "settings"
  | "personal"
  | "household"
  | "groups"
  | "trip"
  | "society"
  | "reports";
type AccountScope = "all" | string;
const VIEW_IDS: ViewId[] = [
  "overview", "transactions", "scheduled", "subscriptions", "accounts", "account", "ccards", "budgets", "debts", "goals",
  "charts_categories", "charts_time", "charts_future", "charts_forecasts", "calendar", "net_worth", "import_export", "options", "category_admin", "txn_templates", "settings",
  "personal", "household", "groups", "trip", "society", "reports",
];
function isViewId(value: string | null | undefined): value is ViewId {
  return Boolean(value && VIEW_IDS.includes(value as ViewId));
}
function normalizeViewId(value: string | null | undefined): ViewId | null {
  if (!value) return null;
  if (value === "groups") return "debts";
  if (value === "reports") return "charts_categories";
  if (value === "personal" || value === "household" || value === "trip" || value === "society") return "account";
  return isViewId(value) ? value : null;
}
function filterDataByAccountScope(data: DashboardData, scope: AccountScope): DashboardData {
  if (scope === "all") return data;
  const spaceId = scope;
  const tripExpenses = (data.tripExpenses ?? []).filter((row) => row.space_id === spaceId);
  const expenseIds = new Set(tripExpenses.map((row) => row.id));
  return {
    ...data,
    spaces: (data.spaces ?? []).filter((space) => space.id === spaceId),
    members: (data.members ?? []).filter((row) => row.space_id === spaceId),
    transactions: (data.transactions ?? []).filter((row) => row.space_id === spaceId),
    plans: (data.plans ?? []).filter((row) => String((row as { space_id?: unknown }).space_id ?? "") === spaceId),
    circleTurns: (data.circleTurns ?? []).filter((row) => row.space_id === spaceId),
    tripExpenses,
    expenseSplits: (data.expenseSplits ?? []).filter((row) => expenseIds.has(row.expense_id)),
    settlements: (data.settlements ?? []).filter((row) => row.space_id === spaceId),
    installments: (data.installments ?? []).filter((row) => row.space_id === spaceId),
    periods: (data.periods ?? []).filter((row) => row.space_id === spaceId),
    periodEvents: (data.periodEvents ?? []).filter((row) => row.space_id === spaceId),
    personalAccounts: (data.personalAccounts ?? []).filter((row) => row.space_id === spaceId),
    personalRules: (data.personalRules ?? []).filter((row) => row.space_id === spaceId),
    personalOccurrences: (data.personalOccurrences ?? []).filter((row) => row.space_id === spaceId),
    spaceHoldings: (data.spaceHoldings ?? []).filter((row) => row.space_id === spaceId),
    familyEvents: (data.familyEvents ?? []).filter((row) => row.space_id === spaceId),
  };
}
function monthSpendForSpace(data: DashboardData, space: Space, month = new Date().toISOString().slice(0, 7)) {
  const fromTx = (data.transactions ?? [])
    .filter((item) => isLiveTransaction(item) && item.space_id === space.id && !isPeerSettlementTransfer(item) && (item.kind === "expense" || item.kind === "reimbursement") && String(item.occurred_at).slice(0, 7) === month)
    .reduce((sum, item) => sum + Math.abs(item.amount_minor), 0);
  const fromTrip = (data.tripExpenses ?? [])
    .filter((item) => item.space_id === space.id && String(item.occurred_at).slice(0, 7) === month)
    .reduce((sum, item) => sum + Math.abs(item.amount_minor), 0);
  if (["trip", "household", "society", "group"].includes(space.type) && fromTrip > 0) return fromTrip;
  return fromTx;
}
function monthIncomeForSpace(data: DashboardData, space: Space, month = new Date().toISOString().slice(0, 7)) {
  return (data.transactions ?? [])
    .filter((item) => isLiveTransaction(item) && item.space_id === space.id && ["income", "contribution"].includes(item.kind) && String(item.occurred_at).slice(0, 7) === month)
    .reduce((sum, item) => sum + item.amount_minor, 0);
}

type User = { id: string; email: string; displayName: string; avatarUrl?: string | null; bhdSub?: string | null; isDemo: boolean; role?: string | null };
type Space = {
  id: string;
  owner_user_id: string;
  name_ar: string;
  name_en: string;
  type: string;
  currency: string;
  balance_minor: number;
  goal_minor: number;
  accent: string;
  created_at: string;
  starts_at?: string | null;
  status?: string;
  role_permissions_json?: string | null;
  statement_copy_json?: string | null;
  /** Full-ledger aggregates (not limited by the recent transactions window). */
  posted_income_minor?: number;
  posted_expense_minor?: number;
};
type Member = {
  id: string;
  space_id: string;
  user_id?: string | null;
  display_name: string;
  email: string | null;
  role: string;
  status: string;
  due_minor: number;
  paid_minor: number;
  extra_minor: number;
  addon_minor?: number;
  dues_exempt?: number;
  phone?: string | null;
  avatar: string;
  joined_at?: string;
};
type Transaction = {
  id: string;
  space_id: string;
  member_id: string | null;
  kind: string;
  allocation: string;
  amount_minor: number;
  description_ar: string;
  description_en: string;
  status: string;
  occurred_at: string;
  account_id?: string | null;
  user_id?: string | null;
  modified_at?: string | null;
  edit_count?: number | null;
  created_at?: string | null;
  seq_no?: number | null;
};
type CircleTurn = { id: string; space_id: string; member_id: string; display_name: string; turn_number: number; status: string; amount_minor: number };
type TripExpense = { id: string; space_id: string; paid_by_member_id: string; paid_by_name: string; amount_minor: number; description: string; occurred_at: string; paid_from?: string; seq_no?: number | null };
type ExpenseSplit = { id: string; expense_id: string; member_id: string; display_name: string; share_minor: number };
type Settlement = { id: string; space_id: string; from_member_id: string; to_member_id: string; from_member_name: string | null; to_member_name: string | null; amount_minor: number; status: string; settled_at?: string | null; created_at?: string; expense_id?: string | null };
type DashboardData = { user: User; googleContactsClientId?: string; spaces: Space[]; members: Member[]; transactions: Transaction[]; plans: Record<string, unknown>[]; circleTurns: CircleTurn[]; tripExpenses: TripExpense[]; expenseSplits: ExpenseSplit[]; settlements: Settlement[]; workspaceAlerts?: Array<{ id: string; severity: "info" | "warning" | "danger"; href?: string; ar: string; en: string; inviteId?: string }>; pendingInvites?: Array<{ id: string; spaceId: string; spaceNameAr: string | null; spaceNameEn: string | null; expiresAt: string; inviterName: string | null }>; notifications?: Array<{ id: string; severity: "info" | "warning" | "danger"; titleAr: string; titleEn: string; bodyAr: string; bodyEn: string; href?: string | null; readAt?: string | null; createdAt: string; dedupeKey?: string | null }>; entitlements?: { features: string[]; walletLimit: number; memberLimit: number; transactionLimit?: number; recordLimit?: number; userLimit?: number; dailyTransactionLimit?: number; monthlyTransactionLimit?: number; printLimit?: number; status: string; usage?: { transactionsTotal: number; transactionsToday: number; transactionsThisMonth: number; printsThisMonth: number }; warnings?: Array<{ kind: string; used: number; limit: number }>; retention?: { graceEndsAt: string; spaceCount: number; spaceTypes: string[]; userVisibleDays: number } | null }; installments?: Array<{ id: string; member_id: string; space_id: string; period_index: number; period_key: string; amount_minor: number; paid_minor: number; status: string; due_at?: string }>; contacts?: Array<{ id: string; display_name: string; email: string | null; phone: string | null }>; periods?: Array<{ id: string; space_id: string; label: string; starts_at: string; ends_at?: string | null; closed_at?: string | null; reopened_at?: string | null; closed_by_name?: string | null; reopened_by_name?: string | null; reopen_count?: number; status: string }>; periodEvents?: Array<{ id: string; space_id: string; period_id?: string | null; actor_name?: string | null; action: string; summary_ar?: string | null; summary_en?: string | null; created_at: string }>; personalAccounts?: Array<{ id: string; space_id: string; name: string; kind: string; opening_minor: number; balance_minor?: number }>; personalRules?: Array<{ id: string; space_id: string; account_id?: string | null; kind: string; name: string; amount_mode: string; schedule?: string; amount_minor: number; due_day: number; starts_at: string; ends_at?: string | null; total_minor: number; duration_months: number; paid_minor: number; status: string; category?: string | null }>; personalOccurrences?: Array<{ id: string; rule_id: string; space_id: string; account_id?: string | null; period_key: string; due_at: string; expected_minor: number; actual_minor?: number | null; status: string; transaction_id?: string | null; rule_name?: string; rule_kind?: string; amount_mode?: string; rule_category?: string | null }>; payoutAccounts?: Array<{ space_id: string; label: string; account_number: string; linked_member_id?: string | null }>; familyEvents?: Array<{ id: string; space_id: string; title: string; kind: string; target_at: string; expected_minor: number; status: string; projectedMinor?: number; scheduledInflowMinor?: number; shortfallMinor?: number; needsBoost?: boolean }>; spaceHoldings?: Array<{ id: string; space_id: string; name: string; kind: string; amount_minor: number; notes?: string | null; acquired_at: string; matures_at?: string | null; expected_return_minor?: number; status?: string; created_at?: string }>; spaceLinks?: Array<{ hub_space_id: string; linked_space_id: string; status: string }>; spaceBankLinks?: Array<{ hub_space_id: string; linked_space_id: string; account_id: string }> };
type WritePatch = (next: Partial<DashboardData>, options?: { sync?: "soft" | "force" | "none"; keepOpen?: boolean }) => void;

const copy = {
  ar: {
    greeting: "صباح الخير",
    subtitle: "هذه صورتك المالية حتى اليوم",
    overview: "نظرة عامة",
    personal: "المحفظة الشخصية",
    household: "المنزل والعائلة",
    groups: "ديون",
    debts: "ديون",
    trip: "محفظة السفر",
    society: "الجمعيات",
    transactions: "معاملات",
    scheduled: "المعاملات المجدولة",
    subscriptions: "الاشتراكات",
    accounts: "الحسابات",
    account: "الحساب",
    ccards: "بطاقات الائتمان",
    budgets: "الميزانيات",
    goals: "الأهداف",
    charts_categories: "رسم بياني: الفئات",
    charts_time: "رسم بياني: الوقت",
    charts_future: "رسم بياني: المستقبل",
    charts_forecasts: "رسم بياني: التنبؤات",
    calendar: "تقويم",
    net_worth: "صافي الثروة",
    import_export: "استيراد/تصدير",
    options: "خيارات",
    category_admin: "إدارة الفئات",
    txn_templates: "قوالب المعاملة",
    reports: "التقارير",
    settings: "إعدادات",
    logout: "تسجيل الخروج",
    workspace: "مساحتي المالية",
    add: "إضافة عملية",
    newWallet: "محفظة جديدة",
    totalBalance: "صافي الرصيد",
    spendableFunds: "رصيد المجموعات",
    personalReserves: "فوائض شخصية",
    monthlySpend: "مصروف أغسطس",
    versus: "عن الشهر الماضي",
    protected: "محمي ولا يدخل في الصندوق",
    wallets: "محافظك",
    viewAll: "عرض الكل",
    tripGoal: "هدف رحلة العائلة",
    collected: "تم جمعه من الهدف",
    projected: "بالمعدل الحالي تصلون للهدف في مايو 2027",
    commonFund: "الصندوق المشترك",
    membersReserves: "فوائض الأعضاء",
    cashHeld: "النقد الفعلي",
    clarity: "لا تختلط الأرصدة الشخصية بأموال المجموعة",
    recent: "أحدث العمليات",
    obligations: "الالتزامات القادمة",
    homeBudget: "توزيع مصروف المنزل",
    paid: "مدفوع",
    remaining: "متبقي",
    extra: "فائض شخصي",
    monthlyContribution: "المساهمة الشهرية",
    nextDue: "القسط القادم",
    members: "الأعضاء",
    income: "دخل",
    expense: "مصروف",
    contribution: "مساهمة",
    reimbursement: "تعويض",
    mandatory: "إلزامي",
    personalReserve: "فائض شخصي",
    general: "عام",
    amount: "المبلغ",
    description: "الوصف",
    wallet: "المحفظة",
    allocation: "تخصيص المبلغ",
    save: "حفظ العملية",
    cancel: "إلغاء",
    saving: "جارٍ الحفظ...",
    transactionAdded: "تمت إضافة العملية بنجاح",
    walletName: "اسم المحفظة",
    walletType: "نوع المحفظة",
    goal: "الهدف المالي",
    create: "إنشاء المحفظة",
    search: "ابحث في العمليات...",
    allTransactions: "جميع العمليات",
    date: "التاريخ",
    status: "الحالة",
    approved: "معتمدة",
    memberProgress: "التزام أعضاء رحلة العائلة",
    invite: "دعوة عضو",
    roleOwner: "المالك",
    roleManager: "مدير",
    roleSupervisor: "مشرف",
    roleTreasurer: "أمين الصندوق",
    roleMember: "عضو",
    householdInsight: "مصروف المنزل أقل بـ 8% من متوسط آخر ثلاثة أشهر",
    smartInsight: "ملاحظة وازن",
    privacy: "الخصوصية أولاً",
    privacyText: "لا يرى أي عضو محفظتك الشخصية. تظهر للمجموعة فقط التحويلات التي تختار مشاركتها.",
    access: "الصلاحيات",
    accessText: "المدير يضبط من يضيف/يعدّل/يحذف. لا يعدّل عضو عملية أنشأها دور أعلى منه.",
    export: "تصدير التقرير",
    categories: ["السكن", "الطعام", "المواصلات", "التعليم", "أخرى"],
    empty: "لا توجد بيانات بعد",
    error: "تعذر تحميل البيانات. حاول مرة أخرى.",
  },
  en: {
    account: "Account",
    greeting: "Good morning",
    subtitle: "Here is your financial picture today",
    overview: "Overview",
    personal: "Personal wallet",
    household: "Home & family",
    groups: "Debts",
    debts: "Debts",
    trip: "Travel wallet",
    society: "Savings circles",
    transactions: "Transactions",
    scheduled: "Scheduled transactions",
    subscriptions: "Subscriptions",
    accounts: "Accounts",
    ccards: "Credit cards",
    budgets: "Budgets",
    goals: "Goals",
    charts_categories: "Charts: categories",
    charts_time: "Charts: time",
    charts_future: "Charts: future",
    charts_forecasts: "Charts: forecasts",
    calendar: "Calendar",
    net_worth: "Net worth",
    import_export: "Import / Export",
    options: "Options",
    category_admin: "Manage categories",
    txn_templates: "Transaction templates",
    reports: "Reports",
    settings: "Settings",
    logout: "Sign out",
    workspace: "My money space",
    add: "Add transaction",
    newWallet: "New wallet",
    totalBalance: "Net balance",
    spendableFunds: "Group funds",
    personalReserves: "Personal reserves",
    monthlySpend: "August spending",
    versus: "vs last month",
    protected: "Protected from group spending",
    wallets: "Your wallets",
    viewAll: "View all",
    tripGoal: "Family trip goal",
    collected: "collected of the goal",
    projected: "At this pace, you will reach the goal in May 2027",
    commonFund: "Common fund",
    membersReserves: "Member reserves",
    cashHeld: "Actual cash held",
    clarity: "Personal reserves never mix with group funds",
    recent: "Recent activity",
    obligations: "Upcoming obligations",
    homeBudget: "Home spending split",
    paid: "Paid",
    remaining: "Remaining",
    extra: "Personal reserve",
    monthlyContribution: "Monthly contribution",
    nextDue: "Next due",
    members: "members",
    income: "Income",
    expense: "Expense",
    contribution: "Contribution",
    reimbursement: "Reimbursement",
    mandatory: "Mandatory",
    personalReserve: "Personal reserve",
    general: "General",
    amount: "Amount",
    description: "Description",
    wallet: "Wallet",
    allocation: "Allocation",
    save: "Save transaction",
    cancel: "Cancel",
    saving: "Saving...",
    transactionAdded: "Transaction added successfully",
    walletName: "Wallet name",
    walletType: "Wallet type",
    goal: "Financial goal",
    create: "Create wallet",
    search: "Search transactions...",
    allTransactions: "All transactions",
    date: "Date",
    status: "Status",
    approved: "Approved",
    memberProgress: "Family trip member progress",
    invite: "Invite member",
    roleOwner: "Owner",
    roleManager: "Manager",
    roleSupervisor: "Supervisor",
    roleTreasurer: "Treasurer",
    roleMember: "Member",
    householdInsight: "Home spending is 8% below your three-month average",
    smartInsight: "Wazen insight",
    privacy: "Privacy first",
    privacyText: "No member can see your personal wallet. Groups only see transfers you explicitly share.",
    access: "Permissions",
    accessText: "The manager sets who can add, edit, or delete. Members cannot change posts from a higher role.",
    export: "Export report",
    categories: ["Housing", "Food", "Transport", "Education", "Other"],
    empty: "No data yet",
    error: "Could not load your data. Please try again.",
  },
} as const;

const primaryNavItems: { id: ViewId; icon: typeof LayoutDashboard }[] = [
  { id: "overview", icon: LayoutDashboard },
  { id: "transactions", icon: ReceiptText },
  { id: "scheduled", icon: Clock3 },
  { id: "accounts", icon: WalletCards },
  { id: "ccards", icon: CreditCard },
  { id: "budgets", icon: PiggyBank },
  { id: "debts", icon: Scale },
  { id: "goals", icon: Target },
  { id: "calendar", icon: CalendarDays },
  { id: "net_worth", icon: Landmark },
];
const chartNavItems: { id: ViewId; icon: typeof LayoutDashboard }[] = [
  { id: "charts_categories", icon: BarChart3 },
  { id: "charts_time", icon: BarChart3 },
  { id: "charts_future", icon: BarChart3 },
  { id: "charts_forecasts", icon: BarChart3 },
];
const moreNavItems: { id: ViewId; icon: typeof LayoutDashboard }[] = [
  { id: "import_export", icon: Download },
];
const optionNavItems: { id: ViewId; icon: typeof LayoutDashboard }[] = [
  { id: "category_admin", icon: Palette },
  { id: "txn_templates", icon: Sparkles },
];
const navItems = [...primaryNavItems, ...chartNavItems, ...moreNavItems];

const typeIcons: Record<string, typeof WalletCards> = {
  personal: WalletCards,
  household: House,
  trip: Plane,
  society: Repeat2,
  group: Users,
};

const typeLabels = {
  ar: { personal: "شخصية", household: "منزلية", trip: "سفر", society: "جمعية", group: "مجموعة" },
  en: { personal: "Personal", household: "Household", trip: "Travel", society: "Circle", group: "Group" },
};

function planFeaturesOf(data?: DashboardData | null) {
  return data?.entitlements?.features?.length ? data.entitlements.features : ["personal"];
}

const DISMISSED_ALERTS_KEY = "wazen-dismissed-workspace-alerts";

function readDismissedWorkspaceAlerts(): Record<string, string> {
  try {
    const raw = window.localStorage.getItem(DISMISSED_ALERTS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    return Object.fromEntries(
      Object.entries(parsed as Record<string, unknown>).filter(
        (entry): entry is [string, string] => typeof entry[0] === "string" && typeof entry[1] === "string",
      ),
    );
  } catch {
    return {};
  }
}

function writeDismissedWorkspaceAlerts(next: Record<string, string>) {
  try {
    window.localStorage.setItem(DISMISSED_ALERTS_KEY, JSON.stringify(next));
  } catch {
    /* ignore */
  }
}

function alertDismissFingerprint(alert: { id: string; ar: string; en: string }) {
  return `${alert.id}::${alert.ar}::${alert.en}`;
}

function graceSpaceTypesOf(data?: DashboardData | null) {
  return data?.entitlements?.retention?.spaceTypes ?? [];
}

function planAllowsStatements(features: string[]) {
  return planHasFeature(features, "statements") || planHasFeature(features, "documents");
}

function memberSpaceTypesOf(data: DashboardData | null | undefined) {
  return [...new Set((data?.spaces ?? []).map((space) => space.type))];
}

function myRoleInSpace(data: DashboardData, space: Space) {
  if (space.owner_user_id === data.user.id) return "owner";
  const mine = data.members.find((member) => member.space_id === space.id && member.user_id === data.user.id);
  return String(mine?.role ?? "member");
}

function creatorRoleForTxn(data: DashboardData, space: Space, transaction: Transaction) {
  if (!transaction.user_id) return null;
  if (transaction.user_id === space.owner_user_id) return "owner";
  const row = data.members.find((member) => member.space_id === space.id && member.user_id === transaction.user_id);
  return row?.role ?? "member";
}

function canActorTxnAction(data: DashboardData, space: Space | undefined, action: "view" | "add" | "edit" | "delete", transaction?: Transaction) {
  if (!space) return false;
  if (space.type === "personal") {
    return space.owner_user_id === data.user.id || myRoleInSpace(data, space) === "owner";
  }
  const actorRole = myRoleInSpace(data, space);
  return clientCanSpaceTxnAction({
    actorRole,
    space,
    action,
    creatorUserId: transaction?.user_id,
    creatorRole: transaction ? creatorRoleForTxn(data, space, transaction) : null,
    ownerUserId: space.owner_user_id,
  });
}

function canPrintForSpace(data: DashboardData, space: Space) {
  const role = myRoleInSpace(data, space);
  const features = planFeaturesOf(data);
  return canPrintSpaceArtifacts(role, features)
    && quotaRemaining(data.entitlements?.usage?.printsThisMonth ?? 0, data.entitlements?.printLimit ?? 0) > 0;
}

function goToPricing() {
  window.location.assign("/pricing");
}

function PlanLockBadge({ locale }: { locale: Locale }) {
  return <em className="plan-lock-badge">{locale === "ar" ? "ترقية" : "Upgrade"}</em>;
}

function UpgradeGate({ locale, title, text }: { locale: Locale; title: string; text: string }) {
  return (
    <article className="panel upgrade-gate">
      <div className="empty-state">
        <Lock size={28} />
        <strong>{title}</strong>
        <p>{text}</p>
        <div className="upgrade-gate-actions">
          <a className="primary-button" href="/pricing">{locale === "ar" ? "عرض الباقات والترقية" : "View plans and upgrade"}</a>
          <a className="secondary-button" href="/billing">{locale === "ar" ? "باقتي الحالية" : "Current plan"}</a>
        </div>
      </div>
    </article>
  );
}

function UpgradeNoticeModal({ locale, title, text, onClose }: { locale: Locale; title: string; text: string; onClose: () => void }) {
  return (
    <Modal title={title} onClose={onClose} className="upgrade-notice-modal">
      <div className="upgrade-notice">
        <Lock size={28} />
        <p>{text}</p>
        <div className="modal-actions">
          <button type="button" className="secondary-button" onClick={onClose}>{locale === "ar" ? "إغلاق" : "Close"}</button>
          <a className="primary-button" href="/pricing">{locale === "ar" ? "ترقية الباقة" : "Upgrade plan"}</a>
        </div>
      </div>
    </Modal>
  );
}

function formatMoney(minor: number, currency: string, locale: Locale, compact = false) {
  return formatMoneyMinor(minor, currency || "OMR", locale, { compact });
}

function nameOf(space: Space, locale: Locale) {
  return locale === "ar" ? space.name_ar : space.name_en;
}

function transactionName(transaction: Transaction, locale: Locale) {
  return locale === "ar" ? transaction.description_ar : transaction.description_en;
}

function todayDateInput() {
  return new Date().toISOString().slice(0, 10);
}

function occurredAtToDateInput(iso: string | undefined) {
  const day = String(iso ?? "").slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(day) ? day : todayDateInput();
}

/** DateField stores YYYY-MM-DD; API expects ISO datetime. */
function dateInputToOccurredAt(date: string) {
  const day = String(date ?? "").trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return new Date().toISOString();
  return `${day}T12:00:00.000Z`;
}

function currencyMajor(minor: number, currency: string) {
  return minor / (10 ** currencyScale(currency));
}

function personGoalMinor(member: Member) {
  return Math.max(0, member.due_minor);
}

function spaceGoalMinor(space: Space, data: DashboardData) {
  const membersDue = data.members.filter((member) => member.space_id === space.id).reduce((sum, member) => sum + member.due_minor, 0);
  if (membersDue > 0) return membersDue;
  const plan = data.plans.find((item) => String(item.space_id) === space.id);
  const monthly = Number(plan?.amount_minor ?? 0);
  const duration = Number(plan?.duration_months ?? 0);
  if (monthly > 0 && duration > 0) return monthly * duration;
  return space.goal_minor;
}

function spaceLedger(space: Space, data: DashboardData) {
  const rows = data.transactions.filter((row) => row.space_id === space.id && isLiveTransaction(row) && !isPeerSettlementTransfer(row));
  const income = typeof space.posted_income_minor === "number"
    ? space.posted_income_minor
    : rows.filter((row) => ["income", "contribution"].includes(row.kind)).reduce((sum, row) => sum + row.amount_minor, 0);
  const spend = spacePostedSpendMinor({
    spaceType: space.type,
    spaceId: space.id,
    postedExpenseMinor: space.posted_expense_minor,
    transactions: rows,
    tripExpenses: data.tripExpenses,
  });
  const holdingsMinor = (data.spaceHoldings ?? [])
    .filter((row) => row.space_id === space.id && (row.status ?? "active") === "active")
    .reduce((sum, row) => sum + Number(row.amount_minor || 0), 0);
  const remaining = space.type === "trip"
    ? space.balance_minor
    : ["society", "group"].includes(space.type)
      ? space.balance_minor + holdingsMinor
      : income - spend;
  return { income, spend, remaining };
}

function isLiveTransaction(transaction: { status?: string }) {
  return (transaction.status ?? "approved") === "approved";
}

/** Hide edit-replacements from lists; voided rows stay visible as cancelled. */
function isListedTransaction(transaction: { status?: string }) {
  return (transaction.status ?? "approved") !== "superseded";
}

function transactionWasEdited(transaction: { modified_at?: string | null; edit_count?: number | null }) {
  return Boolean(transaction.modified_at) || Number(transaction.edit_count ?? 0) > 0;
}

function transactionStatusLabel(status: string | undefined, locale: Locale) {
  const key = status ?? "approved";
  const ar: Record<string, string> = {
    approved: "معتمدة",
    voided: "ملغاة",
    superseded: "مستبدلة",
    deferred: "مؤجّلة",
    skipped: "موقوفة",
    pending: "معلّقة",
    posted: "مرحلة",
  };
  const en: Record<string, string> = {
    approved: "Posted",
    voided: "Voided",
    superseded: "Replaced",
    deferred: "Deferred",
    skipped: "Paused",
    pending: "Pending",
    posted: "Posted",
  };
  return (locale === "ar" ? ar : en)[key] ?? key;
}

function spaceMonthlyFlow(space: Space, data: DashboardData) {
  if (space.type === "personal") {
    const currentKey = periodKeyFromDate(new Date().toISOString());
    const occurrences = (data.personalOccurrences ?? []).filter((row) => row.space_id === space.id);
    const isDropped = (row: NonNullable<DashboardData["personalOccurrences"]>[number]) => ["skipped", "deferred"].includes(row.status);
    const cancelledRuleIds = new Set(occurrences.filter((row) => row.period_key === currentKey && isDropped(row)).map((row) => row.rule_id));
    const monthlyRules = (data.personalRules ?? []).filter((rule) => rule.space_id === space.id && rule.status === "active" && (rule.schedule ?? "monthly") === "monthly");
    const remaining = occurrences.filter((row) => row.period_key === currentKey && row.status === "pending" && !isDropped(row));
    const rules = monthlyRules.filter((rule) => !cancelledRuleIds.has(rule.id));
    return {
      inflow: rules.filter((rule) => rule.kind === "income").reduce((sum, rule) => sum + Number(rule.amount_minor), 0),
      outflow: rules.filter((rule) => rule.kind === "expense").reduce((sum, rule) => sum + Number(rule.amount_minor), 0),
      remainingIn: remaining.filter((row) => row.rule_kind === "income").reduce((sum, row) => sum + Number(row.actual_minor ?? row.expected_minor), 0),
      remainingOut: remaining.filter((row) => row.rule_kind !== "income").reduce((sum, row) => sum + Number(row.actual_minor ?? row.expected_minor), 0),
    };
  }
  if (space.type === "trip") {
    const pendingOut = data.settlements
      .filter((row) => row.space_id === space.id && row.status === "pending" && !String(row.from_member_id).startsWith("space:") && !String(row.to_member_id).startsWith("space:"))
      .reduce((sum, row) => sum + (Number(row.amount_minor) || 0), 0);
    return { inflow: 0, outflow: 0, remainingIn: 0, remainingOut: pendingOut };
  }
  const plan = data.plans.find((item) => String(item.space_id) === space.id);
  const monthly = Number(plan?.amount_minor ?? 0);
  const contributors = data.members.filter((member) => member.space_id === space.id && (member.status ?? "active") === "active" && Number(member.due_minor) > 0).length;
  const since = Date.now() - 90 * 24 * 60 * 60 * 1000;
  const recentSpend = data.transactions
    .filter((row) => row.space_id === space.id && row.kind === "expense" && isLiveTransaction(row) && !isPeerSettlementTransfer(row) && new Date(row.occurred_at).getTime() >= since)
    .reduce((sum, row) => sum + row.amount_minor, 0);
  const inflow = monthly * contributors;
  const outflow = Math.round(recentSpend / 3);
  return { remainingIn: inflow, remainingOut: outflow, inflow, outflow };
}

function memberPosition(member: Member, data?: DashboardData, spaceId?: string) {
  const plan = data?.plans.find((item) => String(item.space_id) === member.space_id);
  const accruedDue = data ? memberAccruedDueMinor(member, data.installments ?? [], plan) : Number(member.due_minor) || 0;
  const paid = Number(member.paid_minor) || 0;
  const remainingDue = Math.max(0, accruedDue - paid);
  const advance = Math.max(0, paid - accruedDue);
  const cashCredit = memberDisplayCreditMinor(member, { accruedDueMinor: accruedDue, transactions: data?.transactions });
  let debit = remainingDue;
  let credit = cashCredit;
  let fundLeftoverMinor = 0;
  let fundShortfallMinor = 0;
  let settlementCreditMinor = 0;
  let settlementDebitMinor = 0;
  const settlePlan = { fromFundMinor: 0, fromMembersMinor: 0, toMembersMinor: 0, toFundMinor: 0 };
  const expenseSpaceId = spaceId ?? member.space_id;
  const tripSpace = Boolean(data && expenseSpaceId && data.spaces.find((item) => item.id === expenseSpaceId)?.type === "trip");
  if (data && expenseSpaceId && tripSpace) {
    // Before any bill: show unpaid dues as عليه and only true advance as له (not «fund owes him his contribution»).
    if (!tripHasBillActivity(data.tripExpenses, expenseSpaceId)) {
      debit = remainingDue;
      credit = cashCredit;
    } else {
      const position = tripMemberPosition({
        spaceId: expenseSpaceId,
        memberId: member.id,
        paidMinor: paid,
        expenses: data.tripExpenses,
        splits: data.expenseSplits,
        settlements: data.settlements,
      });
      const fundNet = position.paidMinor - position.fundShareMinor;
      fundLeftoverMinor = Math.max(0, fundNet);
      fundShortfallMinor = Math.max(0, -fundNet);
      settlementCreditMinor = Math.max(0, position.netMinor - fundNet);
      settlementDebitMinor = Math.max(0, fundNet - position.netMinor);
      for (const row of data.settlements) {
        if (row.space_id !== expenseSpaceId || row.status !== "pending") continue;
        const amount = Number(row.amount_minor) || 0;
        if (row.to_member_id === member.id) {
          if (isFundId(row.from_member_id)) settlePlan.fromFundMinor += amount;
          else settlePlan.fromMembersMinor += amount;
        }
        if (row.from_member_id === member.id) {
          if (isFundId(row.to_member_id)) settlePlan.toFundMinor += amount;
          else settlePlan.toMembersMinor += amount;
        }
      }
      credit = memberExtraCreditMinor(member, data.transactions) + Math.max(0, position.netMinor);
      debit = Math.max(0, -position.netMinor);
    }
  } else if (data && expenseSpaceId) {
    let fundShares = 0;
    for (const expense of data.tripExpenses.filter((item) => item.space_id === expenseSpaceId)) {
      if (!isFundPaidExpense(expense)) continue;
      const share = data.expenseSplits.find((row) => row.expense_id === expense.id && row.member_id === member.id);
      fundShares += share ? Number(share.share_minor) || 0 : 0;
    }
    const pool = memberFundPoolNet(paid, fundShares);
    const settleNet = memberSettlementNet(member.id, data, expenseSpaceId);
    const spaceType = data.spaces.find((item) => item.id === expenseSpaceId)?.type;
    fundLeftoverMinor = pool.leftoverMinor;
    fundShortfallMinor = pool.shortfallMinor;
    settlementCreditMinor = Math.max(0, settleNet);
    settlementDebitMinor = Math.max(0, -settleNet);
    // Fund shares already net against paid — avoid double-counting paid−accrued advance.
    credit = fundShares > 0
      ? memberExtraCreditMinor(member, data.transactions) + pool.leftoverMinor
      : cashCredit;
    debit = (spaceType === "trip" ? 0 : remainingDue) + pool.shortfallMinor;
    debit += settlementDebitMinor;
    credit += settlementCreditMinor;
  }
  const goalMinor = Number(member.due_minor) || 0;
  const paidTowardGoalMinor = goalMinor > 0 ? Math.min(paid, goalMinor) : paid;
  const paidAdvanceMinor = Math.max(0, paid - paidTowardGoalMinor);
  const net = netMemberClaim(debit, credit);
  return {
    remainingDue,
    advance,
    cashCredit,
    fundLeftoverMinor,
    fundShortfallMinor,
    settlementCreditMinor,
    settlementDebitMinor,
    settlePlan,
    paidTowardGoalMinor,
    paidAdvanceMinor,
    ...net,
    debit: net.debitMinor,
    credit: net.creditMinor,
  };
}

function buildSpaceRosterRows(
  space: Space,
  data: DashboardData,
  tripUsesFundCash?: boolean,
  locale: Locale = "ar",
): RosterMemberRow[] {
  const members = data.members.filter((member) => member.space_id === space.id);
  return members.map((member) => {
    const pos = memberPosition(member, data, space.id);
    const extraMinor = space.type === "trip"
      ? memberTripPocketMinor(member.id, space.id, data.tripExpenses)
      : Number(member.addon_minor ?? 0);
    const usesFundCash = Boolean(tripUsesFundCash || tripWalletUsesFundCash({
      spaceId: space.id,
      expenses: data.tripExpenses,
      membersPaidMinor: members.map((item) => item.paid_minor),
    }));
    const paidMinor = space.type === "trip"
      ? (usesFundCash
        ? Number(member.paid_minor) || 0
        : memberTripPaidMinor(member.id, space.id, member.paid_minor, data.settlements, {
          expenses: data.tripExpenses,
          splits: data.expenseSplits,
          membersPaidMinor: members.map((item) => item.paid_minor),
        }))
      : Number(member.paid_minor) || 0;
    const payments = data.transactions
      .filter((txn) => txn.space_id === space.id
        && txn.member_id === member.id
        && txn.kind === "contribution"
        && (txn.status ?? "approved") === "approved")
      .slice()
      .sort((a, b) => new Date(b.occurred_at).getTime() - new Date(a.occurred_at).getTime());
    const last = payments[0];
    const lastNote = last
      ? `${new Date(last.occurred_at).toLocaleDateString(locale === "ar" ? "ar-OM" : "en-GB")} · ${locale === "ar" ? last.description_ar : last.description_en}`
      : "";
    const arrearsNote = pos.debit > 0
      ? (locale === "ar" ? `متأخر ${formatMoney(pos.debit, space.currency, locale)}` : `Arrears ${formatMoney(pos.debit, space.currency, locale)}`)
      : "";
    const details = [lastNote, arrearsNote].filter(Boolean).join(" · ");
    return {
      id: member.id,
      display_name: member.display_name,
      goal_minor: personGoalMinor(member),
      paid_minor: paidMinor,
      extra_minor: extraMinor,
      owes_minor: pos.debit,
      credit_minor: pos.credit,
      status: member.status ?? "active",
      details,
    };
  });
}

function StatementPrintMenu({
  locale,
  locked,
  canShare,
  space,
  data,
}: {
  locale: Locale;
  locked?: boolean;
  canShare?: boolean;
  space: Space;
  data: DashboardData;
}) {
  const [open, setOpen] = useState(false);
  const memberRows = useMemo(
    () => (["society", "group", "household", "trip"].includes(space.type) ? buildSpaceRosterRows(space, data, undefined, locale) : []),
    [space, data, locale],
  );
  return (
    <>
      <div className={`statement-print-menu${locked ? " is-plan-locked" : ""}`}>
        <button
          type="button"
          className={locked ? "is-plan-locked" : ""}
          aria-expanded={open}
          onClick={() => {
            if (locked) { goToPricing(); return; }
            setOpen(true);
          }}
        >
          <Printer size={16} />
          {locale === "ar" ? "كشف حساب" : "Statement"}
          <ChevronDown size={15} />
          {locked ? <PlanLockBadge locale={locale} /> : null}
        </button>
      </div>
      {open && !locked ? (
        <StatementExportModal
          locale={locale}
          spaceId={space.id}
          spaceName={nameOf(space, locale)}
          issuerName={data.user.displayName}
          features={data.entitlements?.features}
          spaces={data.spaces}
          members={data.members}
          accounts={data.personalAccounts ?? []}
          transactions={data.transactions}
          occurrences={data.personalOccurrences ?? []}
          holdings={(data.spaceHoldings ?? []).filter((row) => row.space_id === space.id)}
          memberRows={memberRows}
          statementCopyJson={space.statement_copy_json}
          canShare={canShare}
          onShare={(filter) => void shareSpaceStatement(space, locale, filter, Boolean(canShare))}
          onClose={() => setOpen(false)}
        />
      ) : null}
    </>
  );
}

function SpaceOverflowMenu({
  locale,
  items,
}: {
  locale: Locale;
  items: Array<{ id: string; label: string; icon: ReactNode; onClick: () => void; locked?: boolean }>;
}) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDoc = (event: MouseEvent) => {
      if (!wrapRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, [open]);
  if (!items.length) return null;
  return (
    <div className="space-overflow-menu statement-print-menu" ref={wrapRef}>
      <button type="button" aria-expanded={open} aria-haspopup="menu" onClick={() => setOpen((current) => !current)}>
        <MoreVertical size={16} />
        {locale === "ar" ? "المزيد" : "More"}
        <ChevronDown size={15} />
      </button>
      {open ? (
        <div className="statement-print-panel space-overflow-panel" role="menu">
          {items.map((item) => (
            <button
              type="button"
              key={item.id}
              role="menuitem"
              className={item.locked ? "is-plan-locked" : ""}
              onClick={() => {
                setOpen(false);
                item.onClick();
              }}
            >
              {item.icon}
              {item.label}
              {item.locked ? <PlanLockBadge locale={locale} /> : null}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

async function shareSpaceStatement(space: Space, locale: Locale, filter: StatementTxnFilter, canShare: boolean) {
  if (!canShare) {
    goToPricing();
    return;
  }
  try {
    const response = await apiFetch("/api/dashboard", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        action: "createAssociationStatementShare",
        idempotencyKey: crypto.randomUUID(),
        spaceId: space.id,
        filter,
        locale,
      }),
    });
    const result = await response.json() as { error?: string; notification?: { whatsappUrl?: string | null; receiptUrl?: string | null } };
    if (!response.ok) throw new Error(result.error ?? "SHARE_FAILED");
    if (result.notification?.whatsappUrl) openWhatsAppUrl(result.notification.whatsappUrl);
    else if (result.notification?.receiptUrl) window.open(result.notification.receiptUrl, "_blank", "noopener,noreferrer");
  } catch {
    window.alert(locale === "ar" ? "تعذر تجهيز رابط كشف الجمعية." : "Could not prepare the association statement link.");
  }
}

function printAccountingPeriod(space: Space, period: NonNullable<DashboardData["periods"]>[number], data: DashboardData, locale: Locale) {
  const start = new Date(period.starts_at).getTime();
  const end = new Date(period.ends_at || period.closed_at || new Date().toISOString()).getTime();
  const reportSpace = { id: space.id, name_ar: space.name_ar, name_en: space.name_en, type: space.type, currency: space.currency, balance_minor: space.balance_minor, goal_minor: space.goal_minor };
  void consumePlanQuota("print", locale, space.id).then((quota) => {
    if (!quota.ok) return;
    void printWazenHtml((logoUrl) => buildReportHtml({
    locale,
    reportType: "period",
    logoUrl,
    issuerName: period.label,
    titleOverride: locale === "ar" ? `كشف الفترة المحاسبية — ${period.label}` : `Accounting period — ${period.label}`,
    space: reportSpace,
    spaces: [reportSpace],
    members: data.members.filter((member) => member.space_id === space.id).map((member) => ({
      id: member.id,
      space_id: member.space_id,
      display_name: member.display_name,
      email: member.email,
      role: member.role,
      due_minor: member.due_minor,
      paid_minor: member.paid_minor,
      extra_minor: member.extra_minor + Number(member.addon_minor ?? 0),
    })),
    transactions: data.transactions.filter((txn) => {
      if (txn.space_id !== space.id) return false;
      const at = new Date(txn.occurred_at).getTime();
      return at >= start && at <= end;
    }),
  }), true).then((opened) => {
    if (!opened) window.alert(locale === "ar" ? "اسمح بالنوافذ المنبثقة لطباعة الكشف." : "Allow pop-ups to print the statement.");
  });
  });
}

/** Pending peer/fund settlements only (excludes fund-deficit rows covered by share netting). */
function memberSettlementNet(memberId: string, data: DashboardData, spaceId: string) {
  let net = 0;
  for (const settlement of data.settlements.filter((item) => item.space_id === spaceId && item.status === "pending")) {
    if (String(settlement.to_member_id).startsWith("space:")) continue;
    if (String(settlement.from_member_id).startsWith("space:")) {
      if (settlement.to_member_id === memberId) net += Number(settlement.amount_minor) || 0;
      continue;
    }
    const amount = Number(settlement.amount_minor) || 0;
    if (settlement.to_member_id === memberId) net += amount;
    if (settlement.from_member_id === memberId) net -= amount;
  }
  return net;
}

function TripExpenseList({ space, data, locale, onEditExpense, onTxnChanged }: { space: Space; data: DashboardData; locale: Locale; onEditExpense: (expenseId: string) => void; onTxnChanged: (next: Partial<DashboardData>) => void }) {
  const [query, setQuery] = useState("");
  const [payer, setPayer] = useState("all");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [sort, setSort] = useState<TripExpenseSort>("number_desc");
  const all = useMemo(() => data.tripExpenses.filter((expense) => expense.space_id === space.id), [data.tripExpenses, space.id]);
  const namesByExpense = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const split of data.expenseSplits) map.set(split.expense_id, [...(map.get(split.expense_id) ?? []), split.display_name]);
    return map;
  }, [data.expenseSplits]);
  const payers = useMemo(() => {
    const map = new Map<string, string>();
    for (const expense of all) if (expense.paid_from !== "common_fund" && expense.paid_by_member_id) map.set(expense.paid_by_member_id, expense.paid_by_name);
    return [...map.entries()].sort((a, b) => a[1].localeCompare(b[1], "ar"));
  }, [all]);
  const rows = useMemo(() => filterTripExpenses([...all], namesByExpense, { query, payer, from, to, sort, currency: space.currency }), [all, namesByExpense, query, payer, from, to, sort, space.currency]);
  const filtered = Boolean(query.trim() || payer !== "all" || from || to);
  const totalMinor = rows.reduce((sum, expense) => sum + expense.amount_minor, 0);
  return (
    <>
      {all.length ? (
        <div className="trip-expense-tools">
          <label className="trip-expense-search">
            <Search size={15} />
            <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder={locale === "ar" ? "ابحث برقم المعاملة (#12) أو التاريخ أو المبلغ أو الاسم" : "Search by entry # (#12), date, amount, or name"} aria-label={locale === "ar" ? "بحث في المصروفات" : "Search expenses"} />
          </label>
          <select value={payer} onChange={(event) => setPayer(event.target.value)} aria-label={locale === "ar" ? "دُفع من" : "Paid from"}>
            <option value="all">{locale === "ar" ? "دُفع من: الكل" : "Paid from: all"}</option>
            <option value="fund">{locale === "ar" ? "صندوق الجمعية" : "Association fund"}</option>
            {payers.map(([id, name]) => <option key={id} value={id}>{locale === "ar" ? `حساب ${name}` : `${name}'s account`}</option>)}
          </select>
          <label className="trip-expense-date-filter"><span>{locale === "ar" ? "من" : "From"}</span><input type="date" value={from} max={to || undefined} onChange={(event) => setFrom(event.target.value)} /></label>
          <label className="trip-expense-date-filter"><span>{locale === "ar" ? "إلى" : "To"}</span><input type="date" value={to} min={from || undefined} onChange={(event) => setTo(event.target.value)} /></label>
          <select value={sort} onChange={(event) => setSort(event.target.value as TripExpenseSort)} aria-label={locale === "ar" ? "الترتيب" : "Sort"}>
            <option value="number_desc">{locale === "ar" ? "رقم المعاملة: الأحدث أولاً" : "Entry #: latest first"}</option>
            <option value="number_asc">{locale === "ar" ? "رقم المعاملة: من 1" : "Entry #: from 1"}</option>
            <option value="newest">{locale === "ar" ? "التاريخ: الأحدث أولاً" : "Date: newest first"}</option>
            <option value="oldest">{locale === "ar" ? "التاريخ: الأقدم أولاً" : "Date: oldest first"}</option>
            <option value="amount_desc">{locale === "ar" ? "الأعلى مبلغاً" : "Highest amount"}</option>
            <option value="amount_asc">{locale === "ar" ? "الأقل مبلغاً" : "Lowest amount"}</option>
            <option value="name">{locale === "ar" ? "الوصف (أ-ي)" : "Description (A-Z)"}</option>
          </select>
          <p className="trip-expense-summary">
            {locale === "ar" ? `${rows.length} من ${all.length} مصروف · المجموع ${formatMoney(totalMinor, space.currency, locale)}` : `${rows.length} of ${all.length} expenses · total ${formatMoney(totalMinor, space.currency, locale)}`}
            {filtered ? <button type="button" className="link-button" onClick={() => { setQuery(""); setPayer("all"); setFrom(""); setTo(""); }}>{locale === "ar" ? "مسح البحث والفلاتر" : "Clear search and filters"}</button> : null}
          </p>
        </div>
      ) : null}
      <div className="transaction-list">{rows.map((expense) => <div className="trip-expense-row" key={expense.id}><div className="transaction-row"><div className="transaction-icon reimbursement"><HandCoins size={17} /></div><div className="transaction-main"><strong><EntryNo seq={expense.seq_no} />{expense.description}</strong><span><time className="trip-expense-date" dateTime={expense.occurred_at}>{new Date(expense.occurred_at).toLocaleDateString(locale === "ar" ? "ar-OM" : "en-GB")}</time>{" · "}{locale === "ar" ? (expense.paid_from === "common_fund" ? "دُفع من صندوق الجمعية" : `دفع بواسطة ${expense.paid_by_name}`) : (expense.paid_from === "common_fund" ? "Paid from association fund" : `Paid by ${expense.paid_by_name}`)}</span></div><strong className="amount-negative">{formatMoney(expense.amount_minor, space.currency, locale)}</strong><div className="transaction-actions"><button type="button" title={locale === "ar" ? "تعديل المصروف" : "Edit expense"} aria-label={locale === "ar" ? "تعديل المصروف" : "Edit expense"} onClick={() => onEditExpense(expense.id)}><Pencil size={15} /></button><button type="button" title={locale === "ar" ? "تقسيم بالتساوي على كل الأعضاء" : "Split equally among all members"} aria-label={locale === "ar" ? "تقسيم بالتساوي" : "Split equally"} onClick={() => { if (window.confirm(locale === "ar" ? "تقسيم هذا المصروف بالتساوي على الأعضاء الحاليين بمن فيهم الجدد؟" : "Split this expense equally among current members, including new ones?")) void apiFetch("/api/dashboard", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "resplitTripExpenses", idempotencyKey: crypto.randomUUID(), spaceId: space.id, expenseId: expense.id }) }).then(async (response) => { const result = await response.json() as Partial<DashboardData> & { error?: string }; if (!response.ok) throw new Error(result.error ?? "RESPLIT_FAILED"); onTxnChanged(result); }).catch((error: unknown) => window.alert(error instanceof Error ? error.message : "RESPLIT_FAILED")); }}><Users size={15} /></button><button type="button" className="danger" title={locale === "ar" ? "حذف المصروف" : "Delete expense"} aria-label={locale === "ar" ? "حذف المصروف" : "Delete expense"} onClick={() => { if (window.confirm(locale === "ar" ? "حذف هذا المصروف والتسويات المرتبطة به؟" : "Delete this group expense and its settlements?")) void apiFetch("/api/dashboard", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "voidTripExpense", idempotencyKey: crypto.randomUUID(), expenseId: expense.id }) }).then(async (response) => { const result = await response.json() as Partial<DashboardData> & { error?: string }; if (!response.ok) throw new Error(result.error ?? "VOID_FAILED"); onTxnChanged(result); }).catch((error: unknown) => window.alert(error instanceof Error ? error.message : "VOID_FAILED")); }}><Trash2 size={15} /></button></div></div><div className="split-chips">{data.expenseSplits.filter((split) => split.expense_id === expense.id).map((split) => <span key={split.id} className={expense.paid_from !== "common_fund" && split.member_id === expense.paid_by_member_id ? "payer-share" : ""}>{split.display_name}: {formatMoney(split.share_minor, space.currency, locale)}{expense.paid_from !== "common_fund" && split.member_id === expense.paid_by_member_id ? (locale === "ar" ? " · حصته" : " · share") : ""}</span>)}</div><p className="expense-split-note">{(() => { const splits = data.expenseSplits.filter((split) => split.expense_id === expense.id); const payerShare = splits.find((split) => split.member_id === expense.paid_by_member_id)?.share_minor ?? 0; const owedToPayer = Math.max(0, expense.amount_minor - payerShare); const only = splits.length === 1 ? splits[0] : null; if (only && expense.paid_from !== "common_fund" && only.member_id === expense.paid_by_member_id) return locale === "ar" ? "مصروف شخصي على الدافع. لا تسوية مع باقي الأعضاء." : "Personal expense on the payer. No settlement with the other members."; if (only && expense.paid_from !== "common_fund") return locale === "ar" ? `${expense.paid_by_name} دفع عن ${only.display_name}. الدافع له، والمستفيد عليه.` : `${expense.paid_by_name} paid for ${only.display_name}. The payer is owed; the beneficiary owes.`; if (expense.paid_from === "common_fund") return locale === "ar" ? `المبلغ خُصم من صندوق الجمعية ويُقسَّم على المحددين أعلاه فقط. حصة كل منهم تُخصم من مساهمته المدفوعة: المتبقي يظهر في «له»، والعجز إن وُجد في «عليه».` : `This amount came from the association fund and is split only among the people above. Each share is deducted from what they paid in: leftover appears under Credit, shortfall under Owes.`; return locale === "ar" ? `${expense.paid_by_name} دفع ${formatMoney(expense.amount_minor, space.currency, locale)} بالكامل. حصة كل عضو ظاهرة أعلاه. عمود «له» لـ ${expense.paid_by_name} = ما دفعه عن الآخرين (${formatMoney(owedToPayer, space.currency, locale)}) وليس حصته.` : `${expense.paid_by_name} paid ${formatMoney(expense.amount_minor, space.currency, locale)} in full. Each member’s share is shown above. The payer’s credit is what others still owe (${formatMoney(owedToPayer, space.currency, locale)}), not a double share.`; })()}</p></div>)}{!all.length && <Empty locale={locale} />}{all.length > 0 && !rows.length ? <p className="modal-note">{locale === "ar" ? "لا توجد مصروفات تطابق البحث." : "No expenses match the search."}</p> : null}</div>
    </>
  );
}
function TripSettlementLedger({
  space,
  data,
  locale,
  members,
  onSettle,
  onChanged,
}: {
  space: Space;
  data: DashboardData;
  locale: Locale;
  members: Member[];
  onSettle: (settlementId: string) => void;
  onChanged: (next: Partial<DashboardData>) => void;
}) {
  const rows = data.settlements.filter((item) => item.space_id === space.id && item.status !== "voided");
  // Trip plans already net each member's credit (fund included), so nothing is reserved twice.
  const tripPlan = space.type === "trip";
  const pending = pendingSettlementsWithCredit(
    rows.filter((item) => item.status === "pending" && (tripPlan || !String(item.to_member_id).startsWith("space:"))),
    tripPlan ? new Map<string, number>() : new Map(members.map((member) => [member.id, memberPosition(member, data, space.id).cashCredit])),
  );
  const posted = rows
    .filter((item) => item.status === "settled")
    .sort((a, b) => String(b.settled_at || b.created_at || "").localeCompare(String(a.settled_at || a.created_at || "")));
  const remainingOf = (memberId: string) => memberRemainingSettlementOwe(memberId, rows);
  const when = (iso?: string | null) => {
    if (!iso) return "";
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return "";
    return new Intl.DateTimeFormat(locale === "ar" ? "ar-OM" : "en-GB", { day: "numeric", month: "short" }).format(date);
  };
  const voidRow = (settlementId: string) => {
    if (!window.confirm(locale === "ar" ? "إلغاء هذه التسوية؟" : "Cancel this settlement?")) return;
    void apiFetch("/api/dashboard", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action: "voidSettlement", idempotencyKey: crypto.randomUUID(), settlementId }),
    }).then(async (response) => {
      const result = await response.json() as Partial<DashboardData> & { error?: string };
      if (!response.ok) throw new Error(result.error ?? "VOID_FAILED");
      onChanged(result);
    }).catch((error: unknown) => window.alert(error instanceof Error ? error.message : "VOID_FAILED"));
  };
  return (
    <div className="settlement-ledger">
      <div className="settlement-ledger-head">
        <ArrowLeftRight size={16} />
        <strong>{locale === "ar" ? "سجل التحويلات" : "Transfer ledger"}</strong>
        <span>{locale === "ar" ? "من → إلى · السبب · كيف · المدفوع والمتبقي" : "From → to · why · how · paid vs remaining"}</span>
      </div>
      {pending.map((settlement) => {
        const fromFund = String(settlement.from_member_id).startsWith("space:");
        const toFund = String(settlement.to_member_id).startsWith("space:");
        const fromName = settlement.from_member_name ?? (locale === "ar" ? "العضو" : "Member");
        const toName = settlement.to_member_name ?? (locale === "ar" ? "العضو" : "member");
        const remaining = fromFund ? 0 : remainingOf(settlement.from_member_id);
        const label = toFund
          ? (locale === "ar" ? `على ${fromName} دفع إلى صندوق الجمعية` : `${fromName} owes the association fund`)
          : fromFund
            ? (locale === "ar" ? `يُصرف من الصندوق إلى ${toName}` : `The fund pays ${toName}`)
            : (locale === "ar" ? `على ${fromName} دفع إلى ${toName}` : `${fromName} owes ${toName}`);
        const why = fromFund
          ? (locale === "ar" ? "رصيده المتبقي في الصندوق بعد خصم حصصه" : "his remaining fund balance after his shares")
          : (locale === "ar" ? "صافي حساب الرحلة" : "net trip balance");
        const how = fromFund
          ? (locale === "ar" ? "يسلّمه أمين الصندوق ثم يعتمد" : "treasurer hands it over, then approves")
          : toFund
            ? (locale === "ar" ? "يدفع للصندوق ثم يعتمد أمين الصندوق" : "pays the fund, treasurer approves")
            : (locale === "ar" ? "تحويل مباشر بين الأعضاء" : "direct member-to-member transfer");
        return (
          <div className="settlement-alert" key={settlement.id}>
            <ShieldCheck size={17} className="settlement-alert-icon" aria-hidden />
            <div className="settlement-alert-body">
              <strong className="settlement-alert-title">
                {label}
                {settlement.reservedMinor > 0 ? (locale === "ar" ? ` · حُجز ${formatMoney(settlement.reservedMinor, space.currency, locale)} من رصيده` : ` · reserved ${formatMoney(settlement.reservedMinor, space.currency, locale)} from credit`) : ""}
              </strong>
              <small className="settlement-meta">
                <span>{locale === "ar" ? `السبب: ${why}` : `Why: ${why}`}</span>
                <span>{locale === "ar" ? `كيف: ${how}` : `How: ${how}`}</span>
                <span>{locale === "ar" ? `المتبقي ${formatMoney(settlement.payableMinor, space.currency, locale)}` : `Remaining ${formatMoney(settlement.payableMinor, space.currency, locale)}`}</span>
                {!fromFund ? <span>{locale === "ar" ? `عليه الآن ${formatMoney(remaining, space.currency, locale)}` : `Still owes ${formatMoney(remaining, space.currency, locale)}`}</span> : null}
              </small>
            </div>
            <b className="settlement-alert-amount claim-stack">
              {settlement.reservedMinor > 0 && <s className="claim-struck">{formatMoney(settlement.amountMinor, space.currency, locale)}</s>}
              {formatMoney(settlement.payableMinor, space.currency, locale)}
            </b>
            {(() => {
              const toMember = members.find((item) => item.id === settlement.to_member_id);
              const decision = canConfirmSettlement({
                actorRole: myRoleInSpace(data, space),
                actorUserId: data.user.id,
                fromMemberId: settlement.from_member_id,
                toMemberId: settlement.to_member_id,
                toMemberUserId: toMember?.user_id ?? null,
              });
              // Trip transfers are recomputed from the ledger, so deleting one would only bring it back.
              const canManage = !tripPlan && ["owner", "manager", "supervisor", "treasurer"].includes(myRoleInSpace(data, space));
              if (!decision.ok && !canManage) return null;
              return (
                <div className="settlement-alert-actions">
                  {decision.ok ? <button type="button" onClick={() => onSettle(settlement.id)}>{settlementConfirmLabel(decision.as, locale)}</button> : null}
                  {canManage ? <button type="button" className="secondary-button compact" onClick={() => voidRow(settlement.id)}>{locale === "ar" ? "حذف" : "Delete"}</button> : null}
                </div>
              );
            })()}
          </div>
        );
      })}
      {posted.map((settlement) => {
        const fromName = settlement.from_member_name ?? (locale === "ar" ? "العضو" : "Member");
        const toName = settlement.to_member_name ?? (locale === "ar" ? "العضو" : "member");
        const remaining = remainingOf(settlement.from_member_id);
        const fromFundPosted = isFundId(settlement.from_member_id);
        const toFundPosted = isFundId(settlement.to_member_id);
        const why = fromFundPosted
          ? (locale === "ar" ? "رصيده المتبقي في الصندوق" : "his remaining fund balance")
          : (locale === "ar" ? "صافي حساب الرحلة" : "net trip balance");
        const how = fromFundPosted
          ? (locale === "ar" ? "صُرف من الصندوق" : "paid out from the fund")
          : toFundPosted
            ? (locale === "ar" ? "دُفع للصندوق" : "paid into the fund")
            : (locale === "ar" ? "تحويل مباشر بين الأعضاء" : "direct member transfer");
        return (
          <div className="settlement-alert is-posted" key={settlement.id}>
            <ArrowLeftRight size={17} className="settlement-alert-icon" aria-hidden />
            <div className="settlement-alert-body">
              <strong className="settlement-alert-title">
                {locale === "ar" ? `من ${fromName} إلى ${toName}` : `${fromName} → ${toName}`}
                {when(settlement.settled_at) ? ` · ${when(settlement.settled_at)}` : ""}
              </strong>
              <small className="settlement-meta">
                <span>{locale === "ar" ? `السبب: ${why}` : `Why: ${why}`}</span>
                <span>{locale === "ar" ? `كيف: ${how}` : `How: ${how}`}</span>
                <span>{locale === "ar" ? `مدفوع ${formatMoney(settlement.amount_minor, space.currency, locale)}` : `Paid ${formatMoney(settlement.amount_minor, space.currency, locale)}`}</span>
                <span>{locale === "ar" ? `متبقي عليه ${formatMoney(remaining, space.currency, locale)}` : `Still owes ${formatMoney(remaining, space.currency, locale)}`}</span>
              </small>
            </div>
            <b className="settlement-alert-amount amount-positive">{formatMoney(settlement.amount_minor, space.currency, locale)}</b>
          </div>
        );
      })}
      {!rows.length && <p className="modal-note">{locale === "ar" ? "لا تحويلات بعد. بعد «تم التسوية» يُحفظ القيد: من دفع، إلى من، ولماذا، وكيف." : "No transfers yet. After Mark settled, the journal stores who paid whom, why, and how."}</p>}
    </div>
  );
}

function dashboardError(code: string, locale: Locale) {
  const table = locale === "ar"
    ? {
      INTERNAL_ERROR: "تعذر إكمال الحذف. حدّث الصفحة وحاول مرة أخرى.",
      INSUFFICIENT_FUNDS: "رصيد الصندوق لا يكفي.",
      FUND_SHORTFALL_REQUIRES_MEMBER: "رصيد الصندوق لا يكفي لهذه الفاتورة. اختر من دفع المتبقي من حسابه حتى لا يصير الصندوق سالباً ويظهر لاحقاً من يحوّل لمن.",
      WALLET_NOT_LINKED: "اربط المحفظة أولاً.",
      WALLET_ALREADY_LINKED: "هذه المحفظة مربوطة مسبقاً.",
      CANNOT_LINK_SELF: "لا يمكن ربط المحفظة بنفسها.",
      PERIOD_CLOSED: "الفترة مغلقة. أعد فتحها للتعديل.",
      PERIOD_UNSETTLED: "لا يمكن إغلاق الفترة قبل أن يسدّد كل الأعضاء ما عليهم (الاشتراك والتسويات المعلقة).",
      INVALID_PAYER: "اختر حساب الدفع.",
      INVALID_SPLIT: "اختر شخصاً واحداً على الأقل يتحمل المصروف.",
      AMOUNT_SPLIT_MISMATCH: "مجموع الحصص لا يطابق مبلغ المصروف.",
      PERIOD_NOT_CLOSED: "هذه الفترة ليست مغلقة.",
      FORBIDDEN: "لا تملك صلاحية تعديل هذه الجمعية. المالك فقط يمكنه الأرشفة أو الحذف.",
      WALLET_NOT_FOUND: "الجمعية غير موجودة.",
      ARCHIVE_NOT_SETTLED: "لا يمكن الأرشفة قبل تصفية الحساب: ما زالت هناك تحويلات معلّقة (أو أقساط في الجمعية/المنزل). اعتمد كل التسويات حتى يصير كل عضو «مسوّى» ثم أرشف.",
      WALLET_ARCHIVED: "هذه المحفظة مؤرشفة ومختومة للقراءة فقط. استعدها من الأرشيف أولاً للتعديل.",
      INVALID_PROFILE: "تحقق من الاسم (حرفان على الأقل).",
      INVALID_PHOTO: "الصورة غير مدعومة. استخدم JPEG أو PNG أو WebP.",
      PHOTO_TOO_LARGE: "الصورة كبيرة. اختر صورة أوضح وأصغر.",
      INVALID_CREDENTIALS: "كلمة المرور الحالية غير صحيحة.",
      PASSWORD_MUST_CHANGE: "كلمة المرور الجديدة يجب أن تختلف عن الحالية.",
      PASSWORD_MISMATCH: "كلمتا المرور الجديدتان غير متطابقتين.",
      AUTHENTICATION_REQUIRED: "سجّل الدخول مرة أخرى ثم حاول.",
      PLAN_TRANSACTION_LIMIT: "وصلت إلى حد المعاملات في باقتك.",
      PLAN_DAILY_TRANSACTION_LIMIT: "وصلت إلى حد المعاملات اليومية في باقتك.",
      PLAN_MONTHLY_TRANSACTION_LIMIT: "وصلت إلى حد المعاملات الشهرية في باقتك.",
      PLAN_PRINT_LIMIT: "وصلت إلى حد المطبوعات في باقتك هذا الشهر.",
      PLAN_FEATURE_REQUIRED: "هذه الميزة تحتاج ترقية الباقة.",
      PLAN_RECORD_LIMIT: "وصلت إلى حد السجلات والمستندات في باقتك.",
      PLAN_USER_LIMIT: "وصلت إلى حد المستخدمين في باقتك.",
      PLAN_MEMBER_LIMIT: "وصلت إلى حد الأعضاء في باقتك.",
      PLAN_WALLET_LIMIT: "وصلت إلى حد المحافظ في باقتك.",
      ROLE_PERMISSION_DENIED: "دورك لا يسمح بهذا الإجراء على العمليات. اطلب من المدير تعديل الصلاحيات.",
      HIGHER_ROLE_TRANSACTION: "لا يمكن تعديل أو إلغاء عملية أنشأها مسؤول أعلى منك.",
      MEMBER_PHONE_TAKEN: "هذا الرقم مسجّل لمستخدم موجود. لا يُسمح بتكرار رقم الهاتف داخل الجمعية. للمتابعة حرّر بياناته.",
      NOTHING_TO_MERGE: "لا توجد حسابات مكررة قابلة للدمج.",
      MERGE_CONFLICT_ACCOUNTS: "لا يمكن الدمج: حسابان مرتبطان بتسجيل دخول مختلف.",
      MERGE_CROSS_SPACE: "الدمج داخل الجمعية الواحدة فقط.",
      TRANSACTION_NOT_VOIDED: "هذه العملية ليست ملغاة حتى تُستعاد.",
      CANNOT_RESTORE_SUPERSEDED: "لا يمكن استعادة عملية مستبدلة بتعديل. استخدم السجل الحالي.",
      ALREADY_VOIDED: "العملية ملغاة مسبقاً.",
      VOID_FAILED: "تعذر إلغاء العملية. حدّث الصفحة وحاول مرة أخرى.",
      RESTORE_FAILED: "تعذر استعادة العملية. حدّث الصفحة وحاول مرة أخرى.",
    }
    : {
      INTERNAL_ERROR: "Could not complete the delete. Refresh and try again.",
      INSUFFICIENT_FUNDS: "Insufficient fund balance.",
      FUND_SHORTFALL_REQUIRES_MEMBER: "The fund cannot cover this bill. Choose which member paid the remainder so the fund does not go negative and later transfers stay clear.",
      WALLET_NOT_LINKED: "Link the wallet first.",
      WALLET_ALREADY_LINKED: "This wallet is already linked.",
      CANNOT_LINK_SELF: "A wallet cannot link to itself.",
      PERIOD_CLOSED: "The period is closed. Reopen it to edit.",
      PERIOD_UNSETTLED: "Close the period only after every member settles dues and pending shares.",
      INVALID_PAYER: "Choose who paid.",
      INVALID_SPLIT: "Choose at least one person this expense is for.",
      AMOUNT_SPLIT_MISMATCH: "The shares do not add up to the expense total.",
      PERIOD_NOT_CLOSED: "This period is not closed.",
      FORBIDDEN: "Only the owner can archive or delete this association.",
      WALLET_NOT_FOUND: "Association not found.",
      ARCHIVE_NOT_SETTLED: "Settle the account before archiving: pending transfers remain (or unpaid dues on a society/household). Approve every settlement until each member is settled, then archive.",
      WALLET_ARCHIVED: "This wallet is archived and sealed read-only. Restore it first to make changes.",
      INVALID_PROFILE: "Check the name (at least 2 characters).",
      INVALID_PHOTO: "Unsupported photo. Use JPEG, PNG, or WebP.",
      PHOTO_TOO_LARGE: "Photo is too large. Choose a smaller image.",
      INVALID_CREDENTIALS: "The current password is incorrect.",
      PASSWORD_MUST_CHANGE: "The new password must be different from the current one.",
      PASSWORD_MISMATCH: "The new passwords do not match.",
      AUTHENTICATION_REQUIRED: "Sign in again, then try.",
      PLAN_TRANSACTION_LIMIT: "You reached the transaction limit on your plan.",
      PLAN_DAILY_TRANSACTION_LIMIT: "You reached the daily transaction limit on your plan.",
      PLAN_MONTHLY_TRANSACTION_LIMIT: "You reached the monthly transaction limit on your plan.",
      PLAN_PRINT_LIMIT: "You reached this month’s print limit on your plan.",
      PLAN_FEATURE_REQUIRED: "This feature needs a plan upgrade.",
      PLAN_RECORD_LIMIT: "You reached the record limit on your plan.",
      PLAN_USER_LIMIT: "You reached the user limit on your plan.",
      PLAN_MEMBER_LIMIT: "You reached the member limit on your plan.",
      PLAN_WALLET_LIMIT: "You reached the wallet limit on your plan.",
      ROLE_PERMISSION_DENIED: "Your role cannot perform this transaction action. Ask the manager to update permissions.",
      HIGHER_ROLE_TRANSACTION: "You cannot edit or void a transaction created by a higher role.",
      MEMBER_PHONE_TAKEN: "This phone number already belongs to an existing member. Phone numbers cannot be repeated in this association. To continue, edit their details.",
      NOTHING_TO_MERGE: "No mergeable duplicate accounts were found.",
      MERGE_CONFLICT_ACCOUNTS: "Cannot merge: two different signed-in accounts share this number.",
      TRANSACTION_NOT_VOIDED: "This transaction is not voided, so it cannot be restored.",
      CANNOT_RESTORE_SUPERSEDED: "A replaced (edited) transaction cannot be restored. Use the current row.",
      ALREADY_VOIDED: "This transaction is already voided.",
      VOID_FAILED: "Could not void the transaction. Refresh and try again.",
      RESTORE_FAILED: "Could not restore the transaction. Refresh and try again.",
      MERGE_CROSS_SPACE: "Merge stays inside one association.",
    };
  return table[code as keyof typeof table] ?? code;
}

function buildTransactionReceiptParts(
  transaction: Transaction,
  data: DashboardData,
  locale: Locale,
  link?: { receiptUrl?: string; qrDataUrl?: string },
) {
  const space = data.spaces.find((item) => item.id === transaction.space_id);
  const member = data.members.find((item) => item.id === transaction.member_id);
  const occurrence = (data.personalOccurrences ?? []).find((item) => item.transaction_id === transaction.id);
  const expected = Number(occurrence?.expected_minor ?? 0);
  const actual = Number(occurrence?.actual_minor ?? transaction.amount_minor);
  const delta = actual - expected;
  const title = locale === "ar" ? "إيصال وازن" : "WAZEN receipt";
  const amount = formatMoney(transaction.amount_minor, space?.currency ?? "OMR", locale);
  const fields: Array<{ label: string; value: string }> = [
    ...(transaction.seq_no ? [{ label: locale === "ar" ? "رقم المعاملة" : "Entry no.", value: `#${transaction.seq_no}` }] : []),
    { label: locale === "ar" ? "الوصف" : "Description", value: transactionName(transaction, locale) },
    { label: locale === "ar" ? "المحفظة" : "Wallet", value: space ? nameOf(space, locale) : "—" },
    { label: locale === "ar" ? "المساهم" : "Member", value: member?.display_name ?? "—" },
    { label: locale === "ar" ? "النوع" : "Type", value: transaction.kind },
  ];
  if (occurrence && expected > 0) {
    fields.push(
      { label: locale === "ar" ? "الالتزام" : "Commitment", value: formatMoney(expected, space?.currency ?? "OMR", locale) },
      { label: locale === "ar" ? "المدفوع" : "Paid", value: formatMoney(actual, space?.currency ?? "OMR", locale) },
      {
        label: locale === "ar" ? "الفرق" : "Variance",
        value: delta === 0
          ? (locale === "ar" ? "مطابق" : "Match")
          : `${delta > 0 ? (locale === "ar" ? "زيادة" : "Over") : (locale === "ar" ? "نقص" : "Short")} ${formatMoney(Math.abs(delta), space?.currency ?? "OMR", locale)}`,
      },
      { label: locale === "ar" ? "الملخص" : "Summary", value: occurrenceVarianceCopy(expected, actual, locale) },
    );
  }
  const bodyHtml = buildReceiptBodyHtml({
    locale,
    amountLabel: amount,
    fields,
    reference: transaction.id.slice(0, 8).toUpperCase(),
    receiptUrl: link?.receiptUrl,
    qrDataUrl: link?.qrDataUrl,
  });
  const text = locale === "ar"
    ? [
        "إيصال وازن",
        `الوصف: ${transactionName(transaction, locale)}`,
        `المحفظة: ${space ? nameOf(space, locale) : "—"}`,
        `المساهم: ${member?.display_name ?? "—"}`,
        `المبلغ: ${amount}`,
        `التاريخ: ${new Date(transaction.occurred_at).toLocaleDateString("ar-OM")}`,
        `المرجع: ${transaction.id.slice(0, 8).toUpperCase()}`,
      ].join("\n")
    : [
        "WAZEN receipt",
        `Description: ${transactionName(transaction, locale)}`,
        `Wallet: ${space ? nameOf(space, locale) : "—"}`,
        `Member: ${member?.display_name ?? "—"}`,
        `Amount: ${amount}`,
        `Date: ${new Date(transaction.occurred_at).toLocaleDateString("en-GB")}`,
        `Ref: ${transaction.id.slice(0, 8).toUpperCase()}`,
      ].join("\n");
  return {
    title,
    entityName: space ? nameOf(space, locale) : "WAZEN",
    subtitle: new Date(transaction.occurred_at).toLocaleString(locale === "ar" ? "ar-OM" : "en-GB"),
    bodyHtml,
    text,
    phone: member?.phone ? toWhatsAppNumber(member.phone) : "",
    filename: `wazen-receipt-${transaction.id.slice(0, 8)}`,
    spaceId: transaction.space_id,
  };
}

function openTransactionReceipt(transaction: Transaction, data: DashboardData, locale: Locale) {
  const base = buildTransactionReceiptParts(transaction, data, locale);
  // Quota is best-effort and must not block opening the print dialog.
  void consumePlanQuota("print", locale, base.spaceId);
  void (async () => {
    let receiptUrl = "";
    let qrDataUrl = "";
    try {
      const response = await apiFetch("/api/dashboard", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          action: "createReceiptShare",
          idempotencyKey: crypto.randomUUID(),
          transactionId: transaction.id,
          locale,
        }),
      });
      const result = await response.json() as { notification?: { receiptUrl?: string | null } };
      receiptUrl = String(result.notification?.receiptUrl ?? "").trim();
      if (receiptUrl && !receiptUrl.startsWith("blob:")) {
        qrDataUrl = await buildReceiptQrDataUrl(receiptUrl);
      }
    } catch { /* print still works without QR */ }
    const parts = buildTransactionReceiptParts(transaction, data, locale, {
      receiptUrl: receiptUrl || undefined,
      qrDataUrl: qrDataUrl || undefined,
    });
    void printWazenHtml((logoUrl) => wrapPrintDocument({
      locale,
      title: parts.title,
      entityName: parts.entityName,
      logoUrl,
      subtitle: parts.subtitle,
      bodyHtml: parts.bodyHtml,
      variant: "receipt",
    }), true);
  })();
}

function viewForSpaceType(type: string): ViewId {
  if (type === "personal") return "personal";
  if (type === "household") return "household";
  if (type === "trip") return "trip";
  return "society";
}

function notificationDetail(title: string, body: string) {
  const trimmedTitle = title.trim();
  const trimmedBody = body.trim();
  if (!trimmedBody) return "";
  if (trimmedBody === trimmedTitle) return "";
  if (trimmedTitle && trimmedBody.startsWith(trimmedTitle) && trimmedBody.length <= trimmedTitle.length + 8) return "";
  return trimmedBody;
}

function NotificationBell({ data, locale, onOpen }: { data: DashboardData; locale: Locale; onOpen: (view: ViewId, spaceId: string) => void }) {
  const [open, setOpen] = useState(false);
  const [panelStyle, setPanelStyle] = useState<CSSProperties | null>(null);
  const [mounted, setMounted] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const items = useMemo(() => {
    const rows: Array<{ id: string; title: string; detail: string; view?: ViewId; spaceId?: string; href?: string | null; unread?: boolean; dedupe?: string }> = [];
    const seen = new Set<string>();
    const remember = (key: string) => {
      if (!key || seen.has(key)) return false;
      seen.add(key);
      return true;
    };

    for (const note of data.notifications ?? []) {
      const dedupe = note.dedupeKey?.trim() || "";
      if (dedupe && !remember(`dedupe:${dedupe}`)) continue;
      const title = locale === "ar" ? note.titleAr : note.titleEn;
      const body = locale === "ar" ? note.bodyAr : note.bodyEn;
      if (!remember(`text:${title}`)) continue;
      rows.push({
        id: `note:${note.id}`,
        title,
        detail: notificationDetail(title, body),
        href: note.href,
        unread: !note.readAt,
        dedupe: dedupe || undefined,
      });
    }
    for (const alert of data.workspaceAlerts ?? []) {
      if (!remember(`dedupe:${alert.id}`)) continue;
      const title = locale === "ar" ? alert.ar : alert.en;
      if (!remember(`text:${title}`)) continue;
      rows.push({
        id: `alert:${alert.id}`,
        title,
        detail: "",
        href: alert.href,
        unread: true,
        dedupe: alert.id,
      });
    }
    for (const space of data.spaces) {
      if (space.balance_minor >= 0) continue;
      if (!remember(`deficit:${space.id}`)) continue;
      rows.push({
        id: `deficit:${space.id}`,
        title: locale === "ar" ? `عجز في ${nameOf(space, locale)}` : `Deficit in ${nameOf(space, locale)}`,
        detail: locale === "ar"
          ? `الرصيد ${formatMoney(space.balance_minor, space.currency, locale)} — قُسّم على المساهمين`
          : `Balance ${formatMoney(space.balance_minor, space.currency, locale)} — split among contributors`,
        view: viewForSpaceType(space.type),
        spaceId: space.id,
      });
    }
    for (const settlement of data.settlements.filter((item) => item.status === "pending")) {
      const space = data.spaces.find((item) => item.id === settlement.space_id);
      if (!space) continue;
      if (!remember(`settle:${settlement.id}`)) continue;
      const toFund = String(settlement.to_member_id).startsWith("space:");
      const fromFund = String(settlement.from_member_id).startsWith("space:");
      const title = toFund
        ? (locale === "ar" ? `${settlement.from_member_name ?? "عضو"} عليه للصندوق` : `${settlement.from_member_name ?? "Member"} owes the fund`)
        : fromFund
          ? (locale === "ar" ? `الصندوق مدين لـ ${settlement.to_member_name ?? "عضو"}` : `Fund owes ${settlement.to_member_name ?? "a member"}`)
          : (locale === "ar" ? `${settlement.from_member_name ?? "عضو"} → ${settlement.to_member_name ?? "عضو"}` : `${settlement.from_member_name ?? "Member"} → ${settlement.to_member_name ?? "member"}`);
      rows.push({
        id: `settle:${settlement.id}`,
        title,
        detail: formatMoney(settlement.amount_minor, space.currency, locale),
        view: viewForSpaceType(space.type),
        spaceId: space.id,
      });
    }
    for (const occurrence of (data.personalOccurrences ?? []).filter((item) => item.status === "pending")) {
      const space = data.spaces.find((item) => item.id === occurrence.space_id);
      if (!space) continue;
      if (!remember(`occ:${occurrence.id}`)) continue;
      rows.push({
        id: `occ:${occurrence.id}`,
        title: locale === "ar" ? `تأكيد: ${occurrence.rule_name ?? "بند"}` : `Confirm: ${occurrence.rule_name ?? "item"}`,
        detail: locale === "ar" ? `${occurrence.period_key} — اعتماد أو تأجيل أو تجاهل` : `${occurrence.period_key} — approve, defer, or skip`,
        view: "personal",
        spaceId: space.id,
      });
    }
    for (const event of (data.familyEvents ?? []).filter((item) => item.needsBoost && item.status === "planned")) {
      const space = data.spaces.find((item) => item.id === event.space_id);
      if (!space) continue;
      if (!remember(`family:${event.id}`)) continue;
      rows.push({
        id: `family:${event.id}`,
        title: locale === "ar" ? `عجز متوقع: ${event.title}` : `Forecast shortfall: ${event.title}`,
        detail: locale === "ar" ? `يحتاج تعزيز ${formatMoney(event.shortfallMinor ?? 0, space.currency, locale)} قبل التاريخ` : `Needs a boost of ${formatMoney(event.shortfallMinor ?? 0, space.currency, locale)} before the date`,
        view: "household",
        spaceId: space.id,
      });
    }
    for (const space of data.spaces) {
      const flow = spaceMonthlyFlow(space, data);
      const forecast = projectCashflow({ balanceMinor: space.balance_minor, monthlyInflowMinor: flow.inflow, monthlyOutflowMinor: flow.outflow, months: 3 });
      if (!forecast.needsBoost) continue;
      if (!remember(`forecast:${space.id}`)) continue;
      rows.push({
        id: `forecast:${space.id}`,
        title: locale === "ar" ? `عجز متوقع في ${nameOf(space, locale)}` : `Forecast shortfall in ${nameOf(space, locale)}`,
        detail: locale === "ar" ? `خلال 3 أشهر قد ينقص ${formatMoney(forecast.shortfallMinor, space.currency, locale)}` : `In 3 months a gap of ${formatMoney(forecast.shortfallMinor, space.currency, locale)} is likely`,
        view: viewForSpaceType(space.type),
        spaceId: space.id,
      });
    }
    return rows.slice(0, 40);
  }, [data, locale]);

  const unread = items.filter((item) => item.unread).length || items.length;

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onDoc = (event: MouseEvent) => {
      const target = event.target as Node;
      if (wrapRef.current?.contains(target) || panelRef.current?.contains(target)) return;
      setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  useLayoutEffect(() => {
    if (!open) {
      setPanelStyle(null);
      return;
    }
    const updatePosition = () => {
      const anchor = wrapRef.current?.getBoundingClientRect();
      if (!anchor) return;
      const gutter = 12;
      const width = Math.min(360, Math.max(260, window.innerWidth - (gutter * 2)));
      const prefersRtl = document.documentElement.dir === "rtl";
      const desiredLeft = prefersRtl ? anchor.left : anchor.right - width;
      const left = Math.min(Math.max(desiredLeft, gutter), window.innerWidth - width - gutter);
      const top = Math.min(
        Math.max(gutter, anchor.bottom + 8),
        window.innerHeight - gutter - 120,
      );
      setPanelStyle({
        position: "fixed",
        top,
        left,
        width,
        right: "auto",
        insetInline: "auto",
        zIndex: 120,
      });
    };
    updatePosition();
    window.addEventListener("resize", updatePosition);
    window.addEventListener("scroll", updatePosition, true);
    return () => {
      window.removeEventListener("resize", updatePosition);
      window.removeEventListener("scroll", updatePosition, true);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    void apiFetch("/api/push", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action: "markRead" }),
    }).catch(() => {});
  }, [open]);

  const panel = open && panelStyle && mounted
    ? createPortal(
      <div className="notification-panel" role="menu" ref={panelRef} style={panelStyle}>
        <h3>{locale === "ar" ? "التنبيهات" : "Notifications"}</h3>
        {items.length === 0 && <p className="notification-empty">{locale === "ar" ? "لا توجد تنبيهات حالياً." : "No alerts right now."}</p>}
        {items.map((item) => (
          <button
            type="button"
            className={`notification-item${item.unread ? " is-unread" : ""}`}
            key={item.id}
            onClick={() => {
              if (item.href) {
                window.location.assign(item.href);
                return;
              }
              if (item.view && item.spaceId) onOpen(item.view, item.spaceId);
              setOpen(false);
            }}
          >
            <strong>{item.title}</strong>
            {item.detail ? <span>{item.detail}</span> : null}
          </button>
        ))}
      </div>,
      document.body,
    )
    : null;

  return (
    <div className="notification-wrap" ref={wrapRef}>
      <button type="button" className="icon-button notification-button" aria-expanded={open} aria-label={locale === "ar" ? "التنبيهات" : "Notifications"} onClick={() => setOpen((current) => !current)}>
        <Bell size={19} />
        {unread > 0 && <i />}
      </button>
      {panel}
    </div>
  );
}

export function WazenDashboard() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [locale, setLocale] = useState<Locale>("ar");
  const [theme, setTheme] = useState<ThemeMode>("light");
  const [accent, setAccent] = useState<AccentId>("emerald");
  const [activeView, setActiveView] = useState<ViewId>(() => normalizeViewId(searchParams.get("view")) ?? "overview");
  const [data, setDataState] = useState<DashboardData | null>(() => readDashboardCache<DashboardData>());
  const [loading, setLoading] = useState(() => !readDashboardCache());
  const [error, setError] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [modal, setModal] = useState<"transaction" | "wallet" | "editWallet" | "invite" | "societyImport" | "tripExpense" | "circleOrder" | "withdrawSurplus" | "smartPay" | "memberDetail" | "memberProfile" | "sendReceipt" | "clonePeriod" | null>(null);
  const [showArchived, setShowArchived] = useState(false);
  const [pickedSpaceId, setPickedSpaceId] = useState<Partial<Record<ViewId, string>>>({});
  const [accountScope, setAccountScope] = useState<AccountScope>("all");
  const [activeMemberId, setActiveMemberId] = useState("");
  const [memberLedgerFocus, setMemberLedgerFocus] = useState<MemberLedgerFocus>("all");
  const [editMemberOnOpen, setEditMemberOnOpen] = useState(false);
  const [receiptTxnId, setReceiptTxnId] = useState<string | undefined>(undefined);
  const [withdrawMemberId, setWithdrawMemberId] = useState("");
  const [editingExpenseId, setEditingExpenseId] = useState("");
  const [txnInitialKind, setTxnInitialKind] = useState<"expense" | "income" | "contribution" | "reimbursement" | undefined>(undefined);
  const [txnInitialDate, setTxnInitialDate] = useState<string | undefined>(undefined);
  const [budgetHint, setBudgetHint] = useState<{ name: string; remainMinor: number; currency: string; categoryId?: string } | null>(null);
  const [toast, setToast] = useState("");
  const [upgradeNotice, setUpgradeNotice] = useState<{ title: string; text: string } | null>(null);
  const [dismissedAlerts, setDismissedAlerts] = useState<Record<string, string>>({});
  const [acceptingInviteId, setAcceptingInviteId] = useState<string | null>(null);
  const t = copy[locale];

  useEffect(() => {
    if (data) return;
    const cached = readDashboardCache<DashboardData>();
    if (!cached) return;
    setDataState(cached);
    setLoading(false);
  }, [data]);

  useEffect(() => {
    setDismissedAlerts(readDismissedWorkspaceAlerts());
  }, []);

  const visibleWorkspaceAlerts = useMemo(() => {
    const alerts = data?.workspaceAlerts ?? [];
    if (!alerts.length) return [];
    return alerts.filter((alert) => dismissedAlerts[alert.id] !== alertDismissFingerprint(alert));
  }, [data?.workspaceAlerts, dismissedAlerts]);

  const dismissWorkspaceAlert = (alert: { id: string; ar: string; en: string }) => {
    setDismissedAlerts((current) => {
      const next = { ...current, [alert.id]: alertDismissFingerprint(alert) };
      writeDismissedWorkspaceAlerts(next);
      return next;
    });
  };

  const softReloadTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const setData = (next: DashboardData, options?: { broadcast?: boolean }) => {
    writeDashboardCache(next);
    setDataState(next);
    if (options?.broadcast !== false) notifyLiveRefresh();
  };

  const showUpgradeNotice = (targetKey: string, featureLabel: string) => {
    setSidebarOpen(false);
    setUpgradeNotice(upgradeNoticeFor(locale, featureLabel, targetKey));
  };

  const load = useCallback(async (force = false) => {
    try {
      setError(false);
      const result = await fetchDashboardSession<DashboardData>(force);
      if (result.data) {
        writeDashboardCache(result.data);
        setDataState(result.data);
      }
    } catch (caught) {
      if ((caught as { status?: number }).status === 401) {
        if (!isClientLogoutInProgress()) {
          window.location.replace(clientSignInPath("/dashboard"));
        }
        return;
      }
      if (!readDashboardCache()) setError(true);
    } finally {
      setLoading(false);
    }
  }, [router]);

  const scheduleSoftReload = useCallback(() => {
    suppressLiveRefresh(5_000);
    if (softReloadTimer.current) clearTimeout(softReloadTimer.current);
    softReloadTimer.current = setTimeout(() => {
      softReloadTimer.current = null;
      void load(true);
    }, 2_500);
  }, [load]);

  useEffect(() => () => {
    if (softReloadTimer.current) clearTimeout(softReloadTimer.current);
  }, []);

  /** Apply a local patch immediately; sync from the server in the background (never block the UI). */
  const acceptWrite = (patch: Partial<DashboardData> = {}, options?: { sync?: "soft" | "force" | "none" }) => {
    if (!data) return;
    const keys = Object.keys(patch).filter((key) => key !== "ok" && key !== "error" && key !== "revision" && key !== "notification");
    if (keys.length) setData({ ...data, ...patch }, { broadcast: false });
    else suppressLiveRefresh(5_000);
    const sync = options?.sync ?? (keys.length ? "soft" : "force");
    if (sync === "none") return;
    if (sync === "force") {
      suppressLiveRefresh(5_000);
      void load(true);
      return;
    }
    scheduleSoftReload();
  };

  useLiveDashboard(() => { void load(true); }, !loading);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    if (!loading || data) return;
    const timer = window.setTimeout(() => {
      setLoading(false);
      setError(true);
    }, 18_000);
    return () => window.clearTimeout(timer);
  }, [loading, data]);
  useEffect(() => {
    if (!data) return;
    prefetchAppRoutes(router, data.user.role ?? undefined);
    warmAppCaches(data.user.role ?? undefined);
  }, [router, data]);
  useEffect(() => {
    if (!data) return;
    if (dashboardNavLocked(planFeaturesOf(data), activeView, graceSpaceTypesOf(data), memberSpaceTypesOf(data))) {
      setActiveView("overview");
      persistPlace("overview");
    }
  }, [data, activeView]);
  useEffect(() => {
    document.documentElement.classList.toggle("nav-open", sidebarOpen);
    return () => document.documentElement.classList.remove("nav-open");
  }, [sidebarOpen]);
  useEffect(() => {
    document.documentElement.lang = locale;
    document.documentElement.dir = locale === "ar" ? "rtl" : "ltr";
  }, [locale]);
  useEffect(() => {
    try {
      const savedLocale = window.localStorage.getItem("wazen-locale");
      if (savedLocale === "ar" || savedLocale === "en") setLocale(savedLocale);
      const savedTheme = window.localStorage.getItem("wazen-theme");
      const nextTheme: ThemeMode = savedTheme === "dark" || savedTheme === "light"
        ? savedTheme
        : (window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
      setTheme(nextTheme);
      document.documentElement.dataset.theme = nextTheme;
      const savedAccent = window.localStorage.getItem("wazen-accent");
      const nextAccent: AccentId = isAccentId(savedAccent) ? savedAccent : "emerald";
      setAccent(nextAccent);
      document.documentElement.dataset.accent = nextAccent;
      const urlView = new URLSearchParams(window.location.search).get("view");
      const urlSpace = new URLSearchParams(window.location.search).get("space");
      const urlScope = new URLSearchParams(window.location.search).get("scope");
      const nextUrlView = normalizeViewId(urlView);
      if (nextUrlView) {
        setActiveView(nextUrlView);
        if (urlSpace) {
          setPickedSpaceId((current) => ({ ...current, [nextUrlView]: urlSpace, account: urlSpace }));
          if (nextUrlView === "account") setAccountScope(urlSpace);
        }
        if (urlScope === "all" || (urlScope && urlScope.length > 0)) setAccountScope(urlScope === "all" ? "all" : urlScope);
        else if (!urlSpace) {
          try {
            const storedScope = window.localStorage.getItem("wazen-account-scope");
            if (storedScope) setAccountScope(storedScope === "all" ? "all" : storedScope);
          } catch { /* ignore */ }
        }
      } else {
        const storedView = window.localStorage.getItem("wazen-view");
        const storedSpace = window.localStorage.getItem("wazen-space") ?? undefined;
        const storedScope = window.localStorage.getItem("wazen-account-scope");
        const nextStored = normalizeViewId(storedView);
        if (storedScope) setAccountScope(storedScope === "all" ? "all" : storedScope);
        if (nextStored) {
          setActiveView(nextStored);
          if (storedSpace) setPickedSpaceId((current) => ({ ...current, [nextStored]: storedSpace, account: storedSpace }));
          const params = new URLSearchParams();
          if (nextStored !== "overview") params.set("view", nextStored);
          if (storedSpace) params.set("space", storedSpace);
          if (storedScope && storedScope !== "all") params.set("scope", storedScope);
          const qs = params.toString();
          router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
        }
      }
    } catch { /* ignore */ }
  }, [pathname, router]);

  const persistAccountScope = (scope: AccountScope) => {
    setAccountScope(scope);
    try {
      window.localStorage.setItem("wazen-account-scope", scope);
    } catch { /* ignore */ }
    const params = new URLSearchParams(window.location.search);
    if (scope === "all") params.delete("scope");
    else params.set("scope", scope);
    const qs = params.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  };

  const persistPlace = (view: ViewId, spaceId?: string) => {
    try {
      window.localStorage.setItem("wazen-view", view);
      if (spaceId) window.localStorage.setItem("wazen-space", spaceId);
      else window.localStorage.removeItem("wazen-space");
    } catch { /* ignore */ }
    const params = new URLSearchParams();
    if (view !== "overview") params.set("view", view);
    if (spaceId) params.set("space", spaceId);
    if (accountScope !== "all" && view !== "account") params.set("scope", accountScope);
    const qs = params.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  };

  const toggleTheme = () => {
    const next: ThemeMode = theme === "dark" ? "light" : "dark";
    setTheme(next);
    document.documentElement.dataset.theme = next;
    try { window.localStorage.setItem("wazen-theme", next); } catch { /* ignore */ }
  };
  const applyAccent = (next: AccentId) => {
    setAccent(next);
    document.documentElement.dataset.accent = next;
    try { window.localStorage.setItem("wazen-accent", next); } catch { /* ignore */ }
  };

  const viewSpaceType: Partial<Record<ViewId, Space["type"]>> = { personal: "personal", household: "household", trip: "trip", society: "society" };
  const spacesForView = (data?.spaces ?? []).filter((space) => {
    const expected = viewSpaceType[activeView];
    if (!expected) return false;
    if (activeView !== "society") return space.type === expected && (showArchived || (space.status ?? "active") !== "archived");
    if (!showArchived && (space.status ?? "active") === "archived") return false;
    if (space.type === "society" || space.type === "group") return true;
    const hasTurns = (data?.circleTurns ?? []).some((turn) => turn.space_id === space.id);
    const looksLikeCircle = /جمعي|circle|association|ros[ck]a/i.test(`${space.name_ar} ${space.name_en}`);
    return hasTurns || looksLikeCircle;
  });
  const walletDefaultType = viewSpaceType[activeView] ?? "personal";

  // Archived wallets are sealed: their data leaves the overview, members, transactions and reports.
  const mainData = useMemo(() => {
    if (!data || showArchived) return data;
    const archived = new Set((data.spaces ?? []).filter((space) => (space.status ?? "active") === "archived").map((space) => space.id));
    if (!archived.size) return data;
    const live = <T extends { space_id?: string | null }>(rows: T[] | undefined) => (rows ?? []).filter((row) => !archived.has(String(row.space_id ?? "")));
    const tripExpenses = live(data.tripExpenses);
    const expenseIds = new Set(tripExpenses.map((row) => row.id));
    return {
      ...data,
      spaces: (data.spaces ?? []).filter((space) => !archived.has(space.id)),
      members: live(data.members),
      transactions: live(data.transactions),
      plans: (data.plans ?? []).filter((row) => !archived.has(String((row as { space_id?: unknown }).space_id ?? ""))),
      circleTurns: live(data.circleTurns),
      tripExpenses,
      expenseSplits: (data.expenseSplits ?? []).filter((row) => expenseIds.has(row.expense_id)),
      settlements: live(data.settlements),
    };
  }, [data, showArchived]);

  const totals = useMemo(() => {
    if (!mainData) return { net: 0, groups: 0, personal: 0, reserves: 0, spend: 0, income: 0, remaining: 0 };
    const data = mainData;
    const spaces = data.spaces ?? [];
    const members = data.members ?? [];
    const transactions = data.transactions ?? [];
    const net = spaces.reduce((sum, item) => sum + item.balance_minor, 0);
    const groups = spaces.filter((item) => ["trip", "society", "group", "household"].includes(item.type)).reduce((sum, item) => sum + item.balance_minor, 0);
    const personal = spaces.filter((item) => item.type === "personal").reduce((sum, item) => sum + item.balance_minor, 0);
    const reserves = members.reduce((sum, member) => sum + member.extra_minor, 0);
    const liveRows = transactions.filter((item) => isLiveTransaction(item) && !isPeerSettlementTransfer(item));
    const spend = spaces.reduce((sum, space) => sum + spacePostedSpendMinor({
      spaceType: space.type,
      spaceId: space.id,
      postedExpenseMinor: space.posted_expense_minor,
      transactions: liveRows,
      tripExpenses: data.tripExpenses ?? [],
    }), 0);
    const income = liveRows.filter((item) => ["income", "contribution"].includes(item.kind)).reduce((sum, item) => sum + item.amount_minor, 0);
    return { net, groups, personal, reserves, spend, income, remaining: income - spend };
  }, [mainData]);

  const flash = (message: string) => {
    setToast(message);
    window.setTimeout(() => setToast(""), 2800);
  };
  const logout = async () => {
    await completeClientLogout();
  };
  const settleReimbursement = async (settlementId: string) => {
    const response = await apiFetch("/api/dashboard", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "settleReimbursement", idempotencyKey: crypto.randomUUID(), settlementId }) });
    if (!response.ok) { flash(locale === "ar" ? "تعذر اعتماد التسوية" : "Could not settle reimbursement"); return; }
    acceptWrite(await response.json()); flash(locale === "ar" ? "تم تسجيل التحويل: من دفع، إلى من، والمدفوع والمتبقي" : "Transfer posted: who paid whom, paid, and remaining");
  };
  const completeCircleTurn = async (turnId: string) => {
    const response = await apiFetch("/api/dashboard", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "completeCircleTurn", idempotencyKey: crypto.randomUUID(), turnId }) });
    if (!response.ok) { flash(locale === "ar" ? "تعذر صرف الدور؛ تحقق من الرصيد والترتيب" : "Could not pay this turn; check balance and order"); return; }
    acceptWrite(await response.json()); flash(locale === "ar" ? "تم صرف الدور وتسجيل القيد" : "Turn paid and journaled");
  };

  const changeView = (view: ViewId, spaceId?: string) => {
    const features = planFeaturesOf(data);
    const target = view === "personal" || view === "household" || view === "trip" || view === "society"
      ? (spaceId ? "account" as ViewId : "accounts" as ViewId)
      : view;
    if (dashboardNavLocked(features, target, graceSpaceTypesOf(data), memberSpaceTypesOf(data))) {
      showUpgradeNotice(target, t[target]);
      return;
    }
    startTransition(() => {
      setActiveView(target);
    setSidebarOpen(false);
      if (spaceId) {
        setPickedSpaceId((current) => ({ ...current, [target]: spaceId, account: spaceId }));
        if (target === "account") setAccountScope(spaceId);
      }
    });
    persistPlace(target, spaceId ?? pickedSpaceId[target] ?? pickedSpaceId.account);
  };

  const openAccount = (spaceId: string) => {
    setAccountScope(spaceId);
    try { window.localStorage.setItem("wazen-account-scope", spaceId); } catch { /* ignore */ }
    changeView("account", spaceId);
  };

  const acceptPendingInvite = async (inviteId: string) => {
    if (!inviteId || acceptingInviteId) return;
    setAcceptingInviteId(inviteId);
    try {
      const response = await apiFetch("/api/dashboard", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          action: "acceptPendingInvite",
          idempotencyKey: crypto.randomUUID(),
          inviteId,
        }),
      });
      const result = await response.json() as { error?: string; spaceId?: string };
      if (!response.ok) {
        window.alert(
          result.error === "INVITE_EMAIL_MISMATCH"
            ? (locale === "ar" ? "بريد حسابك لا يطابق بريد الدعوة." : "Your account email does not match this invite.")
            : result.error === "INVITATION_ALREADY_USED"
              ? (locale === "ar" ? "تم قبول هذه الدعوة مسبقاً." : "This invite was already accepted.")
              : (locale === "ar" ? "تعذر قبول الدعوة." : "Could not accept the invite."),
        );
        return;
      }
      flash(locale === "ar" ? "تم قبول الدعوة — ستظهر المحفظة الآن." : "Invite accepted — the wallet will appear now.");
      dismissWorkspaceAlert({ id: `invite:${inviteId}`, ar: "", en: "" });
      await load(true);
      if (result.spaceId) {
        const refreshed = readDashboardCache<DashboardData>();
        const space = (refreshed?.spaces ?? []).find((item) => item.id === result.spaceId);
        if (space) openAccount(space.id);
      }
    } catch {
      window.alert(locale === "ar" ? "تعذر قبول الدعوة." : "Could not accept the invite.");
    } finally {
      setAcceptingInviteId(null);
    }
  };

  useEffect(() => {
    const inviteId = searchParams.get("acceptInvite");
    if (!inviteId || !data || acceptingInviteId) return;
    void acceptPendingInvite(inviteId);
    try {
      const url = new URL(window.location.href);
      url.searchParams.delete("acceptInvite");
      window.history.replaceState({}, "", `${url.pathname}${url.search}${url.hash}`);
    } catch { /* ignore */ }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- run once when invite query is present
  }, [data?.user?.id, searchParams]);

  if (loading && !data) return <LoadingScreen locale={locale} />;
  if (error || !data) return <ErrorScreen message={t.error} retry={load} />;

  const liveSpaces = (mainData ?? data).spaces.filter((space) => showArchived || (space.status ?? "active") !== "archived");
  const ledgerSpace = liveSpaces.find((space) => space.id === (pickedSpaceId.account ?? (accountScope !== "all" ? accountScope : "")))
    ?? liveSpaces.find((space) => space.id === pickedSpaceId[activeView])
    ?? null;
  const activeSpace = ledgerSpace
    ?? spacesForView.find((space) => space.id === pickedSpaceId[activeView])
    ?? (accountScope !== "all" ? liveSpaces.find((space) => space.id === accountScope) : null)
    ?? liveSpaces[0]
    ?? null;
  const preferredTxnSpaceId = accountScope !== "all" ? accountScope : (activeSpace?.id ?? liveSpaces[0]?.id);
  const scopedDashboard = filterDataByAccountScope(mainData ?? data, accountScope);
  const planFeatures = planFeaturesOf(data);
  const graceTypes = graceSpaceTypesOf(data);
  const memberTypes = memberSpaceTypesOf(data);
  const viewLocked = dashboardNavLocked(planFeatures, activeView, graceTypes, memberTypes);
  const canCreateCurrentType = planAllowsSpaceType(planFeatures, "personal") || planAllowsSpaceType(planFeatures, "society") || planAllowsSpaceType(planFeatures, "trip") || planAllowsSpaceType(planFeatures, "household");
  const retentionNotice = data.entitlements?.retention
    ? userGraceWarningCopy(locale, data.entitlements.retention.graceEndsAt, data.entitlements.retention.spaceCount)
    : null;
  const openNewWallet = () => {
    if (!canCreateCurrentType) {
      showUpgradeNotice("accounts", t.accounts);
      return;
    }
    setModal("wallet");
  };
  const addWalletLabel = locale === "ar" ? "إضافة حساب" : "Add account";

  const fabCanAdd = Boolean(preferredTxnSpaceId && data.spaces.some((space) => space.id === preferredTxnSpaceId && canActorTxnAction(data, space, "add")))
    || data.spaces.some((space) => canActorTxnAction(data, space, "add"));

  const topbarEyebrow = activeView === "account" && ledgerSpace
    ? (typeLabels[locale][ledgerSpace.type as keyof typeof typeLabels.ar] ?? ledgerSpace.type)
    : accountScope !== "all" && liveSpaces.find((space) => space.id === accountScope)
      ? nameOf(liveSpaces.find((space) => space.id === accountScope)!, locale)
      : `${t.greeting}، ${data.user.displayName.split(" ")[0]}`;
  const topbarTitle = activeView === "account" && ledgerSpace ? nameOf(ledgerSpace, locale) : t[activeView];

  return (
    <AppShell>
      <Sidebar locale={locale} active={activeView} open={sidebarOpen} entitlements={data.entitlements} memberSpaceTypes={memberTypes} role={data.user.role} onNavigate={changeView} onLocked={(id) => showUpgradeNotice(id, id === "documents" ? (locale === "ar" ? "الإيصالات والكشوفات" : "Documents & statements") : t[id])} onClose={() => setSidebarOpen(false)} onLogout={() => void logout()} />

      <main className="main-shell">
        <ShellTopbar
          locale={locale}
          theme={theme}
          title={topbarTitle}
          eyebrow={topbarEyebrow}
          sidebarOpen={sidebarOpen}
          onOpenSidebar={() => setSidebarOpen(true)}
          onToggleLocale={() => {
            const next = locale === "ar" ? "en" : "ar";
            setLocale(next);
            try { window.localStorage.setItem("wazen-locale", next); } catch { /* ignore */ }
          }}
          onToggleTheme={toggleTheme}
          actions={(
            <>
              <NotificationBell data={data} locale={locale} onOpen={(view, spaceId) => {
                if (dashboardNavLocked(planFeatures, view, graceTypes, memberTypes)) {
                  showUpgradeNotice(view, t[view]);
                  return;
                }
                changeView(view, spaceId);
              }} />
              <BhdSignedInSwitcher
                user={{
                  id: data.user.bhdSub || data.user.id,
                  name: data.user.displayName,
                  email: data.user.email,
                  picture: data.user.avatarUrl ?? null,
                }}
                locale={locale === "en" ? "en" : "ar"}
              />
            </>
          )}
        />

        {retentionNotice ? (
          <div className="retention-warning" role="status">
            <div>
              <strong>{retentionNotice.title}</strong>
              <p>{retentionNotice.text}</p>
            </div>
            <a href="/pricing">{locale === "ar" ? "ترقية الباقة" : "Upgrade plan"}</a>
          </div>
        ) : null}

        {data.entitlements?.warnings?.length ? (
          <div className="quota-warning" role="status">
            <div>
              {data.entitlements.warnings.map((item) => (
                <p key={item.kind}>{quotaWarningCopy(item.kind, item.used, item.limit, locale)}</p>
              ))}
            </div>
            <a href="/pricing">{locale === "ar" ? "ترقية الباقة" : "Upgrade plan"}</a>
          </div>
        ) : null}

        {visibleWorkspaceAlerts.length ? (
          <div className="workspace-alerts" role="status">
            {visibleWorkspaceAlerts.map((alert) => {
              const inviteId = alert.inviteId || (alert.id.startsWith("invite:") ? alert.id.slice("invite:".length) : "");
              return (
                <div key={alert.id} className={`workspace-alert is-${alert.severity}`}>
                  <p>{locale === "ar" ? alert.ar : alert.en}</p>
                  <div className="workspace-alert-actions">
                    {inviteId ? (
                      <button
                        type="button"
                        className="primary-button compact"
                        disabled={acceptingInviteId === inviteId}
                        onClick={() => void acceptPendingInvite(inviteId)}
                      >
                        {acceptingInviteId === inviteId
                          ? (locale === "ar" ? "جارٍ القبول…" : "Accepting…")
                          : (locale === "ar" ? "موافقة" : "Accept")}
                      </button>
                    ) : null}
                    {alert.href && !inviteId ? <a href={alert.href}>{locale === "ar" ? "فتح" : "Open"}</a> : null}
                    <button
                      type="button"
                      className="workspace-alert-dismiss"
                      aria-label={locale === "ar" ? "إغلاق الملاحظة" : "Dismiss alert"}
                      onClick={() => dismissWorkspaceAlert(alert)}
                    >
                      <X size={16} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        ) : null}

        <div className="page-content">
          {(activeView === "transactions" || activeView === "scheduled" || activeView === "subscriptions" || activeView === "accounts" || activeView === "calendar" || activeView === "budgets" || activeView === "goals" || activeView === "debts" || activeView === "groups" || activeView === "ccards" || activeView === "net_worth" || activeView === "charts_categories" || activeView === "charts_time" || activeView === "charts_future" || activeView === "charts_forecasts") ? (
            <AccountScopeBar
              locale={locale}
              spaces={liveSpaces}
              scope={accountScope}
              onChange={persistAccountScope}
            />
          ) : null}
          {activeView === "overview" && (
            <Overview
              data={scopedDashboard}
              fullData={mainData ?? data}
              locale={locale}
              scope={accountScope}
              onScope={persistAccountScope}
              onOpenAccount={openAccount}
              onView={changeView}
              onAddWallet={openNewWallet}
              onTxnChanged={(next, options) => { acceptWrite(next, options); flash(locale === "ar" ? "تم تحديث العملية" : "Transaction updated"); }}
            />
          )}
          {activeView === "account" && ledgerSpace && (
            <AccountLedger
              space={ledgerSpace}
              data={data}
              locale={locale}
              onBack={() => changeView("accounts")}
              onAdd={() => { setTxnInitialKind(ledgerSpace.type !== "personal" ? "expense" : "expense"); setModal("transaction"); }}
              onTxnChanged={(next, options) => { acceptWrite(next, options); flash(locale === "ar" ? "تم تحديث العملية" : "Transaction updated"); }}
              advanced={(
                <SpaceDetail
                  space={ledgerSpace}
                  data={data}
                  locale={locale}
                  onAdd={() => { setTxnInitialKind(undefined); setModal("transaction"); }}
                  onInvite={() => setModal("invite")}
                  onImportPack={ledgerSpace.type === "society" || ledgerSpace.type === "group" ? () => setModal("societyImport") : undefined}
                  onEditWallet={() => setModal("editWallet")}
                  onToggleArchived={() => setShowArchived((current) => !current)}
                  showArchived={showArchived}
                  onAddWallet={openNewWallet}
                  addWalletLabel={addWalletLabel}
                  canCreateWallet={canCreateCurrentType}
                  onArchiveWallet={() => {
                    const archived = (ledgerSpace.status ?? "active") === "archived";
                    if (!window.confirm(archived ? (locale === "ar" ? "إلغاء أرشفة هذه الجمعية وإعادتها للقائمة؟" : "Unarchive this association?") : (locale === "ar" ? "أرشفة هذه المحفظة؟" : "Archive this wallet?"))) return;
                    void apiFetch("/api/dashboard", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "archiveWallet", idempotencyKey: crypto.randomUUID(), spaceId: ledgerSpace.id, archived: !archived }) }).then(async (response) => {
                      const result = await response.json() as Partial<DashboardData> & { error?: string };
                      if (!response.ok) throw new Error(dashboardError(result.error ?? "ARCHIVE_FAILED", locale));
                      acceptWrite(result);
                      flash(archived ? (locale === "ar" ? "أُعيدت من الأرشيف" : "Restored") : (locale === "ar" ? "أُرشفت" : "Archived"));
                    }).catch((error: unknown) => window.alert(error instanceof Error ? error.message : "ARCHIVE_FAILED"));
                  }}
                  onTripExpense={() => { setEditingExpenseId(""); setModal("tripExpense"); }}
                  onEditExpense={(expenseId) => { setEditingExpenseId(expenseId); setModal("tripExpense"); }}
                  onCircleOrder={() => { if (!planHasFeature(planFeatures, "draws")) { showUpgradeNotice("draws", locale === "ar" ? "ترتيب الأدوار" : "Turn order"); return; } setModal("circleOrder"); }}
                  onClonePeriod={() => setModal("clonePeriod")}
                  onReopenPeriod={(periodId) => { if (window.confirm(locale === "ar" ? "إعادة فتح الفترة للتعديل؟" : "Reopen this period?")) void apiFetch("/api/dashboard", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "reopenAccountingPeriod", idempotencyKey: crypto.randomUUID(), spaceId: ledgerSpace.id, periodId }) }).then(async (response) => { const result = await response.json() as Partial<DashboardData> & { error?: string }; if (!response.ok) throw new Error(result.error ?? "REOPEN_FAILED"); acceptWrite(result); }).catch((error: unknown) => window.alert(error instanceof Error ? error.message : "REOPEN_FAILED")); }}
                  onClosePeriod={() => { if (window.confirm(locale === "ar" ? "إغلاق الفترة؟" : "Close the period?")) void apiFetch("/api/dashboard", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "closeAccountingPeriod", idempotencyKey: crypto.randomUUID(), spaceId: ledgerSpace.id }) }).then(async (response) => { const result = await response.json() as Partial<DashboardData> & { error?: string }; if (!response.ok) throw new Error(dashboardError(result.error ?? "CLOSE_FAILED", locale)); acceptWrite(result); }).catch((error: unknown) => window.alert(error instanceof Error ? error.message : dashboardError("CLOSE_FAILED", locale))); }}
                  onSettle={(settlementId) => void settleReimbursement(settlementId)}
                  onCompleteTurn={(turnId) => void completeCircleTurn(turnId)}
                  onOpenMember={(memberId, focus) => { setActiveMemberId(memberId); setMemberLedgerFocus(focus ?? "all"); setModal("memberDetail"); }}
                  onTxnChanged={(next, options) => { acceptWrite(next, options); flash(locale === "ar" ? "تم تحديث العملية" : "Transaction updated"); }}
                />
              )}
            />
          )}
          {activeView === "account" && !ledgerSpace && (
            <article className="panel">
              <WzEmpty
                icon={<WalletCards size={28} />}
                title={locale === "ar" ? "اختر حساباً" : "Pick an account"}
                text={locale === "ar" ? "لا يوجد حساب محدد. ارجع لقائمة الحسابات." : "No account selected. Go back to accounts."}
                action={<button type="button" className="primary-button" onClick={() => changeView("accounts")}>{locale === "ar" ? "الحسابات" : "Accounts"}</button>}
              />
            </article>
          )}
          {(activeView === "groups" || activeView === "debts") && (viewLocked
            ? <UpgradeGate locale={locale} title={locale === "ar" ? "الديون تستدعي ترقية الباقة" : "Debts need a plan upgrade"} text={locale === "ar" ? "إدارة الديون والسلف للجمعيات غير مضمّنة في باقتك الحالية." : "Debts and credits for circles are not included in your current plan."} />
            : <div className="dashboard-stack fb-page">
                <DebtsView
                  data={scopedDashboard}
                  locale={locale}
                  onOpenMember={(memberId) => { setActiveMemberId(memberId); setMemberLedgerFocus("all"); setEditMemberOnOpen(false); setModal("memberProfile"); }}
                  onPayMember={(memberId) => {
                    if (!planHasFeature(planFeatures, "smart_accountant")) {
                      showUpgradeNotice("smart_accountant", locale === "ar" ? "المحاسب الذكي" : "Smart accountant");
                      return;
                    }
                    setActiveMemberId(memberId);
                    setModal("smartPay");
                  }}
                  onChanged={(next, options) => { acceptWrite(next, options); flash(locale === "ar" ? "تم تحديث الدين" : "Debt updated"); }}
                />
                <details className="fb-card">
                  <summary>{locale === "ar" ? "سجل الأعضاء والمستحقات" : "Member ledger"}</summary>
                  <MembersView data={scopedDashboard} locale={locale} onInvite={() => setModal("invite")} onOpenPerson={(memberId, focus, editContact) => { setActiveMemberId(memberId); setMemberLedgerFocus(focus ?? "all"); setEditMemberOnOpen(Boolean(editContact)); setModal("memberProfile"); }} onSmartPay={(memberId) => { if (!planHasFeature(planFeatures, "smart_accountant")) { showUpgradeNotice("smart_accountant", locale === "ar" ? "المحاسب الذكي" : "Smart accountant"); return; } setActiveMemberId(memberId); setModal("smartPay"); }} onMerged={(message) => { flash(message); void load(true); }} />
                </details>
              </div>)}
          {activeView === "transactions" && <TransactionsView data={scopedDashboard} locale={locale} onChanged={(next, options) => { acceptWrite(next, options); flash(locale === "ar" ? "تم تحديث العملية" : "Transaction updated"); }} />}
          {activeView === "scheduled" && <ScheduledView data={scopedDashboard} locale={locale} />}
          {activeView === "subscriptions" && (
            <SubscriptionsView
              data={scopedDashboard}
              locale={locale}
              onAdd={() => { setTxnInitialKind("expense"); setModal("transaction"); }}
              onChanged={(next, options) => { acceptWrite(next, options); flash(locale === "ar" ? "تم تحديث الاشتراك" : "Subscription updated"); }}
            />
          )}
          {activeView === "accounts" && (
            <AccountsView
              data={scopedDashboard}
              allSpaces={(mainData ?? data).spaces.filter((space) => showArchived || (space.status ?? "active") !== "archived")}
              locale={locale}
              scope={accountScope}
              onScope={persistAccountScope}
              onAddWallet={openNewWallet}
              onOpenAccount={openAccount}
              onEditAccount={(spaceId) => { setAccountScope(spaceId); setModal("editWallet"); }}
              onChanged={(next, options) => { acceptWrite(next, options); flash(locale === "ar" ? "تم تحديث الحساب" : "Account updated"); }}
            />
          )}
          {activeView === "ccards" && (
            <CreditCardsView
              data={scopedDashboard}
              locale={locale}
              onAddExpense={() => { setTxnInitialKind("expense"); setModal("transaction"); }}
              onChanged={(next, options) => { acceptWrite(next, options); flash(locale === "ar" ? "تم تحديث البطاقة" : "Card updated"); }}
            />
          )}
          {activeView === "budgets" && (
            <BudgetsView
              data={scopedDashboard}
              locale={locale}
              onAddExpense={(hint) => {
                setBudgetHint(hint);
                setTxnInitialKind("expense");
                setModal("transaction");
              }}
              onChanged={(next, options) => { acceptWrite(next, options); flash(locale === "ar" ? "تم تحديث الميزانية" : "Budget updated"); }}
            />
          )}
          {activeView === "goals" && (
            <GoalsView
              data={scopedDashboard}
              locale={locale}
              onOpenSpace={(spaceId) => openAccount(spaceId)}
              onChanged={(next, options) => { acceptWrite(next, options); flash(locale === "ar" ? "تم تحديث الهدف" : "Goal updated"); }}
            />
          )}
          {activeView === "calendar" && (
            <CalendarView
              data={scopedDashboard}
              locale={locale}
              onChanged={(next, options) => { acceptWrite(next, options); flash(locale === "ar" ? "تم تحديث العملية" : "Transaction updated"); }}
              onAdd={(kind, date) => {
                setTxnInitialDate(date);
                setTxnInitialKind(kind);
                setModal("transaction");
              }}
            />
          )}
          {activeView === "net_worth" && <FbNetWorthPage data={scopedDashboard} locale={locale} />}
          {activeView === "charts_categories" && (viewLocked
            ? <UpgradeGate locale={locale} title={locale === "ar" ? "الرسوم تستدعي ترقية" : "Charts need upgrade"} text={locale === "ar" ? "الرسوم البيانية غير مضمّنة في باقتك." : "Charts are not on your plan."} />
            : <FbChartsPage data={scopedDashboard} locale={locale} mode="categories" />)}
          {activeView === "charts_time" && (viewLocked
            ? <UpgradeGate locale={locale} title={locale === "ar" ? "الرسوم تستدعي ترقية" : "Charts need upgrade"} text={locale === "ar" ? "الرسوم البيانية غير مضمّنة في باقتك." : "Charts are not on your plan."} />
            : <FbChartsPage data={scopedDashboard} locale={locale} mode="time" />)}
          {activeView === "charts_future" && (viewLocked
            ? <UpgradeGate locale={locale} title={locale === "ar" ? "الرسوم تستدعي ترقية" : "Charts need upgrade"} text={locale === "ar" ? "الرسوم البيانية غير مضمّنة في باقتك." : "Charts are not on your plan."} />
            : <FbChartsPage data={scopedDashboard} locale={locale} mode="future" />)}
          {activeView === "charts_forecasts" && (viewLocked
            ? <UpgradeGate locale={locale} title={locale === "ar" ? "الرسوم تستدعي ترقية" : "Charts need upgrade"} text={locale === "ar" ? "الرسوم البيانية غير مضمّنة في باقتك." : "Charts are not on your plan."} />
            : <FbChartsPage data={scopedDashboard} locale={locale} mode="forecasts" />)}
          {activeView === "reports" && (viewLocked
            ? <UpgradeGate locale={locale} title={locale === "ar" ? "التقارير تستدعي ترقية الباقة" : "Reports need a plan upgrade"} text={locale === "ar" ? "التقارير التفصيلية والتصدير غير مضمّنة في باقتك. رقِّ الباقة لتفعيلها." : "Advanced reports and exports are not on your plan. Upgrade to unlock them."} />
            : <ReportsPanel data={scopedDashboard} locale={locale} totals={totals} />)}
          {activeView === "import_export" && (
            <FbImportExportPage
              locale={locale}
              canExport={planHasFeature(planFeatures, "exports")}
              onExportJson={() => { if (!planHasFeature(planFeatures, "exports")) { goToPricing(); return; } window.location.href = "/api/platform?view=export&format=json"; }}
              onExportCsv={() => {
                if (!planHasFeature(planFeatures, "exports")) { goToPricing(); return; }
                const rows = scopedDashboard.transactions;
                const csv = [["date", "description", "kind", "amount_minor"], ...rows.map((row) => [row.occurred_at, transactionName(row, locale), row.kind, String(row.amount_minor)])]
                  .map((row) => row.map((cell) => `"${String(cell).replaceAll('"', '""')}"`).join(","))
                  .join("\n");
                const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
                const link = document.createElement("a"); link.href = URL.createObjectURL(blob); link.download = "wazen-transactions.csv"; link.click(); URL.revokeObjectURL(link.href);
              }}
              onImportCsv={(file) => {
                if (!file) return;
                if (!planHasFeature(planFeatures, "exports")) { goToPricing(); return; }
                window.alert(locale === "ar" ? "استخدم إعدادات المحفظة أو الاستيراد البنكي من الإعدادات المتقدمة لاستيراد الملف." : "Use advanced settings / bank CSV import to load the file.");
                changeView("settings");
              }}
            />
          )}
          {activeView === "options" && (
            <div className="dashboard-stack fb-page">
              <article className="fb-card">
                <h3>{locale === "ar" ? "خيارات" : "Options"}</h3>
                <button type="button" className="fb-menu-row" onClick={() => changeView("category_admin")}><Palette size={18} /><span>{locale === "ar" ? "إدارة الفئات" : "Manage categories"}</span></button>
                <button type="button" className="fb-menu-row" onClick={() => changeView("txn_templates")}><Sparkles size={18} /><span>{locale === "ar" ? "قوالب المعاملة" : "Transaction templates"}</span></button>
              </article>
              <FbOptionsPage
                locale={locale}
                theme={theme}
                accent={accent}
                onToggleTheme={toggleTheme}
                onAccent={(id) => { if (isAccentId(id)) applyAccent(id); }}
                accentOptions={ACCENTS}
              />
            </div>
          )}
          {activeView === "category_admin" && <CategoriesView locale={locale} />}
          {activeView === "txn_templates" && <TemplatesView locale={locale} onUse={(kind) => { setTxnInitialKind(kind); setModal("transaction"); }} />}
          {activeView === "settings" && <SettingsView user={data.user} locale={locale} entitlements={data.entitlements} spaces={data.spaces} onLogout={() => void logout()} onSaved={(next) => { acceptWrite(next); flash(locale === "ar" ? "تم حفظ بيانات الحساب" : "Profile saved"); }} />}
        </div>
      </main>

      {modal === "transaction" && (
        <TransactionModal
          data={data}
          locale={locale}
          preferredSpaceId={preferredTxnSpaceId}
          initialKind={txnInitialKind}
          initialDate={txnInitialDate}
          budgetHint={budgetHint}
          onClose={() => { setModal(null); setTxnInitialKind(undefined); setTxnInitialDate(undefined); setBudgetHint(null); }}
          onSaved={(next, options) => {
          acceptWrite(next, options);
          if (!options?.keepOpen) {
          setModal(null);
            setTxnInitialKind(undefined);
            setTxnInitialDate(undefined);
            setBudgetHint(null);
          }
          flash(locale === "ar" ? "تم تسجيل العملية وتحديث بيانات العضو" : "Transaction saved and member ledger updated");
        }} />
      )}
      {fabCanAdd && !modal && activeView !== "category_admin" ? (
        <ShellFab
          locale={locale}
          onIncome={() => {
            const space = data.spaces.find((item) => item.id === preferredTxnSpaceId);
            setTxnInitialKind(space && space.type !== "personal" ? "contribution" : "income");
            setModal("transaction");
          }}
          onExpense={() => { setBudgetHint(null); setTxnInitialKind("expense"); setModal("transaction"); }}
        />
      ) : null}
      {modal === "wallet" && (
        <WalletModal data={data} locale={locale} defaultType={walletDefaultType} lockType={false} onClose={() => setModal(null)} onSaved={(next) => {
          const created = (next.spaces ?? []).find((space) => !data.spaces.some((existing) => existing.id === space.id));
          acceptWrite(next);
          setModal(null);
          flash(locale === "ar" ? "تم إنشاء الحساب" : "Account created");
          if (created) openAccount(created.id);
        }} />
      )}
      {modal === "editWallet" && (ledgerSpace || activeSpace) && (
        <WalletModal data={data} locale={locale} existing={(ledgerSpace || activeSpace)!} defaultType={(ledgerSpace || activeSpace)!.type} lockType onClose={() => setModal(null)} onLiveData={(next) => setData({ ...data, ...next })} onDeleted={(next) => { acceptWrite(next); setModal(null); changeView("accounts"); flash(locale === "ar" ? "حُذف الحساب" : "Account deleted"); }} onSaved={(next) => {
          acceptWrite(next);
          setModal(null);
          flash(locale === "ar" ? "تم حفظ الحساب" : "Account saved");
        }} />
      )}
      {modal === "invite" && <InviteModal data={data} locale={locale} preferredSpaceId={(ledgerSpace || activeSpace)?.id} onClose={() => setModal(null)} onDone={(message, patch) => { setModal(null); flash(message); if (patch) acceptWrite(patch, { sync: "soft" }); else acceptWrite({}, { sync: "force" }); }} onEditExisting={(memberId) => { setActiveMemberId(memberId); setMemberLedgerFocus("all"); setEditMemberOnOpen(true); setModal("memberProfile"); }} />}
      {modal === "societyImport" && (
        <SocietyImportModal
          locale={locale}
          preferredSpaceId={(ledgerSpace || activeSpace)?.type === "society" || (ledgerSpace || activeSpace)?.type === "group" ? (ledgerSpace || activeSpace)!.id : undefined}
          onClose={() => setModal(null)}
          onDone={(message, spaceId) => {
            setModal(null);
            flash(message);
            void load(true).then(() => {
              if (spaceId) openAccount(spaceId);
            });
          }}
        />
      )}
      {modal === "tripExpense" && <TripExpenseModal data={data} locale={locale} preferredSpaceId={(ledgerSpace || activeSpace)?.id} expenseId={editingExpenseId || undefined} onClose={() => { setModal(null); setEditingExpenseId(""); }} onSaved={(next) => { acceptWrite(next); setModal(null); setEditingExpenseId(""); flash(locale === "ar" ? "تم حفظ المصروف وتحديث الحصص" : "Expense saved and shares updated"); }} />}
      {modal === "circleOrder" && (ledgerSpace || activeSpace) && <CircleOrderModal data={data} locale={locale} spaceId={(ledgerSpace || activeSpace)!.id} onClose={() => setModal(null)} onSaved={(next) => { acceptWrite(next); setModal(null); flash(locale === "ar" ? "تم اعتماد ترتيب الأدوار" : "Turn order saved"); }} />}
      {modal === "clonePeriod" && (ledgerSpace || activeSpace) && <ClonePeriodModal data={data} locale={locale} space={(ledgerSpace || activeSpace)!} onClose={() => setModal(null)} onSaved={(next) => { acceptWrite(next); setModal(null); flash(locale === "ar" ? "فُتحت فترة / جمعية جديدة بنفس الشروط" : "A new period was opened with the same terms"); }} />}
      {modal === "withdrawSurplus" && <SurplusWithdrawModal data={data} locale={locale} memberId={withdrawMemberId} onClose={() => setModal(null)} onSaved={(next) => { acceptWrite(next); setModal(null); flash(locale === "ar" ? "تم صرف الفائض الشخصي" : "Personal surplus withdrawn"); }} />}
      {modal === "smartPay" && (
        <SmartAccountantModal
          members={data.members}
          spaces={data.spaces}
          plans={data.plans}
          installments={data.installments ?? []}
          locale={locale}
          preferredMemberId={activeMemberId}
          onClose={() => setModal(null)}
          onSaved={(next) => { acceptWrite(next); setModal(null); flash(locale === "ar" ? "تم توزيع السداد على الأشهر الأقدم" : "Payment applied to the oldest months"); }}
        />
      )}
      {modal === "memberDetail" && (() => {
        const member = data.members.find((item) => item.id === activeMemberId);
        const space = member ? data.spaces.find((item) => item.id === member.space_id) : undefined;
        if (!member || !space) return null;
        return (
          <MemberDetailModal
            member={member}
            space={space}
            plan={data.plans.find((plan) => plan.space_id === member.space_id)}
            installments={data.installments ?? []}
            locale={locale}
            issuerName={data.user.displayName}
            focus={memberLedgerFocus}
            transactions={data.transactions}
            settlements={data.settlements}
            tripExpenses={data.tripExpenses}
            expenseSplits={data.expenseSplits}
            membersPaidMinor={data.members.filter((item) => item.space_id === member.space_id).map((item) => item.paid_minor)}
            onClose={() => setModal(null)}
            onSmartPay={() => {
              if (!planHasFeature(planFeaturesOf(data), "smart_accountant")) { goToPricing(); return; }
              setModal("smartPay");
            }}
            onStatementSent={(message) => flash(message)}
            onInviteResent={(message) => { flash(message); void load(true); }}
            canWhatsapp={planHasFeature(planFeaturesOf(data), "whatsapp")}
            canManageRole={["owner", "manager"].includes(myRoleInSpace(data, space))}
            onRoleChanged={({ memberId, role }) => {
              acceptWrite({
                members: data.members.map((item) => item.id === memberId ? { ...item, role } : item),
              });
              flash(locale === "ar" ? "تم تحديث دور العضو" : "Member role updated");
            }}
            actorUserId={data.user.id}
            actorRole={myRoleInSpace(data, space)}
            onConfirmSettlement={(settlementId) => void settleReimbursement(settlementId)}
          />
        );
      })()}
      {modal === "memberProfile" && (() => {
        const seed = data.members.find((item) => item.id === activeMemberId);
        if (!seed) return null;
        const key = personIdentityKey(seed);
        const records = data.members.filter((item) => personIdentityKey(item) === key && data.spaces.some((space) => space.id === item.space_id && space.type !== "personal"));
        return (
          <MemberPersonProfile
            records={records.length ? records : [seed]}
            spaces={data.spaces}
            plans={data.plans}
            installments={data.installments ?? []}
            locale={locale}
            issuerName={data.user.displayName}
            focus={memberLedgerFocus}
            startEditingContact={editMemberOnOpen}
            transactions={data.transactions}
            settlements={data.settlements}
            tripExpenses={data.tripExpenses}
            expenseSplits={data.expenseSplits}
            onClose={() => { setModal(null); setEditMemberOnOpen(false); }}
            onSmartPay={(memberId) => {
              if (!planHasFeature(planFeaturesOf(data), "smart_accountant")) { goToPricing(); return; }
              setActiveMemberId(memberId);
              setModal("smartPay");
            }}
            onStatementSent={(message) => flash(message)}
            onContactSaved={(message) => { flash(message); void load(true); }}
            canWhatsapp={planHasFeature(planFeaturesOf(data), "whatsapp")}
            actorUserId={data.user.id}
            actorRole={data.spaces.find((space) => space.id === seed.space_id) ? myRoleInSpace(data, data.spaces.find((space) => space.id === seed.space_id)!) : null}
            onConfirmSettlement={(settlementId) => void settleReimbursement(settlementId)}
          />
        );
      })()}
      {modal === "sendReceipt" && (() => {
        const member = data.members.find((item) => item.id === activeMemberId);
        if (!member) return null;
        return (
          <ReceiptChannelModal
            member={member}
            locale={locale}
            transactionId={receiptTxnId}
            canEmail={planHasFeature(planFeaturesOf(data), "email")}
            canWhatsapp={planHasFeature(planFeaturesOf(data), "whatsapp")}
            onClose={() => setModal(null)}
            onDone={(message) => {
              setModal(null);
              flash(message);
            }}
          />
        );
      })()}
      {toast && <div className="toast"><Check size={17} />{toast}</div>}
      {upgradeNotice && (
        <UpgradeNoticeModal
          locale={locale}
          title={upgradeNotice.title}
          text={upgradeNotice.text}
          onClose={() => setUpgradeNotice(null)}
        />
      )}
      <nav className="mobile-home-dock" aria-label={locale === "ar" ? "التنقل" : "Navigation"}>
        <Link href="/home">
          <House size={20} />
          <span>{locale === "ar" ? "الرئيسية" : "Home"}</span>
        </Link>
        <button type="button" onClick={() => setSidebarOpen(true)}>
          <Menu size={20} />
          <span>{locale === "ar" ? "القائمة" : "Menu"}</span>
        </button>
      </nav>
    </AppShell>
  );
}

function AccentPicker({ locale, accent, onPick }: { locale: Locale; accent: AccentId; onPick: (id: AccentId) => void }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const close = (event: MouseEvent) => {
      if (root.current && !root.current.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);
  return (
    <div className="accent-picker" ref={root}>
      <button type="button" className="icon-button" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((current) => !current)} title={locale === "ar" ? "لون الموقع" : "Site color"} aria-label={locale === "ar" ? "اختيار لون الموقع" : "Choose site color"}>
        <Palette size={17} />
      </button>
      {open && (
        <div className="accent-picker-panel" role="menu">
          <strong>{locale === "ar" ? "لون الواجهة" : "Interface color"}</strong>
          <div className="accent-swatches">
            {ACCENTS.map((item) => (
              <button
                key={item.id}
                type="button"
                role="menuitemradio"
                aria-checked={accent === item.id}
                className={accent === item.id ? "active" : ""}
                style={{ background: item.swatch }}
                title={locale === "ar" ? item.labelAr : item.labelEn}
                onClick={() => { onPick(item.id); setOpen(false); }}
              />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function Sidebar({ locale, active, open, entitlements, memberSpaceTypes = [], role, onNavigate, onLocked, onClose, onLogout }: { locale: Locale; active: ViewId; open: boolean; entitlements?: DashboardData["entitlements"]; memberSpaceTypes?: string[]; role?: string | null; onNavigate: (id: ViewId) => void; onLocked: (id: ViewId | "documents") => void; onClose: () => void; onLogout: () => void }) {
  const t = copy[locale];
  const features = entitlements?.features?.length ? entitlements.features : ["personal"];
  const graceTypes = entitlements?.retention?.spaceTypes ?? [];
  const documentsLocked = !planHasFeature(features, "documents");
  return (
    <>
      {open && <button type="button" className="sidebar-backdrop" onClick={onClose} aria-label={locale === "ar" ? "إغلاق القائمة" : "Close menu"} />}
      <aside className={`sidebar ${open ? "sidebar-open" : ""}`}>
        <div className="brand-row">
          <div className="brand-mark"><WazenIcon className="h-10 w-12" /></div>
          <div className="brand-name"><strong>وازن</strong><small>WAZEN</small></div>
          <button className="sidebar-close" onClick={onClose} aria-label="Close"><X size={20} /></button>
        </div>
        <div className="workspace-pill"><div className="workspace-icon"><Landmark size={17} /></div><div><small>{t.workspace}</small><strong>{locale === "ar" ? "الحساب الرئيسي" : "Main account"}</strong></div><ChevronDown size={15} /></div>
        <nav className="sidebar-nav">
          {primaryNavItems.map(({ id, icon: Icon }) => {
            const locked = dashboardNavLocked(features, id, graceTypes, memberSpaceTypes);
            return (
              <span key={id} className="sidebar-item">
              <button
                type="button"
                className={`${active === id || (id === "debts" && active === "groups") || (id === "accounts" && active === "account") ? "active" : ""}${locked ? " is-plan-locked" : ""}`}
                aria-label={locked ? `${t[id]} — ${locale === "ar" ? "يحتاج ترقية" : "needs upgrade"}` : t[id]}
                onClick={() => {
                  if (locked) {
                    onLocked(id);
                    return;
                  }
                  onNavigate(id);
                }}
              >
                <Icon size={19} strokeWidth={active === id || (id === "accounts" && active === "account") ? 2.2 : 1.8} /><span>{t[id]}</span>
                {locked && <PlanLockBadge locale={locale} />}
            </button>
              {id === "scheduled" ? (
                <button type="button" className={`sidebar-child${active === "subscriptions" ? " active" : ""}`} onClick={() => onNavigate("subscriptions")}>
                  <Repeat2 size={16} /><span>{t.subscriptions}</span>
                </button>
              ) : null}
              </span>
            );
          })}
        </nav>
        <div className="sidebar-more">
          <small>{locale === "ar" ? "رسم بياني" : "Charts"}</small>
          {chartNavItems.map(({ id, icon: Icon }) => {
            const locked = dashboardNavLocked(features, id, graceTypes, memberSpaceTypes);
            return (
              <button
                key={id}
                type="button"
                className={`${active === id ? "active" : ""}${locked ? " is-plan-locked" : ""}`}
                onClick={() => {
                  if (locked) {
                    onLocked(id);
                    return;
                  }
                  onNavigate(id);
                }}
              >
                <Icon size={18} strokeWidth={active === id ? 2.2 : 1.8} /><span>{t[id]}</span>
                {locked && <PlanLockBadge locale={locale} />}
              </button>
            );
          })}
        </div>
        <div className="sidebar-more">
          <small>{locale === "ar" ? "المزيد" : "More"}</small>
          {moreNavItems.map(({ id, icon: Icon }) => {
            const locked = dashboardNavLocked(features, id, graceTypes, memberSpaceTypes);
            return (
              <button
                key={id}
                type="button"
                className={`${active === id ? "active" : ""}${locked ? " is-plan-locked" : ""}`}
                aria-label={locked ? `${t[id]} — ${locale === "ar" ? "يحتاج ترقية" : "needs upgrade"}` : t[id]}
                onClick={() => {
                  if (locked) {
                    onLocked(id);
                    return;
                  }
                  onNavigate(id);
                }}
              >
                <Icon size={18} strokeWidth={active === id ? 2.2 : 1.8} /><span>{t[id]}</span>
                {locked && <PlanLockBadge locale={locale} />}
              </button>
            );
          })}
        </div>
        <div className="sidebar-more">
          <small>{t.options}</small>
          {optionNavItems.map(({ id, icon: Icon }) => (
            <button key={id} type="button" className={active === id ? "active" : ""} onClick={() => onNavigate(id)}>
              <Icon size={18} /><span>{t[id]}</span>
            </button>
          ))}
          <Link
            href={documentsLocked ? "/pricing" : "/documents"}
            prefetch
            className={documentsLocked ? "is-plan-locked" : ""}
            onClick={(event) => {
              if (!documentsLocked) return;
              event.preventDefault();
              onLocked("documents");
            }}
          >
            <ReceiptText size={18} /><span>{locale === "ar" ? "الإيصالات والكشوفات" : "Documents"}</span>
            {documentsLocked && <PlanLockBadge locale={locale} />}
          </Link>
          <Link href="/billing" prefetch><CircleDollarSign size={18} /><span>{locale === "ar" ? "الباقة والفوترة" : "Plan & billing"}</span></Link>
          {canOpenPlatformConsole(role) ? <Link href="/admin" prefetch><ShieldCheck size={18} /><span>{locale === "ar" ? "إدارة المنصة" : "Platform admin"}</span></Link> : null}
          <button className={`sidebar-setting ${active === "settings" ? "active" : ""}`} onClick={() => onNavigate("settings")}><Settings size={18} /><span>{t.settings}</span></button>
        </div>
        <div className="sidebar-spacer" />
        <button type="button" className="sidebar-setting sidebar-logout" onClick={onLogout}><LogOut size={19} /><span>{t.logout}</span></button>
      </aside>
    </>
  );
}

function BalanceSpark({ points }: { points: number[] }) {
  const width = 320;
  const height = 96;
  if (points.length < 2) return <div className="fb-spark fb-spark-empty" />;
  const min = Math.min(...points);
  const max = Math.max(...points);
  const span = max - min || 1;
  const d = points.map((value, index) => {
    const x = (index / (points.length - 1)) * width;
    const y = height - 8 - ((value - min) / span) * (height - 16);
    return `${index === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`;
  }).join(" ");
  return (
    <svg className="fb-spark" viewBox={`0 0 ${width} ${height}`} aria-hidden>
      <path d={d} fill="none" stroke="#1e88e5" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}

function BudgetLimitChart({ points, limit, labels, currency, locale }: {
  points: number[];
  limit: number;
  labels: string[];
  currency: string;
  locale: Locale;
}) {
  const width = 560;
  const height = 200;
  const padL = 52;
  const padR = 12;
  const padT = 16;
  const padB = 28;
  const series = points.length >= 2 ? points : [0, points[0] ?? 0];
  const max = Math.max(limit, ...series, 1);
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;
  const yOf = (value: number) => padT + plotH - (value / max) * plotH;
  const xOf = (index: number) => padL + (index / Math.max(1, series.length - 1)) * plotW;
  const line = series.map((value, index) => `${index === 0 ? "M" : "L"}${xOf(index).toFixed(1)},${yOf(value).toFixed(1)}`).join(" ");
  const area = `${line} L${xOf(series.length - 1).toFixed(1)},${(padT + plotH).toFixed(1)} L${xOf(0).toFixed(1)},${(padT + plotH).toFixed(1)} Z`;
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((ratio) => Math.round(max * ratio));
  const limitY = yOf(limit);
  return (
    <svg className="fb-budget-limit-chart" viewBox={`0 0 ${width} ${height}`} role="img" aria-label={locale === "ar" ? "مخطط الميزانية" : "Budget chart"}>
      {ticks.map((tick) => (
        <g key={tick}>
          <line x1={padL} x2={width - padR} y1={yOf(tick)} y2={yOf(tick)} stroke="#eeeeee" strokeWidth="1" />
          <text x={padL - 6} y={yOf(tick) + 4} textAnchor="end" fontSize="10" fill="#9e9e9e">{formatMoney(tick, currency, locale)}</text>
        </g>
      ))}
      <line x1={padL} x2={width - padR} y1={limitY} y2={limitY} stroke="#e53935" strokeWidth="2" />
      <path d={area} fill="rgba(229,57,53,.12)" />
      <path d={line} fill="none" stroke="#e53935" strokeWidth="2" strokeDasharray="5 4" strokeLinejoin="round" strokeLinecap="round" />
      {series.map((value, index) => (
        <circle key={`p-${index}`} cx={xOf(index)} cy={yOf(value)} r="3.5" fill="#e53935" />
      ))}
      {labels.map((label, index) => (
        index % Math.max(1, Math.ceil(labels.length / 6)) === 0 || index === labels.length - 1 ? (
          <text key={`l-${index}`} x={xOf(index)} y={height - 8} textAnchor="middle" fontSize="10" fill="#9e9e9e">{label}</text>
        ) : null
      ))}
    </svg>
  );
}

function MonthDonut({ income, spend }: { income: number; spend: number }) {
  const total = Math.abs(income) + Math.abs(spend);
  const pct = total > 0 ? Math.round((Math.abs(spend) / total) * 100) : 0;
  return (
    <div className="fb-month-donut" style={{ background: `conic-gradient(#e53935 0 ${pct}%, #43a047 ${pct}% 100%)` }} aria-hidden>
      <span>{pct}%</span>
    </div>
  );
}

function FbLedgerRows({ rows, data, locale, onChanged }: { rows: Transaction[]; data: DashboardData; locale: Locale; onChanged?: WritePatch }) {
  const [menuId, setMenuId] = useState<string | null>(null);
  const [editing, setEditing] = useState<Transaction | null>(null);
  return (
    <>
      <div className="fb-ledger-list">
        {rows.map((transaction) => {
          const space = data.spaces.find((item) => item.id === transaction.space_id);
          const positive = ["income", "contribution"].includes(transaction.kind);
          const amount = positive ? transaction.amount_minor : -Math.abs(transaction.amount_minor);
          const category = fbCategoryForName(transactionName(transaction, locale));
          const Icon = category?.icon ?? ReceiptText;
          return (
            <div key={transaction.id} className={`fb-txn is-${transaction.kind}${isLiveTransaction(transaction) ? "" : " is-inactive"}`}>
              <span className="fb-txn-band" />
              <i className="fb-cat-icon" style={{ background: category?.color ?? "#9e9e9e" }}><Icon size={16} /></i>
              <div className="fb-txn-copy">
                <strong>{transactionName(transaction, locale)}</strong>
                <small>{space ? nameOf(space, locale) : "—"}</small>
              </div>
              <div className="fb-txn-value">
                <b className={positive ? "amount-positive" : ""}>{formatMoney(amount, space?.currency ?? "OMR", locale)}</b>
                <small>{fbTxnDate(transaction.occurred_at)}</small>
              </div>
              <button type="button" className="fb-ledger-more" aria-label={locale === "ar" ? "خيارات" : "More"} onClick={() => setMenuId((current) => current === transaction.id ? null : transaction.id)}><MoreVertical size={18} /></button>
              {menuId === transaction.id ? (
                <div className="fb-ledger-menu">
                  <button type="button" onClick={() => { setEditing(transaction); setMenuId(null); }}>{locale === "ar" ? "تعديل" : "Edit"}</button>
                </div>
              ) : null}
            </div>
          );
        })}
        {!rows.length ? <Empty locale={locale} /> : null}
      </div>
      {editing && onChanged ? <EditTransactionModal data={data} locale={locale} transaction={editing} onClose={() => setEditing(null)} onSaved={(next) => { onChanged(next); setEditing(null); }} /> : null}
    </>
  );
}

function Overview({ data, fullData, locale, scope, onScope, onOpenAccount, onView, onAddWallet, onTxnChanged }: {
  data: DashboardData;
  fullData: DashboardData;
  locale: Locale;
  scope: AccountScope;
  onScope: (scope: AccountScope) => void;
  onOpenAccount: (spaceId: string) => void;
  onView: (id: ViewId, spaceId?: string) => void;
  onAddWallet: () => void;
  onTxnChanged: WritePatch;
}) {
  const spaces = data.spaces;
  const currency = spaces[0]?.currency ?? fullData.spaces[0]?.currency ?? "OMR";
  const month = new Date().toISOString().slice(0, 7);
  const totalBalance = spaces.reduce((sum, space) => sum + space.balance_minor, 0);
  const monthSpend = spaces.reduce((sum, space) => sum + monthSpendForSpace(fullData, space, month), 0);
  const monthIncome = spaces.reduce((sum, space) => sum + monthIncomeForSpace(fullData, space, month), 0);
  const monthNet = monthIncome - monthSpend;
  const cardMinor = (data.personalAccounts ?? [])
    .filter((account) => /card|credit|بطاقة/i.test(`${account.kind} ${account.name}`))
    .reduce((sum, account) => sum + Number(account.balance_minor ?? account.opening_minor ?? 0), 0);

  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const daysSoFar = now.getDate();
  const liveMonth = data.transactions.filter((row) => isLiveTransaction(row) && String(row.occurred_at).slice(0, 7) === month);
  const dayNet = new Map<string, { income: number; expense: number }>();
  for (const row of liveMonth) {
    const key = String(row.occurred_at).slice(0, 10);
    const bucket = dayNet.get(key) ?? { income: 0, expense: 0 };
    if (["income", "contribution"].includes(row.kind)) bucket.income += row.amount_minor;
    else if (row.kind === "expense" || row.kind === "reimbursement") bucket.expense += Math.abs(row.amount_minor);
    dayNet.set(key, bucket);
  }
  let running = totalBalance - monthNet;
  const spark = Array.from({ length: daysSoFar }, (_, index) => {
    const day = new Date(now.getFullYear(), now.getMonth(), index + 1);
    const key = `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, "0")}-${String(day.getDate()).padStart(2, "0")}`;
    const bucket = dayNet.get(key);
    running += (bucket?.income ?? 0) - (bucket?.expense ?? 0);
    return running;
  });
  const week = Array.from({ length: 7 }, (_, index) => {
    const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (6 - index));
    const key = `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, "0")}-${String(day.getDate()).padStart(2, "0")}`;
    const bucket = dayNet.get(key) ?? { income: 0, expense: 0 };
    return { key, label: day.toLocaleDateString(locale === "ar" ? "ar-OM" : "en-GB", { day: "numeric" }), ...bucket };
  });
  const weekMax = Math.max(1, ...week.flatMap((row) => [row.income, row.expense]));
  const incomeRows = liveMonth.filter((row) => ["income", "contribution"].includes(row.kind));
  const expenseRows = liveMonth.filter((row) => row.kind === "expense" || row.kind === "reimbursement");
  const incomeCount = incomeRows.length;
  const expenseCount = expenseRows.length;
  const rules = (data.personalRules ?? []).filter((rule) => rule.status === "active" && rule.kind !== "income").slice(0, 3);
  const cards = (data.personalAccounts ?? []).filter((account) => /card|credit|بطاقة/i.test(`${account.kind} ${account.name}`));
  const cardLimitBase = Math.max(1, Math.abs(cardMinor) * 5);
  const previous = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const previousKey = `${previous.getFullYear()}-${String(previous.getMonth() + 1).padStart(2, "0")}`;
  const previousIncome = spaces.reduce((sum, space) => sum + monthIncomeForSpace(fullData, space, previousKey), 0);
  const previousSpend = spaces.reduce((sum, space) => sum + monthSpendForSpace(fullData, space, previousKey), 0);
  const previousNet = previousIncome - previousSpend;
  const monthTitle = now.toLocaleDateString(locale === "ar" ? "ar-OM" : "en-GB", { month: "long", year: "numeric" });
  const singleLedger = spaces.length === 1;
  const ledger = singleLedger ? spaces[0] : null;
  const directory = fullData.spaces.filter((space) => (space.status ?? "active") !== "archived");

  return (
    <div className="dashboard-stack wz-home fb-overview">
      <div className="wz-home-toolbar fb-overview-head">
        <label className="wz-home-scope">
          <span>{locale === "ar" ? "الدفتر" : "Ledger"}</span>
          <select className="fb-scope-select" value={scope} onChange={(event) => onScope(event.target.value as AccountScope)} aria-label={locale === "ar" ? "اختر الدفتر" : "Choose ledger"}>
            <option value="all">{locale === "ar" ? "كل الدفاتر" : "All ledgers"}</option>
            {directory.map((space) => (
              <option key={space.id} value={space.id}>{nameOf(space, locale)}</option>
            ))}
          </select>
        </label>
        <WzButton variant="secondary" size="sm" onClick={onAddWallet}><Plus size={14} />{locale === "ar" ? "دفتر جديد" : "New ledger"}</WzButton>
      </div>

      <div className="wz-home-grid fb-home">
        <FbFinanceAlerts data={data} locale={locale} />

        {!singleLedger ? (
          <WzCard className="wz-home-span">
            <div className="wz-home-card-head">
              <h3>{locale === "ar" ? "دفاتر منفصلة" : "Isolated ledgers"}</h3>
            </div>
            <p className="wz-home-note">
              {locale === "ar"
                ? "كل جمعية أو محفظة دفتر مستقل. لا يُجمع الرصيد عبر الدفاتر — اختر دفتراً لعرض الموجز."
                : "Each association or wallet is its own ledger. Balances are never combined — pick one to see its summary."}
            </p>
            <div className="wz-ledger-list">
              {directory.map((space) => (
                <button type="button" key={space.id} className="wz-ledger-row" onClick={() => { onScope(space.id); onOpenAccount(space.id); }}>
                  <span>
                    <strong>{nameOf(space, locale)}</strong>
                    <small>{spaceTypeLabel(space.type, locale)}</small>
                  </span>
                  <WzMoney
                    minor={space.balance_minor}
                    currency={space.currency}
                    locale={locale}
                    tone={space.balance_minor < 0 ? "expense" : "income"}
                  />
                </button>
              ))}
              {!directory.length ? (
                <WzEmpty
                  icon={<WalletCards size={22} />}
                  title={locale === "ar" ? "لا دفاتر بعد" : "No ledgers yet"}
                  action={<WzButton onClick={onAddWallet}><Plus size={16} />{locale === "ar" ? "دفتر جديد" : "New ledger"}</WzButton>}
                />
              ) : null}
            </div>
          </WzCard>
        ) : (
          <>
            <WzCard>
              <div className="wz-home-card-head">
                <h3>{locale === "ar" ? "الموجز" : "Summary"}</h3>
                <small>{nameOf(ledger!, locale)}</small>
              </div>
              <div className="wz-summary-row"><span>{locale === "ar" ? "رصيد" : "Balance"}</span><WzMoney minor={totalBalance} currency={currency} locale={locale} size="lg" tone={totalBalance < 0 ? "expense" : "default"} /></div>
              <div className="wz-summary-row"><span>{locale === "ar" ? "بطاقات الائتمان" : "Credit cards"}</span><WzMoney minor={cardMinor} currency={currency} locale={locale} tone="expense" /></div>
              <div className="wz-summary-row is-total"><span>{locale === "ar" ? "صافي الدفتر" : "Ledger net"}</span><WzMoney minor={totalBalance + cardMinor} currency={currency} locale={locale} size="lg" /></div>
            </WzCard>

            <WzCard>
              <h3>{locale === "ar" ? "هذا الشهر" : "This month"}</h3>
              <div className="fb-month-grid">
                <div>
                  <div className="wz-summary-row"><WzMoney minor={monthIncome} currency={currency} locale={locale} tone="income" /><span className="fb-up">▲</span></div>
                  <div className="wz-summary-row"><WzMoney minor={-monthSpend} currency={currency} locale={locale} tone="expense" /><span className="fb-down">▼</span></div>
                  <div className="wz-summary-row is-total"><WzMoney minor={monthNet} currency={currency} locale={locale} /></div>
                </div>
                <MonthDonut income={monthIncome} spend={monthSpend} />
              </div>
            </WzCard>

            <WzCard>
              <h3>{locale === "ar" ? "الشهر الماضي" : "Last month"}</h3>
              <div className="fb-month-grid">
                <div>
                  <div className="wz-summary-row"><WzMoney minor={previousIncome} currency={currency} locale={locale} tone="income" /><span className="fb-up">▲</span></div>
                  <div className="wz-summary-row"><WzMoney minor={-previousSpend} currency={currency} locale={locale} tone="expense" /><span className="fb-down">▼</span></div>
                  <div className="wz-summary-row is-total"><WzMoney minor={previousNet} currency={currency} locale={locale} /></div>
                </div>
                <MonthDonut income={previousIncome} spend={previousSpend} />
              </div>
            </WzCard>

            <WzCard>
              <div className="wz-home-card-head">
                <h3>{locale === "ar" ? "الرصيد" : "Balance"}</h3>
                <WzButton variant="ghost" size="icon" onClick={onAddWallet} aria-label={locale === "ar" ? "دفتر جديد" : "New ledger"}><Plus size={18} /></WzButton>
              </div>
              <BalanceSpark points={spark.length ? spark : [totalBalance, totalBalance]} />
              <div className="wz-ledger-list wz-ledger-list--compact">
                {spaces.slice(0, 4).map((space) => (
                  <button type="button" key={space.id} className="wz-ledger-row" onClick={() => onOpenAccount(space.id)}>
                    <span><strong>{nameOf(space, locale)}</strong></span>
                    <WzMoney minor={space.balance_minor} currency={space.currency} locale={locale} tone={space.balance_minor < 0 ? "expense" : "income"} />
                  </button>
                ))}
              </div>
            </WzCard>

            <WzCard>
              <div className="wz-home-card-head">
                <h3>{locale === "ar" ? "بطاقات الائتمان" : "Credit cards"}</h3>
                <button type="button" className="text-link" onClick={() => onView("ccards")}>↗</button>
              </div>
              {cards.length ? cards.slice(0, 3).map((card) => {
                const bal = Number(card.balance_minor ?? card.opening_minor ?? 0);
                const pct = Math.min(100, Math.round((Math.abs(bal) / cardLimitBase) * 100));
                return (
                  <div key={card.id} className="wz-mini-block">
                    <div className="wz-summary-row"><strong>{card.name}</strong><WzMoney minor={bal} currency={currency} locale={locale} tone="expense" /></div>
                    <div className="fb-debt-progress"><span style={{ width: `${pct}%` }} /></div>
                    <small>{pct}%</small>
                  </div>
                );
              }) : <p className="wz-home-note">{locale === "ar" ? "لا بطاقات بعد." : "No cards yet."}</p>}
            </WzCard>

            <WzCard>
              <h3>{locale === "ar" ? "آخر 7 أيام" : "Last 7 days"}</h3>
              <div className="fb-col-chart fb-week-chart">
                {week.map((row) => (
                  <div key={row.key} className="fb-col">
                    <div className="fb-col-pair">
                      <i className="is-in" style={{ height: `${Math.round((row.income / weekMax) * 88)}px` }} />
                      <i className="is-out" style={{ height: `${Math.round((row.expense / weekMax) * 88)}px` }} />
                    </div>
                    <small>{row.label}</small>
                  </div>
                ))}
              </div>
            </WzCard>

            <WzCard>
              <div className="wz-home-card-head">
                <h3>{locale === "ar" ? "الميزانيات" : "Budgets"}</h3>
                <button type="button" className="text-link" onClick={() => onView("budgets")}>↗</button>
              </div>
              {rules.length ? rules.map((rule) => {
                const limit = rule.amount_minor || rule.total_minor || 1;
                const pct = Math.min(100, Math.round((rule.paid_minor / limit) * 100));
                const category = fbCategoryForName(rule.name);
                const Icon = category?.icon ?? PiggyBank;
                return (
                  <div key={rule.id} className="wz-mini-block">
                    <div className="wz-summary-row">
                      <strong>{rule.name}</strong>
                      <i className="fb-cat-icon" style={{ background: category?.color ?? "#0d7a65" }}><Icon size={14} /></i>
                    </div>
                    <small>{monthStart.toLocaleDateString(locale === "ar" ? "ar-OM" : "en-GB")} — {new Date(now.getFullYear(), now.getMonth() + 1, 0).toLocaleDateString(locale === "ar" ? "ar-OM" : "en-GB")} · {pct}%</small>
                    <div className="fb-debt-progress"><span style={{ width: `${pct}%`, background: "var(--wz-income)" }} /></div>
                    <div className="wz-summary-row">
                      <WzMoney minor={0} currency={currency} locale={locale} tone="muted" />
                      <WzMoney minor={rule.paid_minor} currency={currency} locale={locale} />
                      <WzMoney minor={limit} currency={currency} locale={locale} tone="muted" />
                    </div>
                  </div>
                );
              }) : <p className="wz-home-note">{locale === "ar" ? "لا ميزانيات هذا الشهر." : "No budgets this month."}</p>}
            </WzCard>

            <WzCard>
              <div className="wz-home-card-head">
                <h3>{locale === "ar" ? "معاملات" : "Transactions"}</h3>
                <button type="button" className="text-link" onClick={() => onView("transactions")}>↗</button>
              </div>
              <FbLedgerRows rows={sortTransactionsNewest(data.transactions.filter(isListedTransaction)).slice(0, 5)} data={data} locale={locale} onChanged={onTxnChanged} />
            </WzCard>

            <WzCard>
              <h3>{locale === "ar" ? "صافي نقدي" : "Net cash"}</h3>
              <p className="wz-home-note">{monthTitle}</p>
              <table className="fb-cash-table wz-cash-table">
                <thead><tr><th /><th>{locale === "ar" ? "مصاريف" : "Expenses"}</th><th>{locale === "ar" ? "إيرادات" : "Income"}</th></tr></thead>
                <tbody>
                  <tr><td>{locale === "ar" ? "المعاملات" : "Count"}</td><td>{expenseCount}</td><td>{incomeCount}</td></tr>
                  <tr>
                    <td>{locale === "ar" ? "المتوسط (يوم)" : "Daily avg"}</td>
                    <td><WzMoney minor={Math.round(monthSpend / Math.max(1, daysSoFar))} currency={currency} locale={locale} tone="expense" /></td>
                    <td><WzMoney minor={Math.round(monthIncome / Math.max(1, daysSoFar))} currency={currency} locale={locale} tone="income" /></td>
                  </tr>
                  <tr>
                    <td>{locale === "ar" ? "المجموع" : "Total"}</td>
                    <td><WzMoney minor={monthSpend} currency={currency} locale={locale} tone="expense" /></td>
                    <td><WzMoney minor={monthIncome} currency={currency} locale={locale} tone="income" /></td>
                  </tr>
                </tbody>
              </table>
            </WzCard>
          </>
        )}
      </div>
    </div>
  );
}

function AccountLedger({ space, data, locale, onBack, onAdd, onTxnChanged, advanced }: {
  space: Space;
  data: DashboardData;
  locale: Locale;
  onBack: () => void;
  onAdd: () => void;
  onTxnChanged: WritePatch;
  advanced: ReactNode;
}) {
  const [monthOffset, setMonthOffset] = useState(0);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const cursor = new Date();
  cursor.setDate(1);
  cursor.setMonth(cursor.getMonth() + monthOffset);
  const monthKey = `${cursor.getFullYear()}-${String(cursor.getMonth() + 1).padStart(2, "0")}`;
  const monthLabel = cursor.toLocaleDateString(locale === "ar" ? "ar-OM" : "en-GB", { month: "long", year: "numeric" });
  const spend = monthSpendForSpace(data, space, monthKey);
  const income = monthIncomeForSpace(data, space, monthKey);
  const rows = useMemo(
    () => sortTransactionsNewest(
      data.transactions.filter((txn) => txn.space_id === space.id && isListedTransaction(txn) && String(txn.occurred_at).slice(0, 7) === monthKey)
    ),
    [data.transactions, space.id, monthKey],
  );

  if (showAdvanced) {
    return (
      <div className="dashboard-stack account-ledger">
        <div className="account-ledger-toolbar">
          <button type="button" className="secondary-button" onClick={() => setShowAdvanced(false)}>{locale === "ar" ? "← دفتر الحساب" : "← Account ledger"}</button>
        </div>
        {advanced}
      </div>
    );
  }

  const monthNet = income - spend;
  const endOfMonth = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 0);
  return (
    <div className="fb-txns-page account-ledger">
      <article className="fb-card fb-ledger-card fb-txns-list">
        <div className="fb-ledger-head">
          <button type="button" className="fb-ledger-more" onClick={onBack} aria-label={locale === "ar" ? "رجوع" : "Back"}>‹</button>
          <div className="fb-ledger-month">
            <button type="button" onClick={() => setMonthOffset((n) => n - 1)} aria-label="prev">‹</button>
            <strong>{nameOf(space, locale)} · {monthLabel}</strong>
            <button type="button" onClick={() => setMonthOffset((n) => n + 1)} aria-label="next">›</button>
          </div>
          <button type="button" className="primary-button compact" onClick={onAdd}><Plus size={14} /></button>
        </div>
        <div className="fb-ledger-total">
          <span>{locale === "ar" ? `معاملات: ${rows.length}` : `Transactions: ${rows.length}`}</span>
          <span>{locale === "ar" ? "رصيد" : "Balance"} ({fbTxnDate(endOfMonth.toISOString())}): <b className={space.balance_minor < 0 ? "amount-negative" : "amount-positive"}>{formatMoney(space.balance_minor, space.currency, locale)}</b></span>
          <span>{locale === "ar" ? "المدة" : "Period"}: <b className={monthNet < 0 ? "amount-negative" : "amount-positive"}>{formatMoney(monthNet, space.currency, locale)}</b></span>
        </div>
        <FbLedgerRows rows={rows} data={data} locale={locale} onChanged={onTxnChanged} />
        <button type="button" className="advanced-toggle" onClick={() => setShowAdvanced(true)}>
          {locale === "ar" ? "المزيد عن هذا الحساب" : "More about this account"}
        </button>
      </article>
    </div>
  );
}

function StatCard({ icon, label, value, trend, note, accent, positive = false, negative = false }: { icon: ReactNode; label: string; value: string; trend?: string; note: string; accent: string; positive?: boolean; negative?: boolean }) {
  return <article className="stat-card"><div className={`stat-icon ${accent}`}>{icon}</div><div className="stat-copy"><span>{label}</span><strong className={negative ? "amount-negative" : ""}>{value}</strong><small className={positive ? "positive" : ""}>{trend && <b>{trend}</b>} {note}</small></div></article>;
}

function WalletCard({ space, data, locale, onOpen }: { space: Space; data: DashboardData; locale: Locale; onOpen: () => void }) {
  const Icon = typeIcons[space.type] ?? WalletCards;
  const members = data.members.filter((member) => member.space_id === space.id && (member.status ?? "active") === "active").length;
  return (
    <button type="button" className={`fast-wallet-row accent-${space.accent}`} onClick={onOpen}>
      <span className="wallet-icon"><Icon size={18} /></span>
      <div className="fast-wallet-copy">
        <strong>{nameOf(space, locale)}</strong>
        <small>
          {typeLabels[locale][space.type as keyof typeof typeLabels.ar] ?? space.type}
          {space.type !== "personal" ? (locale === "ar" ? ` · ${members} أعضاء` : ` · ${members} members`) : ""}
        </small>
      </div>
      <b className={`fast-wallet-balance${space.balance_minor < 0 ? " amount-negative" : ""}`}>{formatMoney(space.balance_minor, space.currency, locale)}</b>
      <ArrowUpRight size={16} className="fast-wallet-chevron" />
    </button>
  );
}

function TransactionPager({ locale, page, pages, size, total, truncated, onPage, onSize }: { locale: Locale; page: number; pages: number; size: number; total: number; truncated?: boolean; onPage: (page: number) => void; onSize: (size: number) => void }) {
  if (total === 0) return null;
  return (
    <div className="txn-pager">
      <div className="txn-pager-sizes" role="group" aria-label={locale === "ar" ? "عدد العمليات المعروضة" : "Transactions per page"}>
        {TRANSACTION_PAGE_SIZES.map((count) => (
          <button type="button" key={count} className={size === count ? "active" : ""} onClick={() => onSize(count)}>
            {locale === "ar" ? `عرض ${count}` : `Show ${count}`}
          </button>
        ))}
      </div>
      {pages > 1 && (
        <div className="txn-pager-nav">
          <button type="button" disabled={page <= 1} onClick={() => onPage(page - 1)}>{locale === "ar" ? "السابق" : "Previous"}</button>
          <span>{locale === "ar" ? `صفحة ${page} من ${pages}` : `Page ${page} of ${pages}`}</span>
          <button type="button" disabled={page >= pages} onClick={() => onPage(page + 1)}>{locale === "ar" ? "التالي" : "Next"}</button>
        </div>
      )}
      {truncated && <small>{locale === "ar" ? "يُعرض أحدث 100 عملية فقط حتى لا يبطؤ النظام." : "Only the latest 100 transactions are loaded so the page stays fast."}</small>}
    </div>
  );
}

function txnBalanceDelta(kind: string, allocation: string, amountMinor: number) {
  if (allocation === "personal_reserve") return 0;
  if (kind === "transfer" && allocation === "holding") return -amountMinor;
  if (kind === "transfer" && allocation === "from_holding") return amountMinor;
  if (kind === "income" || kind === "contribution") return amountMinor;
  if (kind === "expense") return -amountMinor;
  return 0;
}

function dashboardDataKeys(patch: Partial<DashboardData> & { ok?: boolean; error?: string; revision?: string; notification?: unknown }) {
  return Object.keys(patch).filter((key) => key !== "ok" && key !== "error" && key !== "revision" && key !== "notification");
}

function patchAddedTransaction(
  data: DashboardData,
  input: {
    spaceId: string;
    kind: string;
    allocation: string;
    description: string;
    amountMinor: number;
    memberId?: string | null;
    occurredAt: string;
  },
): Partial<DashboardData> {
  const createdAt = new Date().toISOString();
  const tempId = `temp-${createdAt}-${Math.random().toString(36).slice(2, 8)}`;
  const delta = txnBalanceDelta(input.kind, input.allocation, input.amountMinor);
  const row: Transaction = {
    id: tempId,
    space_id: input.spaceId,
    member_id: input.memberId ?? null,
    kind: input.kind,
    allocation: input.allocation,
    amount_minor: input.amountMinor,
    description_ar: input.description,
    description_en: input.description,
    occurred_at: input.occurredAt,
    created_at: createdAt,
    status: "approved",
    seq_no: null,
  };
  return {
    transactions: [row, ...data.transactions],
    spaces: data.spaces.map((space) => (
      space.id === input.spaceId
        ? { ...space, balance_minor: Number(space.balance_minor) + delta }
        : space
    )),
  };
}

function patchAddedTripExpense(
  data: DashboardData,
  input: {
    spaceId: string;
    description: string;
    amountMinor: number;
    paidFrom: "common_fund" | "member" | "split";
    paidByMemberId?: string;
    paidByName: string;
    occurredAt: string;
  },
): Partial<DashboardData> {
  const createdAt = new Date().toISOString();
  const tempId = `temp-${createdAt}-${Math.random().toString(36).slice(2, 8)}`;
  const expense: TripExpense = {
    id: tempId,
    space_id: input.spaceId,
    paid_by_member_id: input.paidByMemberId ?? "",
    paid_by_name: input.paidByName,
    paid_from: input.paidFrom === "split" ? "member" : input.paidFrom,
    amount_minor: input.amountMinor,
    description: input.description,
    occurred_at: input.occurredAt,
    seq_no: null,
  };
  // Split fund/member legs are reconciled by the soft reload; only pure fund spends adjust cash here.
  const fundDelta = input.paidFrom === "common_fund" ? -input.amountMinor : 0;
  return {
    tripExpenses: [expense, ...(data.tripExpenses ?? [])],
    spaces: fundDelta
      ? data.spaces.map((space) => (
        space.id === input.spaceId
          ? { ...space, balance_minor: Number(space.balance_minor) + fundDelta }
          : space
      ))
      : data.spaces,
  };
}

function patchMemberPaidDelta(data: DashboardData, transaction: Transaction, sign: 1 | -1): Member[] {
  const memberId = transaction.member_id;
  if (!memberId || !["contribution", "income"].includes(transaction.kind)) return data.members;
  if (transaction.allocation === "personal_reserve") return data.members;
  const amount = Number(transaction.amount_minor) || 0;
  return data.members.map((member) => (
    member.id === memberId
      ? { ...member, paid_minor: Math.max(0, Number(member.paid_minor ?? 0) + sign * amount) }
      : member
  ));
}

function patchVoidTransaction(data: DashboardData, transaction: Transaction): Partial<DashboardData> {
  const delta = txnBalanceDelta(transaction.kind, transaction.allocation, Number(transaction.amount_minor));
  return {
    transactions: data.transactions.map((row) => (row.id === transaction.id ? { ...row, status: "voided" } : row)),
    members: patchMemberPaidDelta(data, transaction, -1),
    spaces: data.spaces.map((space) => (
      space.id === transaction.space_id
        ? { ...space, balance_minor: Number(space.balance_minor) - delta }
        : space
    )),
  };
}

function patchRestoreTransaction(data: DashboardData, transaction: Transaction): Partial<DashboardData> {
  const delta = txnBalanceDelta(transaction.kind, transaction.allocation, Number(transaction.amount_minor));
  return {
    transactions: data.transactions.map((row) => (row.id === transaction.id ? { ...row, status: "approved" } : row)),
    members: patchMemberPaidDelta(data, transaction, 1),
    spaces: data.spaces.map((space) => (
      space.id === transaction.space_id
        ? { ...space, balance_minor: Number(space.balance_minor) + delta }
        : space
    )),
  };
}

function patchAddedMember(data: DashboardData, input: {
  memberId: string;
  spaceId: string;
  displayName: string;
  email?: string;
  phone?: string;
  role: string;
  dueMinor: number;
}): Partial<DashboardData> {
  const createdAt = new Date().toISOString();
  const member: Member = {
    id: input.memberId,
    space_id: input.spaceId,
    display_name: input.displayName,
    email: input.email || null,
    phone: input.phone || null,
    role: input.role,
    status: "active",
    due_minor: input.dueMinor,
    paid_minor: 0,
    extra_minor: 0,
    addon_minor: 0,
    avatar: "#0f766e",
    joined_at: createdAt,
  };
  return {
    members: [...data.members, member],
    spaces: data.spaces.map((space) => (
      space.id === input.spaceId
        ? { ...space, goal_minor: Number(space.goal_minor ?? 0) + input.dueMinor }
        : space
    )),
  };
}

function patchUpdatedTransaction(
  data: DashboardData,
  transaction: Transaction,
  next: {
    amountMinor: number;
    kind: string;
    allocation: string;
    memberId: string | null;
    description: string;
    occurredAt: string;
  },
): Partial<DashboardData> {
  const oldDelta = txnBalanceDelta(transaction.kind, transaction.allocation, Number(transaction.amount_minor));
  const newDelta = txnBalanceDelta(next.kind, next.allocation, next.amountMinor);
  return {
    transactions: data.transactions.map((row) => (
      row.id === transaction.id
        ? {
          ...row,
          amount_minor: next.amountMinor,
          kind: next.kind,
          allocation: next.allocation,
          member_id: next.memberId,
          description_ar: next.description,
          description_en: next.description,
          occurred_at: next.occurredAt,
          edit_count: Number(row.edit_count ?? 0) + 1,
          modified_at: new Date().toISOString(),
        }
        : row
    )),
    spaces: data.spaces.map((space) => (
      space.id === transaction.space_id
        ? { ...space, balance_minor: Number(space.balance_minor) - oldDelta + newDelta }
        : space
    )),
  };
}

/** Latest entry first: entry order (which drives the per-wallet #number), not the back-datable transaction date. */
function sortTransactionsNewest(rows: Transaction[]) {
  const entered = (row: Transaction) => String(row.created_at || row.occurred_at || "");
  return [...rows].sort((a, b) => entered(b).localeCompare(entered(a))
    || (a.space_id === b.space_id ? Number(b.seq_no ?? 0) - Number(a.seq_no ?? 0) : 0)
    || b.id.localeCompare(a.id));
}

function EntryNo({ seq }: { seq?: number | null }) {
  return seq ? <span className="entry-no">#{seq}</span> : null;
}

function matchesEntryNo(seq: number | null | undefined, query: string) {
  const q = query.trim().replace(/^#/, "").replace(/[٠-٩]/g, (digit) => String("٠١٢٣٤٥٦٧٨٩".indexOf(digit)));
  return Boolean(seq) && /^\d+$/.test(q) && Number(q) === Number(seq);
}

function RecentTransactions({ data, locale, onView, onChanged }: { data: DashboardData; locale: Locale; onView: () => void; onChanged: WritePatch }) {
  const t = copy[locale];
  const [editing, setEditing] = useState<Transaction | null>(null);
  const [working, setWorking] = useState(false);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(5);
  const paged = useMemo(() => pageTransactions(sortTransactionsNewest(data.transactions.filter(isListedTransaction)), page, pageSize), [data.transactions, page, pageSize]);
  const voidTxn = async (transaction: Transaction) => {
    if (working) return;
    if (!window.confirm(locale === "ar" ? "إلغاء هذه العملية؟ تبقى في السجل بحالة ملغاة ويُعكس أثرها على الرصيد." : "Void this transaction? It stays in the ledger as voided and its balance effect is reversed.")) return;
    setWorking(true);
    onChanged(patchVoidTransaction(data, transaction), { sync: "soft" });
    try {
      const response = await apiFetch("/api/dashboard", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "voidTransaction", idempotencyKey: crypto.randomUUID(), transactionId: transaction.id }) });
      const result = await response.json() as Partial<DashboardData> & { error?: string };
      if (!response.ok) {
        window.alert(dashboardError(result.error ?? "VOID_FAILED", locale));
        onChanged({}, { sync: "force" });
      }
    } catch {
      window.alert(dashboardError("VOID_FAILED", locale));
      onChanged({}, { sync: "force" });
    } finally {
      setWorking(false);
    }
  };
  const restoreTxn = async (transaction: Transaction) => {
    if (working) return;
    if (!window.confirm(locale === "ar" ? "استعادة هذه العملية؟ تُعاد معتمدة ويُطبَّق أثرها على الرصيد والمدفوع." : "Restore this transaction? It becomes posted again and its balance effect is reapplied.")) return;
    setWorking(true);
    onChanged(patchRestoreTransaction(data, transaction), { sync: "soft" });
    try {
      const response = await apiFetch("/api/dashboard", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "restoreTransaction", idempotencyKey: crypto.randomUUID(), transactionId: transaction.id }) });
      const result = await response.json() as Partial<DashboardData> & { error?: string };
      if (!response.ok) {
        window.alert(dashboardError(result.error ?? "RESTORE_FAILED", locale));
        onChanged({}, { sync: "force" });
      }
    } catch {
      window.alert(dashboardError("RESTORE_FAILED", locale));
      onChanged({}, { sync: "force" });
    } finally {
      setWorking(false);
    }
  };
  return <FoldWrap id="overview:recent" label={locale === "ar" ? "طي أحدث العمليات" : "Fold recent"}>
    <article className="panel list-panel"><div className="panel-heading"><h2>{t.recent}</h2><button className="text-button" onClick={onView}>{t.viewAll}<ArrowUpRight size={15} /></button></div>
    <div className="transaction-list">{paged.rows.length ? paged.rows.map((transaction) => <TransactionRow key={transaction.id} transaction={transaction} data={data} locale={locale} onEdit={setEditing} onVoid={(txn) => void voidTxn(txn)} onRestore={(txn) => void restoreTxn(txn)} />) : <Empty locale={locale} />}</div>
    <TransactionPager locale={locale} page={paged.page} pages={paged.pages} size={paged.size} total={paged.total} truncated={paged.truncated} onPage={setPage} onSize={(next) => { setPageSize(next); setPage(1); }} />
    {editing && <EditTransactionModal data={data} locale={locale} transaction={editing} onClose={() => setEditing(null)} onSaved={(next) => { onChanged(next); setEditing(null); }} />}
  </article></FoldWrap>;
}

function TransactionRow({ transaction, data, locale, onEdit, onVoid, onRestore }: { transaction: Transaction; data: DashboardData; locale: Locale; onEdit?: (txn: Transaction) => void; onVoid?: (txn: Transaction) => void; onRestore?: (txn: Transaction) => void }) {
  const positive = ["income", "contribution"].includes(transaction.kind);
  const Icon = transaction.kind === "expense" ? ArrowUpRight : transaction.kind === "reimbursement" ? HandCoins : ArrowDownLeft;
  const space = data.spaces.find((item) => item.id === transaction.space_id);
  const member = data.members.find((item) => item.id === transaction.member_id);
  const locked = isPeriodLocked((data.periods ?? []).filter((period) => period.space_id === transaction.space_id), transaction.occurred_at);
  const edited = transactionWasEdited(transaction);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [sendOpen, setSendOpen] = useState(false);
  const [statementEmailOpen, setStatementEmailOpen] = useState(false);
  const features = planFeaturesOf(data);
  const canEmail = planHasFeature(features, "email");
  const canWhatsapp = planHasFeature(features, "whatsapp");
  const canSend = canEmail || canWhatsapp;
  const isGroupSpace = space && ["household", "trip", "society", "group"].includes(space.type);
  const spaceMembers = isGroupSpace ? data.members.filter((item) => item.space_id === space.id && item.status !== "inactive") : [];
  const allowEdit = Boolean(onEdit && space && canActorTxnAction(data, space, "edit", transaction));
  const allowVoid = Boolean(onVoid && space && canActorTxnAction(data, space, "delete", transaction));
  const allowRestore = Boolean(onRestore && space && canActorTxnAction(data, space, "delete", transaction) && transaction.status === "voided");
  const openSend = () => {
    if (!canSend) { goToPricing(); return; }
    if (!member) {
      window.alert(locale === "ar" ? "اربط العملية بعضو مسجّل لإرسال الإيصال." : "Link the transaction to a member to send the receipt.");
      return;
    }
    setSendOpen(true);
  };
  const openStatementEmail = () => {
    if (!canEmail) { goToPricing(); return; }
    setStatementEmailOpen(true);
  };
  return <div className={`transaction-row is-${transaction.kind}${isLiveTransaction(transaction) ? "" : " is-inactive"}`}>
    <div className={`transaction-icon ${transaction.kind}`}><Icon size={17} /></div>
    <div className="transaction-main">
      <strong><EntryNo seq={transaction.seq_no} />{transactionName(transaction, locale)}{edited ? <em className="txn-edited-badge">{locale === "ar" ? "معدّلة" : "Edited"}</em> : null}</strong>
      <span>{space ? nameOf(space, locale) : "—"}{member ? ` · ${member.display_name}` : ""} · {new Intl.DateTimeFormat(locale === "ar" ? "ar-OM" : "en-GB", { day: "numeric", month: "short" }).format(new Date(transaction.occurred_at))} · {transactionStatusLabel(transaction.status, locale)}{edited && transaction.edit_count ? (locale === "ar" ? ` · ${transaction.edit_count} تعديل` : ` · ${transaction.edit_count} edit${Number(transaction.edit_count) === 1 ? "" : "s"}`) : ""}{locked ? (locale === "ar" ? " · الفترة مغلقة" : " · period closed") : ""}</span>
    </div>
    <strong className={positive ? "amount-positive" : "amount-negative"}>{positive ? `+${formatMoney(transaction.amount_minor, space?.currency ?? "OMR", locale)}` : formatMoney(-Math.abs(transaction.amount_minor), space?.currency ?? "OMR", locale)}</strong>
    <div className="transaction-actions">
      <button type="button" title={locale === "ar" ? "إيصال" : "Receipt"} onClick={() => openTransactionReceipt(transaction, data, locale)}><Printer size={15} /></button>
      {isGroupSpace && (
        <button type="button" className={canEmail ? "" : "is-plan-locked"} title={locale === "ar" ? "إرسال كشف للأعضاء" : "Email statements to members"} onClick={openStatementEmail}>
          <Mail size={15} />{canEmail ? null : <PlanLockBadge locale={locale} />}
        </button>
      )}
      <button type="button" className={canSend ? "" : "is-plan-locked"} title={locale === "ar" ? "إرسال إيصال" : "Send receipt"} onClick={openSend}><MessageCircle size={15} />{canSend ? null : <PlanLockBadge locale={locale} />}</button>
      {edited && <button type="button" title={locale === "ar" ? "سجل التعديلات" : "Edit history"} onClick={() => setHistoryOpen(true)}><History size={15} /></button>}
      {allowEdit && !locked && isLiveTransaction(transaction) && <button type="button" title={locale === "ar" ? "تعديل" : "Edit"} onClick={() => onEdit?.(transaction)}><Pencil size={15} /></button>}
      {allowVoid && !locked && isLiveTransaction(transaction) && <button type="button" className="danger" title={locale === "ar" ? "إلغاء" : "Void"} onClick={() => onVoid?.(transaction)}><Trash2 size={15} /></button>}
      {allowRestore && !locked && <button type="button" title={locale === "ar" ? "استعادة المعاملة" : "Restore transaction"} onClick={() => onRestore?.(transaction)}><RotateCcw size={15} /></button>}
    </div>
    {historyOpen && <TransactionHistoryModal data={data} locale={locale} transaction={transaction} onClose={() => setHistoryOpen(false)} />}
    {sendOpen && member && (
      <ReceiptChannelModal
        member={{
          id: member.id,
          space_id: member.space_id,
          display_name: member.display_name,
          email: member.email ?? null,
          phone: member.phone ?? null,
          role: member.role,
          due_minor: Number(member.due_minor ?? 0),
          paid_minor: Number(member.paid_minor ?? 0),
          extra_minor: Number(member.extra_minor ?? 0),
          avatar: member.avatar,
        }}
        locale={locale}
        transactionId={transaction.id}
        canEmail={canEmail}
        canWhatsapp={canWhatsapp}
        onClose={() => setSendOpen(false)}
        onDone={(message) => {
          setSendOpen(false);
          window.alert(message);
        }}
      />
    )}
    {statementEmailOpen && space && (
      <MemberStatementEmailModal
        spaceId={space.id}
        spaceName={nameOf(space, locale)}
        locale={locale}
        transactionId={transaction.id}
        memberCount={spaceMembers.length}
        canEmail={canEmail}
        onClose={() => setStatementEmailOpen(false)}
        onDone={(message) => {
          setStatementEmailOpen(false);
          window.alert(message);
        }}
      />
    )}
  </div>;
}

function Obligations({ data, locale, onView }: { data: DashboardData; locale: Locale; onView: (view: ViewId) => void }) {
  const t = copy[locale];
  const rows = data.plans
    .map((plan) => {
      const space = data.spaces.find((item) => item.id === String(plan.space_id));
      if (!space) return null;
      const dueDay = Number(plan.due_day ?? 1);
      const amount = Number(plan.amount_minor ?? 0);
      if (amount <= 0) return null;
      const view = space.type === "group" ? "groups" : (space.type as ViewId);
      return { space, dueDay, amount, view };
    })
    .filter(Boolean) as Array<{ space: Space; dueDay: number; amount: number; view: ViewId }>;

  return (
    <FoldWrap id="overview:obligations" label={locale === "ar" ? "طي الالتزامات" : "Fold obligations"}>
    <article className="panel obligation-panel">
      <div className="panel-heading"><h2>{t.obligations}</h2><CalendarDays size={18} /></div>
      {rows.length ? rows.map((row) => (
        <button className="obligation-row" key={row.space.id} onClick={() => onView(row.view)}>
          <div className={`obligation-date${row.space.type === "society" ? " purple" : ""}`}><b>{row.dueDay}</b><span>{locale === "ar" ? "كل شهر" : "MONTHLY"}</span></div>
          <div><strong>{nameOf(row.space, locale)}</strong><span>{t.monthlyContribution}</span></div>
          <b>{formatMoney(row.amount, row.space.currency, locale)}</b>
        </button>
      )) : (
        <div className="empty-state"><CalendarDays size={20} /><span>{locale === "ar" ? "لا التزامات قادمة حتى تضيف خطط مساهمة." : "No upcoming obligations until contribution plans exist."}</span></div>
      )}
    </article>
    </FoldWrap>
  );
}

function SpaceDetail({ space, data, locale, onAdd, onInvite, onImportPack, onEditWallet, onArchiveWallet, onToggleArchived, showArchived, onAddWallet, addWalletLabel, canCreateWallet, onTripExpense, onEditExpense, onCircleOrder, onClonePeriod, onClosePeriod, onReopenPeriod, onSettle, onCompleteTurn, onTxnChanged, onOpenMember }: { space: Space; data: DashboardData; locale: Locale; onAdd: () => void; onInvite: () => void; onImportPack?: () => void; onEditWallet: () => void; onArchiveWallet: () => void; onToggleArchived?: () => void; showArchived?: boolean; onAddWallet?: () => void; addWalletLabel?: string; canCreateWallet?: boolean; onTripExpense: () => void; onEditExpense: (expenseId: string) => void; onCircleOrder: () => void; onClonePeriod: () => void; onClosePeriod: () => void; onReopenPeriod: (periodId: string) => void; onSettle: (settlementId: string) => void; onCompleteTurn: (turnId: string) => void; onTxnChanged: WritePatch; onOpenMember: (memberId: string, focus?: MemberLedgerFocus) => void }) {
  const t = copy[locale];
  const members = data.members.filter((member) => member.space_id === space.id);
  const tripUsesFundCash = space.type === "trip" && (
    members.some((item) => Number(item.paid_minor) > 0)
    || tripWalletUsesFundCash({
      spaceId: space.id,
      expenses: data.tripExpenses,
      membersPaidMinor: members.map((item) => item.paid_minor),
    })
  );
  const transactions = data.transactions.filter((transaction) => transaction.space_id === space.id);
  const goal = spaceGoalMinor(space, data);
  const nextCircleTurn = data.circleTurns.find((turn) => turn.space_id === space.id && turn.status === "scheduled");
  const paidTotal = members.reduce((sum, member) => sum + (
    space.type === "trip"
      ? (tripUsesFundCash
        ? Number(member.paid_minor) || 0
        : memberTripPaidMinor(member.id, space.id, member.paid_minor, data.settlements, {
          expenses: data.tripExpenses,
          splits: data.expenseSplits,
          membersPaidMinor: members.map((item) => item.paid_minor),
        }))
      : member.paid_minor
  ), 0);
  const goalCollected = space.type === "personal" ? Math.max(0, space.balance_minor) : paidTotal;
  const progress = goal ? Math.max(0, Math.min(100, Math.round((goalCollected / goal) * 100))) : 0;
  const liveTransactions = transactions.filter((txn) => isLiveTransaction(txn) && !isPeerSettlementTransfer(txn));
  const holdingsActive = (data.spaceHoldings ?? []).filter((row) => row.space_id === space.id && (row.status ?? "active") === "active");
  const holdingsMinor = holdingsActive.reduce((sum, row) => sum + Number(row.amount_minor || 0), 0);
  const spentTotal = spacePostedSpendMinor({
    spaceType: space.type,
    spaceId: space.id,
    postedExpenseMinor: space.posted_expense_minor,
    transactions: liveTransactions,
    tripExpenses: data.tripExpenses,
  });
  const incomeTotal = typeof space.posted_income_minor === "number"
    ? space.posted_income_minor
    : liveTransactions.filter((txn) => ["income", "contribution"].includes(txn.kind)).reduce((sum, txn) => sum + txn.amount_minor, 0);
  const remainingTotal = space.type === "trip"
    ? space.balance_minor
    : ["society", "group"].includes(space.type)
      ? space.balance_minor + holdingsMinor
      : incomeTotal - spentTotal;
  const closedBudgets = (data.periods ?? []).filter((period) => period.space_id === space.id && period.status === "closed").length;
  const pendingSettlements = data.settlements.filter((item) => item.space_id === space.id && item.status === "pending").length;
  const currentPeriod = (data.periods ?? []).filter((period) => period.space_id === space.id).sort((a, b) => new Date(b.starts_at).getTime() - new Date(a.starts_at).getTime())[0];
  const dateLocale = locale === "ar" ? "ar-OM" : "en-GB";
  const formatDay = (value?: string | null) => {
    if (!value) return "—";
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? "—" : date.toLocaleDateString(dateLocale);
  };
  const periodLabel = !currentPeriod
    ? (locale === "ar" ? "لا فترة" : "None")
    : currentPeriod.status === "closed"
      ? (locale === "ar" ? "مغلقة" : "Closed")
      : currentPeriod.status === "reopened"
        ? (locale === "ar" ? "مفتوحة للتعديل" : "Reopened")
        : (locale === "ar" ? "مفتوحة" : "Open");
  const myRole = myRoleInSpace(data, space);
  const canAddTxn = canActorTxnAction(data, space, "add");
  const canManageRoles = ["owner", "manager"].includes(myRole);
  type SpaceTab = "summary" | "members" | "activity" | "more";
  const [spaceTab, setSpaceTab] = useState<SpaceTab>(space.type === "personal" ? "summary" : "summary");
  const showTabs = space.type !== "personal";
  const tabs: Array<{ id: SpaceTab; ar: string; en: string }> = [
    { id: "summary", ar: "ملخص", en: "Summary" },
    { id: "members", ar: "أعضاء", en: "Members" },
    { id: "activity", ar: "عمليات", en: "Activity" },
    { id: "more", ar: "المزيد", en: "More" },
  ];
  const activeMemberCount = members.filter((member) => (member.status ?? "active") === "active").length;
  return <div className="dashboard-stack fast-space">
    <div className="space-toolbar slim">
      {["trip", "society", "group"].includes(space.type) && canManageRoles ? <button type="button" onClick={onInvite}><UserPlus size={16} />{t.invite}</button> : null}
      <SpaceOverflowMenu
        locale={locale}
        items={[
          ...(canAddTxn ? [{ id: "add-txn", label: t.add, icon: <Plus size={16} />, onClick: onAdd }] : []),
          ...(["household", "trip", "society", "group"].includes(space.type) ? [{ id: "group-expense", label: locale === "ar" ? "مصروف جماعي" : "Group expense", icon: <Plus size={16} />, onClick: onTripExpense }] : []),
          ...(onImportPack && canManageRoles ? [{ id: "import-pack", label: locale === "ar" ? "استيراد حزمة" : "Import pack", icon: <Upload size={16} />, onClick: onImportPack }] : []),
          ...(onToggleArchived ? [{ id: "archived", label: showArchived ? (locale === "ar" ? "إخفاء المؤرشف" : "Hide archived") : (locale === "ar" ? "عرض المؤرشف" : "Show archived"), icon: <Archive size={16} />, onClick: onToggleArchived }] : []),
          ...(onAddWallet ? [{ id: "add-wallet", label: addWalletLabel ?? (locale === "ar" ? "إضافة محفظة" : "Add wallet"), icon: canCreateWallet === false ? <Lock size={16} /> : <Plus size={16} />, onClick: onAddWallet, locked: canCreateWallet === false }] : []),
          { id: "setup", label: locale === "ar" ? "ضبط المحفظة" : "Wallet setup", icon: <Pencil size={16} />, onClick: onEditWallet },
          { id: "archive", label: (space.status ?? "active") === "archived" ? (locale === "ar" ? "استعادة" : "Restore") : (locale === "ar" ? "أرشفة" : "Archive"), icon: <Archive size={16} />, onClick: onArchiveWallet },
        ]}
      />
    </div>
    {showTabs ? (
      <nav className="space-tabs" aria-label={locale === "ar" ? "أقسام المحفظة" : "Wallet sections"}>
        {tabs.map((tab) => (
          <button key={tab.id} type="button" className={spaceTab === tab.id ? "active" : ""} onClick={() => setSpaceTab(tab.id)}>
            {locale === "ar" ? tab.ar : tab.en}
            {tab.id === "members" && members.length ? ` · ${activeMemberCount}` : ""}
            {tab.id === "activity" && pendingSettlements ? ` · ${pendingSettlements}` : ""}
          </button>
        ))}
      </nav>
    ) : null}
    {(!showTabs || spaceTab === "summary") ? <div className="space-tab-panel">
      <section className={`fast-balance-hero accent-${space.accent}`}>
        <span className="space-hero-kicker">{typeLabels[locale][space.type as keyof typeof typeLabels.ar]}{(space.status ?? "active") === "archived" ? (locale === "ar" ? " · مؤرشفة" : " · archived") : ""}</span>
        <h2>{nameOf(space, locale)}</h2>
        <strong className={`fast-balance-value${space.balance_minor < 0 ? " amount-negative" : ""}`}>{formatMoney(space.balance_minor, space.currency, locale)}</strong>
        <div className="fast-metric-row">
          <div><small>{space.type === "personal" ? (locale === "ar" ? "دخل" : "Income") : (locale === "ar" ? "مدفوع" : "Paid")}</small><b>{formatMoney(space.type === "personal" ? incomeTotal : paidTotal, space.currency, locale)}</b></div>
          <div><small>{locale === "ar" ? "مصروف" : "Spend"}</small><b className={spentTotal ? "amount-negative" : ""}>{formatMoney(spentTotal, space.currency, locale)}</b></div>
          <div><small>{locale === "ar" ? "متبقي" : "Left"}</small><b className={remainingTotal < 0 ? "amount-negative" : ""}>{formatMoney(remainingTotal, space.currency, locale)}</b></div>
        </div>
        {goal > 0 && space.type !== "personal" ? (
          <div className="fast-goal-mini">
            <div className="progress-track"><span style={{ width: `${progress}%` }} /></div>
            <small>{progress}% · {formatMoney(goalCollected, space.currency, locale)} / {formatMoney(goal, space.currency, locale)}</small>
          </div>
        ) : null}
    </section>
      {space.type === "personal" && (
        <PersonalWalletPanel
          spaceId={space.id}
          locale={locale}
          accounts={data.personalAccounts ?? []}
          rules={data.personalRules ?? []}
          occurrences={data.personalOccurrences ?? []}
          transactions={data.transactions}
          spaces={data.spaces}
          spaceLinks={data.spaceLinks ?? []}
          spaceBankLinks={data.spaceBankLinks ?? []}
          members={data.members}
          issuerName={data.user.displayName}
          activity={<SpaceTransactionsPanel space={space} data={data} locale={locale} onAdd={onAdd} onTxnChanged={onTxnChanged} />}
          onChanged={(next) => onTxnChanged(next as Partial<DashboardData>)}
        />
      )}
      {showTabs && activeMemberCount > 0 ? (
        <div className="fast-summary-peek">
          <div className="section-title compact">
            <h3>{locale === "ar" ? "الأعضاء" : "Members"}</h3>
            <button type="button" className="secondary-button compact" onClick={() => setSpaceTab("members")}>{locale === "ar" ? "الكل" : "All"}</button>
          </div>
          <MembersTable members={members.slice(0, 6)} locale={locale} currency={space.currency} data={data} spaceId={space.id} tripUsesFundCash={tripUsesFundCash} preferCards onOpenMember={onOpenMember} onChanged={onTxnChanged} />
        </div>
      ) : null}
    </div> : null}
    {showTabs && spaceTab === "members" ? <div className="space-tab-panel">
      {members.length > 0 && space.type !== "personal" && <MembersTable members={members} locale={locale} currency={space.currency} data={data} spaceId={space.id} tripUsesFundCash={tripUsesFundCash} preferCards onOpenMember={onOpenMember} onChanged={onTxnChanged} />}
      {!members.length ? <article className="panel"><div className="empty-state"><Users size={22} /><span>{locale === "ar" ? "لا أعضاء بعد. ادعُ عضواً للبدء." : "No members yet. Invite someone to start."}</span><button type="button" className="primary-button" onClick={onInvite}><UserPlus size={16} />{t.invite}</button></div></article> : null}
    </div> : null}
    {showTabs && spaceTab === "activity" ? <div className="space-tab-panel">
      {["household", "trip", "society", "group"].includes(space.type) && (
        <article className="panel workflow-panel slim">
          <div className="panel-heading">
            <div>
              <span className="section-kicker"><Plane size={15} />{locale === "ar" ? "المصروفات والتسويات" : "Expenses & settlements"}</span>
              <h2>{locale === "ar" ? "السجل" : "Ledger"}</h2>
            </div>
            <button className="primary-button" onClick={onTripExpense}><Plus size={15} />{locale === "ar" ? "مصروف جماعي" : "Group expense"}</button>
          </div>
          <TripExpenseList space={space} data={data} locale={locale} onEditExpense={onEditExpense} onTxnChanged={onTxnChanged} />
          <TripSettlementLedger space={space} data={data} locale={locale} members={members} onSettle={onSettle} onChanged={onTxnChanged} />
        </article>
      )}
      {space.type !== "personal" && <SpaceTransactionsPanel space={space} data={data} locale={locale} onAdd={onAdd} onTxnChanged={onTxnChanged} />}
    </div> : null}
    {showTabs && spaceTab === "more" ? <div className="space-tab-panel">
      <article className="panel">
        <div className="section-title-actions wrap">
          <StatementPrintMenu
            locale={locale}
            locked={!canPrintForSpace(data, space)}
            canShare={planHasFeature(planFeaturesOf(data), "whatsapp") && ["owner", "manager", "treasurer", "supervisor"].includes(myRole)}
            space={space}
            data={data}
          />
          <button type="button" className="secondary-button" onClick={onEditWallet}><Pencil size={15} />{locale === "ar" ? "ضبط المحفظة" : "Wallet setup"}</button>
          <button type="button" className="secondary-button" onClick={onArchiveWallet}><Archive size={15} />{(space.status ?? "active") === "archived" ? (locale === "ar" ? "استعادة" : "Restore") : (locale === "ar" ? "أرشفة" : "Archive")}</button>
          {["household", "trip", "society", "group"].includes(space.type) ? (
            <>
              <button type="button" className="secondary-button" onClick={() => { if (window.confirm(locale === "ar" ? "إعادة تقسيم كل المصروفات بالتساوي على الأعضاء الحاليين بمن فيهم الجدد؟" : "Re-split every expense equally across current members, including new ones?")) void apiFetch("/api/dashboard", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "resplitTripExpenses", idempotencyKey: crypto.randomUUID(), spaceId: space.id }) }).then(async (response) => { const result = await response.json() as Partial<DashboardData> & { error?: string }; if (!response.ok) throw new Error(result.error ?? "RESPLIT_FAILED"); onTxnChanged(result); }).catch((error: unknown) => window.alert(error instanceof Error ? error.message : "RESPLIT_FAILED")); }}><Users size={15} />{locale === "ar" ? "تقسيم الكل بالتساوي" : "Split all equally"}</button>
              <button type="button" className="secondary-button" onClick={() => { if (window.confirm(locale === "ar" ? "تصفية التسويات: جمع صافي كل عضو عبر كل المصروفات في تحويلات كبيرة (من عليه إلى من له) بدل تقسيم كل فاتورة على حدة؟ التحويلات التي وُسِمت تم التسوية تبقى كما هي." : "Net all trip balances into large person-to-person transfers instead of splitting each bill? Already marked-settled transfers stay.")) void apiFetch("/api/dashboard", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "netTripSettlements", idempotencyKey: crypto.randomUUID(), spaceId: space.id }) }).then(async (response) => { const result = await response.json() as Partial<DashboardData> & { error?: string }; if (!response.ok) throw new Error(result.error ?? "NET_SETTLEMENTS_FAILED"); onTxnChanged(result); }).catch((error: unknown) => window.alert(error instanceof Error ? error.message : "NET_SETTLEMENTS_FAILED")); }}><Scale size={15} />{locale === "ar" ? "تصفية التسويات" : "Net settlements"}</button>
            </>
          ) : null}
        </div>
        <p className="modal-note">{locale === "ar" ? `أُنشئت ${formatDay(space.created_at)} · بدأت ${formatDay(space.starts_at)} · الفترة ${periodLabel}${pendingSettlements ? ` · ${pendingSettlements} تسوية معلّقة` : ""}${closedBudgets ? ` · ${closedBudgets} إغلاق` : ""}` : `Created ${formatDay(space.created_at)} · started ${formatDay(space.starts_at)} · period ${periodLabel}${pendingSettlements ? ` · ${pendingSettlements} pending` : ""}${closedBudgets ? ` · ${closedBudgets} closures` : ""}`}</p>
      </article>
      {space.type !== "personal" && (() => {
        const flow = spaceMonthlyFlow(space, data);
        return <WalletForecastPanel locale={locale} currency={space.currency} spaceType={space.type} balanceMinor={space.balance_minor} monthlyInflowMinor={flow.inflow} monthlyOutflowMinor={flow.outflow} remainingInflowMinor={flow.remainingIn} remainingOutflowMinor={flow.remainingOut} foldId={`${space.id}:forecast`} />;
      })()}
      {space.type === "household" && (
        <HouseholdFamilyPanel
          spaceId={space.id}
          locale={locale}
          currency={space.currency}
          balanceMinor={space.balance_minor}
          incomeMinor={transactions.filter((txn) => ["income", "contribution"].includes(txn.kind)).reduce((sum, txn) => sum + txn.amount_minor, 0)}
          spendMinor={spentTotal}
          members={members}
          payout={(data.payoutAccounts ?? []).find((item) => item.space_id === space.id)}
          events={data.familyEvents ?? []}
          onChanged={(next) => onTxnChanged(next as Partial<DashboardData>)}
        />
      )}
      {["society", "group"].includes(space.type) && (
        <SpaceHoldingsPanel
          spaceId={space.id}
          currency={space.currency}
          cashMinor={space.balance_minor}
          holdings={data.spaceHoldings ?? []}
          locale={locale}
          canManage={canManageRoles}
          onChanged={() => onTxnChanged({})}
        />
      )}
      {["society", "group"].includes(space.type) && <FoldWrap id={`${space.id}:periods`} title={locale === "ar" ? "الفترة والأدوار" : "Period & turns"}><article className="panel workflow-panel"><div className="panel-heading"><div><span className="section-kicker"><Repeat2 size={15} />{locale === "ar" ? "الفترة المحاسبية والأدوار" : "Accounting period & turns"}</span><h2>{locale === "ar" ? "إغلاق الفترة أو فتح سنة جديدة" : "Close the period or open a new year"}</h2></div><div className="section-title-actions"><button type="button" className="secondary-button" onClick={onClosePeriod}>{locale === "ar" ? "إغلاق الفترة" : "Close period"}</button><button type="button" className="primary-button" onClick={onClonePeriod}>{locale === "ar" ? "فتح فترة جديدة / استنساخ" : "New period / clone"}</button><button className="primary-button" onClick={onCircleOrder}><Repeat2 size={15} />{locale === "ar" ? "إعداد الأدوار" : "Configure turns"}{planHasFeature(planFeaturesOf(data), "draws") ? null : <PlanLockBadge locale={locale} />}</button></div></div><p className="modal-note">{locale === "ar" ? "لا تُغلق الفترة حتى يسدّد كل الأعضاء ما عليهم من اشتراك وتسويات. بعد الإغلاق يمكن إعادة الفتح للتعديل مع تسجيل من فتح وما عُدّل." : "Do not close the period until every member has settled dues and pending shares. After closing you can reopen for corrections; who reopened and what changed are logged."}</p><div className="circle-order-list">{(data.periods ?? []).filter((period) => period.space_id === space.id).map((period) => {
      const statusLabel = period.status === "open" ? (locale === "ar" ? "مفتوحة" : "Open") : period.status === "reopened" ? (locale === "ar" ? "مفتوحة للتعديل" : "Reopened") : (locale === "ar" ? "مغلقة" : "Closed");
      const actor = period.status === "closed"
        ? (period.closed_by_name ? (locale === "ar" ? `أغلقها ${period.closed_by_name}` : `Closed by ${period.closed_by_name}`) : "")
        : period.status === "reopened" && period.reopened_by_name
          ? (locale === "ar" ? `فتحها ${period.reopened_by_name}` : `Reopened by ${period.reopened_by_name}`)
          : "";
      return <div key={period.id} className="period-row"><b>{statusLabel}</b><span>{period.label}{actor ? ` · ${actor}` : ""}</span><strong>{new Date(period.starts_at).toLocaleDateString(locale === "ar" ? "ar-OM" : "en-GB")}</strong>{period.status !== "open" && <button type="button" className="period-print" onClick={() => printAccountingPeriod(space, period, data, locale)}><Printer size={14} />{locale === "ar" ? "طباعة" : "Print"}</button>}{period.status === "closed" && <button type="button" className="period-reopen" onClick={() => onReopenPeriod(period.id)}><Unlock size={14} />{locale === "ar" ? "إعادة فتح" : "Reopen"}</button>}</div>;
    })}{data.circleTurns.filter((turn) => turn.space_id === space.id).map((turn) => <div key={turn.id}><b>{turn.turn_number}</b><span>{turn.display_name}</span><strong>{formatMoney(turn.amount_minor, space.currency, locale)}</strong><em>{turn.status}</em>{turn.status === "scheduled" && <button disabled={turn.id !== nextCircleTurn?.id} onClick={() => onCompleteTurn(turn.id)}>{locale === "ar" ? "صرف الدور" : "Pay turn"}</button>}</div>)}{!data.circleTurns.some((turn) => turn.space_id === space.id) && !(data.periods ?? []).some((period) => period.space_id === space.id) && <Empty locale={locale} />}</div>
      {(data.periodEvents ?? []).filter((event) => event.space_id === space.id).length > 0 && <div className="period-event-list"><h3>{locale === "ar" ? "سجل الفتح والتعديلات" : "Reopen and correction log"}</h3>{(data.periodEvents ?? []).filter((event) => event.space_id === space.id).slice(0, 40).map((event) => <p key={event.id}><strong>{event.actor_name || "—"}</strong><span>{new Date(event.created_at).toLocaleString(locale === "ar" ? "ar-OM" : "en-GB")}</span><em>{locale === "ar" ? (event.summary_ar || event.action) : (event.summary_en || event.action)}</em></p>)}</div>}
    </article></FoldWrap>}
    </div> : null}
  </div>;
}

function MembersView({ data, locale, onInvite, onOpenPerson, onSmartPay, onMerged }: { data: DashboardData; locale: Locale; onInvite: () => void; onOpenPerson: (memberId: string, focus?: MemberLedgerFocus, editContact?: boolean) => void; onSmartPay: (memberId: string) => void; onMerged: (message: string) => void }) {
  const societies = useMemo(
    () => data.spaces.filter((space) => space.type !== "personal"),
    [data.spaces],
  );
  const societiesSorted = useMemo(() => {
    const collator = new Intl.Collator(locale === "ar" ? "ar" : "en", { sensitivity: "base", numeric: true });
    return societies.slice().sort((a, b) => collator.compare(nameOf(a, locale), nameOf(b, locale)));
  }, [societies, locale]);
  const groupMembers = useMemo(
    () => data.members.filter((member) => societies.some((space) => space.id === member.space_id)),
    [data.members, societies],
  );
  const people = useMemo(() => Array.from(new Map(groupMembers.map((member) => {
    const key = personIdentityKey(member);
    return [key, groupMembers.filter((row) => personIdentityKey(row) === key)];
  })).values()), [groupMembers]);
  const t = copy[locale];
  const [query, setQuery] = useState("");
  const [spaceFilter, setSpaceFilter] = useState("");
  const [sort, setSort] = useState<"asIs" | "alphaAsc" | "alphaDesc" | "byAssociation">("byAssociation");
  const collator = useMemo(
    () => new Intl.Collator(locale === "ar" ? "ar" : "en", { sensitivity: "base", numeric: true }),
    [locale],
  );

  const spaceNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const space of societies) map.set(space.id, nameOf(space, locale));
    return map;
  }, [societies, locale]);

  const associationNamesFor = useCallback((records: Member[]) => (
    [...new Set(records.map((row) => spaceNameById.get(row.space_id) || row.space_id))]
  ), [spaceNameById]);

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    let rows = people.map((records) => {
      const scoped = spaceFilter
        ? records.filter((row) => row.space_id === spaceFilter)
        : records;
      return scoped.length ? scoped : null;
    }).filter((records): records is Member[] => Boolean(records));

    if (needle) {
      rows = rows.filter((records) => {
        const person = records[0];
        const hay = [
          person.display_name,
          person.email ?? "",
          person.phone ?? "",
          ...associationNamesFor(records),
        ].join(" ").toLowerCase();
        return hay.includes(needle);
      });
    }

    if (sort === "asIs") return rows;
    return rows.slice().sort((a, b) => {
      if (sort === "byAssociation") {
        const byAssoc = collator.compare(
          associationNamesFor(a).join(" · "),
          associationNamesFor(b).join(" · "),
        );
        if (byAssoc !== 0) return byAssoc;
      }
      const byName = collator.compare(a[0].display_name, b[0].display_name);
      return sort === "alphaDesc" ? -byName : byName;
    });
  }, [people, query, spaceFilter, sort, collator, associationNamesFor]);

  const filteredCount = visible.length;
  const selectedSociety = spaceFilter ? societies.find((space) => space.id === spaceFilter) : null;

  return (
    <div className="dashboard-stack fast-members-home">
      <div className="section-title">
        <div>
          <h2>{locale === "ar" ? "ديون وسلف" : "Debts & credits"} <span className="count-badge">{filteredCount}</span></h2>
          <p>{locale === "ar" ? "مثل ميزانية سريعة: دين / سلف · نسبة · متبقي · سداد" : "Fast Budget style: debt / credit · % · remaining · pay"}</p>
        </div>
        <div className="section-title-actions">
          <button className="primary-button" onClick={onInvite}><UserPlus size={17} />{t.invite}</button>
        </div>
      </div>
      <div className="section-title-actions roster-toolbar members-view-toolbar">
        <label className="search-field member-search">
          <Search size={16} />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={locale === "ar" ? "ابحث بالاسم أو الجمعية" : "Search name or association"}
          />
        </label>
        <label className="members-society-filter">
          <span className="sr-only">{locale === "ar" ? "الجمعية" : "Association"}</span>
          <select value={spaceFilter} onChange={(event) => setSpaceFilter(event.target.value)}>
            <option value="">{locale === "ar" ? "كل الجمعيات" : "All associations"}</option>
            {societiesSorted.map((space) => (
              <option key={space.id} value={space.id}>{nameOf(space, locale)}</option>
            ))}
          </select>
        </label>
      </div>
      <FoldWrap id="members:tools" title={locale === "ar" ? "أدوات متقدمة" : "Advanced tools"} defaultOpen={false}>
        <div className="section-title-actions wrap">
          <DuplicateMergePanel members={groupMembers} spaces={societies} locale={locale} onMerged={onMerged} />
          <button className="secondary-button" onClick={() => onSmartPay(groupMembers[0]?.id ?? "")}>
            <Sparkles size={16} />{locale === "ar" ? "المحاسب الذكي" : "Smart accountant"}
            {planHasFeature(planFeaturesOf(data), "smart_accountant") ? null : <PlanLockBadge locale={locale} />}
          </button>
          <label className="members-society-filter">
            <span className="sr-only">{locale === "ar" ? "الترتيب" : "Sort"}</span>
            <select value={sort} onChange={(event) => setSort(event.target.value as typeof sort)}>
              <option value="byAssociation">{locale === "ar" ? "فرز: الجمعية ثم الاسم" : "Sort: association then name"}</option>
              <option value="alphaAsc">{locale === "ar" ? "فرز: الاسم أ → ي" : "Sort: name A → Z"}</option>
              <option value="alphaDesc">{locale === "ar" ? "فرز: الاسم ي → أ" : "Sort: name Z → A"}</option>
              <option value="asIs">{locale === "ar" ? "ترتيب السجل" : "Ledger order"}</option>
            </select>
          </label>
        </div>
      </FoldWrap>
      {selectedSociety ? (
        <p className="modal-note members-filter-note">
          {locale === "ar"
            ? `أعضاء «${nameOf(selectedSociety, locale)}» فقط.`
            : `Members of “${nameOf(selectedSociety, locale)}” only.`}
        </p>
      ) : null}
      <div className="fb-debt-list">
        {visible.map((records) => {
          const person = records[0];
          const due = records.reduce((sum, row) => {
            const plan = data.plans.find((item) => String(item.space_id) === row.space_id);
            return sum + memberAccruedDueMinor(row, data.installments ?? [], plan);
          }, 0);
          const paid = records.reduce((sum, row) => sum + row.paid_minor, 0);
          const extra = records.reduce((sum, row) => sum + row.extra_minor + Number(row.addon_minor ?? 0), 0);
          const remaining = Math.max(0, due - paid);
          const credit = Math.max(0, paid + extra - due);
          const names = associationNamesFor(records);
          const assoc = names[0] || (locale === "ar" ? "محفظة" : "Wallet");
          const currency = societies.find((space) => space.id === person.space_id)?.currency ?? "OMR";
          const progress = due > 0 ? Math.min(100, Math.round((Math.min(paid, due) / due) * 100)) : (remaining === 0 && credit === 0 ? 100 : 0);
          const isCredit = credit > 0 && remaining === 0;
          const title = isCredit
            ? (locale === "ar" ? `سلف: أنت ➜ ${person.display_name}` : `Credit: you ➜ ${person.display_name}`)
            : remaining > 0
              ? (locale === "ar" ? `دين: ${person.display_name} ➜ أنت` : `Debt: ${person.display_name} ➜ you`)
              : (locale === "ar" ? `متعادل: ${person.display_name}` : `Settled: ${person.display_name}`);
          return (
            <article className="fb-debt-card" key={`${personIdentityKey(person)}:${spaceFilter || "all"}`}>
              <header>
                <strong>{title}</strong>
                <small>{assoc}{names.length > 1 ? ` · +${names.length - 1}` : ""}</small>
              </header>
              <div className="fb-debt-progress"><span style={{ width: `${progress}%` }} /></div>
              <div className="fb-debt-meta">
                <span>{progress}%</span>
                <b>{formatMoney(isCredit ? (credit || paid + extra) : (due || paid), currency, locale)}</b>
              </div>
              <p className={`fb-debt-remain${isCredit ? " is-credit" : remaining ? " is-debit" : ""}`}>
                {locale === "ar" ? "المبلغ المتبقي:" : "Remaining:"}{" "}
                <strong>{formatMoney(isCredit ? credit : remaining, currency, locale)}</strong>
              </p>
              <div className="fb-debt-actions">
                <button type="button" title={locale === "ar" ? "سداد" : "Pay"} onClick={() => onSmartPay(person.id)}><Plus size={16} /></button>
                <button type="button" title={locale === "ar" ? "عرض" : "View"} onClick={() => onOpenPerson(person.id, remaining ? "owes" : "credit")}><Search size={16} /></button>
                <button type="button" title={locale === "ar" ? "تعديل" : "Edit"} onClick={() => onOpenPerson(person.id, "all", true)}><Pencil size={16} /></button>
              </div>
            </article>
          );
        })}
        {!visible.length ? (
          <p className="modal-note" style={{ padding: "16px 4px" }}>
            {locale === "ar" ? "لا ديون أو سلف مطابقة." : "No matching debts or credits."}
          </p>
        ) : null}
      </div>
      {(() => {
        const totalRemain = visible.reduce((sum, records) => {
          const due = records.reduce((acc, row) => {
            const plan = data.plans.find((item) => String(item.space_id) === row.space_id);
            return acc + memberAccruedDueMinor(row, data.installments ?? [], plan);
          }, 0);
          const paid = records.reduce((acc, row) => acc + row.paid_minor, 0);
          const extra = records.reduce((acc, row) => acc + row.extra_minor + Number(row.addon_minor ?? 0), 0);
          const remaining = Math.max(0, due - paid);
          const credit = Math.max(0, paid + extra - due);
          return sum + credit - remaining;
        }, 0);
        const currency = societies[0]?.currency ?? "OMR";
        return (
          <p className="fb-debt-total">
            {locale === "ar" ? "المبلغ المتبقي (المجموع):" : "Remaining (total):"}{" "}
            <strong className={totalRemain < 0 ? "amount-negative" : totalRemain > 0 ? "amount-positive" : ""}>
              {formatMoney(totalRemain, currency, locale)}
            </strong>
          </p>
        );
      })()}
    </div>
  );
}

function MembersTable({ members, locale, currency, data, spaceId, tripUsesFundCash, preferCards = true, onWithdraw, onOpenMember, onChanged }: { members: Member[]; locale: Locale; currency: string; data?: DashboardData; spaceId?: string; tripUsesFundCash?: boolean; preferCards?: boolean; onWithdraw?: (memberId: string) => void; onOpenMember?: (memberId: string, focus?: MemberLedgerFocus) => void; onChanged?: (next: Partial<DashboardData>) => void }) {
  const t = copy[locale];
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<RosterSort>("asIs");
  const [layout, setLayout] = useState<"cards" | "table">(preferCards ? "cards" : "table");
  const [exportOpen, setExportOpen] = useState(false);
  const [resendingId, setResendingId] = useState<string | null>(null);
  const [lifecycleId, setLifecycleId] = useState<string | null>(null);
  const [menuOpenId, setMenuOpenId] = useState<string | null>(null);
  const [roleEditMember, setRoleEditMember] = useState<Member | null>(null);
  const [roleDraft, setRoleDraft] = useState("member");
  const [roleSaving, setRoleSaving] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const space = data && spaceId ? data.spaces.find((item) => item.id === spaceId) : undefined;
  const canManageMembers = Boolean(space && data && ["owner", "manager"].includes(myRoleInSpace(data, space)));
  const assignableRoles = ["manager", "supervisor", "treasurer", "member", "auditor", "viewer"] as const;
  const collator = useMemo(() => new Intl.Collator(locale === "ar" ? "ar" : "en", { sensitivity: "base", numeric: true }), [locale]);
  const visible = useMemo(() => {
    const needle = query.toLowerCase();
    const filtered = members.filter((member) => `${member.display_name} ${member.email ?? ""} ${member.phone ?? ""}`.toLowerCase().includes(needle));
    if (sort === "asIs") return filtered;
    const ordered = filtered.slice().sort((a, b) => collator.compare(a.display_name, b.display_name));
    return sort === "alphaDesc" ? ordered.reverse() : ordered;
  }, [members, query, sort, collator]);
  const rosterRows = useMemo(() => visible.map((member) => {
    const pos = memberPosition(member, data, spaceId);
    const spaceType = data?.spaces.find((item) => item.id === spaceId)?.type;
    const extraMinor = spaceType === "trip" && data && spaceId
      ? memberTripPocketMinor(member.id, spaceId, data.tripExpenses)
      : Number(member.addon_minor ?? 0);
    const usesFundCash = Boolean(tripUsesFundCash || (data && spaceId && tripWalletUsesFundCash({
      spaceId,
      expenses: data.tripExpenses,
      membersPaidMinor: members.map((item) => item.paid_minor),
    })));
    const paidMinor = spaceType === "trip" && data && spaceId
      ? (usesFundCash
        ? Number(member.paid_minor) || 0
        : memberTripPaidMinor(member.id, spaceId, member.paid_minor, data.settlements, {
          expenses: data.tripExpenses,
          splits: data.expenseSplits,
          membersPaidMinor: members.map((item) => item.paid_minor),
        }))
      : Number(member.paid_minor) || 0;
    const payments = (data?.transactions ?? [])
      .filter((txn) => txn.space_id === spaceId
        && txn.member_id === member.id
        && txn.kind === "contribution"
        && (txn.status ?? "approved") === "approved")
      .slice()
      .sort((a, b) => new Date(b.occurred_at).getTime() - new Date(a.occurred_at).getTime());
    const last = payments[0];
    const lastNote = last
      ? `${new Date(last.occurred_at).toLocaleDateString(locale === "ar" ? "ar-OM" : "en-GB")} · ${locale === "ar" ? last.description_ar : last.description_en}`
      : "";
    const arrearsNote = pos.debit > 0
      ? (locale === "ar" ? `متأخر ${formatMoney(pos.debit, currency, locale)}` : `Arrears ${formatMoney(pos.debit, currency, locale)}`)
      : "";
    return {
      id: member.id,
      display_name: member.display_name,
      goal_minor: personGoalMinor(member),
      paid_minor: paidMinor,
      extra_minor: extraMinor,
      owes_minor: pos.debit,
      credit_minor: pos.credit,
      status: member.status ?? "active",
      details: [lastNote, arrearsNote].filter(Boolean).join(" · "),
    };
  }), [visible, data, spaceId, tripUsesFundCash, members, locale, currency]);

  useEffect(() => {
    if (!menuOpenId) return;
    const onPointer = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) setMenuOpenId(null);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMenuOpenId(null);
    };
    document.addEventListener("mousedown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [menuOpenId]);

  const openRoleEditor = (member: Member) => {
    setMenuOpenId(null);
    setRoleEditMember(member);
    setRoleDraft(assignableRoles.includes(member.role as typeof assignableRoles[number]) ? member.role : "member");
  };

  const saveMemberRole = async () => {
    if (!roleEditMember || !data || roleSaving) return;
    setRoleSaving(true);
    try {
      const response = await apiFetch("/api/dashboard", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          action: "updateMemberRole",
          idempotencyKey: crypto.randomUUID(),
          memberId: roleEditMember.id,
          role: roleDraft,
        }),
      });
      const result = await response.json() as { error?: string; role?: string };
      if (!response.ok) {
        window.alert(
          result.error === "OWNER_MEMBER_LOCKED"
            ? (locale === "ar" ? "لا يمكن تغيير دور مالك المحفظة." : "Cannot change the wallet owner’s role.")
            : (locale === "ar" ? "تعذر تحديث دور العضو." : "Could not update member role."),
        );
        return;
      }
      const nextRole = result.role ?? roleDraft;
      onChanged?.({
        members: data.members.map((item) => item.id === roleEditMember.id ? { ...item, role: nextRole } : item),
      });
      setRoleEditMember(null);
    } catch {
      window.alert(locale === "ar" ? "تعذر تحديث دور العضو." : "Could not update member role.");
    } finally {
      setRoleSaving(false);
    }
  };

  const resendInvite = async (member: Member) => {
    setMenuOpenId(null);
    if (!member.email || member.user_id || resendingId) return;
    if ((member.status ?? "active") !== "active") return;
    setResendingId(member.id);
    try {
      const response = await apiFetch("/api/dashboard", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          action: "resendMemberInvite",
          idempotencyKey: crypto.randomUUID(),
          memberId: member.id,
        }),
      });
      const result = await response.json() as { error?: string; delivery?: string; nextEligibleAt?: string | null };
      if (response.status === 429 && result.error === "INVITE_RESEND_COOLDOWN") {
        const when = result.nextEligibleAt
          ? new Date(result.nextEligibleAt).toLocaleString(locale === "ar" ? "ar-OM" : "en-GB")
          : "";
        window.alert(
          locale === "ar"
            ? `يمكن إعادة إرسال الدعوة مرة كل 6 ساعات${when ? ` (متاح بعد ${when})` : ""}.`
            : `You can resend once every 6 hours${when ? ` (available after ${when})` : ""}.`,
        );
        return;
      }
      if (!response.ok) {
        window.alert(
          result.error === "INVITE_ALREADY_ACCEPTED"
            ? (locale === "ar" ? "الدعوة مقبولة مسبقاً." : "Invite already accepted.")
            : (locale === "ar" ? "تعذر إعادة إرسال الدعوة." : "Could not resend the invite."),
        );
        return;
      }
      window.alert(
        result.delivery === "sent"
          ? (locale === "ar" ? "أُرسلت الدعوة (بريد و/أو واتساب/SMS حسب الإعداد)." : "Invite sent (email and/or WhatsApp/SMS per config).")
          : result.delivery === "deferred"
            ? (locale === "ar" ? "سُجّلت الدعوة. فعّل البريد أو واتساب/SMS في الخادم ليصل الرابط تلقائياً." : "Invite saved. Configure email or WhatsApp/SMS on the server for automatic delivery.")
            : (locale === "ar" ? "أُعيدت جدولة الدعوة." : "Invite re-queued."),
      );
    } catch {
      window.alert(locale === "ar" ? "تعذر إعادة إرسال الدعوة." : "Could not resend the invite.");
    } finally {
      setResendingId(null);
    }
  };

  const runMemberLifecycle = async (member: Member, action: "archiveMember" | "removeMember" | "restoreMember") => {
    setMenuOpenId(null);
    if (lifecycleId) return;
    if (!canManageMembers) {
      window.alert(locale === "ar" ? "ليست لديك صلاحية إدارة الأعضاء." : "You cannot manage members.");
      return;
    }
    if (member.role === "owner") {
      window.alert(locale === "ar" ? "لا يمكن حذف أو أرشفة مالك المحفظة." : "Cannot remove or archive the wallet owner.");
      return;
    }
    if (action === "removeMember" && member.user_id) {
      window.alert(locale === "ar"
        ? "لا يُحذف العضو المرتبط بحساب — استخدم الأرشفة."
        : "Linked accounts cannot be deleted — archive instead.");
      return;
    }
    if (action === "restoreMember") {
      if (!window.confirm(locale === "ar" ? `استعادة ${member.display_name} للمحفظة؟` : `Restore ${member.display_name} to this wallet?`)) return;
    } else if (action === "archiveMember") {
      if (!window.confirm(locale === "ar"
        ? `إيقاف وأرشفة ${member.display_name}؟ لن تُحتسب عليه مستحقات مستقبلية، ويبقى سجل مساهماته.`
        : `Archive ${member.display_name}? Future dues stop; contribution history is kept.`)) return;
    } else {
      if (!window.confirm(locale === "ar"
        ? `حذف ${member.display_name} نهائياً؟ متاح فقط لمن بلا حساب مرتبط وبلا سجل مساهمات.`
        : `Permanently delete ${member.display_name}? Only unlinked members with no contribution history can be deleted.`)) return;
    }
    setLifecycleId(member.id);
    try {
      const response = await apiFetch("/api/dashboard", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          action,
          idempotencyKey: crypto.randomUUID(),
          memberId: member.id,
          mode: action === "removeMember" ? "remove" : undefined,
        }),
      });
      const result = await response.json() as Partial<DashboardData> & { error?: string; mode?: string };
      if (!response.ok) {
        window.alert(
          result.error === "OWNER_MEMBER_LOCKED"
            ? (locale === "ar" ? "لا يمكن تعديل مالك المحفظة." : "Cannot modify the wallet owner.")
            : result.error === "MEMBER_LINKED_ACCOUNT"
              ? (locale === "ar" ? "العضو مرتبط بحساب — استخدم الأرشفة." : "Member is linked to an account — use archive.")
              : result.error === "MEMBER_HAS_HISTORY"
                ? (locale === "ar" ? "للعضو سجل مساهمات — استخدم الأرشفة." : "Member has contribution history — use archive.")
                : (locale === "ar" ? "تعذر تنفيذ الإجراء على العضو." : "Could not update this member."),
        );
        return;
      }
      onChanged?.(result);
      window.alert(
        result.mode === "archived"
          ? (locale === "ar" ? "تمت أرشفة العضو وإيقاف المستحقات المستقبلية." : "Member archived; future dues stopped.")
          : result.mode === "removed"
            ? (locale === "ar" ? "تم حذف العضو من المحفظة." : "Member removed from the wallet.")
            : (locale === "ar" ? "تمت استعادة العضو." : "Member restored."),
      );
    } catch {
      window.alert(locale === "ar" ? "تعذر تنفيذ الإجراء على العضو." : "Could not update this member.");
    } finally {
      setLifecycleId(null);
    }
  };

  return (
    <article className="panel members-panel">
      <div className="panel-heading">
        <h2>{t.members} <span className="count-badge">{members.length}</span></h2>
        <MembersRosterToolbar
          locale={locale}
          query={query}
          onQuery={setQuery}
          sort={sort}
          onSort={setSort}
          onOpenExport={() => setExportOpen(true)}
        />
        <div className="members-layout-toggle" role="group" aria-label={locale === "ar" ? "عرض الأعضاء" : "Members layout"}>
          <button type="button" className={layout === "cards" ? "active" : ""} onClick={() => setLayout("cards")}>{locale === "ar" ? "بطاقات" : "Cards"}</button>
          <button type="button" className={layout === "table" ? "active" : ""} onClick={() => setLayout("table")}>{locale === "ar" ? "جدول" : "Table"}</button>
        </div>
      </div>
      {exportOpen ? (
        <MembersRosterExportModal
          locale={locale}
          spaceName={space ? nameOf(space, locale) : (locale === "ar" ? "الجمعية" : "Society")}
          spaceId={spaceId}
          currency={currency}
          issuerName={data?.user.displayName}
          rows={rosterRows}
          features={data?.entitlements?.features}
          initialSort={sort}
          onClose={() => setExportOpen(false)}
        />
      ) : null}
      {layout === "cards" ? (
        <div className="member-cards-grid">
          {visible.map((member) => {
            const pos = memberPosition(member, data, spaceId);
            const debit = pos.debit;
            const credit = pos.credit;
            const net = credit - debit;
            const isActive = (member.status ?? "active") === "active";
            return (
              <button
                type="button"
                key={member.id}
                className={`member-claim-card${!isActive ? " is-archived" : ""}`}
                onClick={() => onOpenMember?.(member.id, debit > 0 ? "owes" : credit > 0 ? "credit" : "all")}
              >
                <div className="member-name">
                  <i style={{ background: member.avatar }}>{member.display_name.slice(0, 1)}</i>
                  <div>
                    <strong>{member.display_name}</strong>
                    <span>
                      {!isActive
                        ? (locale === "ar" ? "مؤرشف" : "Archived")
                        : debit > 0
                          ? (locale === "ar" ? "عليه مطالبات" : "Owes")
                          : credit > 0
                            ? (locale === "ar" ? "له رصيد" : "Has credit")
                            : (locale === "ar" ? "مسوّى" : "Settled")}
                    </span>
                  </div>
                </div>
                <strong className={`claim-amount ${net > 0 ? "is-credit" : net < 0 ? "is-debit" : "is-zero"}`}>
                  {formatMoney(net === 0 ? 0 : net, currency, locale)}
                </strong>
              </button>
            );
          })}
          {!visible.length ? <p className="modal-note">{locale === "ar" ? "لا أعضاء مطابقون." : "No matching members."}</p> : null}
        </div>
      ) : null}
      {layout === "table" ? <div className="members-table">
        <div className="table-head">
          <span>{locale === "ar" ? "العضو" : "Member"}</span>
          <span title={locale === "ar" ? "الالتزام السنوي الكامل؛ عمود عليه يحسب الأشهر المستحقة حتى اليوم" : "Full-year commitment; Owes uses months accrued to date"}>{t.goal}</span>
          <span title={data?.spaces.find((item) => item.id === spaceId)?.type === "trip"
            ? ((tripUsesFundCash || tripWalletUsesFundCash({
              spaceId: spaceId ?? "",
              expenses: data?.tripExpenses,
              membersPaidMinor: members.map((item) => item.paid_minor),
            }))
              ? (locale === "ar" ? "مساهمة الصندوق" : "Fund contribution")
              : (locale === "ar" ? "حصته من فواتير الرحلة" : "Share of trip bills"))
            : undefined}>{t.paid}</span>
          <span>{data?.spaces.find((item) => item.id === spaceId)?.type === "trip" ? (locale === "ar" ? "من الجيب" : "Pocket") : (locale === "ar" ? "إضافي" : "Extra")}</span>
          <span>{locale === "ar" ? "عليه" : "Owes"}</span>
          <span>{locale === "ar" ? "له" : "Owed"}</span>
          <span>{t.status}</span>
          <span>{locale === "ar" ? "إجراء" : "Action"}</span>
        </div>
        {visible.map((member) => {
          const pos = memberPosition(member, data, spaceId);
          const debit = pos.debit;
          const credit = pos.credit;
          const spaceType = data?.spaces.find((item) => item.id === spaceId)?.type;
          const extraMinor = spaceType === "trip" && data && spaceId
            ? memberTripPocketMinor(member.id, spaceId, data.tripExpenses)
            : Number(member.addon_minor ?? 0);
          const usesFundCash = Boolean(tripUsesFundCash || (data && spaceId && tripWalletUsesFundCash({
            spaceId,
            expenses: data.tripExpenses,
            membersPaidMinor: members.map((item) => item.paid_minor),
          })));
          const paidMinor = spaceType === "trip" && data && spaceId
            ? (usesFundCash
              ? Number(member.paid_minor) || 0
              : memberTripPaidMinor(member.id, spaceId, member.paid_minor, data.settlements, {
                expenses: data.tripExpenses,
                splits: data.expenseSplits,
                membersPaidMinor: members.map((item) => item.paid_minor),
              }))
            : Number(member.paid_minor) || 0;
          const open = (focus: MemberLedgerFocus) => onOpenMember?.(member.id, focus);
          const isActive = (member.status ?? "active") === "active";
          const canResend = isActive && Boolean(member.email) && !member.user_id;
          const busy = lifecycleId === member.id;
          return (
            <div className={`member-row${!isActive ? " is-archived" : ""}`} key={member.id}>
              <button type="button" className="member-name-hit" onClick={() => open("all")}>
                <div className="member-name">
                  <i style={{ background: member.avatar }}>{member.display_name.slice(0, 1)}</i>
                  <div>
                    <strong>{member.display_name}</strong>
                    <span>
                      {!isActive
                        ? (locale === "ar" ? "مؤرشف — بلا مستحقات جديدة" : "Archived — no new dues")
                        : member.user_id
                          ? `${spaceRoleLabel(member.role, locale)}${member.phone || member.email ? ` · ${member.phone || member.email}` : ""}`
                          : (locale === "ar" ? `بانتظار الانضمام · ${spaceRoleLabel(member.role, locale)}` : `Pending join · ${spaceRoleLabel(member.role, locale)}`)}
                    </span>
                  </div>
                </div>
              </button>
              <strong>{formatMoney(personGoalMinor(member), currency, locale)}</strong>
              <button type="button" className="amount-hit" onClick={() => open("paid")}>
                <span className="claim-stack">
                  <strong>{formatMoney(paidMinor, currency, locale)}</strong>
                  {spaceType === "trip" && usesFundCash && pos.paidAdvanceMinor > 0 && (
                    <small>{locale === "ar"
                      ? `مساهمة ${formatMoney(pos.paidTowardGoalMinor, currency, locale)} · مقدّم ${formatMoney(pos.paidAdvanceMinor, currency, locale)}`
                      : `dues ${formatMoney(pos.paidTowardGoalMinor, currency, locale)} · advance ${formatMoney(pos.paidAdvanceMinor, currency, locale)}`}</small>
                  )}
                </span>
              </button>
              <button type="button" className="amount-hit" onClick={() => open("spent")}><strong>{formatMoney(extraMinor, currency, locale)}</strong></button>
              <button type="button" className={`amount-hit ${debit ? "amount-negative" : "muted-amount"}`} onClick={() => open("owes")}>
                <span className="claim-stack">
                  <span>{formatMoney(debit ? -Math.abs(debit) : 0, currency, locale)}</span>
                  {spaceType === "trip" && debit > 0 && (pos.settlePlan.toMembersMinor > 0 || pos.settlePlan.toFundMinor > 0) && (
                    <small>{[
                      pos.settlePlan.toMembersMinor > 0 ? (locale === "ar" ? `يحوّل للأعضاء ${formatMoney(pos.settlePlan.toMembersMinor, currency, locale)}` : `pays members ${formatMoney(pos.settlePlan.toMembersMinor, currency, locale)}`) : null,
                      pos.settlePlan.toFundMinor > 0 ? (locale === "ar" ? `للصندوق ${formatMoney(pos.settlePlan.toFundMinor, currency, locale)}` : `to fund ${formatMoney(pos.settlePlan.toFundMinor, currency, locale)}`) : null,
                    ].filter(Boolean).join(" · ")}</small>
                  )}
                  {pos.reservedMinor > 0 && <small>{locale === "ar" ? `بعد حجز ${formatMoney(pos.reservedMinor, currency, locale)}` : `after ${formatMoney(pos.reservedMinor, currency, locale)} reserved`}</small>}
                </span>
              </button>
              <button type="button" className={`amount-hit ${credit ? "reserve-amount" : "muted-amount"}`} onClick={() => open("credit")}>
                <span className="claim-stack">
                  <span>{formatMoney(credit, currency, locale)}</span>
                  {spaceType === "trip" && credit > 0 && (pos.settlePlan.fromFundMinor > 0 || pos.settlePlan.fromMembersMinor > 0) && (
                    <small>{[
                      pos.settlePlan.fromFundMinor > 0 ? (locale === "ar" ? `من الصندوق ${formatMoney(pos.settlePlan.fromFundMinor, currency, locale)}` : `from fund ${formatMoney(pos.settlePlan.fromFundMinor, currency, locale)}`) : null,
                      pos.settlePlan.fromMembersMinor > 0 ? (locale === "ar" ? `من الأعضاء ${formatMoney(pos.settlePlan.fromMembersMinor, currency, locale)}` : `from members ${formatMoney(pos.settlePlan.fromMembersMinor, currency, locale)}`) : null,
                    ].filter(Boolean).join(" · ")}</small>
                  )}
                  {pos.reservedMinor > 0 && <small>{locale === "ar" ? "رصيده محجوز" : "Credit reserved"}</small>}
                </span>
              </button>
              <span className={`status-pill ${!isActive ? "pending" : debit ? "pending" : "complete"}`}>
                {!isActive ? <Archive size={13} /> : debit ? <Clock3 size={13} /> : <CheckCircle2 size={13} />}
                {!isActive
                  ? (locale === "ar" ? "مؤرشف" : "Archived")
                  : debit ? (locale === "ar" ? "عليه مطالبات" : "Owes") : (credit ? (locale === "ar" ? "له رصيد" : "Credit") : (spaceType === "trip" ? (locale === "ar" ? "مسوّى" : "Settled") : t.paid))}
              </span>
              <span className="member-row-actions">
                <div className="action-menu member-actions-menu" ref={menuOpenId === member.id ? menuRef : undefined}>
                  <button
                    type="button"
                    className="member-actions-trigger"
                    aria-haspopup="menu"
                    aria-expanded={menuOpenId === member.id}
                    aria-label={locale === "ar" ? "إجراءات العضو" : "Member actions"}
                    disabled={busy || resendingId === member.id}
                    onClick={() => setMenuOpenId((current) => current === member.id ? null : member.id)}
                  >
                    <MoreVertical size={16} />
                  </button>
                  {menuOpenId === member.id ? (
                    <div className="action-menu-panel member-actions-dropdown" role="menu">
                      {canManageMembers && isActive && member.role !== "owner" ? (
                        <button type="button" role="menuitem" onClick={() => openRoleEditor(member)}>
                          <Pencil size={14} />
                          {locale === "ar" ? "تعديل الدور" : "Change role"}
                        </button>
                      ) : null}
                      {canResend ? (
                        <button type="button" role="menuitem" onClick={() => void resendInvite(member)}>
                          <Mail size={14} />
                          {locale === "ar" ? "إعادة إرسال الدعوة" : "Resend invite"}
                        </button>
                      ) : null}
                      {member.extra_minor > 0 && onWithdraw && isActive ? (
                        <button type="button" role="menuitem" onClick={() => { setMenuOpenId(null); onWithdraw(member.id); }}>
                          <HandCoins size={14} />
                          {locale === "ar" ? "صرف فائض" : "Withdraw surplus"}
                        </button>
                      ) : null}
                      {canManageMembers && isActive && member.role !== "owner" ? (
                        <>
                          <button type="button" role="menuitem" onClick={() => void runMemberLifecycle(member, "archiveMember")}>
                            <Archive size={14} />
                            {locale === "ar" ? "أرشفة / إيقاف" : "Archive / stop"}
                          </button>
                          {!member.user_id ? (
                            <button type="button" role="menuitem" className="is-danger" onClick={() => void runMemberLifecycle(member, "removeMember")}>
                              <Trash2 size={14} />
                              {locale === "ar" ? "حذف العضو" : "Delete member"}
                            </button>
                          ) : null}
                        </>
                      ) : null}
                      {canManageMembers && !isActive && member.role !== "owner" ? (
                        <button type="button" role="menuitem" onClick={() => void runMemberLifecycle(member, "restoreMember")}>
                          <Archive size={14} />
                          {locale === "ar" ? "استعادة" : "Restore"}
                        </button>
                      ) : null}
                      {member.role === "owner" && !canResend && !(member.extra_minor > 0 && onWithdraw && isActive) ? (
                        <span className="member-actions-empty">{locale === "ar" ? "المالك — بلا إجراءات" : "Owner — no actions"}</span>
                      ) : null}
                    </div>
                  ) : null}
                </div>
              </span>
            </div>
          );
        })}
      </div> : null}
      {roleEditMember ? (
        <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setRoleEditMember(null); }}>
          <section className="modal-card" role="dialog" aria-modal="true">
            <div className="modal-header">
              <h2>{locale === "ar" ? "تعديل دور العضو" : "Change member role"}</h2>
              <button type="button" onClick={() => setRoleEditMember(null)} aria-label="Close"><X size={20} /></button>
            </div>
            <div className="modal-form">
              <p className="modal-note">{roleEditMember.display_name}</p>
              <label>
                <span>{locale === "ar" ? "الدور" : "Role"}</span>
                <select value={roleDraft} onChange={(event) => setRoleDraft(event.target.value)}>
                  {assignableRoles.map((role) => (
                    <option key={role} value={role}>{spaceRoleLabel(role, locale)}</option>
                  ))}
                </select>
              </label>
              <p className="modal-hint">
                {locale === "ar"
                  ? "صلاحيات كل دور (إضافة/تعديل/حذف) تُضبط من «ضبط المحفظة»."
                  : "Per-role add/edit/delete permissions are set in Wallet setup."}
              </p>
              <div className="modal-actions">
                <button type="button" className="secondary-button" onClick={() => setRoleEditMember(null)}>{locale === "ar" ? "إلغاء" : "Cancel"}</button>
                <button type="button" className="primary-button" disabled={roleSaving} onClick={() => void saveMemberRole()}>
                  {roleSaving ? (locale === "ar" ? "جارٍ الحفظ…" : "Saving…") : (locale === "ar" ? "حفظ الدور" : "Save role")}
                </button>
              </div>
            </div>
          </section>
        </div>
      ) : null}
    </article>
  );
}

function fbTxnDate(value: string) {
  const stamp = new Date(value);
  if (Number.isNaN(stamp.getTime())) return value.slice(0, 10).replace(/-/g, "/");
  return `${stamp.getFullYear()}/${String(stamp.getMonth() + 1).padStart(2, "0")}/${String(stamp.getDate()).padStart(2, "0")}`;
}

function TransactionsView({ data, locale, onChanged }: { data: DashboardData; locale: Locale; onChanged: WritePatch }) {
  const [editing, setEditing] = useState<Transaction | null>(null);
  const [working, setWorking] = useState(false);
  const [monthOffset, setMonthOffset] = useState(0);
  const [menuId, setMenuId] = useState<string | null>(null);
  const [selected, setSelected] = useState<Record<string, boolean>>({});
  const [filterOpen, setFilterOpen] = useState(true);
  const [categoryQ, setCategoryQ] = useState("");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [notesQ, setNotesQ] = useState("");
  const [showVerified, setShowVerified] = useState(true);
  const [showUnverified, setShowUnverified] = useState(true);
  const [showExpenses, setShowExpenses] = useState(true);
  const [showIncome, setShowIncome] = useState(true);
  const [showTransfers, setShowTransfers] = useState(false);
  const cursor = new Date();
  cursor.setDate(1);
  cursor.setMonth(cursor.getMonth() + monthOffset);
  const monthKey = `${cursor.getFullYear()}-${String(cursor.getMonth() + 1).padStart(2, "0")}`;
  const monthLabel = cursor.toLocaleDateString(locale === "ar" ? "ar-OM" : "en-GB", { month: "long", year: "numeric" });
  const clearFilters = () => {
    setCategoryQ("");
    setFromDate("");
    setToDate("");
    setNotesQ("");
    setShowVerified(true);
    setShowUnverified(true);
    setShowExpenses(true);
    setShowIncome(true);
    setShowTransfers(false);
  };
  const rows = useMemo(() => {
    const categoryNeedle = categoryQ.trim().toLowerCase();
    const notesNeedle = notesQ.trim().toLowerCase();
    const filtered = data.transactions
      .filter(isListedTransaction)
      .filter((transaction) => String(transaction.occurred_at).slice(0, 7) === monthKey)
      .filter((transaction) => {
        const day = String(transaction.occurred_at).slice(0, 10);
        if (fromDate && day < fromDate) return false;
        if (toDate && day > toDate) return false;
        return true;
      })
      .filter((transaction) => {
        const transfer = isPeerSettlementTransfer(transaction);
        if (transfer) return showTransfers;
        if (["income", "contribution"].includes(transaction.kind)) return showIncome;
        if (transaction.kind === "expense" || transaction.kind === "reimbursement") return showExpenses;
        return showTransfers;
      })
      .filter((transaction) => {
        const live = isLiveTransaction(transaction);
        if (live && !showVerified) return false;
        if (!live && !showUnverified) return false;
        return true;
      })
      .filter((transaction) => {
        if (!categoryNeedle) return true;
        const label = transactionName(transaction, locale).toLowerCase();
        const category = fbCategoryForName(label);
        return label.includes(categoryNeedle) || (category?.id ?? "").includes(categoryNeedle) || (locale === "ar" ? category?.ar : category?.en)?.toLowerCase().includes(categoryNeedle);
      })
      .filter((transaction) => {
        if (!notesNeedle) return true;
        return `${transaction.description_ar ?? ""} ${transaction.description_en ?? ""}`.toLowerCase().includes(notesNeedle);
      });
    return sortTransactionsNewest(filtered);
  }, [categoryQ, data.transactions, fromDate, locale, monthKey, notesQ, showExpenses, showIncome, showTransfers, showUnverified, showVerified, toDate]);
  const currency = data.spaces[0]?.currency ?? "OMR";
  const monthNet = rows.filter(isLiveTransaction).reduce((sum, row) => {
    const signed = ["income", "contribution"].includes(row.kind) ? row.amount_minor : -Math.abs(row.amount_minor);
    return sum + signed;
  }, 0);
  const allSelected = rows.length > 0 && rows.every((row) => selected[row.id]);
  const toggleAll = () => {
    if (allSelected) {
      setSelected({});
      return;
    }
    setSelected(Object.fromEntries(rows.map((row) => [row.id, true])));
  };
  const voidTxn = async (transaction: Transaction) => {
    if (!window.confirm(locale === "ar" ? "إلغاء هذه العملية؟ تبقى في السجل بحالة ملغاة ويُعكس أثرها على الرصيد." : "Void this transaction? It stays in the ledger as voided and its balance effect is reversed.")) return;
    setWorking(true);
    onChanged(patchVoidTransaction(data, transaction), { sync: "soft" });
    try {
      const response = await apiFetch("/api/dashboard", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "voidTransaction", idempotencyKey: crypto.randomUUID(), transactionId: transaction.id }),
      });
      const result = await response.json() as Partial<DashboardData> & { error?: string };
      if (!response.ok) throw new Error(dashboardError(result.error ?? "VOID_FAILED", locale));
    } catch (caught) {
      window.alert(caught instanceof Error ? caught.message : "VOID_FAILED");
      onChanged({}, { sync: "force" });
    } finally {
      setWorking(false);
    }
  };
  const restoreTxn = async (transaction: Transaction) => {
    if (!window.confirm(locale === "ar" ? "استعادة هذه العملية؟ تُعاد معتمدة ويُطبَّق أثرها على الرصيد والمدفوع." : "Restore this transaction? It becomes posted again and its balance effect is reapplied.")) return;
    setWorking(true);
    onChanged(patchRestoreTransaction(data, transaction), { sync: "soft" });
    try {
      const response = await apiFetch("/api/dashboard", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "restoreTransaction", idempotencyKey: crypto.randomUUID(), transactionId: transaction.id }),
      });
      const result = await response.json() as Partial<DashboardData> & { error?: string };
      if (!response.ok) throw new Error(dashboardError(result.error ?? "RESTORE_FAILED", locale));
    } catch (caught) {
      window.alert(caught instanceof Error ? caught.message : "RESTORE_FAILED");
      onChanged({}, { sync: "force" });
    } finally {
      setWorking(false);
    }
  };
  return (
    <div className="fb-txns-page">
      <article className="fb-card fb-ledger-card fb-txns-list">
        <div className="fb-ledger-head">
          <label className="fb-txn-check">
            <input type="checkbox" checked={allSelected} onChange={toggleAll} aria-label={locale === "ar" ? "تحديد الكل" : "Select all"} />
          </label>
          <div className="fb-ledger-month">
            <button type="button" onClick={() => setMonthOffset((value) => value - 1)} aria-label={locale === "ar" ? "الشهر السابق" : "Previous month"}>‹</button>
            <strong>{monthLabel}</strong>
            <button type="button" onClick={() => setMonthOffset((value) => value + 1)} aria-label={locale === "ar" ? "الشهر التالي" : "Next month"}>›</button>
          </div>
          <b className={`fb-ledger-net ${monthNet < 0 ? "amount-negative" : "amount-positive"}`}>{formatMoney(monthNet, currency, locale)}</b>
          <button type="button" className="fb-filter-toggle" onClick={() => setFilterOpen((value) => !value)} aria-label={locale === "ar" ? "تصفية" : "Filter"}>
            <Search size={18} />
          </button>
        </div>
        <div className="fb-ledger-list">
          {rows.map((transaction) => {
            const space = data.spaces.find((item) => item.id === transaction.space_id);
            const positive = ["income", "contribution"].includes(transaction.kind);
            const amount = positive ? transaction.amount_minor : -Math.abs(transaction.amount_minor);
            const category = fbCategoryForName(transactionName(transaction, locale));
            const Icon = category?.icon ?? ReceiptText;
            return (
              <div key={transaction.id} className={`fb-txn is-${transaction.kind}${isLiveTransaction(transaction) ? "" : " is-inactive"}`}>
                <span className="fb-txn-band" />
                <label className="fb-txn-check">
                  <input
                    type="checkbox"
                    checked={Boolean(selected[transaction.id])}
                    onChange={() => setSelected((current) => ({ ...current, [transaction.id]: !current[transaction.id] }))}
                    aria-label={locale === "ar" ? "تحديد" : "Select"}
                  />
                </label>
                <i className="fb-cat-icon" style={{ background: category?.color ?? "#9e9e9e" }}><Icon size={16} /></i>
                <div className="fb-txn-copy">
                  <strong>{transactionName(transaction, locale)}</strong>
                  <small>{space ? nameOf(space, locale) : "—"}</small>
                </div>
                <div className="fb-txn-value">
                  <b className={positive ? "amount-positive" : ""}>{formatMoney(amount, space?.currency ?? currency, locale)}</b>
                  <small>{fbTxnDate(transaction.occurred_at)}</small>
                </div>
                <button type="button" className="fb-ledger-more" aria-label={locale === "ar" ? "خيارات" : "More"} onClick={() => setMenuId((current) => current === transaction.id ? null : transaction.id)}><MoreVertical size={18} /></button>
                {menuId === transaction.id ? (
                  <div className="fb-ledger-menu">
                    <button type="button" onClick={() => { setEditing(transaction); setMenuId(null); }}>{locale === "ar" ? "تعديل" : "Edit"}</button>
                    {isLiveTransaction(transaction) ? <button type="button" onClick={() => { setMenuId(null); if (!working) void voidTxn(transaction); }}>{locale === "ar" ? "حذف" : "Delete"}</button> : null}
                    {!isLiveTransaction(transaction) ? <button type="button" onClick={() => { setMenuId(null); if (!working) void restoreTxn(transaction); }}>{locale === "ar" ? "استعادة" : "Restore"}</button> : null}
                  </div>
                ) : null}
              </div>
            );
          })}
          {!rows.length ? <Empty locale={locale} /> : null}
        </div>
      </article>
      {filterOpen ? (
        <aside className="fb-card fb-txns-filter">
          <h3>{locale === "ar" ? "تصفية" : "Filter"}</h3>
          <label className="fb-filter-field">
            <span>{locale === "ar" ? "الفئة" : "Category"}</span>
            <input value={categoryQ} onChange={(event) => setCategoryQ(event.target.value)} />
          </label>
          <div className="fb-filter-dates">
            <label className="fb-filter-field">
              <span>{locale === "ar" ? "من" : "From"}</span>
              <input type="date" value={fromDate} onChange={(event) => setFromDate(event.target.value)} />
            </label>
            <label className="fb-filter-field">
              <span>{locale === "ar" ? "إلى" : "To"}</span>
              <input type="date" value={toDate} onChange={(event) => setToDate(event.target.value)} />
            </label>
          </div>
          <label className="fb-filter-field">
            <span>{locale === "ar" ? "ملاحظات" : "Notes"}</span>
            <input value={notesQ} onChange={(event) => setNotesQ(event.target.value)} />
          </label>
          <div className="fb-filter-group">
            <label><input type="checkbox" checked={showVerified} onChange={(event) => setShowVerified(event.target.checked)} />{locale === "ar" ? "تم التحقق" : "Cleared"}</label>
            <label><input type="checkbox" checked={showUnverified} onChange={(event) => setShowUnverified(event.target.checked)} />{locale === "ar" ? "لم يتم التحقق" : "Uncleared"}</label>
          </div>
          <div className="fb-filter-group">
            <label><input type="checkbox" checked={showExpenses} onChange={(event) => setShowExpenses(event.target.checked)} />{locale === "ar" ? "مصاريف" : "Expenses"}</label>
            <label><input type="checkbox" checked={showIncome} onChange={(event) => setShowIncome(event.target.checked)} />{locale === "ar" ? "إيرادات" : "Income"}</label>
            <label><input type="checkbox" checked={showTransfers} onChange={(event) => setShowTransfers(event.target.checked)} />{locale === "ar" ? "تحويل بين الحسابات" : "Transfers"}</label>
          </div>
          <button type="button" className="text-link fb-filter-cancel" onClick={clearFilters}>{locale === "ar" ? "إلغاء" : "Clear"}</button>
        </aside>
      ) : null}
      {editing ? <EditTransactionModal data={data} locale={locale} transaction={editing} onClose={() => setEditing(null)} onSaved={(next) => { onChanged(next); setEditing(null); }} /> : null}
    </div>
  );
}

function ScheduledView({ data, locale }: { data: DashboardData; locale: Locale }) {
  const [filterOpen, setFilterOpen] = useState(true);
  const [categoryQ, setCategoryQ] = useState("");
  const [accountId, setAccountId] = useState("all");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [notesQ, setNotesQ] = useState("");
  const [showExpenses, setShowExpenses] = useState(true);
  const [showIncome, setShowIncome] = useState(true);
  const [showTransfers, setShowTransfers] = useState(false);
  const [showDebts, setShowDebts] = useState(false);
  const [menuId, setMenuId] = useState<string | null>(null);
  const currency = data.spaces[0]?.currency ?? "OMR";
  const thisKey = new Date().toISOString().slice(0, 7);
  const next = new Date();
  next.setMonth(next.getMonth() + 1);
  const nextKey = `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, "0")}`;
  const clearFilters = () => {
    setCategoryQ("");
    setAccountId("all");
    setFromDate("");
    setToDate("");
    setNotesQ("");
    setShowExpenses(true);
    setShowIncome(true);
    setShowTransfers(false);
    setShowDebts(false);
  };
  const rows = useMemo(() => {
    const categoryNeedle = categoryQ.trim().toLowerCase();
    const notesNeedle = notesQ.trim().toLowerCase();
    return [...(data.personalOccurrences ?? [])]
      .filter((row) => row.status !== "skipped")
      .filter((row) => accountId === "all" || row.space_id === accountId)
      .filter((row) => {
        const day = String(row.due_at).slice(0, 10);
        if (fromDate && day < fromDate) return false;
        if (toDate && day > toDate) return false;
        return true;
      })
      .filter((row) => {
        const kind = String(row.rule_kind ?? "expense");
        const name = `${row.rule_name ?? ""} ${row.rule_category ?? ""}`;
        if (/دين|سلف|debt|loan/i.test(name)) return showDebts;
        if (/تحويل|transfer/i.test(name) || kind === "transfer") return showTransfers;
        if (kind === "income") return showIncome;
        return showExpenses;
      })
      .filter((row) => {
        if (!categoryNeedle) return true;
        const label = `${row.rule_name ?? ""} ${row.rule_category ?? ""}`.toLowerCase();
        const category = fbCategoryForName(label);
        return label.includes(categoryNeedle) || (locale === "ar" ? category?.ar : category?.en)?.toLowerCase().includes(categoryNeedle);
      })
      .filter((row) => {
        if (!notesNeedle) return true;
        return `${row.rule_name ?? ""} ${row.rule_category ?? ""} ${row.period_key}`.toLowerCase().includes(notesNeedle);
      })
      .sort((a, b) => String(a.due_at).localeCompare(String(b.due_at)))
      .slice(0, 120);
  }, [accountId, categoryQ, data.personalOccurrences, fromDate, locale, notesQ, showDebts, showExpenses, showIncome, showTransfers, toDate]);
  const signed = (row: NonNullable<DashboardData["personalOccurrences"]>[number]) =>
    row.rule_kind === "income" ? row.expected_minor : -Math.abs(row.expected_minor);
  const thisMonth = rows.filter((row) => String(row.due_at).startsWith(thisKey)).reduce((sum, row) => sum + signed(row), 0);
  const nextMonth = rows.filter((row) => String(row.due_at).startsWith(nextKey)).reduce((sum, row) => sum + signed(row), 0);

  return (
    <div className="fb-txns-page">
      <article className="fb-card fb-ledger-card fb-txns-list">
        <div className="fb-ledger-head">
          <span />
          <strong className="fb-scheduled-title">{locale === "ar" ? "المعاملات المجدولة" : "Scheduled"}</strong>
          <button type="button" className="fb-filter-toggle" onClick={() => setFilterOpen((value) => !value)} aria-label={locale === "ar" ? "تصفية" : "Filter"}>
            <Search size={18} />
          </button>
        </div>
        <div className="fb-ledger-list">
          {rows.map((row) => {
            const positive = row.rule_kind === "income";
            const space = data.spaces.find((item) => item.id === row.space_id);
            const label = row.rule_name || row.period_key;
            const category = fbCategoryForName(`${label} ${row.rule_category ?? ""}`);
            const Icon = category?.icon ?? Repeat2;
            const amount = positive ? row.expected_minor : -Math.abs(row.expected_minor);
            return (
              <div key={row.id} className={`fb-txn is-${positive ? "income" : "expense"}`}>
                <span className="fb-txn-band" />
                <i className="fb-cat-icon" style={{ background: category?.color ?? (positive ? "#43a047" : "#5c6bc0") }}><Icon size={16} /></i>
                <div className="fb-txn-copy">
                  <strong>{label}{row.rule_category ? ` · ${row.rule_category}` : ""}</strong>
                  <small>{space ? nameOf(space, locale) : "—"}</small>
                </div>
                <div className="fb-txn-value">
                  <b className={positive ? "amount-positive" : ""}>{formatMoney(amount, space?.currency ?? currency, locale)}</b>
                  <small>{fbTxnDate(row.due_at)}</small>
                </div>
                <button type="button" className="fb-ledger-more" aria-label={locale === "ar" ? "خيارات" : "More"} onClick={() => setMenuId((current) => current === row.id ? null : row.id)}><MoreVertical size={18} /></button>
                {menuId === row.id ? (
                  <div className="fb-ledger-menu">
                    <button type="button" onClick={() => setMenuId(null)}>{locale === "ar" ? "تأكيد الآن" : "Confirm now"}</button>
                    <button type="button" onClick={() => setMenuId(null)}>{locale === "ar" ? "تخطي" : "Skip"}</button>
                  </div>
                ) : null}
              </div>
            );
          })}
          {!rows.length ? <p className="modal-note" style={{ padding: 16 }}>{locale === "ar" ? "لا معاملات مجدولة." : "No scheduled items."}</p> : null}
        </div>
        <div className="fb-scheduled-footer">
          <div className="fb-summary-row"><span>{locale === "ar" ? "هذا الشهر" : "This month"}</span><b className={thisMonth < 0 ? "amount-negative" : "amount-positive"}>{formatMoney(thisMonth, currency, locale)}</b></div>
          <div className="fb-summary-row"><span>{locale === "ar" ? "الشهر القادم" : "Next month"}</span><b className={nextMonth < 0 ? "amount-negative" : "amount-positive"}>{formatMoney(nextMonth, currency, locale)}</b></div>
        </div>
      </article>
      {filterOpen ? (
        <aside className="fb-card fb-txns-filter">
          <h3>{locale === "ar" ? "تصفية" : "Filter"}</h3>
          <label className="fb-filter-field">
            <span>{locale === "ar" ? "الفئة" : "Category"}</span>
            <input value={categoryQ} onChange={(event) => setCategoryQ(event.target.value)} />
          </label>
          <label className="fb-filter-field">
            <span>{locale === "ar" ? "الحساب" : "Account"}</span>
            <select value={accountId} onChange={(event) => setAccountId(event.target.value)}>
              <option value="all">{locale === "ar" ? "جميع الحسابات" : "All accounts"}</option>
              {data.spaces.filter((space) => (space.status ?? "active") !== "archived").map((space) => (
                <option key={space.id} value={space.id}>{nameOf(space, locale)}</option>
              ))}
            </select>
          </label>
          <div className="fb-filter-dates">
            <label className="fb-filter-field">
              <span>{locale === "ar" ? "من" : "From"}</span>
              <input type="date" value={fromDate} onChange={(event) => setFromDate(event.target.value)} />
            </label>
            <label className="fb-filter-field">
              <span>{locale === "ar" ? "إلى" : "To"}</span>
              <input type="date" value={toDate} onChange={(event) => setToDate(event.target.value)} />
            </label>
          </div>
          <label className="fb-filter-field">
            <span>{locale === "ar" ? "ملاحظات" : "Notes"}</span>
            <input value={notesQ} onChange={(event) => setNotesQ(event.target.value)} />
          </label>
          <div className="fb-filter-group">
            <label><input type="checkbox" checked={showExpenses} onChange={(event) => setShowExpenses(event.target.checked)} />{locale === "ar" ? "مصاريف" : "Expenses"}</label>
            <label><input type="checkbox" checked={showIncome} onChange={(event) => setShowIncome(event.target.checked)} />{locale === "ar" ? "إيرادات" : "Income"}</label>
            <label><input type="checkbox" checked={showTransfers} onChange={(event) => setShowTransfers(event.target.checked)} />{locale === "ar" ? "تحويل بين الحسابات" : "Transfers"}</label>
            <label><input type="checkbox" checked={showDebts} onChange={(event) => setShowDebts(event.target.checked)} />{locale === "ar" ? "ديون/سلف" : "Debts/loans"}</label>
          </div>
          <button type="button" className="text-link fb-filter-cancel" onClick={clearFilters}>{locale === "ar" ? "إلغاء" : "Clear"}</button>
        </aside>
      ) : null}
    </div>
  );
}

function CalendarView({ data, locale, onChanged, onAdd }: {
  data: DashboardData;
  locale: Locale;
  onChanged: WritePatch;
  onAdd: (kind: "expense" | "income" | "contribution", date: string) => void;
}) {
  const now = new Date();
  const [cursor, setCursor] = useState(() => new Date(now.getFullYear(), now.getMonth(), 1));
  const year = cursor.getFullYear();
  const month = cursor.getMonth();
  const keyPrefix = `${year}-${String(month + 1).padStart(2, "0")}`;
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const startWeekday = new Date(year, month, 1).getDay();
  const [selected, setSelected] = useState(() => {
    if (now.getFullYear() === year && now.getMonth() === month) return now.getDate();
    return 1;
  });
  const [editing, setEditing] = useState<Transaction | null>(null);
  const currency = data.spaces[0]?.currency ?? "OMR";

  type DayAgg = { net: number; income: number; expense: number; hasIn: boolean; hasOut: boolean };
  const byDay = new Map<number, DayAgg>();
  for (const txn of data.transactions.filter((row) => isLiveTransaction(row) && row.occurred_at.startsWith(keyPrefix))) {
    const day = Number(txn.occurred_at.slice(8, 10));
    const prev = byDay.get(day) ?? { net: 0, income: 0, expense: 0, hasIn: false, hasOut: false };
    const positive = ["income", "contribution"].includes(txn.kind);
    const amount = Math.abs(txn.amount_minor);
    if (positive) {
      prev.income += amount;
      prev.net += amount;
      prev.hasIn = true;
    } else if (txn.kind === "expense" || txn.kind === "reimbursement") {
      prev.expense += amount;
      prev.net -= amount;
      prev.hasOut = true;
    }
    byDay.set(day, prev);
  }

  const selectedKey = `${keyPrefix}-${String(selected).padStart(2, "0")}`;
  const dayTxns = data.transactions
    .filter((row) => isLiveTransaction(row) && row.occurred_at.startsWith(selectedKey))
    .sort((a, b) => a.occurred_at.localeCompare(b.occurred_at));
  const dayIncome = dayTxns.filter((row) => ["income", "contribution"].includes(row.kind)).reduce((sum, row) => sum + Math.abs(row.amount_minor), 0);
  const dayExpense = dayTxns.filter((row) => row.kind === "expense" || row.kind === "reimbursement").reduce((sum, row) => sum + Math.abs(row.amount_minor), 0);
  const dayNet = dayIncome - dayExpense;
  const selectedDate = new Date(year, month, selected);
  const dayTitle = selectedDate.toLocaleDateString(locale === "ar" ? "ar-OM" : "en-GB", { weekday: "long", year: "numeric", month: "long", day: "numeric" });
  const monthLabel = cursor.toLocaleDateString(locale === "ar" ? "ar-OM" : "en-GB", { month: "long", year: "numeric" });
  const weekHeads = locale === "ar" ? ["اثن", "ثلا", "أرب", "خمي", "جمع", "سبت", "أحد"] : ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
  const cells: Array<number | null> = [];
  for (let i = 0; i < ((startWeekday + 6) % 7); i += 1) cells.push(null);
  for (let d = 1; d <= daysInMonth; d += 1) cells.push(d);

  return (
    <div className="fb-calendar-page">
      <article className="fb-card fb-cal-card">
        <div className="fb-cal-head-row">
          <h3>{monthLabel}</h3>
          <div className="section-title-actions">
            <button type="button" className="secondary-button compact" onClick={() => { const next = new Date(year, month - 1, 1); setCursor(next); setSelected(1); }}>‹</button>
            <button type="button" className="secondary-button compact" onClick={() => { const next = new Date(year, month + 1, 1); setCursor(next); setSelected(1); }}>›</button>
          </div>
        </div>
        <div className="fb-cal-grid">
          {weekHeads.map((d) => <span key={d} className="fb-cal-head">{d}</span>)}
          {cells.map((day, index) => {
            const agg = day ? byDay.get(day) : undefined;
            return (
              <button
                type="button"
                key={`${index}-${day}`}
                className={`fb-cal-cell${!day ? " is-empty" : ""}${day === selected ? " is-selected" : ""}`}
                disabled={!day}
                onClick={() => day && setSelected(day)}
              >
                {day ? (
                  <>
                    <span className="fb-cal-dots" aria-hidden>
                      {agg?.hasOut ? <i className="is-out" /> : null}
                      {agg?.hasIn ? <i className="is-in" /> : null}
                    </span>
                    <b>{day}</b>
                    {agg ? <small className={agg.net < 0 ? "amount-negative" : "amount-positive"}>{formatMoney(agg.net, currency, locale)}</small> : null}
                  </>
                ) : null}
              </button>
            );
          })}
        </div>
      </article>

      <article className="fb-card fb-cal-day">
        <header className="fb-cal-day-head">
          <div>
            <h3>{dayTitle}</h3>
            <div className="fb-cal-day-totals">
              <span><i className="fb-cal-dot is-in" />{formatMoney(dayIncome, currency, locale)}</span>
              <span><i className="fb-cal-dot is-out" />{formatMoney(-dayExpense, currency, locale)}</span>
              <b className={dayNet < 0 ? "amount-negative" : "amount-positive"}>{formatMoney(dayNet, currency, locale)}</b>
            </div>
          </div>
          <div className="section-title-actions">
            <button type="button" className="secondary-button compact" onClick={() => onAdd("income", selectedKey)}><Plus size={14} /></button>
            <button type="button" className="secondary-button compact danger" onClick={() => onAdd("expense", selectedKey)} aria-label={locale === "ar" ? "مصروف" : "Expense"}>−</button>
          </div>
        </header>
        <div className="fb-cal-day-list">
          {dayTxns.map((txn) => {
            const positive = ["income", "contribution"].includes(txn.kind);
            const category = fbCategoryForName(transactionName(txn, locale));
            const Icon = category?.icon ?? (positive ? CircleDollarSign : ReceiptText);
            const space = data.spaces.find((item) => item.id === txn.space_id);
            const time = txn.occurred_at.includes("T") ? txn.occurred_at.slice(11, 16) : "";
            return (
              <button type="button" key={txn.id} className={`fb-cal-txn${positive ? " is-in" : " is-out"}`} onClick={() => setEditing(txn)}>
                <i className="fb-cat-icon" style={{ background: category?.color ?? (positive ? "#43a047" : "#e53935") }}><Icon size={14} /></i>
                <div>
                  <strong>{transactionName(txn, locale)}</strong>
                  <small>{space ? nameOf(space, locale) : "—"}{time ? ` · ${time}` : ""}</small>
                </div>
                <b className={positive ? "amount-positive" : "amount-negative"}>
                  {formatMoney(positive ? Math.abs(txn.amount_minor) : -Math.abs(txn.amount_minor), space?.currency ?? currency, locale)}
                </b>
              </button>
            );
          })}
          {!dayTxns.length ? <p className="modal-note">{locale === "ar" ? "لم يتم إيجاد أي معاملات" : "No transactions found"}</p> : null}
        </div>
      </article>

      {editing ? (
        <EditTransactionModal
          data={data}
          locale={locale}
          transaction={editing}
          onClose={() => setEditing(null)}
          onSaved={(next) => { onChanged(next); setEditing(null); }}
        />
      ) : null}
    </div>
  );
}

type SavedGoal = {
  id: string;
  name: string;
  targetMinor: number;
  savedMinor: number;
  spaceId: string;
  mode: "manual" | "auto";
  deadline: string;
  notes: string;
  categoryId?: string;
};

const GOALS_KEY = "wazen-saved-goals";

function readSavedGoals(): SavedGoal[] {
  try {
    const raw = window.localStorage.getItem(GOALS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as SavedGoal[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeSavedGoals(rows: SavedGoal[]) {
  try { window.localStorage.setItem(GOALS_KEY, JSON.stringify(rows)); } catch { /* ignore */ }
}

function monthsLeftUntil(deadline: string) {
  const end = new Date(deadline);
  if (Number.isNaN(end.getTime())) return 1;
  const now = new Date();
  return Math.max(1, (end.getFullYear() - now.getFullYear()) * 12 + (end.getMonth() - now.getMonth()));
}

function GoalsView({ data, locale, onOpenSpace, onChanged }: {
  data: DashboardData;
  locale: Locale;
  onOpenSpace: (spaceId: string) => void;
  onChanged: WritePatch;
}) {
  const [goals, setGoals] = useState<SavedGoal[]>(() => (typeof window === "undefined" ? [] : readSavedGoals()));
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<SavedGoal | null>(null);
  const [funding, setFunding] = useState<SavedGoal | null>(null);
  const currency = data.spaces[0]?.currency ?? "OMR";
  const scale = currencyScale(currency);

  const persist = (next: SavedGoal[]) => {
    setGoals(next);
    writeSavedGoals(next);
  };

  const spaceIds = new Set(data.spaces.map((space) => space.id));
  const spaceGoals = data.spaces
    .filter((space) => Number(space.goal_minor) > 0 && (space.status ?? "active") !== "archived")
    .map((space) => {
      const saved = Math.max(0, space.balance_minor);
      const target = Math.max(1, space.goal_minor);
      const progress = Math.min(100, Math.round((saved / target) * 100));
      const remain = Math.max(0, target - saved);
      return {
        id: `space:${space.id}`,
        source: "space" as const,
        name: nameOf(space, locale),
        accountLabel: nameOf(space, locale),
        spaceId: space.id,
        saved,
        target,
        progress,
        remain,
        monthly: Math.ceil(remain / 12),
        deadline: "",
        categoryId: space.type === "trip" ? "travel" : undefined,
        raw: null as SavedGoal | null,
      };
    });

  const savedCards = goals.filter((goal) => spaceIds.has(goal.spaceId)).map((goal) => {
    const space = data.spaces.find((item) => item.id === goal.spaceId);
    const saved = goal.mode === "auto" && space ? Math.max(goal.savedMinor, Math.max(0, space.balance_minor)) : goal.savedMinor;
    const target = Math.max(1, goal.targetMinor);
    const progress = Math.min(100, Math.round((saved / target) * 100));
    const remain = Math.max(0, target - saved);
    const months = monthsLeftUntil(goal.deadline);
    return {
      id: goal.id,
      source: "saved" as const,
      name: goal.name,
      accountLabel: space ? nameOf(space, locale) : (locale === "ar" ? "جميع الحسابات" : "All accounts"),
      spaceId: goal.spaceId,
      saved,
      target,
      progress,
      remain,
      monthly: Math.ceil(remain / months),
      deadline: goal.deadline,
      categoryId: goal.categoryId,
      raw: goal,
    };
  });

  const cards = [...savedCards, ...spaceGoals];
  const totalRemain = cards.reduce((sum, row) => sum + row.remain, 0);

  return (
    <div className="fb-goals-page">
      <div className="fb-goals-toolbar">
        <button type="button" className="primary-button" onClick={() => setCreating(true)}><Plus size={16} />{locale === "ar" ? "هدف جديد" : "New goal"}</button>
      </div>
      <div className="fb-goals-grid">
        {cards.map((card) => {
          const category = fbCategoryForName(card.name) || FB_CATEGORIES.find((item) => item.id === card.categoryId);
          const Icon = category?.icon ?? Target;
          return (
            <article key={card.id} className="fb-goal-square">
              <div className="fb-goal-body">
                <div>
                  <div className="fb-budget-name">
                    <i className="fb-cat-icon" style={{ background: category?.color ?? "#00897b" }}><Icon size={14} /></i>
                    <strong>{card.name}</strong>
                  </div>
                  <small>{card.accountLabel}</small>
                  <small>{locale === "ar" ? "المبلغ المراد الوصول إليه" : "Target"}</small>
                  <b>{formatMoney(card.target, currency, locale)}</b>
                  {card.deadline ? (
                    <>
                      <small>{locale === "ar" ? "الموعد النهائي" : "Deadline"}</small>
                      <b>{fbTxnDate(card.deadline)}</b>
                    </>
                  ) : null}
                  {card.progress >= 100 ? (
                    <b className="amount-positive">{locale === "ar" ? "تم تحقيق الهدف!" : "Goal reached!"}</b>
                  ) : (
                    <>
                      <small>{locale === "ar" ? "الادخار كل شهر" : "Save each month"}</small>
                      <b>{formatMoney(card.monthly, currency, locale)}</b>
                      <small>{locale === "ar" ? "المبلغ المتبقي" : "Remaining"}</small>
                      <b>{formatMoney(card.remain, currency, locale)}</b>
                    </>
                  )}
                </div>
                <div className="fb-goal-donut" aria-hidden>
                  <svg width="100" height="100" viewBox="0 0 36 36">
                    <path stroke="#E0E0E0" strokeWidth="3.2" fill="none" d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831" />
                    <path stroke="#4CAF50" strokeWidth="3.2" strokeLinecap="round" fill="none" strokeDasharray={`${card.progress}, 100`} d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831" />
                  </svg>
                  <span>{card.progress}%</span>
                  <b className="amount-positive">{formatMoney(card.saved, currency, locale)}</b>
                  {card.progress < 100 ? <em>{formatMoney(card.target, currency, locale)}</em> : null}
                </div>
              </div>
              <div className="fb-goal-tools">
                {card.source === "saved" && card.raw ? (
                  <>
                    <button type="button" onClick={() => setFunding(card.raw)} aria-label={locale === "ar" ? "إضافة مبلغ" : "Add amount"}><Plus size={15} /></button>
                    <button type="button" onClick={() => setEditing(card.raw)} aria-label={locale === "ar" ? "تعديل" : "Edit"}><Pencil size={15} /></button>
                    <button type="button" onClick={() => persist(goals.filter((item) => item.id !== card.id))} aria-label={locale === "ar" ? "حذف" : "Delete"}><Trash2 size={15} /></button>
                  </>
                ) : (
                  <button type="button" onClick={() => onOpenSpace(card.spaceId)} aria-label={locale === "ar" ? "فتح" : "Open"}><Eye size={15} /></button>
                )}
              </div>
            </article>
          );
        })}
      </div>
      {!cards.length ? (
        <div className="empty-state">
          <Target size={22} />
          <span>{locale === "ar" ? "لا أهداف بعد." : "No goals yet."}</span>
          <button type="button" className="primary-button" onClick={() => setCreating(true)}><Plus size={16} />{locale === "ar" ? "هدف جديد" : "New goal"}</button>
        </div>
      ) : (
        <div className="fb-card fb-goals-total">
          <b>{locale === "ar" ? "المبلغ المتبقي (المجموع):" : "Remaining (total):"} {formatMoney(totalRemain, currency, locale)}</b>
        </div>
      )}
      {(creating || editing) ? (
        <GoalEditModal
          data={data}
          locale={locale}
          existing={editing}
          onClose={() => { setCreating(false); setEditing(null); }}
          onSaved={(row) => {
            persist(editing ? goals.map((item) => item.id === row.id ? row : item) : [row, ...goals]);
            setCreating(false);
            setEditing(null);
          }}
        />
      ) : null}
      {funding ? (
        <GoalFundModal
          locale={locale}
          goal={funding}
          currency={currency}
          onClose={() => setFunding(null)}
          onSaved={(addedMajor) => {
            const added = Math.round(addedMajor * scale);
            persist(goals.map((item) => item.id === funding.id ? { ...item, savedMinor: item.savedMinor + added } : item));
            if (funding.spaceId && addedMajor > 0) {
              void apiFetch("/api/dashboard", {
                method: "POST",
                headers: { "content-type": "application/json" },
                body: JSON.stringify({
                  action: "addTransaction",
                  idempotencyKey: crypto.randomUUID(),
                  spaceId: funding.spaceId,
                  kind: "income",
                  allocation: "general",
                  description: locale === "ar" ? `ادخار للهدف: ${funding.name}` : `Goal savings: ${funding.name}`,
                  amount: addedMajor.toFixed(3),
                  occurredAt: dateInputToOccurredAt(todayDateInput()),
                }),
              }).then(async (response) => {
                const result = await response.json() as Partial<DashboardData>;
                if (response.ok) onChanged(result, { sync: "force" });
              }).catch(() => undefined);
            }
            setFunding(null);
          }}
        />
      ) : null}
    </div>
  );
}

function GoalEditModal({ data, locale, existing, onClose, onSaved }: {
  data: DashboardData;
  locale: Locale;
  existing: SavedGoal | null;
  onClose: () => void;
  onSaved: (row: SavedGoal) => void;
}) {
  const spaces = data.spaces.filter((space) => (space.status ?? "active") !== "archived");
  const currency = spaces[0]?.currency ?? "OMR";
  const scale = currencyScale(currency);
  const [name, setName] = useState(existing?.name ?? "");
  const [target, setTarget] = useState(existing ? String(currencyMajor(existing.targetMinor, currency)) : "");
  const [mode, setMode] = useState<"manual" | "auto">(existing?.mode ?? "manual");
  const [spaceId, setSpaceId] = useState(existing?.spaceId ?? spaces[0]?.id ?? "");
  const [deadline, setDeadline] = useState(existing?.deadline ?? `${new Date().getFullYear() + 1}-12-31`);
  const [notes, setNotes] = useState(existing?.notes ?? "");
  const [categoryId, setCategoryId] = useState(existing?.categoryId ?? "travel");

  return (
    <Modal title={existing ? (locale === "ar" ? "تعديل الهدف" : "Edit goal") : (locale === "ar" ? "هدف جديد" : "New goal")} onClose={onClose}>
      <form
        className="modal-form add-txn-modal is-income"
        onSubmit={(event) => {
          event.preventDefault();
          const targetMinor = Math.round(Number(target) * scale);
          if (!(targetMinor > 0) || !name.trim()) return;
          onSaved({
            id: existing?.id ?? crypto.randomUUID(),
            name: name.trim(),
            targetMinor,
            savedMinor: existing?.savedMinor ?? 0,
            spaceId,
            mode,
            deadline,
            notes: notes.trim(),
            categoryId,
          });
        }}
      >
        <label><span>{locale === "ar" ? "الاسم" : "Name"}</span><input required value={name} onChange={(event) => setName(event.target.value)} /></label>
        <label>
          <span>{locale === "ar" ? "الفئة" : "Category"}</span>
          <select value={categoryId} onChange={(event) => setCategoryId(event.target.value)}>
            {FB_CATEGORIES.filter((item) => item.kind === "expense").map((item) => (
              <option key={item.id} value={item.id}>{locale === "ar" ? item.ar : item.en}</option>
            ))}
          </select>
        </label>
        <div className="fb-filter-group">
          <label><input type="radio" checked={mode === "manual"} onChange={() => setMode("manual")} />{locale === "ar" ? "يدوي" : "Manual"}</label>
          <label><input type="radio" checked={mode === "auto"} onChange={() => setMode("auto")} />{locale === "ar" ? "تلقائي" : "Automatic"}</label>
        </div>
        <p className="modal-note">{mode === "manual"
          ? (locale === "ar" ? "أضف أموالاً إلى هدفك يدوياً." : "Add money to your goal manually.")
          : (locale === "ar" ? "يُحتسب رصيد الحساب المرتبط ضمن التقدم." : "Linked account balance counts toward progress.")}</p>
        <label><span>{locale === "ar" ? "المبلغ المراد الوصول إليه" : "Target amount"}</span><input inputMode="decimal" required value={target} onChange={(event) => setTarget(event.target.value)} /></label>
        <label>
          <span>{locale === "ar" ? "الحساب" : "Account"}</span>
          <select value={spaceId} onChange={(event) => setSpaceId(event.target.value)}>
            {spaces.map((space) => <option key={space.id} value={space.id}>{nameOf(space, locale)}</option>)}
          </select>
        </label>
        <label><span>{locale === "ar" ? "الموعد النهائي" : "Deadline"}</span><input type="date" value={deadline} onChange={(event) => setDeadline(event.target.value)} /></label>
        <label><span>{locale === "ar" ? "ملاحظات (اختياري)" : "Notes (optional)"}</span><textarea rows={3} value={notes} onChange={(event) => setNotes(event.target.value)} /></label>
        <div className="fb-add-actions">
          <button type="button" className="text-link" onClick={onClose}>{locale === "ar" ? "إلغاء" : "Cancel"}</button>
          <button type="submit" className="primary-button">{locale === "ar" ? "حفظ" : "Save"}</button>
        </div>
      </form>
    </Modal>
  );
}

function GoalFundModal({ locale, goal, currency, onClose, onSaved }: {
  locale: Locale;
  goal: SavedGoal;
  currency: string;
  onClose: () => void;
  onSaved: (addedMajor: number) => void;
}) {
  const [amount, setAmount] = useState("");
  return (
    <Modal title={goal.name} onClose={onClose}>
      <form
        className="modal-form add-txn-modal is-income"
        onSubmit={(event) => {
          event.preventDefault();
          const value = Number(amount);
          if (!(value > 0)) return;
          onSaved(value);
        }}
      >
        <p className="modal-note">{locale === "ar" ? `المبلغ المدخر: ${formatMoney(goal.savedMinor, currency, locale)}` : `Saved: ${formatMoney(goal.savedMinor, currency, locale)}`}</p>
        <label><span>{locale === "ar" ? "إضافة مبلغ" : "Add amount"}</span><input inputMode="decimal" required value={amount} onChange={(event) => setAmount(event.target.value)} /></label>
        <div className="fb-add-actions">
          <button type="button" className="text-link" onClick={onClose}>{locale === "ar" ? "رجوع" : "Back"}</button>
          <button type="submit" className="primary-button">{locale === "ar" ? "حسناً" : "OK"}</button>
        </div>
      </form>
    </Modal>
  );
}

function isSubscriptionRule(rule: NonNullable<DashboardData["personalRules"]>[number]) {
  const text = `${rule.category ?? ""} ${rule.name}`;
  return rule.kind === "bill" || /اشتراك|subscription|\bsub\b|netflix|spotify|prime|youtube|disney/i.test(text);
}

function subscriptionCycle(dueDay: number, startsAt?: string | null) {
  const now = new Date();
  const day = Math.min(Math.max(dueDay || 1, 1), 28);
  let start = new Date(now.getFullYear(), now.getMonth(), day);
  if (start.getTime() > now.getTime()) start = new Date(now.getFullYear(), now.getMonth() - 1, day);
  if (startsAt) {
    const born = new Date(startsAt);
    if (!Number.isNaN(born.getTime()) && born.getTime() > start.getTime()) start = born;
  }
  const end = new Date(start.getFullYear(), start.getMonth() + 1, day);
  const span = Math.max(1, end.getTime() - start.getTime());
  const pct = Math.min(100, Math.max(0, Math.round(((now.getTime() - start.getTime()) / span) * 100)));
  return { start, end, pct };
}

function SubscriptionsView({ data, locale, onAdd, onChanged }: {
  data: DashboardData;
  locale: Locale;
  onAdd: () => void;
  onChanged: WritePatch;
}) {
  const [working, setWorking] = useState(false);
  const currency = data.spaces.find((space) => space.type === "personal")?.currency ?? data.spaces[0]?.currency ?? "OMR";
  const rules = (data.personalRules ?? []).filter((rule) => rule.status === "active" && rule.kind !== "income" && isSubscriptionRule(rule));
  const fallback = rules.length ? rules : (data.personalRules ?? []).filter((rule) => rule.status === "active" && rule.kind === "expense" && (rule.schedule ?? "monthly") === "monthly");
  const list = rules.length ? rules : fallback;
  const monthly = list.reduce((sum, rule) => sum + Math.abs(rule.amount_minor), 0);
  const avg = list.length ? Math.round(list.reduce((sum, rule) => sum + Math.abs(rule.amount_minor), 0) / list.length) : 0;
  const months = Array.from({ length: 12 }, (_, index) => {
    const date = new Date();
    date.setDate(1);
    date.setMonth(date.getMonth() - (11 - index));
    const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
    const fromOcc = (data.personalOccurrences ?? [])
      .filter((row) => list.some((rule) => rule.id === row.rule_id) && String(row.due_at).startsWith(key) && row.status !== "skipped")
      .reduce((sum, row) => sum + Math.abs(row.expected_minor), 0);
    return {
      key,
      label: date.toLocaleDateString(locale === "ar" ? "ar-OM" : "en-GB", { month: "short" }),
      value: fromOcc || monthly,
    };
  });
  const chartMax = Math.max(1, ...months.map((row) => row.value));
  const remove = async (ruleId: string) => {
    if (!window.confirm(locale === "ar" ? "حذف هذا الاشتراك؟" : "Delete this subscription?")) return;
    setWorking(true);
    onChanged({ personalRules: (data.personalRules ?? []).filter((row) => row.id !== ruleId), personalOccurrences: (data.personalOccurrences ?? []).filter((row) => row.rule_id !== ruleId) }, { sync: "soft" });
    try {
      const response = await apiFetch("/api/dashboard", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "deletePersonalRule", idempotencyKey: crypto.randomUUID(), ruleId }),
      });
      const result = await response.json() as Partial<DashboardData> & { error?: string };
      if (!response.ok) throw new Error(dashboardError(result.error ?? "DELETE_FAILED", locale));
      onChanged({}, { sync: "force" });
    } catch (caught) {
      window.alert(caught instanceof Error ? caught.message : "DELETE_FAILED");
      onChanged({}, { sync: "force" });
    } finally {
      setWorking(false);
    }
  };

  return (
    <div className="fb-subs-page">
      <div className="fb-subs-top">
        <article className="fb-card fb-subs-chart">
          <div className="fb-col-chart fb-subs-bars">
            {months.map((row) => (
              <div key={row.key} className="fb-col">
                <div className="fb-col-pair">
                  <i className="is-out" style={{ height: `${Math.round((row.value / chartMax) * 120)}px` }} title={formatMoney(-row.value, currency, locale)} />
                </div>
                <small>{row.label}</small>
              </div>
            ))}
          </div>
        </article>
        <article className="fb-card fb-subs-stats">
          <div className="fb-subs-count">{list.length}</div>
          <div className="fb-summary-row"><span>{locale === "ar" ? "الأيام الـ 30 القادمة" : "Next 30 days"}</span><b className="amount-negative">{formatMoney(-monthly, currency, locale)}</b></div>
          <div className="fb-summary-row"><span>{locale === "ar" ? "المتوسط الشهري" : "Monthly average"}</span><b className="amount-negative">{formatMoney(-(avg || monthly), currency, locale)}</b></div>
          <div className="fb-summary-row fb-summary-total"><span>{locale === "ar" ? "الأيام الـ 365 القادمة" : "Next 365 days"}</span><b className="amount-negative">{formatMoney(-monthly * 12, currency, locale)}</b></div>
          <p className="modal-note">{locale === "ar" ? "تُضاف الاشتراكات إلى المعاملات المجدولة." : "Subscriptions are added to scheduled transactions."}</p>
        </article>
      </div>
      <article className="fb-card fb-subs-list">
        {list.map((rule) => {
          const cycle = subscriptionCycle(rule.due_day, rule.starts_at);
          const color = cycle.pct >= 85 ? "#e53935" : cycle.pct >= 60 ? "#fb8c00" : "#43a047";
          const category = fbCategoryForName(`${rule.name} ${rule.category ?? ""}`);
          const Icon = category?.icon ?? Sparkles;
          const yearly = Math.abs(rule.amount_minor) * 12;
          return (
            <div key={rule.id} className="fb-sub-row">
              <div className="fb-sub-head">
                <div className="fb-sub-name">
                  <strong>{rule.name}</strong>
                  <i className="fb-cat-icon" style={{ background: category?.color ?? "#7e57c2" }}><Icon size={14} /></i>
                </div>
                <div className="fb-sub-actions">
                  <button type="button" onClick={onAdd} aria-label={locale === "ar" ? "تعديل" : "Edit"} disabled={working}><Pencil size={16} /></button>
                  <button type="button" onClick={() => void remove(rule.id)} aria-label={locale === "ar" ? "حذف" : "Delete"} disabled={working}><Trash2 size={16} /></button>
                </div>
              </div>
              <small>{fbTxnDate(cycle.start.toISOString())} — {fbTxnDate(cycle.end.toISOString())} · {cycle.pct}%</small>
              <div className="fb-debt-progress"><span style={{ width: `${cycle.pct}%`, background: color }} /></div>
              <div className="fb-sub-meta">
                <b>{formatMoney(rule.amount_minor, currency, locale)} {locale === "ar" ? "كل شهر" : "every month"}</b>
                <span>{formatMoney(rule.amount_minor, currency, locale)} / {locale === "ar" ? "شهر" : "mo"} = {formatMoney(yearly, currency, locale)} / {locale === "ar" ? "سنة" : "yr"}</span>
              </div>
            </div>
          );
        })}
        {!list.length ? (
          <div className="empty-state">
            <Sparkles size={22} />
            <span>{locale === "ar" ? "لا اشتراكات بعد. أضف نفقة وفعّل «هل هو اشتراك؟»." : "No subscriptions yet. Add an expense and enable “Is it a subscription?”."}</span>
            <button type="button" className="primary-button" onClick={onAdd}><Plus size={16} />{locale === "ar" ? "اشتراك جديد" : "New subscription"}</button>
          </div>
        ) : null}
      </article>
    </div>
  );
}

type CcardMeta = { limitMajor: number; interest: number; payDay: number; startDay: number; notes: string };
const CCARD_META_KEY = "wazen-ccard-meta";

function readCcardMeta(): Record<string, CcardMeta> {
  try {
    const raw = window.localStorage.getItem(CCARD_META_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, CcardMeta>;
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function writeCcardMeta(next: Record<string, CcardMeta>) {
  try { window.localStorage.setItem(CCARD_META_KEY, JSON.stringify(next)); } catch { /* ignore */ }
}

function isCreditCardAccount(account: { kind: string; name: string }) {
  return account.kind === "credit" || /card|credit|بطاقة/i.test(`${account.kind} ${account.name}`);
}

type PersonDebt = {
  id: string;
  kind: "debt" | "loan";
  person: string;
  amountMinor: number;
  paidMinor: number;
  spaceId: string;
  occurredOn: string;
  dueOn: string;
  notes: string;
};

const PERSON_DEBTS_KEY = "wazen-person-debts";

function readPersonDebts(): PersonDebt[] {
  try {
    const raw = window.localStorage.getItem(PERSON_DEBTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as PersonDebt[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writePersonDebts(rows: PersonDebt[]) {
  try { window.localStorage.setItem(PERSON_DEBTS_KEY, JSON.stringify(rows)); } catch { /* ignore */ }
}

function DebtsView({ data, locale, onOpenMember, onPayMember, onChanged }: {
  data: DashboardData;
  locale: Locale;
  onOpenMember: (memberId: string) => void;
  onPayMember: (memberId: string) => void;
  onChanged: WritePatch;
}) {
  const [rows, setRows] = useState<PersonDebt[]>(() => (typeof window === "undefined" ? [] : readPersonDebts()));
  const [filterOpen, setFilterOpen] = useState(true);
  const [sortBy, setSortBy] = useState("default");
  const [accountId, setAccountId] = useState("all");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [notesQ, setNotesQ] = useState("");
  const [showDebts, setShowDebts] = useState(true);
  const [showLoans, setShowLoans] = useState(true);
  const [creating, setCreating] = useState<"debt" | "loan" | null>(null);
  const [editing, setEditing] = useState<PersonDebt | null>(null);
  const [paying, setPaying] = useState<PersonDebt | null>(null);
  const currency = data.spaces[0]?.currency ?? "OMR";
  const scale = currencyScale(currency);
  const you = locale === "ar" ? "أنت" : "You";

  const persist = (next: PersonDebt[]) => {
    setRows(next);
    writePersonDebts(next);
  };

  const memberRows = data.members
    .map((member) => {
      const remain = member.due_minor - member.paid_minor;
      const base = Math.max(member.due_minor, member.paid_minor, 1);
      const progress = Math.min(100, Math.round((member.paid_minor / base) * 100));
      const kind: "debt" | "loan" = remain >= 0 ? "debt" : "loan";
      return {
        id: `member:${member.id}`,
        source: "member" as const,
        kind,
        title: remain >= 0
          ? (locale === "ar" ? `دين: ${member.display_name} ➜ الحساب` : `Debt: ${member.display_name} → account`)
          : (locale === "ar" ? `سلف: الحساب ➜ ${member.display_name}` : `Loan: account → ${member.display_name}`),
        amountMinor: Math.abs(member.due_minor),
        paidMinor: Math.abs(member.paid_minor),
        remainMinor: Math.abs(remain),
        progress,
        spaceId: member.space_id,
        occurredOn: "",
        notes: "",
        memberId: member.id,
      };
    })
    .filter((row) => row.remainMinor !== 0 || row.amountMinor > 0);

  const scopedSpaceIds = new Set(data.spaces.map((space) => space.id));
  const personRows = rows
    .filter((row) => scopedSpaceIds.has(row.spaceId))
    .map((row) => {
    const remain = Math.max(0, row.amountMinor - row.paidMinor);
    const progress = Math.min(100, Math.round((row.paidMinor / Math.max(row.amountMinor, 1)) * 100));
    return {
      id: row.id,
      source: "person" as const,
      kind: row.kind,
      title: row.kind === "debt"
        ? (locale === "ar" ? `دين: ${you} ➜ ${row.person}` : `Debt: ${you} → ${row.person}`)
        : (locale === "ar" ? `سلف: ${row.person} ➜ ${you}` : `Loan: ${row.person} → ${you}`),
      amountMinor: row.amountMinor,
      paidMinor: row.paidMinor,
      remainMinor: remain,
      progress,
      spaceId: row.spaceId,
      occurredOn: row.occurredOn,
      notes: row.notes,
      memberId: "",
      raw: row,
    };
  });

  const combined = [...personRows, ...memberRows]
    .filter((row) => scopedSpaceIds.has(row.spaceId))
    .filter((row) => accountId === "all" || row.spaceId === accountId)
    .filter((row) => {
      if (row.kind === "debt" && !showDebts) return false;
      if (row.kind === "loan" && !showLoans) return false;
      return true;
    })
    .filter((row) => {
      if (fromDate && row.occurredOn && row.occurredOn < fromDate) return false;
      if (toDate && row.occurredOn && row.occurredOn > toDate) return false;
      return true;
    })
    .filter((row) => !notesQ.trim() || `${row.title} ${row.notes}`.toLowerCase().includes(notesQ.trim().toLowerCase()))
    .sort((a, b) => {
      if (sortBy === "remain") return b.remainMinor - a.remainMinor;
      if (sortBy === "amount") return b.amountMinor - a.amountMinor;
      if (sortBy === "name") return a.title.localeCompare(b.title, locale === "ar" ? "ar" : "en");
      return 0;
    });

  const totalRemain = combined.reduce((sum, row) => sum + (row.kind === "debt" ? -row.remainMinor : row.remainMinor), 0);

  const clearFilters = () => {
    setSortBy("default");
    setAccountId("all");
    setFromDate("");
    setToDate("");
    setNotesQ("");
    setShowDebts(true);
    setShowLoans(true);
  };

  return (
    <div className="fb-txns-page">
      <article className="fb-card fb-ledger-card fb-txns-list">
        <div className="fb-ledger-head">
          <div className="fb-debt-fabs">
            <button type="button" className="fb-debt-fab is-loan" onClick={() => setCreating("loan")} aria-label={locale === "ar" ? "سلف جديد" : "New loan"}>+</button>
            <button type="button" className="fb-debt-fab is-debt" onClick={() => setCreating("debt")} aria-label={locale === "ar" ? "دين جديد" : "New debt"}>−</button>
          </div>
          <strong className="fb-scheduled-title">{locale === "ar" ? "ديون" : "Debts"}</strong>
          <button type="button" className="fb-filter-toggle" onClick={() => setFilterOpen((value) => !value)}><Search size={18} /></button>
        </div>
        <div className="fb-ledger-list">
          {combined.map((row) => {
            const positive = row.kind === "loan";
            return (
              <div key={row.id} className={`fb-debt-row is-${row.kind}`}>
                <i className="fb-cat-icon" style={{ background: positive ? "#43a047" : "#e53935" }}>
                  {positive ? <ArrowDownLeft size={16} /> : <ArrowUpRight size={16} />}
                </i>
                <div className="fb-debt-copy">
                  <strong>{row.title}</strong>
                  <div className="fb-debt-progress"><span style={{ width: `${row.progress}%`, background: positive ? "#43a047" : "#e53935" }} /></div>
                  <div className="fb-budget-amounts">
                    <span>{formatMoney(row.amountMinor, currency, locale)}</span>
                    <b>{formatMoney(row.paidMinor, currency, locale)}</b>
                    <b className={positive ? "amount-positive" : "amount-negative"}>{formatMoney(row.remainMinor, currency, locale)}</b>
                  </div>
                  <small>{row.progress}% · {locale === "ar" ? "المتبقي" : "Remaining"}: {formatMoney(row.remainMinor, currency, locale)}</small>
                </div>
                <div className="fb-debt-tools">
                  {row.source === "person" ? (
                    <>
                      <button type="button" onClick={() => setPaying(row.raw!)} aria-label={locale === "ar" ? "دفع" : "Pay"}><Plus size={15} /></button>
                      <button type="button" onClick={() => setEditing(row.raw!)} aria-label={locale === "ar" ? "تعديل" : "Edit"}><Pencil size={15} /></button>
                      <button type="button" onClick={() => persist(rows.filter((item) => item.id !== row.id))} aria-label={locale === "ar" ? "حذف" : "Delete"}><Trash2 size={15} /></button>
                    </>
                  ) : (
                    <>
                      <button type="button" onClick={() => onPayMember(row.memberId)} aria-label={locale === "ar" ? "سداد" : "Pay"}><Plus size={15} /></button>
                      <button type="button" onClick={() => onOpenMember(row.memberId)} aria-label={locale === "ar" ? "عرض" : "View"}><Eye size={15} /></button>
                    </>
                  )}
                </div>
              </div>
            );
          })}
          {!combined.length ? <p className="modal-note" style={{ padding: 16 }}>{locale === "ar" ? "لا ديون أو سلف ظاهرة." : "No debts or loans yet."}</p> : null}
        </div>
        <div className="fb-ledger-total">
          <b className={totalRemain < 0 ? "amount-negative" : "amount-positive"}>
            {locale === "ar" ? "المبلغ المتبقي (المجموع):" : "Remaining (total):"} {formatMoney(totalRemain, currency, locale)}
          </b>
        </div>
      </article>
      {filterOpen ? (
        <aside className="fb-card fb-txns-filter">
          <h3>{locale === "ar" ? "تصفية" : "Filter"}</h3>
          <label className="fb-filter-field">
            <span>{locale === "ar" ? "ترتيب بواسطة" : "Sort by"}</span>
            <select value={sortBy} onChange={(event) => setSortBy(event.target.value)}>
              <option value="default">{locale === "ar" ? "الافتراضي" : "Default"}</option>
              <option value="remain">{locale === "ar" ? "المتبقي" : "Remaining"}</option>
              <option value="amount">{locale === "ar" ? "المبلغ" : "Amount"}</option>
              <option value="name">{locale === "ar" ? "الاسم" : "Name"}</option>
            </select>
          </label>
          <label className="fb-filter-field">
            <span>{locale === "ar" ? "الحساب" : "Account"}</span>
            <select value={accountId} onChange={(event) => setAccountId(event.target.value)}>
              <option value="all">{locale === "ar" ? "جميع الحسابات" : "All accounts"}</option>
              {data.spaces.filter((space) => (space.status ?? "active") !== "archived").map((space) => (
                <option key={space.id} value={space.id}>{nameOf(space, locale)}</option>
              ))}
            </select>
          </label>
          <div className="fb-filter-dates">
            <label className="fb-filter-field"><span>{locale === "ar" ? "من" : "From"}</span><input type="date" value={fromDate} onChange={(event) => setFromDate(event.target.value)} /></label>
            <label className="fb-filter-field"><span>{locale === "ar" ? "إلى" : "To"}</span><input type="date" value={toDate} onChange={(event) => setToDate(event.target.value)} /></label>
          </div>
          <label className="fb-filter-field"><span>{locale === "ar" ? "ملاحظات" : "Notes"}</span><input value={notesQ} onChange={(event) => setNotesQ(event.target.value)} /></label>
          <div className="fb-filter-group">
            <label><input type="checkbox" checked={showDebts} onChange={(event) => setShowDebts(event.target.checked)} />{locale === "ar" ? "ديون" : "Debts"}</label>
            <label><input type="checkbox" checked={showLoans} onChange={(event) => setShowLoans(event.target.checked)} />{locale === "ar" ? "سلف" : "Loans"}</label>
          </div>
          <button type="button" className="text-link fb-filter-cancel" onClick={clearFilters}>{locale === "ar" ? "إلغاء" : "Clear"}</button>
        </aside>
      ) : null}
      {(creating || editing) ? (
        <PersonDebtModal
          data={data}
          locale={locale}
          kind={creating ?? editing!.kind}
          existing={editing}
          onClose={() => { setCreating(null); setEditing(null); }}
          onSaved={(row) => {
            persist(editing ? rows.map((item) => item.id === row.id ? row : item) : [row, ...rows]);
            setCreating(null);
            setEditing(null);
          }}
        />
      ) : null}
      {paying ? (
        <PersonDebtPayModal
          data={data}
          locale={locale}
          debt={paying}
          onClose={() => setPaying(null)}
          onSaved={async (paidMajor) => {
            const paidMinor = Math.round(paidMajor * scale);
            const nextPaid = Math.min(paying.amountMinor, paying.paidMinor + paidMinor);
            persist(rows.map((item) => item.id === paying.id ? { ...item, paidMinor: nextPaid } : item));
            const space = data.spaces.find((item) => item.id === paying.spaceId);
            if (space && paidMajor > 0) {
              try {
                await apiFetch("/api/dashboard", {
                  method: "POST",
                  headers: { "content-type": "application/json" },
                  body: JSON.stringify({
                    action: "addTransaction",
                    idempotencyKey: crypto.randomUUID(),
                    spaceId: paying.spaceId,
                    kind: paying.kind === "debt" ? "expense" : "income",
                    allocation: "general",
                    description: locale === "ar"
                      ? (paying.kind === "debt" ? `سداد دين لـ ${paying.person}` : `تحصيل سلف من ${paying.person}`)
                      : (paying.kind === "debt" ? `Debt payment to ${paying.person}` : `Loan collection from ${paying.person}`),
                    amount: paidMajor.toFixed(3),
                    occurredAt: dateInputToOccurredAt(todayDateInput()),
                  }),
                }).then(async (response) => {
                  const result = await response.json() as Partial<DashboardData>;
                  if (response.ok) onChanged(result, { sync: "force" });
                });
              } catch { /* ignore posting failure; local debt still updated */ }
            }
            setPaying(null);
          }}
        />
      ) : null}
    </div>
  );
}

function PersonDebtModal({ data, locale, kind, existing, onClose, onSaved }: {
  data: DashboardData;
  locale: Locale;
  kind: "debt" | "loan";
  existing: PersonDebt | null;
  onClose: () => void;
  onSaved: (row: PersonDebt) => void;
}) {
  const spaces = data.spaces.filter((space) => (space.status ?? "active") !== "archived");
  const currency = spaces[0]?.currency ?? "OMR";
  const [amount, setAmount] = useState(existing ? String(currencyMajor(existing.amountMinor, currency)) : "");
  const [paid, setPaid] = useState(existing ? String(currencyMajor(existing.paidMinor, currency)) : "0");
  const [person, setPerson] = useState(existing?.person ?? "");
  const [spaceId, setSpaceId] = useState(existing?.spaceId ?? spaces[0]?.id ?? "");
  const [occurredOn, setOccurredOn] = useState(existing?.occurredOn ?? todayDateInput());
  const [dueOn, setDueOn] = useState(existing?.dueOn ?? todayDateInput());
  const [notes, setNotes] = useState(existing?.notes ?? "");
  const scale = currencyScale(currency);

  return (
    <Modal title={existing
      ? (kind === "debt" ? (locale === "ar" ? "تعديل الدين" : "Edit debt") : (locale === "ar" ? "تعديل السلف" : "Edit loan"))
      : (kind === "debt" ? (locale === "ar" ? "دين جديد" : "New debt") : (locale === "ar" ? "سلف جديد" : "New loan"))}
      onClose={onClose}
    >
      <form
        className={`modal-form add-txn-modal ${kind === "loan" ? "is-income" : "is-expense"}`}
        onSubmit={(event) => {
          event.preventDefault();
          const amountMinor = Math.round(Number(amount) * scale);
          const paidMinor = Math.min(amountMinor, Math.max(0, Math.round(Number(paid) * scale)));
          if (!(amountMinor > 0) || !person.trim() || !spaceId) return;
          onSaved({
            id: existing?.id ?? crypto.randomUUID(),
            kind,
            person: person.trim(),
            amountMinor,
            paidMinor,
            spaceId,
            occurredOn,
            dueOn,
            notes: notes.trim(),
          });
        }}
      >
        <div className="fb-when">
          <label><span>{locale === "ar" ? "القيمة" : "Amount"}</span><input inputMode="decimal" required value={amount} onChange={(event) => setAmount(event.target.value)} /></label>
          {existing ? <label><span>{locale === "ar" ? "المبلغ المدفوع بالفعل" : "Already paid"}</span><input inputMode="decimal" value={paid} onChange={(event) => setPaid(event.target.value)} /></label> : null}
        </div>
        <label>
          <span>{locale === "ar" ? "الحساب" : "Account"}</span>
          <select value={spaceId} onChange={(event) => setSpaceId(event.target.value)} required>
            {spaces.map((space) => <option key={space.id} value={space.id}>{nameOf(space, locale)}</option>)}
          </select>
        </label>
        <div className="fb-when">
          <label><span>{locale === "ar" ? "التاريخ" : "Date"}</span><input type="date" value={occurredOn} onChange={(event) => setOccurredOn(event.target.value)} /></label>
          <label><span>{locale === "ar" ? "تاريخ الاستحقاق" : "Due date"}</span><input type="date" value={dueOn} onChange={(event) => setDueOn(event.target.value)} /></label>
        </div>
        <label>
          <span>{kind === "debt" ? (locale === "ar" ? "إلى" : "To") : (locale === "ar" ? "من" : "From")}</span>
          <input required value={person} onChange={(event) => setPerson(event.target.value)} placeholder={locale === "ar" ? "الاسم" : "Name"} />
        </label>
        <label>
          <span>{locale === "ar" ? "ملاحظات (اختياري)" : "Notes (optional)"}</span>
          <textarea rows={3} value={notes} onChange={(event) => setNotes(event.target.value)} />
        </label>
        <div className="fb-add-actions">
          <button type="button" className="text-link" onClick={onClose}>{locale === "ar" ? "إلغاء" : "Cancel"}</button>
          <button type="submit" className="primary-button">{locale === "ar" ? "حفظ" : "Save"}</button>
        </div>
      </form>
    </Modal>
  );
}

function PersonDebtPayModal({ data, locale, debt, onClose, onSaved }: {
  data: DashboardData;
  locale: Locale;
  debt: PersonDebt;
  onClose: () => void;
  onSaved: (paidMajor: number) => void | Promise<void>;
}) {
  const remain = Math.max(0, debt.amountMinor - debt.paidMinor);
  const currency = data.spaces.find((space) => space.id === debt.spaceId)?.currency ?? "OMR";
  const [amount, setAmount] = useState(currencyMajor(remain, currency).toFixed(3));
  const [occurredOn, setOccurredOn] = useState(todayDateInput());
  const [occurredTime, setOccurredTime] = useState(() => new Date().toTimeString().slice(0, 5));
  const [notes, setNotes] = useState("");
  void occurredOn;
  void occurredTime;
  void notes;

  return (
    <Modal title={debt.kind === "loan" ? (locale === "ar" ? "الدفع (سلف)" : "Payment (loan)") : (locale === "ar" ? "الدفع (دين)" : "Payment (debt)")} onClose={onClose}>
      <form
        className={`modal-form add-txn-modal ${debt.kind === "loan" ? "is-income" : "is-expense"}`}
        onSubmit={(event) => {
          event.preventDefault();
          const value = Number(amount);
          if (!(value > 0)) return;
          void onSaved(value);
        }}
      >
        <p className="modal-note">{debt.kind === "loan"
          ? (locale === "ar" ? `سلف من ${debt.person}` : `Loan from ${debt.person}`)
          : (locale === "ar" ? `دين لـ ${debt.person}` : `Debt to ${debt.person}`)}</p>
        <label><span>{locale === "ar" ? "القيمة" : "Amount"}</span><input inputMode="decimal" required value={amount} onChange={(event) => setAmount(event.target.value)} /></label>
        <div className="fb-when">
          <label><span>{locale === "ar" ? "التاريخ" : "Date"}</span><input type="date" value={occurredOn} onChange={(event) => setOccurredOn(event.target.value)} /></label>
          <label><span>{locale === "ar" ? "الوقت" : "Time"}</span><input type="time" value={occurredTime} onChange={(event) => setOccurredTime(event.target.value)} /></label>
        </div>
        <label><span>{locale === "ar" ? "ملاحظات" : "Notes"}</span><textarea rows={3} value={notes} onChange={(event) => setNotes(event.target.value)} /></label>
        <div className="fb-add-actions">
          <button type="button" className="text-link" onClick={onClose}>{locale === "ar" ? "إلغاء" : "Cancel"}</button>
          <button type="submit" className="primary-button">{locale === "ar" ? "حفظ" : "Save"}</button>
        </div>
      </form>
    </Modal>
  );
}

function isWeeklyBudget(rule: NonNullable<DashboardData["personalRules"]>[number]) {
  return /week|أسبوع/i.test(`${rule.schedule ?? ""} ${rule.category ?? ""}`);
}

function BudgetsView({ data, locale, onAddExpense, onChanged }: {
  data: DashboardData;
  locale: Locale;
  onAddExpense: (hint: { name: string; remainMinor: number; currency: string; categoryId?: string }) => void;
  onChanged: WritePatch;
}) {
  const [weekOffset, setWeekOffset] = useState(0);
  const [monthOffset, setMonthOffset] = useState(0);
  const [detailOffset, setDetailOffset] = useState(0);
  const [creating, setCreating] = useState<"week" | "month" | null>(null);
  const [editing, setEditing] = useState<NonNullable<DashboardData["personalRules"]>[number] | null>(null);
  const [detail, setDetail] = useState<{ rule: NonNullable<DashboardData["personalRules"]>[number]; period: "week" | "month" } | null>(null);
  const [working, setWorking] = useState(false);
  const currency = data.spaces[0]?.currency ?? "OMR";
  const now = new Date();
  const weekStart = new Date(now);
  weekStart.setDate(now.getDate() - ((now.getDay() + 6) % 7) + weekOffset * 7);
  weekStart.setHours(0, 0, 0, 0);
  const weekEnd = new Date(weekStart);
  weekEnd.setDate(weekStart.getDate() + 6);
  const monthCursor = new Date(now.getFullYear(), now.getMonth() + monthOffset, 1);
  const monthStart = new Date(monthCursor.getFullYear(), monthCursor.getMonth(), 1);
  const monthEnd = new Date(monthCursor.getFullYear(), monthCursor.getMonth() + 1, 0);
  const rules = (data.personalRules ?? []).filter((rule) => rule.status === "active" && rule.kind !== "income" && !isSubscriptionRule(rule));
  const spendBetween = (from: Date, to: Date, name: string) => data.transactions
    .filter((row) => isLiveTransaction(row) && (row.kind === "expense" || row.kind === "reimbursement"))
    .filter((row) => {
      const at = new Date(row.occurred_at);
      const label = `${row.description_ar} ${row.description_en}`;
      return at >= from && at <= to && (label.includes(name) || name.includes(label.slice(0, 12)));
    })
    .reduce((sum, row) => sum + Math.abs(row.amount_minor), 0);

  const buildRows = (period: "week" | "month") => {
    const from = period === "week" ? weekStart : monthStart;
    const to = period === "week" ? weekEnd : monthEnd;
    const source = rules.filter((rule) => period === "week" ? isWeeklyBudget(rule) : !isWeeklyBudget(rule));
    return source.map((rule) => {
      const limit = period === "week"
        ? (rule.amount_minor || Math.round((rule.total_minor || 0) / 4) || 0)
        : (rule.amount_minor || rule.total_minor || 0);
      const spent = spendBetween(from, to, rule.name) || (period === "month" ? rule.paid_minor : 0);
      const safeLimit = Math.max(limit, 1);
      return {
        rule,
        from,
        to,
        spent,
        limit: limit || spent,
        progress: Math.min(100, Math.round((spent / safeLimit) * 100)),
        remain: Math.max(0, (limit || spent) - spent),
      };
    });
  };
  const weekly = buildRows("week");
  const monthly = buildRows("month");
  const monthSpent = monthly.reduce((sum, row) => sum + row.spent, 0);
  const monthLimit = monthly.reduce((sum, row) => sum + row.limit, 0);

  const remove = async (ruleId: string) => {
    if (!window.confirm(locale === "ar" ? "حذف هذه الميزانية؟" : "Delete this budget?")) return;
    setWorking(true);
    try {
      const response = await apiFetch("/api/dashboard", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "deletePersonalRule", idempotencyKey: crypto.randomUUID(), ruleId }),
      });
      const result = await response.json() as Partial<DashboardData> & { error?: string };
      if (!response.ok) throw new Error(dashboardError(result.error ?? "DELETE_FAILED", locale));
      onChanged({}, { sync: "force" });
    } catch (caught) {
      window.alert(caught instanceof Error ? caught.message : "DELETE_FAILED");
    } finally {
      setWorking(false);
    }
  };

  if (detail) {
    const from = (() => {
      if (detail.period === "week") {
        const start = new Date(now);
        start.setDate(now.getDate() - ((now.getDay() + 6) % 7) + (weekOffset + detailOffset) * 7);
        start.setHours(0, 0, 0, 0);
        return start;
      }
      return new Date(now.getFullYear(), now.getMonth() + monthOffset + detailOffset, 1);
    })();
    const to = detail.period === "week"
      ? new Date(from.getFullYear(), from.getMonth(), from.getDate() + 6)
      : new Date(from.getFullYear(), from.getMonth() + 1, 0);
    const limit = detail.period === "week" ? detail.rule.amount_minor : (detail.rule.amount_minor || detail.rule.total_minor || 0);
    const rows = sortTransactionsNewest(
      data.transactions.filter((row) => {
        if (!isLiveTransaction(row) || !(row.kind === "expense" || row.kind === "reimbursement")) return false;
        const at = new Date(row.occurred_at);
        const label = `${row.description_ar} ${row.description_en}`;
        return at >= from && at <= to && label.includes(detail.rule.name);
      })
    );
    const future = (data.personalOccurrences ?? [])
      .filter((row) => row.status !== "skipped" && row.rule_id === detail.rule.id)
      .filter((row) => {
        const day = new Date(row.due_at);
        return day >= from && day <= to;
      })
      .reduce((sum, row) => sum + Math.abs(row.expected_minor), 0);
    const spent = rows.reduce((sum, row) => sum + Math.abs(row.amount_minor), 0);
    const remain = Math.max(0, limit - spent);
    const days = Math.max(1, Math.round((to.getTime() - from.getTime()) / 86400000) + 1);
    let running = 0;
    const spark: number[] = [];
    const labels: string[] = [];
    for (let index = 0; index < days; index += 1) {
      const day = new Date(from);
      day.setDate(from.getDate() + index);
      const key = `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, "0")}-${String(day.getDate()).padStart(2, "0")}`;
      running += rows.filter((row) => String(row.occurred_at).slice(0, 10) === key).reduce((sum, row) => sum + Math.abs(row.amount_minor), 0);
      spark.push(running);
      labels.push(day.toLocaleDateString(locale === "ar" ? "ar-OM" : "en-GB", { day: "numeric", month: "short" }));
    }
    const category = fbCategoryForName(detail.rule.name);
    const Icon = category?.icon ?? PiggyBank;
    const totalPlusFuture = spent + future;
    return (
      <div className="fb-txns-page">
        <article className="fb-card fb-ledger-card fb-txns-list">
          <div className="fb-ledger-head fb-budget-detail-head">
            <button type="button" className="fb-ledger-more" onClick={() => { setDetail(null); setDetailOffset(0); }}>‹</button>
            <div className="fb-ledger-month">
              <button type="button" onClick={() => setDetailOffset((n) => n - 1)}>‹</button>
              <div className="fb-budget-detail-title">
                <i className="fb-cat-icon" style={{ background: category?.color ?? "#7e57c2" }}><Icon size={16} /></i>
                <strong>{detail.rule.name}</strong>
                <small>{fbTxnDate(from.toISOString())} — {fbTxnDate(to.toISOString())}</small>
              </div>
              <button type="button" onClick={() => setDetailOffset((n) => n + 1)}>›</button>
            </div>
            <button
              type="button"
              className="primary-button compact"
              onClick={() => onAddExpense({ name: detail.rule.name, remainMinor: remain, currency, categoryId: category?.id })}
            >
              <Plus size={14} />
            </button>
          </div>
          <div className="fb-budget-chart">
            <BudgetLimitChart points={spark} limit={Math.max(limit, 1)} labels={labels} currency={currency} locale={locale} />
          </div>
          <div className="fb-budget-detail-summary">
            <div className="fb-summary-row"><span>{locale === "ar" ? "المجموع" : "Total"}</span><b>{formatMoney(0, currency, locale)}</b></div>
            <div className="fb-summary-row"><span>{locale === "ar" ? "المجموع + المستقبل" : "Total + future"}</span><b className="amount-negative">{formatMoney(-totalPlusFuture, currency, locale)}</b></div>
            <div className="fb-summary-row"><span>{locale === "ar" ? "معاملات" : "Transactions"}</span><b>{rows.length}{future > 0 ? ` (+1)` : ""}</b></div>
            <div className="fb-summary-row"><span>{locale === "ar" ? "المبلغ المتبقي" : "Remaining"}</span><b>{formatMoney(remain, currency, locale)}</b></div>
          </div>
          <FbLedgerRows rows={rows} data={data} locale={locale} onChanged={onChanged} />
        </article>
      </div>
    );
  }

  const section = (period: "week" | "month", title: string, rows: ReturnType<typeof buildRows>, offset: number, setOffset: (fn: (n: number) => number) => void) => (
    <section className="fb-card fb-budget-section">
      <div className="fb-ledger-month">
        <button type="button" onClick={() => setOffset((n) => n - 1)}>‹</button>
        <strong>{title}</strong>
        <button type="button" onClick={() => setOffset((n) => n + 1)}>›</button>
        <button type="button" className="text-link" onClick={() => setCreating(period)}>+ {locale === "ar" ? "ميزانية" : "Budget"}</button>
      </div>
      {rows.map((row) => {
        const category = fbCategoryForName(row.rule.name);
        const Icon = category?.icon ?? PiggyBank;
        return (
          <article key={row.rule.id} className="fb-budget-card">
            <button type="button" className="fb-budget-main" onClick={() => setDetail({ rule: row.rule, period })}>
              <header>
                <div className="fb-budget-name">
                  <i className="fb-cat-icon" style={{ background: category?.color ?? "#43a047" }}><Icon size={14} /></i>
                  <strong>{row.rule.name}</strong>
                </div>
                <span>{row.progress}%</span>
              </header>
              <small>{fbTxnDate(row.from.toISOString())} — {fbTxnDate(row.to.toISOString())}</small>
              <div className="fb-debt-progress"><span style={{ width: `${row.progress}%`, background: row.progress >= 90 ? "#e53935" : "#43a047" }} /></div>
              <div className="fb-budget-amounts">
                <span>{formatMoney(row.limit, currency, locale)}</span>
                <b className="amount-negative">{formatMoney(row.spent, currency, locale)}</b>
                <b>{formatMoney(row.remain, currency, locale)}</b>
              </div>
              <p>{locale === "ar" ? "المبلغ المتبقي:" : "Remaining:"} <strong>{formatMoney(row.remain, currency, locale)}</strong></p>
            </button>
            <div className="fb-budget-actions">
              <button type="button" onClick={() => setEditing(row.rule)} aria-label={locale === "ar" ? "تعديل" : "Edit"} disabled={working}><Pencil size={15} /></button>
              <button type="button" onClick={() => void remove(row.rule.id)} aria-label={locale === "ar" ? "حذف" : "Delete"} disabled={working}><Trash2 size={15} /></button>
            </div>
          </article>
        );
      })}
      {!rows.length ? <p className="modal-note">{locale === "ar" ? "لا ميزانيات في هذا القسم." : "No budgets in this section."}</p> : null}
      {period === "month" && rows.length ? (
        <div className="fb-ledger-total"><b>{formatMoney(monthLimit, currency, locale)} / {formatMoney(monthSpent, currency, locale)}</b></div>
      ) : null}
      <span className="fb-budget-offset-hint">{offset === 0 ? "" : (locale === "ar" ? `إزاحة: ${offset}` : `Offset: ${offset}`)}</span>
    </section>
  );

  return (
    <div className="fb-budgets-page">
      {section("week", locale === "ar" ? "الميزانيات الأسبوعية" : "Weekly budgets", weekly, weekOffset, setWeekOffset)}
      {section("month", locale === "ar" ? "الميزانيات الشهرية" : "Monthly budgets", monthly, monthOffset, setMonthOffset)}
      {(creating || editing) ? (
        <BudgetEditModal
          data={data}
          locale={locale}
          period={creating ?? (editing && isWeeklyBudget(editing) ? "week" : "month")}
          existing={editing}
          onClose={() => { setCreating(null); setEditing(null); }}
          onSaved={(patch) => { onChanged(patch, { sync: "force" }); setCreating(null); setEditing(null); }}
        />
      ) : null}
    </div>
  );
}

function BudgetEditModal({ data, locale, period, existing, onClose, onSaved }: {
  data: DashboardData;
  locale: Locale;
  period: "week" | "month";
  existing: NonNullable<DashboardData["personalRules"]>[number] | null;
  onClose: () => void;
  onSaved: (patch: Partial<DashboardData>) => void;
}) {
  const personal = data.spaces.find((space) => space.type === "personal") ?? data.spaces[0];
  const categories = FB_CATEGORIES.filter((item) => item.kind === "expense");
  const [amount, setAmount] = useState(existing ? String(currencyMajor(existing.amount_minor, personal?.currency ?? "OMR")) : "");
  const [categoryId, setCategoryId] = useState(() => {
    const match = categories.find((item) => existing && (existing.name.includes(item.ar) || existing.name.includes(item.en)));
    return match?.id ?? categories[0]?.id ?? "fun";
  });
  const [spaceId, setSpaceId] = useState(existing?.space_id ?? personal?.id ?? "");
  const [duration, setDuration] = useState(period === "week" ? "week" : "month");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const selected = categories.find((item) => item.id === categoryId);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!personal && !spaceId) {
      setError(locale === "ar" ? "أنشئ حساباً أولاً." : "Create an account first.");
      return;
    }
    const value = Number(amount);
    if (!(value > 0)) {
      setError(locale === "ar" ? "أدخل مبلغ الميزانية." : "Enter the budget amount.");
      return;
    }
    setSaving(true);
    setError("");
    try {
      const name = locale === "ar" ? (selected?.ar ?? "ميزانية") : (selected?.en ?? "Budget");
      const category = duration === "week" ? "week" : (selected?.id ?? "month");
      const startsAt = todayDateInput();
      const body = existing
        ? {
            action: "updatePersonalRule",
            idempotencyKey: crypto.randomUUID(),
            ruleId: existing.id,
            name,
            amountMode: "fixed",
            schedule: "monthly",
            amount: value.toFixed(3),
            dueDay: existing.due_day || 1,
            startsAt: existing.starts_at || startsAt,
            durationMonths: duration === "week" ? 0 : 1,
            category,
          }
        : {
            action: "addPersonalRule",
            idempotencyKey: crypto.randomUUID(),
            spaceId: spaceId || personal!.id,
            kind: "expense",
            name,
            amountMode: "fixed",
            schedule: "monthly",
            amount: value.toFixed(3),
            dueDay: 1,
            startsAt,
            durationMonths: duration === "week" ? 0 : 1,
            category,
          };
      const response = await apiFetch("/api/dashboard", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      const result = await response.json() as Partial<DashboardData> & { error?: string };
      if (!response.ok) throw new Error(dashboardError(result.error ?? "SAVE_FAILED", locale));
      onSaved(result);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "SAVE_FAILED");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal title={existing ? (locale === "ar" ? "تحرير الميزانية" : "Edit budget") : (locale === "ar" ? "إنشاء ميزانية جديدة" : "Create new budget")} onClose={onClose}>
      <form className="modal-form add-txn-modal" onSubmit={(event) => void submit(event)}>
        <p className="modal-note">{duration === "week" ? (locale === "ar" ? "المعدل: الميزانية الأسبوعية" : "Frequency: weekly budget") : (locale === "ar" ? "المعدل: الميزانية الشهرية" : "Frequency: monthly budget")}</p>
        <label>
          <span>{locale === "ar" ? "مبلغ الميزانية" : "Budget amount"}</span>
          <input inputMode="decimal" required value={amount} onChange={(event) => setAmount(event.target.value)} />
        </label>
        <label>
          <span>{locale === "ar" ? "الفئة" : "Category"}</span>
          <select value={categoryId} onChange={(event) => setCategoryId(event.target.value)}>
            {categories.map((item) => <option key={item.id} value={item.id}>{locale === "ar" ? item.ar : item.en}</option>)}
          </select>
        </label>
        <label>
          <span>{locale === "ar" ? "الحساب" : "Account"}</span>
          <select value={spaceId} onChange={(event) => setSpaceId(event.target.value)}>
            <option value={personal?.id ?? ""}>{locale === "ar" ? "جميع الحسابات" : "All accounts"}</option>
            {data.spaces.filter((space) => (space.status ?? "active") !== "archived").map((space) => (
              <option key={space.id} value={space.id}>{nameOf(space, locale)}</option>
            ))}
          </select>
        </label>
        <label>
          <span>{locale === "ar" ? "المدة" : "Duration"}</span>
          <select value={duration} onChange={(event) => setDuration(event.target.value as "week" | "month")}>
            <option value="week">{locale === "ar" ? "1 أسبوع" : "1 week"}</option>
            <option value="month">{locale === "ar" ? "1 شهر" : "1 month"}</option>
          </select>
        </label>
        {error ? <p className="form-error">{error}</p> : null}
        <div className="fb-add-actions">
          <button type="button" className="text-link" onClick={onClose}>{locale === "ar" ? "إلغاء" : "Cancel"}</button>
          <button type="submit" className="primary-button" disabled={saving}>{saving ? (locale === "ar" ? "جارٍ الحفظ…" : "Saving…") : (locale === "ar" ? "حفظ" : "Save")}</button>
        </div>
      </form>
    </Modal>
  );
}

function CreditCardsView({ data, locale, onAddExpense, onChanged }: {
  data: DashboardData;
  locale: Locale;
  onAddExpense: () => void;
  onChanged: WritePatch;
}) {
  const [meta, setMeta] = useState<Record<string, CcardMeta>>(() => (typeof window === "undefined" ? {} : readCcardMeta()));
  const [menuId, setMenuId] = useState<string | null>(null);
  const [editing, setEditing] = useState<NonNullable<DashboardData["personalAccounts"]>[number] | null>(null);
  const [creating, setCreating] = useState(false);
  const [paying, setPaying] = useState<NonNullable<DashboardData["personalAccounts"]>[number] | null>(null);
  const [transferFrom, setTransferFrom] = useState<string | null>(null);
  const [ledgerCard, setLedgerCard] = useState<NonNullable<DashboardData["personalAccounts"]>[number] | null>(null);
  const [working, setWorking] = useState(false);
  const personal = data.spaces.find((space) => space.type === "personal");
  const currency = personal?.currency ?? data.spaces[0]?.currency ?? "OMR";
  const cards = (data.personalAccounts ?? []).filter(isCreditCardAccount);
  const dueTotal = cards.reduce((sum, card) => sum + Math.min(0, Number(card.balance_minor ?? card.opening_minor ?? 0)), 0);
  const monthStart = new Date();
  monthStart.setDate(1);
  const monthEnd = new Date(monthStart.getFullYear(), monthStart.getMonth() + 1, 0);
  const scale = currencyScale(currency);

  const saveMeta = (accountId: string, patch: Partial<CcardMeta>) => {
    const defaults: CcardMeta = { limitMajor: 2000, interest: 0, payDay: 5, startDay: 1, notes: "" };
    const next = { ...meta, [accountId]: { ...defaults, ...(meta[accountId] ?? {}), ...patch } };
    setMeta(next);
    writeCcardMeta(next);
  };

  const remove = async (card: NonNullable<DashboardData["personalAccounts"]>[number]) => {
    if (!window.confirm(locale === "ar" ? "حذف بطاقة الائتمان؟" : "Delete this credit card?")) return;
    setWorking(true);
    try {
      const response = await apiFetch("/api/dashboard", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "deletePersonalAccount", idempotencyKey: crypto.randomUUID(), accountId: card.id }),
      });
      const result = await response.json() as Partial<DashboardData> & { error?: string };
      if (!response.ok) throw new Error(dashboardError(result.error ?? "DELETE_FAILED", locale));
      const nextMeta = { ...meta };
      delete nextMeta[card.id];
      setMeta(nextMeta);
      writeCcardMeta(nextMeta);
      onChanged({}, { sync: "force" });
    } catch (caught) {
      window.alert(caught instanceof Error ? caught.message : "DELETE_FAILED");
    } finally {
      setWorking(false);
      setMenuId(null);
    }
  };

  if (ledgerCard) {
    const rows = sortTransactionsNewest(
      data.transactions.filter((row) => isListedTransaction(row) && (row.account_id === ledgerCard.id || (row.space_id === ledgerCard.space_id && transactionName(row, locale).includes(ledgerCard.name))))
    ).slice(0, 80);
    const bal = Number(ledgerCard.balance_minor ?? ledgerCard.opening_minor ?? 0);
    return (
      <div className="fb-txns-page">
        <article className="fb-card fb-ledger-card fb-txns-list">
          <div className="fb-ledger-head">
            <button type="button" className="fb-ledger-more" onClick={() => setLedgerCard(null)}>‹</button>
            <strong className="fb-scheduled-title">{ledgerCard.name}</strong>
            <button type="button" className="primary-button compact" onClick={onAddExpense}><Plus size={14} /></button>
          </div>
          <div className="fb-ledger-total">
            <span>{locale === "ar" ? `معاملات: ${rows.length}` : `Transactions: ${rows.length}`}</span>
            <span>{locale === "ar" ? "المبلغ المستحق" : "Amount due"}: <b className="amount-negative">{formatMoney(Math.min(0, bal), currency, locale)}</b></span>
          </div>
          <FbLedgerRows rows={rows} data={data} locale={locale} onChanged={onChanged} />
        </article>
      </div>
    );
  }

  return (
    <div className="fb-ccards-page">
      <article className="fb-card fb-ccards-due">
        <span>{locale === "ar" ? "المبلغ المستحق:" : "Amount due:"}</span>
        <b className={dueTotal < 0 ? "amount-negative" : ""}>{formatMoney(dueTotal, currency, locale)}</b>
        <button type="button" className="secondary-button compact" onClick={() => setCreating(true)}><Plus size={14} />{locale === "ar" ? "بطاقة" : "Card"}</button>
      </article>
      {cards.map((card) => {
        const bal = Number(card.balance_minor ?? card.opening_minor ?? 0);
        const due = Math.abs(Math.min(0, bal));
        const cardMeta = meta[card.id] ?? { limitMajor: 2000, interest: 0, payDay: 5, startDay: 1, notes: "" };
        const limitMinor = Math.round(cardMeta.limitMajor * scale);
        const used = Math.min(limitMinor, due);
        const remain = Math.max(0, limitMinor - used);
        const pct = limitMinor > 0 ? Math.min(100, Math.round((used / limitMinor) * 100)) : 0;
        const barColor = pct >= 85 ? "#e53935" : pct >= 50 ? "#fb8c00" : "#43a047";
        return (
          <article key={card.id} className="fb-card fb-ccard">
            <header className="fb-ccard-head">
              <div>
                <strong>{card.name}</strong>
                <small>{fbTxnDate(monthStart.toISOString())} — {fbTxnDate(monthEnd.toISOString())}</small>
              </div>
              <b className={bal < 0 ? "amount-negative" : "amount-positive"}>{formatMoney(bal, currency, locale)}</b>
            </header>
            <div className="fb-ccard-progress">
              <div className="fb-debt-progress"><span style={{ width: `${pct}%`, background: barColor }} /></div>
              <small>{pct}%</small>
            </div>
            <div className="fb-ccard-metrics">
              <div><span>{locale === "ar" ? "الحد الأقصى" : "Limit"}</span><b>{formatMoney(limitMinor, currency, locale)}</b></div>
              <div><span>{locale === "ar" ? "المبلغ المتبقي" : "Remaining"}</span><b>{formatMoney(remain, currency, locale)}</b></div>
              <div><span>{locale === "ar" ? "المبلغ المستحق" : "Amount due"}</span><b className="amount-negative">{formatMoney(due, currency, locale)}</b></div>
            </div>
            <footer className="fb-ccard-tools">
              <button type="button" className="item-mini" onClick={() => setMenuId((current) => current === card.id ? null : card.id)} aria-label="more"><MoreVertical size={16} /></button>
              <button type="button" className="item-mini" onClick={() => setTransferFrom(card.space_id)} aria-label="transfer"><ArrowLeftRight size={16} /></button>
              <button type="button" className="item-mini" onClick={() => setPaying(card)} aria-label="pay"><CreditCard size={16} /></button>
              <button type="button" className="item-mini" onClick={() => setLedgerCard(card)} aria-label="ledger"><Eye size={16} /></button>
              <button type="button" className="item-mini" onClick={onAddExpense} aria-label="add"><Plus size={16} /></button>
              {menuId === card.id ? (
                <div className="fb-ledger-menu fb-account-menu-pop">
                  <button type="button" onClick={() => { setEditing(card); setMenuId(null); }}>{locale === "ar" ? "تعديل بطاقة الائتمان" : "Edit credit card"}</button>
                  <button type="button" onClick={() => void remove(card)} disabled={working}>{locale === "ar" ? "حذف بطاقة الائتمان" : "Delete credit card"}</button>
                </div>
              ) : null}
            </footer>
          </article>
        );
      })}
      {!cards.length ? (
        <div className="empty-state">
          <CreditCard size={22} />
          <span>{locale === "ar" ? "لا بطاقات ائتمان بعد." : "No credit cards yet."}</span>
          <button type="button" className="primary-button" onClick={() => setCreating(true)}><Plus size={16} />{locale === "ar" ? "بطاقة جديدة" : "New card"}</button>
        </div>
      ) : null}
      {(creating || editing) ? (
        <CreditCardEditModal
          data={data}
          locale={locale}
          existing={editing}
          meta={editing ? (meta[editing.id] ?? { limitMajor: 2000, interest: 0, payDay: 5, startDay: 1, notes: "" }) : { limitMajor: 2000, interest: 0, payDay: 5, startDay: 1, notes: "" }}
          onClose={() => { setCreating(false); setEditing(null); }}
          onSaved={(accountId, nextMeta, patch) => {
            if (accountId) saveMeta(accountId, nextMeta);
            onChanged(patch, { sync: "force" });
            setCreating(false);
            setEditing(null);
          }}
        />
      ) : null}
      {paying ? (
        <CreditCardPaymentModal
          data={data}
          locale={locale}
          card={paying}
          due={Math.abs(Math.min(0, Number(paying.balance_minor ?? paying.opening_minor ?? 0)))}
          onClose={() => setPaying(null)}
          onSaved={(patch) => { onChanged(patch, { sync: "force" }); setPaying(null); }}
        />
      ) : null}
      {transferFrom ? (
        <AccountTransferModal
          data={data}
          locale={locale}
          fromSpaceId={transferFrom}
          onClose={() => setTransferFrom(null)}
          onSaved={(next) => { onChanged(next, { sync: "force" }); setTransferFrom(null); }}
        />
      ) : null}
    </div>
  );
}

function CreditCardEditModal({ data, locale, existing, meta, onClose, onSaved }: {
  data: DashboardData;
  locale: Locale;
  existing: NonNullable<DashboardData["personalAccounts"]>[number] | null;
  meta: CcardMeta;
  onClose: () => void;
  onSaved: (accountId: string, meta: CcardMeta, patch: Partial<DashboardData>) => void;
}) {
  const personal = data.spaces.find((space) => space.type === "personal");
  const [name, setName] = useState(existing?.name ?? (locale === "ar" ? "بطاقة الائتمان" : "Credit card"));
  const [limit, setLimit] = useState(String(meta.limitMajor || 2000));
  const [interest, setInterest] = useState(String(meta.interest || 0));
  const [startDay, setStartDay] = useState(String(meta.startDay || 1));
  const [payDay, setPayDay] = useState(String(meta.payDay || 5));
  const [notes, setNotes] = useState(meta.notes || "");
  const [opening, setOpening] = useState(existing ? String(currencyMajor(existing.opening_minor, personal?.currency ?? "OMR")) : "0");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!personal) {
      setError(locale === "ar" ? "أنشئ محفظة شخصية أولاً." : "Create a personal wallet first.");
      return;
    }
    setSaving(true);
    setError("");
    try {
      const response = await apiFetch("/api/dashboard", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(existing
          ? { action: "updatePersonalAccount", idempotencyKey: crypto.randomUUID(), accountId: existing.id, name: name.trim(), kind: "credit", opening }
          : { action: "addPersonalAccount", idempotencyKey: crypto.randomUUID(), spaceId: personal.id, name: name.trim(), kind: "credit", opening }),
      });
      const result = await response.json() as Partial<DashboardData> & { error?: string };
      if (!response.ok) throw new Error(dashboardError(result.error ?? "SAVE_FAILED", locale));
      const accountId = existing?.id
        ?? (result.personalAccounts ?? []).find((row) => row.name === name.trim() && row.kind === "credit")?.id
        ?? "";
      onSaved(accountId, {
        limitMajor: Number(limit) || 2000,
        interest: Number(interest) || 0,
        startDay: Math.min(28, Math.max(1, Number(startDay) || 1)),
        payDay: Math.min(28, Math.max(1, Number(payDay) || 5)),
        notes: notes.trim(),
      }, result);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "SAVE_FAILED");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal title={existing ? (locale === "ar" ? "تعديل بطاقة الائتمان" : "Edit credit card") : (locale === "ar" ? "بطاقة ائتمان جديدة" : "New credit card")} onClose={onClose}>
      <form className="modal-form add-txn-modal" onSubmit={(event) => void submit(event)}>
        <label><span>{locale === "ar" ? "الاسم" : "Name"}</span><input required value={name} onChange={(event) => setName(event.target.value)} /></label>
        <div className="fb-when">
          <label><span>{locale === "ar" ? "الحد الأقصى" : "Limit"}</span><input inputMode="decimal" value={limit} onChange={(event) => setLimit(event.target.value)} /></label>
          <label><span>{locale === "ar" ? "نسبة الفائدة %" : "Interest %"}</span><input inputMode="decimal" value={interest} onChange={(event) => setInterest(event.target.value)} /></label>
        </div>
        <label><span>{locale === "ar" ? "الرصيد / المبلغ الأولي" : "Opening balance"}</span><input inputMode="decimal" value={opening} onChange={(event) => setOpening(event.target.value)} /></label>
        <div className="fb-when">
          <label><span>{locale === "ar" ? "يوم البدء" : "Start day"}</span><input inputMode="numeric" value={startDay} onChange={(event) => setStartDay(event.target.value)} /></label>
          <label><span>{locale === "ar" ? "يوم الدفع" : "Payment day"}</span><input inputMode="numeric" value={payDay} onChange={(event) => setPayDay(event.target.value)} /></label>
        </div>
        <label><span>{locale === "ar" ? "ملاحظات" : "Notes"}</span><textarea rows={3} value={notes} onChange={(event) => setNotes(event.target.value)} placeholder={locale === "ar" ? "اختياري" : "Optional"} /></label>
        {error ? <p className="form-error">{error}</p> : null}
        <div className="fb-add-actions">
          <button type="button" className="text-link" onClick={onClose}>{locale === "ar" ? "إلغاء" : "Cancel"}</button>
          <button type="submit" className="primary-button" disabled={saving}>{saving ? (locale === "ar" ? "جارٍ الحفظ…" : "Saving…") : (locale === "ar" ? "حفظ" : "Save")}</button>
        </div>
      </form>
    </Modal>
  );
}

function CreditCardPaymentModal({ data, locale, card, due, onClose, onSaved }: {
  data: DashboardData;
  locale: Locale;
  card: NonNullable<DashboardData["personalAccounts"]>[number];
  due: number;
  onClose: () => void;
  onSaved: (patch: Partial<DashboardData>) => void;
}) {
  const spaces = data.spaces.filter((space) => (space.status ?? "active") !== "archived");
  const cardSpace = spaces.find((space) => space.id === card.space_id);
  const [fromSpaceId, setFromSpaceId] = useState(() => spaces.find((space) => space.id !== card.space_id)?.id ?? spaces[0]?.id ?? "");
  const [amount, setAmount] = useState(due > 0 ? currencyMajor(due, cardSpace?.currency ?? "OMR").toFixed(3) : "");
  const [interest, setInterest] = useState("0");
  const [notes, setNotes] = useState("");
  const [occurredOn, setOccurredOn] = useState(todayDateInput());
  const [occurredTime, setOccurredTime] = useState(() => new Date().toTimeString().slice(0, 5));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const fromSpace = spaces.find((space) => space.id === fromSpaceId);
  const principal = Number(amount) || 0;
  const interestPct = Number(interest) || 0;
  const interestMajor = principal * (interestPct / 100);
  const totalMajor = principal + interestMajor;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!fromSpace || !cardSpace || !(totalMajor > 0)) {
      setError(locale === "ar" ? "أدخل مبلغاً صالحاً." : "Enter a valid amount.");
      return;
    }
    setSaving(true);
    setError("");
    try {
      const occurredAt = dateInputToOccurredAt(`${occurredOn}T${occurredTime || "12:00"}`);
      const note = notes.trim();
      const outDesc = locale === "ar" ? `دفع بطاقة ${card.name}${note ? ` · ${note}` : ""}` : `Card payment ${card.name}${note ? ` · ${note}` : ""}`;
      const inDesc = locale === "ar" ? `سداد من ${nameOf(fromSpace, locale)}${note ? ` · ${note}` : ""}` : `Payment from ${nameOf(fromSpace, locale)}${note ? ` · ${note}` : ""}`;
      const outResponse = await apiFetch("/api/dashboard", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          action: "addTransaction",
          idempotencyKey: crypto.randomUUID(),
          spaceId: fromSpace.id,
          kind: "expense",
          allocation: "general",
          description: outDesc,
          amount: totalMajor.toFixed(3),
          occurredAt,
        }),
      });
      const outResult = await outResponse.json() as Partial<DashboardData> & { error?: string };
      if (!outResponse.ok) throw new Error(dashboardError(outResult.error ?? "PAYMENT_FAILED", locale));
      const inResponse = await apiFetch("/api/dashboard", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          action: "addTransaction",
          idempotencyKey: crypto.randomUUID(),
          spaceId: card.space_id,
          kind: "income",
          allocation: "general",
          description: inDesc,
          amount: principal.toFixed(3),
          accountId: card.id,
          occurredAt,
        }),
      });
      const inResult = await inResponse.json() as Partial<DashboardData> & { error?: string };
      if (!inResponse.ok) throw new Error(dashboardError(inResult.error ?? "PAYMENT_FAILED", locale));
      onSaved({ ...outResult, ...inResult });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "PAYMENT_FAILED");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal title={locale === "ar" ? "الدفع" : "Payment"} onClose={onClose}>
      <form className="modal-form add-txn-modal" onSubmit={(event) => void submit(event)}>
        <p className="modal-note">{locale === "ar" ? `من ${fromSpace ? nameOf(fromSpace, locale) : "—"} ← إلى ${card.name}` : `From ${fromSpace ? nameOf(fromSpace, "en") : "—"} → ${card.name}`}</p>
        <label>
          <span>{locale === "ar" ? "من" : "From"}</span>
          <select value={fromSpaceId} onChange={(event) => setFromSpaceId(event.target.value)}>
            {spaces.map((space) => <option key={space.id} value={space.id}>{nameOf(space, locale)}</option>)}
          </select>
        </label>
        <div className="fb-summary-row"><span>{locale === "ar" ? "المبلغ المستحق" : "Amount due"}</span><b className="amount-negative">{formatMoney(due, cardSpace?.currency ?? "OMR", locale)}</b></div>
        <label><span>{locale === "ar" ? "القيمة" : "Amount"}</span><input inputMode="decimal" required value={amount} onChange={(event) => setAmount(event.target.value)} /></label>
        <label><span>{locale === "ar" ? "نسبة الفائدة %" : "Interest %"}</span><input inputMode="decimal" value={interest} onChange={(event) => setInterest(event.target.value)} /></label>
        <p className="modal-note">{locale === "ar" ? `قيمة الدفع الإجمالية: ${formatMoney(Math.round(totalMajor * currencyScale(cardSpace?.currency ?? "OMR")), cardSpace?.currency ?? "OMR", locale)}` : `Total payment: ${formatMoney(Math.round(totalMajor * currencyScale(cardSpace?.currency ?? "OMR")), cardSpace?.currency ?? "OMR", locale)}`}</p>
        <div className="fb-when">
          <label><span>{locale === "ar" ? "التاريخ" : "Date"}</span><input type="date" value={occurredOn} onChange={(event) => setOccurredOn(event.target.value)} /></label>
          <label><span>{locale === "ar" ? "الوقت" : "Time"}</span><input type="time" value={occurredTime} onChange={(event) => setOccurredTime(event.target.value)} /></label>
        </div>
        <label><span>{locale === "ar" ? "ملاحظات" : "Notes"}</span><textarea rows={3} value={notes} onChange={(event) => setNotes(event.target.value)} placeholder={locale === "ar" ? "اختياري" : "Optional"} /></label>
        {error ? <p className="form-error">{error}</p> : null}
        <div className="fb-add-actions">
          <button type="button" className="text-link" onClick={onClose}>{locale === "ar" ? "إلغاء" : "Cancel"}</button>
          <button type="submit" className="primary-button" disabled={saving}>{saving ? (locale === "ar" ? "جارٍ الحفظ…" : "Saving…") : (locale === "ar" ? "حفظ" : "Save")}</button>
        </div>
      </form>
    </Modal>
  );
}

function spaceTypeLabel(type: string, locale: Locale) {
  if (locale === "ar") {
    if (type === "personal") return "محفظة شخصية";
    if (type === "household") return "منزل";
    if (type === "trip") return "رحلة / طلعة";
    if (type === "society" || type === "group") return "جمعية";
  }
  if (type === "personal") return "Personal wallet";
  if (type === "household") return "Household";
  if (type === "trip") return "Trip";
  if (type === "society" || type === "group") return "Association";
  return type;
}

function AccountsView({ data, allSpaces, locale, scope, onScope, onAddWallet, onOpenAccount, onEditAccount, onChanged }: {
  data: DashboardData;
  allSpaces: Space[];
  locale: Locale;
  scope: AccountScope;
  onScope: (scope: AccountScope) => void;
  onAddWallet: () => void;
  onOpenAccount: (spaceId: string) => void;
  onEditAccount: (spaceId: string) => void;
  onChanged: WritePatch;
}) {
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [menuId, setMenuId] = useState<string | null>(null);
  void onChanged;
  const scopedSpaces = data.spaces.filter((space) => (space.status ?? "active") !== "archived");
  const directory = allSpaces.filter((space) => (space.status ?? "active") !== "archived");
  const activeSpace = scope !== "all" ? (scopedSpaces.find((space) => space.id === scope) ?? directory.find((space) => space.id === scope) ?? null) : null;

  if (scope === "all" || !activeSpace) {
    return (
      <div className="wz-accounts-page fb-accounts-page">
        <WzCard className="wz-accounts-banner">
          <div className="wz-home-card-head">
            <div>
              <h3>{locale === "ar" ? "دفاتر منفصلة" : "Isolated ledgers"}</h3>
              <p className="wz-home-note">
                {locale === "ar"
                  ? "كل جمعية أو محفظة دفتر مستقل. لا يُجمع رصيدها مع غيرها. اختر دفتراً للدخول إليه."
                  : "Each association or wallet is its own ledger. Balances are never combined. Pick one to open."}
              </p>
            </div>
            <WzButton variant="secondary" size="sm" onClick={onAddWallet}><Plus size={14} />{locale === "ar" ? "دفتر جديد" : "New ledger"}</WzButton>
          </div>
        </WzCard>
        <div className="wz-account-cards fb-account-cards">
          {directory.map((space) => (
            <WzCard key={space.id} className="wz-account-card" variant="flush">
              <button
                type="button"
                className="wz-account-card-main fb-account-card-main"
                onClick={() => { onScope(space.id); onOpenAccount(space.id); }}
              >
                <div className="wz-summary-row">
                  <strong>{nameOf(space, locale)}</strong>
                  <WzMoney
                    minor={space.balance_minor}
                    currency={space.currency}
                    locale={locale}
                    tone={space.balance_minor < 0 ? "expense" : "income"}
                  />
                </div>
                <small>{spaceTypeLabel(space.type, locale)}</small>
              </button>
              <footer className="wz-account-card-footer fb-account-card-footer">
                <WzButton variant="secondary" size="sm" onClick={() => { onScope(space.id); }}>{locale === "ar" ? "تحديد هذا الدفتر" : "Use this ledger"}</WzButton>
                <button type="button" className="item-mini" aria-label={locale === "ar" ? "عرض" : "View"} onClick={() => { onScope(space.id); onOpenAccount(space.id); }}><Eye size={16} /></button>
              </footer>
            </WzCard>
          ))}
          {!directory.length ? (
            <WzEmpty
              icon={<WalletCards size={22} />}
              title={locale === "ar" ? "لا دفاتر بعد" : "No ledgers yet"}
              action={<WzButton onClick={onAddWallet}><Plus size={16} />{locale === "ar" ? "دفتر جديد" : "New ledger"}</WzButton>}
            />
          ) : null}
        </div>
      </div>
    );
  }

  const pocketAccounts = (data.personalAccounts ?? []).filter((account) => account.space_id === activeSpace.id && !isCreditCardAccount(account));
  const rows: Array<{ id: string; name: string; balance: number; kind: string; isSpace: boolean }> = [
    { id: activeSpace.id, name: nameOf(activeSpace, locale), balance: activeSpace.balance_minor, kind: spaceTypeLabel(activeSpace.type, locale), isSpace: true },
    ...pocketAccounts.map((account) => ({
      id: account.id,
      name: account.name,
      balance: Number(account.balance_minor ?? account.opening_minor ?? 0),
      kind: account.kind || (locale === "ar" ? "حساب فرعي" : "Sub-account"),
      isSpace: false,
    })),
  ];
  const total = activeSpace.balance_minor;
  const currency = activeSpace.currency;

  return (
    <div className="wz-accounts-page fb-accounts-page">
      <WzCard className="wz-accounts-banner">
        <div className="wz-summary-row is-total">
          <span>{locale === "ar" ? "رصيد هذا الدفتر فقط" : "This ledger only"}</span>
          <WzMoney minor={total} currency={currency} locale={locale} size="xl" tone={total < 0 ? "expense" : "income"} />
        </div>
        <p className="wz-home-note">
          {locale === "ar"
            ? `${nameOf(activeSpace, locale)} — دفتر معزول. لا يُخلط مع الجمعيات أو المحافظ الأخرى.`
            : `${nameOf(activeSpace, locale)} — isolated ledger. Not mixed with other associations or wallets.`}
        </p>
        <div className="wz-home-toolbar">
          <WzButton variant="secondary" size="sm" onClick={() => onScope("all")}>{locale === "ar" ? "كل الدفاتر" : "All ledgers"}</WzButton>
          <WzButton variant="secondary" size="sm" onClick={onAddWallet}><Plus size={14} />{locale === "ar" ? "دفتر جديد" : "New ledger"}</WzButton>
        </div>
      </WzCard>
      <div className="wz-account-cards fb-account-cards">
        {rows.map((row) => {
          const open = expandedId === row.id;
          return (
            <WzCard key={row.id} className="wz-account-card is-active" variant="flush">
              <button type="button" className="wz-account-card-main fb-account-card-main" onClick={() => setExpandedId(open ? null : row.id)}>
                <div className="wz-summary-row">
                  <strong>{row.name}</strong>
                  <WzMoney minor={row.balance} currency={currency} locale={locale} tone={row.balance < 0 ? "expense" : "income"} />
                </div>
                <small>{row.kind}</small>
              </button>
              {open ? (
                <div className="fb-account-details">
                  <div>{locale === "ar" ? "العملة" : "Currency"}: {currency}</div>
                  <div className="wz-summary-row">
                    <span>{locale === "ar" ? "الرصيد الحالي" : "Current amount"}</span>
                    <WzMoney minor={row.balance} currency={currency} locale={locale} />
                  </div>
                </div>
              ) : null}
              <footer className="wz-account-card-footer fb-account-card-footer">
                <span className="wz-home-note">{locale === "ar" ? "ضمن هذا الدفتر فقط" : "Inside this ledger only"}</span>
                <div className="fb-account-tools">
                  {row.isSpace ? (
                    <>
                      <button type="button" className="item-mini" aria-label={locale === "ar" ? "عرض" : "View"} onClick={() => onOpenAccount(activeSpace.id)}><Eye size={16} /></button>
                      <button type="button" className="item-mini" aria-label={locale === "ar" ? "المزيد" : "More"} onClick={() => setMenuId((current) => current === row.id ? null : row.id)}><MoreVertical size={16} /></button>
                      {menuId === row.id ? (
                        <div className="fb-ledger-menu fb-account-menu-pop">
                          <button type="button" onClick={() => { setMenuId(null); onEditAccount(activeSpace.id); }}>{locale === "ar" ? "تعديل الحساب" : "Edit account"}</button>
                          <button type="button" onClick={() => { setMenuId(null); onOpenAccount(activeSpace.id); }}>{locale === "ar" ? "دفتر الحساب" : "Ledger"}</button>
                        </div>
                      ) : null}
                    </>
                  ) : null}
                </div>
              </footer>
            </WzCard>
          );
        })}
      </div>
    </div>
  );
}

function AccountTransferModal({ data, locale, fromSpaceId, onClose, onSaved }: {
  data: DashboardData;
  locale: Locale;
  fromSpaceId: string;
  onClose: () => void;
  onSaved: (next: Partial<DashboardData>) => void;
}) {
  const spaces = data.spaces.filter((space) => (space.status ?? "active") !== "archived");
  const fromSpace = spaces.find((space) => space.id === fromSpaceId) ?? spaces[0];
  const [toSpaceId, setToSpaceId] = useState(() => spaces.find((space) => space.id !== fromSpaceId)?.id ?? "");
  const [amount, setAmount] = useState("");
  const [notes, setNotes] = useState("");
  const [occurredOn, setOccurredOn] = useState(todayDateInput());
  const [occurredTime, setOccurredTime] = useState(() => new Date().toTimeString().slice(0, 5));
  const [cleared, setCleared] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const toSpace = spaces.find((space) => space.id === toSpaceId);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!fromSpace || !toSpace || fromSpace.id === toSpace.id) {
      setError(locale === "ar" ? "اختر حسابين مختلفين." : "Pick two different accounts.");
      return;
    }
    if (fromSpace.currency !== toSpace.currency) {
      setError(locale === "ar" ? "الحسابان يجب أن بنفس العملة." : "Accounts must share the same currency.");
      return;
    }
    const value = Number(amount);
    if (!(value > 0)) {
      setError(locale === "ar" ? "أدخل مبلغاً صالحاً." : "Enter a valid amount.");
      return;
    }
    setSaving(true);
    setError("");
    try {
      const occurredAt = dateInputToOccurredAt(`${occurredOn}T${occurredTime || "12:00"}`);
      const note = notes.trim();
      const outDesc = locale === "ar"
        ? `تحويل إلى ${nameOf(toSpace, locale)}${note ? ` · ${note}` : ""}`
        : `Transfer to ${nameOf(toSpace, locale)}${note ? ` · ${note}` : ""}`;
      const inDesc = locale === "ar"
        ? `تحويل من ${nameOf(fromSpace, locale)}${note ? ` · ${note}` : ""}`
        : `Transfer from ${nameOf(fromSpace, locale)}${note ? ` · ${note}` : ""}`;
      const outResponse = await apiFetch("/api/dashboard", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          action: "addTransaction",
          idempotencyKey: crypto.randomUUID(),
          spaceId: fromSpace.id,
          kind: "expense",
          allocation: "general",
          description: outDesc,
          amount: value.toFixed(3),
          occurredAt,
        }),
      });
      const outResult = await outResponse.json() as Partial<DashboardData> & { error?: string };
      if (!outResponse.ok) throw new Error(dashboardError(outResult.error ?? "TRANSFER_FAILED", locale));
      const inResponse = await apiFetch("/api/dashboard", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          action: "addTransaction",
          idempotencyKey: crypto.randomUUID(),
          spaceId: toSpace.id,
          kind: "income",
          allocation: "general",
          description: inDesc,
          amount: value.toFixed(3),
          occurredAt,
        }),
      });
      const inResult = await inResponse.json() as Partial<DashboardData> & { error?: string };
      if (!inResponse.ok) throw new Error(dashboardError(inResult.error ?? "TRANSFER_FAILED", locale));
      void cleared;
      onSaved({ ...outResult, ...inResult });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "TRANSFER_FAILED");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal title={locale === "ar" ? "تحويل بين الحسابات" : "Transfer between accounts"} onClose={onClose}>
      <form className="modal-form add-txn-modal" onSubmit={(event) => void submit(event)}>
        <label>
          <span>{locale === "ar" ? "تحويل" : "Amount"}</span>
          <input inputMode="decimal" required value={amount} onChange={(event) => setAmount(event.target.value)} placeholder="0.000" />
        </label>
        <label>
          <span>{locale === "ar" ? `من ${nameOf(fromSpace!, locale)} إلى` : `From ${nameOf(fromSpace!, "en")} to`}</span>
          <select value={toSpaceId} onChange={(event) => setToSpaceId(event.target.value)} required>
            {spaces.filter((space) => space.id !== fromSpace?.id).map((space) => (
              <option key={space.id} value={space.id}>{nameOf(space, locale)} · {formatMoney(space.balance_minor, space.currency, locale)}</option>
            ))}
          </select>
        </label>
        <div className="fb-when">
          <label>
            <span>{locale === "ar" ? "التاريخ" : "Date"}</span>
            <input type="date" value={occurredOn} onChange={(event) => setOccurredOn(event.target.value)} required />
          </label>
          <label>
            <span>{locale === "ar" ? "الوقت" : "Time"}</span>
            <input type="time" value={occurredTime} onChange={(event) => setOccurredTime(event.target.value)} />
          </label>
        </div>
        <label>
          <span>{locale === "ar" ? "ملاحظات" : "Notes"}</span>
          <textarea value={notes} onChange={(event) => setNotes(event.target.value)} placeholder={locale === "ar" ? "اختياري" : "Optional"} rows={3} />
        </label>
        <label className="fb-check-row">
          <input type="checkbox" checked={cleared} onChange={(event) => setCleared(event.target.checked)} />
          <span>{locale === "ar" ? "تم التحقق" : "Cleared"}</span>
        </label>
        {error ? <p className="form-error">{error}</p> : null}
        <div className="fb-add-actions">
          <button type="button" className="text-link" onClick={onClose}>{locale === "ar" ? "إلغاء" : "Cancel"}</button>
          <button type="submit" className="primary-button" disabled={saving}>{saving ? (locale === "ar" ? "جارٍ الحفظ…" : "Saving…") : (locale === "ar" ? "حفظ" : "Save")}</button>
        </div>
      </form>
    </Modal>
  );
}

function compressAvatar(file: File) {
  return new Promise<string>((resolve, reject) => {
    if (!/^image\/(jpeg|jpg|png|webp)$/i.test(file.type)) {
      reject(new Error("INVALID_PHOTO"));
      return;
    }
    const image = new Image();
    const objectUrl = URL.createObjectURL(file);
    image.onload = () => {
      URL.revokeObjectURL(objectUrl);
      const max = 320;
      const scale = Math.min(1, max / Math.max(image.width, image.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(image.width * scale));
      canvas.height = Math.max(1, Math.round(image.height * scale));
      const context = canvas.getContext("2d");
      if (!context) {
        reject(new Error("INVALID_PHOTO"));
        return;
      }
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      let quality = 0.82;
      let dataUrl = canvas.toDataURL("image/jpeg", quality);
      while (dataUrl.length > 280_000 && quality > 0.4) {
        quality -= 0.12;
        dataUrl = canvas.toDataURL("image/jpeg", quality);
      }
      if (dataUrl.length > 350_000) reject(new Error("PHOTO_TOO_LARGE"));
      else resolve(dataUrl);
    };
    image.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error("INVALID_PHOTO"));
    };
    image.src = objectUrl;
  });
}

function PasswordChangeCard({ locale }: { locale: Locale }) {
  const t = copy[locale];
  const [currentPassword, setCurrent] = useState("");
  const [newPassword, setNext] = useState("");
  const [confirmPassword, setConfirm] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [ok, setOk] = useState("");

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError("");
    setOk("");
    if (newPassword !== confirmPassword) {
      setError(dashboardError("PASSWORD_MISMATCH", locale));
      return;
    }
    setSaving(true);
    try {
      const response = await apiFetch("/api/auth", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "changePassword", currentPassword, newPassword }),
      });
      const result = await response.json() as { error?: string };
      if (!response.ok) throw new Error(result.error ?? "INVALID_CREDENTIALS");
      setCurrent("");
      setNext("");
      setConfirm("");
      setOk(locale === "ar" ? "تم تغيير كلمة المرور. الجلسات الأخرى أُلغيت." : "Password changed. Other sessions were signed out.");
    } catch (caught) {
      setError(dashboardError(caught instanceof Error ? caught.message : "INVALID_CREDENTIALS", locale));
    } finally {
      setSaving(false);
    }
  };

  return (
    <form className="panel profile-card" onSubmit={(event) => void submit(event)}>
      <div className="profile-photo">
        <div>
          <strong>{locale === "ar" ? "تغيير كلمة المرور" : "Change password"}</strong>
          <small>{locale === "ar" ? "12 حرفاً على الأقل. التغيير يلغي الجلسات على الأجهزة الأخرى." : "At least 12 characters. This signs out other devices."}</small>
        </div>
      </div>
      <label>
        <span>{locale === "ar" ? "كلمة المرور الحالية" : "Current password"}</span>
        <input type="password" autoComplete="current-password" minLength={12} maxLength={128} required value={currentPassword} onChange={(event) => setCurrent(event.target.value)} />
      </label>
      <label>
        <span>{locale === "ar" ? "كلمة المرور الجديدة" : "New password"}</span>
        <input type="password" autoComplete="new-password" minLength={12} maxLength={128} required value={newPassword} onChange={(event) => setNext(event.target.value)} />
      </label>
      <label>
        <span>{locale === "ar" ? "تأكيد كلمة المرور الجديدة" : "Confirm new password"}</span>
        <input type="password" autoComplete="new-password" minLength={12} maxLength={128} required value={confirmPassword} onChange={(event) => setConfirm(event.target.value)} />
      </label>
      {error ? <p className="modal-error">{error}</p> : null}
      {ok ? <p className="modal-note" role="status">{ok}</p> : null}
      <div className="modal-actions">
        <button className="primary-button" disabled={saving}>{saving ? t.saving : (locale === "ar" ? "تغيير كلمة المرور" : "Change password")}</button>
      </div>
    </form>
  );
}

function SettingsView({ user, locale, entitlements, spaces, onLogout, onSaved }: { user: User; locale: Locale; entitlements?: DashboardData["entitlements"]; spaces: Space[]; onLogout: () => void; onSaved: (next: Partial<DashboardData>) => void }) {
  const router = useRouter();
  const t = copy[locale];
  const [displayName, setDisplayName] = useState(user.displayName);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(user.avatarUrl ?? null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [auditSpaceId, setAuditSpaceId] = useState(spaces.find((space) => ["society", "group"].includes(space.type))?.id ?? spaces[0]?.id ?? "");
  const [auditRows, setAuditRows] = useState<Array<{ id: string; action: string; entityType: string; entityId: string; createdAt: string }>>([]);
  const [auditBusy, setAuditBusy] = useState(false);
  const [auditQuery, setAuditQuery] = useState("");
  const [privacyRows, setPrivacyRows] = useState<Array<{ id: string; type: string; status: string; requestedAt: string; completedAt: string | null; downloadable: boolean }>>([]);
  const [privacyBusy, setPrivacyBusy] = useState(false);
  const [privacyMsg, setPrivacyMsg] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);
  const features = entitlements?.features?.length ? entitlements.features : ["personal"];
  const canExport = planHasFeature(features, "exports");
  useEffect(() => {
    setDisplayName(user.displayName);
    setAvatarUrl(user.avatarUrl ?? null);
  }, [user.displayName, user.avatarUrl]);
  const loadAudit = async (spaceId = auditSpaceId) => {
    if (!spaceId) return;
    setAuditBusy(true);
    try {
      const response = await apiFetch("/api/dashboard", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          action: "listSpaceAudit",
          idempotencyKey: crypto.randomUUID(),
          spaceId,
          limit: 30,
          ...(auditQuery.trim() ? { q: auditQuery.trim() } : {}),
        }),
      });
      const result = await response.json() as { error?: string; audit?: Array<{ id: string; action: string; entityType: string; entityId: string; createdAt: string }> };
      if (!response.ok) throw new Error(result.error ?? "AUDIT_FAILED");
      setAuditRows(result.audit ?? []);
    } catch {
      setAuditRows([]);
    } finally {
      setAuditBusy(false);
    }
  };
  const loadPrivacy = async () => {
    setPrivacyBusy(true);
    try {
      const response = await fetch("/api/platform?view=privacyRequests", { cache: "no-store" });
      if (!response.ok) {
        setPrivacyRows([]);
        return;
      }
      const data = await response.json() as { requests?: Array<{ id: string; type: string; status: string; requestedAt: string; completedAt: string | null; downloadable: boolean }> };
      setPrivacyRows(data.requests ?? []);
    } catch {
      setPrivacyRows([]);
    } finally {
      setPrivacyBusy(false);
    }
  };
  useEffect(() => { void loadPrivacy(); }, []);
  const requestPrivacy = async (action: "requestDataExport" | "requestDeletion") => {
    if (action === "requestDeletion") {
      const ok = window.confirm(
        locale === "ar"
          ? "طلب إغلاق الحساب؟ ستُلغى الجلسات ومفاتيح API بعد المعالجة. السجلات المالية تُحفظ وفق مدة الاحتفاظ."
          : "Request account closure? Sessions and API keys will be revoked after processing. Ledgers are retained per retention rules.",
      );
      if (!ok) return;
    }
    setPrivacyMsg("");
    setPrivacyBusy(true);
    try {
      const response = await apiFetch("/api/platform", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action, idempotencyKey: crypto.randomUUID() }),
      });
      const result = await response.json() as { error?: string; status?: string };
      if (!response.ok) throw new Error(result.error ?? "PRIVACY_REQUEST_FAILED");
      setPrivacyMsg(
        locale === "ar"
          ? (action === "requestDataExport" ? "طُلب التصدير — يُعالَج خلال ساعات عبر مهمة الخصوصية." : "طُلب إغلاق الحساب — يُعالَج قريباً.")
          : (action === "requestDataExport" ? "Export queued — processed within hours by the privacy job." : "Account closure queued — processed soon."),
      );
      await loadPrivacy();
    } catch (caught) {
      setPrivacyMsg(dashboardError(caught instanceof Error ? caught.message : "PRIVACY_REQUEST_FAILED", locale));
    } finally {
      setPrivacyBusy(false);
    }
  };
  const downloadPrivacyExport = async (requestId: string) => {
    const response = await fetch(`/api/platform?view=privacyExport&requestId=${encodeURIComponent(requestId)}`, { cache: "no-store" });
    if (!response.ok) {
      setPrivacyMsg(locale === "ar" ? "الملف غير متاح أو انتهت صلاحيته." : "File unavailable or expired.");
      return;
    }
    const blob = await response.blob();
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `wazen-privacy-export-${requestId.slice(0, 8)}.json`;
    link.click();
    URL.revokeObjectURL(url);
  };
  const downloadExport = async (query: string, fallbackName: string) => {
    if (!canExport) { goToPricing(); return; }
    const response = await fetch(`/api/platform?view=export&${query}`, { cache: "no-store" });
    if (response.status === 403) { goToPricing(); return; }
    if (!response.ok) return;
    const blob = await response.blob();
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    const disposition = response.headers.get("content-disposition") ?? "";
    const match = /filename="([^"]+)"/.exec(disposition);
    link.download = match?.[1] ?? fallbackName;
    link.click();
    URL.revokeObjectURL(url);
  };
  const importBankCsv = async (file: File | undefined) => {
    if (!file || !canExport) {
      if (!canExport) goToPricing();
      return;
    }
    const spaceId = auditSpaceId || spaces[0]?.id;
    if (!spaceId) {
      window.alert(locale === "ar" ? "أنشئ محفظة أولاً قبل الاستيراد." : "Create a wallet before importing.");
      return;
    }
    const text = await file.text();
    const parsed = parseBankCsv(text);
    const mapped = parsed.rows.map(mapBankCsvRow).filter((row) => row.amountMajor > 0 && row.description.length >= 2);
    if (!mapped.length) {
      window.alert(locale === "ar" ? "لم يُعثر على صفوف صالحة في الملف." : "No valid rows found in the file.");
      return;
    }
    const preview = mapped.slice(0, 5).map((row) => `${row.occurredAt.slice(0, 10)} · ${row.kind} · ${row.amountMajor} · ${row.description}`).join("\n");
    const ok = window.confirm(
      locale === "ar"
        ? `استيراد ${mapped.length} حركة إلى المحفظة المحددة؟\n\nعيّنة:\n${preview}`
        : `Import ${mapped.length} movements into the selected wallet?\n\nSample:\n${preview}`,
    );
    if (!ok) return;
    let done = 0;
    for (const row of mapped.slice(0, 200)) {
      const response = await apiFetch("/api/dashboard", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          action: "addTransaction",
          idempotencyKey: crypto.randomUUID(),
          spaceId,
          kind: row.kind,
          allocation: "general",
          description: row.description,
          amount: row.amountMajor.toFixed(3),
          occurredAt: row.occurredAt,
        }),
      });
      if (response.ok) done += 1;
    }
    window.alert(locale === "ar" ? `تم استيراد ${done} من ${Math.min(mapped.length, 200)} حركة.` : `Imported ${done} of ${Math.min(mapped.length, 200)} movements.`);
    onSaved({});
  };
  const exportData = async () => {
    await downloadExport("format=json", "wazen-backup.json");
  };
  const pickPhoto = async (file: File | undefined) => {
    if (!file) return;
    setError("");
    try {
      setAvatarUrl(await compressAvatar(file));
    } catch (caught) {
      setError(dashboardError(caught instanceof Error ? caught.message : "INVALID_PHOTO", locale));
    }
  };
  const saveProfile = async (event: FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      const response = await apiFetch("/api/dashboard", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "updateUserProfile", idempotencyKey: crypto.randomUUID(), displayName, avatarUrl }),
      });
      const result = await response.json() as Partial<DashboardData> & { error?: string };
      if (!response.ok) throw new Error(result.error ?? "INVALID_PROFILE");
      onSaved({ user: { ...user, displayName, avatarUrl } });
    } catch (caught) {
      setError(dashboardError(caught instanceof Error ? caught.message : "INVALID_PROFILE", locale));
    } finally {
      setSaving(false);
    }
  };
  return <div className="dashboard-stack fast-settings">
    <div className="section-title"><div><h2>{t.settings}</h2><p>{locale === "ar" ? "ملفك أولاً — الباقي تحت المزيد" : "Profile first — the rest is under More"}</p></div><button className="secondary-button" onClick={onLogout}><LogOut size={16} />{t.logout}</button></div>
    <form className="panel profile-card" onSubmit={saveProfile}>
      <div className="profile-photo">
        <button type="button" className="user-avatar profile-avatar" onClick={() => fileRef.current?.click()} title={locale === "ar" ? "تغيير الصورة" : "Change photo"}>
          {avatarUrl ? <img src={avatarUrl} alt="" /> : displayName.slice(0, 1)}
          <span className="profile-camera"><Camera size={14} /></span>
        </button>
        <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={(event) => { void pickPhoto(event.target.files?.[0]); event.target.value = ""; }} />
        <div>
          <strong>{locale === "ar" ? "بيانات الحساب" : "Account profile"}</strong>
          <small>{locale === "ar" ? "الاسم يظهر في التحية والإيصالات. الصورة اختيارية." : "Your name appears in greetings and receipts. Photo is optional."}</small>
          {avatarUrl && <button type="button" className="text-link" onClick={() => setAvatarUrl(null)}>{locale === "ar" ? "إزالة الصورة" : "Remove photo"}</button>}
        </div>
      </div>
      <label><span>{locale === "ar" ? "الاسم" : "Name"}</span><input required minLength={2} maxLength={80} value={displayName} onChange={(event) => setDisplayName(event.target.value)} /></label>
      <label><span>{locale === "ar" ? "البريد" : "Email"}</span><input value={user.email} readOnly disabled /></label>
      {error && <p className="modal-error">{error}</p>}
      <div className="modal-actions"><button className="primary-button" disabled={saving}>{saving ? t.saving : (locale === "ar" ? "حفظ البيانات" : "Save profile")}</button></div>
    </form>
    <PasswordChangeCard locale={locale} />
    <PwaInstallCard locale={locale} />
    <PushNotifyCard locale={locale} />
    <FoldWrap id="settings:advanced" title={locale === "ar" ? "المزيد من الإعدادات" : "More settings"} defaultOpen={false}>
    <StatementCopySettings
      locale={locale}
      spaces={spaces}
      onSaved={(spaceId, statement_copy_json) => {
        onSaved({
          spaces: spaces.map((space) => (
            space.id === spaceId ? { ...space, statement_copy_json } : space
          )),
        });
      }}
    />
    <PlanFeaturesPanel locale={locale} entitlements={entitlements} />
    <article className={`panel${canExport ? "" : " is-plan-locked"}`}>
      <div className="panel-heading">
        <div>
          <h2>{locale === "ar" ? "النسخ والتصدير" : "Backup & export"}</h2>
          <p className="modal-note">
            {canExport
              ? (locale === "ar" ? "نسخة احتياطية JSON كاملة، أو جداول CSV لإكسل، أو استيراد كشف بنكي بسيط." : "Full JSON backup, Excel-ready CSV tables, or a simple bank CSV import.")
              : (locale === "ar" ? "التصدير والاستيراد يحتاجان ترقية الباقة." : "Export and import need a plan upgrade.")}
          </p>
        </div>
      </div>
      <div className="section-title-actions" style={{ flexWrap: "wrap", gap: 8 }}>
        <button type="button" className="primary-button" disabled={!canExport} onClick={() => void exportData()}>
          <Download size={16} />{locale === "ar" ? "نسخة احتياطية JSON" : "JSON backup"}
        </button>
        <button type="button" className="secondary-button" disabled={!canExport} onClick={() => void downloadExport(`format=csv&kind=transactions&locale=${locale}`, "wazen-transactions.csv")}>
          <FileSpreadsheet size={16} />{locale === "ar" ? "CSV العمليات" : "Transactions CSV"}
        </button>
        <button type="button" className="secondary-button" disabled={!canExport} onClick={() => void downloadExport(`format=csv&kind=members&locale=${locale}`, "wazen-members.csv")}>
          <FileSpreadsheet size={16} />{locale === "ar" ? "CSV الأعضاء" : "Members CSV"}
        </button>
        <label className={`secondary-button${canExport ? "" : " is-plan-locked"}`} style={{ cursor: canExport ? "pointer" : "not-allowed" }}>
          <Upload size={16} />{locale === "ar" ? "استيراد CSV بنكي" : "Import bank CSV"}
          <input
            type="file"
            accept=".csv,text/csv"
            hidden
            disabled={!canExport}
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              void importBankCsv(file);
            }}
          />
        </label>
      </div>
    </article>
    <article className="panel">
      <div className="panel-heading">
        <div>
          <h2>{locale === "ar" ? "طلبات الخصوصية" : "Privacy requests"}</h2>
          <p className="modal-note">
            {locale === "ar"
              ? "تصدير بياناتك أو طلب إغلاق الحساب. المعالجة تتم تلقائياً عبر مهمة الخصوصية (حوالي 03:00 UTC)."
              : "Export your data or request account closure. Fulfilled automatically by the privacy job (~03:00 UTC)."}
          </p>
        </div>
        <button type="button" className="secondary-button" disabled={privacyBusy} onClick={() => void loadPrivacy()}>
          {privacyBusy ? "…" : (locale === "ar" ? "تحديث" : "Refresh")}
        </button>
      </div>
      <div className="section-title-actions" style={{ flexWrap: "wrap", gap: 8 }}>
        <button type="button" className="secondary-button" disabled={privacyBusy} onClick={() => void requestPrivacy("requestDataExport")}>
          {locale === "ar" ? "طلب تصدير بيانات" : "Request data export"}
        </button>
        <button type="button" className="secondary-button" disabled={privacyBusy} onClick={() => void requestPrivacy("requestDeletion")}>
          {locale === "ar" ? "طلب إغلاق الحساب" : "Request account closure"}
        </button>
      </div>
      {privacyMsg ? <p className="modal-note" role="status">{privacyMsg}</p> : null}
      <ul className="audit-log-list">
        {privacyRows.length ? privacyRows.map((row) => (
          <li key={row.id}>
            <strong>{row.type === "export" ? (locale === "ar" ? "تصدير" : "Export") : (locale === "ar" ? "إغلاق" : "Deletion")}</strong>
            <span>{row.status}</span>
            <em>{new Date(row.requestedAt).toLocaleString(locale === "ar" ? "ar-OM" : "en-GB")}</em>
            {row.downloadable ? (
              <button type="button" className="text-link" onClick={() => void downloadPrivacyExport(row.id)}>
                {locale === "ar" ? "تنزيل" : "Download"}
              </button>
            ) : null}
          </li>
        )) : (
          <li className="muted">{locale === "ar" ? "لا توجد طلبات خصوصية بعد." : "No privacy requests yet."}</li>
        )}
      </ul>
    </article>
    <article className="panel">
      <div className="panel-heading">
        <div>
          <h2>{locale === "ar" ? "سجل التدقيق" : "Audit log"}</h2>
          <p className="modal-note">{locale === "ar" ? "آخر العمليات المسجّلة لهذه المحفظة (تعديل، مشاركة، فترات…)." : "Recent logged actions for this wallet (edits, shares, periods…)."}</p>
        </div>
        <button type="button" className="secondary-button" disabled={auditBusy || !auditSpaceId} onClick={() => void loadAudit()}>
          {auditBusy ? "…" : (locale === "ar" ? "تحديث" : "Refresh")}
        </button>
      </div>
      {spaces.length ? (
        <label>
          <span>{locale === "ar" ? "المحفظة" : "Wallet"}</span>
          <select
            value={auditSpaceId}
            onChange={(event) => {
              const next = event.target.value;
              setAuditSpaceId(next);
              void loadAudit(next);
            }}
          >
            {spaces.map((space) => (
              <option key={space.id} value={space.id}>{locale === "ar" ? space.name_ar : space.name_en}</option>
            ))}
          </select>
        </label>
      ) : null}
      <label>
        <span>{locale === "ar" ? "بحث في السجل" : "Search audit"}</span>
        <input
          value={auditQuery}
          onChange={(event) => setAuditQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              void loadAudit();
            }
          }}
          placeholder={locale === "ar" ? "مثل: transaction أو member" : "e.g. transaction or member"}
        />
      </label>
      <ul className="audit-log-list">
        {auditRows.length ? auditRows.map((row) => (
          <li key={row.id}>
            <strong>{row.action}</strong>
            <span>{row.entityType}:{row.entityId.slice(0, 8)}</span>
            <em>{new Date(row.createdAt).toLocaleString(locale === "ar" ? "ar-OM" : "en-GB")}</em>
          </li>
        )) : (
          <li className="muted">{locale === "ar" ? "لا توجد سجلات بعد لهذه المحفظة." : "No audit rows for this wallet yet."}</li>
        )}
      </ul>
    </article>
    <section className="settings-grid"><InfoPanel locale={locale} icon={<ShieldCheck />} title={locale === "ar" ? "أمان الحساب" : "Account security"} text={locale === "ar" ? "كلمة المرور والمصادقة الثنائية ومفاتيح API." : "Password, two-factor authentication and API keys."} onClick={() => router.push("/account/security")} /><InfoPanel locale={locale} icon={<ShieldCheck />} title={t.privacy} text={t.privacyText} onClick={() => router.push("/privacy")} /><InfoPanel locale={locale} icon={<Users />} title={t.access} text={t.accessText} /><InfoPanel locale={locale} icon={<Globe2 />} title={locale === "ar" ? "اللغة والمنطقة" : "Language & region"} text={locale === "ar" ? "العربية، الريال العماني، والمنطقة الزمنية لمسقط." : "English, Omani rial and Muscat time zone."} /><InfoPanel locale={locale} icon={<Bell />} title={locale === "ar" ? "التنبيهات" : "Notifications"} text={locale === "ar" ? "تنبيهات المستحقات والرصيد وفترة السماح تظهر أعلى اللوحة." : "Dues, balance and grace alerts appear at the top of the dashboard."} /></section>
    </FoldWrap>
  </div>;
}

function PlanFeaturesPanel({ locale, entitlements }: { locale: Locale; entitlements?: DashboardData["entitlements"] }) {
  const features = entitlements?.features?.length ? entitlements.features : ["personal"];
  const quotas = [
    { ar: "المحافظ", en: "Wallets", value: entitlements?.walletLimit ?? 1 },
    { ar: "الأعضاء لكل محفظة", en: "Members per wallet", value: entitlements?.memberLimit ?? 2 },
    { ar: "المستخدمون", en: "Users", value: entitlements?.userLimit ?? 1 },
    { ar: "المعاملات الإجمالية", en: "Transactions", value: entitlements?.transactionLimit ?? 0 },
    { ar: "المعاملات اليومية", en: "Daily transactions", value: entitlements?.dailyTransactionLimit ?? 0 },
    { ar: "المعاملات الشهرية", en: "Monthly transactions", value: entitlements?.monthlyTransactionLimit ?? 0 },
    { ar: "السجلات", en: "Records", value: entitlements?.recordLimit ?? 0 },
    { ar: "المطبوعات شهرياً", en: "Prints / month", value: entitlements?.printLimit ?? 0 },
  ];
  return (
    <article className="panel">
      <h2>{locale === "ar" ? "ميزات باقتك" : "Your plan features"}</h2>
      <p className="modal-note">
        {locale === "ar"
          ? "الأزرار تظهر لكل الميزات. ما ليس مشمولاً يحمل شارة ترقية ويفتح صفحة الباقات. واجهة البرمجة ترفض الإنشاء إن لم تكن الباقة تسمح به."
          : "Every feature stays visible. Locked items show an upgrade badge and open the plans page. The API still rejects create/use when the plan does not include the feature."}
      </p>
      <dl className="plan-quota-summary">
        {quotas.map((item) => (
          <div key={item.en}>
            <dt>{locale === "ar" ? item.ar : item.en}</dt>
            <dd>{formatQuota(item.value, locale)}</dd>
          </div>
        ))}
      </dl>
      <ul className="plan-feature-list">
        {PLAN_FEATURE_CATALOG.map((item) => {
          const included = planHasFeature(features, item.id);
          return (
            <li key={item.id} className={included ? "is-included" : "is-locked"}>
              <span>
                {locale === "ar" ? item.ar : item.en}
                {included ? null : <PlanLockBadge locale={locale} />}
              </span>
              {included ? (
                <span className="muted">{locale === "ar" ? "مشمولة" : "Included"}</span>
              ) : (
                <a className="text-link" href="/pricing">{locale === "ar" ? "ترقية" : "Upgrade"}</a>
              )}
            </li>
          );
        })}
      </ul>
    </article>
  );
}

function InfoPanel({ icon, title, text, onClick, locked, locale = "ar" }: { icon: ReactNode; title: string; text: string; onClick?: () => void; locked?: boolean; locale?: Locale }) {
  return <article className={`panel info-panel${locked ? " is-plan-locked" : ""}`}><div>{icon}</div><h3>{title}{locked ? <PlanLockBadge locale={locale} /> : null}</h3><p>{text}</p><button onClick={onClick} disabled={!onClick}><ArrowUpRight size={16} /></button></article>;
}


function SpaceTransactionsPanel({ space, data, locale, onAdd, onTxnChanged }: { space: Space; data: DashboardData; locale: Locale; onAdd: () => void; onTxnChanged: WritePatch }) {
  const t = copy[locale];
  const [editing, setEditing] = useState<Transaction | null>(null);
  const [working, setWorking] = useState(false);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(5);
  const canPrint = canPrintForSpace(data, space);
  const transactions = useMemo(
    () => sortTransactionsNewest(data.transactions.filter((transaction) => transaction.space_id === space.id && isListedTransaction(transaction))),
    [data.transactions, space.id],
  );
  const paged = pageTransactions(transactions, page, pageSize);
  useEffect(() => { setPage(1); }, [space.id, pageSize]);
  const voidTxn = async (transaction: Transaction) => {
    if (!window.confirm(locale === "ar" ? "إلغاء هذه العملية؟ تبقى في السجل بحالة ملغاة ويُعكس أثرها على الرصيد." : "Void this transaction? It stays in the ledger as voided and its balance effect is reversed.")) return;
    setWorking(true);
    onTxnChanged(patchVoidTransaction(data, transaction), { sync: "soft" });
    try {
      const response = await apiFetch("/api/dashboard", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "voidTransaction", idempotencyKey: crypto.randomUUID(), transactionId: transaction.id }),
      });
      const result = await response.json() as Partial<DashboardData> & { error?: string };
      if (!response.ok) throw new Error(dashboardError(result.error ?? "VOID_FAILED", locale));
    } catch (caught) {
      window.alert(caught instanceof Error ? caught.message : "VOID_FAILED");
      onTxnChanged({}, { sync: "force" });
    } finally {
      setWorking(false);
    }
  };
  const restoreTxn = async (transaction: Transaction) => {
    if (!window.confirm(locale === "ar" ? "استعادة هذه العملية؟ تُعاد معتمدة ويُطبَّق أثرها على الرصيد والمدفوع." : "Restore this transaction? It becomes posted again and its balance effect is reapplied.")) return;
    setWorking(true);
    onTxnChanged(patchRestoreTransaction(data, transaction), { sync: "soft" });
    try {
      const response = await apiFetch("/api/dashboard", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "restoreTransaction", idempotencyKey: crypto.randomUUID(), transactionId: transaction.id }),
      });
      const result = await response.json() as Partial<DashboardData> & { error?: string };
      if (!response.ok) throw new Error(dashboardError(result.error ?? "RESTORE_FAILED", locale));
    } catch (caught) {
      window.alert(caught instanceof Error ? caught.message : "RESTORE_FAILED");
      onTxnChanged({}, { sync: "force" });
    } finally {
      setWorking(false);
    }
  };
  return <>
    <FoldWrap id={`${space.id}:transactions`} label={locale === "ar" ? "طي العمليات" : "Fold transactions"}>
    <article className="panel list-panel">
      <div className="panel-heading"><h2>{t.recent}</h2><div className="section-title-actions"><StatementPrintMenu locale={locale} locked={!canPrint} canShare={planHasFeature(planFeaturesOf(data), "whatsapp")} space={space} data={data} />{canActorTxnAction(data, space, "add") ? <button className="secondary-button" onClick={onAdd}><Plus size={15} />{t.add}</button> : null}</div></div>
      <div className="transaction-list">
        {paged.rows.length ? paged.rows.map((transaction) => (
          <TransactionRow key={transaction.id} transaction={transaction} data={data} locale={locale} onEdit={setEditing} onVoid={(txn) => { if (!working) void voidTxn(txn); }} onRestore={(txn) => { if (!working) void restoreTxn(txn); }} />
        )) : <Empty locale={locale} />}
      </div>
      <TransactionPager locale={locale} page={paged.page} pages={paged.pages} size={paged.size} total={paged.total} truncated={paged.truncated} onPage={setPage} onSize={(next) => { setPageSize(next); setPage(1); }} />
    </article>
    </FoldWrap>
    {editing && <EditTransactionModal data={data} locale={locale} transaction={editing} onClose={() => setEditing(null)} onSaved={(next) => { onTxnChanged(next); setEditing(null); }} />}
  </>;
}

function EditTransactionModal({ data, locale, transaction, onClose, onSaved }: { data: DashboardData; locale: Locale; transaction: Transaction; onClose: () => void; onSaved: (next: Partial<DashboardData>) => void }) {
  const t = copy[locale];
  const space = data.spaces.find((item) => item.id === transaction.space_id);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [amount, setAmount] = useState(String(currencyMajor(transaction.amount_minor, space?.currency ?? "OMR")));
  const [description, setDescription] = useState(transactionName(transaction, locale));
  const [kind, setKind] = useState(transaction.kind);
  const [allocation, setAllocation] = useState(transaction.allocation === "voluntary" ? "general" : transaction.allocation);
  const [memberId, setMemberId] = useState(transaction.member_id ?? "");
  const [occurredOn, setOccurredOn] = useState(occurredAtToDateInput(transaction.occurred_at));
  const members = data.members.filter((member) => member.space_id === transaction.space_id);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      const currency = space?.currency ?? "OMR";
      const amountMinor = parseMoneyToMinor(amount, currency);
      const bookedAllocation = kind === "contribution" && allocation === "general" ? "mandatory" : allocation;
      const occurredAt = dateInputToOccurredAt(occurredOn);
      const response = await apiFetch("/api/dashboard", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          action: "updateTransaction",
          idempotencyKey: crypto.randomUUID(),
          transactionId: transaction.id,
          amount,
          description,
          kind,
          allocation,
          memberId: memberId || null,
          occurredAt,
        }),
      });
      const result = await response.json() as Partial<DashboardData> & { error?: string };
      if (!response.ok) throw new Error(result.error ?? "SAVE_FAILED");
      onSaved(patchUpdatedTransaction(data, transaction, {
        amountMinor,
        kind,
        allocation: bookedAllocation,
        memberId: memberId || null,
        description,
        occurredAt,
      }));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "SAVE_FAILED");
    } finally {
      setSaving(false);
    }
  };
  return <Modal title={locale === "ar" ? "تعديل العملية" : "Edit transaction"} onClose={onClose}>
    <form className="modal-form" onSubmit={submit}>
      <p className="modal-hint">{locale === "ar"
        ? "يُحفظ التعديل على نفس العملية مع تسجيل النسخة السابقة في سجل التعديلات."
        : "Changes update this same transaction and keep the previous version in edit history."}</p>
      <div className="segmented-control">{["expense", "income", "contribution", "reimbursement"].map((item) => <button type="button" key={item} className={kind === item ? "active" : ""} onClick={() => setKind(item)}>{t[item as keyof typeof t] as string}</button>)}</div>
      <div className="form-row">
        <label><span>{t.amount}</span><div className="money-input"><input required min="0.01" step="0.001" type="number" value={amount} onChange={(event) => setAmount(event.target.value)} /><b className="money-currency"><OmrSymbol size={14} /></b></div></label>
        <label><span>{locale === "ar" ? "تاريخ العملية" : "Transaction date"}</span><DateField required value={occurredOn} onChange={setOccurredOn} /></label>
      </div>
      {members.length > 0 && <label><span>{locale === "ar" ? "العضو" : "Member"}</span><select value={memberId} onChange={(event) => setMemberId(event.target.value)}><option value="">—</option>{members.map((member) => <option key={member.id} value={member.id}>{member.display_name}</option>)}</select></label>}
      <label><span>{t.allocation}</span><select value={allocation} onChange={(event) => setAllocation(event.target.value)}><option value="general">{t.general}</option><option value="mandatory">{t.mandatory}</option><option value="personal_reserve">{t.personalReserve}</option></select></label>
      <label><span>{t.description}</span><input required value={description} onChange={(event) => setDescription(event.target.value)} /></label>
      {error && <p className="modal-error">{error}</p>}
      <div className="modal-actions"><button type="button" className="secondary-button" onClick={onClose}>{t.cancel}</button><button className="primary-button" disabled={saving}>{saving ? t.saving : t.save}</button></div>
    </form>
  </Modal>;
}

type RevisionRow = {
  id: string;
  edited_at: string;
  editor_name: string;
  kind: string;
  allocation: string;
  amount_minor: number;
  member_id: string | null;
  description_ar: string;
  description_en: string;
  occurred_at: string;
};

function TransactionHistoryModal({ data, locale, transaction, onClose }: { data: DashboardData; locale: Locale; transaction: Transaction; onClose: () => void }) {
  const space = data.spaces.find((item) => item.id === transaction.space_id);
  const [rows, setRows] = useState<RevisionRow[] | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const response = await apiFetch("/api/dashboard", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            action: "listTransactionRevisions",
            idempotencyKey: crypto.randomUUID(),
            transactionId: transaction.id,
          }),
        });
        const result = await response.json() as { revisions?: RevisionRow[]; error?: string };
        if (!response.ok) throw new Error(result.error ?? "HISTORY_FAILED");
        if (!cancelled) setRows(result.revisions ?? []);
      } catch (caught) {
        if (!cancelled) setError(caught instanceof Error ? caught.message : "HISTORY_FAILED");
      }
    })();
    return () => { cancelled = true; };
  }, [transaction.id]);
  const memberLabel = (id: string | null) => {
    if (!id) return "—";
    return data.members.find((member) => member.id === id)?.display_name ?? id.slice(0, 8);
  };
  const formatWhen = (value: string) => new Date(value).toLocaleString(locale === "ar" ? "ar-OM" : "en-GB");
  return <Modal title={locale === "ar" ? "سجل تعديلات العملية" : "Transaction edit history"} onClose={onClose}>
    <div className="txn-history">
      <div className="txn-history-current">
        <strong>{locale === "ar" ? "الحالة الحالية" : "Current version"}</strong>
        <span>{transactionName(transaction, locale)}</span>
        <span>{formatMoney(transaction.amount_minor, space?.currency ?? "OMR", locale)} · {formatWhen(transaction.occurred_at)}</span>
        {transaction.modified_at ? <span>{locale === "ar" ? `آخر تعديل: ${formatWhen(transaction.modified_at)}` : `Last edited: ${formatWhen(transaction.modified_at)}`}</span> : null}
      </div>
      {!rows && !error && <p className="modal-hint">{locale === "ar" ? "جارٍ تحميل السجل…" : "Loading history…"}</p>}
      {error && <p className="modal-error">{error}</p>}
      {rows && !rows.length && <p className="modal-hint">{locale === "ar" ? "لا توجد نسخ سابقة بعد." : "No previous versions yet."}</p>}
      {rows?.map((row, index) => (
        <article key={row.id} className="txn-history-item">
          <header>
            <strong>{locale === "ar" ? `نسخة سابقة #${rows.length - index}` : `Previous #${rows.length - index}`}</strong>
            <span>{formatWhen(row.edited_at)} · {row.editor_name}</span>
          </header>
          <dl>
            <div><dt>{locale === "ar" ? "الوصف" : "Description"}</dt><dd>{locale === "ar" ? row.description_ar : row.description_en}</dd></div>
            <div><dt>{locale === "ar" ? "المبلغ" : "Amount"}</dt><dd>{formatMoney(row.amount_minor, space?.currency ?? "OMR", locale)}</dd></div>
            <div><dt>{locale === "ar" ? "النوع" : "Type"}</dt><dd>{row.kind}</dd></div>
            <div><dt>{locale === "ar" ? "العضو" : "Member"}</dt><dd>{memberLabel(row.member_id)}</dd></div>
            <div><dt>{locale === "ar" ? "التاريخ" : "Date"}</dt><dd>{formatWhen(row.occurred_at)}</dd></div>
          </dl>
        </article>
      ))}
      <div className="modal-actions"><button type="button" className="secondary-button" onClick={onClose}>{locale === "ar" ? "إغلاق" : "Close"}</button></div>
    </div>
  </Modal>;
}

const FB_CATEGORIES: Array<{ id: string; ar: string; en: string; kind: "income" | "expense"; color: string; icon: typeof Landmark }> = [
  { id: "bank-in", ar: "الإيرادات المالية", en: "Financial income", kind: "income", color: "#ef6c00", icon: Landmark },
  { id: "salary", ar: "الرواتب", en: "Salary", kind: "income", color: "#2e7d32", icon: Banknote },
  { id: "other-in", ar: "أخرى (إيرادات)", en: "Other income", kind: "income", color: "#00897b", icon: CircleDollarSign },
  { id: "contribution", ar: "مساهمة", en: "Contribution", kind: "income", color: "#1565c0", icon: Users },
  { id: "food", ar: "طعام ومشروبات", en: "Food and drinks", kind: "expense", color: "#fb8c00", icon: Utensils },
  { id: "dining", ar: "تناول الطعام خارج البيت", en: "Dining out", kind: "expense", color: "#f4511e", icon: Utensils },
  { id: "transport", ar: "وسائل النقل", en: "Transport", kind: "expense", color: "#5c6bc0", icon: Bus },
  { id: "fuel", ar: "بنزين", en: "Fuel", kind: "expense", color: "#6d4c41", icon: Fuel },
  { id: "shopping", ar: "تسوّق", en: "Shopping", kind: "expense", color: "#8e24aa", icon: ShoppingBag },
  { id: "clothes", ar: "ملابس", en: "Clothes", kind: "expense", color: "#d81b60", icon: ShoppingBag },
  { id: "home", ar: "المنزل", en: "Home", kind: "expense", color: "#3949ab", icon: House },
  { id: "family", ar: "عائلة", en: "Family", kind: "expense", color: "#8e24aa", icon: Users },
  { id: "health", ar: "الصحة والرياضة", en: "Health and sport", kind: "expense", color: "#e53935", icon: Heart },
  { id: "pets", ar: "حيوانات أليفة", en: "Pets", kind: "expense", color: "#8d6e63", icon: PawPrint },
  { id: "travel", ar: "الرحلات", en: "Travel", kind: "expense", color: "#039be5", icon: Plane },
  { id: "gifts", ar: "هدايا", en: "Gifts", kind: "expense", color: "#ec407a", icon: Gift },
  { id: "fun", ar: "ترفيه", en: "Entertainment", kind: "expense", color: "#7e57c2", icon: Sparkles },
  { id: "tech", ar: "تكنولوجيا", en: "Technology", kind: "expense", color: "#546e7a", icon: Laptop },
  { id: "other-out", ar: "أخرى (مصاريف)", en: "Other expense", kind: "expense", color: "#757575", icon: ReceiptText },
];

function fbCategoryForName(name: string) {
  const text = name.toLowerCase();
  return FB_CATEGORIES.find((item) => text.includes(item.ar.toLowerCase()) || text.includes(item.en.toLowerCase()));
}

const EXPENSE_GROUPS: Array<{ id: string; ar: string; en: string; color: string; icon: typeof Landmark; ids: string[] }> = [
  { id: "food", ar: "الطعام/المشروبات", en: "Food and drinks", color: "#fb8c00", icon: ShoppingBag, ids: ["food", "dining"] },
  { id: "shop", ar: "تسوّق", en: "Shopping", color: "#8e24aa", icon: Gift, ids: ["shopping", "clothes"] },
  { id: "move", ar: "وسائل النقل", en: "Transport", color: "#5c6bc0", icon: Bus, ids: ["transport", "fuel"] },
  { id: "fun", ar: "ترفيه", en: "Entertainment", color: "#7e57c2", icon: Sparkles, ids: ["fun", "gifts"] },
  { id: "home", ar: "المنزل", en: "Home", color: "#3949ab", icon: House, ids: ["home"] },
  { id: "family", ar: "عائلة", en: "Family", color: "#8e24aa", icon: Users, ids: ["family"] },
  { id: "health", ar: "الصحة/الرياضة", en: "Health and sport", color: "#e53935", icon: Heart, ids: ["health"] },
  { id: "pets", ar: "حيوانات أليفة", en: "Pets", color: "#8d6e63", icon: PawPrint, ids: ["pets"] },
  { id: "travel", ar: "الرحلات", en: "Travel", color: "#039be5", icon: Plane, ids: ["travel"] },
  { id: "other", ar: "أخرى (مصاريف)", en: "Other expenses", color: "#757575", icon: ReceiptText, ids: ["tech", "other-out"] },
];

const INCOME_GROUPS: Array<{ id: string; ar: string; en: string; color: string; icon: typeof Landmark; ids: string[] }> = [
  { id: "fin", ar: "الإيرادات المالية", en: "Financial income", color: "#ef6c00", icon: Landmark, ids: ["bank-in", "salary", "contribution"] },
  { id: "other-in-g", ar: "أخرى (إيرادات)", en: "Other income", color: "#00897b", icon: CircleDollarSign, ids: ["other-in"] },
];

const CAT_ICON_PICKS: Array<{ id: string; color: string; icon: typeof Landmark }> = [
  { id: "landmark", color: "#ef6c00", icon: Landmark },
  { id: "banknote", color: "#2e7d32", icon: Banknote },
  { id: "dollar", color: "#00897b", icon: CircleDollarSign },
  { id: "users", color: "#1565c0", icon: Users },
  { id: "cart", color: "#fb8c00", icon: ShoppingBag },
  { id: "utensils", color: "#f4511e", icon: Utensils },
  { id: "bus", color: "#5c6bc0", icon: Bus },
  { id: "fuel", color: "#6d4c41", icon: Fuel },
  { id: "gift", color: "#8e24aa", icon: Gift },
  { id: "house", color: "#3949ab", icon: House },
  { id: "heart", color: "#e53935", icon: Heart },
  { id: "paw", color: "#8d6e63", icon: PawPrint },
  { id: "plane", color: "#039be5", icon: Plane },
  { id: "sparkles", color: "#7e57c2", icon: Sparkles },
  { id: "laptop", color: "#546e7a", icon: Laptop },
  { id: "receipt", color: "#757575", icon: ReceiptText },
  { id: "piggy", color: "#43a047", icon: PiggyBank },
  { id: "wallet", color: "#1e88e5", icon: WalletCards },
  { id: "card", color: "#c62828", icon: CreditCard },
  { id: "target", color: "#00897b", icon: Target },
  { id: "calendar", color: "#5c6bc0", icon: CalendarDays },
  { id: "repeat", color: "#6d4c41", icon: Repeat2 },
  { id: "scale", color: "#3949ab", icon: Scale },
  { id: "camera", color: "#d81b60", icon: Camera },
];

type CustomCategory = {
  id: string;
  kind: "income" | "expense";
  level: "main" | "sub";
  parentId: string;
  name: string;
  color: string;
  iconId: string;
};

const CUSTOM_CATS_KEY = "wazen-custom-categories";

function readCustomCats(): CustomCategory[] {
  try {
    const raw = window.localStorage.getItem(CUSTOM_CATS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as CustomCategory[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeCustomCats(rows: CustomCategory[]) {
  try { window.localStorage.setItem(CUSTOM_CATS_KEY, JSON.stringify(rows)); } catch { /* ignore */ }
}

function catIconById(iconId: string) {
  return CAT_ICON_PICKS.find((item) => item.id === iconId) ?? CAT_ICON_PICKS[0]!;
}

function CategoriesView({ locale }: { locale: Locale }) {
  const [tab, setTab] = useState<"income" | "expense">("expense");
  const [open, setOpen] = useState<string>("food");
  const [menuId, setMenuId] = useState<string | null>(null);
  const [custom, setCustom] = useState<CustomCategory[]>(() => (typeof window === "undefined" ? [] : readCustomCats()));
  const [formLevel, setFormLevel] = useState<"main" | "sub">("main");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [name, setName] = useState("");
  const [parentId, setParentId] = useState("");
  const [iconId, setIconId] = useState("cart");
  const [color, setColor] = useState("#fb8c00");
  const [pickingIcon, setPickingIcon] = useState(false);

  const persist = (next: CustomCategory[]) => {
    setCustom(next);
    writeCustomCats(next);
  };

  const builtinGroups = tab === "expense" ? EXPENSE_GROUPS : INCOME_GROUPS;
  const builtinGroupIds = new Set(builtinGroups.map((group) => group.id));
  const builtinCatIds = new Set(FB_CATEGORIES.filter((item) => item.kind === tab).map((item) => item.id));

  const resolveIcon = (iconKey: string, fallback: typeof Landmark) => catIconById(iconKey)?.icon ?? fallback;

  const groups = [
    ...builtinGroups.map((group) => {
      const override = custom.find((row) => row.id === group.id);
      const Icon = override ? resolveIcon(override.iconId, group.icon) : group.icon;
      const builtinKids = FB_CATEGORIES.filter((item) => group.ids.includes(item.id));
      const customKids = custom.filter((row) => row.kind === tab && row.level === "sub" && row.parentId === group.id && !builtinCatIds.has(row.id));
      return {
        id: group.id,
        label: override?.name ?? (locale === "ar" ? group.ar : group.en),
        color: override?.color ?? group.color,
        Icon,
        kids: [
          ...builtinKids.map((item) => {
            const kidOverride = custom.find((row) => row.id === item.id);
            if (kidOverride) {
              return { id: item.id, label: kidOverride.name, color: kidOverride.color, Icon: resolveIcon(kidOverride.iconId, item.icon), editable: true, parentId: group.id, level: "sub" as const };
            }
            return { id: item.id, label: locale === "ar" ? item.ar : item.en, color: item.color, Icon: item.icon, editable: true, parentId: group.id, level: "sub" as const };
          }),
          ...customKids.map((row) => ({
            id: row.id,
            label: row.name,
            color: row.color,
            Icon: resolveIcon(row.iconId, ReceiptText),
            editable: true,
            parentId: group.id,
            level: "sub" as const,
          })),
        ],
        isCustomOnly: false,
      };
    }),
    ...custom
      .filter((row) => row.kind === tab && row.level === "main" && !builtinGroupIds.has(row.id))
      .map((row) => {
        const Icon = resolveIcon(row.iconId, Landmark);
        const kids = custom.filter((item) => item.kind === tab && item.level === "sub" && item.parentId === row.id).map((item) => ({
          id: item.id,
          label: item.name,
          color: item.color,
          Icon: resolveIcon(item.iconId, ReceiptText),
          editable: true,
          parentId: row.id,
          level: "sub" as const,
        }));
        return { id: row.id, label: row.name, color: row.color, Icon, kids, isCustomOnly: true };
      }),
  ];

  const parentChoices = groups.map((group) => ({ id: group.id, label: group.label }));

  const closeForm = () => {
    setFormOpen(false);
    setEditingId(null);
    setPickingIcon(false);
    setName("");
    setParentId(groups[0]?.id ?? "");
    setIconId(tab === "income" ? "banknote" : "cart");
    setColor(tab === "income" ? "#2e7d32" : "#fb8c00");
    setFormLevel("main");
  };

  const openCreate = (level: "main" | "sub", forcedParent?: string) => {
    setEditingId(null);
    setFormLevel(level);
    setName("");
    setParentId(forcedParent || open || groups[0]?.id || "");
    setIconId(tab === "income" ? "banknote" : "cart");
    setColor(tab === "income" ? "#2e7d32" : "#fb8c00");
    setPickingIcon(false);
    setMenuId(null);
    setFormOpen(true);
  };

  const openEdit = (target: { id: string; label: string; color: string; level: "main" | "sub"; parentId?: string; icon?: typeof Landmark }) => {
    const existing = custom.find((row) => row.id === target.id);
    const matchedPick = CAT_ICON_PICKS.find((pick) => pick.icon === (existing ? catIconById(existing.iconId).icon : target.icon))
      ?? CAT_ICON_PICKS.find((pick) => pick.color === (existing?.color ?? target.color))
      ?? CAT_ICON_PICKS[0]!;
    setEditingId(target.id);
    setFormLevel(target.level);
    setName(existing?.name ?? target.label);
    setParentId(existing?.parentId || target.parentId || "");
    setIconId(existing?.iconId ?? matchedPick.id);
    setColor(existing?.color ?? target.color ?? matchedPick.color);
    setPickingIcon(false);
    setMenuId(null);
    setFormOpen(true);
  };

  const saveCategory = () => {
    if (!name.trim()) return;
    const pick = catIconById(iconId);
    const row: CustomCategory = {
      id: editingId ?? crypto.randomUUID(),
      kind: tab,
      level: formLevel,
      parentId: formLevel === "sub" ? parentId : "",
      name: name.trim(),
      color: color || pick.color,
      iconId,
    };
    const next = editingId
      ? custom.some((item) => item.id === editingId)
        ? custom.map((item) => item.id === editingId ? row : item)
        : [row, ...custom]
      : [row, ...custom];
    persist(next);
    if (formLevel === "main") setOpen(row.id);
    else setOpen(row.parentId);
    closeForm();
  };

  const removeCustom = (id: string) => {
    persist(custom.filter((row) => row.id !== id && row.parentId !== id));
    setMenuId(null);
  };

  const SelectedIcon = catIconById(iconId).icon;
  const formTitle = editingId
    ? (locale === "ar" ? "تعديل التصنيف" : "Edit category")
    : formLevel === "main"
      ? (locale === "ar" ? "تصنيف رئيسي جديد" : "New main category")
      : (locale === "ar" ? "تصنيف فرعي جديد" : "New subcategory");

  return (
    <div className="fb-categories-page">
      <article className="fb-card fb-categories-card">
        <div className="fb-cat-toolbar">
          <div className="fb-tabs">
            <button type="button" className={tab === "income" ? "active" : ""} onClick={() => { setTab("income"); setOpen("fin"); setMenuId(null); closeForm(); }}>{locale === "ar" ? "إيرادات" : "Income"}</button>
            <button type="button" className={tab === "expense" ? "active" : ""} onClick={() => { setTab("expense"); setOpen("food"); setMenuId(null); closeForm(); }}>{locale === "ar" ? "مصاريف" : "Expenses"}</button>
          </div>
          <button type="button" className={`primary-button${tab === "income" ? "" : " is-expense-cat"}`} onClick={() => openCreate("main")}>
            <Plus size={16} />{locale === "ar" ? "تصنيف جديد" : "New category"}
          </button>
        </div>
        <div className="fb-cat-tree">
          {groups.map((group) => {
            const expanded = open === group.id;
            const GroupIcon = group.Icon;
            return (
              <div key={group.id} className={`fb-cat-branch${expanded ? " is-open" : ""}`}>
                <div className="fb-cat-main">
                  <button type="button" className="fb-cat-main-btn" onClick={() => setOpen(expanded ? "" : group.id)}>
                    <i className="fb-cat-icon" style={{ background: group.color }}><GroupIcon size={15} /></i>
                    <strong>{group.label}</strong>
                  </button>
                  <div className="fb-cat-tools">
                    <button type="button" className="item-mini" aria-label={locale === "ar" ? "المزيد" : "More"} onClick={() => setMenuId((current) => current === `main:${group.id}` ? null : `main:${group.id}`)}><MoreVertical size={16} /></button>
                    <button type="button" className="item-mini" aria-label={locale === "ar" ? "طي/فتح" : "Expand"} onClick={() => setOpen(expanded ? "" : group.id)}><ChevronDown size={16} className={expanded ? "is-open" : ""} /></button>
                  </div>
                  {menuId === `main:${group.id}` ? (
                    <div className="fb-ledger-menu">
                      <button type="button" onClick={() => openEdit({ id: group.id, label: group.label, color: group.color, level: "main", icon: group.Icon })}>{locale === "ar" ? "تعديل" : "Edit"}</button>
                      <button type="button" onClick={() => openCreate("sub", group.id)}>{locale === "ar" ? "تصنيف فرعي" : "Add subcategory"}</button>
                      {group.isCustomOnly ? <button type="button" onClick={() => removeCustom(group.id)}>{locale === "ar" ? "حذف" : "Delete"}</button> : null}
                      {!group.isCustomOnly && custom.some((row) => row.id === group.id) ? <button type="button" onClick={() => removeCustom(group.id)}>{locale === "ar" ? "استعادة الافتراضي" : "Reset default"}</button> : null}
                    </div>
                  ) : null}
                </div>
                {expanded ? (
                  <div className="fb-cat-subs">
                    {group.kids.map((kid) => {
                      const KidIcon = kid.Icon;
                      const kidMenuId = `sub:${kid.id}`;
                      return (
                        <div key={`${group.id}:${kid.id}`} className="fb-cat-sub">
                          <i className="fb-cat-icon" style={{ background: kid.color }}><KidIcon size={14} /></i>
                          <strong>{kid.label}</strong>
                          <button
                            type="button"
                            className="item-mini"
                            aria-label={locale === "ar" ? "المزيد" : "More"}
                            onClick={() => setMenuId((current) => current === kidMenuId ? null : kidMenuId)}
                          >
                            <MoreVertical size={14} />
                          </button>
                          {menuId === kidMenuId ? (
                            <div className="fb-ledger-menu">
                              <button type="button" onClick={() => openEdit({ id: kid.id, label: kid.label, color: kid.color, level: "sub", parentId: kid.parentId, icon: kid.Icon })}>{locale === "ar" ? "تعديل" : "Edit"}</button>
                              {!builtinCatIds.has(kid.id) ? (
                                <button type="button" onClick={() => removeCustom(kid.id)}>{locale === "ar" ? "حذف" : "Delete"}</button>
                              ) : custom.some((row) => row.id === kid.id) ? (
                                <button type="button" onClick={() => removeCustom(kid.id)}>{locale === "ar" ? "استعادة الافتراضي" : "Reset default"}</button>
                              ) : null}
                            </div>
                          ) : null}
                        </div>
                      );
                    })}
                    {!group.kids.length ? <p className="modal-note">{locale === "ar" ? "لا تصنيفات فرعية." : "No subcategories."}</p> : null}
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      </article>

      <button type="button" className={`fb-cat-fab${tab === "income" ? " is-income" : ""}`} onClick={() => openCreate("main")} aria-label={locale === "ar" ? "تصنيف جديد" : "New category"}>
        <Plus size={22} />
      </button>

      {formOpen ? (
        <Modal title={formTitle} onClose={closeForm}>
          {!editingId ? (
            <div className="fb-tabs">
              <button type="button" className={formLevel === "main" ? "active" : ""} onClick={() => setFormLevel("main")}>{locale === "ar" ? "تصنيف رئيسي جديد" : "Main"}</button>
              <button type="button" className={formLevel === "sub" ? "active" : ""} onClick={() => setFormLevel("sub")}>{locale === "ar" ? "تصنيف فرعي جديد" : "Subcategory"}</button>
            </div>
          ) : null}
          <form
            className={`modal-form add-txn-modal${tab === "income" ? " is-income" : " is-expense"}`}
            onSubmit={(event) => { event.preventDefault(); saveCategory(); }}
          >
            <label><span>{locale === "ar" ? "الاسم" : "Name"}</span><input required value={name} onChange={(event) => setName(event.target.value)} /></label>
            {formLevel === "sub" ? (
              <label>
                <span>{locale === "ar" ? "التصنيف الرئيسي" : "Main category"}</span>
                <select value={parentId} onChange={(event) => setParentId(event.target.value)}>
                  {parentChoices.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
                </select>
              </label>
            ) : null}
            <div className="fb-cat-icon-field">
              <span>{locale === "ar" ? "صورة" : "Icon"}</span>
              <button type="button" className="fb-cat-icon-pick" onClick={() => setPickingIcon(true)}>
                <i className="fb-cat-icon" style={{ background: color }}><SelectedIcon size={18} /></i>
                <span>{locale === "ar" ? "اختيار أيقونة" : "Choose icon"}</span>
              </button>
            </div>
            <div className="fb-add-actions">
              <button type="button" className="text-link" onClick={closeForm}>{locale === "ar" ? "إلغاء" : "Cancel"}</button>
              <button type="submit" className="primary-button">{locale === "ar" ? "حفظ" : "Save"}</button>
            </div>
          </form>
        </Modal>
      ) : null}

      {pickingIcon ? (
        <Modal title={locale === "ar" ? "الأيقونات" : "Icons"} onClose={() => setPickingIcon(false)}>
          <div className="fb-icon-grid">
            {CAT_ICON_PICKS.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  className={iconId === item.id ? "is-active" : ""}
                  onClick={() => { setIconId(item.id); setColor(item.color); setPickingIcon(false); }}
                  aria-label={item.id}
                >
                  <i className="fb-cat-icon" style={{ background: item.color }}><Icon size={18} /></i>
                </button>
              );
            })}
          </div>
          <div className="fb-icon-colors">
            {["#e53935", "#fb8c00", "#43a047", "#1e88e5", "#8e24aa", "#00897b", "#212121", "#757575"].map((swatch) => (
              <button key={swatch} type="button" className={color === swatch ? "is-active" : ""} style={{ background: swatch }} onClick={() => setColor(swatch)} aria-label={swatch} />
            ))}
          </div>
        </Modal>
      ) : null}
    </div>
  );
}

function TemplatesView({ locale, onUse }: { locale: Locale; onUse: (kind: "income" | "expense" | "contribution") => void }) {
  const [rows, setRows] = useState<Array<{ id: string; name: string; kind: "income" | "expense" | "contribution"; categoryId: string; amount: string }>>([]);
  const [tab, setTab] = useState<"income" | "expense">("expense");
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [kind, setKind] = useState<"income" | "expense" | "contribution">("expense");
  const [categoryId, setCategoryId] = useState("food");
  const [amount, setAmount] = useState("");
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem("wazen-txn-templates");
      if (raw) setRows(JSON.parse(raw));
    } catch { /* ignore */ }
  }, []);
  const saveRows = (next: typeof rows) => {
    setRows(next);
    try { window.localStorage.setItem("wazen-txn-templates", JSON.stringify(next)); } catch { /* ignore */ }
  };
  const choices = FB_CATEGORIES.filter((item) => (kind === "expense" ? item.kind === "expense" : item.kind === "income"));
  const shown = rows.filter((row) => (tab === "expense" ? row.kind === "expense" : row.kind !== "expense"));
  return (
    <div className="dashboard-stack fb-page">
      <article className="fb-card">
        <div className="fb-tabs">
          <button type="button" className={tab === "income" ? "active" : ""} onClick={() => setTab("income")}>{locale === "ar" ? "إيرادات" : "Income"}</button>
          <button type="button" className={tab === "expense" ? "active" : ""} onClick={() => setTab("expense")}>{locale === "ar" ? "مصاريف" : "Expenses"}</button>
        </div>
        {shown.map((row) => {
          const category = FB_CATEGORIES.find((item) => item.id === row.categoryId);
          return (
            <div key={row.id} className="fb-menu-row">
              <button type="button" onClick={() => onUse(row.kind)}><span>{row.name}</span><small>{category ? (locale === "ar" ? category.ar : category.en) : row.kind} · {row.amount}</small></button>
              <button type="button" onClick={() => saveRows(rows.filter((item) => item.id !== row.id))} aria-label={locale === "ar" ? "حذف القالب" : "Delete template"}><Trash2 size={16} /></button>
            </div>
          );
        })}
        {!shown.length ? <p className="modal-note">{locale === "ar" ? "لا قوالب بعد." : "No templates yet."}</p> : null}
        <button type="button" className="secondary-button" onClick={() => setAdding((value) => !value)}><Plus size={16} />{locale === "ar" ? "قالب جديد" : "New template"}</button>
      </article>
      {adding ? <article className="fb-card fb-template-form">
        <h3>{locale === "ar" ? "قالب جديد" : "New template"}</h3>
        <input value={name} onChange={(event) => setName(event.target.value)} placeholder={locale === "ar" ? "اسم القالب" : "Template name"} />
        <select value={kind} onChange={(event) => setKind(event.target.value as typeof kind)}>
          <option value="expense">{locale === "ar" ? "مصروف" : "Expense"}</option>
          <option value="income">{locale === "ar" ? "دخل" : "Income"}</option>
          <option value="contribution">{locale === "ar" ? "مساهمة" : "Contribution"}</option>
        </select>
        <select value={categoryId} onChange={(event) => setCategoryId(event.target.value)}>
          {choices.map((item) => <option key={item.id} value={item.id}>{locale === "ar" ? item.ar : item.en}</option>)}
        </select>
        <input value={amount} onChange={(event) => setAmount(event.target.value.replace(/[^\d.]/g, ""))} placeholder={locale === "ar" ? "القيمة" : "Amount"} />
        <button type="button" className="primary-button" onClick={() => {
          if (!name.trim()) return;
          saveRows([{ id: crypto.randomUUID(), name: name.trim(), kind, categoryId, amount }, ...rows]);
          setName("");
          setAmount("");
          setAdding(false);
        }}>{locale === "ar" ? "حفظ القالب" : "Save template"}</button>
      </article> : null}
    </div>
  );
}

function TransactionModal({ data, locale, preferredSpaceId, initialKind, initialDate, budgetHint, onClose, onSaved }: {
  data: DashboardData;
  locale: Locale;
  preferredSpaceId?: string;
  initialKind?: "expense" | "income" | "contribution" | "reimbursement";
  initialDate?: string;
  budgetHint?: { name: string; remainMinor: number; currency: string; categoryId?: string } | null;
  onClose: () => void;
  onSaved: WritePatch;
}) {
  const t = copy[locale];
  const initialSpace = preferredSpaceId && data.spaces.some((space) => space.id === preferredSpaceId)
    ? preferredSpaceId
    : (data.spaces.find((space) => space.type !== "personal")?.id ?? data.spaces[0]?.id ?? "");
  const initialSpaceMeta = data.spaces.find((space) => space.id === initialSpace);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [kind, setKind] = useState(initialKind ?? (initialSpaceMeta && initialSpaceMeta.type !== "personal" ? "contribution" : "expense"));
  const [spaceId, setSpaceId] = useState(initialSpace);
  const [amount, setAmount] = useState("");
  const [description, setDescription] = useState("");
  const [notes, setNotes] = useState("");
  const [lines, setLines] = useState<Array<{ id: string; categoryId: string; amount: string }>>([
    { id: "line-1", categoryId: budgetHint?.categoryId ?? "", amount: "" },
  ]);
  const [occurredTime, setOccurredTime] = useState(() => new Date().toTimeString().slice(0, 5));
  const [pickerFor, setPickerFor] = useState<string | null>(null);
  const [scheduled, setScheduled] = useState(false);
  const [repeatEvery, setRepeatEvery] = useState("1");
  const [repeatType, setRepeatType] = useState<"monthly" | "once">("monthly");
  const [repeatCount, setRepeatCount] = useState("");
  const [isSubscription, setIsSubscription] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [allocation, setAllocation] = useState("mandatory");
  const [memberId, setMemberId] = useState("");
  const [extraPolicy, setExtraPolicy] = useState("advance_credit");
  const [paidFrom, setPaidFrom] = useState<"common_fund" | "member" | "split">("common_fund");
  const [fundAmount, setFundAmount] = useState("");
  const [memberPocketAmount, setMemberPocketAmount] = useState("");
  const [splitMemberIds, setSplitMemberIds] = useState<string[]>(() =>
    data.members.filter((member) => member.space_id === initialSpace && (member.status ?? "active") === "active").map((member) => member.id)
  );
  const [expenseSplitMode, setExpenseSplitMode] = useState<"equal" | "mixed">("equal");
  const [sharedOnEveryone, setSharedOnEveryone] = useState("");
  const [remainderMemberIds, setRemainderMemberIds] = useState<string[]>([]);
  const [selectedInvoiceIds, setSelectedInvoiceIds] = useState<string[]>([]);
  const [occurredOn, setOccurredOn] = useState(initialDate && /^\d{4}-\d{2}-\d{2}$/.test(initialDate) ? initialDate : todayDateInput());
  const [showAdvanced, setShowAdvanced] = useState(false);
  const keepOpenRef = useRef(false);
  const members = data.members.filter((member) => member.space_id === spaceId && (member.status ?? "active") === "active");
  const space = data.spaces.find((item) => item.id === spaceId);
  const plan = data.plans.find((item) => String(item.space_id) === spaceId);
  const monthlyPlan = Number(plan?.amount_minor ?? 0);
  const selectedMember = members.find((member) => member.id === memberId);
  const invoiceMonths: Array<{ id: string; period_index: number; period_key: string; amount_minor: number; paid_minor: number; status: string; due_at?: string }> = selectedMember
    ? memberInstallments(selectedMember, data.installments ?? [], plan as { space_id?: string; amount_minor?: number; duration_months?: number; starts_at?: string } | undefined)
    : [];
  const amountNumber = Number(amount || 0);
  const remainingDue = selectedMember ? memberPosition(selectedMember, data, spaceId).remainingDue : 0;
  const remainingMajor = currencyMajor(remainingDue, space?.currency ?? "OMR");
  const isGroupMemberPayment = Boolean(memberId) && space && space.type !== "personal" && (kind === "contribution" || kind === "income");
  const allocationPreview = useMemo(() => {
    const minor = Math.round(amountNumber * 1000);
    if (!isGroupMemberPayment || minor <= 0 || !invoiceMonths.length) return null;
    try { return allocateOldestFirst(invoiceMonths, minor, selectedInvoiceIds.length ? selectedInvoiceIds : undefined); }
    catch { return null; }
  }, [amountNumber, invoiceMonths, isGroupMemberPayment, selectedInvoiceIds]);
  const previewMandatory = isGroupMemberPayment && amountNumber > 0
    ? Math.min(amountNumber, remainingMajor)
    : 0;
  const previewSurplus = isGroupMemberPayment && amountNumber > previewMandatory
    ? amountNumber - previewMandatory
    : 0;
  const txnFundCashMinor = Math.max(0, Number(space?.balance_minor ?? 0));
  let txnBillMinor = 0;
  try {
    if (kind === "expense" && space && space.type !== "personal" && amount.trim()) txnBillMinor = parseMoneyToMinor(amount, space.currency);
  } catch { txnBillMinor = 0; }
  const txnCover = txnBillMinor > 0 ? coverBillFromFundCash({ billMinor: txnBillMinor, fundCashMinor: txnFundCashMinor }) : null;
  useEffect(() => {
    if (kind !== "expense" || !space || space.type === "personal" || !txnCover) return;
    if (paidFrom === "common_fund" && txnCover.mode === "split") {
      setPaidFrom("split");
      setFundAmount(currencyMajor(txnCover.fundMinor, space.currency).toFixed(3));
      setMemberPocketAmount(currencyMajor(txnCover.memberMinor, space.currency).toFixed(3));
      setMemberId("");
    } else if (paidFrom === "common_fund" && txnCover.mode === "member") {
      setPaidFrom("member");
      setMemberId("");
    } else if (paidFrom === "split" && txnCover.mode === "split") {
      try {
        const fundMinor = fundAmount.trim() ? parseNonNegativeMoneyToMinor(fundAmount, space.currency) : 0;
        if (fundMinor > txnFundCashMinor) {
          setFundAmount(currencyMajor(txnCover.fundMinor, space.currency).toFixed(3));
          setMemberPocketAmount(currencyMajor(txnCover.memberMinor, space.currency).toFixed(3));
        }
      } catch { /* ignore */ }
    }
  }, [kind, space?.type, txnCover?.mode, txnCover?.fundMinor, txnCover?.memberMinor, paidFrom, txnFundCashMinor]);

  useEffect(() => {
    const unpaid = invoiceMonths.filter((row: { amount_minor: number; paid_minor: number; id: string }) => remainingInstallmentMinor(row) > 0);
    setSelectedInvoiceIds(unpaid.slice(0, 1).map((row: { id: string }) => row.id));
  }, [memberId]);

  useEffect(() => {
    setSplitMemberIds(members.map((member) => member.id));
    setExpenseSplitMode("equal");
    setSharedOnEveryone("");
    setRemainderMemberIds([]);
  }, [spaceId]);

  const onAmountChange = (value: string) => {
    setAmount(value);
    const minor = Math.round(Number(value || 0) * 1000);
    if (minor > 0 && invoiceMonths.length) {
      try { setSelectedInvoiceIds(selectByAmount(invoiceMonths, minor)); } catch { /* ignore */ }
    }
  };
  const onSelectInvoice = (periodIndex: number) => {
    const ids = selectThroughOldest(invoiceMonths, periodIndex);
    setSelectedInvoiceIds(ids);
    setAmount((totalRemainingMinor(invoiceMonths, ids) / 1000).toFixed(3));
  };

  const resetQuickFields = () => {
    setAmount("");
    setDescription("");
    setNotes("");
    setLines([{ id: crypto.randomUUID(), categoryId: "", amount: "" }]);
    setError("");
    setOccurredOn(todayDateInput());
    setOccurredTime(new Date().toTimeString().slice(0, 5));
    setScheduled(false);
    setIsSubscription(false);
  };
  const categoryKind = kind === "expense" || kind === "reimbursement" ? "expense" : "income";
  const applyLines = (next: Array<{ id: string; categoryId: string; amount: string }>) => {
    setLines(next);
    const names = next.map((line) => FB_CATEGORIES.find((item) => item.id === line.categoryId)).filter(Boolean).map((item) => locale === "ar" ? item!.ar : item!.en);
    const joined = names.join("، ");
    setDescription(joined);
    const sum = next.reduce((total, line) => total + (Number(line.amount) || 0), 0);
    const text = sum > 0 ? String(Number(sum.toFixed(3))) : "";
    setAmount(text);
    onAmountChange(text);
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault(); setSaving(true); setError("");
    const keepOpen = keepOpenRef.current;
    keepOpenRef.current = false;
    const categoryLabel = [description.trim(), notes.trim()].filter(Boolean).join(" — ");
    try {
      if (kind === "contribution" && !memberId) throw new Error(locale === "ar" ? "اختر العضو المساهم" : "Choose the contributing member");
      if (kind === "expense" && space && space.type !== "personal" && (paidFrom === "member" || paidFrom === "split") && !memberId) {
        throw new Error(locale === "ar" ? "اختر الحساب/العضو الذي دفع المصروف" : "Choose which member paid the expense");
      }
      if (kind === "expense" && space && space.type !== "personal" && paidFrom === "common_fund" && txnCover && txnCover.mode !== "fund") {
        throw new Error(locale === "ar" ? "رصيد الصندوق لا يكفي. اختر من دفع المتبقي من حسابه." : "The fund cannot cover this bill. Choose who paid the remainder.");
      }
      if (kind === "expense" && space && space.type !== "personal" && expenseSplitMode === "mixed") {
        const preview = trySharedRemainderPreview({ amount, sharedOnEveryone, remainderMemberIds, members, currency: space.currency });
        if (!preview) throw new Error(locale === "ar" ? "أدخل مبلغ الكل ثم علّم من يتحمل المتبقي." : "Enter the amount on everyone, then tick who covers the remainder.");
      }
      if (kind === "expense" && space && space.type !== "personal" && expenseSplitMode !== "mixed" && !splitMemberIds.length) {
        throw new Error(locale === "ar" ? "اختر من يتحمل هذا المصروف" : "Choose who this expense is for");
      }
      const useSmartSplit = Boolean(isGroupMemberPayment && monthlyPlan > 0);
      const useGroupExpense = kind === "expense" && space && space.type !== "personal";
      const occurredAt = /^\d{2}:\d{2}$/.test(occurredTime) ? `${occurredOn}T${occurredTime}:00.000Z` : dateInputToOccurredAt(occurredOn);
      const allIds = members.map((member) => member.id);
      const mixedExpense = useGroupExpense && expenseSplitMode === "mixed" && space
        ? (() => {
          const totalMinor = parseMoneyToMinor(amount, space.currency);
          const sharedMinor = parseNonNegativeMoneyToMinor(sharedOnEveryone, space.currency);
          const extras = totalMinor - sharedMinor > 0 ? splitEvenly(totalMinor - sharedMinor, remainderMemberIds) : [];
          return {
            sharedAmount: sharedOnEveryone,
            sharedMemberIds: allIds,
            extraShares: extras.map((row) => ({ memberId: row.memberId, amount: currencyMajor(row.shareMinor, space.currency).toFixed(3) })),
          };
        })()
        : null;
      const descFallback = kind === "expense"
        ? (locale === "ar" ? "مصروف" : "Expense")
        : (locale === "ar" ? "عملية مالية" : "Transaction");
      const localPatch = space && useGroupExpense
        ? (() => {
          const amountMinor = parseMoneyToMinor(amount, space.currency);
          const payer = members.find((row) => row.id === memberId);
          return patchAddedTripExpense(data, {
            spaceId,
            description: categoryLabel || (locale === "ar" ? "مصروف جماعي" : "Group expense"),
            amountMinor,
            paidFrom,
            paidByMemberId: memberId || undefined,
            paidByName: paidFrom === "common_fund"
              ? (locale === "ar" ? "صندوق الجمعية" : "Association fund")
              : (payer?.display_name ?? (locale === "ar" ? "عضو" : "Member")),
            occurredAt: occurredAt ?? new Date().toISOString(),
          });
        })()
        : space
          ? (() => {
            const amountMinor = parseMoneyToMinor(amount, space.currency);
            return patchAddedTransaction(data, {
              spaceId,
              kind,
              allocation: kind === "contribution" ? "mandatory" : allocation,
              description: categoryLabel || descFallback,
              amountMinor,
              memberId: memberId || null,
              occurredAt: occurredAt ?? new Date().toISOString(),
            });
          })()
          : null;
      const scheduleRule = scheduled && space?.type === "personal";
      const appliedOptimistic = Boolean(localPatch) && !scheduleRule;
      if (localPatch && !scheduleRule) onSaved(localPatch, { sync: "soft", keepOpen });
      try {
        const response = await apiFetch("/api/dashboard", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(useGroupExpense
            ? {
                action: "addTripExpense",
                idempotencyKey: crypto.randomUUID(),
                spaceId,
                paidFrom,
                paidByMemberId: paidFrom === "member" || paidFrom === "split" ? memberId : undefined,
                ...(paidFrom === "split" ? { fundAmount, memberAmount: memberPocketAmount } : {}),
                ...(mixedExpense ?? { splitMemberIds: allIds }),
                amount,
                description: categoryLabel || (locale === "ar" ? "مصروف جماعي" : "Group expense"),
                occurredAt,
              }
            : useSmartSplit
            ? {
                action: "recordContributionPayment",
                idempotencyKey: crypto.randomUUID(),
                spaceId,
                memberId,
                amount,
                description: categoryLabel || undefined,
                extraPolicy,
                selectedIds: selectedInvoiceIds,
                occurredAt,
              }
            : scheduleRule
            ? {
                action: "addPersonalRule",
                idempotencyKey: crypto.randomUUID(),
                spaceId,
                kind: kind === "expense" ? "expense" : "income",
                name: (categoryLabel || descFallback).slice(0, 80),
                amountMode: "fixed",
                schedule: repeatType,
                amount,
                dueDay: Number(occurredOn.slice(8, 10)) || 1,
                startsAt: occurredOn,
                durationMonths: repeatType === "monthly" ? Number(repeatCount || 0) : 0,
                category: (isSubscription ? "اشتراك" : description.trim()).slice(0, 40),
              }
            : {
                action: "addTransaction",
                idempotencyKey: crypto.randomUUID(),
                kind,
                spaceId,
                amount,
                description: categoryLabel || descFallback,
                allocation: kind === "contribution" ? "mandatory" : allocation,
                memberId: memberId || undefined,
                selectedIds: selectedInvoiceIds,
                occurredAt,
              }),
        });
        const result = await response.json() as Partial<DashboardData> & { error?: string };
        if (!response.ok) throw new Error(dashboardError(result.error ?? "save failed", locale));
        if (dashboardDataKeys(result).length) onSaved(result, { sync: "soft", keepOpen });
        else if (!localPatch) onSaved(result, { sync: "force", keepOpen });
      } catch (postError) {
        if (appliedOptimistic) onSaved({}, { sync: "force", keepOpen });
        throw postError;
      }
      if (keepOpen) resetQuickFields();
      else onClose();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "SAVE_FAILED");
      window.alert(caught instanceof Error ? caught.message : "SAVE_FAILED");
    } finally { setSaving(false); }
  };

  const modalTitle = kind === "expense"
    ? (locale === "ar" ? "جديدة نفقة" : "New expense")
    : kind === "income"
      ? (locale === "ar" ? "إيراد جديد" : "New income")
      : kind === "contribution"
        ? (locale === "ar" ? "مساهمة جديدة" : "New contribution")
        : (locale === "ar" ? "استرداد جديد" : "New reimbursement");
  const saveDisabled = saving || Boolean(kind === "expense" && space && space.type !== "personal" && (((paidFrom === "split" || paidFrom === "member") && !memberId) || (paidFrom === "common_fund" && txnCover && txnCover.mode !== "fund")));

  return <Modal title={kind === "expense" ? (locale === "ar" ? "جديدة نفقة" : "New expense") : kind === "contribution" ? (locale === "ar" ? "مساهمة جديدة" : "New contribution") : (locale === "ar" ? "جديد إيراد" : "New income")} wide={Boolean(isGroupMemberPayment) || (showAdvanced && expenseSplitMode === "mixed")} className={`add-txn-modal is-${categoryKind}`} onClose={onClose}>
    <form className="modal-form fb-add-form" onSubmit={submit}>
      <div className="fb-split-lines">
        {lines.map((line) => {
          const selected = FB_CATEGORIES.find((item) => item.id === line.categoryId);
          const Icon = selected?.icon;
          return (
            <div className="fb-split-line" key={line.id}>
              {lines.length > 1 ? <button type="button" className="fb-line-remove" onClick={() => applyLines(lines.filter((item) => item.id !== line.id))}>−</button> : <span />}
              <input inputMode="decimal" value={line.amount} placeholder={locale === "ar" ? "القيمة" : "Amount"} onChange={(event) => applyLines(lines.map((item) => item.id === line.id ? { ...item, amount: event.target.value.replace(/[^\d.]/g, "") } : item))} />
              <div className="fb-cat-drop">
                <button type="button" className="fb-category-pick" aria-expanded={pickerFor === line.id} onClick={() => setPickerFor(pickerFor === line.id ? null : line.id)}>
                  {Icon ? <i style={{ background: selected?.color }}><Icon size={16} /></i> : <i />}
                  <span>{selected ? (locale === "ar" ? selected.ar : selected.en) : (locale === "ar" ? "تحديد الفئة" : "Choose category")}</span>
                  <ChevronDown size={16} />
                </button>
                {pickerFor === line.id ? (
                  <div className="fb-cat-menu" role="listbox">
                    {FB_CATEGORIES.filter((item) => item.kind === categoryKind).map((item) => {
                      const ItemIcon = item.icon;
                      return (
                        <button type="button" key={item.id} role="option" aria-selected={item.id === line.categoryId} onClick={() => { applyLines(lines.map((row) => row.id === line.id ? { ...row, categoryId: item.id } : row)); setPickerFor(null); }}>
                          <i style={{ background: item.color }}><ItemIcon size={15} /></i>
                          <span>{locale === "ar" ? item.ar : item.en}</span>
                        </button>
                      );
                    })}
                  </div>
                ) : null}
              </div>
            </div>
          );
        })}
        <button type="button" className={`fb-line-add is-${categoryKind}`} onClick={() => applyLines([...lines, { id: crypto.randomUUID(), categoryId: "", amount: "" }])}>+</button>
        <div className="fb-split-total"><span>{locale === "ar" ? "المجموع:" : "Total:"}</span><b>{formatMoney(Math.round(Number(amount || 0) * 1000), space?.currency ?? "OMR", locale)}</b></div>
        {budgetHint && kind === "expense" ? (
          <p className="fb-budget-remain-note">
            {locale === "ar"
              ? `المبلغ المتبقي من الميزانية: ${formatMoney(budgetHint.remainMinor, budgetHint.currency, locale)} (${budgetHint.name})`
              : `Budget remaining: ${formatMoney(budgetHint.remainMinor, budgetHint.currency, locale)} (${budgetHint.name})`}
          </p>
        ) : null}
      </div>
      <div>
        <span className="fb-field-label">{locale === "ar" ? "الحساب" : "Account"}</span>
        <button type="button" className="fb-account-current" onClick={() => setAccountOpen((open) => !open)}>
          <Landmark size={16} />
          <span>{space ? nameOf(space, locale) : (locale === "ar" ? "اختر الحساب" : "Choose account")}</span>
        </button>
        {accountOpen ? (
          <div className="fb-account-menu">
            {data.spaces.filter((item) => (item.status ?? "active") !== "archived").map((item) => (
              <button type="button" key={item.id} className={item.id === spaceId ? "active" : ""} onClick={() => { setSpaceId(item.id); setMemberId(""); setAccountOpen(false); }}>
                <span>{nameOf(item, locale)}</span>
                <b>{formatMoney(item.balance_minor, item.currency, locale)}</b>
              </button>
            ))}
          </div>
        ) : null}
      </div>
      <label className="fb-check-row">
        <input type="checkbox" checked={scheduled} onChange={(event) => setScheduled(event.target.checked)} />
        <span>{locale === "ar" ? "دفع مجدول" : "Scheduled payment"}</span>
      </label>
      {scheduled ? (
        <div className="fb-schedule-box">
          <label>
            <span>{locale === "ar" ? "تتكرر كل" : "Repeats every"}</span>
            <input inputMode="numeric" value={repeatEvery} onChange={(event) => setRepeatEvery(event.target.value.replace(/[^\d]/g, ""))} />
          </label>
          <label>
            <span>{locale === "ar" ? "النوع" : "Type"}</span>
            <select value={repeatType} onChange={(event) => setRepeatType(event.target.value as "monthly" | "once")}>
              <option value="monthly">{locale === "ar" ? "شهر" : "Month"}</option>
              <option value="once">{locale === "ar" ? "مرة واحدة" : "Once"}</option>
            </select>
          </label>
          <label>
            <span>{locale === "ar" ? "عدد المرات" : "Times"}</span>
            <input inputMode="numeric" value={repeatCount} onChange={(event) => setRepeatCount(event.target.value.replace(/[^\d]/g, ""))} />
          </label>
          <label className="fb-check-row">
            <input type="checkbox" checked={isSubscription} onChange={(event) => setIsSubscription(event.target.checked)} />
            <span>{locale === "ar" ? "هل هو اشتراك؟" : "Is this a subscription?"}</span>
          </label>
          {space && space.type !== "personal" ? <p className="modal-note">{locale === "ar" ? "الجدولة تُحفظ على المحفظة الشخصية. على الجمعية تُسجَّل العملية فوراً." : "Scheduling is stored on the personal wallet. On a circle the transaction posts now."}</p> : null}
        </div>
      ) : null}
      <div className="fb-when">
        <label>
          <span>{locale === "ar" ? "التاريخ" : "Date"}</span>
          <DateField required value={occurredOn} onChange={setOccurredOn} />
        </label>
        <label>
          <span>{locale === "ar" ? "الوقت" : "Time"}</span>
          <input type="time" value={occurredTime} onChange={(event) => setOccurredTime(event.target.value)} />
        </label>
      </div>
      {members.length > 0 ? (
        <label>
          <span>{kind === "contribution" || (kind === "expense" && (paidFrom === "member" || paidFrom === "split"))
            ? (locale === "ar" ? "إلى / العضو" : "To / member")
            : (locale === "ar" ? "إلى (اختياري)" : "To (optional)")}</span>
          <select
            required={kind === "contribution" || (kind === "expense" && (paidFrom === "member" || paidFrom === "split"))}
            value={memberId}
            onChange={(event) => setMemberId(event.target.value)}
          >
            <option value="">—</option>
            {members.map((member) => (
              <option key={member.id} value={member.id}>
                {member.display_name}
                {member.due_minor > member.paid_minor
                  ? (locale === "ar" ? ` · عليه ${currencyMajor(member.due_minor - member.paid_minor, space?.currency ?? "OMR").toFixed(3)}` : ` · owes ${currencyMajor(member.due_minor - member.paid_minor, space?.currency ?? "OMR").toFixed(3)}`)
                  : (member.paid_minor > member.due_minor ? (locale === "ar" ? " · له مقدّم" : " · advance") : "")}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      <label>
        <span>{locale === "ar" ? "ملاحظات (اختياري)" : "Notes (optional)"}</span>
        <input value={notes} onChange={(event) => setNotes(event.target.value)} placeholder={locale === "ar" ? "تفاصيل إضافية" : "Extra details"} />
      </label>
      {kind === "expense" && space && space.type !== "personal" ? (
        <label>
          <span>{locale === "ar" ? "دُفع من" : "Paid from"}</span>
          <select value={paidFrom} onChange={(event) => {
            const next = event.target.value as "common_fund" | "member" | "split";
            if (next === "common_fund" && txnCover && txnCover.mode !== "fund") {
              if (txnCover.mode === "member") { setPaidFrom("member"); setMemberId(""); return; }
              setPaidFrom("split");
              setFundAmount(currencyMajor(txnCover.fundMinor, space?.currency ?? "OMR").toFixed(3));
              setMemberPocketAmount(currencyMajor(txnCover.memberMinor, space?.currency ?? "OMR").toFixed(3));
              setMemberId("");
              return;
            }
            setPaidFrom(next);
            if (next === "common_fund") setMemberId("");
          }}>
            <option value="common_fund" disabled={Boolean(txnCover && txnCover.mode !== "fund")}>{locale === "ar" ? "صندوق الجمعية" : "Association fund"}</option>
            <option value="member">{locale === "ar" ? "حساب عضو" : "Member account"}</option>
            <option value="split" disabled={txnFundCashMinor <= 0}>{locale === "ar" ? "صندوق وعضو" : "Fund and member"}</option>
          </select>
        </label>
      ) : null}
      <button type="button" className="advanced-toggle" onClick={() => setShowAdvanced((v) => !v)}>
        {showAdvanced ? (locale === "ar" ? "إخفاء الخيارات المتقدمة" : "Hide advanced") : (locale === "ar" ? "خيارات متقدمة" : "Advanced options")}
      </button>
      {showAdvanced ? <>
        {kind !== "contribution" && kind !== "expense" && <label><span>{t.allocation}</span><select value={allocation} onChange={(event) => setAllocation(event.target.value)}><option value="general">{t.general}</option><option value="mandatory">{t.mandatory}</option><option value="personal_reserve">{t.personalReserve}</option></select></label>}
        {kind === "contribution" && <label><span>{locale === "ar" ? "سياسة الزيادة" : "Surplus policy"}</span><select value={extraPolicy} onChange={(event) => setExtraPolicy(event.target.value)}><option value="advance_credit">{locale === "ar" ? "مقدّم (افتراضي)" : "Advance (default)"}</option><option value="personal_reserve">{locale === "ar" ? "فائض شخصي محمي" : "Protected personal reserve"}</option><option value="voluntary_to_fund">{locale === "ar" ? "تطوع للصندوق" : "Voluntary to common fund"}</option></select></label>}
        {kind === "expense" && space && space.type !== "personal" && <FundCashCoverBanner locale={locale} currency={space.currency} fundCashMinor={txnFundCashMinor} cover={paidFrom === "member" && txnCover?.mode === "fund" ? { mode: "fund", fundMinor: txnBillMinor, memberMinor: 0 } : txnCover} />}
        {kind === "expense" && paidFrom === "split" && space && space.type !== "personal" && <div className="form-row"><label><span>{locale === "ar" ? "مبلغ الصندوق" : "Fund amount"}</span><div className="money-input"><input required type="text" inputMode="decimal" autoComplete="off" value={fundAmount} onChange={(event) => { const next = applyTypedFundShare({ typed: event.target.value, totalMinor: txnBillMinor, fundCashMinor: txnFundCashMinor, currency: space.currency }); if (!next) return; setFundAmount(next.fundAmount); if (next.memberAmount != null) setMemberPocketAmount(next.memberAmount); }} onBlur={() => { const next = finalizeTypedFundShare({ typed: fundAmount, totalMinor: txnBillMinor, fundCashMinor: txnFundCashMinor, currency: space.currency }); setFundAmount(next.fundAmount); if (next.memberAmount != null) setMemberPocketAmount(next.memberAmount); }} /><b className="money-currency"><OmrSymbol size={14} /></b></div></label><label><span>{locale === "ar" ? "مبلغ حساب العضو" : "Member amount"}</span><div className="money-input"><input required type="text" inputMode="decimal" autoComplete="off" value={memberPocketAmount} onChange={(event) => setMemberPocketAmount(event.target.value.replace(/[^\d.]/g, ""))} /><b className="money-currency"><OmrSymbol size={14} /></b></div></label></div>}
        {kind === "expense" && space && space.type !== "personal" && <GroupExpenseSplitFields includeAmount={false} amount={amount} onAmountChange={onAmountChange} splitMode={expenseSplitMode} onSplitMode={(mode) => { setExpenseSplitMode(mode); if (mode === "equal") { setSharedOnEveryone(""); setRemainderMemberIds([]); } }} sharedOnEveryone={sharedOnEveryone} onSharedOnEveryone={setSharedOnEveryone} remainderMemberIds={remainderMemberIds} onRemainderMemberIds={setRemainderMemberIds} members={members} locale={locale} currency={space.currency} paidFrom={paidFrom === "common_fund" ? "common_fund" : "member"} paidByMemberId={memberId} />}
        {isGroupMemberPayment && selectedMember && <RemainingInvoiceGrid months={invoiceMonths} selected={selectedInvoiceIds} locale={locale} currency={space?.currency ?? "OMR"} onSelectPeriod={onSelectInvoice} />}
        {isGroupMemberPayment && amountNumber > 0 && <div className="modal-note split-preview"><span>{locale === "ar" ? "القاعدة: خصم الفواتير الأقدم أولاً ثم أي زيادة كمقدّم" : "Rule: clear oldest invoices first; surplus becomes advance"}</span>{allocationPreview?.allocations.map((item) => <strong key={item.installmentId}>{item.periodKey}: {(item.amountMinor / 1000).toFixed(3)}</strong>)}<strong>{locale === "ar" ? `سداد مطالبة: ${previewMandatory.toFixed(3)}` : `Toward dues: ${previewMandatory.toFixed(3)}`}</strong><strong>{locale === "ar" ? `مقدّم: ${previewSurplus.toFixed(3)}` : `Advance: ${previewSurplus.toFixed(3)}`}</strong>{remainingMajor > 0 && <span>{locale === "ar" ? `المتبقي عليه قبل العملية: ${remainingMajor.toFixed(3)}` : `Outstanding before: ${remainingMajor.toFixed(3)}`}</span>}</div>}
      </> : null}
      {error && <p className="modal-error">{error}</p>}
      <div className="modal-actions fb-add-actions">
        <button type="button" className="secondary-button" onClick={onClose}>{t.cancel}</button>
        <button type="submit" className="primary-button" disabled={saveDisabled}>{saving ? t.saving : t.save}</button>
        <button
          type="submit"
          className="primary-button save-more-button"
          disabled={saveDisabled}
          onClick={() => { keepOpenRef.current = true; }}
        >
          {locale === "ar" ? "حفظ ← +" : "Save → +"}
        </button>
      </div>
    </form>
  </Modal>;
}

function WalletModal({ data, locale, existing, defaultType = "trip", lockType = false, onClose, onSaved, onLiveData, onDeleted }: { data: DashboardData; locale: Locale; existing?: Space; defaultType?: string; lockType?: boolean; onClose: () => void; onSaved: (next: Partial<DashboardData>) => void; onLiveData?: (next: Partial<DashboardData>) => void; onDeleted?: (next: Partial<DashboardData>) => void }) {
  const t = copy[locale];
  const plan = existing ? data.plans.find((item) => String(item.space_id) === existing.id) : undefined;
  const [saving, setSaving] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState("");
  const [name, setName] = useState(existing ? (locale === "ar" ? existing.name_ar : existing.name_en) : "");
  const [type, setType] = useState(lockType ? defaultType : defaultType);
  const [monthlyContribution, setMonthlyContribution] = useState(plan?.amount_minor ? String(Number(plan.amount_minor) / 1000) : "");
  const [durationMonths, setDurationMonths] = useState(plan?.duration_months ? String(plan.duration_months) : "");
  const [startsAt, setStartsAt] = useState((existing?.starts_at || plan?.starts_at || new Date().toISOString()).toString().slice(0, 10));
  const isGroup = ["household", "trip", "society", "group"].includes(existing?.type ?? type);
  const isPersonal = (existing?.type ?? type) === "personal";
  const contributionMinorPreview = Math.round(Number(monthlyContribution || 0) * 1000);
  const durationPreview = Math.max(0, Number(durationMonths) || 0);
  const liveGoalMinor = contributionMinorPreview > 0 && durationPreview > 0 ? contributionMinorPreview * durationPreview : 0;
  const features = planFeaturesOf(data);
  const resetExisting = async () => {
    if (!existing) return;
    setResetting(true);
    try {
      await confirmResetWalletData(
        locale,
        existing.id,
        (next) => {
          onLiveData?.(next as Partial<DashboardData>);
          onSaved(next as Partial<DashboardData>);
          onClose();
        },
        { kind: isPersonal ? "personal" : "group" },
      );
    } finally {
      setResetting(false);
    }
  };
  const deleteExisting = async () => {
    if (!existing) return;
    const confirmed = window.confirm(locale === "ar"
      ? (isPersonal
        ? "حذف المحفظة نهائياً مع كل الحسابات والعمليات؟ لا يمكن التراجع."
        : "حذف الجمعية/المحفظة نهائياً مع كل الأعضاء والعمليات؟ لا يمكن التراجع.")
      : (isPersonal
        ? "Permanently delete this wallet and all accounts and transactions? This cannot be undone."
        : "Permanently delete this association and all members and transactions? This cannot be undone."));
    if (!confirmed) return;
    setDeleting(true);
    try {
      const response = await apiFetch("/api/dashboard", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "deleteWallet", idempotencyKey: crypto.randomUUID(), spaceId: existing.id }),
      });
      const result = await response.json() as Partial<DashboardData> & { error?: string };
      if (!response.ok) {
        window.alert(dashboardError(result.error ?? "DELETE_FAILED", locale));
        return;
      }
      onDeleted?.(result);
      onClose();
    } catch (caught) {
      window.alert(caught instanceof Error ? caught.message : "DELETE_FAILED");
    } finally {
      setDeleting(false);
    }
  };
  const submit = async (event: FormEvent) => {
    event.preventDefault(); setSaving(true); setError("");
    try {
      const nextType = existing ? existing.type : (lockType ? defaultType : type);
      if (!existing && !planAllowsSpaceType(features, nextType)) {
        throw new Error(locale === "ar" ? "هذه المحفظة تحتاج ترقية الباقة." : "This wallet type needs a plan upgrade.");
      }
      const contributionText = String(monthlyContribution ?? "").trim().replace(/[^\d.]/g, "");
      const contributionValue = contributionText === "" ? 0 : Number(contributionText);
      const hasContributionPlan = isGroup && Number.isFinite(contributionValue) && contributionValue > 0;
      const response = await apiFetch("/api/dashboard", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          action: existing ? "updateWallet" : "addWallet",
          idempotencyKey: crypto.randomUUID(),
          ...(existing ? { spaceId: existing.id } : {}),
          name,
          type: existing ? existing.type : (lockType ? defaultType : type),
          goal: hasContributionPlan ? String((liveGoalMinor / 1000).toFixed(3)) : "0",
          startsAt,
          ...(hasContributionPlan
            ? { monthlyContribution: contributionText, durationMonths: Number(durationMonths) || 12, dueDay: 1 }
            : {}),
        }),
      });
      const result = await response.json() as Partial<DashboardData> & { error?: string };
      if (!response.ok) {
        const code = result.error ?? "save failed";
        const messages: Record<string, string> = locale === "ar"
          ? { PLAN_FEATURE_REQUIRED: "باقتك الحالية لا تسمح بإنشاء هذا النوع من المحافظ.", PLAN_WALLET_LIMIT: "وصلت إلى حد المحافظ في باقتك.", INVALID_WALLET: "بيانات المحفظة غير مكتملة.", INTERNAL_ERROR: "تعذر حفظ المحفظة. حدّث الصفحة وتحقق إن ظهرت، أو حاول مرة أخرى." }
          : { PLAN_FEATURE_REQUIRED: "Your current plan does not allow this wallet type.", PLAN_WALLET_LIMIT: "You reached the wallet limit on your plan.", INVALID_WALLET: "Wallet details are incomplete.", INTERNAL_ERROR: "Could not save the wallet. Refresh to check if it appeared, or try again." };
        throw new Error(messages[code] ?? code);
      }
      onSaved(result);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "SAVE_FAILED");
    } finally { setSaving(false); }
  };
  const canManageRoles = Boolean(existing && ["owner", "manager"].includes(myRoleInSpace(data, existing)));
  return <Modal title={existing ? (locale === "ar" ? "ضبط المحفظة" : "Wallet setup") : t.newWallet} wide={Boolean(existing && (isPersonal || isGroup))} xl={Boolean(existing && isPersonal)} onClose={onClose}><form className={`modal-form${existing && isPersonal ? " wallet-setup-form" : ""}`} onSubmit={submit}><label><span>{t.walletName}</span><input required value={name} onChange={(event) => setName(event.target.value)} placeholder={locale === "ar" ? "مثال: سفرة الإخوة 2027" : "e.g. Siblings trip 2027"} /></label>{!lockType && !existing && <label><span>{t.walletType}</span><select value={type} onChange={(event) => setType(event.target.value)}>{Object.entries(typeLabels[locale]).map(([value, label]) => <option key={value} value={value} disabled={!planAllowsSpaceType(features, value)}>{label}{planAllowsSpaceType(features, value) ? "" : (locale === "ar" ? " — ترقية" : " — Upgrade")}</option>)}</select></label>}{isGroup && <div className="form-row"><label><span>{locale === "ar" ? "المساهمة الشهرية (اختياري)" : "Monthly contribution (optional)"}</span><div className="money-input"><input type="text" inputMode="decimal" autoComplete="off" value={monthlyContribution} onChange={(event) => setMonthlyContribution(event.target.value.replace(/[^\d.]/g, ""))} placeholder={locale === "ar" ? "اتركه فارغاً" : "Leave blank"} /><b className="money-currency"><OmrSymbol size={14} /></b></div></label><label><span>{locale === "ar" ? "مدة الخطة بالأشهر (اختياري)" : "Plan duration in months (optional)"}</span><input type="text" inputMode="numeric" autoComplete="off" value={durationMonths} onChange={(event) => setDurationMonths(event.target.value.replace(/[^\d]/g, "").slice(0, 3))} placeholder={locale === "ar" ? "اتركه فارغاً" : "Leave blank"} /></label></div>}<label><span>{locale === "ar" ? "تاريخ بداية الجمعية / المحفظة" : "Association / wallet start date"}</span><DateField required value={startsAt} onChange={setStartsAt} /></label>{isGroup && liveGoalMinor > 0 && <div className="modal-note split-preview"><span>{locale === "ar" ? "الهدف المالي للشخص = المساهمة × عدد الأشهر" : "Personal financial goal = contribution × months"}</span><strong>{formatMoney(Number.isFinite(liveGoalMinor) ? liveGoalMinor : 0, "OMR", locale)}</strong></div>}{isGroup && liveGoalMinor <= 0 && <p className="modal-note">{locale === "ar" ? "المساهمة الشهرية وعدد الأشهر اختياريان — يمكن فتح المحفظة بدونهما وإضافتهما لاحقاً من ضبط المحفظة." : "Monthly contribution and duration are optional — you can open the wallet without them and add them later from wallet setup."}</p>}{isGroup && <p className="modal-note">{locale === "ar" ? "عند استلام مبلغ من عضو: يُخصم أولاً من المطالبات المتراكمة عليه، وأي زيادة تُسجَّل مقدّماً (له)." : "When a member pays: outstanding dues are cleared first, and any surplus is booked as advance credit."}</p>}{error && <p className="modal-error">{error}</p>}<div className="modal-actions"><button type="button" className="secondary-button" onClick={onClose}>{t.cancel}</button><button className="primary-button" disabled={saving}>{saving ? t.saving : (existing ? t.save : t.create)}</button></div></form>{existing && isGroup && <SpaceRolePermissionsPanel embedded spaceId={existing.id} locale={locale} rolePermissionsJson={existing.role_permissions_json} canManage={canManageRoles} onSaved={(nextJson) => { onLiveData?.({ spaces: data.spaces.map((item) => item.id === existing.id ? { ...item, role_permissions_json: nextJson } : item) }); }} />}{existing && isPersonal && <PersonalRulesSetup spaceId={existing.id} locale={locale} accounts={data.personalAccounts ?? []} rules={data.personalRules ?? []} onChanged={(next) => onLiveData?.(next as Partial<DashboardData>)} />}{existing && <div className="personal-reset-box wallet-danger-zone"><div><strong>{locale === "ar" ? "منطقة الخطر" : "Danger zone"}</strong><p>{isPersonal ? (locale === "ar" ? "تصفية البيانات تبقي اسم المحفظة وتحذف الحسابات والعمليات. الحذف يزيل المحفظة بالكامل." : "Wipe keeps the wallet name and deletes accounts and transactions. Delete removes the wallet entirely.") : (locale === "ar" ? "تصفية البيانات تبقي الأعضاء وخطة المساهمة واسم المحفظة. الحذف يزيل الجمعية بالكامل مع الأعضاء." : "Wipe keeps members, the contribution plan, and the wallet name. Delete removes the association and its members entirely.")}</p></div><div className="wallet-danger-actions"><button type="button" className="danger-button" disabled={resetting || deleting} onClick={() => void resetExisting()}><Trash2 size={14} />{resetting ? "…" : (locale === "ar" ? "تصفية وتصفير" : "Wipe & reset")}</button><button type="button" className="danger-button" disabled={resetting || deleting} onClick={() => void deleteExisting()}><Trash2 size={14} />{deleting ? "…" : (locale === "ar" ? "حذف المحفظة" : "Delete wallet")}</button></div></div>}</Modal>;
}

function InviteModal({ data, locale, preferredSpaceId, onClose, onDone, onEditExisting }: { data: DashboardData; locale: Locale; preferredSpaceId?: string; onClose: () => void; onDone: (message: string, patch?: Partial<DashboardData>) => void; onEditExisting: (memberId: string) => void }) {
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [dialIso2, setDialIso2] = useState(DEFAULT_DIAL_ISO2);
  const [dialCode, setDialCode] = useState(DEFAULT_DIAL_CODE);
  const [displayName, setDisplayName] = useState("");
  const [recordOnly, setRecordOnly] = useState(true);
  const [role, setRole] = useState("member");
  const [spaceId, setSpaceId] = useState(preferredSpaceId ?? data.spaces.find((space) => space.type === "society")?.id ?? data.spaces.find((space) => space.type !== "personal")?.id ?? "");
  const plan = data.plans.find((item) => item.space_id === spaceId);
  const [monthlyContribution, setMonthlyContribution] = useState(plan?.amount_minor ? String(Number(plan.amount_minor) / 1000) : "");
  const [durationMonths, setDurationMonths] = useState(plan?.duration_months ? String(plan.duration_months) : "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [conflictMemberId, setConflictMemberId] = useState("");
  const [savedContacts, setSavedContacts] = useState(data.contacts ?? []);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const totalMinor = Math.round(Number(monthlyContribution || 0) * 1000) * Math.max(1, Number(durationMonths) || 1);
  const dialOptions = dialCodesForSelect(locale);
  const applyStoredPhone = (raw: string) => {
    const parts = splitPhoneParts(raw, DEFAULT_DIAL_CODE);
    setDialCode(parts.dial);
    setDialIso2(parts.iso2);
    setPhone(parts.national);
  };
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setError("");
    setConflictMemberId("");
    try {
      const fullPhone = phone.trim() ? composeWhatsAppPhone(dialCode, phone) : "";
      const localConflict = findMemberContactConflictInRows(
        data.members.filter((member) => member.space_id === spaceId),
        { email, phone: fullPhone, displayName },
      );
      if (localConflict) {
        setConflictMemberId(localConflict.memberId);
        throw new Error(memberContactConflictMessage(localConflict, locale));
      }
      const contributionText = String(monthlyContribution ?? "").trim().replace(/[^\d.]/g, "");
      const contributionValue = contributionText === "" ? 0 : Number(contributionText);
      const hasContribution = Number.isFinite(contributionValue) && contributionValue > 0;
      const response = await apiFetch(recordOnly ? "/api/dashboard" : "/api/platform", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          action: recordOnly ? "addMember" : "inviteMember",
          idempotencyKey: crypto.randomUUID(),
          email,
          phone: fullPhone,
          displayName,
          role,
          spaceId,
          ...(hasContribution
            ? { monthlyContribution: contributionText, durationMonths: Number(durationMonths) || Number(plan?.duration_months ?? 12) || 12 }
            : {}),
        }),
      });
      const result = await response.json() as { error?: string; inviteDelivery?: string | null; conflictName?: string; conflictMemberId?: string; memberId?: string };
      if (!response.ok) {
        if (isMemberContactTakenError(result.error)) {
          const field = memberContactTakenField(result.error) ?? "name";
          const name = result.conflictName || (locale === "ar" ? "عضو آخر" : "another member");
          const fallbackId = data.members.find((member) => member.space_id === spaceId && member.display_name === result.conflictName)?.id ?? "";
          setConflictMemberId(result.conflictMemberId || fallbackId);
          throw new Error(memberContactConflictMessage({ field, displayName: name }, locale));
        }
        throw new Error(result.error ?? "Unable to create invitation");
      }
      const emailed = Boolean(email.trim()) && (
        !recordOnly || Boolean(result.inviteDelivery && result.inviteDelivery !== "failed")
      );
      const memberPatch = recordOnly && result.memberId
        ? patchAddedMember(data, {
          memberId: result.memberId,
          spaceId,
          displayName,
          email: email.trim() || undefined,
          phone: fullPhone || undefined,
          role,
          dueMinor: totalMinor,
        })
        : undefined;
      onDone(
        recordOnly
          ? (locale === "ar"
            ? (emailed
              ? `تمت إضافة ${displayName} وإرسال دعوة الانضمام إلى البريد`
              : `تمت إضافة ${displayName} — الإجمالي ${formatMoney(totalMinor, "OMR", locale)}`)
            : (emailed
              ? `${displayName} added and an invite was emailed`
              : `${displayName} added — total ${formatMoney(totalMinor, "OMR", locale)}`))
          : (locale === "ar" ? `تم إرسال دعوة الانضمام إلى ${email}` : `Join invite sent to ${email}`),
        memberPatch,
      );
    } catch (caught) {
      const code = caught instanceof Error ? caught.message : "Unable to create invitation";
      const messages: Record<string, string> = locale === "ar"
        ? { INVALID_PHONE: "رقم الهاتف غير مكتمل. اختر مفتاح الدولة وأدخل الرقم المحلي (مثال عمان: 9904406).", INVALID_MEMBER: "تعذر إضافة المساهم.", PLAN_MEMBER_LIMIT: "تم بلوغ حد الأعضاء في الخطة." }
        : { INVALID_PHONE: "Phone number is incomplete. Choose a country code and enter the local number.", INVALID_MEMBER: "Could not add this member.", PLAN_MEMBER_LIMIT: "Member limit reached for this plan." };
      setError(messages[code] ?? code);
    } finally {
      setSaving(false);
    }
  };
  const roles = locale === "ar"
    ? { manager: "مدير", supervisor: "مشرف", treasurer: "أمين صندوق", member: "عضو" }
    : { manager: "Manager", supervisor: "Supervisor", treasurer: "Treasurer", member: "Member" };
  const groupSpaces = data.spaces.filter((space) => space.type !== "personal");
  return <Modal title={locale === "ar" ? "إضافة مساهم" : "Add member"} onClose={onClose}>
    <form className="modal-form" onSubmit={submit}>
      <label><span>{locale === "ar" ? "اسم المساهم" : "Member name"}</span><input required minLength={2} maxLength={80} value={displayName} onChange={(event) => setDisplayName(event.target.value)} /></label>
      <label><span>{locale === "ar" ? "رقم الهاتف (واتساب)" : "Phone (WhatsApp)"}</span>
        <div className="phone-with-dial">
          <select
            aria-label={locale === "ar" ? "مفتاح الدولة" : "Country dial code"}
            value={dialIso2}
            onChange={(event) => {
              const next = dialOptions.find((item) => item.iso2 === event.target.value);
              if (!next) return;
              setDialIso2(next.iso2);
              setDialCode(next.dial);
            }}
          >
            {dialOptions.map((item) => (
              <option key={item.iso2} value={item.iso2}>
                {locale === "ar" ? item.nameAr : item.nameEn} (+{item.dial})
              </option>
            ))}
          </select>
          <input required={recordOnly} value={phone} onChange={(event) => setPhone(event.target.value)} placeholder={dialCode === "968" ? "9904406" : "501234567"} inputMode="tel" autoComplete="tel-national" />
        </div>
      </label>
      <label><span>{locale === "ar" ? `البريد${recordOnly ? " (اختياري)" : ""}` : `Email${recordOnly ? " (optional)" : ""}`}</span><input required={!recordOnly} type="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="member@example.com" /></label>
      <label><span>{locale === "ar" ? "الجمعية / المحفظة" : "Circle / wallet"}</span><select required value={spaceId} onChange={(event) => setSpaceId(event.target.value)}>{groupSpaces.map((space) => <option key={space.id} value={space.id}>{nameOf(space, locale)}</option>)}</select></label>
      <button type="button" className="advanced-toggle" onClick={() => setShowAdvanced((v) => !v)}>
        {showAdvanced ? (locale === "ar" ? "إخفاء المزيد" : "Hide more") : (locale === "ar" ? "خيارات إضافية" : "More options")}
      </button>
      {showAdvanced ? <>
      <div className="segmented-control"><button type="button" className={!recordOnly ? "active" : ""} onClick={() => setRecordOnly(false)}>{locale === "ar" ? "دعوة إلكترونية" : "Email invite"}</button><button type="button" className={recordOnly ? "active" : ""} onClick={() => setRecordOnly(true)}>{locale === "ar" ? "إضافة للسجل" : "Ledger member"}</button></div>
        <ContactSourceBar
          locale={locale}
          savedContacts={savedContacts}
          googleClientId={data.googleContactsClientId}
          onApply={(contact) => {
            setDisplayName(contact.displayName);
            setEmail(contact.email);
            applyStoredPhone(contact.phone);
          }}
          onContactsSaved={setSavedContacts}
        />
        <label><span>{locale === "ar" ? "من سجل العناوين" : "From address book"}</span>
          <select value="" onChange={(event) => {
            const contact = savedContacts.find((item) => item.id === event.target.value);
            if (!contact) return;
            setDisplayName(contact.display_name);
            setEmail(contact.email ?? "");
            applyStoredPhone(contact.phone ?? "");
          }}>
            <option value="">{locale === "ar" ? "اختر عضواً محفوظاً (اختياري)" : "Pick a saved member (optional)"}</option>
            {savedContacts.map((contact) => <option key={contact.id} value={contact.id}>{contact.display_name}{contact.phone ? ` · ${contact.phone}` : ""}</option>)}
          </select>
        </label>
        {recordOnly && <div className="form-row">
          <label><span>{locale === "ar" ? "قيمة الاشتراك الشهري (اختياري)" : "Monthly subscription (optional)"}</span><div className="money-input"><input type="text" inputMode="decimal" autoComplete="off" value={monthlyContribution} onChange={(event) => setMonthlyContribution(event.target.value.replace(/[^\d.]/g, ""))} placeholder={locale === "ar" ? "اتركه فارغاً بلا مستحقات" : "Leave blank for no dues"} /><b className="money-currency"><OmrSymbol size={14} /></b></div></label>
          <label><span>{locale === "ar" ? "مدة الجمعية بالأشهر (اختياري)" : "Duration in months (optional)"}</span><input type="text" inputMode="numeric" autoComplete="off" value={durationMonths} onChange={(event) => setDurationMonths(event.target.value.replace(/[^\d]/g, "").slice(0, 3))} placeholder={locale === "ar" ? "اتركه فارغاً" : "Leave blank"} /></label>
        </div>}
        {recordOnly && <div className="modal-note split-preview"><span>{locale === "ar" ? "الهدف المالي للشخص = الاشتراك × المدة" : "Personal financial goal = subscription × duration"}</span><strong>{formatMoney(Number.isFinite(totalMinor) ? totalMinor : 0, data.spaces.find((space) => space.id === spaceId)?.currency ?? "OMR", locale)}</strong></div>}
      <label><span>{locale === "ar" ? "الصلاحية" : "Access role"}</span><select value={role} onChange={(event) => setRole(event.target.value)}>{Object.entries(roles).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
      </> : null}
      {error && (
        <div className={`modal-error${conflictMemberId ? " member-exists-note" : ""}`}>
          <p>{error}</p>
          {conflictMemberId ? (
            <button type="button" className="secondary-button" onClick={() => onEditExisting(conflictMemberId)}>
              {locale === "ar" ? "تحرير البيانات" : "Edit details"}
            </button>
          ) : null}
        </div>
      )}
      <div className="modal-actions"><button type="button" className="secondary-button" onClick={onClose}>{copy[locale].cancel}</button><button className="primary-button" disabled={saving || groupSpaces.length === 0}>{saving ? copy[locale].saving : (recordOnly ? (locale === "ar" ? "إضافة المساهم" : "Add member") : copy[locale].invite)}</button></div>
    </form>
  </Modal>;
}

function ExpenseSplitPicker({
  members,
  selectedIds,
  onChange,
  locale,
  amount,
  currency,
  paidFrom,
  paidByMemberId,
  heading,
  forcePick = false,
}: {
  members: Member[];
  selectedIds: string[];
  onChange: (ids: string[]) => void;
  locale: Locale;
  amount: string;
  currency: string;
  paidFrom: "common_fund" | "member";
  paidByMemberId?: string;
  heading?: string;
  forcePick?: boolean;
}) {
  const allIds = members.map((member) => member.id);
  const isEveryone = allIds.length > 0 && selectedIds.length === allIds.length && allIds.every((id) => selectedIds.includes(id));
  const [mode, setMode] = useState<"everyone" | "pick">(forcePick || !isEveryone ? "pick" : "everyone");
  const [open, setOpen] = useState(forcePick || !isEveryone);
  const [query, setQuery] = useState("");
  const rootRef = useRef<HTMLDivElement>(null);
  const chooseEveryone = () => {
    setMode("everyone");
    setOpen(false);
    setQuery("");
    onChange(allIds);
  };
  const chooseFromList = () => {
    setMode("pick");
    setOpen(true);
    setQuery("");
    if (isEveryone) onChange([]);
  };
  const toggle = (id: string) => {
    onChange(selectedIds.includes(id) ? selectedIds.filter((item) => item !== id) : [...selectedIds, id]);
  };
  useEffect(() => {
    if (!open || forcePick) return;
    const onPointer = (event: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, forcePick]);
  const orderedSelected = members.filter((member) => selectedIds.includes(member.id)).map((member) => member.id);
  let shares: Array<{ memberId: string; shareMinor: number }> = [];
  try {
    const minor = amount.trim() ? parseMoneyToMinor(amount, currency) : 0;
    if (minor > 0 && orderedSelected.length) shares = splitEvenly(minor, orderedSelected);
  } catch { /* ignore */ }
  const shareById = new Map(shares.map((row) => [row.memberId, row.shareMinor]));
  const payerName = members.find((member) => member.id === paidByMemberId)?.display_name;
  const beneficiary = members.find((member) => member.id === orderedSelected[0]);
  const visibleMembers = members.filter((member) => member.display_name.toLowerCase().includes(query.trim().toLowerCase()));
  const triggerLabel = (() => {
    if (!orderedSelected.length) return locale === "ar" ? "اختر الأعضاء" : "Choose members";
    const names = members.filter((member) => selectedIds.includes(member.id)).map((member) => member.display_name);
    if (names.length <= 2) return names.join(locale === "ar" ? " و" : " & ");
    return locale === "ar" ? `${names.length} أعضاء محددون` : `${names.length} members selected`;
  })();
  const note = (() => {
    if (mode === "everyone") {
      return locale === "ar"
        ? `يُقسَّم على كل الأعضاء (${members.length}).`
        : `Split equally among everyone (${members.length}).`;
    }
    if (!orderedSelected.length) return locale === "ar" ? "افتح القائمة وضع علامة صح على من يتحمل المصروف." : "Open the list and tick who this expense is for.";
    if (orderedSelected.length === 1 && paidFrom === "member" && orderedSelected[0] === paidByMemberId) {
      return locale === "ar" ? "مصروف شخصي على الدافع — لا تسوية مع الباقين." : "Personal expense on the payer — no settlement with the others.";
    }
    if (orderedSelected.length === 1 && paidFrom === "member") {
      return locale === "ar"
        ? `${payerName} دفع عن ${beneficiary?.display_name}. الدافع له، والمستفيد عليه.`
        : `${payerName} paid for ${beneficiary?.display_name}. The payer is owed; the beneficiary owes.`;
    }
    if (paidFrom === "common_fund") {
      return locale === "ar"
        ? "يُخصم من الصندوق ويُقسَّم فقط على المحددين. من لم تُعلَّم صح بجانب اسمه لا يتحمل شيئاً."
        : "Taken from the fund and split only among ticked people. Anyone left unticked does not share this bill.";
    }
    return locale === "ar"
      ? "الدافع له ما دفعه عن الآخرين، والمحددون عليهم حصصهم فقط."
      : "The payer is owed what they covered for others; only the ticked people share the bill.";
  })();
  const showList = forcePick || mode === "pick";
  return (
    <div className="expense-split-picker" ref={rootRef}>
      <span>{heading ?? (locale === "ar" ? "لمن هذا المصروف؟" : "Who is this expense for?")}</span>
      {!forcePick && (
        <div className="split-picker-actions">
          <button type="button" className={`secondary-button ${mode === "everyone" ? "is-active" : ""}`} onClick={chooseEveryone}>{locale === "ar" ? "الكل" : "Everyone"}</button>
          <button type="button" className={`secondary-button ${mode === "pick" ? "is-active" : ""}`} onClick={chooseFromList}>{locale === "ar" ? "اختيار من القائمة" : "Choose from list"}</button>
          {paidFrom === "member" && paidByMemberId ? <button type="button" className="secondary-button" onClick={() => { setMode("pick"); setOpen(true); onChange([paidByMemberId]); }}>{locale === "ar" ? "شخصي للدافع" : "Payer only"}</button> : null}
        </div>
      )}
      {showList && (
        <div className="split-dropdown">
          {!forcePick && (
            <button type="button" className="split-dropdown-trigger" aria-expanded={open} aria-haspopup="listbox" onClick={() => setOpen((current) => !current)}>
              <span>{triggerLabel}</span>
              <ChevronDown size={16} />
            </button>
          )}
          {(open || forcePick) && (
            <div className="split-dropdown-panel" role="listbox" aria-multiselectable="true">
              <div className="split-dropdown-toolbar">
                <div className="split-dropdown-search">
                  <Search size={15} />
                  <input
                    type="search"
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    onKeyDown={(event) => { if (event.key === "Enter") event.preventDefault(); }}
                    placeholder={locale === "ar" ? "ابحث عن عضو" : "Search a member"}
                  />
                </div>
                <div className="split-dropdown-toolbar-actions">
                  <button type="button" onClick={() => onChange(allIds)}>{locale === "ar" ? "تحديد الكل" : "Tick all"}</button>
                  <button type="button" onClick={() => onChange([])}>{locale === "ar" ? "مسح" : "Clear"}</button>
                </div>
              </div>
              {visibleMembers.map((member) => {
                const selected = selectedIds.includes(member.id);
                const share = shareById.get(member.id);
                return (
                  <label key={member.id} className={`split-dropdown-option ${selected ? "is-checked" : ""}`}>
                    <input type="checkbox" checked={selected} onChange={() => toggle(member.id)} />
                    <span>{member.display_name}</span>
                    <em>{selected
                      ? (share != null ? formatMoney(share, currency, locale) : (locale === "ar" ? "محدد" : "Ticked"))
                      : (locale === "ar" ? "—" : "—")}</em>
                  </label>
                );
              })}
              {!visibleMembers.length && <p className="split-dropdown-empty">{locale === "ar" ? "لا يوجد اسم مطابق." : "No matching name."}</p>}
            </div>
          )}
        </div>
      )}
      {!forcePick && <p className="modal-note">{note}</p>}
    </div>
  );
}

function trySharedRemainderPreview(input: {
  amount: string;
  sharedOnEveryone: string;
  remainderMemberIds: string[];
  members: Member[];
  currency: string;
}) {
  try {
    if (!input.sharedOnEveryone.trim()) return null;
    return composeSharedRemainder({
      totalMinor: parseMoneyToMinor(input.amount, input.currency),
      sharedMinor: parseNonNegativeMoneyToMinor(input.sharedOnEveryone, input.currency),
      remainderMemberIds: input.remainderMemberIds,
      allowedIds: input.members.map((member) => member.id),
    });
  } catch {
    return null;
  }
}

function GroupExpenseSplitFields({
  includeAmount,
  amount,
  onAmountChange,
  splitMode,
  onSplitMode,
  sharedOnEveryone,
  onSharedOnEveryone,
  remainderMemberIds,
  onRemainderMemberIds,
  members,
  locale,
  currency,
  paidFrom,
  paidByMemberId,
}: {
  includeAmount: boolean;
  amount: string;
  onAmountChange: (value: string) => void;
  splitMode: "equal" | "mixed";
  onSplitMode: (mode: "equal" | "mixed") => void;
  sharedOnEveryone: string;
  onSharedOnEveryone: (value: string) => void;
  remainderMemberIds: string[];
  onRemainderMemberIds: (ids: string[]) => void;
  members: Member[];
  locale: Locale;
  currency: string;
  paidFrom: "common_fund" | "member";
  paidByMemberId?: string;
}) {
  let remainderMinor = 0;
  let remainderLabel = "";
  let sharedTooHigh = false;
  try {
    if (splitMode === "mixed" && amount.trim() && sharedOnEveryone.trim()) {
      const totalMinor = parseMoneyToMinor(amount, currency);
      const sharedMinor = parseNonNegativeMoneyToMinor(sharedOnEveryone, currency);
      if (sharedMinor > totalMinor) sharedTooHigh = true;
      else remainderMinor = totalMinor - sharedMinor;
      remainderLabel = formatMoney(remainderMinor, currency, locale);
    }
  } catch { /* ignore */ }
  const preview = splitMode === "equal"
    ? (() => {
      try {
        const totalMinor = parseMoneyToMinor(amount, currency);
        const ids = members.map((member) => member.id);
        if (!ids.length || totalMinor <= 0) return null;
        return { totalMinor, splits: splitEvenly(totalMinor, ids) };
      } catch {
        return null;
      }
    })()
    : trySharedRemainderPreview({ amount, sharedOnEveryone, remainderMemberIds, members, currency });
  const showRemainderPicker = splitMode === "mixed" && Boolean(sharedOnEveryone.trim()) && remainderMinor > 0 && !sharedTooHigh;
  return (
    <>
      {includeAmount && <label><span>{locale === "ar" ? "المبلغ الكلي" : "Total amount"}</span><div className="money-input"><input required type="number" min="0.01" step="0.001" value={amount} onChange={(event) => onAmountChange(event.target.value)} /><b className="money-currency"><OmrSymbol size={14} /></b></div></label>}
      <div className="expense-split-mode">
        <button type="button" className={`secondary-button ${splitMode === "equal" ? "is-active" : ""}`} onClick={() => onSplitMode("equal")}>{locale === "ar" ? "الكل" : "Everyone"}</button>
        <button type="button" className={`secondary-button ${splitMode === "mixed" ? "is-active" : ""}`} onClick={() => onSplitMode("mixed")}>{locale === "ar" ? "اختيار من القائمة" : "Choose from list"}</button>
      </div>
      {splitMode === "equal" && <p className="modal-note">{locale === "ar" ? `يُقسَّم المبلغ الكلي مباشرة على كل الأعضاء (${members.length}).` : `The total is split equally among everyone (${members.length}).`}</p>}
      {splitMode === "mixed" && (
        <>
          <label><span>{locale === "ar" ? "المبلغ الذي سيُخصم على الكل" : "Amount charged to everyone"}</span><div className="money-input"><input type="number" min="0" step="0.001" value={sharedOnEveryone} onChange={(event) => onSharedOnEveryone(event.target.value)} placeholder="0.000" /><b className="money-currency"><OmrSymbol size={14} /></b></div></label>
          {sharedTooHigh && <p className="modal-error">{locale === "ar" ? "مبلغ الكل لا يمكن أن يتجاوز المبلغ الكلي." : "The shared amount cannot exceed the total."}</p>}
          {Boolean(sharedOnEveryone.trim()) && !sharedTooHigh && (
            <div className="split-remainder-banner">
              <span>{locale === "ar" ? "المتبقي" : "Remainder"}</span>
              <strong>{remainderLabel || "—"}</strong>
            </div>
          )}
          {showRemainderPicker && (
            <ExpenseSplitPicker
              members={members}
              selectedIds={remainderMemberIds}
              onChange={onRemainderMemberIds}
              locale={locale}
              amount={currencyMajor(remainderMinor, currency).toFixed(3)}
              currency={currency}
              paidFrom={paidFrom}
              paidByMemberId={paidByMemberId}
              heading={locale === "ar" ? `من يتحمل المتبقي ${remainderLabel}؟` : `Who covers the remaining ${remainderLabel}?`}
              forcePick
            />
          )}
        </>
      )}
      {preview && (
        <p className="modal-note">{locale === "ar"
          ? `حصة كل عضو: ${preview.splits.map((row) => `${members.find((member) => member.id === row.memberId)?.display_name ?? row.memberId} ${formatMoney(row.shareMinor, currency, locale)}`).join(" · ")}`
          : `Each share: ${preview.splits.map((row) => `${members.find((member) => member.id === row.memberId)?.display_name ?? row.memberId} ${formatMoney(row.shareMinor, currency, locale)}`).join(" · ")}`}</p>
      )}
    </>
  );
}

function FundCashCoverBanner({
  locale,
  currency,
  fundCashMinor,
  cover,
}: {
  locale: Locale;
  currency: string;
  fundCashMinor: number;
  cover: { mode: "fund" | "member" | "split"; fundMinor: number; memberMinor: number } | null;
}) {
  const cashLabel = formatMoney(fundCashMinor, currency, locale);
  if (!cover || cover.mode === "fund") {
    return <p className="modal-note">{locale === "ar" ? `نقد الصندوق المتاح ${cashLabel}.` : `Fund cash available ${cashLabel}.`}</p>;
  }
  if (cover.mode === "member") {
    return <p className="modal-error">{locale === "ar"
      ? "الصندوق فارغ. اختر العضو الذي دفع الفاتورة حتى يظهر لاحقاً من يحوّل لمن، ولا يصير الصندوق سالباً."
      : "The fund is empty. Choose which member paid so later transfers stay clear and the fund does not go negative."}</p>;
  }
  return <p className="modal-error">{locale === "ar"
    ? `الصندوق فيه ${formatMoney(cover.fundMinor, currency, locale)} فقط. المتبقي ${formatMoney(cover.memberMinor, currency, locale)} يجب أن يُدفع من حساب عضو — اختر من دفع حتى لا يصير الصندوق سالباً ويعرف لاحقاً من يحوّل لمن وكم.`
    : `The fund only has ${formatMoney(cover.fundMinor, currency, locale)}. The remaining ${formatMoney(cover.memberMinor, currency, locale)} must come from a member — pick who paid so the fund does not go negative and later transfers stay clear.`}</p>;
}

function TripExpenseModal({ data, locale, preferredSpaceId, expenseId, onClose, onSaved }: { data: DashboardData; locale: Locale; preferredSpaceId?: string; expenseId?: string; onClose: () => void; onSaved: (next: Partial<DashboardData>) => void }) {
  const groupSpaces = data.spaces.filter((space) => ["household", "trip", "society", "group"].includes(space.type));
  const existing = expenseId ? data.tripExpenses.find((item) => item.id === expenseId) : undefined;
  const initialSpaceId = existing?.space_id
    ?? (preferredSpaceId && groupSpaces.some((space) => space.id === preferredSpaceId) ? preferredSpaceId : (groupSpaces[0]?.id ?? ""));
  const [spaceId, setSpaceId] = useState(initialSpaceId);
  const members = data.members.filter((member) => member.space_id === spaceId && (member.status ?? "active") === "active");
  const space = data.spaces.find((item) => item.id === spaceId);
  const currency = space?.currency ?? "OMR";
  const existingSplitRows = existing
    ? data.expenseSplits.filter((split) => split.expense_id === existing.id && members.some((member) => member.id === split.member_id))
    : [];
  const inferred = inferSharedRemainder(existingSplitRows, members.map((member) => member.id));
  const [paidFrom, setPaidFrom] = useState<"common_fund" | "member" | "split">(existing?.paid_from === "common_fund" ? "common_fund" : existing ? "member" : "common_fund");
  const [paidByMemberId, setPayer] = useState(existing?.paid_by_member_id ?? members[0]?.id ?? "");
  const existingAmountLabel = existing ? currencyMajor(existing.amount_minor, data.spaces.find((item) => item.id === existing.space_id)?.currency ?? "OMR").toFixed(3) : "";
  const [fundAmount, setFundAmount] = useState(existing?.paid_from === "common_fund" ? existingAmountLabel : "");
  const [memberAmount, setMemberAmount] = useState(existing && existing.paid_from !== "common_fund" ? existingAmountLabel : "");
  const [splitMode, setSplitMode] = useState<"equal" | "mixed">(inferred.mode);
  const [sharedOnEveryone, setSharedOnEveryone] = useState(inferred.mode === "mixed" ? currencyMajor(inferred.sharedMinor, currency).toFixed(3) : "");
  const [remainderMemberIds, setRemainderMemberIds] = useState<string[]>(inferred.remainderIds);
  const [amount, setAmount] = useState(existing ? currencyMajor(existing.amount_minor, data.spaces.find((item) => item.id === existing.space_id)?.currency ?? "OMR").toFixed(3) : "");
  const [description, setDescription] = useState(existing?.description ?? "");
  const [occurredOn, setOccurredOn] = useState(occurredAtToDateInput(existing?.occurred_at));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const existingFundMinor = existing?.paid_from === "common_fund" ? Number(existing.amount_minor) || 0 : 0;
  const fundCashMinor = Math.max(0, Number(space?.balance_minor ?? 0) + existingFundMinor);
  let billMinor = 0;
  try {
    if (amount.trim()) billMinor = parseMoneyToMinor(amount, currency);
  } catch { billMinor = 0; }
  const cover = billMinor > 0 ? coverBillFromFundCash({ billMinor, fundCashMinor }) : null;
  useEffect(() => {
    if (!cover) return;
    if (paidFrom === "common_fund" && cover.mode === "split") {
      setPaidFrom("split");
      setFundAmount(currencyMajor(cover.fundMinor, currency).toFixed(3));
      setMemberAmount(currencyMajor(cover.memberMinor, currency).toFixed(3));
      setPayer("");
    } else if (paidFrom === "common_fund" && cover.mode === "member") {
      setPaidFrom("member");
      setPayer("");
    } else if (paidFrom === "split" && cover.mode === "split") {
      try {
        const fundMinor = fundAmount.trim() ? parseNonNegativeMoneyToMinor(fundAmount, currency) : 0;
        if (fundMinor > fundCashMinor) {
          setFundAmount(currencyMajor(cover.fundMinor, currency).toFixed(3));
          setMemberAmount(currencyMajor(cover.memberMinor, currency).toFixed(3));
        }
      } catch { /* ignore */ }
    }
  }, [cover?.mode, cover?.fundMinor, cover?.memberMinor, paidFrom, fundCashMinor, currency]);
  const mixedPreview = splitMode === "mixed"
    ? trySharedRemainderPreview({ amount, sharedOnEveryone, remainderMemberIds, members, currency })
    : null;
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!spaceId) return;
    if (splitMode === "mixed" && !mixedPreview) {
      setError(locale === "ar" ? "أدخل مبلغ الكل ثم علّم من يتحمل المتبقي." : "Enter the amount on everyone, then tick who covers the remainder.");
      return;
    }
    if (paidFrom === "common_fund" && cover && cover.mode !== "fund") {
      setError(locale === "ar" ? "رصيد الصندوق لا يكفي. اختر من دفع المتبقي من حسابه." : "The fund cannot cover this bill. Choose who paid the remainder.");
      return;
    }
    if ((paidFrom === "split" || (paidFrom === "member" && cover?.mode === "member")) && !paidByMemberId) {
      setError(locale === "ar" ? "اختر العضو الذي دفع المتبقي حتى يظهر لاحقاً من يحوّل لمن." : "Choose which member paid the remainder so later transfers stay clear.");
      return;
    }
    setSaving(true);
    setError("");
    try {
      const occurredAt = dateInputToOccurredAt(occurredOn);
      const allIds = members.map((member) => member.id);
      let payload: Record<string, unknown>;
      if (splitMode === "mixed" && mixedPreview) {
        const totalMinor = parseMoneyToMinor(amount, currency);
        const sharedMinor = parseNonNegativeMoneyToMinor(sharedOnEveryone, currency);
        const extras = totalMinor - sharedMinor > 0 ? splitEvenly(totalMinor - sharedMinor, remainderMemberIds) : [];
        payload = {
          amount,
          sharedAmount: sharedOnEveryone,
          sharedMemberIds: allIds,
          extraShares: extras.map((row) => ({ memberId: row.memberId, amount: currencyMajor(row.shareMinor, currency).toFixed(3) })),
        };
      } else {
        payload = { splitMemberIds: allIds, amount };
      }
      if (paidFrom === "split") {
        payload.fundAmount = fundAmount;
        payload.memberAmount = memberAmount;
      }
      const pocketPayer = paidFrom === "member" || paidFrom === "split" ? paidByMemberId : undefined;
      const response = await apiFetch("/api/dashboard", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(existing
          ? {
              action: "updateTripExpense",
              idempotencyKey: crypto.randomUUID(),
              expenseId: existing.id,
              paidFrom,
              paidByMemberId: pocketPayer,
              description,
              ...payload,
            }
          : {
              action: "addTripExpense",
              idempotencyKey: crypto.randomUUID(),
              spaceId,
              paidFrom,
              paidByMemberId: pocketPayer,
              description,
              occurredAt,
              ...payload,
            }),
      });
      const result = await response.json() as Partial<DashboardData> & { error?: string };
      if (!response.ok) throw new Error(result.error);
      if (dashboardDataKeys(result).length || existing) {
        onSaved(result);
      } else {
        const amountMinor = parseMoneyToMinor(amount, currency);
        const payer = members.find((member) => member.id === paidByMemberId);
        onSaved(patchAddedTripExpense(data, {
          spaceId,
          description,
          amountMinor,
          paidFrom,
          paidByMemberId: paidByMemberId || undefined,
          paidByName: paidFrom === "common_fund"
            ? (locale === "ar" ? "صندوق الجمعية" : "Association fund")
            : (payer?.display_name ?? (locale === "ar" ? "عضو" : "Member")),
          occurredAt: occurredAt ?? new Date().toISOString(),
        }));
      }
    } catch (caught) {
      const code = caught instanceof Error ? caught.message : "SAVE_FAILED";
      const messages: Record<string, string> = locale === "ar"
        ? { EXPENSE_ALREADY_SETTLED: "لا يمكن تعديل مصروف سُوّيت حصصه. احذف التسوية أولاً أو سجّل مصروفاً جديداً.", INSUFFICIENT_FUNDS: "رصيد الصندوق لا يكفي.", FUND_SHORTFALL_REQUIRES_MEMBER: "رصيد الصندوق لا يكفي. اختر من دفع المتبقي من حسابه حتى لا يصير الصندوق سالباً.", INVALID_AMOUNT: "المبلغ غير صالح.", INVALID_SPLIT: "علّم من يتحمل المتبقي.", AMOUNT_SPLIT_MISMATCH: "مجموع الحصص لا يطابق المبلغ.", INVALID_PAYER: "اختر العضو الذي دفع المتبقي." }
        : { EXPENSE_ALREADY_SETTLED: "This expense already has settled shares.", INSUFFICIENT_FUNDS: "Insufficient fund balance.", FUND_SHORTFALL_REQUIRES_MEMBER: "The fund cannot cover this bill. Choose which member paid the remainder.", INVALID_AMOUNT: "Invalid amount.", INVALID_SPLIT: "Tick who covers the remainder.", AMOUNT_SPLIT_MISMATCH: "The shares do not add up to the total.", INVALID_PAYER: "Choose which member paid the remainder." };
      setError(messages[code] ?? dashboardError(code, locale));
    } finally {
      setSaving(false);
    }
  };
  return (
    <Modal title={existing ? (locale === "ar" ? "تعديل مصروف جماعي" : "Edit group expense") : (locale === "ar" ? "إضافة مصروف جماعي" : "Add group expense")} wide={splitMode === "mixed"} onClose={onClose}>
      <form className="modal-form" onSubmit={submit}>
        <label><span>{locale === "ar" ? "المحفظة" : "Wallet"}</span><select required disabled={Boolean(existing)} value={spaceId} onChange={(event) => { const next = event.target.value; setSpaceId(next); const nextMembers = data.members.filter((member) => member.space_id === next && (member.status ?? "active") === "active"); setPayer(nextMembers[0]?.id ?? ""); setSplitMode("equal"); setSharedOnEveryone(""); setRemainderMemberIds([]); }}>{groupSpaces.map((item) => <option key={item.id} value={item.id}>{nameOf(item, locale)}</option>)}</select></label>
        <label><span>{locale === "ar" ? "دُفع من" : "Paid from"}</span><select value={paidFrom} onChange={(event) => {
          const next = event.target.value as "common_fund" | "member" | "split";
          if (next === "common_fund" && cover && cover.mode !== "fund") {
            if (cover.mode === "member") { setPaidFrom("member"); setPayer(""); return; }
            setPaidFrom("split");
            setFundAmount(currencyMajor(cover.fundMinor, currency).toFixed(3));
            setMemberAmount(currencyMajor(cover.memberMinor, currency).toFixed(3));
            setPayer("");
            return;
          }
          setPaidFrom(next);
          if (next === "split" && cover?.mode === "split" && !fundAmount.trim()) {
            setFundAmount(currencyMajor(cover.fundMinor, currency).toFixed(3));
            setMemberAmount(currencyMajor(cover.memberMinor, currency).toFixed(3));
            setPayer("");
          }
        }}><option value="common_fund" disabled={Boolean(cover && cover.mode !== "fund")}>{locale === "ar" ? "صندوق الجمعية" : "Association fund"}</option><option value="member">{locale === "ar" ? "حساب عضو" : "Member account"}</option><option value="split" disabled={fundCashMinor <= 0}>{locale === "ar" ? "صندوق وعضو" : "Fund and member"}</option></select></label>
        <FundCashCoverBanner locale={locale} currency={currency} fundCashMinor={fundCashMinor} cover={paidFrom === "member" && cover?.mode === "fund" ? { mode: "fund", fundMinor: billMinor, memberMinor: 0 } : cover} />
        {paidFrom === "split" && (
          <>
            <div className="form-row">
              <label><span>{locale === "ar" ? "مبلغ الصندوق" : "Fund amount"}</span><div className="money-input"><input required type="text" inputMode="decimal" autoComplete="off" value={fundAmount} onChange={(event) => {
                const next = applyTypedFundShare({ typed: event.target.value, totalMinor: billMinor, fundCashMinor, currency });
                if (!next) return;
                setFundAmount(next.fundAmount);
                if (next.memberAmount != null) setMemberAmount(next.memberAmount);
              }} onBlur={() => {
                const next = finalizeTypedFundShare({ typed: fundAmount, totalMinor: billMinor, fundCashMinor, currency });
                setFundAmount(next.fundAmount);
                if (next.memberAmount != null) setMemberAmount(next.memberAmount);
              }} /><b className="money-currency"><OmrSymbol size={14} /></b></div></label>
              <label><span>{locale === "ar" ? "مبلغ حساب العضو" : "Member amount"}</span><div className="money-input"><input required type="text" inputMode="decimal" autoComplete="off" value={memberAmount} onChange={(event) => setMemberAmount(event.target.value.replace(/[^\d.]/g, ""))} /><b className="money-currency"><OmrSymbol size={14} /></b></div></label>
            </div>
            <p className="modal-note">{locale === "ar" ? "يُحفظ كمصروفين بنفس التقسيمة: جزء الصندوق يُخصم من الصندوق، وجزء العضو يظهر في «من الجيب» وله على الآخرين." : "Saved as two expenses with the same split: the fund part leaves cash, the member part is pocket (he is owed)."}</p>
          </>
        )}
        {(paidFrom === "member" || paidFrom === "split") && <label><span>{locale === "ar" ? "العضو الذي دفع" : "Member who paid"}</span><select required value={paidByMemberId} onChange={(event) => setPayer(event.target.value)}><option value="">{locale === "ar" ? "— اختر من دفع —" : "— Choose who paid —"}</option>{members.map((member) => <option key={member.id} value={member.id}>{member.display_name}</option>)}</select></label>}
        <GroupExpenseSplitFields
          includeAmount
          amount={amount}
          onAmountChange={(value) => {
            setAmount(value);
            if (paidFrom !== "split") return;
            try {
              const totalMinor = parseMoneyToMinor(value, currency);
              const rawFund = fundAmount.trim() ? parseNonNegativeMoneyToMinor(fundAmount, currency) : 0;
              const capped = Math.min(rawFund || fundCashMinor, fundCashMinor, Math.max(0, totalMinor - 1));
              if (capped > 0 && capped < totalMinor) {
                if (capped !== rawFund) setFundAmount(currencyMajor(capped, currency).toFixed(3));
                setMemberAmount(currencyMajor(totalMinor - capped, currency).toFixed(3));
              }
            } catch { /* ignore */ }
          }}
          splitMode={splitMode}
          onSplitMode={(mode) => {
            setSplitMode(mode);
            if (mode === "equal") { setSharedOnEveryone(""); setRemainderMemberIds([]); }
            if (mode === "mixed" && !sharedOnEveryone.trim()) setSharedOnEveryone("0");
          }}
          sharedOnEveryone={sharedOnEveryone}
          onSharedOnEveryone={setSharedOnEveryone}
          remainderMemberIds={remainderMemberIds}
          onRemainderMemberIds={setRemainderMemberIds}
          members={members}
          locale={locale}
          currency={currency}
          paidFrom={paidFrom === "common_fund" ? "common_fund" : "member"}
          paidByMemberId={paidByMemberId}
        />
        {!existing && <label><span>{locale === "ar" ? "تاريخ المصروف" : "Expense date"}</span><DateField required value={occurredOn} onChange={setOccurredOn} /></label>}
        <label><span>{locale === "ar" ? "الوصف" : "Description"}</span><input required minLength={2} maxLength={300} value={description} onChange={(event) => setDescription(event.target.value)} /></label>
        {error && <p className="modal-error">{error}</p>}
        <div className="modal-actions"><button type="button" className="secondary-button" onClick={onClose}>{copy[locale].cancel}</button><button className="primary-button" disabled={saving || !spaceId || !members.length || (splitMode === "mixed" && !mixedPreview) || ((paidFrom === "split" || paidFrom === "member") && !paidByMemberId) || Boolean(paidFrom === "common_fund" && cover && cover.mode !== "fund")}>{saving ? copy[locale].saving : copy[locale].save}</button></div>
      </form>
    </Modal>
  );
}

function ClonePeriodModal({ data, locale, space, onClose, onSaved }: { data: DashboardData; locale: Locale; space: Space; onClose: () => void; onSaved: (next: Partial<DashboardData>) => void }) {
  const members = data.members.filter((member) => member.space_id === space.id && member.status === "active");
  const plan = data.plans.find((item) => String(item.space_id) === space.id);
  const [name, setName] = useState(`${space.name_ar} · ${new Date().getFullYear() + 1}`);
  const [startsAt, setStartsAt] = useState(new Date().toISOString().slice(0, 10));
  const [selected, setSelected] = useState<string[]>(members.map((member) => member.id));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const monthly = plan?.amount_minor ? String(Number(plan.amount_minor) / 1000) : "20";
  const duration = String(plan?.duration_months ?? 12);
  const toggle = (id: string) => setSelected((current) => current.includes(id) ? current.filter((item) => item !== id) : [...current, id]);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setSaving(true); setError("");
    try {
      const response = await apiFetch("/api/dashboard", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          action: "addWallet",
          idempotencyKey: crypto.randomUUID(),
          name,
          type: space.type === "trip" ? "society" : space.type,
          monthlyContribution: monthly,
          durationMonths: Number(duration) || 12,
          dueDay: 1,
          startsAt,
          cloneFromSpaceId: space.id,
          cloneMemberIds: selected,
          goal: "0",
        }),
      });
      const result = await response.json() as Partial<DashboardData> & { error?: string };
      if (!response.ok) throw new Error(result.error ?? "CLONE_FAILED");
      onSaved(result);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "CLONE_FAILED");
    } finally { setSaving(false); }
  };
  return (
    <Modal title={locale === "ar" ? "فتح فترة جديدة / استنساخ الجمعية" : "Open new period / clone association"} wide onClose={onClose}>
      <form className="modal-form" onSubmit={submit}>
        <p className="modal-note">{locale === "ar" ? "تُنشأ جمعية جديدة بنفس الاشتراك والمدة. ألغِ تحديد من لن يشارك، أو أضف لاحقاً من سجل العناوين." : "Creates a new association with the same dues. Uncheck anyone who will not join; add others later from the address book."}</p>
        <label><span>{locale === "ar" ? "اسم الفترة / الجمعية الجديدة" : "New period / association name"}</span><input required minLength={2} value={name} onChange={(event) => setName(event.target.value)} /></label>
        <label><span>{locale === "ar" ? "تاريخ البداية" : "Start date"}</span><DateField required value={startsAt} onChange={setStartsAt} /></label>
        <div className="month-grid selectable">
          {members.map((member) => (
            <button type="button" key={member.id} className={`month-chip ${selected.includes(member.id) ? "selected" : ""}`} onClick={() => toggle(member.id)}>
              <strong>{member.display_name}</strong>
              <span>{selected.includes(member.id) ? (locale === "ar" ? "سيُنقل" : "Included") : (locale === "ar" ? "مستبعد" : "Excluded")}</span>
            </button>
          ))}
        </div>
        {error && <p className="modal-error">{error}</p>}
        <div className="modal-actions"><button type="button" className="secondary-button" onClick={onClose}>{copy[locale].cancel}</button><button className="primary-button" disabled={saving || !selected.length}>{saving ? copy[locale].saving : (locale === "ar" ? "فتح الفترة الجديدة" : "Open new period")}</button></div>
      </form>
    </Modal>
  );
}

function SurplusWithdrawModal({ data, locale, memberId, onClose, onSaved }: { data: DashboardData; locale: Locale; memberId: string; onClose: () => void; onSaved: (next: Partial<DashboardData>) => void }) {
  const member = data.members.find((item) => item.id === memberId);
  const space = data.spaces.find((item) => item.id === member?.space_id);
  const maxMajor = currencyMajor(member?.extra_minor ?? 0, space?.currency ?? "OMR").toFixed(3);
  const [amount, setAmount] = useState(maxMajor);
  const [description, setDescription] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!member || !space) return;
    setSaving(true);
    setError("");
    try {
      const response = await apiFetch("/api/dashboard", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          action: "withdrawSurplus",
          idempotencyKey: crypto.randomUUID(),
          spaceId: space.id,
          memberId: member.id,
          amount,
          ...(description.trim() ? { description: description.trim() } : {}),
        }),
      });
      const result = await response.json() as Partial<DashboardData> & { error?: string };
      if (!response.ok) throw new Error(result.error ?? "WITHDRAW_FAILED");
      onSaved(result);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "WITHDRAW_FAILED");
    } finally {
      setSaving(false);
    }
  };
  return (
    <Modal title={locale === "ar" ? "صرف فائض شخصي" : "Withdraw personal surplus"} onClose={onClose}>
      <form className="modal-form" onSubmit={submit}>
        <p className="modal-note">
          {locale === "ar"
            ? `الفائض ملك لـ ${member?.display_name ?? "العضو"} ولا يُخصم من رصيد الصندوق المشترك.`
            : `Surplus belongs to ${member?.display_name ?? "the member"} and never debits the shared fund balance.`}
        </p>
        <label>
          <span>{locale === "ar" ? "المبلغ المتاح" : "Available reserve"}</span>
          <strong className="reserve-amount">{formatMoney(member?.extra_minor ?? 0, space?.currency ?? "OMR", locale)}</strong>
        </label>
        <label>
          <span>{locale === "ar" ? "مبلغ الصرف" : "Withdrawal amount"}</span>
          <div className="money-input">
            <input required type="number" min="0.01" step="0.001" max={maxMajor} value={amount} onChange={(event) => setAmount(event.target.value)} />
            <b className="money-currency"><OmrSymbol size={14} /></b>
          </div>
        </label>
        <label>
          <span>{locale === "ar" ? "ملاحظة (اختياري)" : "Note (optional)"}</span>
          <input maxLength={300} value={description} onChange={(event) => setDescription(event.target.value)} placeholder={locale === "ar" ? "مثال: استرداد فائض نقدي" : "e.g. Cash surplus refund"} />
        </label>
        {error && <p className="modal-error">{error}</p>}
        <div className="modal-actions">
          <button type="button" className="secondary-button" onClick={onClose}>{copy[locale].cancel}</button>
          <button className="primary-button" disabled={saving || !member || !space || !(member?.extra_minor > 0)}>{saving ? copy[locale].saving : (locale === "ar" ? "صرف" : "Withdraw")}</button>
        </div>
      </form>
    </Modal>
  );
}

function CircleOrderModal({ data, locale, spaceId, onClose, onSaved }: { data: DashboardData; locale: Locale; spaceId: string; onClose: () => void; onSaved: (next: Partial<DashboardData>) => void }) {
  const society = data.spaces.find((space) => space.id === spaceId && ["society", "group"].includes(space.type)); const members = data.members.filter((member) => member.space_id === society?.id);
  const [mode, setMode] = useState("manual"); const [amount, setAmount] = useState(""); const [monthlyContribution, setMonthlyContribution] = useState(""); const [durationMonths, setDurationMonths] = useState("60"); const [dueDay, setDueDay] = useState("1"); const [saving, setSaving] = useState(false); const [error, setError] = useState("");
  const labels = locale === "ar" ? { manual: "ترتيب المدير", round_robin: "بالدور", draw: "قرعة إلكترونية", alphabetical: "أبجدي", hierarchical: "هرمي" } : { manual: "Manager order", round_robin: "Round robin", draw: "Electronic draw", alphabetical: "Alphabetical", hierarchical: "Hierarchical" };
  const submit = async (event: FormEvent) => { event.preventDefault(); if (!society) return; setSaving(true); setError(""); try {
    const response = await apiFetch("/api/dashboard", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "setCircleOrder", idempotencyKey: crypto.randomUUID(), spaceId: society.id, mode, amount, monthlyContribution, durationMonths: Number(durationMonths), dueDay: Number(dueDay), memberIds: members.map((member) => member.id) }) });
    const result = await response.json() as Partial<DashboardData> & { error?: string }; if (!response.ok) throw new Error(result.error); onSaved(result);
  } catch (caught) { setError(caught instanceof Error ? caught.message : "SAVE_FAILED"); } finally { setSaving(false); } };
  return <Modal title={locale === "ar" ? "إعداد أدوار الجمعية" : "Configure circle turns"} onClose={onClose}><form className="modal-form" onSubmit={submit}><label><span>{locale === "ar" ? "نظام الترتيب" : "Ordering method"}</span><select value={mode} onChange={(event) => setMode(event.target.value)}>{Object.entries(labels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label><div className="form-row"><label><span>{locale === "ar" ? "المساهمة الشهرية" : "Monthly contribution"}</span><div className="money-input"><input required type="number" min="0.01" step="0.001" value={monthlyContribution} onChange={(event) => setMonthlyContribution(event.target.value)} /><b className="money-currency"><OmrSymbol size={14} /></b></div></label><label><span>{locale === "ar" ? "مدة الخطة بالأشهر" : "Duration in months"}</span><input required type="number" min="1" max="120" value={durationMonths} onChange={(event) => setDurationMonths(event.target.value)} /></label></div><div className="form-row"><label><span>{locale === "ar" ? "يوم الاستحقاق" : "Due day"}</span><input required type="number" min="1" max="28" value={dueDay} onChange={(event) => setDueDay(event.target.value)} /></label><label><span>{locale === "ar" ? "مبلغ الاستلام لكل دور" : "Payout per turn"}</span><div className="money-input"><input required type="number" min="0.01" step="0.001" value={amount} onChange={(event) => setAmount(event.target.value)} /><b className="money-currency"><OmrSymbol size={14} /></b></div></label></div><div className="modal-note">{members.map((member, index) => <span key={member.id}>{index + 1}. {member.display_name}</span>)}</div>{error && <p className="modal-error">{error}</p>}<div className="modal-actions"><button type="button" className="secondary-button" onClick={onClose}>{copy[locale].cancel}</button><button className="primary-button" disabled={saving || !society || !members.length}>{saving ? copy[locale].saving : copy[locale].save}</button></div></form></Modal>;
}

function Modal({ title, onClose, children, wide = false, xl = false, className = "" }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean; xl?: boolean; className?: string }) {
  return <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}><section className={`modal-card${wide || xl ? " wide-modal" : ""}${xl ? " xl-modal" : ""}${className ? ` ${className}` : ""}`} role="dialog" aria-modal="true" aria-label={title}><div className="modal-header"><h2>{title}</h2><button onClick={onClose} aria-label="Close"><X size={20} /></button></div>{children}</section></div>;
}

function Empty({ locale }: { locale: Locale }) { return <div className="empty-state"><ReceiptText size={24} /><span>{copy[locale].empty}</span></div>; }
function LoadingScreen({ locale }: { locale: Locale }) {
  return <WazenPageLoader compact label={locale === "ar" ? "جاري تحميل لوحة وازن…" : "Loading Wazen…"} />;
}
function ErrorScreen({ message, retry }: { message: string; retry: () => void }) {
  return (
    <div className="error-screen">
      <CircleDollarSign size={40} />
      <h1>وازن</h1>
      <p>{message}</p>
      <button className="primary-button" onClick={retry}>Try again</button>
      <a className="secondary-button" href={clientSignInPath("/dashboard")}>Sign in</a>
    </div>
  );
}
