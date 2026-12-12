// Run: npm test. The dashboard period: what is sent to the API, how it reads, and when a custom range is refused.
import assert from "node:assert/strict";
import { test } from "node:test";
import { createdIn, daysLabel, monthDays, monthLabel, monthsIn, periodLabel, periodQuery, rangeProblem, samePeriod, todayIST } from "./period.ts";

test("the Leads month filter: a month's first to last day (leap years too), a whole year, or nothing for all time", () => {
  assert.equal(monthDays(null), undefined);
  assert.deepEqual(monthDays({ year: 2026, month: 1 }), { from: "2026-01-01", to: "2026-01-31" });
  assert.deepEqual(monthDays({ year: 2026, month: 2 }), { from: "2026-02-01", to: "2026-02-28" });
  assert.deepEqual(monthDays({ year: 2028, month: 2 }), { from: "2028-02-01", to: "2028-02-29" });
  assert.deepEqual(monthDays({ year: 2026, month: 4 }), { from: "2026-04-01", to: "2026-04-30" });
  assert.deepEqual(monthDays({ year: 2026, month: 12 }), { from: "2026-12-01", to: "2026-12-31" }); // up to 1 Jan 2027, exclusive
  assert.deepEqual(monthDays({ year: 2026, month: null }), { from: "2026-01-01", to: "2026-12-31" });
  assert.equal(monthLabel(null), "All time");
  assert.equal(monthLabel({ year: 2026, month: null }), "2026");
  assert.equal(monthLabel({ year: 2026, month: 12 }), "Dec 2026");
  assert.equal(monthLabel({ year: 2026, month: 12 }, true), "December 2026");
  // A custom range: its own days, both included
  assert.deepEqual(monthDays({ from: "2026-10-15", to: "2026-11-20" }), { from: "2026-10-15", to: "2026-11-20" });
  assert.equal(monthLabel({ from: "2026-10-15", to: "2026-11-20" }), "15 Oct – 20 Nov 2026");
  assert.equal(createdIn({ from: "2026-10-15", to: "2026-11-20" }), "15 Oct – 20 Nov 2026");
  assert.equal(createdIn({ from: "2026-11-02", to: "2026-11-02" }), "on 2 Nov 2026");
  assert.equal(createdIn({ year: 2026, month: 12 }), "in December 2026");
  assert.equal(createdIn({ year: 2026, month: null }), "in 2026");
  assert.equal(monthsIn("2026-01-15", "2026-03-03"), 3);
  assert.equal(monthsIn("2025-12-31", "2026-01-01"), 2);
  assert.equal(monthsIn("2016-01-01", "2025-12-31"), 120);
});

test("all time sends nothing; presets send days (the API works out the dates); a range sends both days", () => {
  assert.equal(periodQuery(null), undefined);
  assert.deepEqual(periodQuery({ days: 7 }), { days: 7 });
  assert.deepEqual(periodQuery({ days: 30 }), { days: 30 });
  assert.deepEqual(periodQuery({ from: "2026-10-01", to: "2026-10-15" }), { from: "2026-10-01", to: "2026-10-15" });
});

test("a custom range needs both days, in order, and none after today", () => {
  const today = "2026-11-02";
  assert.deepEqual(rangeProblem("", "2026-11-01", today), { field: "from", message: "Pick a start date" });
  assert.deepEqual(rangeProblem("2026-11-01", "", today), { field: "to", message: "Pick an end date" });
  assert.deepEqual(rangeProblem("2026-11-02", "2026-11-01", today), { field: "from", message: "The start date is after the end date" });
  assert.deepEqual(rangeProblem("2026-11-01", "2026-11-03", today), { field: "to", message: "The end date is after today" });
  assert.equal(rangeProblem("2026-11-02", "2026-11-02", today), null); // one day
  assert.equal(rangeProblem("2025-12-28", "2026-01-03", today), null);
});

test("periods read as words or as days, shortest form first", () => {
  assert.equal(periodLabel(null), "All time");
  assert.equal(periodLabel({ days: 7 }), "Last 7 days");
  assert.equal(periodLabel({ days: 30 }), "Last 30 days");
  assert.equal(daysLabel("2026-11-02", "2026-11-02"), "2 Nov 2026");
  assert.equal(daysLabel("2026-11-03", "2026-11-09"), "3 – 9 Nov 2026");
  assert.equal(daysLabel("2026-10-27", "2026-11-02"), "27 Oct – 2 Nov 2026");
  assert.equal(daysLabel("2025-12-28", "2026-01-03"), "28 Dec 2025 – 3 Jan 2026");
});

test("today is the India date, wherever the browser is", () => {
  assert.equal(todayIST(new Date("2026-11-01T18:29:59.999Z")), "2026-11-01"); // 23:59:59.999 in India
  assert.equal(todayIST(new Date("2026-11-01T18:30:00.000Z")), "2026-11-02"); // midnight in India
});

test("the same period is recognised, so picking it again doesn't refetch", () => {
  assert.ok(samePeriod(null, null));
  assert.ok(samePeriod({ days: 7 }, { days: 7 }));
  assert.ok(!samePeriod({ days: 7 }, { days: 30 }));
  assert.ok(samePeriod({ from: "2026-10-01", to: "2026-10-02" }, { from: "2026-10-01", to: "2026-10-02" }));
});
