// Run: npm test. Which modules a role sees, which module an address belongs to, and where sign-in lands.
import assert from "node:assert/strict";
import { test } from "node:test";
import { landing, moduleOf, MODULES, modulesFor, pageOf } from "./modules.ts";

const ADMIN = ["all_records", "calculator", "customers", "dashboard", "follow_ups", "leads", "modules", "notifications", "settings", "users"];
const BDE = ["dashboard", "leads", "follow_ups", "modules", "notifications"];
const OPS = ["users", "settings", "modules"];

test("a role sees only the modules it can open something in, each with only its own pages", () => {
  assert.deepEqual(MODULES.map((m) => [m.key, m.name, m.pages.length > 0]), [["sales", "Sales", true], ["operations", "Operations", true], ["bde", "Users Management", true], ["finance", "Finance", false]]);
  assert.equal(modulesFor(ADMIN)[0].pages.length, 6);
  const [sales, ...rest] = modulesFor(BDE);
  assert.deepEqual([sales.key, rest.length], ["sales", 0]); // no Users Management without "users"; Finance has no pages yet
  assert.deepEqual(sales.pages.map((p) => p.href), ["/", "/leads", "/follow-ups"]); // no Customers or Calculator
  assert.deepEqual(modulesFor(OPS).map((m) => [m.key, m.pages.map((p) => p.href)]), [["sales", ["/settings"]], ["bde", ["/users"]]]);
  assert.deepEqual(modulesFor(["modules"]), []);
});

test("Users Management: User Management (its Role tab included), by the users permission, no longer under Sales", () => {
  const users = MODULES.find((m) => m.key === "bde");
  assert.deepEqual(users.pages.map((p) => [p.label, p.href, p.perm]), [["User Management", "/users", "users"]]);
  assert.ok(MODULES.find((m) => m.key === "sales").pages.every((p) => !p.href.startsWith("/users")));
  assert.deepEqual(modulesFor(["users"]).map((m) => [m.name, m.pages.map((p) => p.label)]), [["Users Management", ["User Management"]]]);
  assert.deepEqual(modulesFor(["dashboard", "leads", "customers", "follow_ups", "calculator", "settings"]).map((m) => m.name), ["Sales"]); // Sales access alone: no Users Management
  assert.equal(pageOf("/users")?.label, "User Management");
  assert.equal(pageOf("/users/roles")?.label, "User Management"); // the Role tab: same page, same permission
  assert.equal(MODULES.filter((m) => m.pages.some((p) => p.href === "/users")).length, 1); // listed once
});

test("every address belongs to its module, sub-pages included; shared pages and Modules belong to none", () => {
  assert.equal(moduleOf("/")?.key, "sales");
  assert.equal(moduleOf("/leads/pipeline")?.key, "sales");
  assert.equal(moduleOf("/leads/0d1c")?.key, "sales");
  assert.equal(moduleOf("/users")?.key, "bde");
  assert.equal(moduleOf("/users/roles")?.key, "bde");
  assert.equal(moduleOf("/settings/lead-status")?.key, "sales");
  assert.equal(moduleOf("/operations/import")?.key, "operations");
  assert.equal(moduleOf("/notifications"), undefined);
  assert.equal(moduleOf("/modules"), undefined);
  assert.equal(moduleOf("/leadsx"), undefined); // a prefix is not a sub-page
});

test("sign-in lands on Modules, or the page first asked for if the role may open it — never another site", () => {
  assert.equal(landing(ADMIN), "/modules");
  assert.equal(landing(ADMIN, "/customers?status=active"), "/customers?status=active");
  assert.equal(landing(BDE, "/users"), "/modules"); // not allowed: Modules instead
  assert.equal(landing(ADMIN, "//evil.example/leads"), "/modules");
  assert.equal(landing(ADMIN, "https://evil.example"), "/modules");
  assert.equal(landing(ADMIN, "/\\evil.example"), "/modules");
  assert.equal(landing(["leads", "follow_ups"]), "/leads"); // no Modules page: the first page the role allows
  assert.equal(landing(["notifications"]), "/notifications");
});
