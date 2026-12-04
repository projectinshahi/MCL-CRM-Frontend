// Role permissions as a tree: module → menu entry → action, over the API's flat permission catalogue (no new
// permissions: every leaf is an existing code). Modules and their entries come from lib/modules.ts, so the tree is
// the navigation people see. Only Internal Transfers has separate actions today; every other entry is one permission
// that covers its whole page (listed in `includes`, so an admin knows what they are granting).
import type { Module } from "./modules";

export type Action = { code: string; label: string };
/** A selectable entry. `codes`: everything it grants. `view`: the code that opens it (actions need it). */
export type Entry = { key: string; label: string; codes: string[]; view: string; actions?: Action[]; includes?: string };
export type Group = { key: string; name: string; entries: Entry[]; note?: string };

const ACTIONS: Record<string, Action[]> = {
  transfers: [
    { code: "transfers", label: "View" },
    { code: "transfers_create", label: "Create / Dispatch" },
    { code: "transfers_accept", label: "Accept / Reject" },
  ],
};
// What each page permission covers (all of it: these features have no separate permissions)
const INCLUDES: Record<string, string> = {
  dashboard: "Dashboard figures and their reports",
  leads: "Leads list, pipeline, details; add, edit, delete, assign, convert; export",
  customers: "Customers list and details; edit, delete, activities, files; export",
  follow_ups: "Follow-ups list; add, edit, complete, delete; history, export",
  calculator: "Rate quotes",
  settings: "Lead sources, lead statuses, services; Courier Rate Management (rate cards, couriers, weights, Excel upload)",
  operations: "Shipments list and details; edit; Excel import; export",
  users: "Users and roles (the Role tab): add, edit, delete",
};
const ALL_RECORDS: Entry = { key: "all_records", label: "All Records", codes: ["all_records"], view: "all_records", includes: "See every user's leads, customers and follow-ups, not only their own" };
const GENERAL: Group = {
  key: "general",
  name: "General",
  entries: [
    { key: "modules", label: "All Modules page", codes: ["modules"], view: "modules", includes: "The module chooser shown after sign-in" },
    { key: "notifications", label: "Notifications", codes: ["notifications"], view: "notifications", includes: "The bell and the Notifications page" },
  ],
};

/** The tree for the modules (lib/modules.ts MODULES) and the API's permission catalogue: every code once; unknown ones under "Other". */
export function permissionTree(modules: Module[], catalogue: { code: string; label: string }[]): Group[] {
  const known = new Set(catalogue.map((p) => p.code));
  const keep = (e: Entry): Entry | null => {
    const codes = e.codes.filter((c) => known.has(c));
    return codes.length ? { ...e, codes, actions: e.actions?.filter((a) => known.has(a.code)) } : null;
  };
  const groups: Group[] = modules.map((m) => {
    const entries = m.pages.map((p): Entry => {
      const actions = ACTIONS[p.perm];
      return { key: p.perm, label: p.label, codes: actions ? actions.map((a) => a.code) : [p.perm], view: p.perm, actions, includes: INCLUDES[p.perm] };
    });
    if (m.key === "sales") entries.push(ALL_RECORDS);
    return { key: m.key, name: m.name, entries: entries.map(keep).filter((e): e is Entry => !!e), note: m.pages.length ? undefined : "No pages yet: nothing to assign" };
  });
  groups.push({ ...GENERAL, entries: GENERAL.entries.map(keep).filter((e): e is Entry => !!e) });
  const placed = new Set(groups.flatMap((g) => g.entries.flatMap((e) => e.codes)));
  const other = catalogue.filter((p) => !placed.has(p.code));
  if (other.length) groups.push({ key: "other", name: "Other", entries: other.map((p) => ({ key: p.code, label: p.label, codes: [p.code], view: p.code })) });
  return groups;
}

export const codesOf = (g: Group) => g.entries.flatMap((e) => e.codes);
export type Check = "all" | "some" | "none";
/** How much of `codes` is selected: drives a checkbox's checked / partial (indeterminate) / empty look. */
export function check(codes: string[], selected: string[]): Check {
  const n = codes.filter((c) => selected.includes(c)).length;
  return n === 0 ? "none" : n === codes.length ? "all" : "some";
}

/** Grant or remove a whole module or entry (or everything): other permissions are left as they are. */
export function setCodes(selected: string[], codes: string[], on: boolean): string[] {
  return on ? [...new Set([...selected, ...codes])] : selected.filter((c) => !codes.includes(c));
}

/**
 * One action of an entry. An action other than View also needs View (it opens the page) and selects it — never the
 * reverse: View alone grants no other action. Removing View removes the entry's actions, which can't be used without it.
 */
export function setAction(selected: string[], entry: Entry, code: string, on: boolean): string[] {
  if (on) return setCodes(selected, code === entry.view ? [code] : [code, entry.view], true);
  return setCodes(selected, code === entry.view ? entry.codes : [code], false);
}
