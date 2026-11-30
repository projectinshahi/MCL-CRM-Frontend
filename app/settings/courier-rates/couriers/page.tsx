"use client";

import { Fragment, useState } from "react";
import { useRemove, useToast } from "@/components/feedback";
import { card, checkbox, h2, primary, RatesFrame, secondary } from "@/components/rates/RatesFrame";
import { SkeletonLines } from "@/components/skeletons";
import { Badge, EmptyState, Field, IconButton, LoadFailed, Modal, ModalActions, TextInput } from "@/components/ui";
import { api, fieldErrors, useApi } from "@/lib/api";
import { label, money, RATE_TYPES, type Account, type Courier, type Pricing, type RateType } from "@/lib/rates";

// Couriers (DTDC, DHL, FedEx, …: as the administrator names them) with their ESS, FSC and GST per rate type, and their
// accounts: added, renamed, made inactive (their rate cards stop being used) or deleted (with their own rate cards).
type Editing =
  | { what: "courier"; courier: Courier | null }
  | { what: "account"; courier: Courier; account: Account | null };

const PRICE_FIELDS = [
  { key: "ess", label: "ESS (₹)", placeholder: "e.g. 150" },
  { key: "fscPercent", label: "FSC (%)", placeholder: "e.g. 29" },
  { key: "gstPercent", label: "GST (%)", placeholder: "e.g. 18" },
] as const;
type PriceForm = Record<RateType, Record<(typeof PRICE_FIELDS)[number]["key"], string>>;
const priceForm = (list: Pricing[] = []) =>
  Object.fromEntries(RATE_TYPES.map(({ value }) => {
    const p = list.find((x) => x.rateType === value);
    return [value, { ess: p?.ess ?? "", fscPercent: p?.fscPercent ?? "", gstPercent: p?.gstPercent ?? "" }];
  })) as PriceForm;
const pricingText = (p: Pricing) => `ESS ${money(p.ess)} · FSC ${Number(p.fscPercent)}% · GST ${Number(p.gstPercent)}%`;

export default function CouriersPage() {
  const couriers = useApi<Courier[]>("/couriers");
  const [editing, setEditing] = useState<Editing | null>(null);
  const [form, setForm] = useState({ name: "", note: "", active: true });
  const [pricing, setPricing] = useState<PriceForm>(priceForm());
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
          <b className="text-black">{c.name}</b> will be deleted with its {plural(c.rateCards, "rate card")}, {plural(c.accounts.length, "account")}, weight rules and pricing. To keep them, make it inactive instead (Edit).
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
    setErrors({});
  };
  const save = async () => {
    if (!editing || saving) return;
    if (!form.name.trim()) return setErrors({ name: "Enter a name" });
    // The rate types filled in (all three values, or none: that rate type isn't priced for this courier)
    const filled = RATE_TYPES.map(({ value }) => ({ rateType: value, ...pricing[value] })).filter((p) => PRICE_FIELDS.some((f) => p[f.key].trim()));
    const partial = filled.find((p) => PRICE_FIELDS.some((f) => !p[f.key].trim()));
    if (partial) return setErrors({ [`pricing.${partial.rateType}`]: `${label(RATE_TYPES, partial.rateType)}: enter ESS, FSC and GST, or leave all three empty.` });
    setSaving(true);
    try {
      if (editing.what === "courier")
        await (editing.courier
          ? api(`/couriers/${editing.courier.id}`, { method: "PATCH", body: { name: form.name, active: form.active, pricing: filled } })
          : api("/couriers", { method: "POST", body: { name: form.name, pricing: filled } }));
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
        className={`${editing?.what === "courier" ? "w-[560px]" : "w-[480px]"} gap-4!`}
      >
        <Field label={editing?.what === "courier" ? "Courier name" : "Account name or number"} error={errors.name} required>
          <TextInput value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} aria-invalid={!!errors.name || undefined} onKeyDown={(e) => e.key === "Enter" && save()} data-autofocus />
        </Field>
        {editing?.what === "courier" && (
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-1 text-[14px] font-medium text-black">Pricing by rate type</legend>
            <p className="text-[13px] text-nav">Price = rate card price + ESS + FSC (% of the rate card price); GST is added on the price. Customers see only the price, GST and total. Leave a rate type empty if this courier has no rates of that type.</p>
            <div className="grid grid-cols-[88px_repeat(3,minmax(0,1fr))] items-center gap-2">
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
