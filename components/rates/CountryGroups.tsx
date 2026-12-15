"use client";

import { useState } from "react";
import { useRemove, useToast } from "@/components/feedback";
import { Icon } from "@/components/Icon";
import { EmptyState, Field, FIELD_LABEL, FieldError, IconButton, RequiredMark, SelectField, Spinner, TextInput } from "@/components/ui";
import { api, fieldErrors, useApi } from "@/lib/api";
import { slabText, type CountryGroup, type Kind, type SlabPrice } from "@/lib/rates";
import { card, checkbox, h2, primary, secondary } from "./RatesFrame";

// A rate card's country groups, each saved on its own (POST / PUT / DELETE /rate-cards/:id/groups): its name, its
// countries (or Rest of World), its surcharge and its weight-slab freight prices. The calculator prices a destination
// from its country's group. The API checks each group (each country in one group, slabs that don't overlap); its
// messages are shown on the field they are about.

type SlabForm = { key: number; kind: Kind; fromKg: string; toKg: string; unitKg: string; price: string };
type GroupForm = { name: string; restOfWorld: boolean; countries: string[]; perKg: string; minCharge: string; slabs: SlabForm[] };

const KINDS: { value: Kind; label: string }[] = [
  { value: "flat", label: "Flat" },
  { value: "per_kg", label: "Per kg" },
  { value: "additional", label: "Each further" },
];
const UNIT: Record<Kind, string> = { flat: "", per_kg: "1", additional: "0.5" };
let seq = 0;
const blankSlab = (): SlabForm => ({ key: ++seq, kind: "flat", fromKg: "", toKg: "", unitKg: "", price: "" });
const slabForms = (slabs: SlabPrice[]): SlabForm[] =>
  slabs.map((s) => ({ key: ++seq, kind: s.kind, fromKg: s.kind === "per_kg" ? s.fromKg : "", toKg: s.kind === "additional" ? "" : (s.toKg ?? ""), unitKg: s.kind === "flat" ? "" : (s.unitKg ?? UNIT[s.kind]), price: s.price }));
const formOf = (g?: CountryGroup): GroupForm => ({
  name: g?.name ?? "",
  restOfWorld: g?.restOfWorld ?? false,
  countries: g?.countries ?? [],
  perKg: g && Number(g.perKg) ? g.perKg : "",
  minCharge: g && Number(g.minCharge) ? g.minCharge : "",
  slabs: g ? slabForms(g.slabs) : [blankSlab()],
});
/** The group as the API takes it: an empty surcharge is 0; where a flat or "each further" slab starts follows from the others. */
const bodyOf = (f: GroupForm) => ({
  name: f.name.trim(),
  restOfWorld: f.restOfWorld,
  countries: f.restOfWorld ? [] : f.countries,
  perKg: f.perKg.trim() || "0",
  minCharge: f.minCharge.trim() || "0",
  slabs: f.slabs.map((s) =>
    s.kind === "flat"
      ? { kind: s.kind, toKg: s.toKg.trim(), price: s.price.trim() }
      : s.kind === "per_kg"
        ? { kind: s.kind, fromKg: s.fromKg.trim(), toKg: s.toKg.trim() || null, unitKg: s.unitKg.trim() || "1", price: s.price.trim() }
        : { kind: s.kind, unitKg: s.unitKg.trim(), price: s.price.trim() },
  ),
});
/** Where a flat slab starts (the next lighter flat slab, else 0) or an "each further" slab (the heaviest flat slab). */
function startOf(s: SlabForm, slabs: SlabForm[]) {
  const flats = slabs.flatMap((x) => (x.kind === "flat" && Number(x.toKg) > 0 ? [Number(x.toKg)] : []));
  if (s.kind === "additional") return flats.length ? String(Math.max(...flats)) : "–";
  const below = flats.filter((t) => t < Number(s.toKg));
  return below.length ? String(Math.max(...below)) : "0";
}

const inr = (v: string) => `₹${Number(v).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
/** "₹93/kg, min ₹61", "₹998" (a fixed amount), "No surcharge". */
function surchargeText(g: { perKg: string; minCharge: string }) {
  const perKg = Number(g.perKg) > 0;
  const min = Number(g.minCharge) > 0;
  if (!perKg && !min) return "No surcharge";
  return `Surcharge ${perKg ? `${inr(g.perKg)}/kg` : inr(g.minCharge)}${perKg && min ? `, min ${inr(g.minCharge)}` : ""}`;
}

export function CountryGroups({ cardId, groups, onSaved }: { cardId: string; groups: CountryGroup[]; onSaved: () => void }) {
  const [editing, setEditing] = useState<string | null>(null); // a group's id, or "new"
  const close = () => (setEditing(null), onSaved());
  const { remove, removing } = useRemove(close);
  const editor = (group?: CountryGroup) => (
    <GroupEditor
      key={group?.id ?? "new"}
      cardId={cardId}
      group={group}
      others={groups.filter((o) => o.id !== group?.id)}
      onSaved={close}
      onCancel={() => setEditing(null)}
      deleting={!!group && removing === group.id}
      onDelete={
        group &&
        (() =>
          remove(group.id, {
            path: `/rate-cards/${cardId}/groups/${group.id}`,
            title: "Delete country group?",
            message: (
              <>
                <b className="text-black">{group.name}</b> and its {plural(group.slabs.length, "price")} will be deleted.{" "}
                {group.restOfWorld ? "Countries in no other group aren't quoted on this card any more." : `${group.countries.length === 1 ? "Its country isn't" : `Its ${group.countries.length} countries aren't`} quoted on this card any more, unless it has a Rest of World group.`}
              </>
            ),
            confirmLabel: "Delete",
            success: "Country group deleted",
            successDetail: group.name,
            failTitle: "Couldn't delete the country group",
          }))
      }
    />
  );
  return (
    <section className={card}>
      <div className="flex flex-col gap-0.5">
        <h2 className={h2}>Country groups &amp; rates</h2>
        <p className="text-[14px] text-nav">
          Each group has its countries (or Rest of World: every country not in another group), its surcharge (₹ per chargeable kg, at least the minimum; empty for none) and its freight prices by weight (₹, before the surcharge, FSC and GST). The calculator prices a destination from its country&apos;s group.
        </p>
      </div>
      {groups.length === 0 && editing !== "new" && <EmptyState>No country groups yet: the calculator doesn&apos;t use this card until it has one.</EmptyState>}
      {groups.map((g) => (editing === g.id ? editor(g) : <GroupRow key={g.id} group={g} onEdit={editing ? undefined : () => setEditing(g.id)} />))}
      {editing === "new" ? (
        editor()
      ) : (
        <button suppressHydrationWarning type="button" disabled={!!editing} onClick={() => setEditing("new")} className="w-fit cursor-pointer text-[14px] font-semibold text-link disabled:cursor-not-allowed disabled:opacity-50">
          + Add country group
        </button>
      )}
    </section>
  );
}

/** A saved group, folded: its name, countries, surcharge and number of slabs; unfolded, its countries and prices. */
function GroupRow({ group: g, onEdit }: { group: CountryGroup; onEdit?: () => void }) {
  const where = g.restOfWorld ? "Rest of World" : g.countries.length > 3 ? `${g.countries.slice(0, 3).join(", ")} +${g.countries.length - 3} more` : g.countries.join(", ");
  return (
    <div className="relative rounded-[12px] border border-stroke2">
      <details className="group">
        <summary className="flex cursor-pointer list-none items-center gap-3 rounded-[12px] py-2.5 pr-24 pl-3 hover:bg-bg5 focus-visible:outline-2 focus-visible:outline-focus [&::-webkit-details-marker]:hidden">
          <Icon name="arrow-right" size={16} className="shrink-0 text-nav transition-transform group-open:rotate-90" />
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="truncate text-[14px] font-semibold text-black">{g.name}</span>
            <span className="truncate text-[13px] text-nav">
              {where} · {surchargeText(g)} · {plural(g.slabs.length, "slab")}
            </span>
          </span>
        </summary>
        <div className="flex flex-col gap-3 border-t border-stroke2 p-3">
          <p className="text-[13px] text-nav">
            <b className="font-semibold text-black">{g.restOfWorld ? "Rest of World:" : `${plural(g.countries.length, "country", "countries")}:`}</b> {g.restOfWorld ? "every country not in another group" : g.countries.join(", ")}
          </p>
          <div className="table-scroll max-h-[360px] overflow-y-auto rounded-[12px] border border-stroke2">
            <table className="w-full border-collapse text-[13px]">
              <thead className="sticky top-0 bg-primary">
                <tr>
                  <th className="px-2.5 py-2 text-left font-medium text-nav">Weight</th>
                  <th className="px-2.5 py-2 text-right font-medium text-nav">Price ₹</th>
                </tr>
              </thead>
              <tbody>
                {g.slabs.map((s, i) => (
                  <tr key={i} className="border-t border-stroke2">
                    <td className="px-2.5 py-1.5">
                      <b className="text-black">{s.label}</b> <span className="text-[12px] text-nav">{slabText(s)}</span>
                    </td>
                    <td className="px-2.5 py-1.5 text-right text-black">{s.price}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </details>
      {onEdit && (
        <button suppressHydrationWarning type="button" aria-label={`Edit ${g.name}`} onClick={onEdit} className={`${secondary} absolute top-3.5 right-3 h-8! px-3!`}>
          Edit
        </button>
      )}
    </div>
  );
}

/** A group being added or edited: saved as a whole (its name, countries, surcharge and slabs together). */
function GroupEditor({ cardId, group, others, onSaved, onCancel, onDelete, deleting }: { cardId: string; group?: CountryGroup; others: CountryGroup[]; onSaved: () => void; onCancel: () => void; onDelete?: () => void; deleting: boolean }) {
  const [f, setF] = useState(() => formOf(group));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [search, setSearch] = useState("");
  const [copied, setCopied] = useState<string | null>(null);
  const countries = useApi<string[]>("/settings/countries");
  const toast = useToast();
  const set = (change: Partial<GroupForm>) => setF((x) => ({ ...x, ...change }));
  const setSlab = (key: number, change: Partial<SlabForm>) => setF((x) => ({ ...x, slabs: x.slabs.map((s) => (s.key === key ? { ...s, ...change } : s)) }));
  const taken = new Set(others.flatMap((o) => o.countries));
  const rest = others.find((o) => o.restOfWorld);
  const typed = search.trim().toLowerCase();
  const options = (countries.data ?? []).filter((c) => !f.countries.includes(c) && !taken.has(c) && c.toLowerCase().includes(typed));
  const sources = others.filter((o) => o.slabs.length);
  const bad = (k: string) => !!errors[k] || undefined;
  const slabMessages = Object.entries(errors).flatMap(([k, m]) => {
    if (k === "slabs") return [m];
    const at = /^slabs\.(\d+)\./.exec(k);
    return at ? [`Slab ${Number(at[1]) + 1}: ${m}`] : [];
  });

  const save = async () => {
    if (saving) return;
    const body = bodyOf(f);
    const e: Record<string, string> = {};
    if (!body.name) e.name = "Name the group.";
    if (!f.restOfWorld && !f.countries.length) e.countries = "Add its countries, or tick Rest of World.";
    if (!f.slabs.length) e.slabs = "Add a weight slab.";
    if (Object.keys(e).length) return setErrors(e);
    setSaving(true);
    setErrors({});
    try {
      const saved = await api<CountryGroup>(`/rate-cards/${cardId}/groups${group ? `/${group.id}` : ""}`, { method: group ? "PUT" : "POST", body });
      toast.success("Country group saved", `${saved.name}: ${plural(saved.slabs.length, "price")}`);
      onSaved();
    } catch (err) {
      const fe = fieldErrors(err);
      if (Object.keys(fe).length) setErrors(fe);
      else toast.apiError(err, "Couldn't save the country group");
      setSaving(false);
    }
  };

  const kgInput = "w-[84px]! px-2.5!";
  const none = <span className="px-2.5 text-nav/60">–</span>;
  const title = group ? `Edit ${group.name}` : "New country group";
  return (
    <div role="group" aria-label={title} className="flex flex-col gap-4 rounded-[12px] border-2 border-button/50 p-3 sm:p-4">
      <h3 className="text-[15px] font-semibold text-black">{title}</h3>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-[minmax(0,1fr)_170px_170px]">
        <Field label="Group name" error={errors.name} required>
          <TextInput value={f.name} onChange={(e) => set({ name: e.target.value })} placeholder="e.g. Europe, Zone A" aria-invalid={bad("name")} />
        </Field>
        <Field label="Surcharge ₹ per kg" error={errors.perKg}>
          <TextInput value={f.perKg} onChange={(e) => set({ perKg: e.target.value })} inputMode="decimal" placeholder="0" aria-invalid={bad("perKg")} />
        </Field>
        <Field label="Minimum surcharge ₹" error={errors.minCharge}>
          <TextInput value={f.minCharge} onChange={(e) => set({ minCharge: e.target.value })} inputMode="decimal" placeholder="0" aria-invalid={bad("minCharge")} />
        </Field>
      </div>

      <div className="flex flex-col gap-[6px]">
        <span className={FIELD_LABEL}>
          Countries
          <RequiredMark />
        </span>
        <div className="flex flex-wrap items-center gap-1.5">
          <label className={`mr-2 flex items-center gap-2 text-[14px] text-black ${rest ? "cursor-not-allowed opacity-60" : "cursor-pointer"}`} title={rest ? `“${rest.name}” is Rest of World` : undefined}>
            <input suppressHydrationWarning type="checkbox" checked={f.restOfWorld} disabled={!!rest} onChange={(e) => set({ restOfWorld: e.target.checked })} className={checkbox} />
            Rest of World
          </label>
          {f.restOfWorld ? (
            <span className="text-[13px] text-nav">Every country not in another group</span>
          ) : (
            <>
              {f.countries.map((c) => (
                <span key={c} className="flex h-7 items-center gap-0.5 rounded-full border border-stroke2 bg-bg5 pr-1 pl-2.5 text-[13px] text-black">
                  {c}
                  <button suppressHydrationWarning type="button" aria-label={`Remove ${c}`} onClick={() => set({ countries: f.countries.filter((x) => x !== c) })} className="grid size-5 cursor-pointer place-items-center rounded-full text-nav hover:bg-[rgb(71_215_251/0.2)] focus-visible:outline-2 focus-visible:outline-focus">
                    ×
                  </button>
                </span>
              ))}
              <div className="w-[220px]">
                <SelectField value="" options={options} onChange={(c) => set({ countries: [...f.countries, c] })} placeholder="+ Add a country" search={search} onSearch={setSearch} invalid={bad("countries")} />
              </div>
            </>
          )}
        </div>
        {!f.restOfWorld && taken.size > 0 && <span className="text-[13px] text-nav">Countries already in another group aren&apos;t listed: each country is in one group.</span>}
        <FieldError message={errors.countries ?? errors.restOfWorld} />
      </div>

      <div className="flex flex-col gap-[6px]">
        <span className={FIELD_LABEL}>
          Weight-slab prices
          <RequiredMark />
        </span>
        <p className="text-[13px] text-nav">A weight is charged at the first flat slab it fits; above them, at its per-kg band (per unit kg), else at the heaviest flat slab plus each further step.</p>
        <div className="table-scroll rounded-[12px] border border-stroke2">
          <table className="w-max min-w-full border-collapse text-[13px]">
            <thead className="bg-primary">
              <tr className="text-left text-nav">
                <th className="px-2 py-2 font-medium">Type</th>
                <th className="px-2 py-2 font-medium">From kg</th>
                <th className="px-2 py-2 font-medium">To kg</th>
                <th className="px-2 py-2 font-medium">Unit kg</th>
                <th className="px-2 py-2 font-medium">Price ₹</th>
                <th className="w-10" aria-label="Remove" />
              </tr>
            </thead>
            <tbody>
              {f.slabs.map((s, i) => {
                const row = `Slab ${i + 1}`;
                return (
                  <tr key={s.key} className="border-t border-stroke2">
                    <td className="px-2 py-1.5">
                      <div className="w-[150px]">
                        <SelectField value={s.kind} options={KINDS} onChange={(v) => setSlab(s.key, { kind: v as Kind, unitKg: v === "flat" ? "" : s.unitKg || UNIT[v as Kind] })} invalid={bad(`slabs.${i}.kind`)} />
                      </div>
                    </td>
                    <td className="px-2 py-1.5">
                      {s.kind === "per_kg" ? (
                        <TextInput className={kgInput} value={s.fromKg} onChange={(e) => setSlab(s.key, { fromKg: e.target.value })} inputMode="decimal" placeholder="20" aria-label={`${row}: from kg`} aria-invalid={bad(`slabs.${i}.fromKg`)} />
                      ) : (
                        <span className="px-2.5 text-nav" title="Follows from the flat slabs">{startOf(s, f.slabs)}</span>
                      )}
                    </td>
                    <td className="px-2 py-1.5">
                      {s.kind === "additional" ? (
                        none
                      ) : (
                        <TextInput className={kgInput} value={s.toKg} onChange={(e) => setSlab(s.key, { toKg: e.target.value })} inputMode="decimal" placeholder={s.kind === "per_kg" ? "and up" : "0.5"} aria-label={s.kind === "per_kg" ? `${row}: to kg (empty: and above)` : `${row}: up to kg`} aria-invalid={bad(`slabs.${i}.toKg`)} />
                      )}
                    </td>
                    <td className="px-2 py-1.5">
                      {s.kind === "flat" ? (
                        none
                      ) : (
                        <TextInput className={kgInput} value={s.unitKg} onChange={(e) => setSlab(s.key, { unitKg: e.target.value })} inputMode="decimal" placeholder={UNIT[s.kind]} aria-label={`${row}: unit kg`} aria-invalid={bad(`slabs.${i}.unitKg`)} />
                      )}
                    </td>
                    <td className="px-2 py-1.5">
                      <TextInput className="w-[110px]! px-2.5! text-right" value={s.price} onChange={(e) => setSlab(s.key, { price: e.target.value })} inputMode="decimal" aria-label={`${row}: price ₹`} aria-invalid={bad(`slabs.${i}.price`)} />
                    </td>
                    <td className="px-1 text-center">
                      <IconButton icon="delete" label={`Remove ${row}`} onClick={() => set({ slabs: f.slabs.filter((x) => x.key !== s.key) })} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <button suppressHydrationWarning type="button" onClick={() => set({ slabs: [...f.slabs, blankSlab()] })} className="w-fit cursor-pointer text-[14px] font-semibold text-link">
            + Add slab
          </button>
          {sources.length > 0 && (
            <div className="w-[300px] max-w-full">
              <SelectField
                value=""
                options={sources.map((o) => ({ value: o.id, label: `${o.name} (${plural(o.slabs.length, "slab")})` }))}
                onChange={(id) => {
                  const from = sources.find((o) => o.id === id);
                  if (!from) return;
                  set({ slabs: slabForms(from.slabs) });
                  setCopied(from.name);
                }}
                placeholder="Copy prices from another group"
              />
            </div>
          )}
        </div>
        {copied && <span className="text-[13px] text-nav">Prices copied from “{copied}”: change any, then save the group.</span>}
        {slabMessages.map((m) => (
          <FieldError key={m} message={m} />
        ))}
      </div>

      {errors.body && <FieldError message={errors.body} />}
      <div className="flex flex-wrap items-center justify-between gap-2">
        {onDelete ? (
          <button
            suppressHydrationWarning
            type="button"
            onClick={onDelete}
            disabled={deleting}
            className="flex h-10 cursor-pointer items-center gap-2 rounded-[12px] border border-danger/50 px-4 text-[14px] font-medium text-danger transition-colors hover:bg-danger/5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus disabled:cursor-wait disabled:opacity-60"
          >
            {deleting && <Spinner />}
            Delete group
          </button>
        ) : (
          <span />
        )}
        <div className="flex flex-wrap gap-2">
          <button suppressHydrationWarning type="button" onClick={onCancel} className={secondary}>
            Cancel
          </button>
          <button suppressHydrationWarning type="button" onClick={save} disabled={saving} className={primary}>
            {saving && <Spinner />}
            Save group
          </button>
        </div>
      </div>
    </div>
  );
}
