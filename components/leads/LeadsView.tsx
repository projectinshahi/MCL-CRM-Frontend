"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { createContext, use, useCallback, useLayoutEffect, useRef, useState, type Dispatch, type KeyboardEvent, type ReactNode, type SetStateAction } from "react";
import { Icon } from "@/components/Icon";
import { useReport } from "@/components/feedback";
import { activeFilters, FilterMenu, PageHeader, Popover, PrimaryButton, SearchBox, ToolButton } from "@/components/ui";
import { CreateLeadModal, PRIORITIES, useLookups } from "@/components/leads/LeadModals";
import { SubtitleSkeleton } from "@/components/skeletons";
import { cap, useApi, useDebounced, type List } from "@/lib/api";
import { RangeDialog } from "@/components/PeriodPicker";
import { createdIn, MONTH_NAMES, monthDays, monthLabel, todayIST, type LeadMonth } from "@/lib/period";

type Filter = { sourceId: string; priority: string };
type Ctx = {
  search: string; // what the box shows
  q: string; // what the API is asked: the search once typing pauses
  setSearch: (v: string) => void;
  filter: Filter;
  setFilter: Dispatch<SetStateAction<Filter>>;
  month: LeadMonth; // the month, year or custom range of days the leads were created in; null = all time
  setMonth: (m: LeadMonth) => void;
  version: number; // bumped after a create so the table / pipeline refetch
  refresh: () => void;
};

const LeadsCtx = createContext<Ctx | null>(null);

// Shared by the Table, Pipeline and Monthly Reports views; Search, Filter and the month are sent to the API (the
// month as the India days it covers, the from / to every lead endpoint takes, export included).
export function useLeads() {
  const ctx = use(LeadsCtx);
  if (!ctx) throw new Error("useLeads must be used inside <LeadsView>");
  return { ...ctx, query: { q: ctx.q, sourceId: ctx.filter.sourceId, priority: ctx.filter.priority, ...monthDays(ctx.month) } };
}

/** The year and month now, in India. */
export function thisMonthIST() {
  const today = todayIST();
  return { year: Number(today.slice(0, 4)), month: Number(today.slice(5, 7)) };
}

// Arrow keys, Home and End move between the month menu's buttons (Tab closes it, back on its button: Popover).
function moveFocus(e: KeyboardEvent<HTMLElement>) {
  const items = [...e.currentTarget.querySelectorAll<HTMLButtonElement>("button:not(:disabled)")];
  const at = items.indexOf(document.activeElement as HTMLButtonElement);
  const to = ({ ArrowRight: at + 1, ArrowDown: at + 1, ArrowLeft: at - 1, ArrowUp: at - 1, Home: 0, End: items.length - 1 } as Record<string, number>)[e.key];
  if (to === undefined) return;
  e.preventDefault();
  items[(to + items.length) % items.length]?.focus();
}

const menuItem = "flex h-9 cursor-pointer items-center justify-center rounded-[8px] text-[14px] font-medium text-nav transition-colors hover:bg-bg5 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent aria-pressed:bg-button aria-pressed:text-white";

/** The month filter: a year (back to the oldest lead's), its months up to this one, the whole year, a custom range of
 * days, or all time. */
function MonthPicker() {
  const { month, setMonth } = useLeads();
  const btn = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [custom, setCustom] = useState(false); // the custom range dialog
  const close = useCallback(() => setOpen(false), []);
  const now = thisMonthIST();
  const [year, setYear] = useState(now.year); // the year the menu shows
  const ym = month && "year" in month ? month : null; // a month or a year picked
  const range = month && "from" in month ? month : null;
  // The oldest lead the user can see: the year menu starts there (asked only while the menu is open).
  const oldest = useApi<List<{ createdAt: string }>>(open ? "/leads" : null, { pageSize: 1, sort: "oldest" }, 0, { keep: true }).data?.items[0];
  const firstYear = Math.min(year, oldest ? Number(todayIST(new Date(oldest.createdAt)).slice(0, 4)) : now.year);
  const pick = (m: LeadMonth) => {
    setOpen(false);
    setMonth(m);
  };
  const step = "flex size-8 cursor-pointer items-center justify-center rounded-[8px] text-nav transition-colors hover:bg-bg5 focus-visible:outline-2 focus-visible:outline-focus disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent";
  return (
    <>
      <ToolButton
        label={monthLabel(month)}
        icon="calendar"
        btnRef={btn}
        onClick={() => {
          if (!open) setYear(ym?.year ?? (range ? Number(range.to.slice(0, 4)) : now.year));
          setOpen(!open);
        }}
      />
      <Popover anchor={btn} open={open} onClose={close} align="end">
        <div role="group" aria-label="Leads created in" onKeyDown={moveFocus} className="flex w-[252px] flex-col gap-2 p-3">
          <div className="flex items-center justify-between">
            <button suppressHydrationWarning type="button" aria-label="Previous year" disabled={year <= firstYear} onClick={() => setYear(year - 1)} className={step}>
              <Icon name="arrow-right" size={16} className="rotate-180" />
            </button>
            <p className="text-[14px] font-semibold text-black" aria-live="polite">{year}</p>
            <button suppressHydrationWarning type="button" aria-label="Next year" disabled={year >= now.year} onClick={() => setYear(year + 1)} className={step}>
              <Icon name="arrow-right" size={16} />
            </button>
          </div>
          <div className="grid grid-cols-3 gap-1">
            {MONTH_NAMES.map((name, i) => {
              const on = ym?.year === year && ym.month === i + 1;
              return (
                <button
                  suppressHydrationWarning
                  key={name}
                  type="button"
                  aria-label={`${name} ${year}`}
                  aria-pressed={on}
                  data-autofocus={on || undefined}
                  disabled={year === now.year && i + 1 > now.month} // no leads can have been created yet
                  onClick={() => pick({ year, month: i + 1 })}
                  className={menuItem}
                >
                  {name.slice(0, 3)}
                </button>
              );
            })}
          </div>
          <div className="flex flex-col gap-1 border-t border-stroke2 pt-2">
            <button suppressHydrationWarning type="button" aria-pressed={ym?.year === year && ym.month === null} onClick={() => pick({ year, month: null })} className={`${menuItem} justify-start px-2.5`}>
              All months of {year}
            </button>
            <button
              suppressHydrationWarning
              type="button"
              aria-pressed={!!range}
              aria-haspopup="dialog"
              data-autofocus={range ? true : undefined}
              onClick={() => {
                setOpen(false);
                setCustom(true);
              }}
              className={`${menuItem} justify-start px-2.5`}
            >
              Custom range…
            </button>
            <button suppressHydrationWarning type="button" aria-pressed={month === null} onClick={() => pick(null)} className={`${menuItem} justify-start px-2.5`}>
              All time{month && <span className="ml-auto text-[12px] font-semibold text-link">Clear</span>}
            </button>
          </div>
        </div>
      </Popover>
      <RangeDialog
        open={custom}
        initial={range ?? undefined}
        onClose={() => setCustom(false)}
        onApply={(r) => {
          setCustom(false);
          setMonth(r);
        }}
      />
    </>
  );
}

/* ---------- Filter dropdown (Figma 1:7751 collapsed / 1:7770 Sources expanded): shared FilterMenu ---------- */
function LeadFilterMenu({ onPicked }: { onPicked: () => void }) {
  const { filter, setFilter } = useLeads();
  const { sources } = useLookups();
  return (
    <FilterMenu
      groups={[
        { key: "sourceId", label: "Sources", options: sources.map((s) => ({ value: s.id, label: s.name })) },
        { key: "priority", label: "Priority", options: PRIORITIES.map((p) => ({ value: p, label: cap(p) })) },
      ]}
      value={filter}
      onPick={(key, value) => {
        setFilter((f) => ({ ...f, [key]: value }));
        onPicked();
      }}
    />
  );
}

// Search / Report / Filter group: inside the table card (Table view), in the toggle row (Pipeline view).
export function LeadTools({ className = "" }: { className?: string }) {
  const { search, setSearch, filter, query } = useLeads();
  const report = useReport("/leads/export", "Leads report");
  const btn = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  return (
    <div className={`flex w-full flex-wrap items-center justify-end gap-2 sm:w-auto ${className}`}>
      <SearchBox value={search} onChange={setSearch} />
      {/* Report: every lead matching the search, filters and month (all pages), as an Excel workbook (.xlsx) */}
      <ToolButton label="Report" icon="download" busy={report.busy} onClick={() => report.run(query)} />
      <MonthPicker />
      <ToolButton label="Filter" icon="filter" btnRef={btn} count={activeFilters(filter)} onClick={() => setOpen((o) => !o)} />
      {/* Figma 1:7751: hangs from the Filter button, right edges lined up */}
      <Popover anchor={btn} open={open} onClose={close} align="end">
        <LeadFilterMenu onPicked={close} />
      </Popover>
    </div>
  );
}

/* ---------- Table View / Pipeline View / Monthly Reports segmented control (1:6139 / 1:6998) ---------- */
// Fixed widths (14px text + 2×14 padding) so the active pill can slide between them; 40px tall like the tools beside it.
const VIEWS = [
  { href: "/leads", label: "Table View", w: 104 },
  { href: "/leads/pipeline", label: "Pipeline View", w: 124 },
  { href: "/leads/monthly", label: "Monthly Reports", w: 140 },
];

function ViewToggle({ view }: { view: number }) {
  return (
    // Three views can be wider than a phone: the row then scrolls sideways (focus rings are drawn inside, unclipped).
    <nav aria-label="Leads view" className="relative flex max-w-full gap-1 overflow-x-auto rounded-[12px] border border-stroke2 bg-primary p-[3px]">
      {/* Smart Animate 300ms ease-out (Figma 1:6143 / 1:6999) */}
      <span
        aria-hidden
        className="absolute top-[3px] left-[3px] h-8 rounded-[9px] bg-button transition-[translate,width]"
        style={{ width: VIEWS[view]!.w, translate: `${VIEWS.slice(0, view).reduce((x, v) => x + v.w + 4, 0)}px` }}
      />
      {VIEWS.map((v, i) => {
        const active = i === view;
        return (
          <Link
            key={v.href}
            href={v.href}
            aria-current={active ? "page" : undefined}
            style={{ width: v.w }}
            className={`relative flex h-8 shrink-0 items-center justify-center rounded-[9px] text-[14px] font-medium whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus ${active ? "text-white" : "text-black"}`}
          >
            {v.label}
          </Link>
        );
      })}
    </nav>
  );
}

/* ---------- Shared layout for /leads (Table), /leads/pipeline and /leads/monthly ---------- */
export function LeadsView({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const current = pathname.endsWith("/pipeline") ? 1 : pathname.endsWith("/monthly") ? 2 : 0;
  const [search, setSearch] = useState("");
  const q = useDebounced(search);
  const [filter, setFilter] = useState<Filter>({ sourceId: "", priority: "" });
  const [month, setMonth] = useState<LeadMonth>(null);
  const [version, setVersion] = useState(0);
  const [creating, setCreating] = useState(false);
  const closeCreate = useCallback(() => setCreating(false), []);
  const refresh = useCallback(() => setVersion((v) => v + 1), []);
  // The leads created in the chosen month (all of them for all time), before search and filters
  const all = useApi<List<unknown>>("/leads", { pageSize: 1, ...monthDays(month) }, version);
  const total = all.data?.total;
  // Switching views replays the dissolve on the same element. A key={pathname} remount did that before, but it also
  // threw the kept views away (Next keeps visited pages mounted): the table lost its page, and every switch, even
  // back from a lead, showed skeletons and fetched the leads or the whole board again.
  const view = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    for (const a of view.current?.getAnimations() ?? []) {
      a.cancel();
      a.play();
    }
  }, [current]);

  return (
    <LeadsCtx value={{ search, q, setSearch, filter, setFilter, month, setMonth, version, refresh }}>
      <div className="flex flex-col gap-4 p-4 sm:p-6">
        <PageHeader
          title="Leads Management"
          subtitle={total === undefined ? !all.error && <SubtitleSkeleton /> : month ? `${total} Leads created ${createdIn(month)}` : `${total} Total Leads`}
          action={<PrimaryButton onClick={() => setCreating(true)}>Add Lead</PrimaryButton>}
        />
        <div className="flex flex-wrap items-center justify-between gap-3">
          <ViewToggle view={current} />
          {current > 0 && (
            <div className="w-full animate-dissolve sm:w-auto">
              {/* Pipeline frame (1:7005): Search / Report / Filter sit on the page, filled with primary */}
              <LeadTools className="*:bg-primary!" />
            </div>
          )}
        </div>
        <div ref={view} className="min-w-0 animate-dissolve">
          {children}
        </div>
      </div>
      <CreateLeadModal
        open={creating}
        onClose={closeCreate}
        onCreate={() => {
          refresh();
          closeCreate();
        }}
      />
    </LeadsCtx>
  );
}
