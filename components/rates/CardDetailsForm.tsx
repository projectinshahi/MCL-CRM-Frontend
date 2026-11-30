"use client";

import { DateField, Field, IconButton, SelectField, TextInput } from "@/components/ui";
import { CONTENTS, RATE_TYPES, SCOPES, type CardDetails } from "@/lib/rates";
import { checkbox } from "./RatesFrame";

/** A rate card's details: its rate type, who it's for and when it applies. ESS, FSC and GST are the courier's. */
export function CardDetailsForm({ value, onChange, accounts, errors, couriers }: {
  value: CardDetails;
  onChange: (v: CardDetails) => void;
  accounts: { id: string; name: string }[];
  errors: Record<string, string>;
  couriers?: { id: string; name: string }[]; // given: the card's courier can be changed here (its account is then reset)
}) {
  const set = <K extends keyof CardDetails>(k: K) => (v: CardDetails[K]) => onChange({ ...value, [k]: v });
  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Field label="Rate card name" error={errors.name} required>
          <TextInput value={value.name} onChange={(e) => set("name")(e.target.value)} aria-invalid={!!errors.name || undefined} placeholder="e.g. FedEx IP Package – Cochin" />
        </Field>
        <Field label="Rate type" error={errors.rateType} required>
          <div>
            <SelectField value={value.rateType} options={RATE_TYPES} onChange={(v) => set("rateType")(v as CardDetails["rateType"])} />
          </div>
        </Field>
        {couriers && (
          <Field label="Courier" error={errors.courierId} required>
            <div>
              <SelectField value={value.courierId} options={couriers.map((c) => ({ value: c.id, label: c.name }))} onChange={(v) => v !== value.courierId && onChange({ ...value, courierId: v, accountId: null })} />
            </div>
          </Field>
        )}
        <Field label="Account" error={errors.accountId}>
          <div>
            <SelectField value={value.accountId ?? ""} options={[{ value: "", label: "General rates (no account)" }, ...accounts.map((a) => ({ value: a.id, label: a.name }))]} onChange={(v) => set("accountId")(v || null)} />
          </div>
        </Field>
        <Field label="Domestic or international">
          <div>
            <SelectField value={value.scope} options={SCOPES} onChange={(v) => set("scope")(v as CardDetails["scope"])} />
          </div>
        </Field>
        <Field label="Service" error={errors.service}>
          <TextInput value={value.service} onChange={(e) => set("service")(e.target.value)} placeholder="e.g. International Priority" />
        </Field>
        <Field label="Shipment contents">
          <div>
            <SelectField value={value.contents} options={CONTENTS} onChange={(v) => set("contents")(v as CardDetails["contents"])} />
          </div>
        </Field>
        <Field label="Origin" error={errors.origin}>
          <TextInput value={value.origin} onChange={(e) => set("origin")(e.target.value)} placeholder="e.g. Kochi (empty: any)" />
        </Field>
        <Field label="Effective from" error={errors.effectiveFrom} required>
          <div>
            <DateField value={value.effectiveFrom} onChange={set("effectiveFrom")} invalid={!!errors.effectiveFrom} />
          </div>
        </Field>
        <Field label="Expires after" error={errors.effectiveTo}>
          <div className="flex items-center gap-2">
            <div className="flex-1">
              <DateField value={value.effectiveTo ?? ""} onChange={(v) => set("effectiveTo")(v || null)} min={value.effectiveFrom || undefined} invalid={!!errors.effectiveTo} />
            </div>
            {value.effectiveTo && <IconButton icon="close" label="No expiry date" onClick={() => set("effectiveTo")(null)} />}
          </div>
        </Field>
        <Field label="Currency" error={errors.currency}>
          <TextInput value={value.currency} onChange={(e) => set("currency")(e.target.value.toUpperCase())} maxLength={3} />
        </Field>
        <div className="flex flex-col justify-end pb-2">
          <label className="flex cursor-pointer items-center gap-2.5 text-[14px] text-black">
            <input suppressHydrationWarning type="checkbox" checked={value.active} onChange={(e) => set("active")(e.target.checked)} className={checkbox} />
            Active (used by the calculator)
          </label>
        </div>
      </div>
      <p className="text-[13px] text-nav">The calculator adds the courier&apos;s ESS, FSC and GST for this rate type to these prices (Couriers &amp; Accounts → Edit courier).</p>
    </div>
  );
}
