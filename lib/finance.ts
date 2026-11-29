export type CircleMode = "manual" | "round_robin" | "draw" | "alphabetical" | "hierarchical";
export type CircleMember = { id: string; name: string };

function hex(bytes: ArrayBuffer) {
  return Array.from(new Uint8Array(bytes), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function digest(value: string) {
  return hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)));
}

export async function buildCircleOrder(members: CircleMember[], mode: CircleMode, options: { seed?: string; previousRecipientId?: string } = {}) {
  if (!members.length) return { members: [], seedHash: null };
  const copy = [...members];
  if (mode === "alphabetical") copy.sort((a, b) => a.name.localeCompare(b.name, "ar", { sensitivity: "base" }));
  if (mode === "hierarchical" && options.previousRecipientId) {
    const index = copy.findIndex((member) => member.id === options.previousRecipientId);
    if (index >= 0) copy.push(...copy.splice(index, 1));
  }
  if (mode === "round_robin" && options.previousRecipientId) {
    const index = copy.findIndex((member) => member.id === options.previousRecipientId);
    if (index >= 0) copy.push(...copy.splice(0, index + 1));
  }
  if (mode !== "draw") return { members: copy, seedHash: null };
  const seed = options.seed || crypto.randomUUID();
  const ranked = await Promise.all(copy.map(async (member) => ({ member, rank: await digest(`${seed}:${member.id}`) })));
  ranked.sort((a, b) => a.rank.localeCompare(b.rank));
  return { members: ranked.map((item) => item.member), seedHash: await digest(seed) };
}

export function splitEvenly(amountMinor: number, memberIds: string[]) {
  if (!Number.isSafeInteger(amountMinor) || amountMinor <= 0 || memberIds.length === 0) throw new Error("INVALID_SPLIT");
  const base = Math.floor(amountMinor / memberIds.length);
  let remainder = amountMinor % memberIds.length;
  return memberIds.map((memberId) => ({ memberId, shareMinor: base + (remainder-- > 0 ? 1 : 0) }));
}

/**
 * Who bears an expense. New bills default to current members; edits keep the
 * people already on the split so a late joiner does not inherit old tickets.
 */
export function resolveExpenseSplitMembers(input: {
  requestedIds?: string[] | null;
  existingIds?: string[] | null;
  fallbackIds: string[];
}): string[] {
  const fallbackIds = [...input.fallbackIds];
  const allowed = new Set(fallbackIds);
  const inJoinOrder = (ids: string[] | null | undefined) => {
    if (ids == null) return null;
    const wanted = new Set(ids.filter((id) => allowed.has(id)));
    return fallbackIds.filter((id) => wanted.has(id));
  };

  if (input.requestedIds !== undefined && input.requestedIds !== null) {
    const requested = inJoinOrder(input.requestedIds) ?? [];
    if (!requested.length) throw new Error("INVALID_SPLIT");
    return requested;
  }
  const existing = inJoinOrder(input.existingIds);
  if (existing?.length) return existing;
  if (!fallbackIds.length) throw new Error("INVALID_SPLIT");
  return fallbackIds;
}

/** Shared amount split evenly, then extra amounts stacked on chosen people. */
export function composeExpenseShares(input: {
  sharedMinor?: number;
  sharedMemberIds?: string[];
  extras?: Array<{ memberId: string; amountMinor: number }>;
  allowedIds: string[];
}): { totalMinor: number; splits: Array<{ memberId: string; shareMinor: number }> } {
  const allowed = new Set(input.allowedIds);
  const shares = new Map<string, number>();
  const add = (memberId: string, amountMinor: number) => {
    if (!allowed.has(memberId) || !Number.isSafeInteger(amountMinor) || amountMinor < 0) throw new Error("INVALID_SPLIT");
    if (amountMinor === 0) return;
    shares.set(memberId, (shares.get(memberId) ?? 0) + amountMinor);
  };

  const sharedMinor = input.sharedMinor ?? 0;
  if (!Number.isSafeInteger(sharedMinor) || sharedMinor < 0) throw new Error("INVALID_SPLIT");
  const sharedIds = (input.sharedMemberIds ?? []).filter((id) => allowed.has(id));
  if (sharedMinor > 0) {
    if (!sharedIds.length) throw new Error("INVALID_SPLIT");
    for (const row of splitEvenly(sharedMinor, sharedIds)) add(row.memberId, row.shareMinor);
  }

  for (const extra of input.extras ?? []) add(extra.memberId, extra.amountMinor);

  const splits = input.allowedIds
    .filter((id) => (shares.get(id) ?? 0) > 0)
    .map((memberId) => ({ memberId, shareMinor: shares.get(memberId)! }));
  const totalMinor = splits.reduce((sum, row) => sum + row.shareMinor, 0);
  if (!splits.length || totalMinor <= 0) throw new Error("INVALID_SPLIT");
  return { totalMinor, splits };
}

/** Total bill: a shared slice on everyone, remainder split among chosen people. */
export function composeSharedRemainder(input: {
  totalMinor: number;
  sharedMinor: number;
  remainderMemberIds: string[];
  allowedIds: string[];
}) {
  if (!Number.isSafeInteger(input.totalMinor) || input.totalMinor <= 0) throw new Error("INVALID_AMOUNT");
  if (!Number.isSafeInteger(input.sharedMinor) || input.sharedMinor < 0 || input.sharedMinor > input.totalMinor) {
    throw new Error("INVALID_SPLIT");
  }
  const remainderMinor = input.totalMinor - input.sharedMinor;
  const remainderIds = input.allowedIds.filter((id) => input.remainderMemberIds.includes(id));
  if (remainderMinor > 0 && remainderIds.length === 0) throw new Error("INVALID_SPLIT");
  return composeExpenseShares({
    sharedMinor: input.sharedMinor,
    sharedMemberIds: input.allowedIds,
    extras: remainderMinor > 0
      ? splitEvenly(remainderMinor, remainderIds).map((row) => ({ memberId: row.memberId, amountMinor: row.shareMinor }))
      : [],
    allowedIds: input.allowedIds,
  });
}

/** Reconstruct الكل vs اختيار من القائمة from saved shares. Equal among a subset is mixed, not everyone. */
export function inferSharedRemainder(
  splits: Array<{ member_id: string; share_minor: number }>,
  memberIds: string[],
): { mode: "equal" | "mixed"; sharedMinor: number; remainderIds: string[] } {
  if (!splits.length || !memberIds.length) return { mode: "equal", sharedMinor: 0, remainderIds: [] };
  const byId = new Map(splits.map((row) => [row.member_id, row.share_minor]));
  const present = memberIds.filter((id) => (byId.get(id) ?? 0) > 0);
  if (!present.length) return { mode: "equal", sharedMinor: 0, remainderIds: [] };
  const values = present.map((id) => byId.get(id)!);
  const equalAmongPresent = Math.max(...values) - Math.min(...values) <= 1;
  const everyone = present.length === memberIds.length;
  if (equalAmongPresent && everyone) return { mode: "equal", sharedMinor: 0, remainderIds: present };
  if (!everyone) return { mode: "mixed", sharedMinor: 0, remainderIds: present };
  const minShare = Math.min(...values);
  const remainderIds = present.filter((id) => byId.get(id)! - minShare > 1);
  const extraMinor = remainderIds.reduce((sum, id) => sum + (byId.get(id)! - minShare), 0);
  const totalMinor = values.reduce((sum, value) => sum + value, 0);
  return { mode: "mixed", sharedMinor: Math.max(0, totalMinor - extraMinor), remainderIds };
}

/** Take a slice of a bill (e.g. 300 from a 331 ticket) in proportion to each member’s share. */
export function takeShareSlice(
  splits: Array<{ memberId: string; shareMinor: number }>,
  takeMinor: number,
): {
  taken: Array<{ memberId: string; shareMinor: number }>;
  rest: Array<{ memberId: string; shareMinor: number }>;
} {
  const total = splits.reduce((sum, row) => sum + row.shareMinor, 0);
  if (!Number.isSafeInteger(takeMinor) || takeMinor <= 0 || takeMinor > total || total <= 0) {
    throw new Error("INVALID_SPLIT");
  }
  if (takeMinor === total) {
    return { taken: splits.map((row) => ({ ...row })), rest: [] };
  }
  const ranked = splits.map((row) => {
    const exact = (row.shareMinor * takeMinor) / total;
    const floor = Math.floor(exact);
    return { memberId: row.memberId, original: row.shareMinor, shareMinor: floor, remainder: exact - floor };
  });
  let leftover = takeMinor - ranked.reduce((sum, row) => sum + row.shareMinor, 0);
  const byRemainder = [...ranked].sort((left, right) => right.remainder - left.remainder || left.memberId.localeCompare(right.memberId));
  for (const row of byRemainder) {
    if (leftover <= 0) break;
    row.shareMinor += 1;
    leftover -= 1;
  }
  const takenById = new Map(ranked.map((row) => [row.memberId, row.shareMinor]));
  const taken = splits
    .map((row) => ({ memberId: row.memberId, shareMinor: takenById.get(row.memberId) ?? 0 }))
    .filter((row) => row.shareMinor > 0);
  const rest = splits
    .map((row) => ({ memberId: row.memberId, shareMinor: row.shareMinor - (takenById.get(row.memberId) ?? 0) }))
    .filter((row) => row.shareMinor > 0);
  if (!taken.length || !rest.length) throw new Error("INVALID_SPLIT");
  return { taken, rest };
}

/**
 * How much of a bill the common fund can cover without going negative.
 * 400 cash + 300 bill → all fund. 100 cash + 150 bill → 100 fund + 50 member.
 */
export function coverBillFromFundCash(input: { billMinor: number; fundCashMinor: number }): {
  mode: "fund" | "member" | "split";
  fundMinor: number;
  memberMinor: number;
} {
  if (!Number.isSafeInteger(input.billMinor) || input.billMinor <= 0) throw new Error("INVALID_AMOUNT");
  const cash = Math.max(0, Number.isFinite(Number(input.fundCashMinor)) ? Math.trunc(Number(input.fundCashMinor)) : 0);
  if (cash <= 0) return { mode: "member", fundMinor: 0, memberMinor: input.billMinor };
  if (input.billMinor <= cash) return { mode: "fund", fundMinor: input.billMinor, memberMinor: 0 };
  return { mode: "split", fundMinor: cash, memberMinor: input.billMinor - cash };
}

export function fundChargeFits(fundMinor: number, availableMinor: number) {
  if (!Number.isSafeInteger(fundMinor) || fundMinor < 0) return false;
  const available = Math.max(0, Number.isFinite(Number(availableMinor)) ? Math.trunc(Number(availableMinor)) : 0);
  return fundMinor <= available;
}

export type Balance = { memberId: string; balanceMinor: number };

function byLargestThenId<T extends { memberId: string; balanceMinor: number }>(left: T, right: T) {
  return right.balanceMinor - left.balanceMinor || left.memberId.localeCompare(right.memberId);
}

/** Greedy netting: each debtor clears the current creditor fully, leftover goes to the next person. */
export function minimizeSettlements(balances: Balance[]) {
  const creditors = balances.filter((item) => item.balanceMinor > 0).map((item) => ({ ...item })).sort(byLargestThenId);
  const debtors = balances
    .filter((item) => item.balanceMinor < 0)
    .map((item) => ({ memberId: item.memberId, balanceMinor: -item.balanceMinor }))
    .sort(byLargestThenId);
  const settlements: { fromMemberId: string; toMemberId: string; amountMinor: number }[] = [];
  let debtorIndex = 0;
  let creditorIndex = 0;
  while (debtorIndex < debtors.length && creditorIndex < creditors.length) {
    const debtor = debtors[debtorIndex];
    const creditor = creditors[creditorIndex];
    const amountMinor = Math.min(debtor.balanceMinor, creditor.balanceMinor);
    if (amountMinor > 0) settlements.push({ fromMemberId: debtor.memberId, toMemberId: creditor.memberId, amountMinor });
    debtor.balanceMinor -= amountMinor;
    creditor.balanceMinor -= amountMinor;
    if (debtor.balanceMinor === 0) debtorIndex += 1;
    if (creditor.balanceMinor === 0) creditorIndex += 1;
  }
  return settlements;
}

/** Pocket-paid trip expenses only: paid minus share. Fund expenses are excluded. */
export function netTripMemberBalances(input: {
  memberIds: string[];
  expenses: Array<{ id: string; paid_by_member_id: string; amount_minor: number; paid_from?: string | null }>;
  splits: Array<{ expense_id: string; member_id: string; share_minor: number }>;
}): Balance[] {
  const live = input.expenses.filter((expense) => String(expense.paid_from ?? "member") !== "common_fund");
  const liveIds = new Set(live.map((expense) => expense.id));
  const map = new Map(input.memberIds.map((id) => [id, 0]));
  for (const expense of live) {
    if (!map.has(expense.paid_by_member_id)) continue;
    map.set(expense.paid_by_member_id, (map.get(expense.paid_by_member_id) ?? 0) + (Number(expense.amount_minor) || 0));
  }
  for (const split of input.splits) {
    if (!liveIds.has(split.expense_id) || !map.has(split.member_id)) continue;
    map.set(split.member_id, (map.get(split.member_id) ?? 0) - (Number(split.share_minor) || 0));
  }
  return [...map.entries()].map(([memberId, balanceMinor]) => ({ memberId, balanceMinor }));
}

/** Settled transfers reduce remaining net: payer’s debt drops, payee’s credit drops. */
export function applySettledTransfers(
  balances: Balance[],
  settled: Array<{ fromMemberId: string; toMemberId: string; amountMinor: number }>,
): Balance[] {
  const map = new Map(balances.map((item) => [item.memberId, item.balanceMinor]));
  for (const row of settled) {
    const amount = Number(row.amountMinor) || 0;
    if (amount <= 0) continue;
    if (map.has(row.fromMemberId)) map.set(row.fromMemberId, (map.get(row.fromMemberId) ?? 0) + amount);
    if (map.has(row.toMemberId)) map.set(row.toMemberId, (map.get(row.toMemberId) ?? 0) - amount);
  }
  return [...map.entries()].map(([memberId, balanceMinor]) => ({ memberId, balanceMinor }));
}

export function validateJournal(lines: { debitMinor: number; creditMinor: number }[]) {
  if (lines.length < 2) return false;
  const debit = lines.reduce((sum, line) => sum + line.debitMinor, 0);
  const credit = lines.reduce((sum, line) => sum + line.creditMinor, 0);
  return debit > 0 && debit === credit && lines.every((line) =>
    Number.isSafeInteger(line.debitMinor) && Number.isSafeInteger(line.creditMinor) &&
    ((line.debitMinor > 0 && line.creditMinor === 0) || (line.creditMinor > 0 && line.debitMinor === 0)));
}

/** How surplus above the mandatory contribution is booked. */
export type ExtraPolicy = "personal_reserve" | "voluntary_to_fund" | "advance_credit";

/**
 * Foundation rule for member payments:
 * 1) Apply cash against outstanding dues first (full remaining claim, not only one month).
 * 2) Any remainder is treated as advance (مقدم) by default.
 *
 * Example: remaining due 240, receive 100 → mandatory 100, surplus 0.
 * Example: remaining due 0, receive 50 → mandatory 0, surplus 50 as advance.
 * Example: remaining due 40, receive 100 → mandatory 40, surplus 60 as advance.
 */
export function splitContributionPayment(
  receivedMinor: number,
  monthlyPlanMinor: number,
  options: { remainingDueMinor?: number; extraPolicy?: ExtraPolicy } = {},
) {
  if (!Number.isSafeInteger(receivedMinor) || receivedMinor <= 0) throw new Error("INVALID_AMOUNT");
  if (!Number.isSafeInteger(monthlyPlanMinor) || monthlyPlanMinor < 0) throw new Error("INVALID_PLAN");
  const remainingDue = options.remainingDueMinor;
  if (remainingDue !== undefined && (!Number.isSafeInteger(remainingDue) || remainingDue < 0)) {
    throw new Error("INVALID_REMAINING_DUE");
  }
  // When remaining due is provided, apply against the full outstanding claim.
  // Monthly plan is only a fallback when remaining due is unknown.
  const mandatoryCap = remainingDue === undefined ? monthlyPlanMinor : remainingDue;
  const mandatoryMinor = Math.min(receivedMinor, mandatoryCap);
  const surplusMinor = receivedMinor - mandatoryMinor;
  const extraPolicy = options.extraPolicy
    ?? (remainingDue !== undefined ? "advance_credit" : "personal_reserve");
  return {
    receivedMinor,
    mandatoryMinor,
    surplusMinor,
    extraPolicy,
    commonFundDeltaMinor: mandatoryMinor + (extraPolicy === "voluntary_to_fund" || extraPolicy === "advance_credit" ? surplusMinor : 0),
    personalReserveDeltaMinor: extraPolicy === "personal_reserve" ? surplusMinor : 0,
    advanceCreditMinor: extraPolicy === "advance_credit" ? surplusMinor : 0,
  };
}

function asMinor(value: unknown) {
  const n = typeof value === "bigint" ? Number(value) : Number(value);
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.round(n));
}

export function extraAddonMinorFromTransactions(
  memberId: string,
  spaceId: string,
  transactions: Array<{
    member_id?: string | null;
    space_id?: string;
    status?: string;
    allocation?: string;
    kind: string;
    amount_minor: number;
    description_ar?: string;
  }>,
) {
  let total = 0;
  for (const txn of transactions) {
    if (txn.member_id !== memberId || txn.space_id !== spaceId) continue;
    if ((txn.status ?? "approved") !== "approved") continue;
    if (txn.allocation !== "extra") continue;
    if (txn.kind === "expense") total += asMinor(txn.amount_minor);
    else if (txn.kind === "income" && txn.description_ar === "تسوية حصة مصروف للصندوق") total += asMinor(txn.amount_minor);
  }
  return total;
}

/** Offset credit (له) against debit (عليه) so the member is not asked to pay cash already held for them. */
export function netMemberClaim(debitMinor: number, creditMinor: number) {
  const debit = asMinor(debitMinor);
  const credit = asMinor(creditMinor);
  const reservedMinor = Math.min(debit, credit);
  return {
    grossDebitMinor: debit,
    grossCreditMinor: credit,
    reservedMinor,
    debitMinor: debit - reservedMinor,
    creditMinor: credit - reservedMinor,
  };
}

/** Cash the group already holds for the member (reserve + advance), before expense shares. */
export function memberCashCreditMinor(member: { paid_minor?: unknown; extra_minor?: unknown; due_minor?: unknown }, accruedDueMinor?: unknown) {
  const paid = asMinor(member.paid_minor);
  const extra = asMinor(member.extra_minor);
  const accrued = asMinor(accruedDueMinor ?? member.due_minor);
  return extra + Math.max(0, paid - accrued);
}

/** Personal-reserve cash inferred from ledger when extra_minor was never stored. */
export function personalReserveFromTransactions(
  memberId: string,
  spaceId: string,
  extraMinor: unknown,
  transactions: Array<{
    member_id?: string | null;
    space_id?: string;
    status?: string;
    allocation?: string;
    kind: string;
    amount_minor: number;
  }>,
) {
  if (asMinor(extraMinor) > 0) return 0;
  let total = 0;
  for (const txn of transactions) {
    if (txn.member_id !== memberId || txn.space_id !== spaceId) continue;
    if ((txn.status ?? "approved") === "voided") continue;
    if (txn.allocation === "personal_reserve" && ["contribution", "income"].includes(txn.kind)) {
      total += asMinor(txn.amount_minor);
    }
  }
  return total;
}

/** Credit used to reduce pending settlements and the Owes column. Always pass accrued (elapsed) dues, not the full goal. */
export function memberDisplayCreditMinor(
  member: { id: string; space_id: string; paid_minor?: unknown; extra_minor?: unknown; due_minor?: unknown },
  options: {
    accruedDueMinor?: unknown;
    transactions?: Array<{
      member_id?: string | null;
      space_id?: string;
      status?: string;
      allocation?: string;
      kind: string;
      amount_minor: number;
    }>;
  } = {},
) {
  const accrued = options.accruedDueMinor ?? member.due_minor;
  const fromTx = options.transactions
    ? personalReserveFromTransactions(member.id, member.space_id, member.extra_minor, options.transactions)
    : 0;
  return memberCashCreditMinor(member, accrued) + fromTx;
}

/** True when a trip/group expense was paid from the association common fund. */
export function isFundPaidExpense(expense: { paid_from?: string | null; paid_by_name?: string | null }) {
  const from = String(expense.paid_from ?? "").trim().toLowerCase();
  const name = String(expense.paid_by_name ?? "");
  return from === "common_fund"
    || from === "fund"
    || name.includes("صندوق")
    || /association fund/i.test(name);
}

function expenseInTripSpace(expense: { space_id?: string | null }, spaceId: string) {
  const raw = expense.space_id;
  if (raw == null || raw === "") return true;
  return String(raw) === String(spaceId);
}

/** Trip uses the association fund when anyone contributed cash or a bill was paid from it. */
export function tripWalletUsesFundCash(input: {
  spaceId: string;
  expenses?: Array<{ space_id?: string; paid_from?: string | null; paid_by_name?: string | null; status?: string | null }>;
  membersPaidMinor?: Array<unknown>;
}) {
  if ((input.membersPaidMinor ?? []).some((paid) => asMinor(paid) > 0)) return true;
  return (input.expenses ?? []).some((expense) =>
    expenseInTripSpace(expense, input.spaceId)
    && (expense.status ?? "posted") !== "voided"
    && isFundPaidExpense(expense),
  );
}

/** Peer settlement journal rows must not look like salary, spend, or extra dues. */
export function isPeerSettlementTransfer(txn: { description_ar?: string | null; description_en?: string | null }) {
  const text = `${txn.description_ar ?? ""} ${txn.description_en ?? ""}`;
  return /تحويل مسجّل|استلام تحويل|تسوية حصة|مبلغ إضافي · تسوية|استرداد مبلغ إضافي|صرف من الصندوق:|Posted transfer|Transfer received|Fund payout:|netted trip expenses|direct member/i.test(text);
}

export function memberTripPocketMinor(
  memberId: string,
  spaceId: string,
  expenses: Array<{
    space_id?: string;
    paid_by_member_id?: string;
    amount_minor?: unknown;
    paid_from?: string | null;
    paid_by_name?: string | null;
    status?: string | null;
  }>,
) {
  return expenses.reduce((sum, expense) => {
    if (expense.space_id && expense.space_id !== spaceId) return sum;
    if (expense.paid_by_member_id !== memberId) return sum;
    if ((expense.status ?? "posted") === "voided") return sum;
    if (isFundPaidExpense(expense)) return sum;
    return sum + asMinor(expense.amount_minor);
  }, 0);
}

export function tripPostedSpendMinor(
  spaceId: string,
  expenses: Array<{ space_id?: string; amount_minor?: unknown; status?: string | null }>,
) {
  return expenses.reduce((sum, expense) => {
    if (expense.space_id && expense.space_id !== spaceId) return sum;
    if ((expense.status ?? "posted") === "voided") return sum;
    return sum + asMinor(expense.amount_minor);
  }, 0);
}

/**
 * Operational spend for dashboard cards.
 * Trip / society / group outings: prefer trip_expenses (fund + pocket bills).
 * Otherwise: approved expense + reimbursement (pocket-paid bills), never deposits/transfers.
 */
export function spacePostedSpendMinor(input: {
  spaceType: string;
  spaceId: string;
  postedExpenseMinor?: number | null;
  transactions?: Array<{ space_id?: string; kind?: string; amount_minor?: unknown; status?: string | null }>;
  tripExpenses?: Array<{ space_id?: string; amount_minor?: unknown; status?: string | null }>;
}) {
  const tripSpend = tripPostedSpendMinor(input.spaceId, input.tripExpenses ?? []);
  if (input.spaceType === "trip" || (["society", "group"].includes(input.spaceType) && tripSpend > 0)) {
    return tripSpend;
  }
  if (typeof input.postedExpenseMinor === "number") return Math.max(0, input.postedExpenseMinor);
  return (input.transactions ?? []).reduce((sum, row) => {
    if (row.space_id && row.space_id !== input.spaceId) return sum;
    if ((row.status ?? "approved") !== "approved") return sum;
    if (row.kind !== "expense" && row.kind !== "reimbursement") return sum;
    return sum + asMinor(row.amount_minor);
  }, 0);
}

/** Settled peer transfers this member paid to other members — not fund contributions and not pocket bills. */
export function memberTripSettlementPaidMinor(
  memberId: string,
  spaceId: string,
  settlements: Array<{
    space_id?: string;
    from_member_id?: string;
    to_member_id?: string;
    amount_minor?: unknown;
    status?: string | null;
    settled_at?: string | null;
  }>,
) {
  return settlements.reduce((sum, row) => {
    if (row.space_id && String(row.space_id) !== String(spaceId)) return sum;
    const posted = row.status === "settled" || row.status === "posted" || Boolean(row.settled_at);
    if (!posted) return sum;
    if (String(row.from_member_id ?? "").startsWith("space:")) return sum;
    if (String(row.to_member_id ?? "").startsWith("space:")) return sum;
    if (String(row.from_member_id ?? "") !== String(memberId)) return sum;
    return sum + asMinor(row.amount_minor);
  }, 0);
}

/** Member’s share of posted trip bills — this is what «مدفوع» means after the trip is split. */
export function memberTripShareMinor(
  memberId: string,
  spaceId: string,
  expenses: Array<{ id?: string; space_id?: string; status?: string | null }>,
  splits: Array<{ expense_id?: string; member_id?: string; share_minor?: unknown }>,
) {
  const liveIds = new Set(
    expenses
      .filter((expense) => (!expense.space_id || String(expense.space_id) === String(spaceId)) && (expense.status ?? "posted") !== "voided" && expense.id)
      .map((expense) => String(expense.id)),
  );
  const scoped = expenses.length > 0;
  return splits.reduce((sum, split) => {
    if (String(split.member_id ?? "") !== String(memberId)) return sum;
    if (scoped && !liveIds.has(String(split.expense_id ?? ""))) return sum;
    return sum + asMinor(split.share_minor);
  }, 0);
}

/** Trip «مدفوع»: cash put in the fund. Pocket-only trips (Bandar) fall back to bill shares. */
export function memberTripPaidMinor(
  memberId: string,
  spaceId: string,
  paidMinor: unknown,
  settlements: Array<{
    space_id?: string;
    from_member_id?: string;
    to_member_id?: string;
    amount_minor?: unknown;
    status?: string | null;
    settled_at?: string | null;
  }> = [],
  extras?: {
    expenses?: Array<{ id?: string; space_id?: string; status?: string | null; paid_from?: string | null; paid_by_name?: string | null }>;
    splits?: Array<{ expense_id?: string; member_id?: string; share_minor?: unknown }>;
    membersPaidMinor?: Array<unknown>;
  },
) {
  const contributed = asMinor(paidMinor);
  if (contributed > 0) return contributed;
  if (tripWalletUsesFundCash({
    spaceId,
    expenses: extras?.expenses,
    membersPaidMinor: extras?.membersPaidMinor,
  })) {
    return 0;
  }
  const expenses = extras?.expenses ?? [];
  const splits = extras?.splits;
  // Shares are «مدفوع» only on pocket trips with live bills. Missing expenses + splits can be fund tickets.
  if (Array.isArray(splits) && splits.length > 0 && expenses.length > 0) {
    return memberTripShareMinor(memberId, spaceId, expenses, splits);
  }
  return memberTripSettlementPaidMinor(memberId, spaceId, settlements);
}

/**
 * Net member contributions against fund-paid expense shares.
 * Example: paid 200, share 165.5 → leftover 34.5 (له), shortfall 0.
 * Example: paid 100, share 165.5 → leftover 0, shortfall 65.5 (عليه).
 */
export function memberFundPoolNet(paidMinor: unknown, fundShareMinor: unknown) {
  const paid = asMinor(paidMinor);
  const shares = asMinor(fundShareMinor);
  return {
    paidMinor: paid,
    fundShareMinor: shares,
    leftoverMinor: Math.max(0, paid - shares),
    shortfallMinor: Math.max(0, shares - paid),
  };
}

/** Extra + inferred personal reserve only (excludes paid−accrued advance). Used when fund shares already net against paid. */
export function memberExtraCreditMinor(
  member: { id: string; space_id: string; extra_minor?: unknown },
  transactions?: Array<{
    member_id?: string | null;
    space_id?: string;
    status?: string;
    allocation?: string;
    kind: string;
    amount_minor: number;
  }>,
) {
  const fromTx = transactions
    ? personalReserveFromTransactions(member.id, member.space_id, member.extra_minor, transactions)
    : 0;
  return asMinor(member.extra_minor) + fromTx;
}

/** Pending settlements with each payer's credit reserved oldest-first. */
export function pendingSettlementsWithCredit<T extends { from_member_id: string; amount_minor: unknown }>(
  settlements: T[],
  creditByMemberId: Map<string, number> | Record<string, number>,
) {
  const creditOf = (memberId: string) => {
    const value = creditByMemberId instanceof Map ? creditByMemberId.get(memberId) : creditByMemberId[memberId];
    return asMinor(value);
  };
  const used = new Map<string, number>();
  return settlements.map((item) => {
    const amountMinor = asMinor(item.amount_minor);
    const fromFund = String(item.from_member_id).startsWith("space:");
    let reservedMinor = 0;
    let payableMinor = amountMinor;
    if (!fromFund) {
      const already = used.get(item.from_member_id) ?? 0;
      const available = Math.max(0, creditOf(item.from_member_id) - already);
      reservedMinor = Math.min(payableMinor, available);
      payableMinor -= reservedMinor;
      used.set(item.from_member_id, already + reservedMinor);
    }
    return { ...item, amountMinor, reservedMinor, payableMinor };
  });
}
export function applyCreditToDebits<T extends { amountMinor: number }>(items: T[], creditMinor: number) {
  let left = asMinor(creditMinor);
  return items.map((item) => {
    const amount = asMinor(item.amountMinor);
    const reservedMinor = Math.min(amount, left);
    left -= reservedMinor;
    return { ...item, reservedMinor, payableMinor: amount - reservedMinor };
  });
}
