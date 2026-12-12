"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import { useToast } from "@/components/feedback";
import { Icon } from "@/components/Icon";
import { SkeletonLines } from "@/components/skeletons";
import { LoadFailed, SelectField, Spinner } from "@/components/ui";
import { api, dateTime, fieldErrors, useApi } from "@/lib/api";
import { billable, CUSTOMER_TYPES, rupees, SHIPMENT_TYPES, type Book, type Carrier, type CustomerType, type QuoteResult, type ShipmentType } from "@/lib/quote";

// Rate Calculator → FedEx vs Aramex: the client's quote workbook ("Quote" sheet) in the CRM. Staff enter the shipment;
// the API prices it with FedEx and Aramex exactly as the workbook does (Settings → Courier Rate Management →
// FedEx & Aramex holds the rates and the managers' margins, surcharges, FSC and GST).

const label = "text-[13px] font-medium text-black opacity-70";
const input =
  "h-10 w-full rounded-[12px] border border-stroke2 bg-bg5 px-3.5 text-[14px] font-medium text-nav outline-none transition-[border-color,box-shadow] placeholder:text-nav/60 focus:border-stroke focus:shadow-[0_0_0_3px_rgb(71_215_251/0.25)]";
const section = "flex min-w-0 flex-col gap-3 rounded-[16px] border border-stroke2 bg-primary p-4 sm:p-5";
const h2 = "text-[18px] font-semibold tracking-[-0.36px] text-black";

const amount = (c: Carrier, n: number | null) => (c.available && n !== null ? rupees(n) : "n/a");

export function QuoteCalculator({ canManage }: { canManage: boolean }) {
  const book = useApi<Book>("/quote-book");
  const toast = useToast();
  const [customerType, setCustomerType] = useState<CustomerType>("co_courier");
  const [country, setCountry] = useState("");
  const [search, setSearch] = useState("");
  const [shipmentType, setShipmentType] = useState<ShipmentType>("package");
  const [weight, setWeight] = useState("");
  const [aramexOption, setAramexOption] = useState("");
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [result, setResult] = useState<QuoteResult | null>(null);

  const countries = book.data?.countries ?? [];
  const chosen = countries.find((c) => c.name === country);
  const typed = search.trim().toLowerCase();
  const shown = countries.filter((c) => c.name.toLowerCase().includes(typed)).map((c) => c.name);
  const kg = Number(weight);

  const run = async () => {
    if (busy) return;
    const e: Record<string, string> = {};
    if (!country) e.country = "Choose the destination country";
    if (!(kg > 0)) e.weightKg = "Enter the weight in kg";
    setErrors(e);
    if (Object.keys(e).length) return;
    setBusy(true);
    try {
      setResult(await api<QuoteResult>("/quote-book/quote", { method: "POST", body: { customerType, country, shipmentType, weightKg: weight.trim(), aramexOption: chosen?.aramexOptions.length ? aramexOption || chosen.aramexDefault : null } }));
    } catch (err) {
      setErrors(fieldErrors(err));
      toast.apiError(err, "Couldn't work out the quote");
    } finally {
      setBusy(false);
    }
  };

  if (!book.data) return <section className={section}>{book.error ? <LoadFailed what="the FedEx and Aramex rates" onRetry={book.reload} /> : <SkeletonLines rows={3} />}</section>;
  if (!book.data.version)
    return (
      <p role="status" className="rounded-[12px] border border-warn/40 bg-warn/10 px-3.5 py-2.5 text-[14px] text-black">
        The FedEx and Aramex rates haven&apos;t been uploaded yet.{" "}
        {canManage ? (
          <Link href="/settings/courier-rates/fedex-aramex" className="font-semibold text-link">Upload the rate calculator workbook</Link>
        ) : (
          "Ask an administrator to upload the rate calculator workbook in Settings."
        )}
      </p>
    );

  const r = result;
  const win = r && (r.cheaper === "FedEx" || r.cheaper === "FedEx only" ? "fedex" : r.cheaper === "Aramex" || r.cheaper === "Aramex only" ? "aramex" : null);
  const cell = (which: "fedex" | "aramex", children: ReactNode, strong = false) => (
    <td className={`py-2.5 pr-6 pl-3 ${which === win ? "bg-[rgb(71_215_251/0.14)]" : ""} ${strong ? "text-[15px] font-semibold" : ""}`}>{children}</td>
  );

  return (
    <>
      <section className={section}>
        <h2 className={h2}>Shipment details</h2>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <label className="flex flex-col gap-2">
            <span className={label}>Customer type</span>
            <SelectField value={customerType} options={CUSTOMER_TYPES} onChange={(v) => setCustomerType(v as CustomerType)} />
          </label>
          <label className="flex flex-col gap-2 lg:col-span-2">
            <span className={label}>Destination country</span>
            <SelectField
              value={country}
              options={shown}
              onChange={(v) => (setCountry(v), setSearch(""), setAramexOption(""), setErrors((x) => ({ ...x, country: "" })))}
              placeholder="Choose the country"
              search={search}
              onSearch={setSearch}
              invalid={!!errors.country}
            />
            {errors.country && <span className="text-[13px] text-danger">{errors.country}</span>}
          </label>
          <label className="flex flex-col gap-2">
            <span className={label}>Weight (kg)</span>
            <input suppressHydrationWarning value={weight} onChange={(e) => (setWeight(e.target.value), setErrors((x) => ({ ...x, weightKg: "" })))} onKeyDown={(e) => e.key === "Enter" && run()} inputMode="decimal" placeholder="e.g. 5" aria-invalid={!!errors.weightKg} className={`${input} aria-invalid:border-danger`} />
            {errors.weightKg ? <span className="text-[13px] text-danger">{errors.weightKg}</span> : kg > 0 && <span className="text-[13px] text-nav">Billable weight: {billable(kg)} kg</span>}
          </label>
        </div>
        <div className="flex flex-wrap items-end gap-4">
          <div className="flex flex-col gap-2">
            <p className={label}>Shipment type</p>
            <div className="flex w-fit gap-1 rounded-[12px] border border-stroke2 bg-bg5 p-[3px]">
              {SHIPMENT_TYPES.map((s) => (
                <button suppressHydrationWarning key={s.value} type="button" aria-pressed={shipmentType === s.value} onClick={() => setShipmentType(s.value)} className={`h-8 w-[96px] cursor-pointer rounded-[9px] text-[14px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus ${shipmentType === s.value ? "bg-button text-white" : "text-black hover:bg-[rgb(71_215_251/0.2)]"}`}>
                  {s.label}
                </button>
              ))}
            </div>
          </div>
          {/* Only Australia and the UK have Aramex lines to choose between (area / service) */}
          {chosen && chosen.aramexOptions.length > 0 && (
            <label className="flex min-w-[260px] flex-col gap-2">
              <span className={label}>Aramex option</span>
              <SelectField value={aramexOption || chosen.aramexDefault || ""} options={chosen.aramexOptions} onChange={setAramexOption} invalid={!!errors.aramexOption} />
            </label>
          )}
          <button suppressHydrationWarning type="button" onClick={run} disabled={busy} className="flex h-10 shrink-0 cursor-pointer items-center gap-2 rounded-[12px] bg-button px-4 text-[14px] font-medium whitespace-nowrap text-white transition-colors hover:bg-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus disabled:cursor-wait disabled:opacity-80">
            {busy && <Spinner />}
            Get Quote
          </button>
        </div>
      </section>

      {r && (
        <section className={section} aria-live="polite">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className={h2}>Price to quote (INR)</h2>
            <p className="text-[13px] text-nav">
              {r.input.customerTypeName} · {r.input.country} · {SHIPMENT_TYPES.find((s) => s.value === r.input.shipmentType)?.label} · {r.input.weightKg} kg → billable {r.billableKg} kg
            </p>
          </div>
          {r.fedex.spotRate && (
            <p role="alert" className="flex items-center gap-2 rounded-[12px] border border-warn/40 bg-warn/10 px-3.5 py-2.5 text-[14px] font-medium text-black">
              <Icon name="warning" size={18} className="text-warn" />
              FedEx: {r.fedex.status}
            </p>
          )}
          <div className="table-scroll">
            <table className="w-full min-w-[520px] border-collapse text-[14px] text-black">
              <thead>
                <tr className="border-b border-stroke2 text-left">
                  <th className="py-2.5 pr-6 text-[13px] font-semibold text-black/70" />
                  {(["fedex", "aramex"] as const).map((w) => (
                    <th key={w} className={`py-2.5 pr-6 pl-3 text-[15px] font-semibold ${w === win ? "rounded-t-[10px] bg-[rgb(71_215_251/0.14)] text-selected" : ""}`}>
                      {w === "fedex" ? "FedEx" : "Aramex"}
                      {w === win && r.cheaper !== "No rate available" && <span className="ml-2 rounded-full bg-button px-2 py-0.5 text-[11px] font-semibold text-white">{r.cheaper.endsWith("only") ? "Only rate" : "Cheaper"}</span>}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                <tr className="border-b border-stroke2">
                  <td className="py-2.5 pr-6">Service</td>
                  {cell("fedex", r.fedex.available ? r.fedex.service : <span className="text-nav">n/a – {r.fedex.status}</span>)}
                  {cell("aramex", r.aramex.available ? r.aramex.service : <span className="text-nav">n/a – {r.aramex.status}</span>)}
                </tr>
                <tr className="border-b border-stroke2">
                  <td className="py-2.5 pr-6">Freight rate</td>
                  {cell("fedex", amount(r.fedex, r.fedex.freight))}
                  {cell("aramex", amount(r.aramex, r.aramex.freight))}
                </tr>
                <tr className="border-b border-stroke2">
                  <td className="py-2.5 pr-6">Demand surcharge (FedEx) / ESS (Aramex)</td>
                  {cell("fedex", amount(r.fedex, r.fedex.surcharge))}
                  {cell("aramex", amount(r.aramex, r.aramex.surcharge))}
                </tr>
                <tr className="border-b border-stroke2">
                  <td className="py-2.5 pr-6">Fuel surcharge (FSC)</td>
                  {cell("fedex", amount(r.fedex, r.fedex.fsc))}
                  {cell("aramex", amount(r.aramex, r.aramex.fsc))}
                </tr>
                <tr className="border-b border-stroke2">
                  <td className="py-2.5 pr-6">GST {r.gstPercent}%</td>
                  {cell("fedex", amount(r.fedex, r.fedex.gst))}
                  {cell("aramex", amount(r.aramex, r.aramex.gst))}
                </tr>
                <tr className="uppercase">
                  <td className="py-3 pr-6 text-[15px] font-semibold">Total to quote</td>
                  {cell("fedex", amount(r.fedex, r.fedex.total), true)}
                  {cell("aramex", amount(r.aramex, r.aramex.total), true)}
                </tr>
              </tbody>
            </table>
          </div>
          <dl className="grid grid-cols-1 gap-3 rounded-[14px] bg-[rgb(71_215_251/0.16)] px-4 py-3 sm:grid-cols-3">
            <div>
              <dt className={label}>Cheaper option</dt>
              <dd className="text-[16px] font-semibold text-black">{r.cheaper}</dd>
            </div>
            <div>
              <dt className={label}>Customer saves (INR)</dt>
              <dd className="text-[16px] font-semibold text-black">{r.difference === null ? "n/a" : rupees(r.difference)}</dd>
            </div>
            <div>
              <dt className={label}>Saving %</dt>
              <dd className="text-[16px] font-semibold text-black">{r.savingPercent === null ? "n/a" : `${r.savingPercent.toFixed(2)}%`}</dd>
            </div>
          </dl>
          <p className="text-[12px] text-nav">
            Total = rate + demand surcharge / ESS + FSC, then + GST. FedEx weight over 70.5 kg is spot rate: confirm before sending. ODA and other charges are not included. Rates: {r.version.fileName}, uploaded {dateTime(r.version.createdAt)}.
          </p>
        </section>
      )}
    </>
  );
}
