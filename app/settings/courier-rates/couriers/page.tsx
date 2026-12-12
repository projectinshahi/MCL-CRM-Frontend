"use client";

import { Fragment, useRef, useState } from "react";
import { useRemove, useToast } from "@/components/feedback";
import { card, checkbox, h2, primary, RatesFrame, secondary } from "@/components/rates/RatesFrame";
import { SkeletonLines } from "@/components/skeletons";
import { Badge, EmptyState, Field, IconButton, LoadFailed, Modal, ModalActions, SelectField, TextInput } from "@/components/ui";
import { api, fieldErrors, useApi } from "@/lib/api";
import { label, money, RATE_TYPES, type Account, type Courier, type Pricing, type RateType, type Surcharge } from "@/lib/rates";

// Couriers (DTDC, DHL, FedEx, …: as the administrator names them) with their margin, ESS, FSC and GST per rate type,
// their surcharge by destination (FedEx demand surcharge, Aramex ESS), and their accounts: added, renamed, made inactive
// (their rate cards stop being used) or deleted (with their own rate cards).
type Editing =
  | { what: "courier"; courier: Courier | null }
  | { what: "account"; courier: Courier; account: Account | null };

const PRICE_FIELDS = [
  { key: "marginPercent", label: "Margin (%)", placeholder: "0" },
  { key: "ess", label: "ESS (₹)", placeholder: "e.g. 150" },
  { key: "fscPercent", label: "FSC (%)", placeholder: "e.g. 59" },
  { key: "gstPercent", label: "GST (%)", placeholder: "e.g. 18" },
] as const;
const REQUIRED = ["ess", "fscPercent", "gstPercent"] as const; // the margin is optional (0)
type PriceForm = Record<RateType, Record<(typeof PRICE_FIELDS)[number]["key"], string>>;
const priceForm = (list: Pricing[] = []) =>
  Object.fromEntries(RATE_TYPES.map(({ value }) => {
    const p = list.find((x) => x.rateType === value);
    return [value, { marginPercent: p && Number(p.marginPercent) ? p.marginPercent : "", ess: p?.ess ?? "", fscPercent: p?.fscPercent ?? "", gstPercent: p?.gstPercent ?? "" }];
  })) as PriceForm;
const pricingText = (p: Pricing) => `${Number(p.marginPercent) ? `Margin ${Number(p.marginPercent)}% · ` : ""}ESS ${money(p.ess)} · FSC ${Number(p.fscPercent)}% · GST ${Number(p.gstPercent)}%`;
type RegionForm = Surcharge & { key: number };
const countriesText = (s: Surcharge) => (!s.countries.length ? "every other country" : s.countries.length <= 3 ? s.countries.join(", ") : `${s.countries.length} countries`);

export default function CouriersPage() {
  const couriers = useApi<Courier[]>("/couriers");
  const [editing, setEditing] = useState<Editing | null>(null);
  const [form, setForm] = useState({ name: "", note: "", active: true });
  const [pricing, setPricing] = useState<PriceForm>(priceForm());
  const [regions, setRegions] = useState<RegionForm[]>([]);
  const [countrySearch, setCountrySearch] = useState<Record<number, string>>({});
  const countries = useApi<string[]>(editing?.what === "courier" ? "/settings/countries" : null);
  const nextKey = useRef(0);
  const region = (s?: Surcharge): RegionForm => ({ key: ++nextKey.current, name: s?.name ?? "", countries: s?.countries ?? [], perKg: s?.perKg ?? "", minCharge: s && Number(s.minCharge) ? s.minCharge : "" });
  const setRegion = (key: number, change: Partial<Surcharge>) => setRegions((list) => list.map((r) => (r.key === key ? { ...r, ...change } : r)));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const toast = useToast();
  const { remove, removing } = useRemove(couriers.reload);
  const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;
  const delCourier = (c: Courier) =>
    remove(c.id, {
      path: `/couriers/${c.id}`,
      title: `Delete ${c.name}?`,
      message: (
        <>
          <b className="text-black">{c.name}</b> will be deleted with its {plural(c.rateCards, "rate card")}, {plural(c.accounts.length, "account")}, weight rules, pricing and surcharges. To keep them, make it inactive instead (Edit).
        </>
      ),
      confirmLabel: "Delete",
      success: "Courier deleted",
      successDetail: c.name,
      failTitle: "Couldn't delete the courier",
    });
  const delAccount = (a: Account) =>
    remove(a.id, {
      path: `/courier-accounts/${a.id}`,
      title: `Delete account ${a.name}?`,
      message: (
        <>
          <b className="text-black">{a.name}</b> will be deleted with its own {plural(a.rateCards ?? 0, "rate card")}. The courier&apos;s general rates stay.
        </>
      ),
      confirmLabel: "Delete",
      success: "Account deleted",
      successDetail: a.name,
      failTitle: "Couldn't delete the account",
    });

  const open = (e: Editing) => {
    setEditing(e);
    const item = e.what === "courier" ? e.courier : e.account;
    setForm({ name: item?.name ?? "", note: e.what === "account" ? (e.account?.note ?? "") : "", active: item?.active ?? true });
    setPricing(priceForm(e.what === "courier" ? e.courier?.pricing : undefined));
    setRegions(e.what === "courier" ? (e.courier?.surcharges ?? []).map(region) : []);
    setCountrySearch({});
    setErrors({});
  };
  const save = async () => {
    if (!editing || saving) return;
    if (!form.name.trim()) return setErrors({ name: "Enter a name" });
    // The rate types filled in (ESS, FSC and GST, the margin optional; or nothing: that rate type isn't priced for this courier)
    const filled = RATE_TYPES.map(({ value }) => ({ rateType: value, ...pricing[value] }))
      .filter((p) => PRICE_FIELDS.some((f) => p[f.key].trim()))
      .map((p) => ({ ...p, marginPercent: p.marginPercent.trim() || "0" }));
    const partial = filled.find((p) => REQUIRED.some((k) => !p[k].trim()));
    if (partial) return setErrors({ [`pricing.${partial.rateType}`]: `${label(RATE_TYPES, partial.rateType)}: enter ESS, FSC and GST (the margin may stay empty), or leave the row empty.` });
    const surcharges = regions.map((r) => ({ name: r.name.trim(), countries: r.countries, perKg: r.perKg.trim(), minCharge: r.minCharge.trim() || "0" }));
    const missing = Object.fromEntries(surcharges.flatMap((s, i) => [...(s.name ? [] : [[`surcharges.${i}.name`, "Name the region."]]), ...(s.perKg ? [] : [[`surcharges.${i}.perKg`, "Enter the ₹ per kg."]])]));
    if (Object.keys(missing).length) return setErrors(missing);
    setSaving(true);
    try {
      if (editing.what === "courier")
        await (editing.courier
          ? api(`/couriers/${editing.courier.id}`, { method: "PATCH", body: { name: form.name, active: form.active, pricing: filled, surcharges } })
          : api("/couriers", { method: "POST", body: { name: form.name, pricing: filled, surcharges } }));
      else
        await (editing.account
          ? api(`/courier-accounts/${editing.account.id}`, { method: "PATCH", body: { name: form.name, note: form.note || null, active: form.active } })
          : api(`/couriers/${editing.courier.id}/accounts`, { method: "POST", body: { name: form.name, note: form.note || null } }));
      toast.success(editing.what === "courier" ? "Courier saved" : "Account saved", form.name);
      setEditing(null);
      couriers.reload();
    } catch (err) {
      // "pricing.0.ess" is the first rate type sent: shown on its row
      const f = Object.fromEntries(Object.entries(fieldErrors(err)).map(([k, v]) => [k.replace(/^pricing\.(\d+)\./, (_, i) => `pricing.${filled[Number(i)]?.rateType}.`), v]));
      if (Object.keys(f).length) setErrors(f);
      else toast.apiError(err, "Couldn't save");
    } finally {
      setSaving(false);
    }
  };
  const priceErrors = Object.entries(errors).filter(([k]) => k.startsWith("pricing"));

  const isNew = editing && (editing.what === "courier" ? !editing.courier : !editing.account);
  return (
    <RatesFrame sub={1} action={<button suppressHydrationWarning type="button" onClick={() => open({ what: "courier", courier: null })} className={primary}>+ Add courier</button>}>
      {!couriers.data && !couriers.error && <SkeletonLines rows={4} />}
      {!couriers.data && couriers.error && <LoadFailed what="couriers" onRetry={couriers.reload} />}
      {couriers.data?.length === 0 && (
        <section className={card}>
          <EmptyState>No couriers yet. Add each courier you have rates for (e.g. DTDC, DHL, FedEx).</EmptyState>
        </section>
      )}
      {couriers.data?.map((c) => (
        <section key={c.id} className={card}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <h2 className={h2}>{c.name}</h2>
              {!c.active && <Badge label="Inactive" tone="slate" />}
              <span className="text-[13px] text-nav">{c.rateCards} rate card{c.rateCards === 1 ? "" : "s"}</span>
            </div>
            <div className="flex gap-2">
              <button suppressHydrationWarning type="button" onClick={() => open({ what: "account", courier: c, account: null })} className={secondary}>+ Add account</button>
              <IconButton icon="edit" label={`Edit ${c.name}`} onClick={() => open({ what: "courier", courier: c })} />
              <IconButton icon="delete" label={`Delete ${c.name}`} onClick={() => delCourier(c)} disabled={removing === c.id} />
            </div>
          </div>
          {c.pricing.length === 0 ? (
            <p className="rounded-[12px] border border-warn/40 bg-warn/10 px-3.5 py-2.5 text-[14px] text-black">No ESS, FSC or GST set: the calculator doesn&apos;t price this courier. Edit it to set them for each rate type.</p>
          ) : (
            <ul className="flex flex-wrap gap-x-6 gap-y-1 text-[14px] text-black">
              {c.pricing.map((p) => (
                <li key={p.rateType}>
                  <b>{label(RATE_TYPES, p.rateType)}</b> <span className="text-nav">{pricingText(p)}</span>
                </li>
              ))}
            </ul>
          )}
          {c.surcharges.length > 0 && (
            <div className="flex flex-col gap-1">
              <p className="text-[13px] font-medium text-black opacity-70">Surcharge by destination (international rates)</p>
              <ul className="flex flex-wrap gap-x-6 gap-y-1 text-[14px] text-black">
                {c.surcharges.map((s) => (
                  <li key={s.name} title={s.countries.join(", ") || undefined}>
                    <b>{s.name}</b>{" "}
                    <span className="text-nav">
                      {money(s.perKg)}/kg{Number(s.minCharge) ? `, min ${money(s.minCharge)}` : ""} · {countriesText(s)}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {c.accounts.length === 0 ? (
            <p className="text-[14px] text-nav">No accounts: its rate cards are general rates. Add an account for rates negotiated for it.</p>
          ) : (
            <ul className="flex flex-col divide-y divide-stroke2 border-y border-stroke2">
              {c.accounts.map((a) => (
                <li key={a.id} className="flex items-center justify-between gap-3 py-2.5">
                  <div className="flex min-w-0 flex-col">
                    <span className="text-[14px] font-semibold break-words text-black">
                      {a.name} {!a.active && <Badge label="Inactive" tone="slate" className="ml-1" />}
                    </span>
                    {a.note && <span className="text-[13px] text-nav">{a.note}</span>}
                  </div>
                  <div className="flex shrink-0 gap-1">
                    <IconButton icon="edit" label={`Edit ${a.name}`} onClick={() => open({ what: "account", courier: c, account: a })} />
                    <IconButton icon="delete" label={`Delete ${a.name}`} onClick={() => delAccount(a)} disabled={removing === a.id} />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      ))}

      <Modal
        open={!!editing}
        onClose={() => setEditing(null)}
        title={editing?.what === "courier" ? (isNew ? "Add courier" : "Edit courier") : isNew ? `Add ${editing?.courier?.name} account` : "Edit account"}
        className={`${editing?.what === "courier" ? "w-[720px]" : "w-[480px]"} gap-4!`}
      >
        <Field label={editing?.what === "courier" ? "Courier name" : "Account name or number"} error={errors.name} required>
          <TextInput value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} aria-invalid={!!errors.name || undefined} onKeyDown={(e) => e.key === "Enter" && save()} data-autofocus />
        </Field>
        {editing?.what === "courier" && (
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-1 text-[14px] font-medium text-black">Pricing by rate type</legend>
            <p className="text-[13px] text-nav">Rate = rate card price + margin. Price = rate + ESS + surcharge by destination + FSC (% of all three); GST is added on the price. Customers see only the price, GST and total. Leave a rate type empty if this courier has no rates of that type.</p>
            <div className="grid grid-cols-[88px_repeat(4,minmax(0,1fr))] items-center gap-2">
              <span />
              {PRICE_FIELDS.map((f) => (
                <span key={f.key} className="text-[13px] font-medium text-black opacity-70">{f.label}</span>
              ))}
              {RATE_TYPES.map((t) => (
                <Fragment key={t.value}>
                  <span className="text-[14px] font-semibold text-black">{t.label}</span>
                  {PRICE_FIELDS.map((f) => (
                    <TextInput
                      key={f.key}
                      value={pricing[t.value][f.key]}
                      onChange={(e) => setPricing((p) => ({ ...p, [t.value]: { ...p[t.value], [f.key]: e.target.value } }))}
                      onKeyDown={(e) => e.key === "Enter" && save()}
                      inputMode="decimal"
                      placeholder={f.placeholder}
                      aria-label={`${t.label} ${f.label}`}
                      aria-invalid={!!(errors[`pricing.${t.value}.${f.key}`] || errors[`pricing.${t.value}`]) || undefined}
                    />
                  ))}
                </Fragment>
              ))}
            </div>
            {priceErrors.map(([k, m]) => {
              const [, type, field] = k.split(".");
              const f = PRICE_FIELDS.find((x) => x.key === field);
              return (
                <p key={k} role="alert" className="text-[13px] text-danger">
                  {f ? `${label(RATE_TYPES, type as RateType)} ${f.label}: ${m}` : m}
                </p>
              );
            })}
          </fieldset>
        )}
        {editing?.what === "courier" && (
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-1 text-[14px] font-medium text-black">Surcharge by destination</legend>
            <p className="text-[13px] text-nav">On international rates, every rate type (e.g. FedEx&apos;s demand surcharge, Aramex&apos;s ESS): ₹ per chargeable kg, at least the minimum. A region without countries covers every other country. Leave empty if this courier has none.</p>
            {regions.length > 0 && (
              <div aria-hidden className="grid grid-cols-[minmax(0,1fr)_110px_110px_32px] gap-2 px-[13px] text-[13px] font-medium text-nav">
                <span>Region</span>
                <span>₹ per kg</span>
                <span>Minimum ₹</span>
              </div>
            )}
            {regions.map((r, i) => {
              const elsewhere = new Set(regions.flatMap((x) => (x.key === r.key ? [] : x.countries)));
              const typed = (countrySearch[r.key] ?? "").trim().toLowerCase();
              const options = (countries.data ?? []).filter((c) => !r.countries.includes(c) && !elsewhere.has(c) && c.toLowerCase().includes(typed));
              const name = r.name.trim() || `Region ${i + 1}`;
              const rowErrors = Object.entries(errors).filter(([k]) => k.startsWith(`surcharges.${i}.`));
              return (
                <div key={r.key} className="flex flex-col gap-2 rounded-[12px] border border-stroke2 p-3">
                  <div className="grid grid-cols-[minmax(0,1fr)_110px_110px_auto] items-center gap-2">
                    <TextInput value={r.name} onChange={(e) => setRegion(r.key, { name: e.target.value })} placeholder="Region, e.g. Europe" aria-label={`Region ${i + 1} name`} aria-invalid={!!errors[`surcharges.${i}.name`] || undefined} />
                    <TextInput value={r.perKg} onChange={(e) => setRegion(r.key, { perKg: e.target.value })} inputMode="decimal" placeholder="₹ per kg" aria-label={`${name} ₹ per kg`} aria-invalid={!!errors[`surcharges.${i}.perKg`] || undefined} />
                    <TextInput value={r.minCharge} onChange={(e) => setRegion(r.key, { minCharge: e.target.value })} inputMode="decimal" placeholder="Minimum ₹" aria-label={`${name} minimum ₹`} aria-invalid={!!errors[`surcharges.${i}.minCharge`] || undefined} />
                    <IconButton icon="delete" label={`Remove ${name}`} onClick={() => setRegions((list) => list.filter((x) => x.key !== r.key))} />
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {r.countries.length === 0 && <span className="text-[13px] text-nav">Every other country</span>}
                    {r.countries.map((c) => (
                      <span key={c} className="flex h-7 items-center gap-0.5 rounded-full border border-stroke2 bg-bg5 pr-1 pl-2.5 text-[13px] text-black">
                        {c}
                        <button suppressHydrationWarning type="button" aria-label={`Remove ${c} from ${name}`} onClick={() => setRegion(r.key, { countries: r.countries.filter((x) => x !== c) })} className="grid size-5 cursor-pointer place-items-center rounded-full text-nav hover:bg-[rgb(71_215_251/0.2)] focus-visible:outline-2 focus-visible:outline-focus">
                          ×
                        </button>
                      </span>
                    ))}
                    <div className="w-[210px]">
                      <SelectField value="" options={options} onChange={(c) => setRegion(r.key, { countries: [...r.countries, c] })} placeholder="+ Add a country" search={countrySearch[r.key] ?? ""} onSearch={(q) => setCountrySearch((s) => ({ ...s, [r.key]: q }))} />
                    </div>
                  </div>
                  {rowErrors.map(([k, m]) => (
                    <p key={k} role="alert" className="text-[13px] text-danger">{m}</p>
                  ))}
                </div>
              );
            })}
            <button suppressHydrationWarning type="button" onClick={() => setRegions((list) => [...list, region()])} className="w-fit cursor-pointer text-[14px] font-semibold text-link">
              + Add region
            </button>
          </fieldset>
        )}
        {editing?.what === "account" && (
          <Field label="Note" error={errors.note}>
            <TextInput value={form.note} onChange={(e) => setForm((f) => ({ ...f, note: e.target.value }))} placeholder="e.g. Cochin office account" />
          </Field>
        )}
        {!isNew && (
          <label className="flex cursor-pointer items-center gap-2.5 text-[14px] text-black">
            <input suppressHydrationWarning type="checkbox" checked={form.active} onChange={(e) => setForm((f) => ({ ...f, active: e.target.checked }))} className={checkbox} />
            Active (inactive: its rate cards aren&apos;t used by the calculator)
          </label>
        )}
        <div>
          <ModalActions onCancel={() => setEditing(null)} onDone={save} doneLabel="Save" pending={saving} />
        </div>
      </Modal>
    </RatesFrame>
  );
}
