"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState, type ReactNode } from "react";
import { useReport } from "@/components/feedback";
import { useMe } from "@/components/Shell";
import { SkeletonLines, SkeletonRows } from "@/components/skeletons";
import { Badge, col, EmptyState, LoadFailed, PageHeader, Pagination, SearchBox, SelectField, StageBadge, ToolButton } from "@/components/ui";
import { typeLabel, type Customer } from "@/components/customers/CustomerModals";
import { TYPE_LABEL, type FollowUp } from "@/components/followups/NewFollowUpForm";
import type { Lead, Ref, Status } from "@/components/leads/LeadModals";
import { cap, day, inr, paging, useApi, useDebounced, type List } from "@/lib/api";
import { daysLabel } from "@/lib/period";

// Dashboard → a figure's report: the records behind it, with the same filters and record scope as the figure (the
// lead figures' period too), breakdowns, search, sort and pages, and a download of all of it (every page): Excel for leads, CSV otherwise.
// /reports?type=leads&stage=won&from=2026-11-01&to=2026-11-30 · type=customers&status=active · type=follow-ups&status=overdue

type Kind = "leads" | "customers" | "follow-ups";
const PERM: Record<Kind, string> = { leads: "leads", customers: "customers", "follow-ups": "follow_ups" };
// The figures' own filters, as the dashboard links them (anything else in the address is ignored)
const FILTERS: Record<Kind, string[]> = { leads: ["from", "to", "statusId", "stage", "sourceId"], customers: ["status"], "follow-ups": ["status"] };
const LEAD_SORTS = [
  { value: "newest", label: "Newest first" },
  { value: "oldest", label: "Oldest first" },
  { value: "rate_desc", label: "Rate: high to low" },
  { value: "rate_asc", label: "Rate: low to high" },
  { value: "value_desc", label: "Value: high to low" },
  { value: "value_asc", label: "Value: low to high" },
  { value: "title", label: "Title A–Z" },
];

const section = "flex min-w-0 flex-col rounded-[16px] border border-stroke2 bg-primary px-4 sm:px-5";
const h2 = "text-[18px] font-semibold tracking-[-0.36px] text-black";
const cell = "shrink-0 pr-3 text-[14px] font-medium break-words text-black";
const head = "shrink-0 pr-3";
const link = "hover:text-link hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus";

/** A figure at the top of the report (the same look as the dashboard's cards). */
function Figure({ label, value }: { label: string; value: string | null }) {
  return (
    <div className="flex min-w-0 flex-col gap-1 rounded-[16px] border border-stroke2 bg-primary px-4 py-3.5">
      <p className="text-[13px] font-medium text-nav opacity-80">{label}</p>
      {value === null ? <SkeletonLines rows={1} /> : <p className="text-[24px] leading-7 font-bold text-black">{value}</p>}
    </div>
  );
}

type Part = { key: string; label: ReactNode; count: number; note?: string; href?: string };
/** One breakdown (by stage, source, type…): each part's count and share, linking to that part alone where it can. */
function Breakdown({ title, parts, total }: { title: string; parts: Part[] | null; total: number }) {
  return (
    <div className="flex min-w-0 flex-1 flex-col gap-3 rounded-[16px] border border-stroke2 bg-primary p-4">
      <p className="text-[16px] font-semibold tracking-[-0.32px] text-black">{title}</p>
      {!parts && <SkeletonLines rows={3} />}
      {parts?.length === 0 && <p className="text-[14px] text-nav">Nothing to break down.</p>}
      <ul className="flex flex-col gap-2.5">
        {parts?.map((p) => (
          <li key={p.key} className="flex flex-col gap-1">
            <div className="flex items-center justify-between gap-3 text-[14px] text-black">
              {p.href ? <Link href={p.href} className={`min-w-0 break-words ${link}`}>{p.label}</Link> : <span className="min-w-0 break-words">{p.label}</span>}
              <span className="shrink-0 font-medium">
                {p.count} · {total ? Math.round((p.count / total) * 1000) / 10 : 0}%{p.note && <span className="ml-1 text-[13px] font-normal text-nav">{p.note}</span>}
              </span>
            </div>
            <div className="h-1.5 rounded-full bg-stroke2">
              <div className="h-full rounded-full bg-button" style={{ width: `${total ? (p.count / total) * 100 : 0}%` }} />
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

type LeadBreakdown = { count: number; value: number; rate: number; byStage: { status: Status; count: number; value: number }[]; bySource: { source: Ref | null; count: number; value: number }[] };
type CustomerBreakdown = { count: number; byType: { type: string | null; count: number }[]; bySource: { source: Ref | null; count: number }[] };
type FollowUpBreakdown = { count: number; byType: { type: FollowUp["type"]; label: string; count: number }[]; byAssignee: { assignee: Ref | null; count: number }[] };

export default function ReportPage() {
  const params = useSearchParams();
  const kind = params.get("type") as Kind;
  const known = kind in PERM;
  const me = useMe();
  const allowed = !!me && known && me.permissions.includes(PERM[kind]);
  // The figure's filters, from the address
  const filters = Object.fromEntries((known ? FILTERS[kind] : []).flatMap((k) => (params.get(k) ? [[k, params.get(k)!]] : []))) as Record<string, string>;
  const [search, setSearch] = useState("");
  const q = useDebounced(search.trim(), 300);
  const [sort, setSort] = useState("newest");
  const query = { ...filters, q: q || undefined, ...(kind === "leads" && { sort }) };
  // A new search or sort starts again at page 1.
  const key = JSON.stringify(query);
  const [paged, setPaged] = useState({ key, page: 1 });
  const page = paged.key === key ? paged.page : 1;
  const setPage = (p: number) => setPaged({ key, page: p });

  const base = allowed ? `/${kind}` : null;
  const list = useApi<List<Lead | Customer | FollowUp>>(base, { ...query, page });
  const breakdown = useApi<{ count: number }>(base && `${base}/breakdown`, query);
  const statuses = useApi<Status[]>(allowed && kind === "leads" ? "/settings/lead-statuses" : null, undefined, 0, { keep: true }).data ?? [];
  const sources = useApi<Ref[]>(allowed && kind === "leads" ? "/settings/lead-sources" : null, undefined, 0, { keep: true }).data ?? [];
  const report = useReport(`/${known ? kind : "leads"}/export`, "Report");
  // Each report's own breakdown (by stage and source, type and source, or type and assignee)
  const b = breakdown.error ? null : breakdown.data;
  const lb = b as LeadBreakdown | null;
  const cb = b as CustomerBreakdown | null;
  const fb = b as FollowUpBreakdown | null;

  // What the report is of, in words
  // A breakdown part alone: this report narrowed to one stage (instead of a stage group) or one source
  const narrowTo = (k: "statusId" | "sourceId", v: string) => {
    const next: Record<string, string> = { type: "leads", ...filters, [k]: v };
    if (k === "statusId") delete next.stage;
    return `/reports?${new URLSearchParams(next)}`;
  };
  const stageName = statuses.find((s) => s.id === filters.statusId)?.name;
  const sourceName = filters.sourceId === "none" ? null : sources.find((s) => s.id === filters.sourceId)?.name;
  const title =
    kind === "leads"
      ? [
          { won: "Converted Leads", lost: "Lost Leads", active: "Active Leads" }[filters.stage ?? ""] ?? (filters.statusId ? `Leads in ${stageName ?? "this stage"}` : "All Leads"),
          filters.sourceId && (sourceName === null ? "with no source" : `from ${sourceName ?? "this source"}`),
        ]
          .filter(Boolean)
          .join(" ")
      : kind === "customers"
        ? filters.status === "active" ? "Active Customers" : filters.status === "inactive" ? "Inactive Customers" : "Customers"
        : kind === "follow-ups"
          ? { due_today: "Follow Ups Due Today", overdue: "Overdue Follow Ups", pending: "Pending Follow Ups", completed: "Completed Follow Ups" }[filters.status ?? ""] ?? "Follow Ups"
          : "Report";
  const covers = kind === "leads" ? (filters.from && filters.to ? `Leads created ${daysLabel(filters.from, filters.to)}` : "All time") : "As of today";

  if (!known || (me && !allowed))
    return (
      <div className="flex flex-col gap-4 p-4 sm:p-6">
        <PageHeader title="Report" subtitle={<Link href="/" className="text-link hover:underline">Back to the dashboard</Link>} />
        <section className={section}>
          <EmptyState>{known ? "You don't have access to these records." : "This report doesn't exist. Open a report from the dashboard."}</EmptyState>
        </section>
      </div>
    );

  const total = b?.count ?? 0;
  const fmtValue = (n: number) => (n ? inr(n) : "₹0");
  return (
    <div className="flex flex-col gap-4 p-4 sm:p-6">
      <PageHeader
        title={title}
        subtitle={
          <>
            {covers} ·{" "}
            <Link href="/" className="text-link hover:underline">
              Back to the dashboard
            </Link>
          </>
        }
      />

      {/* The figures and breakdowns cover the report's filters and search (all pages) */}
      {breakdown.error && <LoadFailed what="the breakdown" onRetry={breakdown.reload} />}
      {kind === "leads" && (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <Figure label="Leads" value={lb ? String(lb.count) : null} />
            <Figure label="Expected Value" value={lb ? fmtValue(lb.value) : null} />
            <Figure label="Rate" value={lb ? fmtValue(lb.rate) : null} />
          </div>
          <div className="flex flex-col gap-4 md:flex-row">
            <Breakdown
              title="By Stage"
              total={total}
              parts={lb && lb.byStage.map((s) => ({ key: s.status.id, label: s.status.name, count: s.count, note: s.value ? inr(s.value) : undefined, href: narrowTo("statusId", s.status.id) }))}
            />
            <Breakdown
              title="By Source"
              total={total}
              parts={lb && lb.bySource.map((s) => ({ key: s.source?.id ?? "none", label: s.source?.name ?? "No source", count: s.count, note: s.value ? inr(s.value) : undefined, href: narrowTo("sourceId", s.source?.id ?? "none") }))}
            />
          </div>
        </>
      )}
      {kind === "customers" && (
        <div className="flex flex-col gap-4 md:flex-row">
          <Breakdown title="By Customer Type" total={total} parts={cb && cb.byType.map((t) => ({ key: t.type ?? "none", label: typeLabel(t.type) ?? "No type", count: t.count }))} />
          <Breakdown title="By Source" total={total} parts={cb && cb.bySource.map((s) => ({ key: s.source?.id ?? "none", label: s.source?.name ?? "No source", count: s.count }))} />
        </div>
      )}
      {kind === "follow-ups" && (
        <div className="flex flex-col gap-4 md:flex-row">
          <Breakdown title="By Type" total={total} parts={fb && fb.byType.map((t) => ({ key: t.type, label: t.label, count: t.count }))} />
          <Breakdown title="By Assigned User" total={total} parts={fb && fb.byAssignee.map((a) => ({ key: a.assignee?.id ?? "none", label: a.assignee?.name ?? "Unassigned", count: a.count }))} />
        </div>
      )}

      <section className={section}>
        <div className="flex flex-wrap items-center justify-between gap-2 py-4">
          <h2 className={h2}>Records</h2>
          <div className="flex flex-wrap items-center justify-end gap-2">
            <SearchBox value={search} onChange={setSearch} />
            {kind === "leads" && (
              <div className="w-[190px]">
                <SelectField value={sort} options={LEAD_SORTS} display={LEAD_SORTS.find((s) => s.value === sort)?.label} onChange={setSort} />
              </div>
            )}
            {/* Download: every record of this report (all pages), with its filters, search and order (leads: .xlsx; others: CSV) */}
            <ToolButton label="Download" icon="download" busy={report.busy} onClick={() => report.run(query)} />
          </div>
        </div>
        <div className="table-scroll">
          {kind === "leads" && <LeadRows list={list as ReturnType<typeof useApi<List<Lead>>>} filtered={!!q} />}
          {kind === "customers" && <CustomerRows list={list as ReturnType<typeof useApi<List<Customer>>>} filtered={!!q} />}
          {kind === "follow-ups" && <FollowUpRows list={list as ReturnType<typeof useApi<List<FollowUp>>>} filtered={!!q} />}
        </div>
        {list.data && <Pagination {...paging(list.data, kind === "follow-ups" ? "Follow ups" : cap(kind), setPage)} />}
      </section>
    </div>
  );
}

type Rows<T> = { list: ReturnType<typeof useApi<List<T>>>; filtered: boolean };
const none = (filtered: boolean) => <EmptyState>{filtered ? "No records match your search." : "No records for this report."}</EmptyState>;

const LEAD_COLS = [["Title", 200], ["Stage", 112], ["Source", 110], ["Customer Type", 100], ["Destination", 120], ["Service", 110], ["Qty", 56], ["Rate", 96], ["Value", 104], ["Owner", 120], ["Created", 92]] as const;
function LeadRows({ list, filtered }: Rows<Lead>) {
  return (
    <div className="flex min-w-[1220px] flex-col">
      <div className="flex border-b border-stroke2 py-3 text-[13px] font-medium text-nav/80">
        {LEAD_COLS.map(([l, w]) => <p key={l} className={head} style={col(w)}>{l}</p>)}
      </div>
      {!list.data && !list.error && <SkeletonRows columns={LEAD_COLS.map(([, w]) => w)} grow />}
      {!list.data && list.error && <LoadFailed what="the records" onRetry={list.reload} />}
      {list.data?.items.length === 0 && none(filtered)}
      {list.data?.items.map((l) => (
        <div key={l.id} className="flex items-center border-b border-stroke2 py-2.5">
          <p className={cell} style={col(200)}><Link href={`/leads/${l.id}`} className={link}>{l.title}</Link></p>
          <div className="shrink-0 pr-3" style={col(112)}><StageBadge status={l.status} width={80} /></div>
          <p className={cell} style={col(110)}>{l.source?.name ?? "------"}</p>
          <p className={cell} style={col(100)}>{typeLabel(l.customerType) ?? "------"}</p>
          <p className={cell} style={col(120)}>{l.shipment.destinationCountry ?? "------"}</p>
          <p className={cell} style={col(110)}>{l.service?.name ?? "------"}</p>
          <p className={cell} style={col(56)}>{l.quantity ?? "------"}</p>
          <p className={cell} style={col(96)}>{inr(l.rate)}</p>
          <p className={cell} style={col(104)}>{inr(l.expectedValue)}</p>
          <p className={cell} style={col(120)}>{l.owner?.name ?? "------"}</p>
          <p className={cell} style={col(92)}>{day(l.createdAt)}</p>
        </div>
      ))}
    </div>
  );
}

const CUSTOMER_COLS = [["Customer ID", 100], ["Name", 180], ["Company", 160], ["Type", 100], ["Phone", 140], ["Source", 110], ["Assigned to", 120], ["Status", 96], ["Created", 92]] as const;
function CustomerRows({ list, filtered }: Rows<Customer>) {
  return (
    <div className="flex min-w-[1100px] flex-col">
      <div className="flex border-b border-stroke2 py-3 text-[13px] font-medium text-nav/80">
        {CUSTOMER_COLS.map(([l, w]) => <p key={l} className={head} style={col(w)}>{l}</p>)}
      </div>
      {!list.data && !list.error && <SkeletonRows columns={CUSTOMER_COLS.map(([, w]) => w)} grow />}
      {!list.data && list.error && <LoadFailed what="the records" onRetry={list.reload} />}
      {list.data?.items.length === 0 && none(filtered)}
      {list.data?.items.map((c) => (
        <div key={c.id} className="flex items-center border-b border-stroke2 py-2.5">
          <p className={`${cell} font-semibold text-selected`} style={col(100)}>{c.code}</p>
          <p className={cell} style={col(180)}><Link href={`/customers/${c.id}`} className={link}>{c.name}</Link></p>
          <p className={cell} style={col(160)}>{c.company ?? "------"}</p>
          <p className={cell} style={col(100)}>{typeLabel(c.type) ?? "------"}</p>
          <p className={cell} style={col(140)}>{c.phone ?? "------"}</p>
          <p className={cell} style={col(110)}>{c.source?.name ?? "------"}</p>
          <p className={cell} style={col(120)}>{c.assignee?.name ?? "------"}</p>
          <div className="shrink-0 pr-3" style={col(96)}><Badge label={cap(c.status)} width={72} /></div>
          <p className={cell} style={col(92)}>{day(c.createdAt)}</p>
        </div>
      ))}
    </div>
  );
}

const FOLLOW_UP_COLS = [["Due", 92], ["Status", 104], ["Type", 96], ["Lead", 200], ["Note", 260], ["Assigned to", 120], ["Created", 92]] as const;
function FollowUpRows({ list, filtered }: Rows<FollowUp>) {
  return (
    <div className="flex min-w-[1000px] flex-col">
      <div className="flex border-b border-stroke2 py-3 text-[13px] font-medium text-nav/80">
        {FOLLOW_UP_COLS.map(([l, w]) => <p key={l} className={head} style={col(w)}>{l}</p>)}
      </div>
      {!list.data && !list.error && <SkeletonRows columns={FOLLOW_UP_COLS.map(([, w]) => w)} grow />}
      {!list.data && list.error && <LoadFailed what="the records" onRetry={list.reload} />}
      {list.data?.items.length === 0 && none(filtered)}
      {list.data?.items.map((f) => (
        <div key={f.id} className="flex items-center border-b border-stroke2 py-2.5">
          <p className={cell} style={col(92)}>{day(f.dueDate)}</p>
          <div className="shrink-0 pr-3" style={col(104)}><Badge label={cap(f.status)} width={80} /></div>
          <p className={cell} style={col(96)}>{TYPE_LABEL[f.type]}</p>
          <p className={cell} style={col(200)}><Link href={`/leads/${f.lead.id}`} className={link}>{f.lead.label}</Link></p>
          <p className={cell} style={col(260)}>{f.note}</p>
          <p className={cell} style={col(120)}>{f.assignee?.name ?? "------"}</p>
          <p className={cell} style={col(92)}>{day(f.createdAt)}</p>
        </div>
      ))}
    </div>
  );
}
