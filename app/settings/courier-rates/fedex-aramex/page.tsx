"use client";

import { useState } from "react";
import { useToast } from "@/components/feedback";
import { card, checkbox, h2, primary, RatesFrame, secondary } from "@/components/rates/RatesFrame";
import { SkeletonLines } from "@/components/skeletons";
import { Badge, EmptyState, LoadFailed, Spinner } from "@/components/ui";
import { api, dateTime, fieldErrors, upload, useApi, type List } from "@/lib/api";
import { SLAB_LABELS, type QuoteSettings, type Version, type VersionRow } from "@/lib/quote";

// Settings → Courier Rate Management → FedEx & Aramex: the client's rate calculator workbook ("Settings" sheet and its
// rate sheets) for managers. Upload a new workbook (each upload is kept as a version; the newest prices the quotes),
// and set the margins, surcharges, FSC and GST the Rate Calculator's FedEx vs Aramex quotes use.

type SettingsReply = { version: Version | null; settings: QuoteSettings | null; updatedAt: string | null; updatedBy: { id: string; name: string } | null };
type Form = { dc: string[]; co: string[]; delta: string; fedexFsc: string; aramexFsc: string; gst: string; ds: { region: string; perKg: string }[]; minDs: string; ess: string };

const label = "text-[13px] font-medium text-black opacity-70";
const input =
  "h-10 w-full rounded-[12px] border border-stroke2 bg-bg5 px-3 text-[14px] font-medium text-nav outline-none transition-[border-color,box-shadow] focus:border-stroke focus:shadow-[0_0_0_3px_rgb(71_215_251/0.25)] aria-invalid:border-danger";
const formOf = (s: QuoteSettings): Form => ({
  dc: s.margins.dc.map(String),
  co: s.margins.co_courier.map(String),
  delta: String(s.b2bDelta),
  fedexFsc: String(s.fedexFsc),
  aramexFsc: String(s.aramexFsc),
  gst: String(s.gst),
  ds: s.demandSurcharge.map((d) => ({ region: d.region, perKg: String(d.perKg) })),
  minDs: String(s.minDemandSurcharge),
  ess: s.essOverridePerKg === null ? "" : String(s.essOverridePerKg),
});
const sizeOf = (bytes: number) => (bytes >= 1048576 ? `${(bytes / 1048576).toFixed(1)} MB` : `${Math.ceil(bytes / 1024)} KB`);

function Num({ value, onChange, error, suffix, ariaLabel }: { value: string; onChange: (v: string) => void; error?: string; suffix?: string; ariaLabel: string }) {
  return (
    <span className="flex flex-col gap-1">
      <span className="relative">
        <input suppressHydrationWarning value={value} onChange={(e) => onChange(e.target.value)} inputMode="decimal" aria-label={ariaLabel} aria-invalid={!!error} className={`${input} ${suffix ? "pr-9" : ""}`} />
        {suffix && <span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-[13px] text-nav">{suffix}</span>}
      </span>
      {error && <span className="text-[12px] text-danger">{error}</span>}
    </span>
  );
}

export default function FedexAramexPage() {
  const toast = useToast();
  const data = useApi<SettingsReply>("/quote-book/settings");
  const [versionsTick, setVersionsTick] = useState(0);
  const versions = useApi<List<VersionRow>>("/quote-book/versions", { pageSize: 50 }, versionsTick);
  const [form, setForm] = useState<Form | null>(null);
  const [loadedFor, setLoadedFor] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [applySettings, setApplySettings] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);

  // The form starts from the saved settings, and again after a save or an upload that changed them
  const stamp = data.data ? `${data.data.updatedAt ?? ""}` : null;
  if (data.data?.settings && stamp !== loadedFor) {
    setLoadedFor(stamp);
    setForm(formOf(data.data.settings));
    setErrors({});
  }
  const set = (patch: Partial<Form>) => setForm((f) => (f ? { ...f, ...patch } : f));
  const b2b = form ? form.dc.map((m) => Math.max(0, (Number(m) || 0) - (Number(form.delta) || 0))) : [];

  const save = async () => {
    if (!form || saving) return;
    setSaving(true);
    setErrors({});
    try {
      const n = (s: string) => s.trim();
      const reply = await api<SettingsReply>("/quote-book/settings", {
        method: "PUT",
        body: {
          margins: { dc: form.dc.map(n), co_courier: form.co.map(n) },
          b2bDelta: n(form.delta),
          fedexFsc: n(form.fedexFsc),
          aramexFsc: n(form.aramexFsc),
          gst: n(form.gst),
          demandSurcharge: form.ds.map((d) => ({ region: d.region, perKg: n(d.perKg) })),
          minDemandSurcharge: n(form.minDs),
          essOverridePerKg: n(form.ess) || null,
        },
      });
      data.mutate((d) => ({ ...d, settings: reply.settings, updatedAt: reply.updatedAt, updatedBy: reply.updatedBy }));
      toast.success("Settings saved", "New FedEx vs Aramex quotes use them from now on.");
    } catch (err) {
      setErrors(fieldErrors(err));
      toast.apiError(err, "Couldn't save the settings");
    } finally {
      setSaving(false);
    }
  };

  const send = async (file: File | undefined) => {
    if (!file || progress !== null) return;
    const body = new FormData();
    body.append("applySettings", String(applySettings));
    body.append("file", file);
    setProgress(0);
    try {
      const r = await upload<{ version: VersionRow; settingsApplied: boolean }>("/quote-book/upload", body, setProgress);
      toast.success("Workbook uploaded", `${r.version.summary.countries} countries, ${r.version.summary.aramexLines} Aramex lines. ${r.settingsApplied ? "Its margins, surcharges, FSC and GST are now in use." : "Your margins, surcharges, FSC and GST are unchanged."}`);
      data.reload();
      setVersionsTick((t) => t + 1);
    } catch (err) {
      toast.apiError(err, "Couldn't read the workbook");
    } finally {
      setProgress(null);
    }
  };

  const err = (k: string) => errors[k];
  return (
    <RatesFrame sub={3}>
      <section className={card}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 flex-col gap-1">
            <h2 className={h2}>FedEx vs Aramex rates</h2>
            <p className="text-[14px] text-nav">
              {data.data?.version ? (
                <>
                  In use: <b className="font-semibold text-black">{data.data.version.fileName}</b>, uploaded {dateTime(data.data.version.createdAt)} by {data.data.version.createdBy.name}
                </>
              ) : data.data ? (
                "No workbook uploaded yet: the Rate Calculator's FedEx vs Aramex tab is empty until one is."
              ) : (
                "Loading…"
              )}
            </p>
          </div>
          <label className={`${primary} ${progress !== null ? "pointer-events-none opacity-70" : ""}`}>
            {progress !== null && <Spinner />}
            {progress !== null ? `Uploading… ${progress}%` : "Upload workbook"}
            <input suppressHydrationWarning type="file" accept=".xlsx,.xlsm" disabled={progress !== null} className="sr-only" onChange={(e) => (send(e.target.files?.[0]), (e.target.value = ""))} />
          </label>
        </div>
        <label className="flex w-fit cursor-pointer items-center gap-2 text-[14px] text-black">
          <input suppressHydrationWarning type="checkbox" checked={applySettings} onChange={(e) => setApplySettings(e.target.checked)} className={checkbox} />
          Also use the margins, surcharges, FSC and GST written in the workbook
        </label>
        <p className="text-[13px] text-nav">
          The rate calculator workbook (FedEx vs Aramex, with its “Quote”, “Settings”, rate and zone sheets). Each upload is kept as a version below; the newest prices every quote. The first upload also brings its settings; later ones keep yours unless the box is ticked.
        </p>
      </section>

      <section className={card}>
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className={h2}>Margins, surcharges, FSC and GST</h2>
          {data.data?.updatedBy && data.data.updatedAt && <p className="text-[13px] text-nav">Last changed {dateTime(data.data.updatedAt)} by {data.data.updatedBy.name}</p>}
        </div>
        {!data.data && !data.error && <SkeletonLines rows={4} />}
        {!data.data && data.error && <LoadFailed what="the settings" onRetry={data.reload} />}
        {data.data && !form && <EmptyState>Upload the workbook first: its settings are the starting point.</EmptyState>}
        {form && (
          <>
            <div className="table-scroll">
              <table className="w-full min-w-[620px] border-collapse text-[14px] text-black">
                <caption className="pb-2 text-left text-[14px] font-semibold">Margin % by customer type and weight</caption>
                <thead>
                  <tr className="border-b border-stroke2 text-left text-[13px] text-black/70">
                    <th className="py-2 pr-3 font-semibold">Customer type</th>
                    {SLAB_LABELS.map((s) => <th key={s} className="py-2 pr-3 font-semibold">{s}</th>)}
                  </tr>
                </thead>
                <tbody>
                  <tr className="border-b border-stroke2">
                    <td className="py-2 pr-3">Direct Customer</td>
                    {form.dc.map((v, i) => <td key={i} className="py-2 pr-3"><Num value={v} suffix="%" ariaLabel={`Direct Customer margin, ${SLAB_LABELS[i]}`} error={err(`margins.dc.${i}`)} onChange={(x) => set({ dc: form.dc.map((y, j) => (j === i ? x : y)) })} /></td>)}
                  </tr>
                  <tr className="border-b border-stroke2">
                    <td className="py-2 pr-3">B2B <span className="block text-[12px] text-nav">Direct Customer − {form.delta || 0}%</span></td>
                    {b2b.map((v, i) => <td key={i} className="py-2 pr-3 text-nav">{Math.round(v * 1e4) / 1e4}%</td>)}
                  </tr>
                  <tr>
                    <td className="py-2 pr-3">Co-Courier</td>
                    {form.co.map((v, i) => <td key={i} className="py-2 pr-3"><Num value={v} suffix="%" ariaLabel={`Co-Courier margin, ${SLAB_LABELS[i]}`} error={err(`margins.co_courier.${i}`)} onChange={(x) => set({ co: form.co.map((y, j) => (j === i ? x : y)) })} /></td>)}
                  </tr>
                </tbody>
              </table>
            </div>
            <p className="text-[13px] text-nav">FedEx: the margin is added for Co-Courier only (the B2B and Direct Customer FedEx sheets already include it). Aramex: added for every customer type.</p>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <label className="flex flex-col gap-2"><span className={label}>B2B margin lower than Direct Customer by</span><Num value={form.delta} suffix="%" ariaLabel="B2B margin difference" error={err("b2bDelta")} onChange={(delta) => set({ delta })} /></label>
              <label className="flex flex-col gap-2"><span className={label}>FedEx fuel surcharge (FSC)</span><Num value={form.fedexFsc} suffix="%" ariaLabel="FedEx FSC" error={err("fedexFsc")} onChange={(fedexFsc) => set({ fedexFsc })} /></label>
              <label className="flex flex-col gap-2"><span className={label}>Aramex fuel surcharge (FSC)</span><Num value={form.aramexFsc} suffix="%" ariaLabel="Aramex FSC" error={err("aramexFsc")} onChange={(aramexFsc) => set({ aramexFsc })} /></label>
              <label className="flex flex-col gap-2"><span className={label}>GST</span><Num value={form.gst} suffix="%" ariaLabel="GST" error={err("gst")} onChange={(gst) => set({ gst })} /></label>
            </div>

            <div className="flex flex-col gap-2">
              <p className="text-[14px] font-semibold text-black">FedEx demand surcharge (INR per kg, by region)</p>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {form.ds.map((d, i) => (
                  <label key={d.region} className="flex flex-col gap-2">
                    <span className={label}>{d.region}</span>
                    <Num value={d.perKg} suffix="₹" ariaLabel={`Demand surcharge, ${d.region}`} error={err(`demandSurcharge.${i}.perKg`)} onChange={(perKg) => set({ ds: form.ds.map((x, j) => (j === i ? { ...x, perKg } : x)) })} />
                  </label>
                ))}
                <label className="flex flex-col gap-2">
                  <span className={label}>Minimum per shipment (INR)</span>
                  <Num value={form.minDs} suffix="₹" ariaLabel="Minimum demand surcharge" error={err("minDemandSurcharge")} onChange={(minDs) => set({ minDs })} />
                </label>
              </div>
              {err("demandSurcharge") && <p className="text-[13px] text-danger">{err("demandSurcharge")}</p>}
            </div>

            <label className="flex max-w-[360px] flex-col gap-2">
              <span className={label}>Aramex ESS override (INR per kg)</span>
              <Num value={form.ess} suffix="₹" ariaLabel="Aramex ESS override" error={err("essOverridePerKg")} onChange={(ess) => set({ ess })} />
              <span className="text-[12px] text-nav">Leave blank to use each country&apos;s ESS from the workbook (Gulf minimum still applies).</span>
            </label>

            <div className="flex flex-wrap gap-2">
              <button suppressHydrationWarning type="button" onClick={save} disabled={saving} className={primary}>
                {saving && <Spinner />}
                {saving ? "Saving…" : "Save settings"}
              </button>
              <button suppressHydrationWarning type="button" onClick={() => data.data?.settings && (setForm(formOf(data.data.settings)), setErrors({}))} disabled={saving} className={secondary}>
                Undo changes
              </button>
            </div>
          </>
        )}
      </section>

      <section className={card}>
        <h2 className={h2}>Versions</h2>
        {!versions.data && !versions.error && <SkeletonLines rows={2} />}
        {!versions.data && versions.error && <LoadFailed what="the versions" onRetry={versions.reload} />}
        {versions.data?.items.length === 0 && <EmptyState>No workbook uploaded yet.</EmptyState>}
        {!!versions.data?.items.length && (
          <div className="table-scroll">
            <table className="w-full min-w-[640px] border-collapse text-[14px] text-black">
              <thead>
                <tr className="border-b border-stroke2 text-left text-[13px] text-black/70">
                  <th className="py-2 pr-4 font-semibold">Uploaded</th>
                  <th className="py-2 pr-4 font-semibold">Workbook</th>
                  <th className="py-2 pr-4 font-semibold">By</th>
                  <th className="py-2 pr-4 font-semibold">Holds</th>
                  <th className="py-2 pr-4 font-semibold" />
                </tr>
              </thead>
              <tbody>
                {versions.data.items.map((v) => (
                  <tr key={v.id} className="border-b border-stroke2 last:border-b-0">
                    <td className="py-2.5 pr-4 whitespace-nowrap">{dateTime(v.createdAt)}</td>
                    <td className="py-2.5 pr-4">{v.fileName} <span className="text-[12px] text-nav">({sizeOf(v.fileSize)})</span></td>
                    <td className="py-2.5 pr-4">{v.createdBy.name}</td>
                    <td className="py-2.5 pr-4 text-nav">{v.summary.countries} countries · zones A–{String.fromCharCode(64 + v.summary.fedexZones)} · {v.summary.aramexLines} Aramex lines</td>
                    <td className="py-2.5 pr-4">{v.inUse ? <Badge label="In use" tone="green" /> : <Badge label="Archived" tone="slate" />}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </RatesFrame>
  );
}
