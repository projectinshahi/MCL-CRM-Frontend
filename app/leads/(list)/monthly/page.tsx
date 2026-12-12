"use client";

import Link from "next/link";
import { Breakdown, Figure } from "@/components/ReportParts";
import { SkeletonRows } from "@/components/skeletons";
import { col, LoadFailed } from "@/components/ui";
import type { Status } from "@/components/leads/LeadModals";
import { thisMonthIST, useLeads } from "@/components/leads/LeadsView";
import { inr, useApi } from "@/lib/api";
import { createdIn, daysLabel, MONTH_NAMES, monthDays, monthLabel, monthsIn } from "@/lib/period";

// Leads → Monthly Reports: the leads created in each month of a year, or of a custom range (India time), by the group
// of their current stage, with their values; and the figures and stages of the month (or year, range, or all time)
// chosen with the month filter. Search, Filter and the month are the Table and Pipeline views' own (one shared
// filter), so a month's figures are the leads those views list for it, and Report downloads them. Counted by the
// API, never from loaded pages.

type Figures = { count: number; active: number; won: number; lost: number; value: number; wonValue: number; rate: number; quantity: number };
type Month = Figures & { month: string; from: string; to: string }; // "2026-03", and the days of it counted
type Monthly = { from: string; to: string; months: Month[]; total: Figures };
type LeadBreakdown = { count: number; value: number; rate: number; quantity: number; byStage: { status: Status; count: number; value: number }[] };

const MAX_MONTHS = 120; // the API's limit: one grouped query per month
const ymOf = (day: string) => ({ year: Number(day.slice(0, 4)), month: Number(day.slice(5, 7)) }); // "2026-03…" → 2026, 3
const money = (n: number) => (n ? inr(n) : "₹0");
const pct = (part: number, whole: number) => `${whole ? Math.round((part / whole) * 1000) / 10 : 0}%`;
const COLS = [["Month", 148],["Leads", 72], ["Active", 72], ["Converted", 88], ["Lost", 64], ["Conversion", 96], ["Expected value", 132], ["Converted value", 132], ["Rates quoted", 116], ["Quantity", 80]] as const;
const cell = "shrink-0 pr-3 text-[14px] font-medium text-black";

/** The period's figures from its stage breakdown: converted = a won stage, lost = a lost stage, active = neither. */
function figuresOf(b: LeadBreakdown): Figures {
  const sum = (pick: (s: Status) => boolean, key: "count" | "value") => b.byStage.filter((g) => pick(g.status)).reduce((n, g) => n + g[key], 0);
  const won = (s: Status) => s.isWon;
  const lost = (s: Status) => !s.isWon && s.isLost;
  return {
    count: b.count,
    won: sum(won, "count"),
    lost: sum(lost, "count"),
    active: sum((s) => !won(s) && !lost(s), "count"),
    value: b.value,
    wonValue: Math.round(sum(won, "value") * 100) / 100,
    rate: b.rate,
    quantity: b.quantity,
  };
}

export default function LeadsMonthlyPage() {
  const { query, month, setMonth, version } = useLeads();
  const range = month && "from" in month ? month : null; // a custom range of days
  const ym = month && "year" in month ? month : null;
  const year = ym?.year ?? thisMonthIST().year; // all time: this year's months
  // The table's days: the range's (its first and last months cut to it), or the year's
  const span = range ?? { from: `${year}-01-01`, to: `${year}-12-31` };
  const spanLabel = range ? daysLabel(range.from, range.to) : String(year);
  const tooLong = monthsIn(span.from, span.to) > MAX_MONTHS;
  const monthly = useApi<Monthly>(tooLong ? null : "/leads/monthly", { q: query.q, sourceId: query.sourceId, priority: query.priority, ...span }, version);
  const period = useApi<LeadBreakdown>("/leads/breakdown", query, version);
  const m = monthly.error || tooLong ? null : monthly.data?.from === span.from && monthly.data.to === span.to ? monthly.data : null; // never other months
  const p = period.error ? null : period.data;
  const f = p && figuresOf(p);
  const fig = (v: (f: Figures) => string) => (f ? v(f) : period.error ? "------" : null);
  const chosen = monthLabel(month, true);
  /** "March" in a year's table; in a range's, "March 2026", or the days a cut month keeps: "15 – 31 Oct 2026". */
  const rowLabel = (x: Month) => {
    const { year: y, month: mm } = ymOf(x.month);
    const whole = monthDays({ year: y, month: mm })!;
    return !range ? MONTH_NAMES[mm - 1]! : x.from === whole.from && x.to === whole.to ? `${MONTH_NAMES[mm - 1]} ${y}` : daysLabel(x.from, x.to);
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-0.5">
        <h2 className="text-[18px] font-semibold tracking-[-0.36px] text-black">{month ? `Leads created ${createdIn(month)}` : "All leads (all time)"}</h2>
        <p className="text-[13px] text-nav">
          Each lead counts in the month it was created (India time), at its current stage.{" "}
          {range && (range.from !== monthDays(ymOf(range.from))!.from || range.to !== monthDays(ymOf(range.to))!.to) && "Months the range only partly covers count only its own days. "}
          {month ? (
            <>
              <Link href="/leads" className="font-semibold text-link hover:underline">Table View</Link> and Pipeline View list these leads, and Report downloads them.
            </>
          ) : (
            "Pick a month in the table below, or a month, year or custom range with the calendar button."
          )}
        </p>
      </div>

      {period.error && <LoadFailed what="the figures" onRetry={period.reload} />}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Figure label="Leads created" value={fig((f) => String(f.count))} caption={chosen} />
        <Figure label="Active" value={fig((f) => String(f.active))} caption="In a stage neither won nor lost" />
        <Figure label="Converted" value={fig((f) => String(f.won))} caption={f ? `${pct(f.won, f.count)} of these leads` : "In a won stage"} />
        <Figure label="Lost" value={fig((f) => String(f.lost))} caption="In a lost stage" />
        <Figure label="Expected value" value={fig((f) => money(f.value))} caption="All these leads (pipeline)" />
        <Figure label="Converted value" value={fig((f) => money(f.wonValue))} caption="Expected value of the converted leads" />
        <Figure label="Rates quoted" value={fig((f) => money(f.rate))} caption="Total of the leads' rates" />
        <Figure label="Quantity" value={fig((f) => String(f.quantity))} caption="Total of the leads' quantities" />
      </div>
      <p className="text-[12px] text-nav opacity-80">
        Values are the leads&apos; expected values and quoted rates, not invoiced sales: the CRM doesn&apos;t record what a converted lead was actually billed.
      </p>

      <div className="flex flex-col gap-4 md:flex-row">
        <Breakdown
          title={`By Stage · ${chosen}`}
          total={p?.count ?? 0}
          parts={p && p.byStage.map((s) => ({ key: s.status.id, label: s.status.name, count: s.count, note: s.value ? inr(s.value) : undefined }))}
        />
        <Breakdown
          title={`Leads per Month · ${spanLabel}`}
          total={m?.total.count ?? 0}
          parts={m && m.months.map((x) => ({ key: x.month, label: rowLabel(x), count: x.count, note: x.value ? inr(x.value) : undefined }))}
        />
      </div>

      <section className="flex min-w-0 flex-col rounded-[16px] border border-stroke2 bg-primary px-4 sm:px-5">
        <h2 className="py-4 text-[18px] font-semibold tracking-[-0.36px] text-black">Monthly Breakdown · {spanLabel}</h2>
        <div className="table-scroll">
          <div role="table" aria-label={`Leads by month, ${spanLabel}`} className="flex min-w-[1000px] flex-col">
            <div role="row" className="flex border-b border-stroke2 py-3 text-[13px] font-medium text-nav/80">
              {COLS.map(([l, w]) => (
                <p key={l} role="columnheader" className="shrink-0 pr-3" style={col(w)}>
                  {l}
                </p>
              ))}
            </div>
            {!m && !monthly.error && !tooLong && <SkeletonRows columns={COLS.map(([, w]) => w)} grow />}
            {!m && monthly.error && !tooLong && <LoadFailed what="the months" onRetry={monthly.reload} />}
            {tooLong && <p className="border-b border-stroke2 py-8 text-center text-[14px] text-muted">The monthly breakdown covers up to {MAX_MONTHS / 12} years: pick a shorter range to see it month by month.</p>}
            {m?.months.length === 0 && <p className="border-b border-stroke2 py-8 text-center text-[14px] text-muted">No months of {spanLabel} have started yet.</p>}
            {m?.months.map((x) => {
              const n = Number(x.month.slice(5, 7));
              const on = !range && ym?.year === year && ym.month === n;
              return (
                <div key={x.month} role="row" className={`flex items-center border-b border-stroke2 py-2.5 ${on ? "bg-[rgb(71_215_251/0.12)]" : ""}`}>
                  <div role="cell" className="shrink-0 pr-3" style={col(COLS[0][1])}>
                    {range ? (
                      <p className="text-[14px] font-semibold text-black">{rowLabel(x)}</p>
                    ) : (
                      // Picks the month for the whole Leads module: these figures, the table, the pipeline and Report
                      <button
                        suppressHydrationWarning
                        type="button"
                        aria-pressed={on}
                        onClick={() => setMonth(on ? { year, month: null } : { year, month: n })}
                        className="cursor-pointer text-left text-[14px] font-semibold text-link hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
                      >
                        {rowLabel(x)}
                      </button>
                    )}
                  </div>
                  <Row figures={x} />
                </div>
              );
            })}
            {m && m.months.length > 0 && (
              <div role="row" className="flex items-center py-3 *:font-semibold">
                <p role="cell" className={cell} style={col(COLS[0][1])}>
                  {range ? "Total" : `Total ${year}`}
                </p>
                <Row figures={m.total} />
              </div>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}

/** A month's (or the year's) figures, after its Month cell. */
function Row({ figures: x }: { figures: Figures }) {
  return (
    <>
      <p role="cell" className={cell} style={col(72)}>{x.count}</p>
      <p role="cell" className={cell} style={col(72)}>{x.active}</p>
      <p role="cell" className={cell} style={col(88)}>{x.won}</p>
      <p role="cell" className={cell} style={col(64)}>{x.lost}</p>
      <p role="cell" className={cell} style={col(96)}>{pct(x.won, x.count)}</p>
      <p role="cell" className={cell} style={col(132)}>{money(x.value)}</p>
      <p role="cell" className={cell} style={col(132)}>{money(x.wonValue)}</p>
      <p role="cell" className={cell} style={col(116)}>{money(x.rate)}</p>
      <p role="cell" className={cell} style={col(80)}>{x.quantity}</p>
    </>
  );
}
