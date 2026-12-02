"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useRef, useState } from "react";
import { CreateTransferModal, ReceiveTransferModal } from "@/components/operations/TransferModals";
import { useMe } from "@/components/Shell";
import { SkeletonRows, SubtitleSkeleton } from "@/components/skeletons";
import { activeFilters, Badge, col, DateField, EmptyState, FilterMenu, IconButton, LoadFailed, PageHeader, Pagination, Popover, PrimaryButton, SearchBox, ToolButton } from "@/components/ui";
import { dateTime, paging, useApi, useDebounced, type List } from "@/lib/api";
import { BRANCH_LABEL, BRANCHES, branchesOf, route, STATUS, type Transfer } from "@/lib/transfers";

type Tab = "all" | "incoming" | "outgoing" | "completed";
type Counts = Record<Tab, number>;
const TABS: { key: Tab; label: string; caption: string }[] = [
  { key: "all", label: "All Transfers", caption: "Both branches" },
  { key: "incoming", label: "Incoming", caption: "Pending acceptance" },
  { key: "outgoing", label: "Outgoing", caption: "Dispatched, in transit" },
  { key: "completed", label: "Completed", caption: "Accepted" },
];
const COLS = [["Transfer ID", 88], ["Date", 112], ["From → To", 132], ["Carrier / AWB", 124], ["Qty", 40], ["Weight (kg)", 64], ["Dispatched By", 104], ["Status", 150], ["Accepted By", 104], ["Actions", 104]] as const;
const cell = "shrink-0 pr-3 text-[14px] font-medium break-words text-black";
const small = "h-8 cursor-pointer rounded-[10px] px-2.5 text-[13px] font-semibold whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus";

export default function TransfersPage() {
  const me = useMe();
  const router = useRouter();
  const perms = me?.permissions ?? [];
  const mine = branchesOf(me?.branch);
  const mayCreate = perms.includes("transfers_create");
  const [tab, setTab] = useState<Tab>("all");
  const [filter, setFilter] = useState<Record<string, string>>({});
  const [dates, setDates] = useState({ from: "", to: "" });
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const q = useDebounced(query);
  const [searched, setSearched] = useState(q);
  if (searched !== q) {
    setSearched(q);
    setPage(1);
  }
  const listQuery = { tab, branch: filter.branch || undefined, from: dates.from || undefined, to: dates.to || undefined, q: q || undefined };
  const list = useApi<List<Transfer> & { counts: Counts }>("/operations/transfers", { ...listQuery, page }, 0, { keep: true });
  const [creating, setCreating] = useState(false);
  const [receiving, setReceiving] = useState<{ t: Transfer; mode: "accept" | "reject" } | null>(null);

  const filterBtn = useRef<HTMLButtonElement>(null);
  const dateBtn = useRef<HTMLButtonElement>(null);
  const [menu, setMenu] = useState<"filter" | "date" | null>(null);
  const closeMenu = useCallback(() => setMenu(null), []);
  const filtered = !!q || activeFilters(filter) > 0 || !!dates.from || !!dates.to;
  const counts = list.data?.counts;
  const saved = () => list.reload(); // a save changes the counts and which tab a transfer is in

  return (
    <div className="flex flex-col gap-4 p-4 sm:p-6">
      <PageHeader
        title="Internal Transfers"
        subtitle={
          list.data ? (
            <>
              Courier parcels between Kochi and Kozhikode{me?.branch ? ` · your branch: ${BRANCH_LABEL[me.branch]}` : ""}
            </>
          ) : (
            !list.error && <SubtitleSkeleton />
          )
        }
        action={
          mayCreate &&
          (mine.length ? (
            <PrimaryButton onClick={() => setCreating(true)}>New Transfer</PrimaryButton>
          ) : (
            <p className="max-w-[280px] text-[13px] text-nav">Your account has no branch yet, so you can&apos;t dispatch transfers. Ask an administrator to set one in Users.</p>
          ))
        }
      />

      {/* Summary cards: each is a tab */}
      <div role="tablist" aria-label="Transfers" className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {TABS.map((t) => (
          <button
            suppressHydrationWarning
            key={t.key}
            type="button"
            role="tab"
            aria-selected={tab === t.key}
            onClick={() => (setTab(t.key), setPage(1))}
            className={`flex cursor-pointer flex-col gap-1 rounded-[16px] border bg-primary px-4 py-3.5 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus ${tab === t.key ? "border-selected shadow-[0_0_0_1px_var(--color-selected)]" : "border-stroke2 hover:bg-bg5"}`}
          >
            <span className="text-[14px] font-medium text-nav">{t.label}</span>
            <span className="text-[24px] font-semibold text-black">{counts ? counts[t.key].toLocaleString("en-IN") : "–"}</span>
            <span className="text-[12px] text-nav opacity-80">{t.caption}</span>
          </button>
        ))}
      </div>

      <section className="flex min-w-0 flex-col rounded-[16px] border border-stroke2 bg-primary px-4 sm:px-5">
        <div className="flex flex-wrap items-center justify-between gap-2 py-4">
          <h2 className="text-[18px] font-semibold tracking-[-0.36px] text-black">{TABS.find((t) => t.key === tab)!.label}</h2>
          <div className="flex flex-wrap items-center justify-end gap-2">
            <SearchBox value={query} onChange={setQuery} />
            <ToolButton label="Date" icon="calendar" btnRef={dateBtn} count={(dates.from ? 1 : 0) + (dates.to ? 1 : 0)} onClick={() => setMenu((m) => (m === "date" ? null : "date"))} />
            <Popover anchor={dateBtn} open={menu === "date"} onClose={closeMenu} align="end">
              <div className="flex w-[260px] flex-col gap-3 p-3.5">
                {(["from", "to"] as const).map((k) => (
                  <div key={k} className="flex flex-col gap-1.5">
                    <span className="text-[13px] font-medium text-nav">{k === "from" ? "From" : "To"}</span>
                    <DateField
                      value={dates[k]}
                      min={k === "to" ? dates.from || undefined : undefined}
                      max={k === "from" ? dates.to || undefined : undefined}
                      onChange={(v) => (setDates((d) => ({ ...d, [k]: v })), setPage(1))}
                    />
                  </div>
                ))}
                {(dates.from || dates.to) && (
                  <button suppressHydrationWarning type="button" onClick={() => (setDates({ from: "", to: "" }), setPage(1))} className="cursor-pointer self-start text-[14px] font-semibold text-link">
                    Clear dates
                  </button>
                )}
              </div>
            </Popover>
            <ToolButton label="Warehouse" icon="filter" btnRef={filterBtn} count={activeFilters(filter)} onClick={() => setMenu((m) => (m === "filter" ? null : "filter"))} />
            <Popover anchor={filterBtn} open={menu === "filter"} onClose={closeMenu} align="end">
              <FilterMenu groups={[{ key: "branch", label: "Warehouse", options: BRANCHES }]} value={filter} onPick={(key, value) => (setFilter((f) => ({ ...f, [key]: value })), setPage(1))} />
            </Popover>
          </div>
        </div>

        <div className="table-scroll">
          <div className="flex min-w-[1022px] flex-col">
            <div className="flex border-b border-stroke2 py-3 text-[13px] font-medium text-nav/80">
              {COLS.map(([l, w]) => (
                <p key={l} className="shrink-0 pr-3" style={col(w)}>
                  {l}
                </p>
              ))}
            </div>
            {!list.data && !list.error && <SkeletonRows columns={COLS.map(([, w]) => w)} grow />}
            {!list.data && list.error && <LoadFailed what="transfers" onRetry={list.reload} />}
            {list.data?.items.length === 0 && (
              <EmptyState>
                {filtered
                  ? "No transfers match your search or filters."
                  : tab === "incoming"
                    ? "Nothing is on its way to your branch."
                    : tab === "outgoing"
                      ? "Nothing your branch sent is in transit."
                      : tab === "completed"
                        ? "No accepted transfers yet."
                        : "No transfers yet."}
              </EmptyState>
            )}
            {list.data?.items.map((t) => (
              <div key={t.id} className="flex items-center border-b border-stroke2 py-2.5">
                <p className={`${cell} font-semibold text-selected`} style={col(88)}>
                  <Link href={`/operations/transfers/${t.id}`} className="hover:underline">
                    {t.code}
                  </Link>
                </p>
                <p className={cell} style={col(112)}>{dateTime(t.transferDate)}</p>
                <p className={cell} style={col(132)}>
                  {route(t)}
                  {t.assignedTo && <span className="block text-[12px] font-normal text-nav">for {t.assignedTo.name}</span>}
                </p>
                <p className={cell} style={col(124)}>
                  {t.carrier ?? "------"}
                  {t.reference && <span className="block text-[12px] font-normal text-nav">{t.reference}</span>}
                </p>
                <p className={cell} style={col(40)}>{t.quantity}</p>
                <p className={cell} style={col(64)}>{t.weightKg}</p>
                <p className={cell} style={col(104)}>{t.createdBy.name}</p>
                <div className="shrink-0 pr-3" style={col(150)}>
                  <Badge label={STATUS[t.status].label} tone={STATUS[t.status].tone} />
                </div>
                <p className={cell} style={col(104)}>{t.status === "accepted" ? (t.receivedBy?.name ?? "------") : "------"}</p>
                <div className="flex shrink-0 items-center gap-1.5 pr-3" style={col(104)}>
                  <IconButton icon="eye" label={`View transfer ${t.code}`} onClick={() => router.push(`/operations/transfers/${t.id}`)} />
                  {t.canAccept && (
                    <button suppressHydrationWarning type="button" onClick={() => setReceiving({ t, mode: "accept" })} className={`${small} bg-button text-white hover:bg-secondary`}>
                      Accept
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>

        {list.data && <Pagination {...paging(list.data, "Transfers", setPage)} />}
      </section>

      {mayCreate && mine.length > 0 && (
        <CreateTransferModal
          open={creating}
          branches={mine}
          onClose={() => setCreating(false)}
          onCreated={() => {
            setCreating(false);
            saved();
          }}
        />
      )}
      <ReceiveTransferModal
        transfer={receiving?.t ?? null}
        mode={receiving?.mode ?? "accept"}
        onClose={() => setReceiving(null)}
        onDone={() => {
          setReceiving(null);
          saved();
        }}
      />
    </div>
  );
}
