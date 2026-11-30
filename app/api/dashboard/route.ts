import { z } from "zod";
import { ensureSchema, getRawDb, type RequestUser } from "../../../db/runtime";

/** Society pack import can exceed the default 10s on large rosters. */
export const maxDuration = 120;
import { authenticateRequest, csrfCookie, issueCsrfToken } from "../../../lib/auth";
import { buildCircleOrder, fundChargeFits, resolveExpenseSplitMembers, splitContributionPayment, splitEvenly, takeShareSlice, type CircleMode, type ExtraPolicy } from "../../../lib/finance";
import { hasComposeParts, planExpenseSplitsForApi, planPayerSplitForApi } from "../../../lib/expense-split";
import { healCollectionPhaseTripSettlements, migratePerExpenseTripSettlements, rebuildSpaceTripSettlements } from "../../../lib/trip-settlements";
import { fundPayoutStatements, postPeerMemberSettlement } from "../../../lib/settlement-posting";
import { assertSpaceSettledForArchive } from "../../../lib/archive-gate";
import { assignEntryNumbers } from "../../../lib/entry-numbers";
import { ApiError, claimIdempotency, completeIdempotency, enforceCsrf, enforceWriteRequest, errorResponse, rateLimit, releaseIdempotency } from "../../../lib/security";
import { assertApiScope, authorizeSpace, ensureDefaultTenant, platformRoleOf, actorCanIssueSpaceDocuments } from "../../../lib/authorization";
import { prepareAudit, writeAudit } from "../../../lib/audit";
import { currencyScale, formatDebitMoneyMinor, formatMoneyMinor, multiplyMinor, parseMoneyToMinor, parseNonNegativeMoneyToMinor } from "../../../lib/money";
import { allocateOldestFirst, buildInstallmentSchedule, installmentStatus, periodKeyFromDate, summarizeAssociationArrears, type InstallmentLike } from "../../../lib/installments";
import {
  parseSpaceStatementCopy,
  resolveWhatsAppAttach,
  serializeSpaceStatementCopy,
  STATEMENT_COPY_MAX_LEN,
  type AssociationSheetCopyKind,
} from "../../../lib/statement-copy";
import { coveringPeriod } from "../../../lib/accounting-periods";
import { isLikelyPhone, normalizeOptionalMemberPhone, toWhatsAppNumber } from "../../../lib/phone";
import { isExternalLedgerMemberName } from "../../../lib/member-dues-exempt";
import { appOrigin } from "../../../lib/app-origin";
import { buildReceiptWhatsAppMessage, signReceiptShareToken, whatsappShareUrl } from "../../../lib/receipt-share";
import { buildMemberStatementWhatsAppMessage, buildAssociationStatementWhatsAppMessage, signMemberStatementToken, signAssociationStatementToken } from "../../../lib/statement-share";
import type { MemberLedgerFocus } from "../../../lib/member-ledger";
import { loadMemberStatementSection } from "../../../lib/member-statement-data";
import type { StatementTxnFilter } from "../../../lib/account-statement";
import { computeWorkspaceAlerts } from "../../../lib/workspace-alerts";
import { upsertUserNotifications, listUserNotifications } from "../../../lib/user-notifications";
import { runWithDbUser } from "../../../lib/db-request-context";
import { normalizePersonalCategory } from "../../../lib/personal-categories";
import { accountLiveBalance, clampDueDay, dueAtForPeriod, endsAtFromDuration, monthKeysForRule, occurrenceLedgerStatus, personalDueAlerts, resolveInstallmentAmounts } from "../../../lib/personal-finance";
import { forecastFamilyEvent, monthCountUntil } from "../../../lib/household-forecast";
import { filterSpacesByPlan } from "../../../lib/plan-features";
import { filterSpacesForPlanAccess } from "../../../lib/plan-retention";
import { ensureBootstrapPlatformRole } from "../../../lib/platform-role-bootstrap";
import { reconcileMemberLedgers, restoreVoidedTransaction, writeApprovedCashBalance, voidApprovedTransaction } from "../../../lib/ledger-void";
import { addMonthsIso, inferHoldingDurationMonths } from "../../../lib/space-holdings";

function holdingDateIso(value: string | undefined | null) {
  if (!value?.trim()) return null;
  const text = value.trim();
  if (text.includes("T")) return text;
  const day = text.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
  return `${day}T12:00:00.000Z`;
}

function resolveHoldingMaturesAt(input: {
  maturesAt?: string;
  durationMonths?: number;
  occurredAt: string;
  name: string;
}) {
  const explicit = holdingDateIso(input.maturesAt ?? null);
  if (explicit) return explicit;
  const months = Number(input.durationMonths);
  if (Number.isFinite(months) && months > 0 && months <= 120) {
    return addMonthsIso(input.occurredAt, months);
  }
  const inferred = inferHoldingDurationMonths(input.name);
  if (inferred) return addMonthsIso(input.occurredAt, inferred);
  return null;
}

type SpaceRow = {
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
};

type MemberRow = {
  id: string;
  space_id: string;
  user_id: string | null;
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
  joined_at: string;
};

type InstallmentRow = InstallmentLike & { member_id: string; space_id: string; due_at: string };

type TransactionRow = {
  id: string;
  space_id: string;
  user_id: string;
  member_id: string | null;
  kind: string;
  allocation: string;
  amount_minor: number;
  description_ar: string;
  description_en: string;
  status: string;
  occurred_at: string;
  created_at: string;
  account_id?: string | null;
  modified_at?: string | null;
  edit_count?: number | null;
};

type PersonalOccurrenceRow = {
  id: string;
  rule_id: string;
  space_id: string;
  account_id?: string | null;
  period_key: string;
  due_at: string;
  expected_minor: number;
  actual_minor?: number | null;
  status: string;
  transaction_id?: string | null;
  created_at: string;
  rule_name?: string;
  rule_kind?: string;
  amount_mode?: string;
  total_minor?: number;
  rule_paid_minor?: number;
  rule_category?: string;
};

const now = () => new Date().toISOString();

async function guardOwnerTransactionQuota(db: D1Database, ownerUserId: string, extra = 1) {
  const { assertOwnerPlanQuota } = await import("../../../services/admin/billing-service");
  await assertOwnerPlanQuota(db, ownerUserId, "transaction", extra);
}

function cleanId(value: string) {
  return value.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 80);
}

function parseStartDate(value?: string) {
  if (!value) return now();
  const iso = /^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T00:00:00.000Z` : value;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) throw new ApiError(400, "INVALID_START_DATE");
  return date.toISOString();
}

const optionalId = z.preprocess((value) => (value === "" || value == null ? undefined : value), z.string().min(1).max(120).optional());
const optionalAmount = z.preprocess((value) => (value === "" || value == null ? undefined : value), z.union([z.string(), z.number()]).optional());

type PeriodRow = {
  id: string;
  space_id: string;
  label: string;
  starts_at: string;
  ends_at?: string | null;
  closed_at?: string | null;
  status: string;
};

function preparePeriodLedgerEvent(db: D1Database, input: {
  spaceId: string;
  periodId?: string | null;
  userId: string;
  actorName: string;
  action: string;
  entityType?: string;
  entityId?: string;
  summaryAr: string;
  summaryEn: string;
  metadata?: unknown;
  createdAt?: string;
}) {
  const createdAt = input.createdAt ?? now();
  return db.prepare(`INSERT INTO period_ledger_events (id,space_id,period_id,user_id,actor_name,action,entity_type,entity_id,summary_ar,summary_en,metadata_json,created_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`)
    .bind(
      crypto.randomUUID(),
      input.spaceId,
      input.periodId ?? null,
      input.userId,
      input.actorName.slice(0, 120),
      input.action.slice(0, 80),
      input.entityType ?? null,
      input.entityId ?? null,
      input.summaryAr.slice(0, 400),
      input.summaryEn.slice(0, 400),
      JSON.stringify(input.metadata ?? {}),
      createdAt,
    );
}

async function assertMembersSettledForClose(db: D1Database, spaceId: string) {
  const members = await db.prepare("SELECT id,display_name,due_minor,paid_minor FROM members WHERE space_id=? AND status='active'").bind(spaceId).all<{ id: string; display_name: string; due_minor: number; paid_minor: number }>();
  const asOf = now();
  const owingDues: typeof members.results = [];
  for (const member of members.results) {
    const inst = await db.prepare("SELECT COUNT(*) AS count, COALESCE(SUM(CASE WHEN due_at <= ? THEN amount_minor ELSE 0 END), 0) AS accrued FROM member_installments WHERE member_id=?").bind(asOf, member.id).first<{ count: number; accrued: number }>();
    const accrued = Number(inst?.count ?? 0) > 0 ? Number(inst?.accrued ?? 0) : Number(member.due_minor);
    if (accrued > Number(member.paid_minor)) owingDues.push(member);
  }
  const pending = await db.prepare("SELECT COUNT(*) AS count FROM settlements WHERE space_id=? AND status='pending'").bind(spaceId).first<{ count: number }>();
  if (owingDues.length > 0 || Number(pending?.count ?? 0) > 0) throw new ApiError(409, "PERIOD_UNSETTLED");
}

async function assertPeriodWritable(db: D1Database, spaceId: string, occurredAt: string) {
  const rows = await db.prepare("SELECT id,space_id,starts_at,ends_at,closed_at,status FROM accounting_periods WHERE space_id=?").bind(spaceId).all<PeriodRow>();
  const period = coveringPeriod(rows.results, occurredAt);
  if (period?.status === "closed") throw new ApiError(409, "PERIOD_CLOSED");
  return period;
}

async function periodWriteEvent(
  db: D1Database,
  user: RequestUser,
  spaceId: string,
  occurredAt: string,
  detail: { action: string; entityType: string; entityId: string; summaryAr: string; summaryEn: string; metadata?: unknown },
) {
  const period = await assertPeriodWritable(db, spaceId, occurredAt);
  return preparePeriodLedgerEvent(db, {
    spaceId,
    periodId: period?.id,
    userId: user.id,
    actorName: user.displayName,
    action: detail.action,
    entityType: detail.entityType,
    entityId: detail.entityId,
    summaryAr: detail.summaryAr,
    summaryEn: detail.summaryEn,
    metadata: { ...(detail.metadata && typeof detail.metadata === "object" ? detail.metadata as Record<string, unknown> : {}), occurredAt, periodStatus: period?.status ?? "none" },
  });
}

async function upsertSavedContact(
  db: D1Database,
  ownerUserId: string,
  contact: { displayName: string; email?: string | null; phone?: string | null },
  createdAt: string,
) {
  const email = contact.email?.trim() || null;
  const phone = contact.phone?.trim() || null;
  if (!email && !phone) return;
  const existing = email
    ? await db.prepare("SELECT id FROM saved_contacts WHERE owner_user_id=? AND email=? LIMIT 1").bind(ownerUserId, email).first<{ id: string }>()
    : await db.prepare("SELECT id FROM saved_contacts WHERE owner_user_id=? AND phone=? LIMIT 1").bind(ownerUserId, phone).first<{ id: string }>();
  if (existing) {
    await db.prepare("UPDATE saved_contacts SET display_name=?, email=?, phone=? WHERE id=?").bind(contact.displayName, email, phone, existing.id).run();
    return;
  }
  await db.prepare("INSERT INTO saved_contacts (id,owner_user_id,display_name,email,phone,created_at) VALUES (?,?,?,?,?,?)")
    .bind(crypto.randomUUID(), ownerUserId, contact.displayName, email, phone, createdAt).run();
}

async function ensureUser(db: D1Database, user: RequestUser) {
  const createdAt = now();
  const existing = await db.prepare("SELECT id FROM users WHERE id=?").bind(user.id).first<{ id: string }>();
  if (!existing) {
  await db
    .prepare(`INSERT INTO users (id, email, display_name, locale, currency, created_at)
        VALUES (?, ?, ?, 'ar', 'OMR', ?)`)
    .bind(user.id, user.email, user.displayName, createdAt)
    .run();
  }

  if (!existing) {
  await db.batch([
      db.prepare(`INSERT INTO customer_profiles (user_id,status,country,last_seen_at,created_at) VALUES (?,'active','OM',?,?)
      ON CONFLICT(user_id) DO UPDATE SET last_seen_at=excluded.last_seen_at`).bind(user.id, createdAt, createdAt),
  ]);
    await ensureBootstrapPlatformRole(db, user.id, user.email, createdAt);
  await ensureDefaultTenant(db, user);
  }

  try {
    const { claimMemberLinksByEmail } = await import("../../../lib/claim-member-links");
    await claimMemberLinksByEmail(db, user.id, user.email);
  } catch { /* best-effort membership claim */ }

  // Real accounts start empty. Seeded finance data is restricted to explicit local demo mode.
  if (!user.isDemo) return;

  const spaceCount = await db
    .prepare("SELECT COUNT(*) AS count FROM spaces WHERE owner_user_id = ?")
    .bind(user.id)
    .first<{ count: number }>();
  if ((spaceCount?.count ?? 0) > 0) return;

  const prefix = cleanId(user.id);
  const personal = `${prefix}-personal`;
  const household = `${prefix}-household`;
  const trip = `${prefix}-trip`;
  const society = `${prefix}-society`;

  await db.batch([
    db.prepare("INSERT INTO spaces VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)").bind(
      personal, user.id, "محفظتي الشخصية", "Personal wallet", "personal", "OMR", 842000, 1500000, "navy", createdAt,
    ),
    db.prepare("INSERT INTO spaces VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)").bind(
      household, user.id, "ميزانية المنزل", "Home budget", "household", "OMR", 124700, 300000, "amber", createdAt,
    ),
    db.prepare("INSERT INTO spaces VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)").bind(
      trip, user.id, "رحلة العائلة 2027", "Family trip 2027", "trip", "OMR", 386000, 1200000, "emerald", createdAt,
    ),
    db.prepare("INSERT INTO spaces VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)").bind(
      society, user.id, "جمعية الإخوة", "Siblings circle", "society", "OMR", 210000, 1200000, "purple", createdAt,
    ),
    db.prepare("INSERT INTO contribution_plans (id,space_id,amount_minor,interval,due_day,extra_policy,duration_months,starts_at) VALUES (?, ?, ?, 'monthly', 1, 'personal_reserve', 60, ?)").bind(`${trip}-plan`, trip, 2000, createdAt),
    db.prepare("INSERT INTO contribution_plans (id,space_id,amount_minor,interval,due_day,extra_policy,duration_months,starts_at) VALUES (?, ?, ?, 'monthly', 5, 'personal_reserve', 60, ?)").bind(`${society}-plan`, society, 20000, createdAt),
  ]);

  const people = [
    ["ahmad", "أحمد محمد", user.email, "owner", 2000, 2000, 2000, "#0f766e"],
    ["khalid", "خالد محمد", "khalid@example.com", "treasurer", 2000, 2000, 0, "#2563eb"],
    ["fatima", "فاطمة محمد", "fatima@example.com", "member", 2000, 2000, 3000, "#c2410c"],
    ["sara", "سارة محمد", "sara@example.com", "member", 2000, 0, 0, "#7c3aed"],
    ["omar", "عمر محمد", "omar@example.com", "member", 2000, 2000, 1400, "#0891b2"],
  ] as const;
  await db.batch(
    people.map((person) =>
      db.prepare("INSERT INTO members VALUES (?, ?, ?, ?, ?, ?, 'active', ?, ?, ?, ?, ?)").bind(
        `${trip}-${person[0]}`,
        trip,
        person[0] === "ahmad" ? user.id : null,
        person[1],
        person[2],
        person[3],
        person[4],
        person[5],
        person[6],
        person[7],
        createdAt,
      ),
    ),
  );

  const transactionSeeds = [
    [personal, "income", "general", 720000, "راتب شهر أغسطس", "August salary", "2026-08-01T08:00:00.000Z"],
    [personal, "expense", "general", 26800, "مشتريات المنزل", "Home groceries", "2026-08-10T17:20:00.000Z"],
    [personal, "expense", "general", 12000, "وقود السيارة", "Car fuel", "2026-08-09T12:15:00.000Z"],
    [household, "expense", "general", 34000, "فاتورة الكهرباء", "Electricity bill", "2026-08-08T10:00:00.000Z"],
    [trip, "contribution", "mandatory", 2000, "مساهمة أحمد الشهرية", "Ahmad monthly contribution", "2026-08-07T09:30:00.000Z"],
    [trip, "contribution", "personal_reserve", 3000, "فائض شخصي لفاطمة", "Fatima personal reserve", "2026-08-07T09:35:00.000Z"],
    [society, "contribution", "mandatory", 20000, "دفعة الجمعية الشهرية", "Monthly circle payment", "2026-08-05T11:00:00.000Z"],
    [trip, "reimbursement", "general", 60000, "حجز دفعه خالد من ماله", "Booking paid by Khalid", "2026-08-03T14:00:00.000Z"],
  ] as const;

  await db.batch(
    transactionSeeds.map((item, index) =>
      db.prepare("INSERT INTO transactions VALUES (?, ?, ?, NULL, ?, ?, ?, ?, ?, 'approved', ?, ?)").bind(
        `${prefix}-tx-${index + 1}`,
        item[0],
        user.id,
        item[1],
        item[2],
        item[3],
        item[4],
        item[5],
        item[6],
        createdAt,
      ),
    ),
  );
}

/** Rebuild member paid/extra ledgers from approved transactions (fixes income not updating dues). */
function transactionBalanceDelta(kind: string, allocation: string, amountMinor: number) {
  if (allocation === "personal_reserve") return 0;
  if (["income", "contribution"].includes(kind)) return amountMinor;
  if (kind === "expense") return -amountMinor;
  return 0;
}

async function syncFundExpenseCash(db: D1Database, spaceIds: string[]) {
  if (!spaceIds.length) return;
  for (const spaceId of spaceIds) {
    const rows = await db.prepare(`SELECT te.id, te.space_id, te.amount_minor, te.description, te.occurred_at, te.created_by, te.transaction_id, te.created_at,
        t.id AS txn_id, t.amount_minor AS txn_amount, t.status AS txn_status, t.kind AS txn_kind
      FROM trip_expenses te
      LEFT JOIN transactions t ON t.id = te.transaction_id
      WHERE te.space_id=? AND te.status='posted'
        AND COALESCE(te.paid_from, CASE WHEN t.kind='expense' THEN 'common_fund' ELSE 'member' END)='common_fund'`).bind(spaceId).all<{
      id: string; space_id: string; amount_minor: number; description: string; occurred_at: string; created_by: string; transaction_id: string | null; created_at: string;
      txn_id: string | null; txn_amount: number | null; txn_status: string | null; txn_kind: string | null;
    }>();
    for (const row of rows.results) {
      const amountMinor = Number(row.amount_minor);
      if (!row.txn_id) {
        const transactionId = crypto.randomUUID();
        await db.batch([
          db.prepare("INSERT INTO transactions VALUES (?,?,?,?,?,'general',?,?,?,'approved',?,?)")
            .bind(transactionId, row.space_id, row.created_by, null, "expense", amountMinor, row.description, row.description, row.occurred_at, row.created_at),
          db.prepare("UPDATE trip_expenses SET transaction_id=? WHERE id=?").bind(transactionId, row.id),
        ]);
      } else if (row.txn_status === "approved" && Number(row.txn_amount) !== amountMinor) {
        await db.prepare("UPDATE transactions SET amount_minor=?, member_id=NULL WHERE id=?").bind(amountMinor, row.txn_id).run();
      }
    }
  }
}

async function syncFundDeficitShares(db: D1Database, spaceIds: string[]) {
  if (!spaceIds.length) return;
  const createdAt = now();
  for (const spaceId of spaceIds) {
    const space = await db.prepare("SELECT type, balance_minor FROM spaces WHERE id=?").bind(spaceId).first<{ type: string; balance_minor: number }>();
    // Trips plan fund rows from each member's full position (`rebuildSpaceTripSettlements` on write).
    if (!space || space.type === "personal" || space.type === "trip") continue;
    const fundId = `space:${spaceId}`;
    await db.prepare("UPDATE settlements SET status='voided' WHERE space_id=? AND status='pending' AND to_member_id=? AND expense_id IS NULL").bind(spaceId, fundId).run();
    const deficit = Math.max(0, -Number(space.balance_minor));
    if (deficit <= 0) continue;
    const members = await db.prepare("SELECT id, due_minor FROM members WHERE space_id=? AND status='active' ORDER BY joined_at").bind(spaceId).all<{ id: string; due_minor: number }>();
    const contributors = members.results.filter((member) => Number(member.due_minor) > 0);
    const payers = (contributors.length ? contributors : members.results).map((member) => member.id);
    if (!payers.length) continue;
    for (const share of splitEvenly(deficit, payers)) {
      if (share.shareMinor <= 0) continue;
      await db.prepare("INSERT INTO settlements (id,space_id,from_member_id,to_member_id,amount_minor,status,created_at,expense_id) VALUES (?,?,?,?,?,'pending',?,NULL)")
        .bind(crypto.randomUUID(), spaceId, share.memberId, fundId, share.shareMinor, createdAt).run();
    }
  }
}

function approvedCashMinor(rows: Array<{ account_id?: string | null; kind: string; amount_minor: number; allocation?: string; status?: string }>, accountId?: string) {
  return rows.reduce((sum, row) => {
    if ((row.status ?? "approved") !== "approved") return sum;
    if (accountId !== undefined && row.account_id !== accountId) return sum;
    if (row.allocation === "personal_reserve") return sum;
    if (row.kind === "income" || row.kind === "contribution") return sum + Number(row.amount_minor);
    if (row.kind === "expense") return sum - Number(row.amount_minor);
    return sum;
  }, 0);
}

async function rebuildSpaceBalance(db: D1Database, spaceIds: string[]) {
  if (!spaceIds.length) return;
  const placeholders = spaceIds.map(() => "?").join(",");
  const types = await db.prepare(`SELECT id, type FROM spaces WHERE id IN (${placeholders})`).bind(...spaceIds).all<{ id: string; type: string }>();
  const groupIds = types.results.filter((row) => row.type !== "personal").map((row) => row.id);
  if (groupIds.length) await syncFundExpenseCash(db, groupIds);
  for (const space of types.results) {
    const spaceId = space.id;
    if (space.type === "personal") {
      try {
        const accounts = await db.prepare("SELECT id,opening_minor FROM personal_accounts WHERE space_id=? AND status='active'").bind(spaceId).all<{ id: string; opening_minor: number }>();
        if (accounts.results.length) {
          let txns: Array<{ account_id?: string | null; kind: string; amount_minor: number; status: string }>;
          try {
            txns = (await db.prepare("SELECT account_id,kind,amount_minor,status FROM transactions WHERE space_id=? AND status='approved'").bind(spaceId).all<{ account_id?: string | null; kind: string; amount_minor: number; status: string }>()).results;
          } catch {
            txns = (await db.prepare("SELECT kind,amount_minor,status FROM transactions WHERE space_id=? AND status='approved'").bind(spaceId).all<{ kind: string; amount_minor: number; status: string }>()).results;
          }
          const unassigned = approvedCashMinor(txns.filter((row) => !row.account_id));
          const assigned = accounts.results.reduce((sum, account) => sum + accountLiveBalance(Number(account.opening_minor), txns, account.id), 0);
          await db.prepare("UPDATE spaces SET balance_minor=? WHERE id=?").bind(assigned + unassigned, spaceId).run();
          continue;
        }
      } catch { /* fall through to ledger sum */ }
    }
    await writeApprovedCashBalance(db, spaceId);
  }
  if (groupIds.length) await syncFundDeficitShares(db, groupIds);
}

async function installmentInsertStatements(
  db: D1Database,
  member: { id: string; space_id: string; paid_minor: number },
  plan: { amount_minor: number; duration_months: number; starts_at?: string } | null,
  createdAt: string,
) {
  if (!plan || Number(plan.amount_minor) <= 0) return [];
  const schedule = buildInstallmentSchedule({
    memberId: member.id,
    spaceId: member.space_id,
    startAt: plan.starts_at || createdAt,
    durationMonths: Number(plan.duration_months) || 12,
    amountMinor: Number(plan.amount_minor),
    paidMinor: Number(member.paid_minor),
  });
  return schedule.rows.map((row) =>
    db.prepare("INSERT OR IGNORE INTO member_installments (id,member_id,space_id,period_index,period_key,due_at,amount_minor,paid_minor,status,created_at) VALUES (?,?,?,?,?,?,?,?,?,?)")
      .bind(row.id, member.id, member.space_id, row.period_index, row.period_key, row.due_at, row.amount_minor, row.paid_minor, row.status, createdAt),
  );
}

async function rebuildSpaceInstallments(
  db: D1Database,
  spaceId: string,
  plan: { amount_minor: number; duration_months: number; starts_at?: string } | null,
  createdAt: string,
) {
  if (!plan || Number(plan.amount_minor) <= 0) return;
  const members = await db.prepare(
    "SELECT id,space_id,paid_minor,COALESCE(dues_exempt,0) AS dues_exempt FROM members WHERE space_id=? AND status='active'",
  ).bind(spaceId).all<{ id: string; space_id: string; paid_minor: number; dues_exempt: number }>();
  const duration = Number(plan.duration_months) || 12;
  const dueMinor = Number(plan.amount_minor) * duration;
  const statements: ReturnType<D1Database["prepare"]>[] = [
    db.prepare("DELETE FROM member_installments WHERE space_id=?").bind(spaceId),
  ];
  for (const member of members.results) {
    if (Number(member.dues_exempt) === 1) {
      statements.push(db.prepare("UPDATE members SET due_minor=0 WHERE id=?").bind(member.id));
      continue;
    }
    const paid = Number(member.paid_minor);
    statements.push(db.prepare("UPDATE members SET due_minor=? WHERE id=?").bind(Math.max(dueMinor, paid), member.id));
    const schedule = buildInstallmentSchedule({
      memberId: member.id,
      spaceId: member.space_id,
      startAt: plan.starts_at || createdAt,
      durationMonths: duration,
      amountMinor: Number(plan.amount_minor),
      paidMinor: paid,
    });
    for (const row of schedule.rows) {
      statements.push(
        db.prepare("INSERT INTO member_installments (id,member_id,space_id,period_index,period_key,due_at,amount_minor,paid_minor,status,created_at) VALUES (?,?,?,?,?,?,?,?,?,?)")
          .bind(row.id, member.id, member.space_id, row.period_index, row.period_key, row.due_at, row.amount_minor, row.paid_minor, row.status, createdAt),
      );
    }
  }
  if (statements.length) await db.batch(statements);
}

type PersonalRuleRow = {
  id: string;
  space_id: string;
  account_id: string | null;
  kind: string;
  name: string;
  amount_mode: string;
  schedule?: string;
  amount_minor: number;
  due_day: number;
  starts_at: string;
  ends_at: string | null;
  total_minor: number;
  duration_months: number;
  paid_minor: number;
  status: string;
  category?: string;
};

async function generatePersonalOccurrences(db: D1Database, spaceIds: string[]) {
  if (!spaceIds.length) return;
  const placeholders = spaceIds.map(() => "?").join(",");
  const [rules, existing] = await Promise.all([
    db.prepare(`SELECT * FROM personal_rules WHERE space_id IN (${placeholders}) AND status='active'`).bind(...spaceIds).all<PersonalRuleRow>(),
    db.prepare(`SELECT rule_id, period_key FROM personal_occurrences WHERE space_id IN (${placeholders})`).bind(...spaceIds).all<{ rule_id: string; period_key: string }>(),
  ]);
  const seen = new Set(existing.results.map((row) => `${row.rule_id}:${row.period_key}`));
  const createdAt = now();
  const statements: ReturnType<D1Database["prepare"]>[] = [];
  for (const rule of rules.results) {
    if ((rule.schedule || "monthly") === "unscheduled") continue;
    for (const periodKey of monthKeysForRule({ startsAt: rule.starts_at, endsAt: rule.ends_at, schedule: rule.schedule })) {
      if (seen.has(`${rule.id}:${periodKey}`)) continue;
      statements.push(
        db.prepare("INSERT OR IGNORE INTO personal_occurrences (id,rule_id,space_id,account_id,period_key,due_at,expected_minor,actual_minor,status,transaction_id,created_at) VALUES (?,?,?,?,?,?,?,NULL,'pending',NULL,?)")
          .bind(crypto.randomUUID(), rule.id, rule.space_id, rule.account_id, periodKey, dueAtForPeriod(periodKey, Number(rule.due_day)), Number(rule.amount_minor), createdAt),
      );
    }
  }
  if (statements.length) await db.batch(statements);
}

async function paymentInstallmentStatements(
  db: D1Database,
  member: { id: string; space_id: string; paid_minor: number },
  plan: { amount_minor: number; duration_months: number; starts_at?: string } | null,
  paymentMinor: number,
  createdAt: string,
  selectedIds?: string[],
) {
  const existing = await db.prepare("SELECT * FROM member_installments WHERE member_id=? ORDER BY period_index").bind(member.id).all<InstallmentRow>();
  const statements: ReturnType<D1Database["prepare"]>[] = [];
  let rows: InstallmentLike[] = existing.results;
  if (!rows.length) {
    statements.push(...await installmentInsertStatements(db, member, plan, createdAt));
    if (plan && Number(plan.amount_minor) > 0) {
      rows = buildInstallmentSchedule({
        memberId: member.id,
        spaceId: member.space_id,
        startAt: plan.starts_at || createdAt,
        durationMonths: Number(plan.duration_months) || 12,
        amountMinor: Number(plan.amount_minor),
        paidMinor: Number(member.paid_minor),
      }).rows;
    }
  }
  if (!rows.length) return { statements, allocated: { allocations: [] as ReturnType<typeof allocateOldestFirst>["allocations"], appliedMinor: 0, leftoverMinor: paymentMinor } };
  const allocated = allocateOldestFirst(rows, paymentMinor, selectedIds);
  for (const item of allocated.allocations) {
    const row = rows.find((entry) => entry.id === item.installmentId);
    if (!row) continue;
    const paid = Number(row.paid_minor) + item.amountMinor;
    statements.push(db.prepare("UPDATE member_installments SET paid_minor=?, status=? WHERE id=?").bind(paid, installmentStatus(Number(row.amount_minor), paid), item.installmentId));
  }
  return { statements, allocated };
}

type TripExpenseRecord = {
  id: string;
  space_id: string;
  paid_by_member_id: string;
  amount_minor: number;
  description: string;
  occurred_at?: string;
  created_at?: string;
  transaction_id?: string | null;
  status?: string | null;
  paid_from?: string | null;
};

function splitIdsForExpense(input: {
  requestedIds?: string[] | null;
  existingIds?: string[] | null;
  fallbackIds: string[];
  forceAllMembers?: boolean;
}) {
  try {
    if (input.forceAllMembers) {
      if (!input.fallbackIds.length) throw new Error("INVALID_SPLIT");
      return input.fallbackIds;
    }
    return resolveExpenseSplitMembers({
      requestedIds: input.requestedIds,
      existingIds: input.existingIds,
      fallbackIds: input.fallbackIds,
    });
  } catch {
    throw new ApiError(400, "INVALID_SPLIT");
  }
}

function tripExpenseInsertStatements(
  db: D1Database,
  input: {
    userId: string;
    spaceId: string;
    paidFrom: "common_fund" | "member";
    payerId: string;
    amountMinor: number;
    description: string;
    occurredAt: string;
    createdAt: string;
    splits: Array<{ memberId: string; shareMinor: number }>;
  },
): { expenseId: string; statements: D1PreparedStatement[] } {
  const expenseId = crypto.randomUUID();
  const transactionId = crypto.randomUUID();
  const entryId = crypto.randomUUID();
  const statements: D1PreparedStatement[] = [
    db.prepare("INSERT INTO trip_expenses (id,space_id,paid_by_member_id,amount_minor,description,occurred_at,created_by,created_at,transaction_id,status,paid_from) VALUES (?,?,?,?,?,?,?,?,?,'posted',?)")
      .bind(expenseId, input.spaceId, input.payerId, input.amountMinor, input.description, input.occurredAt, input.userId, input.createdAt, transactionId, input.paidFrom),
  ];
  if (input.paidFrom === "common_fund") {
    statements.push(
      db.prepare("INSERT INTO transactions VALUES (?,?,?,?,?,'general',?,?,?,'approved',?,?)")
        .bind(transactionId, input.spaceId, input.userId, null, "expense", input.amountMinor, input.description, input.description, input.occurredAt, input.createdAt),
      db.prepare("UPDATE spaces SET balance_minor = balance_minor - ? WHERE id = ?").bind(input.amountMinor, input.spaceId),
      db.prepare("INSERT INTO journal_entries (id,space_id,transaction_id,created_by,description,status,occurred_at,created_at) VALUES (?,?,?,?,?,'posted',?,?)")
        .bind(entryId, input.spaceId, transactionId, input.userId, input.description, input.occurredAt, input.createdAt),
      db.prepare("INSERT INTO journal_lines (id,entry_id,account_code,member_id,debit_minor,credit_minor,created_at) VALUES (?,?,?,?,?,?,?)")
        .bind(crypto.randomUUID(), entryId, "expense:group", null, input.amountMinor, 0, input.createdAt),
      db.prepare("INSERT INTO journal_lines (id,entry_id,account_code,member_id,debit_minor,credit_minor,created_at) VALUES (?,?,?,?,?,?,?)")
        .bind(crypto.randomUUID(), entryId, "asset:cash", null, 0, input.amountMinor, input.createdAt),
    );
  } else {
    statements.push(
      db.prepare("INSERT INTO transactions VALUES (?,?,?,?,?,'general',?,?,?,'approved',?,?)")
        .bind(transactionId, input.spaceId, input.userId, input.payerId, "reimbursement", input.amountMinor, input.description, input.description, input.occurredAt, input.createdAt),
      db.prepare("INSERT INTO journal_entries (id,space_id,transaction_id,created_by,description,status,occurred_at,created_at) VALUES (?,?,?,?,?,'posted',?,?)")
        .bind(entryId, input.spaceId, transactionId, input.userId, input.description, input.occurredAt, input.createdAt),
      db.prepare("INSERT INTO journal_lines (id,entry_id,account_code,member_id,debit_minor,credit_minor,created_at) VALUES (?,?,?,?,?,?,?)")
        .bind(crypto.randomUUID(), entryId, "expense:trip", input.payerId, input.amountMinor, 0, input.createdAt),
      db.prepare("INSERT INTO journal_lines (id,entry_id,account_code,member_id,debit_minor,credit_minor,created_at) VALUES (?,?,?,?,?,?,?)")
        .bind(crypto.randomUUID(), entryId, "liability:member_payable", input.payerId, 0, input.amountMinor, input.createdAt),
    );
  }
  for (const split of input.splits) {
    statements.push(db.prepare("INSERT INTO expense_splits (id,expense_id,member_id,share_minor) VALUES (?,?,?,?)").bind(crypto.randomUUID(), expenseId, split.memberId, split.shareMinor));
  }
  statements.push(prepareAudit(db, {
    userId: input.userId,
    action: "trip.expense_split",
    entityType: "trip_expense",
    entityId: expenseId,
    metadata: { amountMinor: input.amountMinor, paidFrom: input.paidFrom, paidByMemberId: input.paidFrom === "member" ? input.payerId : null, splits: input.splits },
    createdAt: input.createdAt,
  }));
  return { expenseId, statements };
}

async function rebuildTripExpenseShares(
  db: D1Database,
  userId: string,
  expense: TripExpenseRecord,
  next: { amountMinor: number; description: string; paidByMemberId: string; paidFrom?: "common_fund" | "member" },
  options?: { skipNet?: boolean; splitMemberIds?: string[]; forceAllMembers?: boolean; splits?: Array<{ memberId: string; shareMinor: number }> },
) {
  if ((expense.status ?? "posted") === "voided") throw new ApiError(409, "EXPENSE_VOIDED");
  const settled = await db.prepare("SELECT COUNT(*) AS count FROM settlements WHERE expense_id=? AND status='settled'").bind(expense.id).first<{ count: number }>();
  if (Number(settled?.count ?? 0) > 0) throw new ApiError(409, "EXPENSE_ALREADY_SETTLED");
  const members = await db.prepare("SELECT id FROM members WHERE space_id=? AND status='active' ORDER BY joined_at").bind(expense.space_id).all<{ id: string }>();
  if (!members.results.length) throw new ApiError(400, "NO_ACTIVE_MEMBERS");
  const linked = expense.transaction_id
    ? await db.prepare("SELECT * FROM transactions WHERE id=?").bind(expense.transaction_id).first<TransactionRow>()
    : null;
  const paidFromFund = next.paidFrom
    ? next.paidFrom === "common_fund"
    : (linked?.kind === "expense" || expense.paid_from === "common_fund");
  const nextPaidFrom = paidFromFund ? "common_fund" : "member";
  if (!paidFromFund && !members.results.some((member) => member.id === next.paidByMemberId)) throw new ApiError(400, "INVALID_PAYER");
  const payerId = paidFromFund
    ? (members.results.some((member) => member.id === expense.paid_by_member_id) ? expense.paid_by_member_id : members.results[0].id)
    : next.paidByMemberId;
  const allowedIds = members.results.map((member) => member.id);
  let amountMinor = next.amountMinor;
  let splits: Array<{ memberId: string; shareMinor: number }>;
  if (options?.splits?.length) {
    const allowed = new Set(allowedIds);
    if (options.splits.some((row) => !allowed.has(row.memberId) || !Number.isSafeInteger(row.shareMinor) || row.shareMinor <= 0)) {
      throw new ApiError(400, "INVALID_SPLIT");
    }
    splits = options.splits;
    amountMinor = splits.reduce((sum, row) => sum + row.shareMinor, 0);
  } else {
    const existingSplits = options?.forceAllMembers || options?.splitMemberIds
      ? []
      : (await db.prepare("SELECT member_id FROM expense_splits WHERE expense_id=?").bind(expense.id).all<{ member_id: string }>()).results?.map((row) => row.member_id) ?? [];
    const splitMemberIds = splitIdsForExpense({
      requestedIds: options?.splitMemberIds,
      existingIds: existingSplits,
      fallbackIds: allowedIds,
      forceAllMembers: options?.forceAllMembers,
    });
    splits = splitEvenly(amountMinor, splitMemberIds);
  }
  const journalEntry = linked
    ? await db.prepare("SELECT id FROM journal_entries WHERE transaction_id=?").bind(linked.id).first<{ id: string }>()
    : null;
  const createdAt = now();
  const statements: D1PreparedStatement[] = [
    db.prepare("UPDATE trip_expenses SET paid_by_member_id=?, amount_minor=?, description=?, paid_from=? WHERE id=?").bind(payerId, amountMinor, next.description, nextPaidFrom, expense.id),
    db.prepare("DELETE FROM expense_splits WHERE expense_id=?").bind(expense.id),
    db.prepare("UPDATE settlements SET status='voided' WHERE expense_id=? AND status='pending'").bind(expense.id),
  ];
  if (linked && linked.status === "approved") {
    statements.push(db.prepare("UPDATE transactions SET amount_minor=?, description_ar=?, description_en=?, member_id=?, kind=? WHERE id=?").bind(amountMinor, next.description, next.description, paidFromFund ? null : payerId, paidFromFund ? "expense" : "reimbursement", linked.id));
  }
  if (journalEntry) {
    statements.push(db.prepare("DELETE FROM journal_lines WHERE entry_id=?").bind(journalEntry.id));
    statements.push(db.prepare("UPDATE journal_entries SET description=? WHERE id=?").bind(next.description, journalEntry.id));
    if (paidFromFund) {
      statements.push(
        db.prepare("INSERT INTO journal_lines (id,entry_id,account_code,member_id,debit_minor,credit_minor,created_at) VALUES (?,?,?,?,?,?,?)")
          .bind(crypto.randomUUID(), journalEntry.id, "expense:group", null, amountMinor, 0, createdAt),
        db.prepare("INSERT INTO journal_lines (id,entry_id,account_code,member_id,debit_minor,credit_minor,created_at) VALUES (?,?,?,?,?,?,?)")
          .bind(crypto.randomUUID(), journalEntry.id, "asset:cash", null, 0, amountMinor, createdAt),
      );
    } else {
      statements.push(
        db.prepare("INSERT INTO journal_lines (id,entry_id,account_code,member_id,debit_minor,credit_minor,created_at) VALUES (?,?,?,?,?,?,?)")
          .bind(crypto.randomUUID(), journalEntry.id, "expense:trip", payerId, amountMinor, 0, createdAt),
        db.prepare("INSERT INTO journal_lines (id,entry_id,account_code,member_id,debit_minor,credit_minor,created_at) VALUES (?,?,?,?,?,?,?)")
          .bind(crypto.randomUUID(), journalEntry.id, "liability:member_payable", payerId, 0, amountMinor, createdAt),
      );
    }
  }
  for (const split of splits) {
    statements.push(db.prepare("INSERT INTO expense_splits (id,expense_id,member_id,share_minor) VALUES (?,?,?,?)").bind(crypto.randomUUID(), expense.id, split.memberId, split.shareMinor));
  }
  statements.push(prepareAudit(db, {
    userId,
    action: "trip.expense_resplit",
    entityType: "trip_expense",
    entityId: expense.id,
    metadata: { amountMinor, paidFrom: nextPaidFrom, paidByMemberId: paidFromFund ? null : payerId, memberCount: splits.length, splitMemberIds: splits.map((row) => row.memberId) },
    createdAt,
  }));
  await db.batch(statements);
  if (!options?.skipNet) await rebuildSpaceTripSettlements(db, expense.space_id, userId);
  await rebuildSpaceBalance(db, [expense.space_id]);
}

async function deleteSpaceCascade(db: D1Database, spaceId: string, userId: string) {
  const createdAt = now();
  await db.batch([
    db.prepare("DELETE FROM space_bank_links WHERE hub_space_id=? OR linked_space_id=?").bind(spaceId, spaceId),
    db.prepare("DELETE FROM space_links WHERE hub_space_id=? OR linked_space_id=?").bind(spaceId, spaceId),
    db.prepare("DELETE FROM journal_lines WHERE entry_id IN (SELECT id FROM journal_entries WHERE space_id=?)").bind(spaceId),
    db.prepare("DELETE FROM journal_entries WHERE space_id=?").bind(spaceId),
    db.prepare("DELETE FROM expense_splits WHERE expense_id IN (SELECT id FROM trip_expenses WHERE space_id=?)").bind(spaceId),
    db.prepare("DELETE FROM settlements WHERE space_id=?").bind(spaceId),
    db.prepare("DELETE FROM trip_expenses WHERE space_id=?").bind(spaceId),
    db.prepare("DELETE FROM family_events WHERE space_id=?").bind(spaceId),
    db.prepare("DELETE FROM space_payout_accounts WHERE space_id=?").bind(spaceId),
    db.prepare("DELETE FROM personal_occurrences WHERE space_id=?").bind(spaceId),
    db.prepare("DELETE FROM personal_rules WHERE space_id=?").bind(spaceId),
    db.prepare("DELETE FROM personal_accounts WHERE space_id=?").bind(spaceId),
    db.prepare("DELETE FROM transactions WHERE space_id=?").bind(spaceId),
    db.prepare("DELETE FROM circle_turns WHERE space_id=?").bind(spaceId),
    db.prepare("DELETE FROM circle_configs WHERE space_id=?").bind(spaceId),
    db.prepare("DELETE FROM member_installments WHERE space_id=?").bind(spaceId),
    db.prepare("DELETE FROM members WHERE space_id=?").bind(spaceId),
    db.prepare("DELETE FROM invites WHERE space_id=?").bind(spaceId),
    db.prepare("DELETE FROM period_ledger_events WHERE space_id=?").bind(spaceId),
    db.prepare("DELETE FROM accounting_periods WHERE space_id=?").bind(spaceId),
    db.prepare("DELETE FROM contribution_plans WHERE space_id=?").bind(spaceId),
    db.prepare("UPDATE documents SET space_id=NULL WHERE space_id=?").bind(spaceId),
    db.prepare("DELETE FROM tenant_resources WHERE resource_type='space' AND resource_id=?").bind(spaceId),
    prepareAudit(db, { userId, action: "wallet.deleted", entityType: "space", entityId: spaceId, metadata: {}, createdAt }),
    db.prepare("DELETE FROM spaces WHERE id=?").bind(spaceId),
  ]);
}

async function loadDashboard(db: D1Database, userId: string, options?: { refreshDerived?: boolean; features?: string[]; mode?: "full" | "write" }) {
  const writeMode = options?.mode === "write";
  const [spaces, contacts] = await Promise.all([
    db
      .prepare(`SELECT s.* FROM spaces s
        WHERE s.owner_user_id=? OR EXISTS (
          SELECT 1 FROM members m WHERE m.space_id=s.id AND m.status='active' AND m.user_id=?
        )
        ORDER BY s.created_at ASC`)
    .bind(userId, userId)
      .all<SpaceRow>(),
    writeMode
      ? Promise.resolve({ results: [] as Array<Record<string, unknown>> })
      : db.prepare("SELECT * FROM saved_contacts WHERE owner_user_id=? ORDER BY display_name").bind(userId).all(),
  ]);
  const allowed = filterSpacesForPlanAccess(spaces.results ?? [], options?.features ?? [], Date.now(), userId);
  const ids = allowed.map((space) => space.id);
  if (!ids.length) return { spaces: [], members: [], transactions: [], plans: [], circleTurns: [], tripExpenses: [], expenseSplits: [], settlements: [], installments: [], contacts: contacts.results ?? [], periods: [], personalAccounts: [], personalRules: [], personalOccurrences: [], payoutAccounts: [], familyEvents: [], spaceHoldings: [], spaceLinks: [], spaceBankLinks: [] };

  // Read path stays light: trip plans rebuild on write (`rebuildSpaceTripSettlements`),
  // peer-transfer heal runs on void, and entry numbers fill only when a row is still NULL.
  try {
    await migratePerExpenseTripSettlements(db, ids);
  } catch { /* keep serving dashboard if netting fails */ }
  try {
    await healCollectionPhaseTripSettlements(db, ids);
  } catch { /* keep serving dashboard if heal fails */ }
  try {
    await assignEntryNumbers(db, ids);
  } catch { /* numbering must not block the dashboard */ }

  if (options?.refreshDerived !== false) {
    try {
      await reconcileMemberLedgers(db, ids);
    } catch { /* keep serving dashboard if ledger rebuild fails */ }
    try { await generatePersonalOccurrences(db, ids); } catch { /* keep serving dashboard */ }
  }
  const placeholders = ids.map(() => "?").join(",");
  let packed;
  try {
    packed = await Promise.all([
    db.prepare(`SELECT * FROM spaces WHERE id IN (${placeholders}) ORDER BY created_at ASC`).bind(...ids).all<SpaceRow>(),
    db.prepare(`SELECT * FROM members WHERE space_id IN (${placeholders}) ORDER BY joined_at ASC`).bind(...ids).all<MemberRow>(),
    db.prepare(`SELECT * FROM transactions WHERE space_id IN (${placeholders}) ORDER BY occurred_at DESC LIMIT 800`).bind(...ids).all<TransactionRow>(),
    db.prepare(`SELECT space_id,
        COALESCE(SUM(CASE WHEN status='approved' AND kind IN ('income','contribution') THEN amount_minor ELSE 0 END), 0) AS posted_income_minor,
        COALESCE(SUM(CASE WHEN status='approved' AND kind IN ('expense','reimbursement') THEN amount_minor ELSE 0 END), 0) AS posted_expense_minor
      FROM transactions WHERE space_id IN (${placeholders}) GROUP BY space_id`).bind(...ids).all<{ space_id: string; posted_income_minor: number; posted_expense_minor: number }>(),
    db.prepare(`SELECT * FROM contribution_plans WHERE space_id IN (${placeholders})`).bind(...ids).all(),
    db.prepare(`SELECT ct.*,m.display_name FROM circle_turns ct JOIN members m ON m.id=ct.member_id
      WHERE ct.space_id IN (${placeholders}) ORDER BY ct.space_id,ct.turn_number`).bind(...ids).all(),
    db.prepare(`SELECT te.id, te.space_id, te.paid_by_member_id, te.amount_minor, te.description, te.occurred_at, te.transaction_id, te.status, te.seq_no,
        CASE WHEN COALESCE(te.paid_from, CASE WHEN t.kind='expense' THEN 'common_fund' ELSE 'member' END)='common_fund'
          THEN 'صندوق الجمعية' ELSE m.display_name END AS paid_by_name,
        COALESCE(te.paid_from, CASE WHEN t.kind='expense' THEN 'common_fund' ELSE 'member' END) AS paid_from
      FROM trip_expenses te
      LEFT JOIN members m ON m.id=te.paid_by_member_id
      LEFT JOIN transactions t ON t.id=te.transaction_id
      WHERE te.space_id IN (${placeholders}) AND COALESCE(te.status,'posted')<>'voided' ORDER BY te.occurred_at DESC LIMIT 200`).bind(...ids).all(),
    db.prepare(`SELECT es.*,m.display_name FROM expense_splits es JOIN trip_expenses te ON te.id=es.expense_id
      JOIN members m ON m.id=es.member_id WHERE te.space_id IN (${placeholders}) AND COALESCE(te.status,'posted')<>'voided' ORDER BY es.expense_id,m.joined_at`).bind(...ids).all(),
    db.prepare(`SELECT s.*,
      CASE WHEN s.to_member_id LIKE 'space:%' THEN 'صندوق الجمعية' ELSE tm.display_name END AS to_member_name,
      CASE WHEN s.from_member_id LIKE 'space:%' THEN 'صندوق الجمعية' ELSE fm.display_name END AS from_member_name
    FROM settlements s
    LEFT JOIN members tm ON tm.id=s.to_member_id
    LEFT JOIN members fm ON fm.id=s.from_member_id
      WHERE s.space_id IN (${placeholders}) AND s.status IN ('pending','settled')
      ORDER BY CASE s.status WHEN 'pending' THEN 0 ELSE 1 END, COALESCE(s.settled_at, s.created_at) DESC, s.amount_minor DESC
      LIMIT 400`).bind(...ids).all(),
    db.prepare(`SELECT * FROM member_installments WHERE space_id IN (${placeholders}) ORDER BY member_id, period_index`).bind(...ids).all(),
    writeMode
      ? Promise.resolve({ results: [] as Array<Record<string, unknown>> })
      : db.prepare(`SELECT p.*, cu.display_name AS closed_by_name, ru.display_name AS reopened_by_name
      FROM accounting_periods p
      LEFT JOIN users cu ON cu.id = p.closed_by
      LEFT JOIN users ru ON ru.id = p.reopened_by
      WHERE p.space_id IN (${placeholders}) ORDER BY p.starts_at DESC`).bind(...ids).all(),
    writeMode
      ? Promise.resolve({ results: [] as Array<Record<string, unknown>> })
      : db.prepare(`SELECT * FROM period_ledger_events WHERE space_id IN (${placeholders}) ORDER BY created_at DESC LIMIT 200`).bind(...ids).all(),
    db.prepare(`SELECT * FROM personal_accounts WHERE space_id IN (${placeholders}) ORDER BY created_at`).bind(...ids).all<{ id: string; space_id: string; name: string; kind: string; opening_minor: number; status: string; created_at: string }>(),
    db.prepare(`SELECT * FROM personal_rules WHERE space_id IN (${placeholders}) ORDER BY created_at`).bind(...ids).all(),
    db.prepare(`SELECT o.*, r.name AS rule_name, r.kind AS rule_kind, r.amount_mode, r.total_minor, r.paid_minor AS rule_paid_minor, r.category AS rule_category
      FROM personal_occurrences o JOIN personal_rules r ON r.id=o.rule_id
      WHERE o.space_id IN (${placeholders}) ORDER BY o.due_at DESC, o.created_at DESC`).bind(...ids).all<PersonalOccurrenceRow>(),
    writeMode
      ? Promise.resolve({ results: [] as Array<Record<string, unknown>> })
      : db.prepare(`SELECT * FROM space_payout_accounts WHERE space_id IN (${placeholders})`).bind(...ids).all(),
    writeMode
      ? Promise.resolve({ results: [] as Array<Record<string, unknown>> })
      : db.prepare(`SELECT * FROM family_events WHERE space_id IN (${placeholders}) ORDER BY target_at ASC`).bind(...ids).all<{
      id: string; space_id: string; title: string; kind: string; target_at: string; expected_minor: number; notes: string | null; status: string;
    }>(),
    writeMode
      ? Promise.resolve({ results: [] as Array<Record<string, unknown>> })
      : db.prepare(`SELECT * FROM space_holdings WHERE space_id IN (${placeholders}) ORDER BY acquired_at DESC, created_at DESC`).bind(...ids).all<{
      id: string; space_id: string; name: string; kind: string; amount_minor: number; notes: string | null; acquired_at: string; matures_at: string | null; expected_return_minor: number; status: string; created_at: string;
    }>().catch(() => ({ results: [] as Array<Record<string, unknown>> })),
  ]);
  } catch (error) {
    console.error(JSON.stringify({
      level: "error",
      code: "DASHBOARD_ROWS_FAILED",
      message: error instanceof Error ? error.message : String(error),
      at: new Date().toISOString(),
    }));
    return redactDashboardForViewer(userId, {
      spaces: allowed,
      members: [],
      transactions: [],
      plans: [],
      circleTurns: [],
      tripExpenses: [],
      expenseSplits: [],
      settlements: [],
      installments: [],
      contacts: contacts.results ?? [],
      periods: [],
      periodEvents: [],
      personalAccounts: [],
      personalRules: [],
      personalOccurrences: [],
      payoutAccounts: [],
      familyEvents: [],
      spaceHoldings: [],
      spaceLinks: [],
      spaceBankLinks: [],
    });
  }
  const [
    refreshedSpaces,
    members,
    transactions,
    ledgerTotals,
    plans,
    circleTurns,
    tripExpenses,
    expenseSplits,
    settlements,
    installments,
    periods,
    periodEvents,
    personalAccountsRaw,
    personalRules,
    personalOccurrences,
    payoutAccounts,
    familyEventsRaw,
    spaceHoldingsRaw,
  ] = packed;
  let spaceLinks = { results: [] as Array<{ id: string; hub_space_id: string; linked_space_id: string; status: string; created_at: string }> };
  let spaceBankLinks = { results: [] as Array<{ id: string; hub_space_id: string; linked_space_id: string; account_id: string; created_at: string }> };
  if (!writeMode) {
    try {
      [spaceLinks, spaceBankLinks] = await Promise.all([
        db.prepare(`SELECT * FROM space_links WHERE hub_space_id IN (${placeholders}) OR linked_space_id IN (${placeholders})`).bind(...ids, ...ids).all<{ id: string; hub_space_id: string; linked_space_id: string; status: string; created_at: string }>(),
        db.prepare(`SELECT * FROM space_bank_links WHERE hub_space_id IN (${placeholders}) OR linked_space_id IN (${placeholders})`).bind(...ids, ...ids).all<{ id: string; hub_space_id: string; linked_space_id: string; account_id: string; created_at: string }>(),
      ]);
    } catch {
      /* tables created on next ensureSchema pass */
    }
  }
  const personalAccounts = personalAccountsRaw.results.map((account) => ({
    ...account,
    balance_minor: accountLiveBalance(Number(account.opening_minor), transactions.results, account.id),
  }));

  const memberDueBySpace = new Map<string, number>();
  for (const member of members.results) {
    if (member.status !== "active") continue;
    memberDueBySpace.set(member.space_id, (memberDueBySpace.get(member.space_id) ?? 0) + Number(member.due_minor ?? 0));
  }
  const planBySpace = new Map<string, { amount_minor: number; duration_months: number }>();
  for (const plan of plans.results as Array<{ space_id: string; amount_minor: number; duration_months: number }>) {
    planBySpace.set(String(plan.space_id), { amount_minor: Number(plan.amount_minor ?? 0), duration_months: Number(plan.duration_months ?? 0) });
  }
  const ledgerBySpace = new Map(
    (ledgerTotals.results ?? []).map((row) => [
      String(row.space_id),
      {
        posted_income_minor: Number(row.posted_income_minor) || 0,
        posted_expense_minor: Number(row.posted_expense_minor) || 0,
      },
    ]),
  );
  const spacesWithGoals = refreshedSpaces.results.map((space) => {
    const membersDue = memberDueBySpace.get(space.id) ?? 0;
    const plan = planBySpace.get(space.id);
    const planGoal = plan && plan.amount_minor > 0 && plan.duration_months > 0
      ? Math.round(Number(plan.amount_minor)) * Math.max(1, Math.round(Number(plan.duration_months)))
      : 0;
    let balanceMinor = Number(space.balance_minor);
    if (space.type === "personal") {
      const spaceTxns = transactions.results.filter((row) => row.space_id === space.id);
      const activeAccounts = personalAccounts.filter((account) => account.space_id === space.id && account.status === "active");
      if (activeAccounts.length) {
        const unassigned = approvedCashMinor(spaceTxns.filter((row) => !row.account_id));
        balanceMinor = activeAccounts.reduce((sum, account) => sum + Number(account.balance_minor), 0) + unassigned;
      } else {
        balanceMinor = approvedCashMinor(spaceTxns);
      }
    }
    const ledger = ledgerBySpace.get(space.id);
  return {
      ...space,
      balance_minor: balanceMinor,
      goal_minor: membersDue > 0 ? membersDue : (planGoal || space.goal_minor),
      posted_income_minor: ledger?.posted_income_minor ?? 0,
      posted_expense_minor: ledger?.posted_expense_minor ?? 0,
    };
  });

  const unpaidBySpace = new Map<string, number>();
  const contributorCount = new Map<string, number>();
  for (const member of members.results) {
    if (member.status !== "active") continue;
    unpaidBySpace.set(member.space_id, (unpaidBySpace.get(member.space_id) ?? 0) + Math.max(0, Number(member.due_minor) - Number(member.paid_minor)));
    if (Number(member.due_minor) > 0) contributorCount.set(member.space_id, (contributorCount.get(member.space_id) ?? 0) + 1);
  }
  const familyEvents = writeMode
    ? []
    : (familyEventsRaw.results as Array<{
      id: string; space_id: string; title: string; kind: string; target_at: string; expected_minor: number; notes: string | null; status: string;
    }>).map((event) => {
      const space = refreshedSpaces.results.find((item) => item.id === event.space_id);
      const plan = planBySpace.get(event.space_id);
      const monthly = Number(plan?.amount_minor ?? 0) * (contributorCount.get(event.space_id) ?? 0);
      const forecast = forecastFamilyEvent({
        balanceMinor: Number(space?.balance_minor ?? 0),
        expectedCostMinor: Number(event.expected_minor),
        monthlyInflowMinor: monthly,
        monthsUntil: monthCountUntil(event.target_at),
        unpaidDuesMinor: unpaidBySpace.get(event.space_id) ?? 0,
      });
      return { ...event, ...forecast };
    });

  const occurrenceRows = personalOccurrences.results as PersonalOccurrenceRow[];
  const txnRows = transactions.results as TransactionRow[];
  const reopenIds = occurrenceRows
    .filter((row) => {
      if (row.status === "voided" || row.status === "superseded") return true;
      const linked = row.transaction_id ? txnRows.find((txn) => txn.id === row.transaction_id) : undefined;
      return Boolean(linked && (linked.status === "voided" || linked.status === "superseded"));
    })
    .map((row) => row.id);
  if (reopenIds.length) {
    try {
      await db.batch(reopenIds.map((id) => db.prepare("UPDATE personal_occurrences SET status='pending', actual_minor=NULL, transaction_id=NULL WHERE id=?").bind(id)));
    } catch { /* display still reopens the monthly item */ }
  }
  const syncedOccurrences = occurrenceRows.map((row) => ({
    ...row,
    ...(reopenIds.includes(row.id) ? { status: "pending", actual_minor: null, transaction_id: null } : {}),
    status: occurrenceLedgerStatus({
      status: reopenIds.includes(row.id) ? "pending" : String(row.status ?? "pending"),
      transaction_id: reopenIds.includes(row.id) ? null : row.transaction_id ?? null,
      rule_name: row.rule_name,
      space_id: String(row.space_id),
      period_key: String(row.period_key),
      expected_minor: Number(row.expected_minor ?? 0),
      actual_minor: reopenIds.includes(row.id) ? null : row.actual_minor == null ? null : Number(row.actual_minor),
      rule_kind: row.rule_kind,
    }, txnRows),
  }));

  return redactDashboardForViewer(userId, {
    spaces: spacesWithGoals,
    members: members.results,
    transactions: transactions.results,
    plans: plans.results,
    circleTurns: circleTurns.results,
    tripExpenses: tripExpenses.results,
    expenseSplits: expenseSplits.results,
    settlements: settlements.results,
    installments: installments.results,
    contacts: contacts.results,
    periods: periods.results,
    periodEvents: periodEvents.results,
    personalAccounts,
    personalRules: personalRules.results,
    personalOccurrences: syncedOccurrences,
    payoutAccounts: payoutAccounts.results,
    familyEvents,
    spaceHoldings: (spaceHoldingsRaw?.results ?? []) as Array<{
      id: string; space_id: string; name: string; kind: string; amount_minor: number; notes: string | null; acquired_at: string; matures_at?: string | null; expected_return_minor?: number; status: string; created_at: string;
    }>,
    spaceLinks: spaceLinks.results,
    spaceBankLinks: spaceBankLinks.results,
  });
}

function maskAccountNumber(value: string | null | undefined) {
  const digits = String(value ?? "");
  if (digits.length <= 4) return "••••";
  return `••••${digits.slice(-4)}`;
}

function redactDashboardForViewer<T extends {
  spaces: Array<{ id: string; owner_user_id: string; type: string }>;
  members: Array<MemberRow>;
  personalAccounts: Array<{ space_id: string }>;
  personalRules: Array<{ space_id?: unknown }>;
  personalOccurrences: Array<{ space_id: string }>;
  payoutAccounts: Array<{ space_id?: unknown; account_number?: unknown }>;
}>(userId: string, data: T): T {
  const owned = new Set(data.spaces.filter((space) => space.owner_user_id === userId).map((space) => space.id));
  return {
    ...data,
    members: data.members.map((member) => {
      if (owned.has(member.space_id) || member.user_id === userId) return member;
      return { ...member, email: null, phone: null };
    }),
    personalAccounts: data.personalAccounts.filter((account) => owned.has(account.space_id)),
    personalRules: data.personalRules.filter((rule) => owned.has(String(rule.space_id ?? ""))),
    personalOccurrences: data.personalOccurrences.filter((row) => owned.has(row.space_id)),
    payoutAccounts: data.payoutAccounts.map((account) => (
      owned.has(String(account.space_id ?? "")) ? account : { ...account, account_number: maskAccountNumber(account.account_number == null ? "" : String(account.account_number)) }
    )),
  };
}

async function readDashboardRevision(db: D1Database, userId: string) {
  const owned = `s.owner_user_id=? OR EXISTS (SELECT 1 FROM members m WHERE m.space_id=s.id AND m.status='active' AND m.user_id=?)`;
  const row = await db.prepare(
    `SELECT
      (SELECT COALESCE(MAX(s.created_at),'') FROM spaces s WHERE ${owned}) AS space_at,
      (SELECT COALESCE(MAX(t.created_at),'') FROM transactions t JOIN spaces s ON s.id=t.space_id WHERE ${owned}) AS txn_at,
      (SELECT COALESCE(MAX(updated_at),'') FROM subscriptions WHERE user_id=?) AS sub_at,
      (SELECT COALESCE(plan_id,'') || ':' || COALESCE(status,'') || ':' || COALESCE(pending_plan_id,'') FROM subscriptions WHERE user_id=? ORDER BY created_at DESC LIMIT 1) AS plan_stamp`,
  ).bind(userId, userId, userId, userId, userId, userId).first<{
    space_at: string; txn_at: string; sub_at: string; plan_stamp: string;
  }>();
  return [row?.space_at ?? "", row?.txn_at ?? "", row?.sub_at ?? "", row?.plan_stamp ?? ""].join("|");
}

function unauthenticatedResponse() {
  return Response.json({ error: "AUTHENTICATION_REQUIRED" }, { status: 401, headers: { "Cache-Control": "no-store" } });
}

export async function GET(request: Request) {
  try {
    const db = getRawDb();
    await ensureSchema(db);
    const user = await authenticateRequest(db, request);
    if (!user) return unauthenticatedResponse();
    return await runWithDbUser(user.id, async () => {
    assertApiScope(user, "wallets:read");
      const url = new URL(request.url);
      if (url.searchParams.get("view") === "revision") {
        const revision = await readDashboardRevision(db, user.id);
        return Response.json({ revision }, { headers: { "Cache-Control": "no-store" } });
      }
    await ensureUser(db, user);
      const { getActivePlanEntitlements } = await import("../../../services/admin/billing-service");
      const entitlements = await getActivePlanEntitlements(db, user.id);
      let dashboard: Awaited<ReturnType<typeof loadDashboard>>;
      try {
        dashboard = await loadDashboard(db, user.id, { refreshDerived: false, features: entitlements.features });
      } catch (error) {
        console.error(JSON.stringify({
          level: "error",
          code: "DASHBOARD_LOAD_FAILED",
          message: error instanceof Error ? error.message : String(error),
          at: new Date().toISOString(),
        }));
        dashboard = {
          spaces: [], members: [], transactions: [], plans: [], circleTurns: [], tripExpenses: [], expenseSplits: [],
          settlements: [], installments: [], contacts: [], periods: [], periodEvents: [], personalAccounts: [], personalRules: [],
          personalOccurrences: [], payoutAccounts: [], familyEvents: [], spaceHoldings: [], spaceLinks: [], spaceBankLinks: [],
        };
      }
      const role = await platformRoleOf(db, user.id);
      let issued: { csrfToken: string; expiresAt: Date; changed: boolean } | null = null;
      try {
        issued = user.authType === "session" ? await issueCsrfToken(db, request) : null;
      } catch (error) {
        console.error(JSON.stringify({
          level: "error",
          code: "CSRF_ISSUE_FAILED",
          message: error instanceof Error ? error.message : String(error),
          at: new Date().toISOString(),
        }));
      }
      const headers = new Headers({ "Cache-Control": "no-store" }); if (issued?.changed) headers.append("Set-Cookie", csrfCookie(issued.csrfToken));
      let revision = "";
      try {
        revision = await readDashboardRevision(db, user.id);
      } catch {
        revision = "";
      }
      const workspaceAlerts = computeWorkspaceAlerts({
        spaces: dashboard.spaces,
        members: dashboard.members,
        periods: (dashboard.periods ?? []) as Array<{ space_id: string; status: string; label: string }>,
        planStatus: entitlements.status,
        graceEndsAt: entitlements.retention?.graceEndsAt ?? null,
      });
      workspaceAlerts.unshift(...personalDueAlerts(
        (dashboard.personalOccurrences ?? []) as Array<{
          id: string; space_id: string; due_at: string; status?: string | null;
          expected_minor?: number | null; rule_name?: string | null; rule_kind?: string | null;
          total_minor?: number | null; rule_paid_minor?: number | null;
        }>,
        dashboard.spaces,
      ));
      let pendingInvites: Awaited<ReturnType<typeof import("../../../lib/pending-invites").listPendingInvitesForEmail>> = [];
      try {
        const { listPendingInvitesForEmail, pendingInvitesAsWorkspaceAlerts } = await import("../../../lib/pending-invites");
        pendingInvites = await listPendingInvitesForEmail(db, user.email);
        workspaceAlerts.unshift(...pendingInvitesAsWorkspaceAlerts(pendingInvites));
      } catch { /* pending invites optional */ }
      let notifications: Awaited<ReturnType<typeof listUserNotifications>> = [];
      try {
        notifications = await listUserNotifications(db, user.id, 20);
      } catch { /* optional */ }
      void upsertUserNotifications(db, user.id, workspaceAlerts).catch(() => {});
      const { googleClientId } = await import("../../../lib/google-oauth");
      return Response.json({
        user: { ...user, role },
        googleContactsClientId: googleClientId(),
        entitlements,
        revision,
        workspaceAlerts: workspaceAlerts.slice(0, 12),
        pendingInvites: pendingInvites.map((invite) => ({
          id: invite.id,
          spaceId: invite.spaceId,
          spaceNameAr: invite.spaceNameAr,
          spaceNameEn: invite.spaceNameEn,
          expiresAt: invite.expiresAt,
          inviterName: invite.inviterName,
        })),
        notifications: notifications.map((row) => ({
          id: row.id,
          severity: row.severity,
          titleAr: row.title_ar,
          titleEn: row.title_en,
          bodyAr: row.body_ar,
          bodyEn: row.body_en,
          href: row.href,
          readAt: row.read_at,
          createdAt: row.created_at,
          dedupeKey: row.dedupe_key,
        })),
        ...dashboard,
      }, { headers });
    });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(request: Request) {
  const claimRef: { current: { db: D1Database; userId: string; key: string } | null } = { current: null };
  let notification: {
    emailQueued: boolean;
    whatsappUrl?: string | null;
    transactionId?: string;
    receiptUrl?: string | null;
    statementsQueued?: number;
    statementsSkipped?: number;
    spaceId?: string;
  } | undefined;
  try {
    enforceWriteRequest(request);
    const db = getRawDb();
    await ensureSchema(db);
    await rateLimit(db, request, "dashboard-write", 120, 60);
    const user = await authenticateRequest(db, request);
    if (!user) return unauthenticatedResponse();
    return await runWithDbUser(user.id, async () => {
    if (user.authType === "session") await enforceCsrf(db, request);
    await ensureUser(db, user);
    const payload = (await request.json()) as Record<string, unknown>;
    const action = String(payload.action ?? "");
    const idempotencyKey = String(payload.idempotencyKey ?? request.headers.get("idempotency-key") ?? "");
    const replay = await claimIdempotency(db, user.id, action, idempotencyKey);
    if (replay) {
      const body = replay && typeof replay === "object" ? replay : { ok: true };
      return Response.json({ ok: true, ...body }, { headers: { "Cache-Control": "no-store" } });
    }
    claimRef.current = { db, userId: user.id, key: idempotencyKey };

    if (action === "linkWallet") {
      const parsed = z.object({ hubSpaceId: z.string().min(1).max(120), linkedSpaceId: z.string().min(1).max(120) }).safeParse(payload);
      if (!parsed.success) throw new ApiError(400, "INVALID_LINK");
      if (parsed.data.hubSpaceId === parsed.data.linkedSpaceId) throw new ApiError(400, "CANNOT_LINK_SELF");
      const hub = await authorizeSpace(db, user, parsed.data.hubSpaceId, "members:write", ["personal"]);
      const linked = await authorizeSpace(db, user, parsed.data.linkedSpaceId, "read");
      if (hub.owner_user_id !== user.id || linked.owner_user_id !== user.id) throw new ApiError(403, "FORBIDDEN");
      const existing = await db.prepare("SELECT id FROM space_links WHERE hub_space_id=? AND linked_space_id=?").bind(hub.id, linked.id).first();
      if (existing) throw new ApiError(409, "WALLET_ALREADY_LINKED");
      const createdAt = now();
      await db.batch([
        db.prepare("INSERT INTO space_links (id,hub_space_id,linked_space_id,status,created_at) VALUES (?,?,?,'active',?)")
          .bind(crypto.randomUUID(), hub.id, linked.id, createdAt),
        prepareAudit(db, { userId: user.id, action: "wallet.linked", entityType: "space", entityId: hub.id, metadata: { linkedSpaceId: linked.id }, createdAt }),
      ]);
    } else if (action === "unlinkWallet") {
      const parsed = z.object({ hubSpaceId: z.string().min(1).max(120), linkedSpaceId: z.string().min(1).max(120) }).safeParse(payload);
      if (!parsed.success) throw new ApiError(400, "INVALID_LINK");
      await authorizeSpace(db, user, parsed.data.hubSpaceId, "members:write", ["personal"]);
      await authorizeSpace(db, user, parsed.data.linkedSpaceId, "read");
      const createdAt = now();
      await db.batch([
        db.prepare("DELETE FROM space_bank_links WHERE hub_space_id=? AND linked_space_id=?").bind(parsed.data.hubSpaceId, parsed.data.linkedSpaceId),
        db.prepare("DELETE FROM space_links WHERE hub_space_id=? AND linked_space_id=?").bind(parsed.data.hubSpaceId, parsed.data.linkedSpaceId),
        prepareAudit(db, { userId: user.id, action: "wallet.unlinked", entityType: "space", entityId: parsed.data.hubSpaceId, metadata: { linkedSpaceId: parsed.data.linkedSpaceId }, createdAt }),
      ]);
    } else if (action === "setWalletBankLink") {
      const parsed = z.object({
        hubSpaceId: z.string().min(1).max(120),
        linkedSpaceId: z.string().min(1).max(120),
        accountId: z.string().max(120).nullable(),
      }).safeParse(payload);
      if (!parsed.success) throw new ApiError(400, "INVALID_BANK_LINK");
      await authorizeSpace(db, user, parsed.data.hubSpaceId, "members:write", ["personal"]);
      await authorizeSpace(db, user, parsed.data.linkedSpaceId, "read");
      const link = await db.prepare("SELECT id FROM space_links WHERE hub_space_id=? AND linked_space_id=? AND status='active'")
        .bind(parsed.data.hubSpaceId, parsed.data.linkedSpaceId).first();
      if (!link) throw new ApiError(409, "WALLET_NOT_LINKED");
      const createdAt = now();
      if (!parsed.data.accountId) {
        await db.batch([
          db.prepare("DELETE FROM space_bank_links WHERE hub_space_id=? AND linked_space_id=?").bind(parsed.data.hubSpaceId, parsed.data.linkedSpaceId),
          prepareAudit(db, { userId: user.id, action: "wallet.bank_unlinked", entityType: "space", entityId: parsed.data.hubSpaceId, metadata: { linkedSpaceId: parsed.data.linkedSpaceId }, createdAt }),
        ]);
      } else {
        const account = await db.prepare("SELECT id FROM personal_accounts WHERE id=? AND space_id=? AND status='active'")
          .bind(parsed.data.accountId, parsed.data.hubSpaceId).first();
        if (!account) throw new ApiError(400, "INVALID_ACCOUNT");
        await db.batch([
          db.prepare("DELETE FROM space_bank_links WHERE hub_space_id=? AND linked_space_id=?").bind(parsed.data.hubSpaceId, parsed.data.linkedSpaceId),
          db.prepare("INSERT INTO space_bank_links (id,hub_space_id,linked_space_id,account_id,created_at) VALUES (?,?,?,?,?)")
            .bind(crypto.randomUUID(), parsed.data.hubSpaceId, parsed.data.linkedSpaceId, parsed.data.accountId, createdAt),
          prepareAudit(db, { userId: user.id, action: "wallet.bank_linked", entityType: "space", entityId: parsed.data.hubSpaceId, metadata: { linkedSpaceId: parsed.data.linkedSpaceId, accountId: parsed.data.accountId }, createdAt }),
        ]);
      }
    } else if (action === "transferLinkedFunds") {
      const parsed = z.object({
        hubSpaceId: z.string().min(1).max(120),
        linkedSpaceId: z.string().min(1).max(120),
        accountId: z.string().min(1).max(120),
        direction: z.enum(["to_linked", "to_hub"]),
        amount: z.union([z.string(), z.number()]),
        note: z.string().trim().max(200).optional(),
      }).safeParse(payload);
      if (!parsed.success) throw new ApiError(400, "INVALID_TRANSFER");
      const hub = await authorizeSpace(db, user, parsed.data.hubSpaceId, "transact", ["personal"]);
      const linked = await authorizeSpace(db, user, parsed.data.linkedSpaceId, "transact");
      const pair = await db.prepare("SELECT id FROM space_links WHERE hub_space_id=? AND linked_space_id=? AND status='active'")
        .bind(hub.id, linked.id).first();
      if (!pair) throw new ApiError(409, "WALLET_NOT_LINKED");
      await guardOwnerTransactionQuota(db, hub.owner_user_id, 2);
      const account = await db.prepare("SELECT id,opening_minor FROM personal_accounts WHERE id=? AND space_id=? AND status='active'")
        .bind(parsed.data.accountId, hub.id).first<{ id: string; opening_minor: number }>();
      if (!account) throw new ApiError(400, "INVALID_ACCOUNT");
      let amountMinor: number;
      try { amountMinor = parseMoneyToMinor(parsed.data.amount, hub.currency); } catch { throw new ApiError(400, "INVALID_AMOUNT"); }
      if (amountMinor <= 0) throw new ApiError(400, "INVALID_AMOUNT");
      const hubTxns = (await db.prepare("SELECT account_id,kind,amount_minor,status FROM transactions WHERE space_id=? AND status='approved'").bind(hub.id).all<{ account_id?: string | null; kind: string; amount_minor: number; status: string }>()).results;
      const ownMinor = accountLiveBalance(Number(account.opening_minor), hubTxns, account.id);
      const linkedBalance = Number(linked.balance_minor ?? 0);
      if (parsed.data.direction === "to_linked" && ownMinor < amountMinor) throw new ApiError(409, "INSUFFICIENT_FUNDS");
      if (parsed.data.direction === "to_hub" && linkedBalance < amountMinor) throw new ApiError(409, "INSUFFICIENT_FUNDS");
      const createdAt = now();
      const outId = crypto.randomUUID();
      const inId = crypto.randomUUID();
      const note = parsed.data.note?.trim() || "";
      const toLinked = parsed.data.direction === "to_linked";
      const outSpace = toLinked ? hub.id : linked.id;
      const inSpace = toLinked ? linked.id : hub.id;
      const outAr = toLinked ? `تحويل إلى محفظة مرتبطة${note ? ` · ${note}` : ""}` : `تحويل إلى الحساب الشخصي${note ? ` · ${note}` : ""}`;
      const outEn = toLinked ? `Transfer to linked wallet${note ? ` · ${note}` : ""}` : `Transfer to personal account${note ? ` · ${note}` : ""}`;
      const inAr = toLinked ? `تحويل من المحفظة الشخصية${note ? ` · ${note}` : ""}` : `تحويل من محفظة مرتبطة${note ? ` · ${note}` : ""}`;
      const inEn = toLinked ? `Transfer from personal wallet${note ? ` · ${note}` : ""}` : `Transfer from linked wallet${note ? ` · ${note}` : ""}`;
      await db.batch([
        db.prepare("INSERT INTO transactions VALUES (?, ?, ?, NULL, ?, 'general', ?, ?, ?, 'approved', ?, ?)")
          .bind(outId, outSpace, user.id, "expense", amountMinor, outAr, outEn, createdAt, createdAt),
        db.prepare("INSERT INTO transactions VALUES (?, ?, ?, NULL, ?, 'general', ?, ?, ?, 'approved', ?, ?)")
          .bind(inId, inSpace, user.id, "income", amountMinor, inAr, inEn, createdAt, createdAt),
        db.prepare("UPDATE transactions SET account_id=? WHERE id=?").bind(account.id, toLinked ? outId : inId),
        prepareAudit(db, { userId: user.id, action: "wallet.transfer", entityType: "transaction", entityId: outId, metadata: { hubSpaceId: hub.id, linkedSpaceId: linked.id, amountMinor, direction: parsed.data.direction }, createdAt }),
      ]);
      const bank = await db.prepare("SELECT id FROM space_bank_links WHERE hub_space_id=? AND linked_space_id=?").bind(hub.id, linked.id).first();
      if (!bank) {
        await db.prepare("INSERT INTO space_bank_links (id,hub_space_id,linked_space_id,account_id,created_at) VALUES (?,?,?,?,?)")
          .bind(crypto.randomUUID(), hub.id, linked.id, account.id, createdAt).run();
      }
      await rebuildSpaceBalance(db, [hub.id, linked.id]);
    } else if (action === "addWallet") {
      assertApiScope(user, "wallets:write");
      const optionalMoney = z.preprocess(
        (value) => (value === "" || value === null || value === undefined ? undefined : value),
        z.union([z.string(), z.number()]).optional(),
      );
      const optionalDuration = z.preprocess((value) => {
        if (value === "" || value === null || value === undefined) return undefined;
        const number = Number(value);
        return Number.isFinite(number) ? number : undefined;
      }, z.number().int().min(1).max(120).optional());
      const parsed = z.object({
        name: z.string().trim().min(2).max(80),
        type: z.enum(["personal", "household", "trip", "society", "group"]),
        goal: z.union([z.string(), z.number()]).default("0"),
        monthlyContribution: optionalMoney,
        durationMonths: optionalDuration,
        dueDay: z.coerce.number().int().min(1).max(28).optional(),
        startsAt: z.string().min(8).max(40).optional(),
        cloneFromSpaceId: z.string().min(1).max(120).optional(),
        cloneMemberIds: z.array(z.string().min(1).max(120)).max(200).optional(),
      }).safeParse(payload);
      if (!parsed.success) throw new ApiError(400, "INVALID_WALLET");
      const { name, type } = parsed.data;
      const { getActivePlanEntitlements, planAllowsSpaceType } = await import("../../../services/admin/billing-service");
      const entitlements = await getActivePlanEntitlements(db, user.id);
      if (!planAllowsSpaceType(entitlements.features, type)) throw new ApiError(403, "PLAN_FEATURE_REQUIRED");
      const owned = await db.prepare("SELECT type FROM spaces WHERE owner_user_id=? AND COALESCE(status,'active') <> 'archived'").bind(user.id).all<{ type: string }>();
      const count = filterSpacesByPlan(owned.results ?? [], entitlements.features).length;
      if (count >= entitlements.walletLimit) throw new ApiError(403, "PLAN_WALLET_LIMIT");
      const id = `${cleanId(user.id)}-${crypto.randomUUID()}`; const createdAt = now();
      const startsAt = parseStartDate(parsed.data.startsAt);
      const profile = await db.prepare("SELECT currency FROM users WHERE id=?").bind(user.id).first<{ currency: string }>(); const currency = profile?.currency ?? "OMR";
      let goalMinor: number; try { goalMinor = parseNonNegativeMoneyToMinor(parsed.data.goal, currency); } catch { throw new ApiError(400, "INVALID_AMOUNT"); }
      const isGroup = ["household", "trip", "society", "group"].includes(type);
      let contributionMinor = 0;
      const durationMonths = parsed.data.durationMonths ?? 12;
      // Contribution plan is optional — empty / zero means open the wallet with no dues schedule.
      if (isGroup && parsed.data.monthlyContribution !== undefined && parsed.data.monthlyContribution !== "") {
        try { contributionMinor = parseNonNegativeMoneyToMinor(parsed.data.monthlyContribution, currency); } catch { throw new ApiError(400, "INVALID_AMOUNT"); }
        if (contributionMinor > 0) goalMinor = multiplyMinor(contributionMinor, durationMonths);
      }
      const tenantId = await ensureDefaultTenant(db, user);
      const statements: D1PreparedStatement[] = [
        db.prepare("INSERT INTO spaces (id,owner_user_id,name_ar,name_en,type,currency,balance_minor,goal_minor,accent,created_at,starts_at) VALUES (?, ?, ?, ?, ?, ?, 0, ?, 'emerald', ?, ?)").bind(id, user.id, name, name, type, currency, goalMinor, createdAt, startsAt),
        db.prepare("INSERT INTO tenant_resources (tenant_id,resource_type,resource_id,created_at) VALUES (?,'space',?,?)").bind(tenantId, id, createdAt),
        db.prepare("INSERT INTO accounting_periods (id,space_id,label,starts_at,status,created_at) VALUES (?,?,?,?,'open',?)").bind(crypto.randomUUID(), id, name, startsAt, createdAt),
        prepareAudit(db, { userId: user.id, action: "wallet.created", entityType: "space", entityId: id, metadata: { type, currency, startsAt }, createdAt }),
      ];
      if (isGroup && contributionMinor > 0) {
        const dueDay = parsed.data.dueDay ?? 1;
        statements.push(
          db.prepare(`INSERT INTO contribution_plans (id,space_id,amount_minor,interval,due_day,extra_policy,duration_months,starts_at)
            VALUES (?, ?, ?, 'monthly', ?, 'personal_reserve', ?, ?)`)
            .bind(`${id}-plan`, id, contributionMinor, dueDay, durationMonths, startsAt),
        );
      }
      if (parsed.data.cloneFromSpaceId && parsed.data.cloneMemberIds?.length) {
        await authorizeSpace(db, user, parsed.data.cloneFromSpaceId, "transact", ["household", "trip", "society", "group"]);
        const sourceMembers = await db.prepare("SELECT * FROM members WHERE space_id=? AND status='active'").bind(parsed.data.cloneFromSpaceId).all<MemberRow>();
        const selected = new Set(parsed.data.cloneMemberIds);
        for (const source of sourceMembers.results.filter((member) => selected.has(member.id))) {
          const memberId = crypto.randomUUID();
          const dueMinor = contributionMinor > 0 ? multiplyMinor(contributionMinor, durationMonths) : Number(source.due_minor ?? 0);
          statements.push(
            db.prepare("INSERT INTO members (id,space_id,user_id,display_name,email,phone,role,status,due_minor,paid_minor,extra_minor,avatar,joined_at,addon_minor) VALUES (?,?,?,?,?,?,?,'active',?,0,0,?, ?,0)")
              .bind(memberId, id, source.user_id, source.display_name, source.email, source.phone ?? null, source.role, dueMinor, source.avatar, startsAt),
          );
        }
      }
      await db.batch(statements);
    } else if (action === "updateWallet") {
      const optionalMoney = z.preprocess(
        (value) => (value === "" || value === null || value === undefined ? undefined : value),
        z.union([z.string(), z.number()]).optional(),
      );
      const optionalDuration = z.preprocess((value) => {
        if (value === "" || value === null || value === undefined) return undefined;
        const number = Number(value);
        return Number.isFinite(number) ? number : undefined;
      }, z.number().int().min(1).max(120).optional());
      const parsed = z.object({
        spaceId: z.string().min(1).max(120),
        name: z.string().trim().min(2).max(80),
        goal: z.union([z.string(), z.number()]).optional(),
        monthlyContribution: optionalMoney,
        durationMonths: optionalDuration,
        startsAt: z.string().min(8).max(40).optional(),
      }).safeParse(payload);
      if (!parsed.success) throw new ApiError(400, "INVALID_WALLET");
      const space = await authorizeSpace(db, user, parsed.data.spaceId, "members:write");
      if (space.owner_user_id !== user.id && space.type === "personal") throw new ApiError(403, "FORBIDDEN");
      const startsAt = parsed.data.startsAt ? parseStartDate(parsed.data.startsAt) : undefined;
      let goalMinor: number | undefined;
      if (parsed.data.goal !== undefined) {
        try { goalMinor = parseNonNegativeMoneyToMinor(parsed.data.goal, space.currency); } catch { throw new ApiError(400, "INVALID_AMOUNT"); }
      }
      let contributionMinor: number | undefined;
      if (parsed.data.monthlyContribution !== undefined && parsed.data.monthlyContribution !== "") {
        try { contributionMinor = parseNonNegativeMoneyToMinor(parsed.data.monthlyContribution, space.currency); } catch { throw new ApiError(400, "INVALID_AMOUNT"); }
      }
      const durationMonths = parsed.data.durationMonths;
      if (contributionMinor !== undefined && contributionMinor > 0 && durationMonths) goalMinor = multiplyMinor(contributionMinor, durationMonths);
      const createdAt = now();
      const statements: D1PreparedStatement[] = [
        db.prepare("UPDATE spaces SET name_ar=?, name_en=? WHERE id=?").bind(parsed.data.name, parsed.data.name, parsed.data.spaceId),
      ];
      if (startsAt) statements.push(db.prepare("UPDATE spaces SET starts_at=? WHERE id=?").bind(startsAt, parsed.data.spaceId));
      if (goalMinor !== undefined) statements.push(db.prepare("UPDATE spaces SET goal_minor=? WHERE id=?").bind(goalMinor, parsed.data.spaceId));
      const plan = await db.prepare("SELECT id FROM contribution_plans WHERE space_id=?").bind(parsed.data.spaceId).first<{ id: string }>();
      if (plan && (contributionMinor !== undefined || durationMonths || startsAt)) {
        if (contributionMinor !== undefined) statements.push(db.prepare("UPDATE contribution_plans SET amount_minor=? WHERE id=?").bind(contributionMinor, plan.id));
        if (durationMonths) statements.push(db.prepare("UPDATE contribution_plans SET duration_months=? WHERE id=?").bind(durationMonths, plan.id));
        if (startsAt) statements.push(db.prepare("UPDATE contribution_plans SET starts_at=? WHERE id=?").bind(startsAt, plan.id));
      } else if (!plan && contributionMinor !== undefined && contributionMinor > 0) {
        const dur = durationMonths ?? 12;
        const planStarts = startsAt || createdAt;
        statements.push(
          db.prepare(`INSERT INTO contribution_plans (id,space_id,amount_minor,interval,due_day,extra_policy,duration_months,starts_at)
            VALUES (?, ?, ?, 'monthly', 1, 'personal_reserve', ?, ?)`)
            .bind(`${parsed.data.spaceId}-plan`, parsed.data.spaceId, contributionMinor, dur, planStarts),
        );
      }
      statements.push(prepareAudit(db, { userId: user.id, action: "wallet.updated", entityType: "space", entityId: parsed.data.spaceId, metadata: { name: parsed.data.name }, createdAt }));
      await db.batch(statements);
      if (startsAt || contributionMinor !== undefined || durationMonths) {
        const nextPlan = await db.prepare("SELECT amount_minor,duration_months,starts_at FROM contribution_plans WHERE space_id=? LIMIT 1")
          .bind(parsed.data.spaceId)
          .first<{ amount_minor: number; duration_months: number; starts_at: string }>();
        await rebuildSpaceInstallments(db, parsed.data.spaceId, nextPlan, createdAt);
      }
    } else if (action === "updateSpaceRolePermissions") {
      const permRow = z.object({
        view: z.boolean(),
        add: z.boolean(),
        edit: z.boolean(),
        delete: z.boolean(),
      });
      const parsed = z.object({
        spaceId: z.string().min(1).max(120),
        permissions: z.object({
          manager: permRow,
          supervisor: permRow,
          treasurer: permRow,
          member: permRow,
        }),
      }).safeParse(payload);
      if (!parsed.success) throw new ApiError(400, "INVALID_PERMISSIONS");
      const space = await authorizeSpace(db, user, parsed.data.spaceId, "members:write", ["household", "trip", "society", "group"]);
      if (!["owner", "manager"].includes(space.effective_role)) throw new ApiError(403, "FORBIDDEN");
      const { serializeSpaceRolePermissions } = await import("../../../lib/space-role-permissions");
      const json = serializeSpaceRolePermissions(parsed.data.permissions);
      const createdAt = now();
      await db.batch([
        db.prepare("UPDATE spaces SET role_permissions_json=? WHERE id=?").bind(json, space.id),
        prepareAudit(db, {
          userId: user.id,
          action: "space.role_permissions_updated",
          entityType: "space",
          entityId: space.id,
          metadata: { via: "dashboard" },
          createdAt,
        }),
      ]);
      const body = { ok: true, spaceId: space.id, role_permissions_json: json };
      await completeIdempotency(db, user.id, idempotencyKey, body);
      claimRef.current = null;
      return Response.json(body, { headers: { "Cache-Control": "no-store" } });
    } else if (action === "saveSpaceStatementCopy") {
      const fieldSchema = z.string().max(STATEMENT_COPY_MAX_LEN);
      const localeBlock = z.object({
        introDues: fieldSchema.optional(),
        introDuesPaid: fieldSchema.optional(),
        introDuesOwing: fieldSchema.optional(),
        introMovements: fieldSchema.optional(),
        whatsappDues: fieldSchema.optional(),
        whatsappDuesPaid: fieldSchema.optional(),
        whatsappDuesOwing: fieldSchema.optional(),
        whatsappMovements: fieldSchema.optional(),
      }).partial();
      const parsed = z.object({
        spaceId: z.string().min(1).max(120),
        copy: z.object({
          ar: localeBlock.optional(),
          en: localeBlock.optional(),
        }),
      }).safeParse(payload);
      if (!parsed.success) throw new ApiError(400, "INVALID_STATEMENT_COPY");
      const space = await authorizeSpace(db, user, parsed.data.spaceId, "documents:issue", ["society", "group"]);
      const existingRow = await db.prepare("SELECT statement_copy_json FROM spaces WHERE id=?")
        .bind(space.id)
        .first<{ statement_copy_json?: string | null }>();
      const existing = parseSpaceStatementCopy(existingRow?.statement_copy_json);
      const merged = {
        ar: { ...(existing.ar ?? {}), ...(parsed.data.copy.ar ?? {}) },
        en: { ...(existing.en ?? {}), ...(parsed.data.copy.en ?? {}) },
      };
      const json = serializeSpaceStatementCopy(merged);
      const createdAt = now();
      await db.batch([
        db.prepare("UPDATE spaces SET statement_copy_json=? WHERE id=?").bind(json, space.id),
        prepareAudit(db, {
          userId: user.id,
          action: "space.statement_copy_updated",
          entityType: "space",
          entityId: space.id,
          metadata: { via: "settings" },
          createdAt,
        }),
      ]);
      const body = { ok: true, spaceId: space.id, statement_copy_json: json };
      await completeIdempotency(db, user.id, idempotencyKey, body);
      claimRef.current = null;
      return Response.json(body, { headers: { "Cache-Control": "no-store" } });
    } else if (action === "updateMemberRole") {
      const parsed = z.object({
        memberId: z.string().min(1).max(120),
        role: z.enum(["manager", "supervisor", "treasurer", "member", "auditor", "viewer"]),
      }).safeParse(payload);
      if (!parsed.success) throw new ApiError(400, "INVALID_MEMBER");
      const member = await db.prepare("SELECT id,space_id,user_id,role,status FROM members WHERE id=? LIMIT 1")
        .bind(parsed.data.memberId)
        .first<{ id: string; space_id: string; user_id: string | null; role: string; status: string }>();
      if (!member) throw new ApiError(404, "MEMBER_NOT_FOUND");
      const space = await authorizeSpace(db, user, member.space_id, "members:write", ["household", "trip", "society", "group"]);
      if (member.user_id && member.user_id === space.owner_user_id) throw new ApiError(403, "OWNER_MEMBER_LOCKED");
      if (member.role === "owner") throw new ApiError(403, "OWNER_MEMBER_LOCKED");
      const createdAt = now();
      await db.batch([
        db.prepare("UPDATE members SET role=? WHERE id=? AND space_id=?").bind(parsed.data.role, member.id, member.space_id),
        prepareAudit(db, {
          userId: user.id,
          action: "member.role_updated",
          entityType: "member",
          entityId: member.id,
          metadata: { spaceId: member.space_id, role: parsed.data.role, via: "dashboard" },
          createdAt,
        }),
      ]);
      const body = { ok: true, memberId: member.id, role: parsed.data.role };
      await completeIdempotency(db, user.id, idempotencyKey, body);
      claimRef.current = null;
      return Response.json(body, { headers: { "Cache-Control": "no-store" } });
    } else if (action === "archiveWallet") {
      const parsed = z.object({ spaceId: z.string().min(1).max(120), archived: z.boolean().default(true) }).safeParse(payload);
      if (!parsed.success) throw new ApiError(400, "INVALID_WALLET");
      const space = await authorizeSpace(db, user, parsed.data.spaceId, "members:write", undefined, { allowArchived: true });
      if (space.owner_user_id !== user.id) throw new ApiError(403, "FORBIDDEN");
      if (parsed.data.archived) await assertSpaceSettledForArchive(db, parsed.data.spaceId);
      const status = parsed.data.archived ? "archived" : "active";
      const createdAt = now();
      await db.batch([
        db.prepare("UPDATE spaces SET status=? WHERE id=?").bind(status, parsed.data.spaceId),
        prepareAudit(db, { userId: user.id, action: parsed.data.archived ? "wallet.archived" : "wallet.unarchived", entityType: "space", entityId: parsed.data.spaceId, metadata: { status }, createdAt }),
      ]);
    } else if (action === "deleteWallet") {
      const parsed = z.object({ spaceId: z.string().min(1).max(120) }).safeParse(payload);
      if (!parsed.success) throw new ApiError(400, "INVALID_WALLET");
      const space = await authorizeSpace(db, user, parsed.data.spaceId, "members:write", undefined, { allowArchived: true });
      if (space.owner_user_id !== user.id) throw new ApiError(403, "FORBIDDEN");
      await deleteSpaceCascade(db, parsed.data.spaceId, user.id);
    } else if (action === "resetWalletData") {
      const parsed = z.object({
        spaceId: z.string().min(1).max(120),
        confirm: z.literal("RESET"),
      }).safeParse(payload);
      if (!parsed.success) throw new ApiError(400, "INVALID_WALLET");
      const space = await authorizeSpace(db, user, parsed.data.spaceId, "members:write");
      if (space.owner_user_id !== user.id) throw new ApiError(403, "FORBIDDEN");
      const createdAt = now();
      await db.batch([
        db.prepare("DELETE FROM journal_lines WHERE entry_id IN (SELECT id FROM journal_entries WHERE space_id=?)").bind(parsed.data.spaceId),
        db.prepare("DELETE FROM journal_entries WHERE space_id=?").bind(parsed.data.spaceId),
        db.prepare("DELETE FROM expense_splits WHERE expense_id IN (SELECT id FROM trip_expenses WHERE space_id=?)").bind(parsed.data.spaceId),
        db.prepare("DELETE FROM settlements WHERE space_id=?").bind(parsed.data.spaceId),
        db.prepare("DELETE FROM trip_expenses WHERE space_id=?").bind(parsed.data.spaceId),
        db.prepare("DELETE FROM family_events WHERE space_id=?").bind(parsed.data.spaceId),
        db.prepare("DELETE FROM personal_occurrences WHERE space_id=?").bind(parsed.data.spaceId),
        db.prepare("DELETE FROM personal_rules WHERE space_id=?").bind(parsed.data.spaceId),
        db.prepare("DELETE FROM personal_accounts WHERE space_id=?").bind(parsed.data.spaceId),
        db.prepare("DELETE FROM transactions WHERE space_id=?").bind(parsed.data.spaceId),
        db.prepare("DELETE FROM period_ledger_events WHERE space_id=?").bind(parsed.data.spaceId),
        db.prepare("DELETE FROM member_installments WHERE space_id=?").bind(parsed.data.spaceId),
        db.prepare("DELETE FROM circle_turns WHERE space_id=?").bind(parsed.data.spaceId),
        db.prepare("UPDATE circle_configs SET current_turn=0, updated_by=?, updated_at=? WHERE space_id=?").bind(user.id, createdAt, parsed.data.spaceId),
        db.prepare("UPDATE members SET paid_minor=0, extra_minor=0, addon_minor=0 WHERE space_id=?").bind(parsed.data.spaceId),
        db.prepare("UPDATE spaces SET balance_minor=0 WHERE id=?").bind(parsed.data.spaceId),
        prepareAudit(db, {
          userId: user.id,
          action: "wallet.reset",
          entityType: "space",
          entityId: parsed.data.spaceId,
          metadata: { type: space.type },
          createdAt,
        }),
      ]);
      try {
        await rebuildSpaceBalance(db, [parsed.data.spaceId]);
      } catch {
        /* balance already forced to 0 */
      }
    } else if (action === "addPersonalAccount") {
      const parsed = z.object({
        spaceId: z.string().min(1).max(120),
        name: z.string().trim().min(2).max(80),
        kind: z.enum(["bank", "cash", "wallet", "credit"]).default("bank"),
        opening: z.union([z.string(), z.number()]).optional(),
      }).safeParse(payload);
      if (!parsed.success) throw new ApiError(400, "INVALID_ACCOUNT");
      const space = await authorizeSpace(db, user, parsed.data.spaceId, "transact", ["personal"]);
      let openingMinor = 0;
      try {
        if (parsed.data.opening !== undefined && parsed.data.opening !== "") {
          openingMinor = parsed.data.kind === "credit"
            ? parseMoneyToMinor(parsed.data.opening, space.currency)
            : parseNonNegativeMoneyToMinor(parsed.data.opening, space.currency);
        }
      } catch { throw new ApiError(400, "INVALID_AMOUNT"); }
      const createdAt = now();
      await db.batch([
        db.prepare("INSERT INTO personal_accounts (id,space_id,name,kind,opening_minor,status,created_at) VALUES (?,?,?,?,?,'active',?)")
          .bind(crypto.randomUUID(), parsed.data.spaceId, parsed.data.name, parsed.data.kind, openingMinor, createdAt),
        prepareAudit(db, { userId: user.id, action: "personal.account_added", entityType: "space", entityId: parsed.data.spaceId, metadata: { name: parsed.data.name }, createdAt }),
      ]);
      await rebuildSpaceBalance(db, [parsed.data.spaceId]);
    } else if (action === "addSpaceHolding") {
      const parsed = z.object({
        spaceId: z.string().min(1).max(120),
        name: z.string().trim().min(2).max(120),
        kind: z.enum(["deposit", "investment", "other"]).default("deposit"),
        amount: z.union([z.string(), z.number()]),
        notes: z.string().trim().max(300).optional(),
        occurredAt: z.string().min(8).max(40).optional(),
        maturesAt: z.string().min(8).max(40).optional(),
        durationMonths: z.union([z.string(), z.number()]).optional(),
        expectedReturn: z.union([z.string(), z.number()]).optional(),
      }).safeParse(payload);
      if (!parsed.success) throw new ApiError(400, "INVALID_HOLDING");
      const space = await authorizeSpace(db, user, parsed.data.spaceId, "transact", ["society", "group", "household", "trip"]);
      let amountMinor: number;
      try { amountMinor = parseMoneyToMinor(parsed.data.amount, space.currency); } catch { throw new ApiError(400, "INVALID_AMOUNT"); }
      if (amountMinor <= 0) throw new ApiError(400, "INVALID_AMOUNT");
      if (Number(space.balance_minor) < amountMinor) throw new ApiError(409, "INSUFFICIENT_FUNDS");
      let expectedReturnMinor = 0;
      if (parsed.data.expectedReturn !== undefined && parsed.data.expectedReturn !== "") {
        try { expectedReturnMinor = parseNonNegativeMoneyToMinor(parsed.data.expectedReturn, space.currency); } catch { throw new ApiError(400, "INVALID_AMOUNT"); }
      }
      const durationMonths = parsed.data.durationMonths === undefined || parsed.data.durationMonths === ""
        ? undefined
        : Number(parsed.data.durationMonths);
      if (durationMonths !== undefined && (!Number.isFinite(durationMonths) || durationMonths < 1 || durationMonths > 120)) {
        throw new ApiError(400, "INVALID_HOLDING");
      }
      const createdAt = now();
      const occurredAt = parsed.data.occurredAt
        ? (parsed.data.occurredAt.includes("T") ? parsed.data.occurredAt : `${parsed.data.occurredAt.slice(0, 10)}T12:00:00.000Z`)
        : createdAt;
      const maturesAt = resolveHoldingMaturesAt({
        maturesAt: parsed.data.maturesAt,
        durationMonths,
        occurredAt,
        name: parsed.data.name,
      });
      const holdingId = crypto.randomUUID();
      const transactionId = crypto.randomUUID();
      const entryId = crypto.randomUUID();
      const label = parsed.data.kind === "investment" ? "استثمار" : parsed.data.kind === "other" ? "أصل" : "وديعة";
      const description = `تحويل إلى ${label}: ${parsed.data.name}`.slice(0, 300);
      await db.batch([
        db.prepare("INSERT INTO space_holdings (id,space_id,name,kind,amount_minor,notes,acquired_at,matures_at,expected_return_minor,status,created_at) VALUES (?,?,?,?,?,?,?,?,?,'active',?)")
          .bind(holdingId, space.id, parsed.data.name, parsed.data.kind, amountMinor, parsed.data.notes ?? null, occurredAt, maturesAt, expectedReturnMinor, createdAt),
        db.prepare("INSERT INTO transactions VALUES (?, ?, ?, NULL, ?, ?, ?, ?, ?, 'approved', ?, ?)")
          .bind(transactionId, space.id, user.id, "transfer", "holding", amountMinor, description, description, occurredAt, createdAt),
        db.prepare("INSERT INTO journal_entries (id,space_id,transaction_id,created_by,description,status,occurred_at,created_at) VALUES (?,?,?,?,?,'posted',?,?)")
          .bind(entryId, space.id, transactionId, user.id, description, occurredAt, createdAt),
        db.prepare("INSERT INTO journal_lines (id,entry_id,account_code,member_id,debit_minor,credit_minor,created_at) VALUES (?,?,?,?,?,?,?)")
          .bind(crypto.randomUUID(), entryId, parsed.data.kind === "investment" ? "asset:investment" : "asset:deposit", null, amountMinor, 0, createdAt),
        db.prepare("INSERT INTO journal_lines (id,entry_id,account_code,member_id,debit_minor,credit_minor,created_at) VALUES (?,?,?,?,?,?,?)")
          .bind(crypto.randomUUID(), entryId, "asset:cash", null, 0, amountMinor, createdAt),
        prepareAudit(db, { userId: user.id, action: "holding.created", entityType: "space_holding", entityId: holdingId, metadata: { spaceId: space.id, amountMinor, kind: parsed.data.kind, maturesAt, expectedReturnMinor }, createdAt }),
      ]);
      await writeApprovedCashBalance(db, space.id);
    } else if (action === "updateSpaceHolding") {
      const parsed = z.object({
        holdingId: z.string().min(1).max(120),
        name: z.string().trim().min(2).max(120).optional(),
        notes: z.string().trim().max(300).optional().nullable(),
        maturesAt: z.string().min(8).max(40).optional().nullable(),
        durationMonths: z.union([z.string(), z.number()]).optional(),
        expectedReturn: z.union([z.string(), z.number()]).optional(),
        clearMaturesAt: z.boolean().optional(),
      }).safeParse(payload);
      if (!parsed.success) throw new ApiError(400, "INVALID_HOLDING");
      const holding = await db.prepare("SELECT * FROM space_holdings WHERE id=? LIMIT 1")
        .bind(parsed.data.holdingId)
        .first<{ id: string; space_id: string; name: string; notes: string | null; acquired_at: string; matures_at: string | null; expected_return_minor: number; status: string }>();
      if (!holding || holding.status !== "active") throw new ApiError(404, "HOLDING_NOT_FOUND");
      const space = await authorizeSpace(db, user, holding.space_id, "transact", ["society", "group", "household", "trip"]);
      const name = parsed.data.name?.trim() || holding.name;
      const notes = parsed.data.notes === undefined ? holding.notes : (parsed.data.notes?.trim() || null);
      let expectedReturnMinor = Number(holding.expected_return_minor || 0);
      if (parsed.data.expectedReturn !== undefined && parsed.data.expectedReturn !== "") {
        try { expectedReturnMinor = parseNonNegativeMoneyToMinor(parsed.data.expectedReturn, space.currency); } catch { throw new ApiError(400, "INVALID_AMOUNT"); }
      }
      const durationMonths = parsed.data.durationMonths === undefined || parsed.data.durationMonths === ""
        ? undefined
        : Number(parsed.data.durationMonths);
      if (durationMonths !== undefined && (!Number.isFinite(durationMonths) || durationMonths < 1 || durationMonths > 120)) {
        throw new ApiError(400, "INVALID_HOLDING");
      }
      let maturesAt = holding.matures_at;
      if (parsed.data.clearMaturesAt) maturesAt = null;
      else if (parsed.data.maturesAt !== undefined || durationMonths !== undefined) {
        maturesAt = resolveHoldingMaturesAt({
          maturesAt: parsed.data.maturesAt === null ? undefined : (parsed.data.maturesAt ?? undefined),
          durationMonths,
          occurredAt: holding.acquired_at,
          name,
        });
      }
      const createdAt = now();
      await db.batch([
        db.prepare("UPDATE space_holdings SET name=?, notes=?, matures_at=?, expected_return_minor=? WHERE id=?")
          .bind(name, notes, maturesAt, expectedReturnMinor, holding.id),
        prepareAudit(db, { userId: user.id, action: "holding.updated", entityType: "space_holding", entityId: holding.id, metadata: { maturesAt, expectedReturnMinor }, createdAt }),
      ]);
    } else if (action === "redeemSpaceHolding") {
      const parsed = z.object({
        holdingId: z.string().min(1).max(120),
        amount: z.union([z.string(), z.number()]).optional(),
        includeExpectedReturn: z.boolean().optional(),
        expectedReturn: z.union([z.string(), z.number()]).optional(),
      }).safeParse(payload);
      if (!parsed.success) throw new ApiError(400, "INVALID_HOLDING");
      const holding = await db.prepare("SELECT * FROM space_holdings WHERE id=? LIMIT 1")
        .bind(parsed.data.holdingId)
        .first<{ id: string; space_id: string; name: string; kind: string; amount_minor: number; expected_return_minor: number; status: string }>();
      if (!holding || holding.status !== "active") throw new ApiError(404, "HOLDING_NOT_FOUND");
      const space = await authorizeSpace(db, user, holding.space_id, "transact", ["society", "group", "household", "trip"]);
      let amountMinor = Number(holding.amount_minor);
      if (parsed.data.amount !== undefined && parsed.data.amount !== "") {
        try { amountMinor = parseMoneyToMinor(parsed.data.amount, space.currency); } catch { throw new ApiError(400, "INVALID_AMOUNT"); }
      }
      if (amountMinor <= 0 || amountMinor > Number(holding.amount_minor)) throw new ApiError(400, "INVALID_AMOUNT");
      const remaining = Number(holding.amount_minor) - amountMinor;
      let returnMinor = 0;
      if (remaining === 0) {
        if (parsed.data.expectedReturn !== undefined && parsed.data.expectedReturn !== "") {
          try { returnMinor = parseNonNegativeMoneyToMinor(parsed.data.expectedReturn, space.currency); } catch { throw new ApiError(400, "INVALID_AMOUNT"); }
        } else if (parsed.data.includeExpectedReturn === true) {
          returnMinor = Math.max(0, Number(holding.expected_return_minor || 0));
        }
      }
      const createdAt = now();
      const transactionId = crypto.randomUUID();
      const entryId = crypto.randomUUID();
      const description = `استرداد من ${holding.kind === "investment" ? "استثمار" : "وديعة"}: ${holding.name}`.slice(0, 300);
      const statements = [
        remaining > 0
          ? db.prepare("UPDATE space_holdings SET amount_minor=? WHERE id=?").bind(remaining, holding.id)
          : db.prepare("UPDATE space_holdings SET amount_minor=0, expected_return_minor=0, status='closed' WHERE id=?").bind(holding.id),
        db.prepare("INSERT INTO transactions VALUES (?, ?, ?, NULL, ?, ?, ?, ?, ?, 'approved', ?, ?)")
          .bind(transactionId, space.id, user.id, "transfer", "from_holding", amountMinor, description, description, createdAt, createdAt),
        db.prepare("INSERT INTO journal_entries (id,space_id,transaction_id,created_by,description,status,occurred_at,created_at) VALUES (?,?,?,?,?,'posted',?,?)")
          .bind(entryId, space.id, transactionId, user.id, description, createdAt, createdAt),
        db.prepare("INSERT INTO journal_lines (id,entry_id,account_code,member_id,debit_minor,credit_minor,created_at) VALUES (?,?,?,?,?,?,?)")
          .bind(crypto.randomUUID(), entryId, "asset:cash", null, amountMinor, 0, createdAt),
        db.prepare("INSERT INTO journal_lines (id,entry_id,account_code,member_id,debit_minor,credit_minor,created_at) VALUES (?,?,?,?,?,?,?)")
          .bind(crypto.randomUUID(), entryId, holding.kind === "investment" ? "asset:investment" : "asset:deposit", null, 0, amountMinor, createdAt),
        prepareAudit(db, { userId: user.id, action: "holding.redeemed", entityType: "space_holding", entityId: holding.id, metadata: { amountMinor, remaining, returnMinor }, createdAt }),
      ];
      if (returnMinor > 0) {
        const profitTxn = crypto.randomUUID();
        const profitEntry = crypto.randomUUID();
        const profitDesc = `أرباح ${holding.kind === "investment" ? "استثمار" : "وديعة"}: ${holding.name}`.slice(0, 300);
        statements.push(
          db.prepare("INSERT INTO transactions VALUES (?, ?, ?, NULL, ?, ?, ?, ?, ?, 'approved', ?, ?)")
            .bind(profitTxn, space.id, user.id, "income", "general", returnMinor, profitDesc, profitDesc, createdAt, createdAt),
          db.prepare("INSERT INTO journal_entries (id,space_id,transaction_id,created_by,description,status,occurred_at,created_at) VALUES (?,?,?,?,?,'posted',?,?)")
            .bind(profitEntry, space.id, profitTxn, user.id, profitDesc, createdAt, createdAt),
          db.prepare("INSERT INTO journal_lines (id,entry_id,account_code,member_id,debit_minor,credit_minor,created_at) VALUES (?,?,?,?,?,?,?)")
            .bind(crypto.randomUUID(), profitEntry, "asset:cash", null, returnMinor, 0, createdAt),
          db.prepare("INSERT INTO journal_lines (id,entry_id,account_code,member_id,debit_minor,credit_minor,created_at) VALUES (?,?,?,?,?,?,?)")
            .bind(crypto.randomUUID(), profitEntry, "income:general", null, 0, returnMinor, createdAt),
        );
      }
      await db.batch(statements);
      await writeApprovedCashBalance(db, space.id);
    } else if (action === "updatePersonalAccount") {
      const parsed = z.object({
        accountId: z.string().min(1).max(120),
        name: z.string().trim().min(2).max(80),
        kind: z.enum(["bank", "cash", "wallet", "credit"]).default("bank"),
        opening: z.union([z.string(), z.number()]).optional(),
      }).safeParse(payload);
      if (!parsed.success) throw new ApiError(400, "INVALID_ACCOUNT");
      const account = await db.prepare("SELECT id,space_id FROM personal_accounts WHERE id=?").bind(parsed.data.accountId).first<{ id: string; space_id: string }>();
      if (!account) throw new ApiError(404, "ACCOUNT_NOT_FOUND");
      const space = await authorizeSpace(db, user, account.space_id, "transact", ["personal"]);
      let openingMinor = 0;
      try {
        if (parsed.data.opening !== undefined && parsed.data.opening !== "") {
          openingMinor = parsed.data.kind === "credit"
            ? parseMoneyToMinor(parsed.data.opening, space.currency)
            : parseNonNegativeMoneyToMinor(parsed.data.opening, space.currency);
        }
      } catch { throw new ApiError(400, "INVALID_AMOUNT"); }
      const createdAt = now();
      await db.batch([
        db.prepare("UPDATE personal_accounts SET name=?, kind=?, opening_minor=? WHERE id=?").bind(parsed.data.name, parsed.data.kind, openingMinor, account.id),
        prepareAudit(db, { userId: user.id, action: "personal.account_updated", entityType: "personal_account", entityId: account.id, metadata: { name: parsed.data.name }, createdAt }),
      ]);
      await rebuildSpaceBalance(db, [account.space_id]);
    } else if (action === "setPersonalAccountStatus") {
      const parsed = z.object({ accountId: z.string().min(1).max(120), status: z.enum(["active", "paused", "archived"]) }).safeParse(payload);
      if (!parsed.success) throw new ApiError(400, "INVALID_ACCOUNT");
      const account = await db.prepare("SELECT id,space_id FROM personal_accounts WHERE id=?").bind(parsed.data.accountId).first<{ id: string; space_id: string }>();
      if (!account) throw new ApiError(404, "ACCOUNT_NOT_FOUND");
      await authorizeSpace(db, user, account.space_id, "transact", ["personal"]);
      const createdAt = now();
      await db.batch([
        db.prepare("UPDATE personal_accounts SET status=? WHERE id=?").bind(parsed.data.status, account.id),
        prepareAudit(db, { userId: user.id, action: "personal.account_status", entityType: "personal_account", entityId: account.id, metadata: { status: parsed.data.status }, createdAt }),
      ]);
      await rebuildSpaceBalance(db, [account.space_id]);
    } else if (action === "deletePersonalAccount") {
      const parsed = z.object({ accountId: z.string().min(1).max(120) }).safeParse(payload);
      if (!parsed.success) throw new ApiError(400, "INVALID_ACCOUNT");
      const account = await db.prepare("SELECT id,space_id FROM personal_accounts WHERE id=?").bind(parsed.data.accountId).first<{ id: string; space_id: string }>();
      if (!account) throw new ApiError(404, "ACCOUNT_NOT_FOUND");
      await authorizeSpace(db, user, account.space_id, "transact", ["personal"]);
      const used = await db.prepare("SELECT id FROM transactions WHERE account_id=? AND status='approved' LIMIT 1").bind(account.id).first();
      if (used) throw new ApiError(409, "ACCOUNT_HAS_ACTIVITY");
      const createdAt = now();
      await db.batch([
        db.prepare("UPDATE personal_rules SET account_id=NULL WHERE account_id=?").bind(account.id),
        db.prepare("UPDATE personal_occurrences SET account_id=NULL WHERE account_id=? AND status='pending'").bind(account.id),
        db.prepare("DELETE FROM personal_accounts WHERE id=?").bind(account.id),
        prepareAudit(db, { userId: user.id, action: "personal.account_deleted", entityType: "personal_account", entityId: account.id, metadata: {}, createdAt }),
      ]);
      await rebuildSpaceBalance(db, [account.space_id]);
    } else if (action === "addPersonalRule") {
      const parsed = z.object({
        spaceId: z.string().min(1).max(120),
        accountId: optionalId,
        kind: z.enum(["income", "expense"]),
        name: z.string().trim().min(2).max(80),
        amountMode: z.enum(["fixed", "variable"]).default("fixed"),
        schedule: z.enum(["monthly", "once", "unscheduled"]).default("monthly"),
        amount: z.union([z.string(), z.number()]).optional(),
        dueDay: z.coerce.number().int().min(1).max(31).default(1),
        startsAt: z.string().min(8).max(40),
        endsAt: z.string().min(8).max(40).optional(),
        total: z.union([z.string(), z.number()]).optional(),
        durationMonths: z.coerce.number().int().min(0).max(360).optional(),
        category: z.string().trim().max(40).optional(),
      }).safeParse(payload);
      if (!parsed.success) throw new ApiError(400, "INVALID_RULE");
      const space = await authorizeSpace(db, user, parsed.data.spaceId, "transact", ["personal"]);
      let amountMinor = 0;
      let totalMinor = 0;
      try {
        if (parsed.data.amount !== undefined && parsed.data.amount !== "") amountMinor = parseMoneyToMinor(parsed.data.amount, space.currency);
        if (parsed.data.total !== undefined && parsed.data.total !== "") totalMinor = parseNonNegativeMoneyToMinor(parsed.data.total, space.currency);
      } catch { throw new ApiError(400, "INVALID_AMOUNT"); }
      const durationInput = parsed.data.durationMonths ?? 0;
      const resolved = resolveInstallmentAmounts({ amountMinor, totalMinor, durationMonths: durationInput });
      amountMinor = resolved.amountMinor;
      totalMinor = parsed.data.kind === "expense" && parsed.data.schedule === "monthly" ? resolved.totalMinor : totalMinor;
      const duration = parsed.data.kind === "expense" && parsed.data.schedule === "monthly" ? resolved.durationMonths : durationInput;
      if (parsed.data.schedule !== "unscheduled" && parsed.data.amountMode === "fixed" && amountMinor <= 0) throw new ApiError(400, "INVALID_AMOUNT");
      if (parsed.data.schedule === "unscheduled" && amountMinor <= 0) throw new ApiError(400, "INVALID_AMOUNT");
      const startsAt = parseStartDate(parsed.data.startsAt);
      let endsAt = parsed.data.schedule === "once" ? startsAt : (parsed.data.endsAt ? parseStartDate(parsed.data.endsAt) : null);
      if (!endsAt && duration > 0 && parsed.data.schedule === "monthly") endsAt = endsAtFromDuration(startsAt, duration);
      const dueDay = clampDueDay(parsed.data.dueDay);
      const category = normalizePersonalCategory(parsed.data.kind, parsed.data.category, parsed.data.name);
      const createdAt = now();
      const ruleId = crypto.randomUUID();
      await db.batch([
        db.prepare("INSERT INTO personal_rules (id,space_id,account_id,kind,name,amount_mode,schedule,amount_minor,due_day,starts_at,ends_at,total_minor,duration_months,paid_minor,status,created_at,category) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,0,'active',?,?)")
          .bind(ruleId, parsed.data.spaceId, parsed.data.accountId ?? null, parsed.data.kind, parsed.data.name, parsed.data.amountMode, parsed.data.schedule, amountMinor, dueDay, startsAt, endsAt, totalMinor, duration, createdAt, category),
        prepareAudit(db, { userId: user.id, action: "personal.rule_added", entityType: "personal_rule", entityId: ruleId, metadata: { name: parsed.data.name, kind: parsed.data.kind, category }, createdAt }),
      ]);
      await generatePersonalOccurrences(db, [parsed.data.spaceId]);
    } else if (action === "updatePersonalRule") {
      const parsed = z.object({
        ruleId: z.string().min(1).max(120),
        accountId: optionalId,
        name: z.string().trim().min(2).max(80),
        amountMode: z.enum(["fixed", "variable"]).default("fixed"),
        schedule: z.enum(["monthly", "once", "unscheduled"]).default("monthly"),
        amount: z.union([z.string(), z.number()]).optional(),
        dueDay: z.coerce.number().int().min(1).max(31).default(1),
        startsAt: z.string().min(8).max(40),
        endsAt: z.string().min(8).max(40).optional(),
        total: z.union([z.string(), z.number()]).optional(),
        durationMonths: z.coerce.number().int().min(0).max(360).optional(),
        category: z.string().trim().max(40).optional(),
      }).safeParse(payload);
      if (!parsed.success) throw new ApiError(400, "INVALID_RULE");
      const rule = await db.prepare("SELECT * FROM personal_rules WHERE id=?").bind(parsed.data.ruleId).first<PersonalRuleRow>();
      if (!rule) throw new ApiError(404, "RULE_NOT_FOUND");
      const space = await authorizeSpace(db, user, rule.space_id, "transact", ["personal"]);
      let amountMinor = 0;
      let totalMinor = 0;
      try {
        if (parsed.data.amount !== undefined && parsed.data.amount !== "") amountMinor = parseMoneyToMinor(parsed.data.amount, space.currency);
        if (parsed.data.total !== undefined && parsed.data.total !== "") totalMinor = parseNonNegativeMoneyToMinor(parsed.data.total, space.currency);
      } catch { throw new ApiError(400, "INVALID_AMOUNT"); }
      const durationInput = parsed.data.durationMonths ?? 0;
      const resolved = resolveInstallmentAmounts({ amountMinor, totalMinor, durationMonths: durationInput });
      amountMinor = resolved.amountMinor;
      totalMinor = rule.kind === "expense" && parsed.data.schedule === "monthly" ? resolved.totalMinor : totalMinor;
      const duration = rule.kind === "expense" && parsed.data.schedule === "monthly" ? resolved.durationMonths : durationInput;
      if (parsed.data.schedule !== "unscheduled" && parsed.data.amountMode === "fixed" && amountMinor <= 0) throw new ApiError(400, "INVALID_AMOUNT");
      if (parsed.data.schedule === "unscheduled" && amountMinor <= 0) throw new ApiError(400, "INVALID_AMOUNT");
      const startsAt = parseStartDate(parsed.data.startsAt);
      let endsAt = parsed.data.schedule === "once" ? startsAt : (parsed.data.endsAt ? parseStartDate(parsed.data.endsAt) : null);
      if (!endsAt && duration > 0 && parsed.data.schedule === "monthly") endsAt = endsAtFromDuration(startsAt, duration);
      const dueDay = clampDueDay(parsed.data.dueDay);
      const category = normalizePersonalCategory(rule.kind === "income" ? "income" : "expense", parsed.data.category ?? rule.category, parsed.data.name);
      const createdAt = now();
      await db.batch([
        db.prepare("UPDATE personal_rules SET account_id=?, name=?, amount_mode=?, schedule=?, amount_minor=?, due_day=?, starts_at=?, ends_at=?, total_minor=?, duration_months=?, category=? WHERE id=?")
          .bind(parsed.data.accountId ?? null, parsed.data.name, parsed.data.amountMode, parsed.data.schedule, amountMinor, dueDay, startsAt, endsAt, totalMinor, duration, category, rule.id),
        db.prepare("DELETE FROM personal_occurrences WHERE rule_id=? AND status='pending'").bind(rule.id),
        prepareAudit(db, { userId: user.id, action: "personal.rule_updated", entityType: "personal_rule", entityId: rule.id, metadata: { name: parsed.data.name }, createdAt }),
      ]);
      await generatePersonalOccurrences(db, [rule.space_id]);
    } else if (action === "setPersonalRuleStatus") {
      const parsed = z.object({ ruleId: z.string().min(1).max(120), status: z.enum(["active", "paused", "archived"]) }).safeParse(payload);
      if (!parsed.success) throw new ApiError(400, "INVALID_RULE");
      const rule = await db.prepare("SELECT id,space_id FROM personal_rules WHERE id=?").bind(parsed.data.ruleId).first<{ id: string; space_id: string }>();
      if (!rule) throw new ApiError(404, "RULE_NOT_FOUND");
      await authorizeSpace(db, user, rule.space_id, "transact", ["personal"]);
      const createdAt = now();
      await db.batch([
        db.prepare("UPDATE personal_rules SET status=? WHERE id=?").bind(parsed.data.status, rule.id),
        db.prepare("DELETE FROM personal_occurrences WHERE rule_id=? AND status='pending'").bind(rule.id),
        prepareAudit(db, { userId: user.id, action: "personal.rule_status", entityType: "personal_rule", entityId: rule.id, metadata: { status: parsed.data.status }, createdAt }),
      ]);
      if (parsed.data.status === "active") await generatePersonalOccurrences(db, [rule.space_id]);
    } else if (action === "deletePersonalRule") {
      const parsed = z.object({ ruleId: z.string().min(1).max(120) }).safeParse(payload);
      if (!parsed.success) throw new ApiError(400, "INVALID_RULE");
      const rule = await db.prepare("SELECT id,space_id FROM personal_rules WHERE id=?").bind(parsed.data.ruleId).first<{ id: string; space_id: string }>();
      if (!rule) throw new ApiError(404, "RULE_NOT_FOUND");
      await authorizeSpace(db, user, rule.space_id, "transact", ["personal"]);
      const createdAt = now();
      await db.batch([
        db.prepare("DELETE FROM personal_occurrences WHERE rule_id=? AND status='pending'").bind(rule.id),
        db.prepare("DELETE FROM personal_rules WHERE id=?").bind(rule.id),
        prepareAudit(db, { userId: user.id, action: "personal.rule_deleted", entityType: "personal_rule", entityId: rule.id, metadata: {}, createdAt }),
      ]);
    } else if (action === "confirmPersonalOccurrence") {
      const parsed = z.object({
        occurrenceId: z.string().min(1).max(120),
        amount: optionalAmount,
        accountId: optionalId,
      }).safeParse(payload);
      if (!parsed.success) throw new ApiError(400, "INVALID_OCCURRENCE");
      const occurrence = await db.prepare(`SELECT o.*, r.name AS rule_name, r.kind AS rule_kind, r.amount_mode, r.total_minor
        FROM personal_occurrences o JOIN personal_rules r ON r.id=o.rule_id WHERE o.id=?`)
        .bind(parsed.data.occurrenceId)
        .first<{ id: string; rule_id: string; space_id: string; account_id: string | null; period_key: string; expected_minor: number; status: string; rule_name: string; rule_kind: string; amount_mode: string; total_minor: number }>();
      if (!occurrence) throw new ApiError(404, "OCCURRENCE_NOT_FOUND");
      if (occurrence.status !== "pending") throw new ApiError(409, "OCCURRENCE_NOT_PENDING");
      const space = await authorizeSpace(db, user, occurrence.space_id, "transact", ["personal"]);
      await guardOwnerTransactionQuota(db, space.owner_user_id, 1);
      let amountMinor = Number(occurrence.expected_minor);
      try {
        if (parsed.data.amount !== undefined && parsed.data.amount !== "") amountMinor = parseMoneyToMinor(parsed.data.amount, space.currency);
      } catch { throw new ApiError(400, "INVALID_AMOUNT"); }
      if (occurrence.amount_mode === "variable" && (!parsed.data.amount || parsed.data.amount === "")) throw new ApiError(400, "VARIABLE_AMOUNT_REQUIRED");
      if (amountMinor <= 0) throw new ApiError(400, "INVALID_AMOUNT");
      const accountId = parsed.data.accountId || occurrence.account_id
        || (await db.prepare("SELECT id FROM personal_accounts WHERE space_id=? AND status='active' ORDER BY created_at LIMIT 1").bind(occurrence.space_id).first<{ id: string }>())?.id
        || null;
      const createdAt = now();
      const transactionId = crypto.randomUUID();
      const expectedMinor = Number(occurrence.expected_minor);
      const delta = amountMinor - expectedMinor;
      const deltaLabelAr = delta === 0 ? "مطابق" : delta > 0 ? `زيادة ${(delta / 1000).toFixed(3)}` : `نقص ${((-delta) / 1000).toFixed(3)}`;
      const deltaLabelEn = delta === 0 ? "matches" : delta > 0 ? `over ${(delta / 1000).toFixed(3)}` : `short ${((-delta) / 1000).toFixed(3)}`;
      const descriptionAr = `${occurrence.rule_name} · ${occurrence.period_key} · التزام ${(expectedMinor / 1000).toFixed(3)} · مدفوع ${(amountMinor / 1000).toFixed(3)} · ${deltaLabelAr}`;
      const descriptionEn = `${occurrence.rule_name} · ${occurrence.period_key} · due ${(expectedMinor / 1000).toFixed(3)} · paid ${(amountMinor / 1000).toFixed(3)} · ${deltaLabelEn}`;
      const kind = occurrence.rule_kind === "income" ? "income" : "expense";
      await db.batch([
        db.prepare("INSERT INTO transactions VALUES (?, ?, ?, NULL, ?, 'general', ?, ?, ?, 'approved', ?, ?)")
          .bind(transactionId, occurrence.space_id, user.id, kind, amountMinor, descriptionAr, descriptionEn, createdAt, createdAt),
        db.prepare("UPDATE transactions SET account_id=? WHERE id=?").bind(accountId, transactionId),
        db.prepare("UPDATE personal_occurrences SET status='posted', actual_minor=?, account_id=?, transaction_id=? WHERE id=? AND status='pending'")
          .bind(amountMinor, accountId, transactionId, occurrence.id),
        db.prepare("UPDATE personal_rules SET paid_minor = paid_minor + ? WHERE id=?").bind(kind === "expense" ? amountMinor : 0, occurrence.rule_id),
        prepareAudit(db, { userId: user.id, action: "personal.occurrence_posted", entityType: "transaction", entityId: transactionId, metadata: { occurrenceId: occurrence.id, amountMinor }, createdAt }),
      ]);
      await rebuildSpaceBalance(db, [occurrence.space_id]);
    } else if (action === "assignPersonalOccurrenceAccount") {
      const parsed = z.object({
        occurrenceId: z.string().min(1).max(120),
        accountId: z.string().min(1).max(120),
      }).safeParse(payload);
      if (!parsed.success) throw new ApiError(400, "INVALID_OCCURRENCE");
      const occurrence = await db.prepare("SELECT id,space_id,status FROM personal_occurrences WHERE id=?").bind(parsed.data.occurrenceId).first<{ id: string; space_id: string; status: string }>();
      if (!occurrence) throw new ApiError(404, "OCCURRENCE_NOT_FOUND");
      if (occurrence.status !== "pending") throw new ApiError(409, "OCCURRENCE_NOT_PENDING");
      await authorizeSpace(db, user, occurrence.space_id, "transact", ["personal"]);
      const account = await db.prepare("SELECT id FROM personal_accounts WHERE id=? AND space_id=? AND status='active'").bind(parsed.data.accountId, occurrence.space_id).first();
      if (!account) throw new ApiError(400, "INVALID_ACCOUNT");
      await db.prepare("UPDATE personal_occurrences SET account_id=? WHERE id=? AND status='pending'").bind(parsed.data.accountId, occurrence.id).run();
    } else if (action === "skipPersonalOccurrence") {
      const parsed = z.object({ occurrenceId: z.string().min(1).max(120) }).safeParse(payload);
      if (!parsed.success) throw new ApiError(400, "INVALID_OCCURRENCE");
      const occurrence = await db.prepare("SELECT id,space_id,status FROM personal_occurrences WHERE id=?").bind(parsed.data.occurrenceId).first<{ id: string; space_id: string; status: string }>();
      if (!occurrence) throw new ApiError(404, "OCCURRENCE_NOT_FOUND");
      if (occurrence.status !== "pending") throw new ApiError(409, "OCCURRENCE_NOT_PENDING");
      await authorizeSpace(db, user, occurrence.space_id, "transact", ["personal"]);
      await db.prepare("UPDATE personal_occurrences SET status='skipped' WHERE id=? AND status='pending'").bind(occurrence.id).run();
    } else if (action === "deferPersonalOccurrence") {
      const parsed = z.object({
        occurrenceId: z.string().min(1).max(120),
        deferUntil: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      }).safeParse(payload);
      if (!parsed.success) throw new ApiError(400, "INVALID_OCCURRENCE");
      const occurrence = await db.prepare("SELECT id,rule_id,space_id,period_key,status FROM personal_occurrences WHERE id=?")
        .bind(parsed.data.occurrenceId)
        .first<{ id: string; rule_id: string; space_id: string; period_key: string; status: string }>();
      if (!occurrence) throw new ApiError(404, "OCCURRENCE_NOT_FOUND");
      if (occurrence.status !== "pending") throw new ApiError(409, "OCCURRENCE_NOT_PENDING");
      await authorizeSpace(db, user, occurrence.space_id, "transact", ["personal"]);
      const dueAt = `${parsed.data.deferUntil}T12:00:00.000Z`;
      if (Number.isNaN(new Date(dueAt).getTime())) throw new ApiError(400, "INVALID_START_DATE");
      const targetKey = periodKeyFromDate(dueAt);
      const clash = await db.prepare("SELECT id FROM personal_occurrences WHERE rule_id=? AND period_key=? AND id<>?")
        .bind(occurrence.rule_id, targetKey, occurrence.id)
        .first<{ id: string }>();
      if (clash) {
        await db.prepare("UPDATE personal_occurrences SET due_at=? WHERE id=? AND status='pending'").bind(dueAt, occurrence.id).run();
      } else {
        await db.prepare("UPDATE personal_occurrences SET period_key=?, due_at=? WHERE id=? AND status='pending'").bind(targetKey, dueAt, occurrence.id).run();
      }
    } else if (action === "queuePersonalOccurrence") {
      const parsed = z.object({
        ruleId: z.string().min(1).max(120),
        periodKey: z.string().regex(/^\d{4}-\d{2}$/),
        amount: z.union([z.string(), z.number()]).optional(),
      }).safeParse(payload);
      if (!parsed.success) throw new ApiError(400, "INVALID_OCCURRENCE");
      const rule = await db.prepare("SELECT * FROM personal_rules WHERE id=?").bind(parsed.data.ruleId).first<PersonalRuleRow>();
      if (!rule) throw new ApiError(404, "RULE_NOT_FOUND");
      const space = await authorizeSpace(db, user, rule.space_id, "transact", ["personal"]);
      let amountMinor = Number(rule.amount_minor);
      try {
        if (parsed.data.amount !== undefined && parsed.data.amount !== "") amountMinor = parseMoneyToMinor(parsed.data.amount, space.currency);
      } catch { throw new ApiError(400, "INVALID_AMOUNT"); }
      if (amountMinor <= 0) throw new ApiError(400, "INVALID_AMOUNT");
      const createdAt = now();
      await db.prepare("INSERT OR IGNORE INTO personal_occurrences (id,rule_id,space_id,account_id,period_key,due_at,expected_minor,actual_minor,status,transaction_id,created_at) VALUES (?,?,?,?,?,?,?,NULL,'pending',NULL,?)")
        .bind(crypto.randomUUID(), rule.id, rule.space_id, rule.account_id, parsed.data.periodKey, dueAtForPeriod(parsed.data.periodKey, Number(rule.due_day) || 1), amountMinor, createdAt).run();
    } else if (action === "saveSpacePayoutAccount") {
      const parsed = z.object({
        spaceId: z.string().min(1).max(120),
        label: z.string().trim().min(2).max(80),
        accountNumber: z.string().trim().min(4).max(80),
        linkedMemberId: z.string().min(1).max(120).optional(),
      }).safeParse(payload);
      if (!parsed.success) throw new ApiError(400, "INVALID_PAYOUT_ACCOUNT");
      await authorizeSpace(db, user, parsed.data.spaceId, "members:write", ["household", "trip", "society", "group"]);
      if (parsed.data.linkedMemberId) {
        const linked = await db.prepare("SELECT id FROM members WHERE id=? AND space_id=? AND status='active'").bind(parsed.data.linkedMemberId, parsed.data.spaceId).first();
        if (!linked) throw new ApiError(400, "INVALID_MEMBER");
      }
      const createdAt = now();
      await db.prepare(`INSERT INTO space_payout_accounts (id,space_id,label,account_number,linked_member_id,created_at,updated_at) VALUES (?,?,?,?,?,?,?)
        ON CONFLICT(space_id) DO UPDATE SET label=excluded.label, account_number=excluded.account_number, linked_member_id=excluded.linked_member_id, updated_at=excluded.updated_at`)
        .bind(crypto.randomUUID(), parsed.data.spaceId, parsed.data.label, parsed.data.accountNumber, parsed.data.linkedMemberId ?? null, createdAt, createdAt).run();
    } else if (action === "addFamilyEvent") {
      const parsed = z.object({
        spaceId: z.string().min(1).max(120),
        title: z.string().trim().min(2).max(120),
        kind: z.enum(["outing", "treatment", "aid", "person_payment", "other"]).default("outing"),
        targetAt: z.string().min(8).max(40),
        expected: z.union([z.string(), z.number()]),
        notes: z.string().trim().max(400).optional(),
      }).safeParse(payload);
      if (!parsed.success) throw new ApiError(400, "INVALID_FAMILY_EVENT");
      const space = await authorizeSpace(db, user, parsed.data.spaceId, "transact", ["household"]);
      let expectedMinor: number;
      try { expectedMinor = parseMoneyToMinor(parsed.data.expected, space.currency); } catch { throw new ApiError(400, "INVALID_AMOUNT"); }
      const createdAt = now();
      await db.prepare("INSERT INTO family_events (id,space_id,title,kind,target_at,expected_minor,notes,status,created_at) VALUES (?,?,?,?,?,?,?,'planned',?)")
        .bind(crypto.randomUUID(), parsed.data.spaceId, parsed.data.title, parsed.data.kind, parseStartDate(parsed.data.targetAt), expectedMinor, parsed.data.notes ?? null, createdAt).run();
    } else if (action === "addMember") {
      const parsed = z.object({
        spaceId: z.string().min(1).max(120),
        displayName: z.string().trim().min(2).max(80),
        email: z.union([z.email().max(254), z.literal("")]).optional(),
        phone: z.string().trim().max(20).optional(),
        role: z.enum(["member", "treasurer", "manager", "supervisor", "auditor", "viewer"]).default("member"),
        monthlyContribution: z.preprocess(
          (value) => (value === "" || value === null || value === undefined ? undefined : value),
          z.union([z.string(), z.number()]).optional(),
        ),
        durationMonths: z.preprocess((value) => {
          if (value === "" || value === null || value === undefined) return undefined;
          const number = Number(value);
          return Number.isFinite(number) ? number : undefined;
        }, z.number().int().min(1).max(120).optional()),
      }).safeParse(payload);
      if (!parsed.success) throw new ApiError(400, "INVALID_MEMBER");
      if (parsed.data.phone && !isLikelyPhone(parsed.data.phone)) throw new ApiError(400, "INVALID_PHONE");
      await authorizeSpace(db, user, parsed.data.spaceId, "members:write", ["household", "trip", "society", "group"]);
      const { getActivePlanEntitlements } = await import("../../../services/admin/billing-service");
      const entitlements = await getActivePlanEntitlements(db, user.id);
      const platformRole = await db.prepare("SELECT role FROM platform_roles WHERE user_id=?").bind(user.id).first<{ role: string }>();
      const isPlatformAdmin = ["super_admin", "admin"].includes(platformRole?.role ?? "");
      const count = await db.prepare("SELECT COUNT(*) AS count FROM members WHERE space_id=? AND status='active'").bind(parsed.data.spaceId).first<{ count: number }>();
      const memberLimit = isPlatformAdmin ? Math.max(entitlements.memberLimit, 200) : entitlements.memberLimit;
      if (Number(count?.count ?? 0) >= memberLimit) throw new ApiError(403, "PLAN_MEMBER_LIMIT");
      const phone = parsed.data.phone?.trim() ? toWhatsAppNumber(parsed.data.phone) || parsed.data.phone.trim() : null;
      const { findSpaceMemberContactConflict, throwMemberContactConflict } = await import("../../../lib/member-contact-unique");
      const contactConflict = await findSpaceMemberContactConflict(db, parsed.data.spaceId, {
        email: parsed.data.email || null,
        phone,
        displayName: parsed.data.displayName,
      });
      if (contactConflict) throwMemberContactConflict(contactConflict);
      const space = await db.prepare("SELECT currency FROM spaces WHERE id=?").bind(parsed.data.spaceId).first<{ currency: string }>();
      const currency = space?.currency ?? "OMR";
      const contribution = await db.prepare("SELECT amount_minor,duration_months,starts_at FROM contribution_plans WHERE space_id=? LIMIT 1").bind(parsed.data.spaceId).first<{ amount_minor: number; duration_months: number; starts_at: string }>();
      let monthlyMinor = Number(contribution?.amount_minor ?? 0);
      if (parsed.data.monthlyContribution !== undefined && parsed.data.monthlyContribution !== "") {
        try { monthlyMinor = parseNonNegativeMoneyToMinor(parsed.data.monthlyContribution, currency); } catch { throw new ApiError(400, "INVALID_AMOUNT"); }
      }
      const durationMonths = parsed.data.durationMonths ?? Number(contribution?.duration_months ?? 12);
      const memberId = crypto.randomUUID(); const createdAt = now();
      const dueMinor = multiplyMinor(monthlyMinor, durationMonths);
      const planForMember = { amount_minor: monthlyMinor, duration_months: durationMonths, starts_at: contribution?.starts_at || createdAt };
      await db.batch([
        db.prepare("INSERT INTO members (id,space_id,user_id,display_name,email,phone,role,status,due_minor,paid_minor,extra_minor,avatar,joined_at) VALUES (?,?,NULL,?,?,?,?,'active',?,0,0,'#0f766e',?)").bind(memberId, parsed.data.spaceId, parsed.data.displayName, parsed.data.email || null, phone, parsed.data.role, dueMinor, createdAt),
        ...await installmentInsertStatements(db, { id: memberId, space_id: parsed.data.spaceId, paid_minor: 0 }, planForMember, createdAt),
        prepareAudit(db, { userId: user.id, action: "member.created", entityType: "member", entityId: memberId, metadata: { spaceId: parsed.data.spaceId, role: parsed.data.role, durationMonths, monthlyMinor }, createdAt }),
        db.prepare(`UPDATE spaces SET goal_minor = COALESCE((SELECT SUM(due_minor) FROM members WHERE space_id=? AND status='active'), 0) WHERE id=?`).bind(parsed.data.spaceId, parsed.data.spaceId),
      ]);
      await upsertSavedContact(db, user.id, { displayName: parsed.data.displayName, email: parsed.data.email || null, phone }, createdAt);
      let inviteDelivery: string | null = null;
      if (parsed.data.email) {
        try {
          const { sendSpaceMemberInvite } = await import("../../../lib/member-invite");
          const invite = await sendSpaceMemberInvite({
            db,
            spaceId: parsed.data.spaceId,
            email: parsed.data.email,
            phone,
            role: parsed.data.role,
            inviterUserId: user.id,
            inviterDisplayName: user.displayName,
            origin: appOrigin(request),
            flush: false,
            via: "dashboard.addMember",
          });
          inviteDelivery = invite.delivery;
        } catch {
          inviteDelivery = "failed";
        }
      }
      await completeIdempotency(db, user.id, idempotencyKey, { ok: true, memberId, inviteDelivery });
      claimRef.current = null;
      return Response.json({ ok: true, memberId, inviteDelivery }, { headers: { "Cache-Control": "no-store" } });
    } else if (action === "resendMemberInvite") {
      const parsed = z.object({ memberId: z.string().min(1).max(120) }).safeParse(payload);
      if (!parsed.success) throw new ApiError(400, "INVALID_MEMBER");
      const member = await db.prepare("SELECT id,space_id,user_id,email FROM members WHERE id=? LIMIT 1")
        .bind(parsed.data.memberId)
        .first<{ id: string; space_id: string; user_id: string | null; email: string | null }>();
      if (!member) throw new ApiError(404, "MEMBER_NOT_FOUND");
      await authorizeSpace(db, user, member.space_id, "members:write", ["household", "trip", "society", "group"]);
      try {
        const { resendSpaceMemberInvite } = await import("../../../lib/member-invite");
        const invite = await resendSpaceMemberInvite({
          db,
          memberId: member.id,
          inviterUserId: user.id,
          inviterDisplayName: user.displayName,
          origin: appOrigin(request),
        });
        const body = {
          ok: true,
          delivery: invite.delivery,
          channels: invite.channels,
          email: invite.email,
          expiresAt: invite.expiresAt,
        };
        await completeIdempotency(db, user.id, idempotencyKey, body);
        claimRef.current = null;
        return Response.json(body, { headers: { "Cache-Control": "no-store" } });
      } catch (error) {
        if (error instanceof ApiError && error.code === "INVITE_RESEND_COOLDOWN") {
          const { inviteResendNextEligibleAt } = await import("../../../lib/member-invite");
          const nextEligibleAt = member.email
            ? await inviteResendNextEligibleAt(db, member.space_id, member.email)
            : null;
          return Response.json({ error: "INVITE_RESEND_COOLDOWN", nextEligibleAt }, { status: 429 });
        }
        throw error;
      }
    } else if (action === "acceptPendingInvite") {
      const parsed = z.object({ inviteId: z.string().min(8).max(80) }).safeParse(payload);
      if (!parsed.success) throw new ApiError(400, "INVALID_INVITATION");
      const { acceptPendingInviteForUser } = await import("../../../lib/pending-invites");
      const accepted = await acceptPendingInviteForUser({
        db,
        userId: user.id,
        userEmail: user.email,
        displayName: user.displayName,
        inviteId: parsed.data.inviteId,
      });
      const body = { ok: true, spaceId: accepted.spaceId, inviteId: accepted.inviteId };
      await completeIdempotency(db, user.id, idempotencyKey, body);
      claimRef.current = null;
      return Response.json(body, { headers: { "Cache-Control": "no-store" } });
    } else if (action === "archiveMember" || action === "removeMember") {
      const parsed = z.object({
        memberId: z.string().min(1).max(120),
        mode: z.enum(["auto", "archive", "remove"]).optional(),
      }).safeParse(payload);
      if (!parsed.success) throw new ApiError(400, "INVALID_MEMBER");
      const member = await db.prepare("SELECT id,space_id FROM members WHERE id=? LIMIT 1")
        .bind(parsed.data.memberId)
        .first<{ id: string; space_id: string }>();
      if (!member) throw new ApiError(404, "MEMBER_NOT_FOUND");
      const space = await authorizeSpace(db, user, member.space_id, "members:write", ["household", "trip", "society", "group"]);
      const { archiveOrRemoveSpaceMember } = await import("../../../lib/member-lifecycle");
      const prefer = parsed.data.mode
        ?? (action === "removeMember" ? "remove" : "archive");
      const result = await archiveOrRemoveSpaceMember({
        db,
        actorUserId: user.id,
        space: { id: space.id, owner_user_id: space.owner_user_id },
        memberId: member.id,
        prefer,
      });
      const body = { ok: true, ...result };
      await completeIdempotency(db, user.id, idempotencyKey, body);
      claimRef.current = null;
      return Response.json(body, { headers: { "Cache-Control": "no-store" } });
    } else if (action === "restoreMember") {
      const parsed = z.object({ memberId: z.string().min(1).max(120) }).safeParse(payload);
      if (!parsed.success) throw new ApiError(400, "INVALID_MEMBER");
      const member = await db.prepare("SELECT id,space_id FROM members WHERE id=? LIMIT 1")
        .bind(parsed.data.memberId)
        .first<{ id: string; space_id: string }>();
      if (!member) throw new ApiError(404, "MEMBER_NOT_FOUND");
      await authorizeSpace(db, user, member.space_id, "members:write", ["household", "trip", "society", "group"]);
      const { restoreArchivedMember } = await import("../../../lib/member-lifecycle");
      const result = await restoreArchivedMember({
        db,
        actorUserId: user.id,
        spaceId: member.space_id,
        memberId: member.id,
      });
      const body = { ok: true, ...result };
      await completeIdempotency(db, user.id, idempotencyKey, body);
      claimRef.current = null;
      return Response.json(body, { headers: { "Cache-Control": "no-store" } });
    } else if (action === "mergeMemberDuplicates") {
      const parsed = z.object({
        spaceId: z.string().min(1).max(120).optional(),
        keeperId: z.string().min(1).max(120).optional(),
        duplicateIds: z.array(z.string().min(1).max(120)).max(20).optional(),
        mergeAll: z.boolean().optional(),
        force: z.boolean().optional(),
      }).safeParse(payload);
      if (!parsed.success) throw new ApiError(400, "INVALID_MERGE");
      const { findDuplicateClusters, mergeDuplicateCluster } = await import("../../../lib/member-duplicates");
      const jobs: Array<{ spaceId: string; keeperId: string; duplicateIds: string[] }> = [];
      if (parsed.data.mergeAll) {
        const memberRows = await db.prepare(
          `SELECT m.id,m.space_id,m.user_id,m.display_name,m.email,m.phone,m.role,m.status,m.due_minor,m.paid_minor,m.extra_minor,COALESCE(m.addon_minor,0) AS addon_minor,m.joined_at
           FROM members m JOIN spaces s ON s.id=m.space_id
           WHERE m.status='active' AND s.type IN ('household','trip','society','group')
             AND (s.owner_user_id=? OR EXISTS (SELECT 1 FROM members x WHERE x.space_id=s.id AND x.user_id=? AND x.status='active'))`,
        ).bind(user.id, user.id).all();
        const clusters = findDuplicateClusters((memberRows.results ?? []) as Parameters<typeof findDuplicateClusters>[0]);
        for (const cluster of clusters) {
          if (cluster.blockedReason) continue;
          jobs.push({
            spaceId: cluster.spaceId,
            keeperId: cluster.keeperId,
            duplicateIds: cluster.members.map((item) => item.id).filter((id) => id !== cluster.keeperId),
          });
        }
      } else if (parsed.data.spaceId && parsed.data.keeperId && parsed.data.duplicateIds?.length) {
        jobs.push({
          spaceId: parsed.data.spaceId,
          keeperId: parsed.data.keeperId,
          duplicateIds: parsed.data.duplicateIds,
        });
      } else {
        throw new ApiError(400, "INVALID_MERGE");
      }
      if (!jobs.length) throw new ApiError(409, "NOTHING_TO_MERGE");
      const merged: Array<{ keeperId: string; mergedIds: string[]; extraCount: number }> = [];
      const skipped: Array<{ spaceId: string; keeperId: string; error: string }> = [];
      for (const job of jobs) {
        try {
          await authorizeSpace(db, user, job.spaceId, "members:write", ["household", "trip", "society", "group"]);
          merged.push(await mergeDuplicateCluster({
            db,
            actorUserId: user.id,
            spaceId: job.spaceId,
            keeperId: job.keeperId,
            duplicateIds: job.duplicateIds,
            requirePhoneMatch: parsed.data.force ? false : undefined,
          }));
        } catch (error) {
          skipped.push({
            spaceId: job.spaceId,
            keeperId: job.keeperId,
            error: error instanceof ApiError ? error.code : "MERGE_FAILED",
          });
        }
      }
      if (!merged.length) {
        throw new ApiError(409, skipped[0]?.error === "MERGE_CONFLICT_ACCOUNTS" ? "MERGE_CONFLICT_ACCOUNTS" : "NOTHING_TO_MERGE");
      }
      const body = { ok: true, mergedCount: merged.reduce((sum, item) => sum + item.extraCount, 0), clusterCount: merged.length, skipped };
      await completeIdempotency(db, user.id, idempotencyKey, body);
      claimRef.current = null;
      return Response.json(body, { headers: { "Cache-Control": "no-store" } });
    } else if (action === "unifyMemberPerson") {
      const parsed = z.object({
        keeperMemberId: z.string().min(1).max(120),
        otherMemberId: z.string().min(1).max(120),
      }).safeParse(payload);
      if (!parsed.success) throw new ApiError(400, "INVALID_MERGE");
      if (parsed.data.keeperMemberId === parsed.data.otherMemberId) throw new ApiError(400, "NOTHING_TO_MERGE");
      const keeper = await db.prepare("SELECT id,space_id,user_id,display_name,email,phone,role,status FROM members WHERE id=?")
        .bind(parsed.data.keeperMemberId)
        .first<{ id: string; space_id: string; user_id: string | null; display_name: string; email: string | null; phone: string | null; role: string; status: string }>();
      const other = await db.prepare("SELECT id,space_id,user_id,display_name,email,phone,role,status FROM members WHERE id=?")
        .bind(parsed.data.otherMemberId)
        .first<{ id: string; space_id: string; user_id: string | null; display_name: string; email: string | null; phone: string | null; role: string; status: string }>();
      if (!keeper || !other) throw new ApiError(404, "MEMBER_NOT_FOUND");
      await authorizeSpace(db, user, keeper.space_id, "members:write", ["household", "trip", "society", "group"]);
      await authorizeSpace(db, user, other.space_id, "members:write", ["household", "trip", "society", "group"]);
      if (keeper.space_id === other.space_id) {
        const { mergeDuplicateCluster } = await import("../../../lib/member-duplicates");
        const merged = await mergeDuplicateCluster({
          db,
          actorUserId: user.id,
          spaceId: keeper.space_id,
          keeperId: keeper.id,
          duplicateIds: [other.id],
          requirePhoneMatch: false,
        });
        const body = { ok: true, mode: "merged", mergedCount: merged.extraCount, clusterCount: 1 };
        await completeIdempotency(db, user.id, idempotencyKey, body);
        claimRef.current = null;
        return Response.json(body, { headers: { "Cache-Control": "no-store" } });
      }
      const phone = keeper.phone?.trim() ? (toWhatsAppNumber(keeper.phone) || keeper.phone.trim()) : null;
      if (!phone) throw new ApiError(400, "INVALID_PHONE");
      const { findSpaceMemberContactConflict, throwMemberContactConflict } = await import("../../../lib/member-contact-unique");
      const conflict = await findSpaceMemberContactConflict(db, other.space_id, {
        phone,
        excludeMemberId: other.id,
      });
      if (conflict) throwMemberContactConflict(conflict);
      await db.prepare("UPDATE members SET phone=? WHERE id=? AND space_id=?").bind(phone, other.id, other.space_id).run();
      await prepareAudit(db, {
        userId: user.id,
        action: "member.person_unified",
        entityType: "member",
        entityId: keeper.id,
        metadata: { keeperId: keeper.id, otherId: other.id, otherSpaceId: other.space_id, phone },
        createdAt: new Date().toISOString(),
      }).run();
      const body = { ok: true, mode: "linked", mergedCount: 0, clusterCount: 1 };
      await completeIdempotency(db, user.id, idempotencyKey, body);
      claimRef.current = null;
      return Response.json(body, { headers: { "Cache-Control": "no-store" } });
    } else if (action === "importSavedContacts") {
      const parsed = z.object({
        contacts: z.array(z.object({
          displayName: z.string().trim().min(1).max(80),
          email: z.string().trim().max(254).optional(),
          phone: z.string().trim().max(40).optional(),
        })).min(1).max(200),
      }).safeParse(payload);
      if (!parsed.success) throw new ApiError(400, "INVALID_CONTACTS");
      const createdAt = now();
      let imported = 0;
      for (const contact of parsed.data.contacts) {
        const emailRaw = String(contact.email ?? "").trim().toLowerCase();
        const email = emailRaw.includes("@") ? emailRaw : null;
        const phone = contact.phone?.trim() ? (toWhatsAppNumber(contact.phone) || contact.phone.trim()) : null;
        if (!email && !phone) continue;
        await upsertSavedContact(db, user.id, {
          displayName: contact.displayName,
          email,
          phone,
        }, createdAt);
        imported += 1;
      }
      const saved = await db.prepare("SELECT id,display_name,email,phone FROM saved_contacts WHERE owner_user_id=? ORDER BY display_name")
        .bind(user.id).all();
      const body = { ok: true, imported, contacts: saved.results ?? [] };
      await completeIdempotency(db, user.id, idempotencyKey, body);
      claimRef.current = null;
      return Response.json(body, { headers: { "Cache-Control": "no-store" } });
    } else if (action === "importGoogleContacts") {
      const parsed = z.object({
        accessToken: z.string().trim().min(20).max(4096),
      }).safeParse(payload);
      if (!parsed.success) throw new ApiError(400, "GOOGLE_CONTACTS_DENIED");
      const { fetchGooglePeopleContacts } = await import("../../../lib/google-contacts");
      const contacts = await fetchGooglePeopleContacts(parsed.data.accessToken);
      const createdAt = now();
      let imported = 0;
      for (const contact of contacts) {
        const emailRaw = String(contact.email ?? "").trim().toLowerCase();
        const email = emailRaw.includes("@") ? emailRaw : null;
        const phone = contact.phone?.trim() ? (toWhatsAppNumber(contact.phone) || contact.phone.trim()) : null;
        const displayName = contact.displayName.trim().slice(0, 80);
        if (!displayName || (!email && !phone)) continue;
        await upsertSavedContact(db, user.id, { displayName, email, phone }, createdAt);
        imported += 1;
        if (imported >= 500) break;
      }
      const saved = await db.prepare("SELECT id,display_name,email,phone FROM saved_contacts WHERE owner_user_id=? ORDER BY display_name")
        .bind(user.id).all();
      const body = { ok: true, imported, contacts: saved.results ?? [] };
      await completeIdempotency(db, user.id, idempotencyKey, body);
      claimRef.current = null;
      return Response.json(body, { headers: { "Cache-Control": "no-store" } });
    } else if (action === "updateMemberContact") {
      const parsed = z.object({
        memberId: z.string().min(1).max(120),
        displayName: z.string().trim().min(2).max(80).optional(),
        email: z.union([z.email().max(254), z.literal("")]).optional(),
        phone: z.string().trim().max(20).optional(),
        duesExempt: z.boolean().optional(),
        syncLinked: z.boolean().optional(),
      }).safeParse(payload);
      if (!parsed.success) throw new ApiError(400, "INVALID_MEMBER");
      let nextPhone: string | null;
      try {
        nextPhone = parsed.data.phone === undefined
          ? null
          : normalizeOptionalMemberPhone(parsed.data.phone);
      } catch {
        throw new ApiError(400, "INVALID_PHONE");
      }
      const member = await db.prepare(
        "SELECT id,space_id,display_name,email,phone,role,status,COALESCE(dues_exempt,0) AS dues_exempt,due_minor,paid_minor FROM members WHERE id=?",
      ).bind(parsed.data.memberId)
        .first<{
          id: string; space_id: string; display_name: string; email: string | null; phone: string | null;
          role: string; status: string; dues_exempt: number; due_minor: number; paid_minor: number;
        }>();
      if (!member) throw new ApiError(404, "MEMBER_NOT_FOUND");
      await authorizeSpace(db, user, member.space_id, "members:write", ["household", "trip", "society", "group"]);
      const nextName = parsed.data.displayName?.trim() || member.display_name;
      const nextEmail = parsed.data.email === undefined ? member.email : (parsed.data.email.trim() || null);
      if (parsed.data.phone === undefined) {
        try {
          nextPhone = normalizeOptionalMemberPhone(member.phone);
        } catch {
          nextPhone = null;
        }
      }
      const nextDuesExempt = parsed.data.duesExempt === undefined
        ? Number(member.dues_exempt) === 1 || isExternalLedgerMemberName(nextName)
        : parsed.data.duesExempt;
      const createdAt = now();
      const targetIds = new Set<string>([member.id]);
      if (parsed.data.syncLinked !== false) {
        const siblings = await db.prepare(
          "SELECT id,space_id,display_name,email,phone FROM members WHERE status='active' AND id<>?",
        ).bind(member.id).all<{ id: string; space_id: string; display_name: string; email: string | null; phone: string | null }>();
        const seedKey = (() => {
          const phone = String(member.phone ?? "").replace(/\D/g, "");
          const email = String(member.email ?? "").trim().toLowerCase();
          if (phone.length >= 7) return `p:${phone}`;
          if (email) return `e:${email}`;
          return `n:${member.display_name.trim().toLowerCase()}`;
        })();
        for (const row of siblings.results ?? []) {
          const phone = String(row.phone ?? "").replace(/\D/g, "");
          const email = String(row.email ?? "").trim().toLowerCase();
          const key = phone.length >= 7 ? `p:${phone}` : email ? `e:${email}` : `n:${row.display_name.trim().toLowerCase()}`;
          if (key !== seedKey) continue;
          try {
            await authorizeSpace(db, user, row.space_id, "members:write", ["household", "trip", "society", "group"]);
            targetIds.add(row.id);
          } catch {
            /* skip spaces without write access */
          }
        }
      }
      const { findSpaceMemberContactConflict, throwMemberContactConflict } = await import("../../../lib/member-contact-unique");
      const targets = await db.prepare(
        `SELECT id, space_id FROM members WHERE id IN (${[...targetIds].map(() => "?").join(",")})`,
      ).bind(...targetIds).all<{ id: string; space_id: string }>();
      for (const row of targets.results ?? []) {
        const contactConflict = await findSpaceMemberContactConflict(db, row.space_id, {
          email: nextEmail,
          phone: nextPhone,
          displayName: nextName,
          excludeMemberId: row.id,
        });
        if (contactConflict) throwMemberContactConflict(contactConflict);
      }
      const statements = [...targetIds].map((id) =>
        db.prepare("UPDATE members SET display_name=?, email=?, phone=?, dues_exempt=? WHERE id=?")
          .bind(nextName, nextEmail, nextPhone, nextDuesExempt ? 1 : 0, id),
      );
      if (nextDuesExempt) {
        for (const id of targetIds) {
          statements.push(db.prepare("UPDATE members SET due_minor=0 WHERE id=?").bind(id));
          statements.push(db.prepare("DELETE FROM member_installments WHERE member_id=?").bind(id));
        }
        statements.push(
          db.prepare(`UPDATE spaces SET goal_minor = COALESCE((SELECT SUM(due_minor) FROM members WHERE space_id=? AND status='active'), 0) WHERE id=?`)
            .bind(member.space_id, member.space_id),
        );
      } else if (Number(member.dues_exempt) === 1 && !nextDuesExempt) {
        const plan = await db.prepare(
          "SELECT amount_minor, duration_months, starts_at FROM contribution_plans WHERE space_id=? ORDER BY starts_at LIMIT 1",
        ).bind(member.space_id).first<{ amount_minor: number; duration_months: number; starts_at: string }>();
        if (plan && Number(plan.amount_minor) > 0) {
          const duration = Number(plan.duration_months) || 12;
          const dueMinor = Number(plan.amount_minor) * duration;
          for (const id of targetIds) {
            const paidRow = await db.prepare("SELECT paid_minor FROM members WHERE id=?").bind(id).first<{ paid_minor: number }>();
            const paid = Number(paidRow?.paid_minor ?? 0);
            statements.push(db.prepare("UPDATE members SET due_minor=? WHERE id=?").bind(Math.max(dueMinor, paid), id));
            statements.push(db.prepare("DELETE FROM member_installments WHERE member_id=?").bind(id));
            const schedule = buildInstallmentSchedule({
              memberId: id,
              spaceId: member.space_id,
              startAt: plan.starts_at || createdAt,
              durationMonths: duration,
              amountMinor: Number(plan.amount_minor),
              paidMinor: paid,
            });
            for (const row of schedule.rows) {
              statements.push(
                db.prepare("INSERT INTO member_installments (id,member_id,space_id,period_index,period_key,due_at,amount_minor,paid_minor,status,created_at) VALUES (?,?,?,?,?,?,?,?,?,?)")
                  .bind(row.id, id, member.space_id, row.period_index, row.period_key, row.due_at, row.amount_minor, row.paid_minor, row.status, createdAt),
              );
            }
          }
          statements.push(
            db.prepare(`UPDATE spaces SET goal_minor = COALESCE((SELECT SUM(due_minor) FROM members WHERE space_id=? AND status='active'), 0) WHERE id=?`)
              .bind(member.space_id, member.space_id),
          );
        }
      }
      statements.push(prepareAudit(db, {
        userId: user.id,
        action: "member.contact_updated",
        entityType: "member",
        entityId: member.id,
        metadata: {
          spaceId: member.space_id,
          email: nextEmail,
          phone: nextPhone,
          duesExempt: nextDuesExempt,
          synced: [...targetIds],
        },
        createdAt,
      }));
      await db.batch(statements);
      await upsertSavedContact(db, user.id, { displayName: nextName, email: nextEmail, phone: nextPhone }, createdAt);
      const previousEmail = String(member.email ?? "").trim().toLowerCase();
      const freshEmail = String(nextEmail ?? "").trim().toLowerCase();
      if (freshEmail && freshEmail !== previousEmail) {
        try {
          const { sendSpaceMemberInvite } = await import("../../../lib/member-invite");
          await sendSpaceMemberInvite({
            db,
            spaceId: member.space_id,
            email: freshEmail,
            phone: nextPhone,
            role: (["member", "treasurer", "manager", "auditor", "viewer"].includes(member.role) ? member.role : "member") as "member" | "treasurer" | "manager" | "auditor" | "viewer",
            inviterUserId: user.id,
            inviterDisplayName: user.displayName,
            origin: appOrigin(request),
            flush: false,
            via: "dashboard.updateMemberContact",
          });
        } catch { /* invite is best-effort when contact email is added */ }
      }
    } else if (action === "addTransaction") {
      const parsed = z.object({ spaceId: z.string().min(1).max(120), kind: z.enum(["expense", "income", "contribution", "reimbursement"]), allocation: z.enum(["general", "mandatory", "personal_reserve"]), description: z.string().trim().min(2).max(300), amount: z.union([z.string(),z.number()]), memberId: z.string().max(120).optional(), accountId: z.string().max(120).optional(), selectedIds: z.array(z.string().min(1).max(160)).max(120).optional(), occurredAt: z.iso.datetime().optional() }).safeParse(payload);
      if (!parsed.success) throw new ApiError(400, "INVALID_TRANSACTION");
      const { spaceId, allocation, description } = parsed.data;
      let kind = parsed.data.kind;
      const { assertSpaceTxnAction } = await import("../../../lib/space-role-permissions-server");
      const { space } = await assertSpaceTxnAction(db, user, spaceId, "add");
      const memberId = parsed.data.memberId ?? null;
      await guardOwnerTransactionQuota(db, space.owner_user_id, 2);
      await assertPeriodWritable(db, spaceId, parsed.data.occurredAt ?? now());
      // Group payments linked to a member count as contributions toward dues (not plain income).
      if (memberId && kind === "income" && ["household", "trip", "society", "group"].includes(space.type)) {
        kind = "contribution";
      }
      if (kind === "contribution" && !memberId && ["household", "trip", "society", "group"].includes(space.type)) {
        throw new ApiError(400, "MEMBER_REQUIRED");
      }
      let amountMinor: number; try { amountMinor = parseMoneyToMinor(parsed.data.amount, space.currency); } catch { throw new ApiError(400, "INVALID_AMOUNT"); }
      const member = memberId ? await db.prepare("SELECT id,space_id,extra_minor,due_minor,paid_minor FROM members WHERE id=? AND space_id=? AND status='active'").bind(memberId, spaceId).first<{ id: string; space_id: string; extra_minor: number; due_minor: number; paid_minor: number }>() : null;
      if (memberId && !member) throw new ApiError(400, "INVALID_MEMBER");
      if (allocation === "personal_reserve" && (!memberId || !["contribution", "reimbursement"].includes(kind))) throw new ApiError(400, "INVALID_RESERVE_OPERATION");
      if (allocation === "personal_reserve" && kind === "reimbursement" && Number(member?.extra_minor ?? 0) < amountMinor) throw new ApiError(409, "INSUFFICIENT_PERSONAL_RESERVE");
      // Member income/contribution on group wallets: apply to outstanding dues first; surplus = advance.
      if (
        member
        && kind === "contribution"
        && allocation !== "personal_reserve"
        && ["household", "trip", "society", "group"].includes(space.type)
      ) {
        const remainingDueMinor = Math.max(0, Number(member.due_minor) - Number(member.paid_minor));
        const plan = await db.prepare("SELECT amount_minor,duration_months,starts_at FROM contribution_plans WHERE space_id=? ORDER BY starts_at LIMIT 1")
          .bind(spaceId)
          .first<{ amount_minor: number; duration_months: number; starts_at: string }>();
        const monthlyPlanMinor = Number(plan?.amount_minor ?? remainingDueMinor);
        let split;
        try {
          split = splitContributionPayment(amountMinor, monthlyPlanMinor, {
            remainingDueMinor,
            extraPolicy: "advance_credit",
          });
        } catch {
          throw new ApiError(400, "INVALID_CONTRIBUTION_SPLIT");
        }
        const createdAt = now();
        const occurredAt = parsed.data.occurredAt ?? createdAt;
        const statements: D1PreparedStatement[] = [];
        if (split.mandatoryMinor > 0) {
          const installmentWork = await paymentInstallmentStatements(db, member, plan, split.mandatoryMinor, createdAt, parsed.data.selectedIds);
          statements.push(...installmentWork.statements);
          const transactionId = crypto.randomUUID();
          const entryId = crypto.randomUUID();
          const lineDescription = `${description} · سداد مطالبة`;
          statements.push(
            db.prepare("INSERT INTO transactions VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'approved', ?, ?)")
              .bind(transactionId, spaceId, user.id, memberId, "contribution", "mandatory", split.mandatoryMinor, lineDescription, lineDescription, occurredAt, createdAt),
            db.prepare("UPDATE spaces SET balance_minor = balance_minor + ? WHERE id = ?").bind(split.mandatoryMinor, spaceId),
            db.prepare("UPDATE members SET paid_minor = paid_minor + ? WHERE id = ? AND space_id = ?").bind(split.mandatoryMinor, memberId, spaceId),
            db.prepare("INSERT INTO journal_entries (id,space_id,transaction_id,created_by,description,status,occurred_at,created_at) VALUES (?,?,?,?,?,'posted',?,?)")
              .bind(entryId, spaceId, transactionId, user.id, lineDescription, occurredAt, createdAt),
            db.prepare("INSERT INTO journal_lines (id,entry_id,account_code,member_id,debit_minor,credit_minor,created_at) VALUES (?,?,?,?,?,?,?)")
              .bind(crypto.randomUUID(), entryId, "asset:cash", memberId, split.mandatoryMinor, 0, createdAt),
            db.prepare("INSERT INTO journal_lines (id,entry_id,account_code,member_id,debit_minor,credit_minor,created_at) VALUES (?,?,?,?,?,?,?)")
              .bind(crypto.randomUUID(), entryId, "income:contribution", memberId, 0, split.mandatoryMinor, createdAt),
          );
        }
        if (split.surplusMinor > 0) {
          const transactionId = crypto.randomUUID();
          const entryId = crypto.randomUUID();
          const lineDescription = `${description} · مقدّم`;
          statements.push(
            db.prepare("INSERT INTO transactions VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'approved', ?, ?)")
              .bind(transactionId, spaceId, user.id, memberId, "contribution", "advance", split.surplusMinor, lineDescription, lineDescription, occurredAt, createdAt),
            db.prepare("UPDATE spaces SET balance_minor = balance_minor + ? WHERE id = ?").bind(split.surplusMinor, spaceId),
            db.prepare("UPDATE members SET paid_minor = paid_minor + ? WHERE id = ? AND space_id = ?").bind(split.surplusMinor, memberId, spaceId),
            db.prepare("INSERT INTO journal_entries (id,space_id,transaction_id,created_by,description,status,occurred_at,created_at) VALUES (?,?,?,?,?,'posted',?,?)")
              .bind(entryId, spaceId, transactionId, user.id, lineDescription, occurredAt, createdAt),
            db.prepare("INSERT INTO journal_lines (id,entry_id,account_code,member_id,debit_minor,credit_minor,created_at) VALUES (?,?,?,?,?,?,?)")
              .bind(crypto.randomUUID(), entryId, "asset:cash", memberId, split.surplusMinor, 0, createdAt),
            db.prepare("INSERT INTO journal_lines (id,entry_id,account_code,member_id,debit_minor,credit_minor,created_at) VALUES (?,?,?,?,?,?,?)")
              .bind(crypto.randomUUID(), entryId, "liability:advance", memberId, 0, split.surplusMinor, createdAt),
          );
        }
        statements.push(prepareAudit(db, {
          userId: user.id,
          action: "transaction.created",
          entityType: "transaction",
          entityId: spaceId,
          metadata: { spaceId, kind: "contribution", amountMinor, memberId, split },
          createdAt,
        }));
        statements.push(await periodWriteEvent(db, user, spaceId, occurredAt, {
          action: "transaction.created",
          entityType: "transaction",
          entityId: spaceId,
          summaryAr: `${user.displayName} سجّل سداد/دخل ${description}`,
          summaryEn: `${user.displayName} posted contribution ${description}`,
          metadata: { amountMinor, memberId },
        }));
        await db.batch(statements);
        await reconcileMemberLedgers(db, [spaceId]);
        if (["household", "trip", "society", "group"].includes(space.type)) {
          void import("../../../lib/member-statement-email")
            .then(({ queueSpaceMemberStatementEmails }) => queueSpaceMemberStatementEmails({
              db,
              request,
              spaceId,
              ownerUserId: space.owner_user_id,
              transaction: { description, amountMinor, occurredAt },
              locale: "ar",
              flush: false,
            }))
            .catch(() => {});
        }
        if (memberId) {
          void (async () => {
            try {
              const memberRow = await db.prepare("SELECT id,space_id,display_name,email FROM members WHERE id=?").bind(memberId)
                .first<{ id: string; space_id: string; display_name: string; email: string | null }>();
              const spaceRow = await db.prepare("SELECT name_ar,name_en,currency FROM spaces WHERE id=?").bind(spaceId)
                .first<{ name_ar: string; name_en: string; currency: string }>();
              const txnRow = await db.prepare(
                "SELECT id,description_ar,description_en,amount_minor,occurred_at FROM transactions WHERE member_id=? AND space_id=? AND kind='contribution' AND status<>'voided' ORDER BY created_at DESC LIMIT 1",
              ).bind(memberId, spaceId).first<{ id: string; description_ar: string; description_en: string; amount_minor: number; occurred_at: string }>();
              if (memberRow?.email && spaceRow && txnRow) {
                const { queueMemberPaymentReceiptEmail } = await import("../../../lib/member-receipt-email");
                await queueMemberPaymentReceiptEmail({
                  db,
                  request,
                  member: memberRow,
                  transaction: { ...txnRow, amount_minor: amountMinor, description_ar: description, description_en: description },
                  space: spaceRow,
                  locale: "ar",
                  flush: false,
                });
              }
            } catch { /* receipt email is best-effort */ }
          })();
        }
      } else {
      const positiveKinds = ["income", "contribution"];
      const balanceDelta = allocation === "personal_reserve"
        ? 0
        : (positiveKinds.includes(kind) ? amountMinor : -amountMinor);
      if (space.type === "personal" && balanceDelta < 0 && Number(space.balance_minor) + balanceDelta < 0) throw new ApiError(409, "INSUFFICIENT_FUNDS");
      const transactionId = crypto.randomUUID();
      const occurredAt = parsed.data.occurredAt ?? now();
      const entryId = crypto.randomUUID(); const createdAt = now();
      const reserveWithdrawal = allocation === "personal_reserve" && kind === "reimbursement";
      const debitAccount = reserveWithdrawal ? "liability:member_reserve" : balanceDelta >= 0 ? "asset:cash" : (kind === "reimbursement" ? "liability:member_payable" : "expense:general");
      const creditAccount = reserveWithdrawal ? "asset:cash" : balanceDelta >= 0 ? (allocation === "personal_reserve" ? "liability:member_reserve" : "income:general") : "asset:cash";
      const bookedAllocation = kind === "contribution" && allocation === "general" ? "mandatory" : allocation;
      const statements = [
        db.prepare("INSERT INTO transactions VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'approved', ?, ?)")
          .bind(transactionId, spaceId, user.id, memberId, kind, bookedAllocation, amountMinor, description, description, occurredAt, createdAt),
        db.prepare("UPDATE spaces SET balance_minor = balance_minor + ? WHERE id = ?").bind(balanceDelta, spaceId),
        db.prepare("INSERT INTO journal_entries (id,space_id,transaction_id,created_by,description,status,occurred_at,created_at) VALUES (?,?,?,?,?,'posted',?,?)")
          .bind(entryId, spaceId, transactionId, user.id, description, occurredAt, createdAt),
        db.prepare("INSERT INTO journal_lines (id,entry_id,account_code,member_id,debit_minor,credit_minor,created_at) VALUES (?,?,?,?,?,?,?)")
          .bind(crypto.randomUUID(), entryId, debitAccount, memberId, amountMinor, 0, createdAt),
        db.prepare("INSERT INTO journal_lines (id,entry_id,account_code,member_id,debit_minor,credit_minor,created_at) VALUES (?,?,?,?,?,?,?)")
          .bind(crypto.randomUUID(), entryId, creditAccount, memberId, 0, amountMinor, createdAt),
      ];
      if (memberId && allocation === "personal_reserve") {
        statements.push(db.prepare("UPDATE members SET extra_minor = extra_minor + ? WHERE id = ? AND space_id = ?")
          .bind(kind === "reimbursement" ? -amountMinor : amountMinor, memberId, spaceId));
      } else if (memberId && ["contribution", "income"].includes(kind)) {
        statements.push(db.prepare("UPDATE members SET paid_minor = paid_minor + ? WHERE id = ? AND space_id = ?")
          .bind(amountMinor, memberId, spaceId));
      }
      if (parsed.data.accountId) {
        const account = await db.prepare("SELECT id FROM personal_accounts WHERE id=? AND space_id=? AND status='active'")
          .bind(parsed.data.accountId, spaceId).first();
        if (!account) throw new ApiError(400, "INVALID_ACCOUNT");
        statements.push(db.prepare("UPDATE transactions SET account_id=? WHERE id=?").bind(parsed.data.accountId, transactionId));
      }
      statements.push(prepareAudit(db, { userId: user.id, action: "transaction.created", entityType: "transaction", entityId: transactionId, metadata: { spaceId, kind, allocation: bookedAllocation, amountMinor, memberId, accountId: parsed.data.accountId ?? null }, createdAt }));
      statements.push(await periodWriteEvent(db, user, spaceId, occurredAt, {
        action: "transaction.created",
        entityType: "transaction",
        entityId: transactionId,
        summaryAr: `${user.displayName} أضاف حركة: ${description}`,
        summaryEn: `${user.displayName} added transaction: ${description}`,
        metadata: { kind, amountMinor },
      }));
      await db.batch(statements);
      await reconcileMemberLedgers(db, [spaceId]);
      if (["household", "trip", "society", "group"].includes(space.type)) {
        // Queue emails off the write path — never await SMTP / full ledger rebuild here.
        void import("../../../lib/member-statement-email")
          .then(({ queueSpaceMemberStatementEmails }) => queueSpaceMemberStatementEmails({
            db,
            request,
            spaceId,
            ownerUserId: space.owner_user_id,
            transaction: { description, amountMinor, occurredAt },
            locale: "ar",
            flush: false,
          }))
          .catch(() => {});
      }
      }
    } else if (action === "voidTransaction") {
      const parsed = z.object({ transactionId: z.string().min(1).max(120) }).safeParse(payload);
      if (!parsed.success) throw new ApiError(400, "INVALID_TRANSACTION");
      const txn = await db.prepare("SELECT * FROM transactions WHERE id=?").bind(parsed.data.transactionId).first<TransactionRow>();
      if (!txn) throw new ApiError(404, "TRANSACTION_NOT_FOUND");
      const { assertSpaceTxnAction } = await import("../../../lib/space-role-permissions-server");
      await assertSpaceTxnAction(db, user, txn.space_id, "delete", txn);
      if (txn.status !== "voided" && txn.status !== "superseded") {
        await voidApprovedTransaction(db, txn, user.id, { recordStatus: "voided", closeOccurrence: true });
        try {
          const voidEvent = await periodWriteEvent(db, user, txn.space_id, txn.occurred_at, {
            action: "transaction.voided",
            entityType: "transaction",
            entityId: txn.id,
            summaryAr: `${user.displayName} ألغى حركة ${txn.description_ar} (${txn.amount_minor})`,
            summaryEn: `${user.displayName} voided ${txn.description_en} (${txn.amount_minor})`,
            metadata: { amountMinor: txn.amount_minor, kind: txn.kind },
          });
          await voidEvent.run();
        } catch { /* ledger note is optional; the void already applied */ }
      }
    } else if (action === "restoreTransaction") {
      const parsed = z.object({ transactionId: z.string().min(1).max(120) }).safeParse(payload);
      if (!parsed.success) throw new ApiError(400, "INVALID_TRANSACTION");
      const txn = await db.prepare("SELECT * FROM transactions WHERE id=?").bind(parsed.data.transactionId).first<TransactionRow>();
      if (!txn) throw new ApiError(404, "TRANSACTION_NOT_FOUND");
      const { assertSpaceTxnAction } = await import("../../../lib/space-role-permissions-server");
      await assertSpaceTxnAction(db, user, txn.space_id, "delete", txn);
      await assertPeriodWritable(db, txn.space_id, txn.occurred_at);
      await restoreVoidedTransaction(db, txn, user.id, { via: "dashboard" });
      try {
        const restoreEvent = await periodWriteEvent(db, user, txn.space_id, txn.occurred_at, {
          action: "transaction.restored",
          entityType: "transaction",
          entityId: txn.id,
          summaryAr: `${user.displayName} استعاد حركة ${txn.description_ar} (${txn.amount_minor})`,
          summaryEn: `${user.displayName} restored ${txn.description_en} (${txn.amount_minor})`,
          metadata: { amountMinor: txn.amount_minor, kind: txn.kind },
        });
        await restoreEvent.run();
      } catch { /* ledger note is optional; the restore already applied */ }
    } else if (action === "updateTransaction") {
      const parsed = z.object({
        transactionId: z.string().min(1).max(120),
        description: z.string().trim().min(2).max(300),
        amount: z.union([z.string(), z.number()]),
        memberId: z.string().max(120).nullable().optional(),
        kind: z.enum(["expense", "income", "contribution", "reimbursement"]).optional(),
        allocation: z.enum(["general", "mandatory", "personal_reserve"]).optional(),
        occurredAt: z.iso.datetime().optional(),
      }).safeParse(payload);
      if (!parsed.success) throw new ApiError(400, "INVALID_TRANSACTION");
      const existing = await db.prepare("SELECT * FROM transactions WHERE id=?").bind(parsed.data.transactionId).first<TransactionRow>();
      if (!existing) throw new ApiError(404, "TRANSACTION_NOT_FOUND");
      if (existing.status !== "approved") throw new ApiError(409, "TRANSACTION_NOT_EDITABLE");
      const { assertSpaceTxnAction } = await import("../../../lib/space-role-permissions-server");
      const { space } = await assertSpaceTxnAction(db, user, existing.space_id, "edit", existing);
      await assertPeriodWritable(db, existing.space_id, existing.occurred_at);
      const occurredAt = parsed.data.occurredAt ?? existing.occurred_at;
      if (occurredAt !== existing.occurred_at) {
        await assertPeriodWritable(db, existing.space_id, occurredAt);
      }
      const linkedOccurrence = await db.prepare(`SELECT o.id, o.rule_id, r.kind, o.actual_minor FROM personal_occurrences o JOIN personal_rules r ON r.id=o.rule_id WHERE o.transaction_id=?`)
        .bind(existing.id)
        .first<{ id: string; rule_id: string; kind: string; actual_minor: number | null }>();

      let kind = parsed.data.kind ?? existing.kind;
      let allocation = parsed.data.allocation ?? existing.allocation;
      const memberId = parsed.data.memberId === undefined ? existing.member_id : parsed.data.memberId;
      if (memberId && kind === "income" && ["household", "trip", "society", "group"].includes(space.type)) kind = "contribution";
      if (kind === "contribution" && allocation === "general") allocation = "mandatory";
      let amountMinor: number;
      try { amountMinor = parseMoneyToMinor(parsed.data.amount, space.currency); } catch { throw new ApiError(400, "INVALID_AMOUNT"); }
      if (memberId) {
        const member = await db.prepare("SELECT id FROM members WHERE id=? AND space_id=? AND status='active'").bind(memberId, existing.space_id).first();
        if (!member) throw new ApiError(400, "INVALID_MEMBER");
      }
      const oldDelta = transactionBalanceDelta(existing.kind, existing.allocation, Number(existing.amount_minor));
      const newDelta = transactionBalanceDelta(kind, allocation, amountMinor);
      const refreshed = await db.prepare("SELECT balance_minor FROM spaces WHERE id=?").bind(existing.space_id).first<{ balance_minor: number }>();
      if (space.type === "personal" && Number(refreshed?.balance_minor ?? 0) - oldDelta + newDelta < 0) throw new ApiError(409, "INSUFFICIENT_FUNDS");

      const editedAt = now();
      const revisionId = crypto.randomUUID();
      const editCount = Number(existing.edit_count ?? 0) + 1;
      const description = parsed.data.description;
      const reserveWithdrawal = allocation === "personal_reserve" && kind === "reimbursement";
      const debitAccount = reserveWithdrawal ? "liability:member_reserve" : newDelta >= 0 ? "asset:cash" : (kind === "reimbursement" ? "liability:member_payable" : "expense:general");
      const creditAccount = reserveWithdrawal ? "asset:cash" : newDelta >= 0 ? (allocation === "personal_reserve" ? "liability:member_reserve" : "income:general") : "asset:cash";

      const statements: ReturnType<D1Database["prepare"]>[] = [
        db.prepare(`INSERT INTO transaction_revisions (
          id, transaction_id, edited_by, editor_name, edited_at,
          kind, allocation, amount_minor, member_id, description_ar, description_en, occurred_at, status
        ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`).bind(
          revisionId,
          existing.id,
          user.id,
          user.displayName,
          editedAt,
          existing.kind,
          existing.allocation,
          Number(existing.amount_minor),
          existing.member_id,
          existing.description_ar,
          existing.description_en,
          existing.occurred_at,
          existing.status,
        ),
        db.prepare(`UPDATE transactions SET
          member_id=?, kind=?, allocation=?, amount_minor=?,
          description_ar=?, description_en=?, occurred_at=?,
          modified_at=?, edit_count=?
          WHERE id=? AND status='approved'`)
          .bind(memberId, kind, allocation, amountMinor, description, description, occurredAt, editedAt, editCount, existing.id),
        prepareAudit(db, {
          userId: user.id,
          action: "transaction.updated",
          entityType: "transaction",
          entityId: existing.id,
          metadata: {
            revisionId,
            spaceId: existing.space_id,
            kind,
            allocation,
            amountMinor,
            memberId,
            beforeAmount: existing.amount_minor,
            beforeKind: existing.kind,
          },
          createdAt: editedAt,
        }),
        await periodWriteEvent(db, user, existing.space_id, occurredAt, {
          action: "transaction.updated",
          entityType: "transaction",
          entityId: existing.id,
          summaryAr: `${user.displayName} عدّل حركة «${existing.description_ar}»`,
          summaryEn: `${user.displayName} edited “${existing.description_en}”`,
          metadata: {
            revisionId,
            beforeAmount: existing.amount_minor,
            afterAmount: amountMinor,
            beforeKind: existing.kind,
            afterKind: kind,
          },
        }),
      ];

      const journal = await db.prepare("SELECT id FROM journal_entries WHERE transaction_id=? ORDER BY created_at DESC LIMIT 1")
        .bind(existing.id)
        .first<{ id: string }>();
      if (journal) {
        statements.push(db.prepare("UPDATE journal_entries SET description=?, occurred_at=? WHERE id=?").bind(description, occurredAt, journal.id));
        statements.push(db.prepare("DELETE FROM journal_lines WHERE entry_id=?").bind(journal.id));
        statements.push(db.prepare("INSERT INTO journal_lines (id,entry_id,account_code,member_id,debit_minor,credit_minor,created_at) VALUES (?,?,?,?,?,?,?)")
          .bind(crypto.randomUUID(), journal.id, debitAccount, memberId, amountMinor, 0, editedAt));
        statements.push(db.prepare("INSERT INTO journal_lines (id,entry_id,account_code,member_id,debit_minor,credit_minor,created_at) VALUES (?,?,?,?,?,?,?)")
          .bind(crypto.randomUUID(), journal.id, creditAccount, memberId, 0, amountMinor, editedAt));
      }

      if (linkedOccurrence) {
        const previousActual = Number(linkedOccurrence.actual_minor ?? existing.amount_minor);
        statements.push(db.prepare("UPDATE personal_occurrences SET status='posted', actual_minor=? WHERE id=?")
          .bind(amountMinor, linkedOccurrence.id));
        if (linkedOccurrence.kind === "expense") {
          const paidDelta = amountMinor - previousActual;
          if (paidDelta !== 0) {
            statements.push(db.prepare("UPDATE personal_rules SET paid_minor = MAX(0, paid_minor + ?) WHERE id=?")
              .bind(paidDelta, linkedOccurrence.rule_id));
          }
        }
      }

      await db.batch(statements);
      try {
        await writeApprovedCashBalance(db, existing.space_id);
      } catch { /* balance refresh is best-effort */ }
      await reconcileMemberLedgers(db, [existing.space_id]);
    } else if (action === "listTransactionRevisions") {
      const parsed = z.object({ transactionId: z.string().min(1).max(120) }).safeParse(payload);
      if (!parsed.success) throw new ApiError(400, "INVALID_TRANSACTION");
      const txn = await db.prepare("SELECT id, space_id, status FROM transactions WHERE id=?").bind(parsed.data.transactionId).first<TransactionRow>();
      if (!txn) throw new ApiError(404, "TRANSACTION_NOT_FOUND");
      await authorizeSpace(db, user, txn.space_id, "read");
      const rows = await db.prepare(`SELECT id, transaction_id, edited_by, editor_name, edited_at,
        kind, allocation, amount_minor, member_id, description_ar, description_en, occurred_at, status
        FROM transaction_revisions WHERE transaction_id=? ORDER BY edited_at DESC`)
        .bind(txn.id)
        .all<{
          id: string;
          transaction_id: string;
          edited_by: string;
          editor_name: string;
          edited_at: string;
          kind: string;
          allocation: string;
          amount_minor: number;
          member_id: string | null;
          description_ar: string;
          description_en: string;
          occurred_at: string;
          status: string;
        }>();
      await completeIdempotency(db, user.id, idempotencyKey, { ok: true });
      claimRef.current = null;
      return Response.json({ revisions: rows.results }, { headers: { "Cache-Control": "no-store" } });
    } else if (action === "completeCircleTurn") {
      const parsed = z.object({ turnId: z.string().min(1).max(120) }).safeParse(payload);
      if (!parsed.success) throw new ApiError(400, "INVALID_CIRCLE_TURN");
      const turn = await db.prepare(`SELECT ct.id,ct.space_id,ct.member_id,ct.turn_number,ct.amount_minor,s.balance_minor,m.display_name
        FROM circle_turns ct JOIN spaces s ON s.id=ct.space_id JOIN members m ON m.id=ct.member_id
        WHERE ct.id=? AND ct.status='scheduled' AND ct.turn_number=(SELECT MIN(turn_number) FROM circle_turns WHERE space_id=ct.space_id AND status='scheduled')`)
        .bind(parsed.data.turnId).first<{ id: string; space_id: string; member_id: string; turn_number: number; amount_minor: number; balance_minor: number; display_name: string }>();
      if (!turn) throw new ApiError(409, "TURN_NOT_CURRENT");
      const circleSpace = await authorizeSpace(db, user, turn.space_id, "circle:write", ["society", "group"]);
      await guardOwnerTransactionQuota(db, circleSpace.owner_user_id, 1);
      if (Number(turn.balance_minor) < Number(turn.amount_minor)) throw new ApiError(409, "INSUFFICIENT_FUNDS");
      const transactionId = crypto.randomUUID(); const entryId = crypto.randomUUID(); const createdAt = now(); const description = `Circle payout #${turn.turn_number} — ${turn.display_name}`;
      await db.batch([
        db.prepare("INSERT INTO financial_operation_claims (operation_type,resource_id,idempotency_key,created_at) VALUES ('circle_payout',?,?,?)").bind(turn.id, idempotencyKey, createdAt),
        db.prepare("UPDATE circle_turns SET status='paid',paid_at=? WHERE id=? AND status='scheduled'").bind(createdAt, turn.id),
        db.prepare("UPDATE circle_configs SET current_turn=?,updated_by=?,updated_at=? WHERE space_id=?").bind(turn.turn_number, user.id, createdAt, turn.space_id),
        db.prepare("UPDATE spaces SET balance_minor=balance_minor-? WHERE id=?").bind(turn.amount_minor, turn.space_id),
        db.prepare("INSERT INTO transactions VALUES (?,?,?,?,?,'general',?,?,?,'approved',?,?)").bind(transactionId, turn.space_id, user.id, turn.member_id, "expense", turn.amount_minor, description, description, createdAt, createdAt),
        db.prepare("INSERT INTO journal_entries (id,space_id,transaction_id,created_by,description,status,occurred_at,created_at) VALUES (?,?,?,?,?,'posted',?,?)").bind(entryId, turn.space_id, transactionId, user.id, description, createdAt, createdAt),
        db.prepare("INSERT INTO journal_lines (id,entry_id,account_code,member_id,debit_minor,credit_minor,created_at) VALUES (?,?,?,?,?,?,?)").bind(crypto.randomUUID(), entryId, "expense:circle_payout", turn.member_id, turn.amount_minor, 0, createdAt),
        db.prepare("INSERT INTO journal_lines (id,entry_id,account_code,member_id,debit_minor,credit_minor,created_at) VALUES (?,?,?,?,?,?,?)").bind(crypto.randomUUID(), entryId, "asset:cash", turn.member_id, 0, turn.amount_minor, createdAt),
        prepareAudit(db, { userId: user.id, action: "circle.turn_paid", entityType: "circle_turn", entityId: turn.id, metadata: { memberId: turn.member_id, amountMinor: turn.amount_minor }, createdAt }),
      ]);
    } else if (action === "settleReimbursement") {
      const parsed = z.object({ settlementId: z.string().min(1).max(120) }).safeParse(payload);
      if (!parsed.success) throw new ApiError(400, "INVALID_SETTLEMENT");
      const settlement = await db.prepare(`SELECT st.id,st.space_id,st.from_member_id,st.to_member_id,st.amount_minor,st.expense_id,s.balance_minor FROM settlements st
        JOIN spaces s ON s.id=st.space_id WHERE st.id=? AND st.status='pending'`).bind(parsed.data.settlementId).first<{ id: string; space_id: string; from_member_id: string; to_member_id: string; amount_minor: number; expense_id: string | null; balance_minor: number }>();
      if (!settlement) throw new ApiError(404, "SETTLEMENT_NOT_FOUND");
      const settlementSpace = await authorizeSpace(db, user, settlement.space_id, "read", ["household", "trip", "society", "group"]);
      const payee = String(settlement.to_member_id).startsWith("space:")
        ? null
        : await db.prepare("SELECT user_id FROM members WHERE id=?").bind(settlement.to_member_id).first<{ user_id: string | null }>();
      const { canConfirmSettlement } = await import("../../../lib/settlement-pay-instructions");
      const confirm = canConfirmSettlement({
        actorRole: settlementSpace.effective_role,
        actorUserId: user.id,
        fromMemberId: settlement.from_member_id,
        toMemberId: settlement.to_member_id,
        toMemberUserId: payee?.user_id ?? null,
      });
      if (!confirm.ok) throw new ApiError(403, "FORBIDDEN");
      await guardOwnerTransactionQuota(db, settlementSpace.owner_user_id, 2);
      const fromFund = String(settlement.from_member_id).startsWith("space:");
      const toFund = String(settlement.to_member_id).startsWith("space:");
      const createdAt = now();
      if (toFund) {
        const payTxn = crypto.randomUUID();
        const payEntry = crypto.randomUUID();
        const desc = "تسوية حصة مصروف للصندوق";
        await db.batch([
          db.prepare("UPDATE settlements SET status='settled',settled_at=? WHERE id=? AND status='pending'").bind(createdAt, settlement.id),
          db.prepare("UPDATE spaces SET balance_minor = balance_minor + ? WHERE id=?").bind(settlement.amount_minor, settlement.space_id),
          db.prepare("INSERT INTO transactions VALUES (?,?,?,?,?,'extra',?,?,?,'approved',?,?)")
            .bind(payTxn, settlement.space_id, user.id, settlement.from_member_id, "income", settlement.amount_minor, desc, desc, createdAt, createdAt),
          db.prepare("UPDATE members SET addon_minor = COALESCE(addon_minor,0) + ? WHERE id=?").bind(settlement.amount_minor, settlement.from_member_id),
          db.prepare("INSERT INTO journal_entries (id,space_id,transaction_id,created_by,description,status,occurred_at,created_at) VALUES (?,?,?,?,?,'posted',?,?)")
            .bind(payEntry, settlement.space_id, payTxn, user.id, desc, createdAt, createdAt),
          db.prepare("INSERT INTO journal_lines (id,entry_id,account_code,member_id,debit_minor,credit_minor,created_at) VALUES (?,?,?,?,?,?,?)")
            .bind(crypto.randomUUID(), payEntry, "asset:cash", settlement.from_member_id, settlement.amount_minor, 0, createdAt),
          db.prepare("INSERT INTO journal_lines (id,entry_id,account_code,member_id,debit_minor,credit_minor,created_at) VALUES (?,?,?,?,?,?,?)")
            .bind(crypto.randomUUID(), payEntry, "income:contribution", settlement.from_member_id, 0, settlement.amount_minor, createdAt),
          prepareAudit(db, { userId: user.id, action: "expense.share_paid_to_fund", entityType: "settlement", entityId: settlement.id, metadata: { amountMinor: settlement.amount_minor }, createdAt }),
        ]);
      } else if (fromFund) {
      if (Number(settlement.balance_minor) < Number(settlement.amount_minor)) throw new ApiError(409, "INSUFFICIENT_FUNDS");
        const payout = await fundPayoutStatements(db, { userId: user.id, settlement, createdAt });
      await db.batch([
        db.prepare("INSERT INTO financial_operation_claims (operation_type,resource_id,idempotency_key,created_at) VALUES ('trip_settlement',?,?,?)").bind(settlement.id, idempotencyKey, createdAt),
        db.prepare("UPDATE settlements SET status='settled',settled_at=? WHERE id=? AND status='pending'").bind(createdAt, settlement.id),
        db.prepare("UPDATE spaces SET balance_minor=balance_minor-? WHERE id=?").bind(settlement.amount_minor, settlement.space_id),
          ...payout,
        prepareAudit(db, { userId: user.id, action: "trip.reimbursement_settled", entityType: "settlement", entityId: settlement.id, metadata: { amountMinor: settlement.amount_minor }, createdAt }),
      ]);
      } else {
        await postPeerMemberSettlement(db, {
          userId: user.id,
          settlement,
          createdAt,
          via: "dashboard",
        });
      }
    } else if (action === "setCircleOrder") {
      const parsed = z.object({
        spaceId: z.string().min(1).max(120), mode: z.enum(["manual", "round_robin", "draw", "alphabetical", "hierarchical"]),
        memberIds: z.array(z.string().max(120)).optional(), previousRecipientId: z.string().max(120).optional(),
        amount: z.union([z.string(),z.number()]), seed: z.string().min(16).max(200).optional(),
        monthlyContribution: z.union([z.string(),z.number()]), durationMonths: z.coerce.number().int().min(1).max(120), dueDay: z.coerce.number().int().min(1).max(28),
      }).safeParse(payload);
      if (!parsed.success) throw new ApiError(400, "INVALID_CIRCLE_ORDER");
      const space = await authorizeSpace(db, user, parsed.data.spaceId, "circle:write", ["society", "group"]);
      const rows = await db.prepare("SELECT id,display_name FROM members WHERE space_id=? AND status='active' ORDER BY joined_at")
        .bind(parsed.data.spaceId).all<{ id: string; display_name: string }>();
      if (!rows.results.length) throw new ApiError(400, "NO_ACTIVE_MEMBERS");
      let members = rows.results.map((member) => ({ id: member.id, name: member.display_name }));
      if (parsed.data.mode === "manual") {
        const requested = parsed.data.memberIds ?? [];
        if (requested.length !== members.length || new Set(requested).size !== members.length || members.some((member) => !requested.includes(member.id))) throw new ApiError(400, "INVALID_MANUAL_ORDER");
        members = requested.map((memberId) => members.find((member) => member.id === memberId)!);
      }
      const ordered = await buildCircleOrder(members, parsed.data.mode as CircleMode, { seed: parsed.data.seed, previousRecipientId: parsed.data.previousRecipientId });
      const createdAt = now(); let amountMinor: number; let contributionMinor: number;
      try { amountMinor = parseMoneyToMinor(parsed.data.amount, space.currency); contributionMinor = parseMoneyToMinor(parsed.data.monthlyContribution, space.currency); } catch { throw new ApiError(400, "INVALID_AMOUNT"); }
      const totalDueMinor = contributionMinor * parsed.data.durationMonths;
      const previous = await db.prepare("SELECT COALESCE(MAX(turn_number),0) AS last_turn FROM circle_turns WHERE space_id=? AND status='paid'").bind(parsed.data.spaceId).first<{ last_turn: number }>();
      const existingPlan = await db.prepare("SELECT id FROM contribution_plans WHERE space_id=? ORDER BY starts_at LIMIT 1").bind(parsed.data.spaceId).first<{ id: string }>();
      const turnBase = Number(previous?.last_turn ?? 0);
      const statements: D1PreparedStatement[] = [
        db.prepare("DELETE FROM circle_turns WHERE space_id=? AND status='scheduled'").bind(parsed.data.spaceId),
        db.prepare(`INSERT INTO circle_configs (space_id,ordering_mode,draw_seed_hash,current_turn,updated_by,updated_at) VALUES (?,?,?,?,?,?)
          ON CONFLICT(space_id) DO UPDATE SET ordering_mode=excluded.ordering_mode,draw_seed_hash=excluded.draw_seed_hash,current_turn=excluded.current_turn,updated_by=excluded.updated_by,updated_at=excluded.updated_at`)
          .bind(parsed.data.spaceId, parsed.data.mode, ordered.seedHash, turnBase, user.id, createdAt),
        db.prepare(`INSERT INTO contribution_plans (id,space_id,amount_minor,interval,due_day,extra_policy,duration_months,starts_at) VALUES (?, ?, ?, 'monthly', ?, 'personal_reserve', ?, ?)
          ON CONFLICT(id) DO UPDATE SET amount_minor=excluded.amount_minor,due_day=excluded.due_day,duration_months=excluded.duration_months`)
          .bind(existingPlan?.id ?? `${parsed.data.spaceId}-plan`, parsed.data.spaceId, contributionMinor, parsed.data.dueDay, parsed.data.durationMonths, createdAt),
        db.prepare("UPDATE members SET due_minor=? WHERE space_id=? AND status='active' AND COALESCE(dues_exempt,0)=0").bind(totalDueMinor, parsed.data.spaceId),
        db.prepare("UPDATE members SET due_minor=0 WHERE space_id=? AND status='active' AND COALESCE(dues_exempt,0)=1").bind(parsed.data.spaceId),
      ];
      ordered.members.forEach((member, index) => statements.push(db.prepare(`INSERT INTO circle_turns
        (id,space_id,member_id,turn_number,status,amount_minor,created_at) VALUES (?,?,?,?,'scheduled',?,?)`)
        .bind(crypto.randomUUID(), parsed.data.spaceId, member.id, turnBase + index + 1, amountMinor, createdAt)));
      statements.push(prepareAudit(db, { userId: user.id, action: "circle.order_set", entityType: "space", entityId: parsed.data.spaceId, metadata: { mode: parsed.data.mode, members: ordered.members.map((member) => member.id), seedHash: ordered.seedHash }, createdAt }));
      await db.batch(statements);
    } else if (action === "addTripExpense") {
      // Group expense: choose paid-from account (common fund vs member pocket, or both).
      const parsed = z.object({
        spaceId: z.string().min(1).max(120),
        paidFrom: z.enum(["common_fund", "member", "split"]).default("member"),
        paidByMemberId: z.string().min(1).max(120).optional(),
        fundAmount: z.union([z.string(), z.number()]).optional(),
        memberAmount: z.union([z.string(), z.number()]).optional(),
        splitMemberIds: z.array(z.string().min(1).max(120)).min(1).max(200).optional(),
        sharedAmount: z.union([z.string(), z.number()]).optional(),
        sharedMemberIds: z.array(z.string().min(1).max(120)).max(200).optional(),
        extraShares: z.array(z.object({
          memberId: z.string().min(1).max(120),
          amount: z.union([z.string(), z.number()]),
        })).max(200).optional(),
        amount: z.union([z.string(), z.number()]).optional(),
        description: z.string().trim().min(2).max(300),
        occurredAt: z.iso.datetime().optional(),
      }).safeParse(payload);
      if (!parsed.success) throw new ApiError(400, "INVALID_TRIP_EXPENSE");
      const space = await authorizeSpace(db, user, parsed.data.spaceId, "transact", ["household", "trip", "society", "group"]);
      const members = await db.prepare("SELECT id FROM members WHERE space_id=? AND status='active' ORDER BY joined_at").bind(parsed.data.spaceId).all<{ id: string }>();
      if (!members.results.length) throw new ApiError(400, "NO_ACTIVE_MEMBERS");
      const planned = planExpenseSplitsForApi({
        currency: space.currency,
        allowedIds: members.results.map((member) => member.id),
        amount: parsed.data.amount,
        sharedAmount: parsed.data.sharedAmount,
        sharedMemberIds: parsed.data.sharedMemberIds,
        extraShares: parsed.data.extraShares,
        splitMemberIds: parsed.data.splitMemberIds,
      });
      const amountMinor = planned.amountMinor;
      const splits = planned.splits;
      const paidFrom = parsed.data.paidFrom;
      const pocketPayerId = parsed.data.paidByMemberId;
      const fundCashMinor = Math.max(0, Number(space.balance_minor) || 0);
      if (paidFrom === "common_fund" && !fundChargeFits(amountMinor, fundCashMinor)) {
        throw new ApiError(409, "FUND_SHORTFALL_REQUIRES_MEMBER");
      }
      if ((paidFrom === "member" || paidFrom === "split") && (!pocketPayerId || !members.results.some((member) => member.id === pocketPayerId))) {
        throw new ApiError(400, "INVALID_PAYER");
      }
      if (paidFrom === "common_fund" && !members.results[0]?.id) throw new ApiError(400, "NO_ACTIVE_MEMBERS");
      const createdAt = now();
      const occurredAt = parsed.data.occurredAt ?? createdAt;
      await assertPeriodWritable(db, parsed.data.spaceId, occurredAt);
      const legs: Array<{ paidFrom: "common_fund" | "member"; payerId: string; amountMinor: number; splits: typeof splits }> = [];
      if (paidFrom === "split") {
        const payerSplit = planPayerSplitForApi({
          currency: space.currency,
          totalMinor: amountMinor,
          fundAmount: parsed.data.fundAmount,
          memberAmount: parsed.data.memberAmount,
        });
        if (!fundChargeFits(payerSplit.fundMinor, fundCashMinor)) throw new ApiError(409, "FUND_SHORTFALL_REQUIRES_MEMBER");
        const sliced = takeShareSlice(splits, payerSplit.fundMinor);
        legs.push(
          { paidFrom: "common_fund", payerId: members.results[0]!.id, amountMinor: payerSplit.fundMinor, splits: sliced.taken },
          { paidFrom: "member", payerId: pocketPayerId!, amountMinor: payerSplit.memberMinor, splits: sliced.rest },
        );
      } else {
        legs.push({
          paidFrom,
          payerId: paidFrom === "common_fund" ? members.results[0]!.id : pocketPayerId!,
          amountMinor,
          splits,
        });
      }
      await guardOwnerTransactionQuota(db, space.owner_user_id, legs.length);
      const statements: D1PreparedStatement[] = [];
      for (const leg of legs) {
        const posted = tripExpenseInsertStatements(db, {
          userId: user.id,
          spaceId: parsed.data.spaceId,
          paidFrom: leg.paidFrom,
          payerId: leg.payerId,
          amountMinor: leg.amountMinor,
          description: parsed.data.description,
          occurredAt,
          createdAt,
          splits: leg.splits,
        });
        statements.push(...posted.statements);
        statements.push(await periodWriteEvent(db, user, parsed.data.spaceId, occurredAt, {
          action: "trip.expense_created",
          entityType: "trip_expense",
          entityId: posted.expenseId,
          summaryAr: `${user.displayName} أضاف مصروفاً جماعياً: ${parsed.data.description}`,
          summaryEn: `${user.displayName} added group expense: ${parsed.data.description}`,
          metadata: { amountMinor: leg.amountMinor, paidFrom: leg.paidFrom },
        }));
      }
      await db.batch(statements);
      await rebuildSpaceTripSettlements(db, parsed.data.spaceId, user.id);
      await rebuildSpaceBalance(db, [parsed.data.spaceId]);
      void import("../../../lib/member-statement-email")
        .then(({ queueSpaceMemberStatementEmails }) => queueSpaceMemberStatementEmails({
          db,
          request,
          spaceId: parsed.data.spaceId,
          ownerUserId: space.owner_user_id,
          transaction: {
            description: parsed.data.description,
            amountMinor,
            occurredAt,
          },
          locale: "ar",
          flush: false,
        }))
        .catch(() => {});
    } else if (action === "voidTripExpense") {
      const parsed = z.object({ expenseId: z.string().min(1).max(120) }).safeParse(payload);
      if (!parsed.success) throw new ApiError(400, "INVALID_TRIP_EXPENSE");
      const expense = await db.prepare("SELECT * FROM trip_expenses WHERE id=?").bind(parsed.data.expenseId)
        .first<{ id: string; space_id: string; transaction_id?: string | null; description: string; amount_minor: number; created_at: string; paid_by_member_id: string }>();
      if (!expense) throw new ApiError(404, "EXPENSE_NOT_FOUND");
      await authorizeSpace(db, user, expense.space_id, "transact", ["household", "trip", "society", "group"]);
      await assertPeriodWritable(db, expense.space_id, expense.created_at);
      const linkedTxn = expense.transaction_id
        ? await db.prepare("SELECT * FROM transactions WHERE id=?").bind(expense.transaction_id).first<TransactionRow>()
        : await db.prepare("SELECT * FROM transactions WHERE space_id=? AND description_ar=? AND amount_minor=? AND status='approved' ORDER BY occurred_at DESC LIMIT 1")
          .bind(expense.space_id, expense.description, expense.amount_minor).first<TransactionRow>();
      if (linkedTxn && linkedTxn.status === "approved") {
        await voidApprovedTransaction(db, linkedTxn, user.id);
      }
      await db.batch([
        db.prepare("UPDATE trip_expenses SET status='voided' WHERE id=?").bind(expense.id),
        db.prepare("UPDATE settlements SET status='voided' WHERE expense_id=? AND status='pending'").bind(expense.id),
        prepareAudit(db, { userId: user.id, action: "trip.expense_voided", entityType: "trip_expense", entityId: expense.id, metadata: { spaceId: expense.space_id }, createdAt: now() }),
      ]);
      await rebuildSpaceTripSettlements(db, expense.space_id, user.id);
      await rebuildSpaceBalance(db, [expense.space_id]);
    } else if (action === "updateTripExpense") {
      const parsed = z.object({
        expenseId: z.string().min(1).max(120),
        amount: z.union([z.string(), z.number()]).optional(),
        description: z.string().trim().min(2).max(300).optional(),
        paidByMemberId: z.string().min(1).max(120).optional(),
        paidFrom: z.enum(["common_fund", "member", "split"]).optional(),
        fundAmount: z.union([z.string(), z.number()]).optional(),
        memberAmount: z.union([z.string(), z.number()]).optional(),
        splitMemberIds: z.array(z.string().min(1).max(120)).min(1).max(200).optional(),
        sharedAmount: z.union([z.string(), z.number()]).optional(),
        sharedMemberIds: z.array(z.string().min(1).max(120)).max(200).optional(),
        extraShares: z.array(z.object({
          memberId: z.string().min(1).max(120),
          amount: z.union([z.string(), z.number()]),
        })).max(200).optional(),
      }).safeParse(payload);
      if (!parsed.success) throw new ApiError(400, "INVALID_TRIP_EXPENSE");
      const expense = await db.prepare("SELECT * FROM trip_expenses WHERE id=?").bind(parsed.data.expenseId).first<TripExpenseRecord>();
      if (!expense) throw new ApiError(404, "EXPENSE_NOT_FOUND");
      const space = await authorizeSpace(db, user, expense.space_id, "transact", ["household", "trip", "society", "group"]);
      await assertPeriodWritable(db, expense.space_id, expense.occurred_at || expense.created_at || now());
      const members = await db.prepare("SELECT id FROM members WHERE space_id=? AND status='active' ORDER BY joined_at").bind(expense.space_id).all<{ id: string }>();
      const existingSplitIds = (await db.prepare("SELECT member_id FROM expense_splits WHERE expense_id=?").bind(expense.id).all<{ member_id: string }>()).results?.map((row) => row.member_id) ?? [];
      const planned = planExpenseSplitsForApi({
        currency: space.currency,
        allowedIds: members.results.map((member) => member.id),
        amount: hasComposeParts(parsed.data)
          ? parsed.data.amount
          : (parsed.data.amount ?? Number(expense.amount_minor) / (10 ** currencyScale(space.currency))),
        sharedAmount: parsed.data.sharedAmount,
        sharedMemberIds: parsed.data.sharedMemberIds,
        extraShares: parsed.data.extraShares,
        splitMemberIds: parsed.data.splitMemberIds,
        existingIds: existingSplitIds,
      });
      const description = parsed.data.description ?? expense.description;
      const existingFundMinor = expense.paid_from === "common_fund" ? Number(expense.amount_minor) || 0 : 0;
      const fundCashMinor = Math.max(0, (Number(space.balance_minor) || 0) + existingFundMinor);
      if (parsed.data.paidFrom === "split") {
        const payerSplit = planPayerSplitForApi({
          currency: space.currency,
          totalMinor: planned.amountMinor,
          fundAmount: parsed.data.fundAmount,
          memberAmount: parsed.data.memberAmount,
        });
        if (!fundChargeFits(payerSplit.fundMinor, fundCashMinor)) throw new ApiError(409, "FUND_SHORTFALL_REQUIRES_MEMBER");
        const pocketPayerId = parsed.data.paidByMemberId ?? expense.paid_by_member_id;
        if (!members.results.some((member) => member.id === pocketPayerId)) throw new ApiError(400, "INVALID_PAYER");
        const sliced = takeShareSlice(planned.splits, payerSplit.fundMinor);
        const wasFund = expense.paid_from === "common_fund";
        await guardOwnerTransactionQuota(db, space.owner_user_id, 1);
        const keep = wasFund
          ? { paidFrom: "common_fund" as const, amountMinor: payerSplit.fundMinor, paidByMemberId: expense.paid_by_member_id, splits: sliced.taken }
          : { paidFrom: "member" as const, amountMinor: payerSplit.memberMinor, paidByMemberId: pocketPayerId, splits: sliced.rest };
        const extra = wasFund
          ? { paidFrom: "member" as const, payerId: pocketPayerId, amountMinor: payerSplit.memberMinor, splits: sliced.rest }
          : { paidFrom: "common_fund" as const, payerId: members.results[0]!.id, amountMinor: payerSplit.fundMinor, splits: sliced.taken };
        await rebuildTripExpenseShares(db, user.id, expense, {
          amountMinor: keep.amountMinor,
          description,
          paidByMemberId: keep.paidByMemberId,
          paidFrom: keep.paidFrom,
        }, { splits: keep.splits, skipNet: true });
        const createdAt = now();
        const occurredAt = expense.occurred_at || createdAt;
        const posted = tripExpenseInsertStatements(db, {
          userId: user.id,
          spaceId: expense.space_id,
          paidFrom: extra.paidFrom,
          payerId: extra.payerId,
          amountMinor: extra.amountMinor,
          description,
          occurredAt,
          createdAt,
          splits: extra.splits,
        });
        await db.batch(posted.statements);
        await rebuildSpaceTripSettlements(db, expense.space_id, user.id);
        await rebuildSpaceBalance(db, [expense.space_id]);
      } else {
        const nextPaidFrom = parsed.data.paidFrom
          ?? (expense.paid_from === "common_fund" ? "common_fund" : "member");
        if (nextPaidFrom === "common_fund" && !fundChargeFits(planned.amountMinor, fundCashMinor)) {
          throw new ApiError(409, "FUND_SHORTFALL_REQUIRES_MEMBER");
        }
        await rebuildTripExpenseShares(db, user.id, expense, {
          amountMinor: planned.amountMinor,
          description,
          paidByMemberId: parsed.data.paidByMemberId ?? expense.paid_by_member_id,
          paidFrom: parsed.data.paidFrom,
        }, { splits: planned.splits });
      }
    } else if (action === "resplitTripExpenses") {
      const parsed = z.object({
        spaceId: z.string().min(1).max(120),
        expenseId: z.string().min(1).max(120).optional(),
      }).safeParse(payload);
      if (!parsed.success) throw new ApiError(400, "INVALID_TRIP_EXPENSE");
      await authorizeSpace(db, user, parsed.data.spaceId, "transact", ["household", "trip", "society", "group"]);
      const expenses = parsed.data.expenseId
        ? await db.prepare("SELECT * FROM trip_expenses WHERE id=? AND space_id=?").bind(parsed.data.expenseId, parsed.data.spaceId).all<TripExpenseRecord>()
        : await db.prepare("SELECT * FROM trip_expenses WHERE space_id=? AND COALESCE(status,'posted')<>'voided' ORDER BY occurred_at").bind(parsed.data.spaceId).all<TripExpenseRecord>();
      if (!expenses.results.length) throw new ApiError(404, "EXPENSE_NOT_FOUND");
      for (const expense of expenses.results) {
        const settled = await db.prepare("SELECT COUNT(*) AS count FROM settlements WHERE expense_id=? AND status='settled'").bind(expense.id).first<{ count: number }>();
        if (Number(settled?.count ?? 0) > 0) continue;
        await rebuildTripExpenseShares(db, user.id, expense, {
          amountMinor: Number(expense.amount_minor),
          description: expense.description,
          paidByMemberId: expense.paid_by_member_id,
        }, { skipNet: true, forceAllMembers: true });
      }
      await rebuildSpaceTripSettlements(db, parsed.data.spaceId, user.id);
    } else if (action === "netTripSettlements") {
      const parsed = z.object({ spaceId: z.string().min(1).max(120) }).safeParse(payload);
      if (!parsed.success) throw new ApiError(400, "INVALID_TRIP_EXPENSE");
      await authorizeSpace(db, user, parsed.data.spaceId, "transact", ["household", "trip", "society", "group"]);
      await rebuildSpaceTripSettlements(db, parsed.data.spaceId, user.id);
    } else if (action === "voidSettlement") {
      const parsed = z.object({ settlementId: z.string().min(1).max(120) }).safeParse(payload);
      if (!parsed.success) throw new ApiError(400, "INVALID_SETTLEMENT");
      const settlement = await db.prepare("SELECT id,space_id,status FROM settlements WHERE id=?").bind(parsed.data.settlementId)
        .first<{ id: string; space_id: string; status: string }>();
      if (!settlement) throw new ApiError(404, "SETTLEMENT_NOT_FOUND");
      if (settlement.status !== "pending") throw new ApiError(409, "SETTLEMENT_NOT_PENDING");
      await authorizeSpace(db, user, settlement.space_id, "settlements:write", ["household", "trip", "society", "group"]);
      await db.prepare("UPDATE settlements SET status='voided' WHERE id=? AND status='pending'").bind(settlement.id).run();
    } else if (action === "recordContributionPayment") {
      // Foundation rule: cash received = mandatory (common fund) + surplus (policy).
      const parsed = z.object({
        spaceId: z.string().min(1).max(120),
        memberId: z.string().min(1).max(120),
        amount: z.union([z.string(), z.number()]),
        description: z.string().trim().min(2).max(300).optional(),
        extraPolicy: z.enum(["personal_reserve", "voluntary_to_fund", "advance_credit"]).optional(),
        selectedIds: z.array(z.string().min(1).max(160)).max(120).optional(),
        occurredAt: z.iso.datetime().optional(),
      }).safeParse(payload);
      if (!parsed.success) throw new ApiError(400, "INVALID_CONTRIBUTION_PAYMENT");
      const space = await authorizeSpace(db, user, parsed.data.spaceId, "transact", ["household", "trip", "society", "group"]);
      await guardOwnerTransactionQuota(db, space.owner_user_id, 2);
      const member = await db.prepare("SELECT id,space_id,display_name,due_minor,paid_minor,extra_minor FROM members WHERE id=? AND space_id=? AND status='active'")
        .bind(parsed.data.memberId, parsed.data.spaceId)
        .first<{ id: string; space_id: string; display_name: string; due_minor: number; paid_minor: number; extra_minor: number }>();
      if (!member) throw new ApiError(400, "INVALID_MEMBER");
      const plan = await db.prepare("SELECT amount_minor,extra_policy,duration_months,starts_at FROM contribution_plans WHERE space_id=? ORDER BY starts_at LIMIT 1")
        .bind(parsed.data.spaceId)
        .first<{ amount_minor: number; extra_policy: string; duration_months: number; starts_at: string }>();
      if (!plan) throw new ApiError(400, "CONTRIBUTION_PLAN_REQUIRED");
      let amountMinor: number;
      try { amountMinor = parseMoneyToMinor(parsed.data.amount, space.currency); } catch { throw new ApiError(400, "INVALID_AMOUNT"); }
      const remainingDueMinor = Math.max(0, Number(member.due_minor) - Number(member.paid_minor));
      // Rule: cover outstanding claims first; any remainder defaults to advance (مقدم).
      const policy = (parsed.data.extraPolicy ?? "advance_credit") as ExtraPolicy;
      if (!["personal_reserve", "voluntary_to_fund", "advance_credit"].includes(policy)) throw new ApiError(400, "INVALID_EXTRA_POLICY");
      let split;
      try {
        split = splitContributionPayment(amountMinor, Number(plan.amount_minor), {
          remainingDueMinor,
          extraPolicy: policy,
        });
      } catch {
        throw new ApiError(400, "INVALID_CONTRIBUTION_SPLIT");
      }
      const createdAt = now();
      const occurredAt = parsed.data.occurredAt ?? createdAt;
      const baseDescription = parsed.data.description?.trim()
        || `مساهمة ${member.display_name}`;
      const statements: D1PreparedStatement[] = [];
      if (split.mandatoryMinor > 0) {
        const installmentWork = await paymentInstallmentStatements(db, member, plan, split.mandatoryMinor, createdAt, parsed.data.selectedIds);
        statements.push(...installmentWork.statements);
        const transactionId = crypto.randomUUID();
        const entryId = crypto.randomUUID();
        const months = installmentWork.allocated.allocations.map((item) => item.periodKey).join(", ");
        const description = `${baseDescription} · سداد ${months || "مطالبة"}`;
        statements.push(
          db.prepare("INSERT INTO transactions VALUES (?,?,?,?,?,'mandatory',?,?,?,'approved',?,?)")
            .bind(transactionId, parsed.data.spaceId, user.id, member.id, "contribution", split.mandatoryMinor, description, description, occurredAt, createdAt),
          db.prepare("UPDATE spaces SET balance_minor = balance_minor + ? WHERE id = ?").bind(split.mandatoryMinor, parsed.data.spaceId),
          db.prepare("UPDATE members SET paid_minor = paid_minor + ? WHERE id = ? AND space_id = ?").bind(split.mandatoryMinor, member.id, parsed.data.spaceId),
        db.prepare("INSERT INTO journal_entries (id,space_id,transaction_id,created_by,description,status,occurred_at,created_at) VALUES (?,?,?,?,?,'posted',?,?)")
            .bind(entryId, parsed.data.spaceId, transactionId, user.id, description, occurredAt, createdAt),
        db.prepare("INSERT INTO journal_lines (id,entry_id,account_code,member_id,debit_minor,credit_minor,created_at) VALUES (?,?,?,?,?,?,?)")
            .bind(crypto.randomUUID(), entryId, "asset:cash", member.id, split.mandatoryMinor, 0, createdAt),
        db.prepare("INSERT INTO journal_lines (id,entry_id,account_code,member_id,debit_minor,credit_minor,created_at) VALUES (?,?,?,?,?,?,?)")
            .bind(crypto.randomUUID(), entryId, "income:contribution", member.id, 0, split.mandatoryMinor, createdAt),
        );
      }
      if (split.surplusMinor > 0 && policy === "personal_reserve") {
        const transactionId = crypto.randomUUID();
        const entryId = crypto.randomUUID();
        const description = `${baseDescription} · فائض شخصي`;
        statements.push(
          db.prepare("INSERT INTO transactions VALUES (?,?,?,?,?,'personal_reserve',?,?,?,'approved',?,?)")
            .bind(transactionId, parsed.data.spaceId, user.id, member.id, "contribution", split.surplusMinor, description, description, occurredAt, createdAt),
          db.prepare("UPDATE members SET extra_minor = extra_minor + ? WHERE id = ? AND space_id = ?").bind(split.surplusMinor, member.id, parsed.data.spaceId),
          db.prepare("INSERT INTO journal_entries (id,space_id,transaction_id,created_by,description,status,occurred_at,created_at) VALUES (?,?,?,?,?,'posted',?,?)")
            .bind(entryId, parsed.data.spaceId, transactionId, user.id, description, occurredAt, createdAt),
          db.prepare("INSERT INTO journal_lines (id,entry_id,account_code,member_id,debit_minor,credit_minor,created_at) VALUES (?,?,?,?,?,?,?)")
            .bind(crypto.randomUUID(), entryId, "asset:cash", member.id, split.surplusMinor, 0, createdAt),
          db.prepare("INSERT INTO journal_lines (id,entry_id,account_code,member_id,debit_minor,credit_minor,created_at) VALUES (?,?,?,?,?,?,?)")
            .bind(crypto.randomUUID(), entryId, "liability:member_reserve", member.id, 0, split.surplusMinor, createdAt),
        );
      } else if (split.surplusMinor > 0 && policy === "voluntary_to_fund") {
        const transactionId = crypto.randomUUID();
        const entryId = crypto.randomUUID();
        const description = `${baseDescription} · تطوع للصندوق`;
        statements.push(
          db.prepare("INSERT INTO transactions VALUES (?,?,?,?,?,'voluntary',?,?,?,'approved',?,?)")
            .bind(transactionId, parsed.data.spaceId, user.id, member.id, "contribution", split.surplusMinor, description, description, occurredAt, createdAt),
          db.prepare("UPDATE spaces SET balance_minor = balance_minor + ? WHERE id = ?").bind(split.surplusMinor, parsed.data.spaceId),
          db.prepare("INSERT INTO journal_entries (id,space_id,transaction_id,created_by,description,status,occurred_at,created_at) VALUES (?,?,?,?,?,'posted',?,?)")
            .bind(entryId, parsed.data.spaceId, transactionId, user.id, description, occurredAt, createdAt),
          db.prepare("INSERT INTO journal_lines (id,entry_id,account_code,member_id,debit_minor,credit_minor,created_at) VALUES (?,?,?,?,?,?,?)")
            .bind(crypto.randomUUID(), entryId, "asset:cash", member.id, split.surplusMinor, 0, createdAt),
          db.prepare("INSERT INTO journal_lines (id,entry_id,account_code,member_id,debit_minor,credit_minor,created_at) VALUES (?,?,?,?,?,?,?)")
            .bind(crypto.randomUUID(), entryId, "income:voluntary", member.id, 0, split.surplusMinor, createdAt),
        );
      } else if (split.surplusMinor > 0 && policy === "advance_credit") {
        const transactionId = crypto.randomUUID();
        const entryId = crypto.randomUUID();
        const description = `${baseDescription} · مقدّم`;
        statements.push(
          db.prepare("INSERT INTO transactions VALUES (?,?,?,?,?,'advance',?,?,?,'approved',?,?)")
            .bind(transactionId, parsed.data.spaceId, user.id, member.id, "contribution", split.surplusMinor, description, description, occurredAt, createdAt),
          db.prepare("UPDATE spaces SET balance_minor = balance_minor + ? WHERE id = ?").bind(split.surplusMinor, parsed.data.spaceId),
          db.prepare("UPDATE members SET paid_minor = paid_minor + ? WHERE id = ? AND space_id = ?").bind(split.surplusMinor, member.id, parsed.data.spaceId),
          db.prepare("INSERT INTO journal_entries (id,space_id,transaction_id,created_by,description,status,occurred_at,created_at) VALUES (?,?,?,?,?,'posted',?,?)")
            .bind(entryId, parsed.data.spaceId, transactionId, user.id, description, occurredAt, createdAt),
          db.prepare("INSERT INTO journal_lines (id,entry_id,account_code,member_id,debit_minor,credit_minor,created_at) VALUES (?,?,?,?,?,?,?)")
            .bind(crypto.randomUUID(), entryId, "asset:cash", member.id, split.surplusMinor, 0, createdAt),
          db.prepare("INSERT INTO journal_lines (id,entry_id,account_code,member_id,debit_minor,credit_minor,created_at) VALUES (?,?,?,?,?,?,?)")
            .bind(crypto.randomUUID(), entryId, "liability:advance", member.id, 0, split.surplusMinor, createdAt),
        );
      }
      statements.push(prepareAudit(db, {
        userId: user.id,
        action: "contribution.payment_split",
        entityType: "member",
        entityId: member.id,
        metadata: {
          spaceId: parsed.data.spaceId,
          receivedMinor: split.receivedMinor,
          mandatoryMinor: split.mandatoryMinor,
          surplusMinor: split.surplusMinor,
          extraPolicy: policy,
        },
        createdAt,
      }));
      if (!statements.length) throw new ApiError(400, "EMPTY_CONTRIBUTION");
      await db.batch(statements);
    } else if (action === "withdrawSurplus") {
      const parsed = z.object({
        spaceId: z.string().min(1).max(120),
        memberId: z.string().min(1).max(120),
        amount: z.union([z.string(), z.number()]),
        description: z.string().trim().min(2).max(300).optional(),
      }).safeParse(payload);
      if (!parsed.success) throw new ApiError(400, "INVALID_SURPLUS_WITHDRAWAL");
      const space = await authorizeSpace(db, user, parsed.data.spaceId, "settlements:write", ["household", "trip", "society", "group"]);
      await guardOwnerTransactionQuota(db, space.owner_user_id, 1);
      const member = await db.prepare("SELECT id,display_name,extra_minor FROM members WHERE id=? AND space_id=? AND status='active'")
        .bind(parsed.data.memberId, parsed.data.spaceId)
        .first<{ id: string; display_name: string; extra_minor: number }>();
      if (!member) throw new ApiError(400, "INVALID_MEMBER");
      let amountMinor: number;
      try { amountMinor = parseMoneyToMinor(parsed.data.amount, space.currency); } catch { throw new ApiError(400, "INVALID_AMOUNT"); }
      if (Number(member.extra_minor) < amountMinor) throw new ApiError(409, "INSUFFICIENT_PERSONAL_RESERVE");
      const transactionId = crypto.randomUUID();
      const entryId = crypto.randomUUID();
      const createdAt = now();
      const description = parsed.data.description?.trim() || `استرداد فائض · ${member.display_name}`;
      await db.batch([
        db.prepare("INSERT INTO transactions VALUES (?,?,?,?,?,'personal_reserve',?,?,?,'approved',?,?)")
          .bind(transactionId, parsed.data.spaceId, user.id, member.id, "reimbursement", amountMinor, description, description, createdAt, createdAt),
        db.prepare("UPDATE members SET extra_minor = extra_minor - ? WHERE id = ? AND space_id = ?").bind(amountMinor, member.id, parsed.data.spaceId),
        db.prepare("INSERT INTO journal_entries (id,space_id,transaction_id,created_by,description,status,occurred_at,created_at) VALUES (?,?,?,?,?,'posted',?,?)")
          .bind(entryId, parsed.data.spaceId, transactionId, user.id, description, createdAt, createdAt),
        db.prepare("INSERT INTO journal_lines (id,entry_id,account_code,member_id,debit_minor,credit_minor,created_at) VALUES (?,?,?,?,?,?,?)")
          .bind(crypto.randomUUID(), entryId, "liability:member_reserve", member.id, amountMinor, 0, createdAt),
        db.prepare("INSERT INTO journal_lines (id,entry_id,account_code,member_id,debit_minor,credit_minor,created_at) VALUES (?,?,?,?,?,?,?)")
          .bind(crypto.randomUUID(), entryId, "asset:cash", member.id, 0, amountMinor, createdAt),
        prepareAudit(db, {
          userId: user.id,
          action: "surplus.withdrawn",
          entityType: "member",
          entityId: member.id,
          metadata: { spaceId: parsed.data.spaceId, amountMinor },
          createdAt,
        }),
      ]);
    } else if (action === "smartPay") {
      const parsed = z.object({
        spaceId: z.string().min(1).max(120),
        memberId: z.string().min(1).max(120),
        amount: z.union([z.string(), z.number()]),
        selectedIds: z.array(z.string().min(1).max(160)).max(120).optional(),
        description: z.string().trim().max(300).optional(),
      }).safeParse(payload);
      if (!parsed.success) throw new ApiError(400, "INVALID_SMART_PAY");
      const space = await authorizeSpace(db, user, parsed.data.spaceId, "transact", ["household", "trip", "society", "group"]);
      await guardOwnerTransactionQuota(db, space.owner_user_id, 2);
      const member = await db.prepare("SELECT id,space_id,display_name,email,due_minor,paid_minor,extra_minor FROM members WHERE id=? AND space_id=? AND status='active'")
        .bind(parsed.data.memberId, parsed.data.spaceId)
        .first<{ id: string; space_id: string; display_name: string; email: string | null; due_minor: number; paid_minor: number; extra_minor: number }>();
      if (!member) throw new ApiError(400, "INVALID_MEMBER");
      let amountMinor: number;
      try { amountMinor = parseMoneyToMinor(parsed.data.amount, space.currency); } catch { throw new ApiError(400, "INVALID_AMOUNT"); }
      const plan = await db.prepare("SELECT amount_minor,duration_months,starts_at FROM contribution_plans WHERE space_id=? ORDER BY starts_at LIMIT 1")
        .bind(parsed.data.spaceId)
        .first<{ amount_minor: number; duration_months: number; starts_at: string }>();
      const remainingDueMinor = Math.max(0, Number(member.due_minor) - Number(member.paid_minor));
      let split;
      try {
        split = splitContributionPayment(amountMinor, Number(plan?.amount_minor ?? remainingDueMinor), { remainingDueMinor, extraPolicy: "advance_credit" });
      } catch {
        throw new ApiError(400, "INVALID_CONTRIBUTION_SPLIT");
      }
      const createdAt = now();
      const description = parsed.data.description?.trim() || `محاسب ذكي · ${member.display_name}`;
      const statements: D1PreparedStatement[] = [];
      let lastTransactionId = "";
      if (split.mandatoryMinor > 0) {
        const installmentWork = await paymentInstallmentStatements(db, member, plan, split.mandatoryMinor, createdAt, parsed.data.selectedIds);
        const applied = installmentWork.allocated.appliedMinor || split.mandatoryMinor;
        const transactionId = crypto.randomUUID();
        lastTransactionId = transactionId;
        const entryId = crypto.randomUUID();
        const months = installmentWork.allocated.allocations.map((item) => item.periodKey).join(", ");
        const lineDescription = `${description} · سداد ${months || "مطالبات"}`;
        statements.push(
          ...installmentWork.statements,
          db.prepare("INSERT INTO transactions VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'approved', ?, ?)")
            .bind(transactionId, parsed.data.spaceId, user.id, member.id, "contribution", "mandatory", applied, lineDescription, lineDescription, createdAt, createdAt),
          db.prepare("UPDATE spaces SET balance_minor = balance_minor + ? WHERE id = ?").bind(applied, parsed.data.spaceId),
          db.prepare("UPDATE members SET paid_minor = paid_minor + ? WHERE id = ? AND space_id = ?").bind(applied, member.id, parsed.data.spaceId),
          db.prepare("INSERT INTO journal_entries (id,space_id,transaction_id,created_by,description,status,occurred_at,created_at) VALUES (?,?,?,?,?,'posted',?,?)")
            .bind(entryId, parsed.data.spaceId, transactionId, user.id, lineDescription, createdAt, createdAt),
          db.prepare("INSERT INTO journal_lines (id,entry_id,account_code,member_id,debit_minor,credit_minor,created_at) VALUES (?,?,?,?,?,?,?)")
            .bind(crypto.randomUUID(), entryId, "asset:cash", member.id, applied, 0, createdAt),
          db.prepare("INSERT INTO journal_lines (id,entry_id,account_code,member_id,debit_minor,credit_minor,created_at) VALUES (?,?,?,?,?,?,?)")
            .bind(crypto.randomUUID(), entryId, "income:contribution", member.id, 0, applied, createdAt),
        );
      }
      if (split.surplusMinor > 0) {
        const transactionId = crypto.randomUUID();
        lastTransactionId = lastTransactionId || transactionId;
        const entryId = crypto.randomUUID();
        const lineDescription = `${description} · مقدّم`;
        statements.push(
          db.prepare("INSERT INTO transactions VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'approved', ?, ?)")
            .bind(transactionId, parsed.data.spaceId, user.id, member.id, "contribution", "advance", split.surplusMinor, lineDescription, lineDescription, createdAt, createdAt),
          db.prepare("UPDATE spaces SET balance_minor = balance_minor + ? WHERE id = ?").bind(split.surplusMinor, parsed.data.spaceId),
          db.prepare("UPDATE members SET extra_minor = extra_minor + ? WHERE id = ? AND space_id = ?").bind(split.surplusMinor, member.id, parsed.data.spaceId),
          db.prepare("INSERT INTO journal_entries (id,space_id,transaction_id,created_by,description,status,occurred_at,created_at) VALUES (?,?,?,?,?,'posted',?,?)")
            .bind(entryId, parsed.data.spaceId, transactionId, user.id, lineDescription, createdAt, createdAt),
          db.prepare("INSERT INTO journal_lines (id,entry_id,account_code,member_id,debit_minor,credit_minor,created_at) VALUES (?,?,?,?,?,?,?)")
            .bind(crypto.randomUUID(), entryId, "asset:cash", member.id, split.surplusMinor, 0, createdAt),
          db.prepare("INSERT INTO journal_lines (id,entry_id,account_code,member_id,debit_minor,credit_minor,created_at) VALUES (?,?,?,?,?,?,?)")
            .bind(crypto.randomUUID(), entryId, "liability:advance", member.id, 0, split.surplusMinor, createdAt),
        );
      }
      if (!statements.length) throw new ApiError(400, "EMPTY_PAYMENT");
      statements.push(prepareAudit(db, { userId: user.id, action: "smart_pay.applied", entityType: "member", entityId: member.id, metadata: { spaceId: parsed.data.spaceId, amountMinor, lastTransactionId }, createdAt }));
      await db.batch(statements);
      if (member.email && lastTransactionId) {
        try {
          const spaceNames = await db.prepare("SELECT name_ar,name_en,currency FROM spaces WHERE id=?")
            .bind(parsed.data.spaceId)
            .first<{ name_ar: string; name_en: string; currency: string }>();
          const { queueMemberPaymentReceiptEmail } = await import("../../../lib/member-receipt-email");
          await queueMemberPaymentReceiptEmail({
            db,
            request,
            member,
            transaction: {
              id: lastTransactionId,
              description_ar: description,
              description_en: description,
              amount_minor: amountMinor,
              occurred_at: createdAt,
            },
            space: spaceNames ?? { name_ar: "محفظة", name_en: "Wallet", currency: space.currency },
            locale: "ar",
          });
        } catch { /* best-effort */ }
      }
    } else if (action === "closeAccountingPeriod") {
      const parsed = z.object({ spaceId: z.string().min(1).max(120), label: z.string().trim().min(2).max(80).optional() }).safeParse(payload);
      if (!parsed.success) throw new ApiError(400, "INVALID_PERIOD");
      await authorizeSpace(db, user, parsed.data.spaceId, "transact", ["household", "trip", "society", "group"]);
      await assertMembersSettledForClose(db, parsed.data.spaceId);
      const createdAt = now();
      const open = await db.prepare("SELECT id,status FROM accounting_periods WHERE space_id=? AND status IN ('open','reopened') ORDER BY starts_at DESC LIMIT 1").bind(parsed.data.spaceId).first<{ id: string; status: string }>();
      let periodId = open?.id;
      if (open) {
        await db.prepare("UPDATE accounting_periods SET status='closed', ends_at=?, closed_at=?, closed_by=?, label=COALESCE(NULLIF(?,''), label) WHERE id=?")
          .bind(createdAt, createdAt, user.id, parsed.data.label ?? "", open.id).run();
      } else {
        periodId = crypto.randomUUID();
        const space = await db.prepare("SELECT name_ar,starts_at,created_at FROM spaces WHERE id=?").bind(parsed.data.spaceId).first<{ name_ar: string; starts_at?: string; created_at: string }>();
        await db.prepare("INSERT INTO accounting_periods (id,space_id,label,starts_at,ends_at,status,closed_at,created_at,closed_by) VALUES (?,?,?,?,?,'closed',?,?,?)")
          .bind(periodId, parsed.data.spaceId, parsed.data.label || `${space?.name_ar ?? "فترة"} · إغلاق`, space?.starts_at || space?.created_at || createdAt, createdAt, createdAt, createdAt, user.id).run();
      }
      await db.batch([
        prepareAudit(db, { userId: user.id, action: "period.closed", entityType: "accounting_period", entityId: periodId ?? parsed.data.spaceId, metadata: { spaceId: parsed.data.spaceId, previousStatus: open?.status ?? "none" }, createdAt }),
        preparePeriodLedgerEvent(db, {
          spaceId: parsed.data.spaceId,
          periodId,
          userId: user.id,
          actorName: user.displayName,
          action: "period.closed",
          entityType: "accounting_period",
          entityId: periodId,
          summaryAr: `${user.displayName} أغلق الفترة المحاسبية`,
          summaryEn: `${user.displayName} closed the accounting period`,
          createdAt,
        }),
      ]);
    } else if (action === "reopenAccountingPeriod") {
      const parsed = z.object({ spaceId: z.string().min(1).max(120), periodId: z.string().min(1).max(120), reason: z.string().trim().max(300).optional() }).safeParse(payload);
      if (!parsed.success) throw new ApiError(400, "INVALID_PERIOD");
      await authorizeSpace(db, user, parsed.data.spaceId, "transact", ["household", "trip", "society", "group"]);
      const period = await db.prepare("SELECT id,status,label FROM accounting_periods WHERE id=? AND space_id=?").bind(parsed.data.periodId, parsed.data.spaceId).first<{ id: string; status: string; label: string }>();
      if (!period) throw new ApiError(404, "PERIOD_NOT_FOUND");
      if (period.status !== "closed") throw new ApiError(409, "PERIOD_NOT_CLOSED");
      const createdAt = now();
      await db.prepare("UPDATE accounting_periods SET status='reopened', reopened_at=?, reopened_by=?, reopen_count=COALESCE(reopen_count,0)+1 WHERE id=?")
        .bind(createdAt, user.id, period.id).run();
      await db.batch([
        prepareAudit(db, { userId: user.id, action: "period.reopened", entityType: "accounting_period", entityId: period.id, metadata: { spaceId: parsed.data.spaceId, reason: parsed.data.reason ?? "", label: period.label }, createdAt }),
        preparePeriodLedgerEvent(db, {
          spaceId: parsed.data.spaceId,
          periodId: period.id,
          userId: user.id,
          actorName: user.displayName,
          action: "period.reopened",
          entityType: "accounting_period",
          entityId: period.id,
          summaryAr: `${user.displayName} أعاد فتح الفترة للتعديل${parsed.data.reason ? ` — ${parsed.data.reason}` : ""}`,
          summaryEn: `${user.displayName} reopened the period for corrections${parsed.data.reason ? ` — ${parsed.data.reason}` : ""}`,
          metadata: { reason: parsed.data.reason ?? "" },
          createdAt,
        }),
      ]);
    } else if (action === "consumeQuota") {
      const parsed = z.object({
        kind: z.enum(["print", "download"]),
        spaceId: z.string().min(1).max(120).optional(),
      }).safeParse(payload);
      if (!parsed.success) throw new ApiError(400, "INVALID_QUOTA");
      let ownerUserId = user.id;
      if (parsed.data.spaceId) {
        const space = await authorizeSpace(db, user, parsed.data.spaceId, "documents:issue");
        ownerUserId = space.owner_user_id;
      } else {
        const { getActivePlanEntitlements } = await import("../../../services/admin/billing-service");
        const entitlements = await getActivePlanEntitlements(db, user.id, { skipSideEffects: true, skipUsage: true });
        if (!actorCanIssueSpaceDocuments("owner", entitlements.features)) {
          throw new ApiError(403, "PLAN_FEATURE_REQUIRED");
        }
      }
      const { consumeQuotaEvent, getActivePlanEntitlements } = await import("../../../services/admin/billing-service");
      let entitlements;
      try {
        entitlements = await consumeQuotaEvent(db, ownerUserId, parsed.data.kind, user.id);
      } catch (error) {
        if (error instanceof ApiError) throw error;
        console.error(JSON.stringify({
          level: "error",
          code: "QUOTA_CONSUME_FAILED",
          message: error instanceof Error ? error.message : String(error),
          at: new Date().toISOString(),
        }));
        entitlements = await getActivePlanEntitlements(db, user.id);
      }
      await completeIdempotency(db, user.id, idempotencyKey, { ok: true });
      claimRef.current = null;
      return Response.json({ ok: true, entitlements }, { headers: { "Cache-Control": "no-store" } });
    } else if (action === "createReceiptShare") {
      const parsed = z.object({
        transactionId: z.string().min(1).max(120),
        locale: z.enum(["ar", "en"]).optional(),
      }).safeParse(payload);
      if (!parsed.success) throw new ApiError(400, "INVALID_RECEIPT");
      const locale = parsed.data.locale ?? "ar";
      const txn = await db.prepare("SELECT * FROM transactions WHERE id=?").bind(parsed.data.transactionId).first<TransactionRow>();
      if (!txn || (txn.status ?? "approved") === "voided") throw new ApiError(404, "RECEIPT_NOT_FOUND");
      const spaceAuth = await authorizeSpace(db, user, txn.space_id, "read");
      const { assertPlanShareFeature } = await import("../../../services/admin/billing-service");
      await assertPlanShareFeature(db, spaceAuth.owner_user_id, "whatsapp", user.id);
      const member = txn.member_id
        ? await db.prepare("SELECT * FROM members WHERE id=?").bind(txn.member_id).first<MemberRow>()
        : null;
      const space = await db.prepare("SELECT name_ar,name_en,currency FROM spaces WHERE id=?").bind(txn.space_id).first<{ name_ar: string; name_en: string; currency: string }>();
      const memberName = member?.display_name || (locale === "ar" ? "العضو" : "Member");
      const shareToken = signReceiptShareToken({ transactionId: txn.id, locale });
      const receiptUrl = `${appOrigin(request)}/r/${encodeURIComponent(shareToken)}`;
      const message = buildReceiptWhatsAppMessage({
        locale,
        memberName,
        description: locale === "ar" ? txn.description_ar : txn.description_en,
        walletName: locale === "ar" ? (space?.name_ar ?? "") : (space?.name_en ?? ""),
        amountLabel: formatMoneyMinor(Number(txn.amount_minor), space?.currency ?? "OMR", locale),
        dateLabel: new Date(txn.occurred_at).toLocaleDateString(locale === "ar" ? "ar-OM" : "en-GB"),
        reference: txn.id.slice(0, 8).toUpperCase(),
        receiptUrl,
      });
      const whatsappNumber = member?.phone ? toWhatsAppNumber(member.phone) : "";
      notification = {
        emailQueued: false,
        whatsappUrl: whatsappShareUrl(whatsappNumber || null, message),
        transactionId: txn.id,
        receiptUrl,
      };
      await completeIdempotency(db, user.id, idempotencyKey, { ok: true, notification });
      claimRef.current = null;
      return Response.json({ ok: true, notification }, { headers: { "Cache-Control": "no-store" } });
    } else if (action === "createMemberStatementShare") {
      const parsed = z.object({
        memberId: z.string().min(1).max(120),
        spaceId: z.string().min(1).max(120).optional(),
        scope: z.enum(["one", "all"]).optional(),
        focus: z.enum(["all", "paid", "spent", "owes", "credit"]).optional(),
        locale: z.enum(["ar", "en"]).optional(),
      }).safeParse(payload);
      if (!parsed.success) throw new ApiError(400, "INVALID_STATEMENT");
      const locale = parsed.data.locale ?? "ar";
      const focus = (parsed.data.focus ?? "all") as MemberLedgerFocus;
      const scope = parsed.data.scope ?? "one";
      const seed = await db.prepare("SELECT * FROM members WHERE id=? AND status='active'").bind(parsed.data.memberId).first<MemberRow>();
      if (!seed) throw new ApiError(404, "MEMBER_NOT_FOUND");
      const seedAuth = await authorizeSpace(db, user, seed.space_id, "read");
      const { assertPlanShareFeature } = await import("../../../services/admin/billing-service");
      await assertPlanShareFeature(db, seedAuth.owner_user_id, "whatsapp", user.id);
      const { linkedMembershipsByPhone } = await import("../../../lib/member-duplicates");
      const readable = await db.prepare(
        `SELECT m.id, m.space_id, m.display_name, m.phone, m.paid_minor, m.due_minor, m.extra_minor, COALESCE(m.addon_minor,0) AS addon_minor,
                s.name_ar, s.name_en, s.currency
         FROM members m JOIN spaces s ON s.id=m.space_id
         WHERE m.status='active' AND s.type IN ('household','trip','society','group')
           AND (s.owner_user_id=? OR EXISTS (SELECT 1 FROM members x WHERE x.space_id=s.id AND x.user_id=? AND x.status='active'))`,
      ).bind(user.id, user.id).all<{
        id: string;
        space_id: string;
        display_name: string;
        phone: string | null;
        paid_minor: number;
        due_minor: number;
        extra_minor: number;
        addon_minor: number;
        name_ar: string;
        name_en: string;
        currency: string;
      }>();
      const linked = linkedMembershipsByPhone(seed, readable.results ?? []);
      const chosen = scope === "one"
        ? (linked.filter((item) => item.id === parsed.data.memberId).length
          ? linked.filter((item) => item.id === parsed.data.memberId)
          : linked.filter((item) => (parsed.data.spaceId ?? seed.space_id) === item.space_id))
        : linked;
      const targets = (chosen.length ? chosen : linked.filter((item) => item.id === seed.id));
      if (!targets.length) throw new ApiError(404, "MEMBER_NOT_FOUND");
      const primary = targets.find((item) => item.id === seed.id) ?? targets[0];
      const shareToken = signMemberStatementToken({
        memberId: primary.id,
        spaceId: primary.space_id,
        memberIds: targets.map((item) => item.id),
        focus,
        locale,
      });
      const statementUrl = `${appOrigin(request)}/s/${encodeURIComponent(shareToken)}`;
      const money = (minor: number, currency: string) => formatMoneyMinor(minor, currency || "OMR", locale);
      const focusLabel = ({
        all: locale === "ar" ? "الكل" : "All",
        paid: locale === "ar" ? "المدفوع" : "Paid",
        spent: locale === "ar" ? "الصرف" : "Spent",
        owes: locale === "ar" ? "عليه" : "Owes",
        credit: locale === "ar" ? "له" : "Credit",
      })[focus];
      const associations = [];
      for (const item of targets) {
        const section = await loadMemberStatementSection(db, item.id, item.space_id, locale, focus);
        associations.push({
          walletName: section?.walletName ?? (locale === "ar" ? item.name_ar : item.name_en),
          paidLabel: section?.paidLabel ?? money(Number(item.paid_minor) || 0, item.currency),
          owesLabel: section?.owesLabel ?? money(0, item.currency),
          creditLabel: section?.creditLabel ?? money(0, item.currency),
          payInstruction: section?.payInstruction || "",
        });
      }
      const message = buildMemberStatementWhatsAppMessage({
        locale,
        memberName: primary.display_name,
        walletName: associations[0]?.walletName ?? "",
        focusLabel,
        paidLabel: associations[0]?.paidLabel ?? money(0, "OMR"),
        owesLabel: associations[0]?.owesLabel ?? money(0, "OMR"),
        creditLabel: associations[0]?.creditLabel ?? money(0, "OMR"),
        statementUrl,
        scope: targets.length > 1 ? "all" : "one",
        associations,
        payInstruction: associations[0]?.payInstruction || "",
      });
      const whatsappNumber = (targets.find((item) => item.phone)?.phone || primary.phone) ? toWhatsAppNumber(targets.find((item) => item.phone)?.phone || primary.phone || "") : "";
      if (!whatsappNumber) throw new ApiError(400, "MEMBER_PHONE_MISSING");
      notification = {
        emailQueued: false,
        whatsappUrl: whatsappShareUrl(whatsappNumber, message),
        transactionId: primary.id,
        receiptUrl: statementUrl,
      };
      await completeIdempotency(db, user.id, idempotencyKey, { ok: true, notification });
      claimRef.current = null;
      return Response.json({ ok: true, notification }, { headers: { "Cache-Control": "no-store" } });
    } else if (action === "createAssociationStatementShare") {
      const parsed = z.object({
        spaceId: z.string().min(1).max(120),
        filter: z.enum(["full", "valid", "voided", "all"]).optional(),
        locale: z.enum(["ar", "en"]).optional(),
        phone: z.string().max(40).optional(),
        sheetKind: z.enum(["movements", "dues", "dues_paid", "dues_owing"]).optional(),
      }).safeParse(payload);
      if (!parsed.success) throw new ApiError(400, "INVALID_STATEMENT");
      const locale = parsed.data.locale ?? "ar";
      const filter = (parsed.data.filter ?? "full") as StatementTxnFilter;
      const sheetKind = parsed.data.sheetKind ?? "movements";
      const spaceAuth = await authorizeSpace(db, user, parsed.data.spaceId, "read");
      const { assertPlanShareFeature } = await import("../../../services/admin/billing-service");
      await assertPlanShareFeature(db, spaceAuth.owner_user_id, "whatsapp", user.id);
      const space = await db.prepare("SELECT id,name_ar,name_en,currency,balance_minor,statement_copy_json FROM spaces WHERE id=?")
        .bind(parsed.data.spaceId)
        .first<{ id: string; name_ar: string; name_en: string; currency: string; balance_minor: number; statement_copy_json?: string | null }>();
      if (!space) throw new ApiError(404, "WALLET_NOT_FOUND");
      const shareToken = signAssociationStatementToken({
        spaceId: space.id,
        filter,
        locale,
        sheetKind,
      });
      const statementUrl = `${appOrigin(request)}/s/${encodeURIComponent(shareToken)}`;
      const filterLabel = ({
        movements: locale === "ar" ? "كشف كامل وعام" : "Full general statement",
        dues: locale === "ar" ? "متأخرات الأعضاء حتى نهاية الشهر الحالي" : "Member arrears to current month",
        dues_paid: locale === "ar" ? "المسدّدون فقط" : "Payers only",
        dues_owing: locale === "ar" ? "المترتبة عليهم مبالغ فقط" : "Owing members only",
      })[sheetKind];
      const walletName = locale === "ar" ? space.name_ar : space.name_en;
      const attachOverride = resolveWhatsAppAttach(
        parseSpaceStatementCopy(space.statement_copy_json),
        locale,
        sheetKind as AssociationSheetCopyKind,
        walletName,
        statementUrl,
      );
      const currency = space.currency || "OMR";
      const txnCount = await db.prepare("SELECT COUNT(*) AS count FROM transactions WHERE space_id=?").bind(space.id).first<{ count: number }>();
      const expenseRow = await db.prepare(
        `SELECT COALESCE(SUM(amount_minor),0) AS total FROM transactions
         WHERE space_id=? AND status='approved' AND kind IN ('expense','reimbursement')`,
      ).bind(space.id).first<{ total: number }>();
      const holdingsRow = await db.prepare(
        "SELECT COALESCE(SUM(amount_minor),0) AS total FROM space_holdings WHERE space_id=? AND status='active'",
      ).bind(space.id).first<{ total: number }>().catch(() => ({ total: 0 }));
      const [membersRoster, installmentRoster] = await Promise.all([
        db.prepare(
          `SELECT id, due_minor, paid_minor, COALESCE(dues_exempt,0) AS dues_exempt
           FROM members WHERE space_id=? AND status='active'`,
        ).bind(space.id).all<{ id: string; due_minor: number; paid_minor: number; dues_exempt: number }>(),
        db.prepare(
          `SELECT member_id, id, period_index, period_key, due_at, amount_minor, paid_minor, status
           FROM member_installments WHERE space_id=?`,
        ).bind(space.id).all<{
          member_id: string;
          id: string;
          period_index: number;
          period_key: string;
          due_at: string | null;
          amount_minor: number;
          paid_minor: number;
          status: string;
        }>(),
      ]);
      const duesSummary = summarizeAssociationArrears(
        membersRoster.results ?? [],
        (installmentRoster.results ?? []).map((row) => ({ ...row, due_at: row.due_at ?? undefined })),
      );
      const cash = Number(space.balance_minor) || 0;
      const holdingsMinor = Number(holdingsRow?.total ?? 0);
      const available = cash + holdingsMinor;
      const expenses = Number(expenseRow?.total ?? 0);
      const paid = (membersRoster.results ?? []).reduce((sum, row) => sum + (Number(row.paid_minor) || 0), 0);
      const arrears = duesSummary.arrearsMinor;
      const lateCount = duesSummary.lateCount;
      const committedCount = duesSummary.committedCount;
      const message = buildAssociationStatementWhatsAppMessage({
        locale,
        walletName,
        filterLabel,
        balanceLabel: formatMoneyMinor(cash, currency, locale),
        movementsLabel: String(Number(txnCount?.count ?? 0)),
        statementUrl,
        sheetKind,
        attachOverride,
        availableLabel: formatMoneyMinor(available, currency, locale),
        expensesLabel: formatMoneyMinor(expenses, currency, locale),
        paidLabel: formatMoneyMinor(paid, currency, locale),
        arrearsLabel: arrears > 0 ? formatDebitMoneyMinor(arrears, currency, locale) : formatMoneyMinor(0, currency, locale),
        lateMembersLabel: String(lateCount),
        committedMembersLabel: String(committedCount),
      });
      const whatsappNumber = parsed.data.phone ? toWhatsAppNumber(parsed.data.phone) : "";
      notification = {
        emailQueued: false,
        whatsappUrl: whatsappShareUrl(whatsappNumber || null, message),
        transactionId: space.id,
        receiptUrl: statementUrl,
      };
      await writeAudit(db, {
        userId: user.id,
        action: "statement.association_share",
        entityType: "space",
        entityId: space.id,
        metadata: { spaceId: space.id, filter, sheetKind, locale },
      }).catch(() => {});
      await completeIdempotency(db, user.id, idempotencyKey, { ok: true, notification });
      claimRef.current = null;
      return Response.json({ ok: true, notification }, { headers: { "Cache-Control": "no-store" } });
    } else if (action === "listSpaceAudit") {
      const parsed = z.object({
        spaceId: z.string().min(1).max(120),
        limit: z.number().int().min(1).max(100).optional(),
        q: z.string().trim().max(80).optional(),
      }).safeParse(payload);
      if (!parsed.success) throw new ApiError(400, "INVALID_AUDIT");
      await authorizeSpace(db, user, parsed.data.spaceId, "read");
      const limit = parsed.data.limit ?? 40;
      const q = parsed.data.q?.trim() ?? "";
      const likeSpace = `%"spaceId":"${parsed.data.spaceId}"%`;
      const rows = q
        ? await db.prepare(`
            SELECT id, user_id, action, entity_type, entity_id, metadata_json, created_at
            FROM audit_logs
            WHERE (entity_id=? OR metadata_json LIKE ?)
              AND (action LIKE ? OR entity_type LIKE ? OR entity_id LIKE ? OR COALESCE(metadata_json,'') LIKE ?)
            ORDER BY created_at DESC
            LIMIT ?
          `).bind(
            parsed.data.spaceId,
            likeSpace,
            `%${q}%`,
            `%${q}%`,
            `%${q}%`,
            `%${q}%`,
            limit,
          ).all<{
            id: string;
            user_id: string;
            action: string;
            entity_type: string;
            entity_id: string;
            metadata_json: string | null;
            created_at: string;
          }>()
        : await db.prepare(`
            SELECT id, user_id, action, entity_type, entity_id, metadata_json, created_at
            FROM audit_logs
            WHERE entity_id=? OR metadata_json LIKE ?
            ORDER BY created_at DESC
            LIMIT ?
          `).bind(parsed.data.spaceId, likeSpace, limit).all<{
            id: string;
            user_id: string;
            action: string;
            entity_type: string;
            entity_id: string;
            metadata_json: string | null;
            created_at: string;
          }>();
      const response = {
        ok: true,
        audit: (rows.results ?? []).map((row) => ({
          id: row.id,
          userId: row.user_id,
          action: row.action,
          entityType: row.entity_type,
          entityId: row.entity_id,
          createdAt: row.created_at,
          metadata: (() => {
            try { return JSON.parse(row.metadata_json || "{}"); } catch { return {}; }
          })(),
        })),
        q: q || null,
      };
      await completeIdempotency(db, user.id, idempotencyKey, response);
      claimRef.current = null;
      return Response.json(response, { headers: { "Cache-Control": "no-store" } });
    } else if (action === "sendMemberStatementEmails") {
      const parsed = z.object({
        spaceId: z.string().min(1).max(120),
        transactionId: z.string().min(1).max(120).optional(),
        memberId: z.string().min(1).max(120).optional(),
        locale: z.enum(["ar", "en"]).optional(),
      }).safeParse(payload);
      if (!parsed.success) throw new ApiError(400, "INVALID_STATEMENT");
      const locale = parsed.data.locale ?? "ar";
      const spaceAuth = await authorizeSpace(db, user, parsed.data.spaceId, "read");
      const { assertPlanShareFeature } = await import("../../../services/admin/billing-service");
      await assertPlanShareFeature(db, spaceAuth.owner_user_id, "email", user.id);
      let transactionNote: { description: string; amountMinor: number; occurredAt: string } | undefined;
      if (parsed.data.transactionId) {
        const txn = await db.prepare("SELECT description_ar,description_en,amount_minor,occurred_at FROM transactions WHERE id=? AND space_id=?")
          .bind(parsed.data.transactionId, parsed.data.spaceId)
          .first<{ description_ar: string; description_en: string; amount_minor: number; occurred_at: string }>();
        if (txn) {
          transactionNote = {
            description: locale === "ar" ? txn.description_ar : txn.description_en,
            amountMinor: Number(txn.amount_minor),
            occurredAt: txn.occurred_at,
          };
        }
      }
      const { queueSpaceMemberStatementEmails } = await import("../../../lib/member-statement-email");
      const result = await queueSpaceMemberStatementEmails({
        db,
        request,
        spaceId: parsed.data.spaceId,
        ownerUserId: spaceAuth.owner_user_id,
        transaction: transactionNote,
        memberIds: parsed.data.memberId ? [parsed.data.memberId] : undefined,
        locale,
        requireEmailFeature: true,
      });
      notification = {
        emailQueued: result.queued > 0,
        statementsQueued: result.queued,
        statementsSkipped: result.skipped,
        spaceId: parsed.data.spaceId,
      };
      await completeIdempotency(db, user.id, idempotencyKey, { ok: true, notification });
      claimRef.current = null;
      return Response.json({ ok: true, notification }, { headers: { "Cache-Control": "no-store" } });
    } else if (action === "sendReceipt") {
      const parsed = z.object({
        memberId: z.string().min(1).max(120),
        transactionId: z.string().min(1).max(120).optional(),
        channel: z.enum(["email", "whatsapp", "both"]),
        locale: z.enum(["ar", "en"]).optional(),
      }).safeParse(payload);
      if (!parsed.success) throw new ApiError(400, "INVALID_RECEIPT");
      const locale = parsed.data.locale ?? "ar";
      const member = await db.prepare("SELECT * FROM members WHERE id=? AND status='active'").bind(parsed.data.memberId).first<MemberRow>();
      if (!member) throw new ApiError(404, "MEMBER_NOT_FOUND");
      const spaceAuth = await authorizeSpace(db, user, member.space_id, "read");
      const { assertPlanShareFeature } = await import("../../../services/admin/billing-service");
      if (parsed.data.channel === "email" || parsed.data.channel === "both") {
        await assertPlanShareFeature(db, spaceAuth.owner_user_id, "email", user.id);
      }
      if (parsed.data.channel === "whatsapp" || parsed.data.channel === "both") {
        await assertPlanShareFeature(db, spaceAuth.owner_user_id, "whatsapp", user.id);
      }
      const txn = parsed.data.transactionId
        ? await db.prepare("SELECT * FROM transactions WHERE id=? AND member_id=?").bind(parsed.data.transactionId, member.id).first<TransactionRow>()
        : await db.prepare("SELECT * FROM transactions WHERE member_id=? AND status<>'voided' ORDER BY occurred_at DESC LIMIT 1").bind(member.id).first<TransactionRow>();
      if (!txn) throw new ApiError(404, "RECEIPT_NOT_FOUND");
      const space = await db.prepare("SELECT name_ar,name_en,currency FROM spaces WHERE id=?").bind(member.space_id).first<{ name_ar: string; name_en: string; currency: string }>();
      const shareToken = signReceiptShareToken({ transactionId: txn.id, locale });
      const receiptUrl = `${appOrigin(request)}/r/${encodeURIComponent(shareToken)}`;
      const message = buildReceiptWhatsAppMessage({
        locale,
        memberName: member.display_name,
        description: locale === "ar" ? txn.description_ar : txn.description_en,
        walletName: locale === "ar" ? (space?.name_ar ?? "") : (space?.name_en ?? ""),
        amountLabel: formatMoneyMinor(Number(txn.amount_minor), space?.currency ?? "OMR", locale),
        dateLabel: new Date(txn.occurred_at).toLocaleDateString(locale === "ar" ? "ar-OM" : "en-GB"),
        reference: txn.id.slice(0, 8).toUpperCase(),
        receiptUrl,
      });
      const createdAt = now();
      if (parsed.data.channel === "email" || parsed.data.channel === "both") {
        if (!member.email) throw new ApiError(400, "MEMBER_EMAIL_MISSING");
        const outboxId = crypto.randomUUID();
        await db.prepare("INSERT INTO email_outbox (id,recipient,template,payload_json,status,created_at) VALUES (?,?,?,?,'pending',?)")
          .bind(outboxId, member.email, "member_receipt", JSON.stringify({ displayName: member.display_name, message, html: message.replaceAll("\n", "<br/>"), transactionId: txn.id, receiptUrl, link: receiptUrl }), createdAt).run();
        const { flushOutboxByIds } = await import("../../../lib/email-provider");
        await flushOutboxByIds(db, [outboxId]).catch(() => {});
      }
      const whatsappNumber = member.phone ? toWhatsAppNumber(member.phone) : "";
      if ((parsed.data.channel === "whatsapp" || parsed.data.channel === "both") && !whatsappNumber) throw new ApiError(400, "MEMBER_PHONE_MISSING");
      notification = {
        emailQueued: parsed.data.channel !== "whatsapp",
        whatsappUrl: whatsappNumber ? whatsappShareUrl(whatsappNumber, message) : null,
        transactionId: txn.id,
        receiptUrl,
      };
      await completeIdempotency(db, user.id, idempotencyKey, { ok: true, notification });
      claimRef.current = null;
      return Response.json({ ok: true, notification }, { headers: { "Cache-Control": "no-store" } });
    } else if (action === "updateUserProfile") {
      const parsed = z.object({
        displayName: z.string().trim().min(2).max(80),
        avatarUrl: z.string().max(400_000).nullable().optional(),
      }).safeParse(payload);
      if (!parsed.success) throw new ApiError(400, "INVALID_PROFILE");
      if (parsed.data.avatarUrl) {
        if (!/^data:image\/(jpeg|jpg|png|webp);base64,/i.test(parsed.data.avatarUrl)) throw new ApiError(400, "INVALID_PHOTO");
      }
      const createdAt = now();
      await db.batch([
        db.prepare("UPDATE users SET display_name=?, avatar_url=? WHERE id=?")
          .bind(parsed.data.displayName, parsed.data.avatarUrl ?? null, user.id),
        prepareAudit(db, { userId: user.id, action: "user.profile_updated", entityType: "user", entityId: user.id, metadata: { displayName: parsed.data.displayName, hasPhoto: Boolean(parsed.data.avatarUrl) }, createdAt }),
      ]);
      user.displayName = parsed.data.displayName;
      user.avatarUrl = parsed.data.avatarUrl ?? null;
    } else if (action === "importSocietyPack") {
      assertApiScope(user, "wallets:write");
      const parsed = z.object({
        pack: z.unknown(),
      }).safeParse(payload);
      if (!parsed.success) throw new ApiError(400, "INVALID_PACK");
      const { parseSocietyImportPack } = await import("../../../lib/society-import");
      const { applySocietyImportPack } = await import("../../../lib/society-import-apply");
      let pack;
      try {
        pack = parseSocietyImportPack(parsed.data.pack);
      } catch (error) {
        const code = error instanceof Error ? error.message : "INVALID_PACK";
        throw new ApiError(400, code.startsWith("INVALID") || code.startsWith("TOO_") ? code : "INVALID_PACK");
      }
      const result = await applySocietyImportPack(db, user, pack);
      await completeIdempotency(db, user.id, idempotencyKey, result);
      claimRef.current = null;
      return Response.json(result, { headers: { "Cache-Control": "no-store" } });
    } else throw new ApiError(400, "UNSUPPORTED_ACTION");

    // Mutations must return immediately — client already holds the full dashboard from GET
    // and applies optimistic patches. Never reload the whole board after a write.
    let revision = "";
    try {
      revision = await readDashboardRevision(db, user.id);
    } catch { /* optional */ }
    const response = {
      ok: true,
      revision,
      ...(notification ? { notification } : {}),
    };
    await completeIdempotency(db, user.id, idempotencyKey, response);
    claimRef.current = null;
    return Response.json(response, { headers: { "Cache-Control": "no-store" } });
    });
  } catch (error) {
    if (claimRef.current) {
      try { await releaseIdempotency(claimRef.current.db, claimRef.current.userId, claimRef.current.key); } catch { /* maintenance job will clean stale claims */ }
    }
    return errorResponse(error);
  }
}
