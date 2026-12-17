"use client";

import { useId, useRef, useState } from "react";
import { useRemove, useToast } from "@/components/feedback";
import { Icon } from "@/components/Icon";
import { EmptyState, Field, FIELD_LABEL, FieldError, IconButton, RequiredMark, SelectField, Spinner, TextInput } from "@/components/ui";
import { api, fieldErrors, useApi } from "@/lib/api";
import { countriesIn, isList } from "@/lib/countries";
import { slabText, termIn, termOf, type CountryGroup, type FormulaMode, type Kind, type SlabPrice } from "@/lib/rates";
import { card, checkbox, h2, primary, secondary } from "./RatesFrame";

// A rate card's country groups, each saved on its own (POST / PUT / DELETE /rate-cards/:id/groups): its name, its
// countries (or Rest of World), its surcharge (called DS, ESS or Surcharge after the card's equation) and its
// weight-slab freight prices. The calculator prices a destination
// from its country's group. Several groups can be open at once (new ones and edits), each saved by its own button or all
// together; a country picked in one isn't offered in the others. The API checks each group (each country in one group,
// slabs that don't overlap); its messages are shown on the field they are about.

type SlabForm = { key: number; kind: Kind; fromKg: string; toKg: string; unitKg: string; price: string };
type GroupForm = { name: string; restOfWorld: boolean; countries: string[]; perKg: string; minCharge: string; slabs: SlabForm[] };
/** An open group: a new one (n: its number among the open new ones) or a saved one being edited, with its unsaved form;
 *  folded: shown as one summary line (asked 2026-12-16), unfolded again when saving finds a problem in it. */
type Draft = { key: string; n: number; group?: CountryGroup; f: GroupForm; errors: Record<string, string>; saving: boolean; folded: boolean };
/** A group whose prices can be copied: a saved one, or another open new one. */
type Source = { value: string; label: string; name: string; take: () => SlabForm[] };

const KINDS: { value: Kind; label: string }[] = [
  { value: "flat", label: "Flat" },
  { value: "per_kg", label: "Per kg" },
  { value: "additional", label: "Each further" },
];
const UNIT: Record<Kind, string> = { flat: "", per_kg: "1", additional: "0.5" };
/** Group names from the client's FedEx / Aramex sheets, offered while a name is typed: each selects its countries. */
const PRESETS = ["US, MX & Canada", "USA", "Canada & Mexico", "Europe", "Europe / UK", "Israel", "AU & NZ", "GCC", "UAE, KSA, Oman, Bahrain, Kuwait", "Taiwan / China / Hong Kong"];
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
/** What is checked before sending (the API checks the rest). */
function missing(f: GroupForm) {
  const e: Record<string, string> = {};
  if (!f.name.trim()) e.name = "Name the group.";
  if (!f.restOfWorld && !f.countries.length) e.countries = "Add its countries, or tick Rest of World.";
  if (!f.slabs.length) e.slabs = "Add a weight slab.";
  return e;
}
/** Where a flat slab starts (the next lighter flat slab, else 0) or an "each further" slab (the heaviest flat slab). */
function startOf(s: SlabForm, slabs: SlabForm[]) {
  const flats = slabs.flatMap((x) => (x.kind === "flat" && Number(x.toKg) > 0 ? [Number(x.toKg)] : []));
  if (s.kind === "additional") return flats.length ? String(Math.max(...flats)) : "–";
  const below = flats.filter((t) => t < Number(s.toKg));
  return below.length ? String(Math.max(...below)) : "0";
}

const inr = (v: string) => `₹${Number(v).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
/** "France, Germany, Spain +2 more" or "Rest of World". */
const whereText = (g: { restOfWorld: boolean; countries: string[] }) =>
  g.restOfWorld ? "Rest of World" : !g.countries.length ? "No countries yet" : g.countries.length > 3 ? `${g.countries.slice(0, 3).join(", ")} +${g.countries.length - 3} more` : g.countries.join(", ");
/** "DS ₹93/kg, min ₹61", "ESS ₹998" (a fixed amount), "No DS" (term: what the card's surcharge is called). */
function surchargeText(g: { perKg: string; minCharge: string }, term: string) {
  const perKg = Number(g.perKg) > 0;
  const min = Number(g.minCharge) > 0;
  if (!perKg && !min) return `No ${term === "Surcharge" ? "surcharge" : term}`;
  return `${term} ${perKg ? `${inr(g.perKg)}/kg` : inr(g.minCharge)}${perKg && min ? `, min ${inr(g.minCharge)}` : ""}`;
}

export function CountryGroups({ cardId, formulaMode, groups, onSaved }: { cardId: string; formulaMode: FormulaMode; groups: CountryGroup[]; onSaved: () => void }) {
  const term = termOf(formulaMode);
  const toast = useToast();
  const countries = useApi<string[]>("/settings/countries", undefined, 0, { keep: true }).data ?? [];
  const lookup = useApi<Record<string, string[]>>("/settings/countries/lookup", undefined, 0, { keep: true }).data ?? {};
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [savingAll, setSavingAll] = useState(false);
  const { remove, removing } = useRemove(onSaved);
  /** Asks first, then deletes the group with its weight-slab rates (from its row or its open editor). */
  const del = (g: CountryGroup) =>
    remove(g.id, {
      path: `/rate-cards/${cardId}/groups/${g.id}`,
      title: `Delete group ${g.name} and its weight-slab rates?`,
      message: (
        <>
          <b className="text-black">{g.name}</b> and its {plural(g.slabs.length, "weight-slab rate")} will be deleted.{" "}
          {g.restOfWorld ? "Countries in no other group aren't quoted on this card any more." : `${g.countries.length === 1 ? "Its country isn't" : `Its ${g.countries.length} countries aren't`} quoted on this card any more, unless it has a Rest of World group.`}
        </>
      ),
      confirmLabel: "Delete",
      success: "Country group deleted",
      successDetail: g.name,
      failTitle: "Couldn't delete the country group",
    });
  // A saved group deleted meanwhile has no editor any more
  const open = drafts.filter((d) => !d.group || groups.some((g) => g.id === d.group!.id));
  const patch = (key: string, change: (d: Draft) => Partial<Draft>) => setDrafts((ds) => ds.map((d) => (d.key === key ? { ...d, ...change(d) } : d)));
  const close = (key: string) => setDrafts((ds) => ds.filter((d) => d.key !== key));
  const edit = (group?: CountryGroup) =>
    setDrafts((ds) =>
      group && ds.some((d) => d.key === group.id) ? ds : [...ds, { key: group?.id ?? `new-${++seq}`, n: group ? 0 : Math.max(0, ...ds.filter((d) => !d.group).map((d) => d.n)) + 1, group, f: formOf(group), errors: {}, saving: false, folded: false }],
    );

  /** Sends one open group; true once saved (its editor closes). Its problems are shown on its fields. */
  const save = async (d: Draft, quiet = false) => {
    const e = missing(d.f);
    if (Object.keys(e).length) {
      patch(d.key, () => ({ errors: e, folded: false }));
      return false;
    }
    patch(d.key, () => ({ saving: true, errors: {} }));
    try {
      const saved = await api<CountryGroup>(`/rate-cards/${cardId}/groups${d.group ? `/${d.group.id}` : ""}`, { method: d.group ? "PUT" : "POST", body: bodyOf(d.f) });
      close(d.key);
      if (!quiet) {
        toast.success("Country group saved", `${saved.name}: ${plural(saved.slabs.length, "price")}`);
        onSaved();
      }
      return true;
    } catch (err) {
      const fe = fieldErrors(err);
      patch(d.key, () => ({ saving: false, errors: fe, folded: false }));
      if (!Object.keys(fe).length) toast.apiError(err, `Couldn't save ${d.f.name.trim() || "the country group"}`);
      return false;
    }
  };
  /** Every open group, one after another (each is checked against those saved before it); those that fail stay open. */
  const saveAll = async () => {
    if (savingAll) return;
    setSavingAll(true);
    let saved = 0;
    for (const d of open) if (await save(d, true)) saved++;
    setSavingAll(false);
    if (saved) onSaved();
    const left = open.length - saved;
    if (!left) toast.success(`${plural(saved, "country group")} saved`);
    else toast.warning(saved ? `${plural(saved, "country group")} saved, ${left} not` : "No country group saved", `${left === 1 ? "The one still open shows" : `The ${left} still open show`} what to fix.`);
  };

  const editor = (d: Draft) => {
    const g = d.group;
    const others = open.filter((o) => o.key !== d.key);
    const saved = groups.filter((g) => g.id !== d.group?.id);
    const restSaved = saved.find((g) => g.restOfWorld);
    const restOpen = others.find((o) => o.f.restOfWorld);
    const sources: Source[] = [
      ...saved.filter((g) => g.slabs.length).map((g) => ({ value: g.id, label: `${g.name} (${plural(g.slabs.length, "slab")})`, name: g.name, take: () => slabForms(g.slabs) })),
      ...others
        .filter((o) => !o.group && o.f.slabs.some((s) => s.price.trim()))
        .map((o) => {
          const name = o.f.name.trim() || `New country group${o.n > 1 ? ` ${o.n}` : ""}`;
          return { value: o.key, label: `${name}, not saved yet (${plural(o.f.slabs.length, "slab")})`, name, take: () => o.f.slabs.map((s) => ({ ...s, key: ++seq })) };
        }),
    ];
    return (
      <GroupEditor
        key={d.key}
        draft={d}
        title={d.group ? `Edit ${d.group.name}` : `New country group${d.n > 1 ? ` ${d.n}` : ""}`}
        countries={countries}
        taken={new Map([...saved.flatMap((s) => s.countries.map((c) => [c, s.name] as const)), ...others.flatMap((o) => (o.f.restOfWorld ? [] : o.f.countries.map((c) => [c, o.f.name.trim() || o.group?.name || `New country group${o.n > 1 ? ` ${o.n}` : ""}`] as const)))])}
        lookup={lookup}
        rest={restSaved ? `“${restSaved.name}” is Rest of World` : restOpen ? `${restOpen.f.name.trim() ? `“${restOpen.f.name.trim()}”` : "Another open group"} is Rest of World` : undefined}
        sources={sources}
        busy={savingAll}
        onChange={(change) => patch(d.key, (x) => ({ f: change(x.f) }))}
        onSave={() => save(d)}
        onCancel={() => close(d.key)}
        onFold={() => patch(d.key, (x) => ({ folded: !x.folded }))}
        deleting={!!d.group && removing === d.group.id}
        onDelete={g && (() => del(g))}
        term={term}
      />
    );
  };
  return (
    <section className={card}>
      <div className="flex flex-col gap-0.5">
        <h2 className={h2}>Country groups &amp; rates</h2>
        <p className="text-[14px] text-nav">
          Each group has its countries (or Rest of World: every country not in another group), its {termIn(formulaMode)} (₹ per chargeable kg, at least the minimum; empty for none) and its freight prices by weight (₹, before the {termIn(formulaMode)}, FSC and GST). The calculator prices a destination from its country&apos;s group. Several groups can be open at once: save each, or all together.
        </p>
      </div>
      {groups.length === 0 && open.length === 0 && <EmptyState>No country groups yet: the calculator doesn&apos;t use this card until it has one.</EmptyState>}
      {groups.map((g) => {
        const d = open.find((x) => x.key === g.id);
        return d ? editor(d) : <GroupRow key={g.id} group={g} term={term} onEdit={() => edit(g)} onDelete={() => del(g)} deleting={removing === g.id} />;
      })}
      {open.filter((d) => !d.group).map(editor)}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <button suppressHydrationWarning type="button" disabled={savingAll} onClick={() => edit()} className="w-fit cursor-pointer text-[14px] font-semibold text-link disabled:cursor-not-allowed disabled:opacity-50">
          + Add country group
        </button>
        {open.length > 1 && (
          <button suppressHydrationWarning type="button" onClick={saveAll} disabled={savingAll || open.some((d) => d.saving)} className={primary}>
            {savingAll && <Spinner />}
            Save all {open.length} groups
          </button>
        )}
      </div>
    </section>
  );
}

/** A saved group, folded: its name, countries, surcharge and number of slabs; unfolded, its countries and prices. Edit and Delete on the right. */
function GroupRow({ group: g, term, onEdit, onDelete, deleting }: { group: CountryGroup; term: string; onEdit: () => void; onDelete: () => void; deleting: boolean }) {
  return (
    <div className="relative rounded-[12px] border border-stroke2">
      <details className="group">
        <summary className="flex cursor-pointer list-none items-center gap-3 rounded-[12px] py-2.5 pr-32 pl-3 hover:bg-bg5 focus-visible:outline-2 focus-visible:outline-focus [&::-webkit-details-marker]:hidden">
          <Icon name="arrow-right" size={16} className="shrink-0 text-nav transition-transform group-open:rotate-90" />
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="truncate text-[14px] font-semibold text-black">{g.name}</span>
            <span className="truncate text-[13px] text-nav">
              {whereText(g)} · {surchargeText(g, term)} · {plural(g.slabs.length, "slab")}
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
      <div className="absolute top-3.5 right-3 flex items-center gap-1.5">
        <button suppressHydrationWarning type="button" aria-label={`Edit ${g.name}`} onClick={onEdit} className={`${secondary} h-8! px-3!`}>
          Edit
        </button>
        <IconButton icon="delete" label={`Delete ${g.name}`} onClick={onDelete} disabled={deleting} />
      </div>
    </div>
  );
}

/** An open group (new, or a saved one being edited): saved as a whole (its name, countries, surcharge and slabs together).
 *  The arrow folds it to one summary line and back; Save and Cancel stay. */
function GroupEditor({
  draft,
  title,
  countries,
  taken,
  lookup,
  rest,
  sources,
  busy,
  onChange,
  onSave,
  onCancel,
  onFold,
  onDelete,
  deleting,
  term,
}: {
  draft: Draft;
  title: string;
  countries: string[];
  /** The countries in another group (saved or open) → that group's name. */
  taken: Map<string, string>;
  /** GET /settings/countries/lookup: what typed or pasted text names. */
  lookup: Readonly<Record<string, string[]>>;
  rest?: string;
  sources: Source[];
  busy: boolean;
  onChange: (change: (f: GroupForm) => GroupForm) => void;
  onSave: () => void;
  onCancel: () => void;
  onFold: () => void;
  onDelete?: () => void;
  deleting: boolean;
  /** What the card's surcharge is called: DS, ESS or Surcharge. */
  term: string;
}) {
  const { f, errors, saving, folded } = draft;
  const [search, setSearch] = useState("");
  const [copied, setCopied] = useState<string | null>(null);
  const [added, setAdded] = useState<string | null>(null);
  const filledFrom = useRef(f.name);
  const presetsId = useId();
  const set = (change: Partial<GroupForm>) => onChange((x) => ({ ...x, ...change }));
  const setSlab = (key: number, change: Partial<SlabForm>) => onChange((x) => ({ ...x, slabs: x.slabs.map((s) => (s.key === key ? { ...s, ...change } : s)) }));
  /** Adds the free countries a text names (not here yet, not in another group) and says what was done. quiet: a group
   *  name, whose other words ("Zone A") aren't countries. */
  const addFrom = (text: string, how: string, quiet = false) => {
    const { found, unknown } = countriesIn(text, lookup);
    const free = found.filter((c) => !f.countries.includes(c) && !taken.has(c));
    const busy = found.filter((c) => taken.has(c));
    if (free.length) set({ countries: [...f.countries, ...free] });
    const said = [
      free.length ? `${how}: added ${free.join(", ")}.` : "",
      busy.length ? `Already in another group: ${busy.map((c) => `${c} (${taken.get(c)})`).join(", ")}.` : "",
      !quiet && unknown.length ? `Not a country: ${unknown.map((u) => `“${u}”`).join(", ")}.` : "",
    ]
      .filter(Boolean)
      .join(" ");
    if (said || !quiet) setAdded(said || `${how}: nothing new to add.`);
  };
  /** A group name that names countries ("UAE, KSA, Oman", "Europe / UK", "Israel") selects them, once per name. */
  const fillFromName = (name: string) => {
    if (name === filledFrom.current || f.restOfWorld) return;
    filledFrom.current = name;
    addFrom(name, "From the group name", true);
  };
  const typed = search.trim().toLowerCase();
  // Named by an alias or code ("KSA", "ARE", "GCC") first, then the names holding the text; another group's countries are
  // shown greyed out with its name, not hidden
  const named = typed ? countriesIn(search, lookup).found : [];
  const options = [...named, ...countries.filter((c) => !named.includes(c) && c.toLowerCase().includes(typed))]
    .filter((c) => !f.countries.includes(c))
    .map((c) => (taken.has(c) ? { value: c, label: `${c} (Already in ${taken.get(c)})`, disabled: true } : c));
  const bad = (k: string) => !!errors[k] || undefined;
  const slabMessages = Object.entries(errors).flatMap(([k, m]) => {
    if (k === "slabs") return [m];
    const at = /^slabs\.(\d+)\./.exec(k);
    return at ? [`Slab ${Number(at[1]) + 1}: ${m}`] : [];
  });

  const kgInput = "w-[84px]! px-2.5!";
  const none = <span className="px-2.5 text-nav/60">–</span>;
  return (
    <div role="group" aria-label={title} className="flex flex-col gap-4 rounded-[12px] border-2 border-button/50 p-3 sm:p-4">
      <div className="flex items-center gap-3">
        <IconButton icon="arrow-right" label={`${folded ? "Expand" : "Collapse"} ${title}`} expanded={!folded} iconClass={`transition-transform ${folded ? "" : "rotate-90"}`} onClick={onFold} />
        <div className="flex min-w-0 flex-col">
          <h3 className="text-[15px] font-semibold text-black">{title}</h3>
          {folded && <span className="truncate text-[13px] text-nav">{[f.name.trim() || "No name yet", whereText(f), surchargeText(f, term), plural(f.slabs.length, "slab")].join(" · ")}</span>}
        </div>
      </div>
      {!folded && (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-[minmax(0,1fr)_170px_170px]">
            <Field label="Group name" error={errors.name} required>
              <TextInput
                value={f.name}
                onChange={(e) => {
                  set({ name: e.target.value });
                  if (PRESETS.includes(e.target.value)) fillFromName(e.target.value);
                }}
                onBlur={(e) => fillFromName(e.target.value)}
                list={presetsId}
                placeholder="e.g. Europe / UK, Zone A"
                aria-invalid={bad("name")}
              />
              <datalist id={presetsId}>
                {PRESETS.map((p) => (
                  <option key={p} value={p} />
                ))}
              </datalist>
            </Field>
            <Field label={`${term} ₹/kg`} error={errors.perKg}>
              <TextInput value={f.perKg} onChange={(e) => set({ perKg: e.target.value })} inputMode="decimal" placeholder="0" aria-invalid={bad("perKg")} />
            </Field>
            <Field label={term === "Surcharge" ? "Minimum ₹" : `${term} Minimum ₹`} error={errors.minCharge}>
              <TextInput value={f.minCharge} onChange={(e) => set({ minCharge: e.target.value })} inputMode="decimal" placeholder="0" aria-invalid={bad("minCharge")} />
            </Field>
          </div>

          <div className="flex flex-col gap-[6px]">
            <span className={FIELD_LABEL}>
              Countries
              <RequiredMark />
            </span>
            <div className="flex flex-wrap items-center gap-1.5">
              <label className={`mr-2 flex items-center gap-2 text-[14px] text-black ${rest ? "cursor-not-allowed opacity-60" : "cursor-pointer"}`} title={rest}>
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
                    <SelectField
                      value=""
                      options={options}
                      onChange={(c) => set({ countries: [...f.countries, c] })}
                      placeholder="+ Add a country"
                      search={search}
                      onSearch={(q) => {
                        if (!isList(q)) return setSearch(q);
                        addFrom(q, "From the list");
                        setSearch("");
                      }}
                      invalid={bad("countries")}
                    />
                  </div>
                </>
              )}
            </div>
            {!f.restOfWorld && (
              <span className="text-[13px] text-nav">
                Type or paste several at once, with commas between them: names, codes (AE or ARE), UK, UAE, KSA, USA, GCC or Europe. A country already in another group (saved or open) is greyed out with that group&apos;s name: each country is in one group.
              </span>
            )}
            {!f.restOfWorld && added && <span className="text-[13px] text-black">{added}</span>}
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
                <div className="w-[340px] max-w-full">
                  <SelectField
                    value=""
                    options={sources.map(({ value, label }) => ({ value, label }))}
                    onChange={(v) => {
                      const from = sources.find((o) => o.value === v);
                      if (!from) return;
                      set({ slabs: from.take() });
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
        </>
      )}
      <div className="flex flex-wrap items-center justify-between gap-2">
        {onDelete ? (
          <button
            suppressHydrationWarning
            type="button"
            onClick={onDelete}
            disabled={deleting || busy}
            className="flex h-10 cursor-pointer items-center gap-2 rounded-[12px] border border-danger/50 px-4 text-[14px] font-medium text-danger transition-colors hover:bg-danger/5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus disabled:cursor-wait disabled:opacity-60"
          >
            {deleting && <Spinner />}
            Delete group
          </button>
        ) : (
          <span />
        )}
        <div className="flex flex-wrap gap-2">
          <button suppressHydrationWarning type="button" onClick={onCancel} disabled={busy} className={secondary}>
            Cancel
          </button>
          <button suppressHydrationWarning type="button" onClick={onSave} disabled={saving || busy} className={primary}>
            {saving && <Spinner />}
            Save group
          </button>
        </div>
      </div>
    </div>
  );
}
