"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import { useMe } from "@/components/Shell";
import { useToast } from "@/components/feedback";
import { Icon } from "@/components/Icon";
import { SkeletonLines } from "@/components/skeletons";
import { IconButton, LoadFailed, PageHeader, SelectField, Spinner } from "@/components/ui";
import { api, useApi } from "@/lib/api";
import { label as labelOf, money, RATE_TYPES, type CalcOptions, type Quote, type QuoteResult, type RateType } from "@/lib/rates";

// The Rate Calculator: prices a shipment from the rate cards administrators enter in Settings → Courier Rate
// Management, for the rate type chosen (B2B, DC or Co-Courier): every card of it to compare, or one. Each card prices it from its
// country group for the destination's country (the rate for the weight and the surcharge), then adds its FSC and GST. Everyone sees the price, GST and total; administrators
// also the rate, surcharge and FSC. Nothing here is a price of its own: with no matching card, it says so.

type Recent = { at: string; rateType: RateType; card: string; destination: string; weight: string; result: string };

const label = "text-[13px] font-medium text-black opacity-70";
const input =
  "h-10 w-full rounded-[12px] border border-stroke2 bg-bg5 px-3.5 text-[14px] font-medium text-nav outline-none transition-[border-color,box-shadow] placeholder:text-nav/60 focus:border-stroke focus:shadow-[0_0_0_3px_rgb(71_215_251/0.25)]";
const section = "flex min-w-0 flex-col gap-3 rounded-[16px] border border-stroke2 bg-primary p-4 sm:p-5";
const h2 = "text-[18px] font-semibold tracking-[-0.36px] text-black";
const td = "py-2.5 pr-6";

function Row({ k, children, strong = false }: { k: ReactNode; children: ReactNode; strong?: boolean }) {
  return (
    <div className={`flex flex-col gap-0.5 border-b border-stroke2 py-2.5 last:border-b-0 sm:flex-row sm:items-start sm:gap-6 ${strong ? "font-semibold" : ""}`}>
      <p className="text-[14px] text-black/80 sm:basis-[220px] sm:shrink-0">{k}</p>
      <div className="min-w-0 text-[14px] break-words text-black">{children}</div>
    </div>
  );
}

const fscOf = (b: NonNullable<Quote["breakdown"]>) => `FSC (${Number(b.fscPercent)}% of ${b.formulaMode === "rate_only" ? "the rate" : "rate + surcharge"})`;

export default function CalculatorPage() {
  const options = useApi<CalcOptions>("/calculator/options");
  const canManage = !!useMe()?.permissions.includes("settings");
  const toast = useToast();
  const [rateType, setRateType] = useState<RateType>("b2b");
  const [cardId, setCardId] = useState("");
  const [destination, setDestination] = useState("");
  const [weight, setWeight] = useState("");
  const [dims, setDims] = useState<{ lengthCm: string; widthCm: string; heightCm: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<QuoteResult | null>(null);
  const [picked, setPicked] = useState(0);
  const [error, setError] = useState<string>();
  const [recent, setRecent] = useState<Recent[]>([]);
  // Every country, picked from the list and narrowed as it is typed: a card without it says so when calculated
  const [destSearch, setDestSearch] = useState("");
  const countries = useApi<string[]>("/settings/countries", undefined, 0, { keep: true });
  const typed = destSearch.trim().toLowerCase();
  const destItems = (countries.data ?? []).filter((n) => n.toLowerCase().includes(typed));
  const cards = options.data?.cards.filter((c) => c.rateType === rateType) ?? [];
  // No card of this rate type is in use at all: said at once, not only after Calculate
  const noRates = !!options.data && cards.length === 0;
  const chosen = cards.find((c) => c.id === cardId);
  const typeName = labelOf(RATE_TYPES, rateType);

  const calculate = async () => {
    if (busy) return;
    setError(undefined);
    if (!destination.trim()) return setError("Choose the destination.");
    if (!(Number(weight) > 0)) return setError("Enter the weight in kg.");
    setBusy(true);
    try {
      const r = await api<QuoteResult>("/calculator/quote", {
        method: "POST",
        body: { rateType, cardId: cardId || null, destination: destination.trim(), weightKg: weight.trim(), dimensions: dims && dims.lengthCm && dims.widthCm && dims.heightCm ? dims : null },
      });
      setResult(r);
      setPicked(0);
      const best = r.quotes[0];
      setRecent((list) => [{ at: new Date().toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" }), rateType, card: chosen?.name ?? "All cards", destination: destination.trim(), weight, result: best ? `${best.card.name}: ${money(best.total)}` : "No rate configured" }, ...list].slice(0, 10));
    } catch (err) {
      toast.apiError(err, "Couldn't calculate the rate");
    } finally {
      setBusy(false);
    }
  };

  const quote: Quote | undefined = result?.quotes[picked];
  const admin = !!result?.quotes.some((x) => x.breakdown);

  return (
    <div className="flex flex-col gap-4 p-4 sm:p-6">
      <PageHeader title="Rate Calculator" subtitle="Prices from the rate cards in Settings → Courier Rate Management" />
      <section className={section}>
        {!options.data && !options.error && <SkeletonLines rows={2} />}
        {!options.data && options.error && <LoadFailed what="rate cards" onRetry={options.reload} />}
        {options.data && options.data.cards.length === 0 && (
          <p className="rounded-[12px] border border-warn/40 bg-warn/10 px-3.5 py-2.5 text-[14px] text-black">
            No rate cards are in use yet.{" "}
            {canManage ? (
              <Link href="/settings/courier-rates" className="font-semibold text-link">Create a rate card</Link>
            ) : (
              "Ask an administrator to create the rate cards in Settings."
            )}
          </p>
        )}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <label className="flex flex-col gap-2">
            <span className={label}>Rate type</span>
            <SelectField
              value={rateType}
              options={RATE_TYPES}
              onChange={(v) => {
                setRateType(v as RateType);
                if (chosen && chosen.rateType !== v) setCardId("");
              }}
            />
          </label>
          <label className="flex flex-col gap-2 lg:col-span-2">
            <span className={label}>Rate card</span>
            <SelectField value={cardId} options={[{ value: "", label: "All cards (compare)" }, ...cards.map((c) => ({ value: c.id, label: c.name }))]} onChange={setCardId} />
          </label>
        </div>
        <div className="flex flex-wrap items-end gap-4">
          <label className="flex min-w-[240px] flex-1 flex-col gap-2">
            <span className={label}>Destination</span>
            <SelectField
              value={destination}
              options={destItems}
              onChange={(v) => (setDestination(v), setDestSearch(""))}
              placeholder="Choose the destination"
              search={destSearch}
              onSearch={setDestSearch}
            />
          </label>
          <label className="flex w-[160px] flex-col gap-2">
            <span className={label}>Actual weight (kg)</span>
            <input suppressHydrationWarning value={weight} onChange={(e) => setWeight(e.target.value)} inputMode="decimal" placeholder="e.g. 1.5" className={input} onKeyDown={(e) => e.key === "Enter" && calculate()} />
          </label>
          {dims &&
            (["lengthCm", "widthCm", "heightCm"] as const).map((k) => (
              <label key={k} className="flex w-[110px] flex-col gap-2">
                <span className={label}>{k === "lengthCm" ? "Length" : k === "widthCm" ? "Width" : "Height"} (cm)</span>
                <input suppressHydrationWarning value={dims[k]} onChange={(e) => setDims({ ...dims, [k]: e.target.value })} inputMode="decimal" className={input} />
              </label>
            ))}
          <button suppressHydrationWarning type="button" onClick={() => setDims(dims ? null : { lengthCm: "", widthCm: "", heightCm: "" })} className="h-10 cursor-pointer text-[14px] font-semibold text-link">
            {dims ? "No dimensions" : "+ Dimensions"}
          </button>
          <button suppressHydrationWarning type="button" onClick={calculate} disabled={busy} className="flex h-10 shrink-0 cursor-pointer items-center gap-2 rounded-[12px] bg-button px-4 text-[14px] font-medium whitespace-nowrap text-white transition-colors hover:bg-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus disabled:cursor-wait disabled:opacity-80">
            {busy && <Spinner />}
            Calculate Rates
          </button>
        </div>
        {noRates && (
          <p role="status" className="rounded-[12px] border border-warn/40 bg-warn/10 px-3.5 py-2.5 text-[14px] text-black">
            No {typeName} rate card is in use. Choose another rate type
            {canManage ? (
              <>
                , or <Link href="/settings/courier-rates" className="font-semibold text-link">enter its rates</Link>
              </>
            ) : null}
            .
          </p>
        )}
        {error && <p role="alert" className="text-[14px] text-danger">{error}</p>}
      </section>

      {result && !quote && (
        <section role="alert" className={`${section} border-danger/40`}>
          <h2 className="flex items-center gap-2 text-[18px] font-semibold text-danger">
            <Icon name="warning" size={20} />
            {result.message}
          </h2>
          {result.unmatched.length > 0 ? (
            <ul className="flex flex-col gap-1 text-[14px] text-black">
              {result.unmatched.map((u, i) => (
                <li key={i}>
                  <b>{u.card}</b>: {u.reason}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-[14px] text-black">No {typeName} rate card is in use{chosen ? ` as ${chosen.name}` : ""}.</p>
          )}
        </section>
      )}

      {result && quote && (
        <>
          <section className={section}>
            <h2 className={h2}>Rate Comparison</h2>
            <div className="table-scroll">
              <table className="w-max min-w-full border-collapse text-[14px]">
                <thead>
                  <tr className="border-b border-stroke2 text-left">
                    <th className="py-2.5 pr-6 text-[13px] font-semibold text-black/80">Rate card</th>
                    {result.quotes.map((x, i) => (
                      <th key={x.card.id} className="py-2 pr-6 align-bottom">
                        <button suppressHydrationWarning type="button" aria-pressed={i === picked} onClick={() => setPicked(i)} className={`cursor-pointer rounded-[10px] px-2.5 py-1.5 text-left font-semibold ${i === picked ? "bg-[rgb(71_215_251/0.18)] text-selected" : "text-black hover:bg-bg5"}`}>
                          {x.card.name}
                        </button>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  <tr className="border-b border-stroke2">
                    <td className={td}>Country group</td>
                    {result.quotes.map((x) => <td key={x.card.id} className={td}>{x.group}</td>)}
                  </tr>
                  <tr className="border-b border-stroke2">
                    <td className={td}>Chargeable weight</td>
                    {result.quotes.map((x) => <td key={x.card.id} className={td}>{Number(x.weight.chargeableKg)} kg</td>)}
                  </tr>
                  {admin && (
                    <>
                      <tr className="border-b border-stroke2 text-nav">
                        <td className={td}>Rate</td>
                        {result.quotes.map((x) => <td key={x.card.id} className={td}>{x.breakdown && money(x.breakdown.rate)}</td>)}
                      </tr>
                      <tr className="border-b border-stroke2 text-nav">
                        <td className={td}>Surcharge</td>
                        {result.quotes.map((x) => <td key={x.card.id} className={td}>{x.breakdown && money(x.breakdown.surcharge)}</td>)}
                      </tr>
                      <tr className="border-b border-stroke2 text-nav">
                        <td className={td}>FSC</td>
                        {result.quotes.map((x) => <td key={x.card.id} className={td}>{x.breakdown && `${money(x.breakdown.fsc)} (${Number(x.breakdown.fscPercent)}%)`}</td>)}
                      </tr>
                    </>
                  )}
                  <tr className="border-b border-stroke2">
                    <td className={td}>Price</td>
                    {result.quotes.map((x) => <td key={x.card.id} className={td}>{money(x.price)}</td>)}
                  </tr>
                  <tr className="border-b border-stroke2">
                    <td className={td}>GST</td>
                    {result.quotes.map((x) => <td key={x.card.id} className={td}>{money(x.gst)} ({Number(x.gstPercent)}%)</td>)}
                  </tr>
                  <tr className="font-semibold uppercase">
                    <td className="py-3 pr-6">Total Amount</td>
                    {result.quotes.map((x) => <td key={x.card.id} className="py-3 pr-6">{money(x.total)}</td>)}
                  </tr>
                </tbody>
              </table>
            </div>
            {result.unmatched.length > 0 && <p className="text-[13px] text-nav">Not priced: {result.unmatched.map((u) => `${u.card}: ${u.reason}`).join(" · ")}</p>}
          </section>

          <div className="flex flex-col gap-4 min-[1400px]:flex-row">
            <section className={`${section} flex-1`}>
              <h2 className={h2}>Calculation Breakdown · {quote.card.name}</h2>
              <div className="flex flex-col">
                <Row k="Actual weight">{Number(quote.weight.actualKg)} kg</Row>
                {quote.weight.volumetricKg && <Row k="Dimensional weight">{Number(quote.weight.volumetricKg)} kg</Row>}
                <Row k="Chargeable weight">
                  {Number(quote.weight.chargeableKg)} kg
                  {quote.weight.notes.map((n) => (
                    <span key={n} className="block text-[13px] text-nav">{n}</span>
                  ))}
                </Row>
                <Row k="Country group">{quote.group}</Row>
                {quote.breakdown && (
                  <>
                    <Row k="Rate">{money(quote.breakdown.rate)}</Row>
                    <Row k="Surcharge">{money(quote.breakdown.surcharge)}</Row>
                    <Row k={fscOf(quote.breakdown)}>{money(quote.breakdown.fsc)}</Row>
                  </>
                )}
                <Row k="Price">{money(quote.price)}</Row>
                <Row k={`GST (${Number(quote.gstPercent)}%)`}>{money(quote.gst)}</Row>
                <Row k="Total Amount" strong>{money(quote.total)}</Row>
              </div>
            </section>
            <section className={`${section} flex-1`}>
              <h2 className={h2}>Reference Information</h2>
              <div className="flex flex-col rounded-[14px] bg-[rgb(71_215_251/0.16)] px-4">
                <Row k="Rate type">{labelOf(RATE_TYPES, quote.rateType)}</Row>
                <Row k="Rate card">{quote.card.name}</Row>
                <Row k="Weight rule">
                  {quote.weightRule
                    ? [quote.weightRule.useVolumetric && quote.weightRule.divisor ? `L × W × H ÷ ${quote.weightRule.divisor}` : "actual weight", quote.weightRule.minChargeableKg && `min ${Number(quote.weightRule.minChargeableKg)} kg`, quote.weightRule.steps.length ? `rounded up by ${quote.weightRule.steps.map((s) => `${s.stepKg} kg${s.upToKg ? ` to ${s.upToKg} kg` : ""}`).join(", then ")}` : null].filter(Boolean).join("; ")
                    : "none set: weight charged as entered"}
                </Row>
              </div>
            </section>
          </div>
        </>
      )}

      {recent.length > 0 && (
        <section className={section}>
          <h2 className={h2}>Recent Calculations</h2>
          <ul className="flex flex-col divide-y divide-stroke2">
            {recent.map((r, i) => (
              <li key={i} className="flex flex-wrap items-center justify-between gap-2 py-2 text-[14px] text-black">
                <span>
                  <span className="text-nav">{r.at}</span> · {labelOf(RATE_TYPES, r.rateType)} · {r.card} · {r.destination} · {r.weight} kg · <b>{r.result}</b>
                </span>
                <IconButton icon="delete" label="Remove from the list" onClick={() => setRecent((list) => list.filter((_, j) => j !== i))} />
              </li>
            ))}
          </ul>
          <p className="text-[12px] text-muted">Kept on this page only, until it is closed.</p>
        </section>
      )}
    </div>
  );
}
