import assert from "node:assert/strict";
import test from "node:test";
import { applyCreditToDebits, applySettledTransfers, buildCircleOrder, composeExpenseShares, composeSharedRemainder, coverBillFromFundCash, extraAddonMinorFromTransactions, fundChargeFits, inferSharedRemainder, isPeerSettlementTransfer, memberCashCreditMinor, memberDisplayCreditMinor, memberTripPaidMinor, memberTripPocketMinor, minimizeSettlements, netTripMemberBalances, pendingSettlementsWithCredit, netMemberClaim, resolveExpenseSplitMembers, spacePostedSpendMinor, splitContributionPayment, splitEvenly, takeShareSlice, tripPostedSpendMinor, validateJournal } from "../lib/finance.ts";
import { planExpenseSplits, planPayerSplit } from "../lib/expense-split.ts";
import { coveringPeriod, isPeriodLocked } from "../lib/accounting-periods.ts";
import { bankCustodySplit } from "../lib/wallet-links.ts";

test("equal expense splits preserve every minor unit", () => {
  const splits = splitEvenly(100, ["a", "b", "c"]);
  assert.deepEqual(splits.map((item) => item.shareMinor), [34, 33, 33]);
  assert.equal(splits.reduce((sum, item) => sum + item.shareMinor, 0), 100);
  const three = splitEvenly(60_000, ["abdul", "mohamed", "majed"]);
  assert.deepEqual(three.map((item) => item.shareMinor), [20_000, 20_000, 20_000]);
});

test("late joiner keeps old tickets on the original two; new ticket can be personal", () => {
  const original = ["abdul", "dawood"];
  const afterJoin = ["abdul", "dawood", "third", "fourth"];
  const keepOld = resolveExpenseSplitMembers({ existingIds: original, fallbackIds: afterJoin });
  assert.deepEqual(keepOld, original);
  const oldTickets = splitEvenly(331_000, keepOld);
  assert.deepEqual(oldTickets.map((row) => row.shareMinor), [165_500, 165_500]);

  const personalIds = resolveExpenseSplitMembers({ requestedIds: ["fourth"], fallbackIds: afterJoin });
  assert.deepEqual(splitEvenly(197_450, personalIds), [{ memberId: "fourth", shareMinor: 197_450 }]);

  const paidForOther = netTripMemberBalances({
    memberIds: afterJoin,
    expenses: [{ id: "t4", paid_by_member_id: "abdul", amount_minor: 197_450 }],
    splits: [{ expense_id: "t4", member_id: "fourth", share_minor: 197_450 }],
  });
  assert.equal(paidForOther.find((row) => row.memberId === "abdul")?.balanceMinor, 197_450);
  assert.equal(paidForOther.find((row) => row.memberId === "fourth")?.balanceMinor, -197_450);
  assert.equal(paidForOther.find((row) => row.memberId === "dawood")?.balanceMinor, 0);
});

test("expense split members prefer the requested set, then existing, then everyone", () => {
  const all = ["a", "b", "c"];
  assert.deepEqual(resolveExpenseSplitMembers({ fallbackIds: all }), all);
  assert.deepEqual(resolveExpenseSplitMembers({ requestedIds: ["c", "a", "ghost"], fallbackIds: all }), ["a", "c"]);
  assert.deepEqual(resolveExpenseSplitMembers({ existingIds: ["b"], fallbackIds: all }), ["b"]);
  assert.throws(() => resolveExpenseSplitMembers({ requestedIds: [], fallbackIds: all }), /INVALID_SPLIT/);
  assert.throws(() => resolveExpenseSplitMembers({ requestedIds: ["ghost"], fallbackIds: all }), /INVALID_SPLIT/);
});

test("one bill can share an amount among some people and add extras for others", () => {
  const allowed = ["abdul", "dawood", "third", "fourth"];
  const mixed = composeExpenseShares({
    sharedMinor: 331_000,
    sharedMemberIds: ["abdul", "dawood"],
    extras: [{ memberId: "fourth", amountMinor: 197_450 }],
    allowedIds: allowed,
  });
  assert.equal(mixed.totalMinor, 528_450);
  assert.deepEqual(mixed.splits, [
    { memberId: "abdul", shareMinor: 165_500 },
    { memberId: "dawood", shareMinor: 165_500 },
    { memberId: "fourth", shareMinor: 197_450 },
  ]);

  const sharedPlusExtra = composeExpenseShares({
    sharedMinor: 90_000,
    sharedMemberIds: ["a", "b", "c"],
    extras: [{ memberId: "a", amountMinor: 30_000 }],
    allowedIds: ["a", "b", "c"],
  });
  assert.equal(sharedPlusExtra.totalMinor, 120_000);
  assert.equal(sharedPlusExtra.splits.find((row) => row.memberId === "a")?.shareMinor, 60_000);
  assert.equal(sharedPlusExtra.splits.find((row) => row.memberId === "b")?.shareMinor, 30_000);

  const planned = planExpenseSplits({
    currency: "OMR",
    allowedIds: allowed,
    sharedAmount: "331.000",
    sharedMemberIds: ["abdul", "dawood"],
    extraShares: [{ memberId: "fourth", amount: "197.450" }],
  });
  assert.equal(planned.amountMinor, 528_450);
  assert.deepEqual(planned.splits, mixed.splits);

  const extrasOnly = planExpenseSplits({
    currency: "OMR",
    allowedIds: allowed,
    sharedAmount: "0",
    sharedMemberIds: [],
    extraShares: [
      { memberId: "abdul", amount: "165.500" },
      { memberId: "fourth", amount: "197.450" },
    ],
  });
  assert.equal(extrasOnly.amountMinor, 362_950);
  assert.deepEqual(extrasOnly.splits, [
    { memberId: "abdul", shareMinor: 165_500 },
    { memberId: "fourth", shareMinor: 197_450 },
  ]);

  assert.throws(() => planExpenseSplits({
    currency: "OMR",
    allowedIds: allowed,
    amount: "500.000",
    sharedAmount: "331.000",
    sharedMemberIds: ["abdul", "dawood"],
    extraShares: [{ memberId: "fourth", amount: "197.450" }],
  }), /AMOUNT_SPLIT_MISMATCH/);

  const remainderBill = composeSharedRemainder({
    totalMinor: 150_000,
    sharedMinor: 100_000,
    remainderMemberIds: ["c"],
    allowedIds: ["a", "b", "c"],
  });
  assert.equal(remainderBill.totalMinor, 150_000);
  assert.equal(remainderBill.splits.find((row) => row.memberId === "a")?.shareMinor, 33_334);
  assert.equal(remainderBill.splits.find((row) => row.memberId === "b")?.shareMinor, 33_333);
  assert.equal(remainderBill.splits.find((row) => row.memberId === "c")?.shareMinor, 83_333);
});

test("inferSharedRemainder keeps a one-person ticket on that person, not everyone", () => {
  const inferred = inferSharedRemainder(
    [{ member_id: "majed", share_minor: 57_516 }],
    ["abdul", "dawood", "majed"],
  );
  assert.equal(inferred.mode, "mixed");
  assert.equal(inferred.sharedMinor, 0);
  assert.deepEqual(inferred.remainderIds, ["majed"]);
});

test("inferSharedRemainder treats an equal split on everyone as الكل", () => {
  const inferred = inferSharedRemainder(
    [
      { member_id: "abdul", share_minor: 19_172 },
      { member_id: "dawood", share_minor: 19_172 },
      { member_id: "majed", share_minor: 19_172 },
    ],
    ["abdul", "dawood", "majed"],
  );
  assert.equal(inferred.mode, "equal");
});

test("inferSharedRemainder reconstructs shared-plus-remainder", () => {
  const remainderBill = composeSharedRemainder({
    totalMinor: 150_000,
    sharedMinor: 100_000,
    remainderMemberIds: ["c"],
    allowedIds: ["a", "b", "c"],
  });
  const inferred = inferSharedRemainder(
    remainderBill.splits.map((row) => ({ member_id: row.memberId, share_minor: row.shareMinor })),
    ["a", "b", "c"],
  );
  assert.equal(inferred.mode, "mixed");
  assert.equal(inferred.sharedMinor, 100_000);
  assert.deepEqual(inferred.remainderIds, ["c"]);
});

test("takeShareSlice splits a 331 ticket into 300 fund and 31 pocket", () => {
  const splits = [
    { memberId: "abdul", shareMinor: 165_500 },
    { memberId: "dawood", shareMinor: 165_500 },
  ];
  const sliced = takeShareSlice(splits, 300_000);
  assert.equal(sliced.taken.reduce((sum, row) => sum + row.shareMinor, 0), 300_000);
  assert.equal(sliced.rest.reduce((sum, row) => sum + row.shareMinor, 0), 31_000);
  assert.equal(sliced.taken.find((row) => row.memberId === "abdul")?.shareMinor, 150_000);
  assert.equal(sliced.rest.find((row) => row.memberId === "abdul")?.shareMinor, 15_500);
});

test("planPayerSplit requires fund plus member to equal the bill", () => {
  const ok = planPayerSplit({ currency: "OMR", totalMinor: 331_000, fundAmount: "300.000", memberAmount: "31.000" });
  assert.equal(ok.fundMinor, 300_000);
  assert.equal(ok.memberMinor, 31_000);
  assert.throws(() => planPayerSplit({ currency: "OMR", totalMinor: 331_000, fundAmount: "300.000", memberAmount: "30.000" }), /AMOUNT_SPLIT_MISMATCH/);
});

test("coverBillFromFundCash forces the shortfall onto a member so the fund never goes negative", () => {
  assert.deepEqual(coverBillFromFundCash({ billMinor: 300_000, fundCashMinor: 400_000 }), {
    mode: "fund", fundMinor: 300_000, memberMinor: 0,
  });
  assert.deepEqual(coverBillFromFundCash({ billMinor: 150_000, fundCashMinor: 100_000 }), {
    mode: "split", fundMinor: 100_000, memberMinor: 50_000,
  });
  assert.deepEqual(coverBillFromFundCash({ billMinor: 150_000, fundCashMinor: 0 }), {
    mode: "member", fundMinor: 0, memberMinor: 150_000,
  });
  assert.equal(fundChargeFits(100_000, 100_000), true);
  assert.equal(fundChargeFits(100_001, 100_000), false);
});

test("contribution payment applies against full outstanding dues then advance", () => {
  // Remaining 240.000 OMR, receive 100.000 → all 100 against dues (not capped to monthly 20)
  const againstDues = splitContributionPayment(100_000, 20_000, { remainingDueMinor: 240_000 });
  assert.equal(againstDues.mandatoryMinor, 100_000);
  assert.equal(againstDues.surplusMinor, 0);
  assert.equal(againstDues.extraPolicy, "advance_credit");

  // No outstanding claims → full amount is advance (مقدم)
  const advanceOnly = splitContributionPayment(50_000, 20_000, { remainingDueMinor: 0 });
  assert.equal(advanceOnly.mandatoryMinor, 0);
  assert.equal(advanceOnly.surplusMinor, 50_000);
  assert.equal(advanceOnly.advanceCreditMinor, 50_000);
  assert.equal(advanceOnly.commonFundDeltaMinor, 50_000);

  // Remaining 40, receive 100 → 40 dues + 60 advance
  const mixed = splitContributionPayment(100_000, 20_000, { remainingDueMinor: 40_000 });
  assert.equal(mixed.mandatoryMinor, 40_000);
  assert.equal(mixed.surplusMinor, 60_000);
  assert.equal(mixed.advanceCreditMinor, 60_000);
});

test("contribution payment splits mandatory and protected surplus when explicitly requested", () => {
  // 20.00 plan (legacy monthly-only mode without remainingDue), receive 50.00 → 20 mandatory + 30 personal reserve
  const split = splitContributionPayment(5000, 2000, { extraPolicy: "personal_reserve" });
  assert.equal(split.mandatoryMinor, 2000);
  assert.equal(split.surplusMinor, 3000);
  assert.equal(split.commonFundDeltaMinor, 2000);
  assert.equal(split.personalReserveDeltaMinor, 3000);
  assert.equal(split.advanceCreditMinor, 0);
});

test("voluntary surplus joins the common fund", () => {
  const split = splitContributionPayment(5000, 2000, { extraPolicy: "voluntary_to_fund" });
  assert.equal(split.commonFundDeltaMinor, 5000);
  assert.equal(split.personalReserveDeltaMinor, 0);
});

test("journal validation rejects unbalanced entries", () => {
  assert.equal(validateJournal([{ debitMinor: 500, creditMinor: 0 }, { debitMinor: 0, creditMinor: 500 }]), true);
  assert.equal(validateJournal([{ debitMinor: 500, creditMinor: 0 }, { debitMinor: 0, creditMinor: 499 }]), false);
  assert.equal(validateJournal([{ debitMinor: 500, creditMinor: 500 }]), false);
});

test("settlement optimizer pays the largest debtor first", () => {
  assert.deepEqual(minimizeSettlements([
    { memberId: "payer", balanceMinor: 900 }, { memberId: "one", balanceMinor: -300 }, { memberId: "two", balanceMinor: -600 },
  ]), [
    { fromMemberId: "two", toMemberId: "payer", amountMinor: 600 },
    { fromMemberId: "one", toMemberId: "payer", amountMinor: 300 },
  ]);
});

test("trip nets combine pocket expenses into few large transfers", () => {
  const balances = netTripMemberBalances({
    memberIds: ["a", "b", "c"],
    expenses: [
      { id: "e1", paid_by_member_id: "a", amount_minor: 90 },
      { id: "e2", paid_by_member_id: "b", amount_minor: 30 },
      { id: "e3", paid_by_member_id: "a", amount_minor: 12, paid_from: "common_fund" },
    ],
    splits: [
      { expense_id: "e1", member_id: "a", share_minor: 30 },
      { expense_id: "e1", member_id: "b", share_minor: 30 },
      { expense_id: "e1", member_id: "c", share_minor: 30 },
      { expense_id: "e2", member_id: "a", share_minor: 10 },
      { expense_id: "e2", member_id: "b", share_minor: 10 },
      { expense_id: "e2", member_id: "c", share_minor: 10 },
      { expense_id: "e3", member_id: "a", share_minor: 4 },
      { expense_id: "e3", member_id: "b", share_minor: 4 },
      { expense_id: "e3", member_id: "c", share_minor: 4 },
    ],
  });
  assert.deepEqual(Object.fromEntries(balances.map((row) => [row.memberId, row.balanceMinor])), { a: 50, b: -10, c: -40 });
  assert.deepEqual(minimizeSettlements(balances), [
    { fromMemberId: "c", toMemberId: "a", amountMinor: 40 },
    { fromMemberId: "b", toMemberId: "a", amountMinor: 10 },
  ]);
});

test("settled transfers reduce remaining trip nets", () => {
  const remaining = applySettledTransfers(
    [
      { memberId: "ali", balanceMinor: 100 },
      { memberId: "hamid", balanceMinor: -70 },
      { memberId: "omar", balanceMinor: -30 },
    ],
    [{ fromMemberId: "hamid", toMemberId: "ali", amountMinor: 70 }],
  );
  assert.deepEqual(minimizeSettlements(remaining), [
    { fromMemberId: "omar", toMemberId: "ali", amountMinor: 30 },
  ]);
});

test("electronic draw is deterministic and stores only a seed hash", async () => {
  const members = [{ id: "1", name: "أحمد" }, { id: "2", name: "سارة" }, { id: "3", name: "خالد" }];
  const first = await buildCircleOrder(members, "draw", { seed: "a-public-verifiable-seed" });
  const second = await buildCircleOrder(members, "draw", { seed: "a-public-verifiable-seed" });
  assert.deepEqual(first, second); assert.equal(first.seedHash?.length, 64); assert.notEqual(first.seedHash, "a-public-verifiable-seed");
});

test("hierarchical order moves the previous recipient to the end", async () => {
  const result = await buildCircleOrder([{ id: "1", name: "A" }, { id: "2", name: "B" }, { id: "3", name: "C" }], "hierarchical", { previousRecipientId: "1" });
  assert.deepEqual(result.members.map((member) => member.id), ["2", "3", "1"]);
});

test("closed accounting period locks dates inside its range until reopened", () => {
  const closed = { id: "p1", space_id: "s1", starts_at: "2026-01-01T00:00:00.000Z", ends_at: "2026-08-13T00:00:00.000Z", closed_at: "2026-08-13T00:00:00.000Z", status: "closed" };
  assert.equal(isPeriodLocked([closed], "2026-08-01T12:00:00.000Z"), true);
  assert.equal(isPeriodLocked([{ ...closed, status: "reopened" }], "2026-08-01T12:00:00.000Z"), false);
  assert.equal(coveringPeriod([{ ...closed, status: "reopened" }], "2026-08-01T12:00:00.000Z")?.status, "reopened");
});

test("bank custody split keeps own money apart from linked wallets", () => {
  const split = bankCustodySplit(800_000, [
    { spaceId: "kids", accountId: "bank", balanceMinor: 150_000 },
    { spaceId: "society", accountId: "bank", balanceMinor: 50_000 },
  ]);
  assert.equal(split.ownMinor, 800_000);
  assert.equal(split.heldMinor, 200_000);
  assert.equal(split.totalMinor, 1_000_000);
  assert.equal(split.mixed, true);
});

test("member credit is reserved against what they owe", () => {
  const claim = netMemberClaim(23_334_000, 10_000_000);
  assert.equal(claim.reservedMinor, 10_000_000);
  assert.equal(claim.debitMinor, 13_334_000);
  assert.equal(claim.creditMinor, 0);
  assert.equal(netMemberClaim(10_000, 40_000).creditMinor, 30_000);
  assert.equal(netMemberClaim(10_000, 40_000).debitMinor, 0);
  assert.equal(netMemberClaim(0, 0).reservedMinor, 0);
  assert.equal(netMemberClaim("23334000", "10000000").debitMinor, 13_334_000);
});

test("credit covers member debts oldest first", () => {
  const rows = applyCreditToDebits(
    [{ id: "a", amountMinor: 22_334_000 }, { id: "b", amountMinor: 22_334_000 }],
    10_000_000,
  );
  assert.equal(rows[0].payableMinor, 12_334_000);
  assert.equal(rows[0].reservedMinor, 10_000_000);
  assert.equal(rows[1].payableMinor, 22_334_000);
  assert.equal(rows[1].reservedMinor, 0);
});

test("home and control settle the same payable after reserving credit", () => {
  const rows = pendingSettlementsWithCredit(
    [
      { id: "s1", from_member_id: "abdul", amount_minor: 23_334_000 },
      { id: "s2", from_member_id: "abdul", amount_minor: 4_000_000 },
    ],
    { abdul: 1_000_000 },
  );
  assert.equal(rows[0].payableMinor, 22_334_000);
  assert.equal(rows[0].reservedMinor, 1_000_000);
  assert.equal(rows[1].payableMinor, 4_000_000);
  assert.equal(memberCashCreditMinor({ paid_minor: 51_000_000, extra_minor: 1_000_000, due_minor: 51_000_000 }), 1_000_000);
});

test("settlement credit uses accrued dues not the full goal", () => {
  const member = { id: "m1", space_id: "s1", paid_minor: 50_000_000, extra_minor: 0, due_minor: 240_000_000 };
  const fullGoal = memberCashCreditMinor(member);
  const accrued = memberDisplayCreditMinor(member, { accruedDueMinor: 40_000_000 });
  assert.equal(fullGoal, 0);
  assert.equal(accrued, 10_000_000);
  const homeWrong = pendingSettlementsWithCredit([{ id: "x", from_member_id: "m1", amount_minor: 83_339_000 }], { m1: fullGoal });
  const control = pendingSettlementsWithCredit([{ id: "x", from_member_id: "m1", amount_minor: 83_339_000 }], { m1: accrued });
  assert.equal(homeWrong[0].payableMinor, 83_339_000);
  assert.equal(control[0].payableMinor, 73_339_000);
  assert.equal(control[0].reservedMinor, 10_000_000);
});

test("voided extra share transactions drop out of the extra column", () => {
  const live = extraAddonMinorFromTransactions("m1", "s1", [
    { member_id: "m1", space_id: "s1", status: "approved", allocation: "extra", kind: "income", amount_minor: 23_333, description_ar: "تسوية حصة مصروف للصندوق" },
    { member_id: "m1", space_id: "s1", status: "voided", allocation: "extra", kind: "income", amount_minor: 23_333, description_ar: "تسوية حصة مصروف للصندوق" },
  ]);
  assert.equal(live, 23_333);
  assert.equal(extraAddonMinorFromTransactions("m1", "s1", [
    { member_id: "m1", space_id: "s1", status: "voided", allocation: "extra", kind: "income", amount_minor: 23_333, description_ar: "تسوية حصة مصروف للصندوق" },
  ]), 0);
});

test("peer settlement journals are not salary or spend", () => {
  assert.equal(isPeerSettlementTransfer({ description_ar: "مبلغ إضافي · تسوية حصة «مصروف جماعي» إلى علي" }), true);
  assert.equal(isPeerSettlementTransfer({ description_ar: "استرداد مبلغ إضافي · تسوية حصة «مصروف جماعي» من داود عبد الله" }), true);
  assert.equal(isPeerSettlementTransfer({ description_ar: "تحويل مسجّل", description_en: "Posted transfer" }), true);
  assert.equal(isPeerSettlementTransfer({ description_ar: "راتب سبتمبر" }), false);
});

test("trip pocket spend is the bills a member paid, not settlement extras", () => {
  const expenses = [
    { space_id: "trip1", paid_by_member_id: "ali", amount_minor: 17_000, paid_from: "member", status: "posted" },
    { space_id: "trip1", paid_by_member_id: "harith", amount_minor: 50_400, paid_from: "member", status: "posted" },
    { space_id: "trip1", paid_by_member_id: "ali", amount_minor: 5_000, paid_from: "common_fund", paid_by_name: "صندوق الجمعية", status: "posted" },
    { space_id: "other", paid_by_member_id: "ali", amount_minor: 9_000, paid_from: "member", status: "posted" },
  ];
  assert.equal(memberTripPocketMinor("ali", "trip1", expenses), 17_000);
  assert.equal(memberTripPocketMinor("harith", "trip1", expenses), 50_400);
  assert.equal(tripPostedSpendMinor("trip1", expenses), 72_400);
});

test("society spend includes pocket reimbursements / trip bills, not only fund expense kind", () => {
  const tripExpenses = [
    { space_id: "soc1", amount_minor: 134_640, status: "posted" },
    { space_id: "soc1", amount_minor: 84_000, status: "posted" },
    { space_id: "soc1", amount_minor: 10_000, status: "voided" },
  ];
  assert.equal(spacePostedSpendMinor({
    spaceType: "society",
    spaceId: "soc1",
    postedExpenseMinor: 0,
    tripExpenses,
  }), 218_640);
  assert.equal(spacePostedSpendMinor({
    spaceType: "society",
    spaceId: "soc1",
    postedExpenseMinor: 50_000,
    transactions: [
      { space_id: "soc1", kind: "expense", amount_minor: 20_000, status: "approved" },
      { space_id: "soc1", kind: "reimbursement", amount_minor: 30_000, status: "approved" },
      { space_id: "soc1", kind: "contribution", amount_minor: 10_000, status: "approved" },
    ],
    tripExpenses: [],
  }), 50_000);
});

test("trip paid column falls back to settled transfers when splits are missing", () => {
  const settlements = [
    { space_id: "trip1", from_member_id: "abdul", to_member_id: "harith", amount_minor: 13_803, status: "settled" },
    { space_id: "trip1", from_member_id: "dawood", to_member_id: "ali", amount_minor: 2_799, status: "settled" },
    { space_id: "trip1", from_member_id: "dawood", to_member_id: "harith", amount_minor: 9_000, status: "settled" },
    { space_id: "trip1", from_member_id: "omar", to_member_id: "harith", amount_minor: 13_799, status: "pending" },
    { space_id: "trip1", from_member_id: "space:trip1", to_member_id: "abdul", amount_minor: 5_000, status: "settled" },
  ];
  assert.equal(memberTripPaidMinor("abdul", "trip1", 0, settlements), 13_803);
  assert.equal(memberTripPaidMinor("dawood", "trip1", 0, settlements), 11_799);
  assert.equal(memberTripPaidMinor("omar", "trip1", 0, settlements), 0);
  assert.equal(memberTripPaidMinor("harith", "trip1", 0, settlements), 0);
});

test("trip paid column uses each member’s bill share when splits exist", () => {
  const extras = {
    expenses: [
      { id: "cable", space_id: "trip1", status: "posted" },
      { id: "meat", space_id: "trip1", status: "posted" },
    ],
    splits: [
      { expense_id: "cable", member_id: "ali", share_minor: 8_500 },
      { expense_id: "cable", member_id: "harith", share_minor: 8_500 },
      { expense_id: "meat", member_id: "ali", share_minor: 6_700 },
      { expense_id: "meat", member_id: "harith", share_minor: 6_700 },
    ],
  };
  assert.equal(memberTripPaidMinor("ali", "trip1", 0, [], extras), 15_200);
  assert.equal(memberTripPaidMinor("harith", "trip1", 0, [], extras), 15_200);
  assert.equal(memberTripPaidMinor("abdul", "trip1", 0, [], extras), 0);
});

test("trip paid stays fund cash when the member already contributed", () => {
  const extras = {
    expenses: [{ id: "tickets", space_id: "az", status: "posted" }],
    splits: [
      { expense_id: "tickets", member_id: "abdul", share_minor: 218_422 },
      { expense_id: "tickets", member_id: "dawood", share_minor: 218_421 },
    ],
  };
  assert.equal(memberTripPaidMinor("abdul", "az", 200_000, [], extras), 200_000);
  assert.equal(memberTripPaidMinor("dawood", "az", 200_000, [], extras), 200_000);
});

test("fund-trip member who paid nothing is not credited bill shares as paid", () => {
  const extras = {
    expenses: [
      { id: "t3", space_id: "az", paid_from: "common_fund", status: "posted" },
      { id: "t4", space_id: "az", paid_from: "common_fund", status: "posted" },
    ],
    splits: [
      { expense_id: "t3", member_id: "majed", share_minor: 87_116 },
      { expense_id: "t4", member_id: "majed", share_minor: 22_235 },
    ],
    membersPaidMinor: [200_000, 200_000, 0],
  };
  assert.equal(memberTripPaidMinor("majed", "az", 0, [], extras), 0);
  assert.equal(memberTripPaidMinor("majed", "az", 0, [], {
    expenses: [{ id: "t1", space_id: "az", status: "posted" }],
    splits: [{ expense_id: "t1", member_id: "majed", share_minor: 109_351 }],
    membersPaidMinor: [200_000, 0],
  }), 0);
  assert.equal(memberTripPaidMinor("majed", "az", 0, [], {
    expenses: [{ id: "t3", paid_from: "common_fund", status: "posted" }],
    splits: [{ expense_id: "t3", member_id: "majed", share_minor: 254_966 }],
  }), 0);
});
