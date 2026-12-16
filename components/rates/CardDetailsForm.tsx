"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { useToast } from "@/components/feedback";
import { Field, Modal, ModalActions, SelectField, TextInput } from "@/components/ui";
import { api, fieldErrors } from "@/lib/api";
import { FORMULAS, label, RATE_TYPES, termIn, type CardFields, type RateCard } from "@/lib/rates";
import { checkbox } from "./RatesFrame";

/** A new card: B2B, RATE + DS + FSC + GST, GST 18 %, used by the calculator once it has prices. */
export const newCard = (): CardFields => ({ name: "", rateType: "b2b", fscPercent: "", gstPercent: "18", formulaMode: "ds", active: true });

/** The fields as the API takes them (a duplicate's form is built from the whole loaded card). */
export const cardBody = (f: CardFields) => ({ name: f.name, rateType: f.rateType, fscPercent: f.fscPercent.trim(), gstPercent: f.gstPercent.trim(), formulaMode: f.formulaMode, active: f.active });

/** What must be filled in before saving: the API checks the rest. */
export function missing(f: CardFields) {
  const e: Record<string, string> = {};
  if (!f.name.trim()) e.name = "Enter the rate card name.";
  if (!f.fscPercent.trim()) e.fscPercent = "Enter the FSC %.";
  if (!f.gstPercent.trim()) e.gstPercent = "Enter the GST %.";
  return e;
}

/**
 * Creates a rate card, then opens it to enter its country groups: an empty card, or (copyFrom) a copy of another card's
 * country groups with their prices.
 */
export function NewCardDialog({ initial, copyFrom, onClose }: { initial: CardFields; copyFrom?: { id: string; name: string }; onClose: () => void }) {
  const [form, setForm] = useState(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const toast = useToast();
  const router = useRouter();
  const save = async () => {
    if (saving) return;
    const e = missing(form);
    if (Object.keys(e).length) return setErrors(e);
    setSaving(true);
    setErrors({});
    try {
      const saved = await api<RateCard>("/rate-cards", { method: "POST", body: { ...cardBody(form), copyFrom: copyFrom?.id ?? null } });
      toast.success(copyFrom ? "Rate card duplicated" : "Rate card created", saved.name);
      router.push(`/settings/courier-rates/${saved.id}`);
      onClose(); // else the page left behind (kept for Back) still shows this form, saved and "Creating…"
    } catch (err) {
      const f = fieldErrors(err);
      if (Object.keys(f).length) setErrors(f);
      else toast.apiError(err, "Couldn't create the rate card");
      setSaving(false);
    }
  };
  return (
    <Modal open onClose={onClose} title={copyFrom ? `Duplicate ${copyFrom.name}` : "New rate card"} className="w-[760px] gap-4!">
      <p className="text-[14px] text-nav">
        {copyFrom
          ? "The copy gets this card's country groups: their countries, surcharges and prices. It starts switched off: tick Active when the calculator should use it."
          : "Its country groups (countries, surcharge and prices) are entered next, on the card's page. The calculator uses it once it has prices."}
      </p>
      <CardDetailsForm value={form} onChange={setForm} errors={errors} />
      <div>
        <ModalActions onCancel={onClose} onDone={save} doneLabel={copyFrom ? "Duplicate" : "Create"} pending={saving} pendingLabel={copyFrom ? "Duplicating…" : "Creating…"} />
      </div>
    </Modal>
  );
}

/** A rate card's own fields: its name, rate type, FSC, GST, how FSC is worked out, and whether the calculator uses it. */
export function CardDetailsForm({ value, onChange, errors }: { value: CardFields; onChange: (v: CardFields) => void; errors: Record<string, string> }) {
  const set = <K extends keyof CardFields>(k: K) => (v: CardFields[K]) => onChange({ ...value, [k]: v });
  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Field label="Rate card name" error={errors.name} required>
          <TextInput value={value.name} onChange={(e) => set("name")(e.target.value)} aria-invalid={!!errors.name || undefined} placeholder="e.g. FedEx, Aramex, DHL" />
        </Field>
        <Field label="Rate type" error={errors.rateType} required>
          <div>
            <SelectField value={value.rateType} options={RATE_TYPES} onChange={(v) => set("rateType")(v as CardFields["rateType"])} />
          </div>
        </Field>
        <Field label="Calculation equation" error={errors.formulaMode} required>
          <div>
            <SelectField value={value.formulaMode} options={FORMULAS} onChange={(v) => set("formulaMode")(v as CardFields["formulaMode"])} />
          </div>
        </Field>
        <Field label="FSC %" error={errors.fscPercent} required>
          <TextInput value={value.fscPercent} onChange={(e) => set("fscPercent")(e.target.value)} inputMode="decimal" placeholder="e.g. 59" aria-invalid={!!errors.fscPercent || undefined} />
        </Field>
        <Field label="GST %" error={errors.gstPercent} required>
          <TextInput value={value.gstPercent} onChange={(e) => set("gstPercent")(e.target.value)} inputMode="decimal" placeholder="e.g. 18" aria-invalid={!!errors.gstPercent || undefined} />
        </Field>
        <div className="flex flex-col justify-end pb-2">
          <label className="flex cursor-pointer items-center gap-2.5 text-[14px] text-black">
            <input suppressHydrationWarning type="checkbox" checked={value.active} onChange={(e) => set("active")(e.target.checked)} className={checkbox} />
            Active (used by the calculator)
          </label>
        </div>
      </div>
      <FormulaNote mode={value.formulaMode} />
    </div>
  );
}

/** The card's fields as saved: Edit details opens the form. */
export function CardDetailsView({ value }: { value: CardFields }) {
  const rows = [
    ["Rate type", label(RATE_TYPES, value.rateType)],
    ["Calculation equation", label(FORMULAS, value.formulaMode)],
    ["Status", value.active ? "Active (used by the calculator)" : "Not active (not used by the calculator)"],
    ["FSC %", `${Number(value.fscPercent)}%`],
    ["GST %", `${Number(value.gstPercent)}%`],
  ];
  return (
    <div className="flex flex-col gap-4">
      <dl className="grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2 lg:grid-cols-3">
        {rows.map(([k, v]) => (
          <div key={k} className="flex min-w-0 flex-col gap-0.5">
            <dt className="text-[13px] font-medium text-nav/80">{k}</dt>
            <dd className="text-[14px] font-medium text-black">{v}</dd>
          </div>
        ))}
      </dl>
      <FormulaNote mode={value.formulaMode} />
    </div>
  );
}

/** The chosen equation written out, and what its surcharge is. */
function FormulaNote({ mode }: { mode: CardFields["formulaMode"] }) {
  const f = FORMULAS.find((x) => x.value === mode);
  return (
    <p className="text-[13px] text-nav">
      <b className="font-semibold text-black">{f?.formula}.</b> {f?.meaning} The rate and {termIn(mode)} come from the card&apos;s country group for the destination&apos;s country.
    </p>
  );
}
