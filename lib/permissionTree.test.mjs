// Run: npm test. The Role permissions tree: every permission placed once, and what each box grants or removes.
import assert from "node:assert/strict";
import { test } from "node:test";
import { MODULES } from "./modules.ts";
import { check, codesOf, permissionTree, setAction, setCodes } from "./permissionTree.ts";

// The API's catalogue (GET /permissions), in its order
const CATALOGUE = [
  ["dashboard", "Dashboard"], ["leads", "Leads"], ["customers", "Customers"], ["follow_ups", "Follow Ups"], ["users", "Users"],
  ["notifications", "Notifications"], ["calculator", "Rate Calculator"], ["operations", "Operations"], ["transfers", "Internal Transfers"],
  ["transfers_create", "Create Transfers"], ["transfers_accept", "Accept Transfers"], ["modules", "Modules"], ["settings", "Settings"], ["all_records", "All Records"],
].map(([code, label]) => ({ code, label }));
const tree = permissionTree(MODULES, CATALOGUE);
const group = (key) => tree.find((g) => g.key === key);
const entry = (key) => tree.flatMap((g) => g.entries).find((e) => e.key === key);

test("every module is listed, in navigation order, and every permission appears exactly once", () => {
  assert.deepEqual(tree.map((g) => g.name), ["Sales", "Operations", "Users Management", "Finance", "General"]);
  assert.deepEqual(group("sales").entries.map((e) => e.label), ["Dashboard", "Leads", "Customers", "Follow-Ups", "Rate Calculator", "Settings", "All Records"]);
  assert.deepEqual(group("operations").entries.map((e) => e.label), ["All Operations", "Internal Transfers"]);
  assert.deepEqual(entry("transfers").actions.map((a) => [a.code, a.label]), [["transfers", "View"], ["transfers_create", "Create / Dispatch"], ["transfers_accept", "Accept / Reject"]]);
  assert.deepEqual(group("bde").entries.map((e) => [e.label, e.codes]), [["User Management", ["users"]]]);
  assert.deepEqual([group("finance").entries, group("finance").note], [[], "No pages yet: nothing to assign"]);
  const placed = tree.flatMap(codesOf);
  assert.deepEqual([...placed].sort(), CATALOGUE.map((p) => p.code).sort());
  assert.equal(new Set(placed).size, placed.length);
});

test("a permission the screen doesn't know yet is still offered, under Other", () => {
  const t = permissionTree(MODULES, [...CATALOGUE, { code: "invoices", label: "Invoices" }]);
  assert.deepEqual(t.at(-1).entries.map((e) => [e.label, e.codes]), [["Invoices", ["invoices"]]]);
});

test("module and entry boxes grant / remove exactly what is under them; parents show all / some / none", () => {
  let r = setCodes([], codesOf(group("operations")), true); // whole module
  assert.deepEqual(r, ["operations", "transfers", "transfers_create", "transfers_accept"]);
  assert.equal(check(codesOf(group("operations")), r), "all");
  r = setCodes(r, entry("transfers").codes, false); // one entry off: the rest of the module stays
  assert.deepEqual(r, ["operations"]);
  assert.equal(check(codesOf(group("operations")), r), "some");
  r = setCodes(["leads", "users"], codesOf(group("operations")), false); // removing a module leaves other modules alone
  assert.deepEqual(r, ["leads", "users"]);
  assert.equal(check(codesOf(group("operations")), r), "none");
  const all = tree.flatMap(codesOf); // Select all
  assert.equal(check(all, setCodes([], all, true)), "all");
  assert.deepEqual(setCodes(all, all, false), []);
});

test("actions: View alone grants nothing else; Create / Accept bring View; removing View removes them", () => {
  const t = entry("transfers");
  assert.deepEqual(setAction([], t, "transfers", true), ["transfers"]);
  assert.deepEqual(setAction([], t, "transfers_create", true), ["transfers_create", "transfers"]);
  assert.equal(check(t.codes, ["transfers_create", "transfers"]), "some");
  assert.deepEqual(setAction(["transfers", "transfers_create", "transfers_accept", "leads"], t, "transfers_accept", false), ["transfers", "transfers_create", "leads"]);
  assert.deepEqual(setAction(["transfers", "transfers_create", "leads"], t, "transfers", false), ["leads"]);
});
