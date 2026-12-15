"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useRemove } from "@/components/feedback";
import { NewCardDialog, newCard } from "@/components/rates/CardDetailsForm";
import { card, h2, primary, RatesFrame } from "@/components/rates/RatesFrame";
import { SkeletonRows } from "@/components/skeletons";
import { Badge, col, EmptyState, IconButton, LoadFailed } from "@/components/ui";
import { useApi } from "@/lib/api";
import { FORMULAS, label, RATE_TYPES, type RateCard } from "@/lib/rates";

// Settings → Courier Rate Management: every rate card, and + New Rate Card; each card can be opened, edited (its
// details and its country groups: countries, surcharge and prices), duplicated or deleted.
const COLS = [["Rate card", 200], ["Rate type", 90], ["FSC", 64], ["GST", 64], ["Equation", 180], ["Country groups", 136], ["Prices", 110], ["Status", 96], ["Actions", 92]] as const;
const pct = (v: string) => `${Number(v)}%`;
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;

export default function RateCardsPage() {
  const cards = useApi<RateCard[]>("/rate-cards");
  const router = useRouter();
  const { remove, removing } = useRemove(cards.reload);
  const [creating, setCreating] = useState(false);
  const del = (c: RateCard) =>
    remove(c.id, {
      path: `/rate-cards/${c.id}`,
      title: "Delete rate card?",
      message: (
        <>
          <b className="text-black">{c.name}</b> and its {plural(c.groups, "country group")} with {plural(c.prices, "price")} will be deleted. The calculator stops using it at once.
        </>
      ),
      confirmLabel: "Delete",
      success: "Rate card deleted",
      successDetail: c.name,
      failTitle: "Couldn't delete the rate card",
    });
  return (
    <RatesFrame
      sub={0}
      action={
        <button suppressHydrationWarning type="button" onClick={() => setCreating(true)} className={primary}>
          + New Rate Card
        </button>
      }
    >
      <section className={card}>
        <div className="flex flex-col gap-0.5">
          <h2 className={h2}>Rate cards</h2>
          <p className="text-[14px] text-nav">The Rate Calculator prices shipments from the active cards of the chosen rate type: the card&apos;s country group for the destination&apos;s country gives the price for the weight and the surcharge, then the card&apos;s FSC and GST apply. Click + New Rate Card to create a card, or open a card to edit its details and country groups, or to duplicate it.</p>
        </div>
        <div className="table-scroll">
          <div className="flex min-w-[1032px] flex-col">
            <div className="flex border-b border-stroke2 py-2.5 text-[13px] font-medium text-nav/80">
              {COLS.map(([l, w]) => (
                <p key={l} className={`shrink-0 pr-3 ${l === "Actions" ? "text-center" : ""}`} style={col(w)}>{l}</p>
              ))}
            </div>
            {!cards.data && !cards.error && <SkeletonRows columns={COLS.map(([, w]) => w)} rows={4} grow />}
            {!cards.data && cards.error && <LoadFailed what="rate cards" onRetry={cards.reload} />}
            {cards.data?.length === 0 && <EmptyState>No rate cards yet. Click + New Rate Card to add one.</EmptyState>}
            {cards.data?.map((c) => {
              const [s, tone] = (!c.active ? ["Inactive", "slate"] : !c.prices ? ["No prices", "amber"] : ["Active", "green"]) as [string, "slate" | "amber" | "green"];
              return (
                <div key={c.id} className="flex items-start border-b border-stroke2 py-2.5 text-[14px] font-medium text-black">
                  <p className="shrink-0 pr-3 break-words" style={col(200)}>
                    <Link href={`/settings/courier-rates/${c.id}`} className="font-semibold text-selected hover:text-link hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus">
                      {c.name}
                    </Link>
                  </p>
                  <p className="shrink-0 pr-3" style={col(90)}>{label(RATE_TYPES, c.rateType)}</p>
                  <p className="shrink-0 pr-3" style={col(64)}>{pct(c.fscPercent)}</p>
                  <p className="shrink-0 pr-3" style={col(64)}>{pct(c.gstPercent)}</p>
                  <p className="shrink-0 pr-3 text-[13px]" style={col(180)}>{label(FORMULAS, c.formulaMode)}</p>
                  <p className={`shrink-0 pr-3 ${c.groups ? "" : "text-nav"}`} style={col(136)}>{c.groups || "None"}</p>
                  <p className="shrink-0 pr-3" style={col(110)}>{c.prices}</p>
                  <div className="shrink-0" style={col(96)}>
                    <Badge label={s} tone={tone} />
                  </div>
                  <div className="flex shrink-0 justify-center gap-1" style={col(92)}>
                    <IconButton icon="edit" label={`Edit ${c.name}`} onClick={() => router.push(`/settings/courier-rates/${c.id}`)} />
                    <IconButton icon="delete" label={`Delete ${c.name}`} onClick={() => del(c)} disabled={removing === c.id} />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>
      {creating && <NewCardDialog initial={newCard()} onClose={() => setCreating(false)} />}
    </RatesFrame>
  );
}
