// Modules group the app's existing pages into workspaces (owner's decision, 20 Oct 2026: the Figma cards Sales, BDE
// and Finance; Finance shows as coming soon until it has pages; 3 Dec 2026: BDE renamed Users Management, holding User
// and Role Management, moved out of Sales). A page keeps its one URL: the module is worked out from the address, so
// direct links, refreshes and Back/Forward always show the right sidebar. Access stays per page permission, checked
// again by the API on every request: a module is only a way of grouping what a role may open.
import type { IconName } from "@/components/Icon";

export type NavPage = { label: string; icon: IconName; href: string; perm: string };
/** `access`: the line under the name on its Modules card (Figma text). No pages: not built yet. */
export type Module = { key: string; name: string; icon: IconName; access: string; pages: NavPage[] };

export const MODULES: Module[] = [
  {
    key: "sales",
    name: "Sales",
    icon: "shopping-bag",
    access: "Dashboard, Leads, Follow Ups",
    pages: [
      { label: "Dashboard", icon: "element-4", href: "/", perm: "dashboard" },
      { label: "Leads", icon: "chart", href: "/leads", perm: "leads" },
      { label: "Customers", icon: "profile-2user", href: "/customers", perm: "customers" },
      { label: "Follow-Ups", icon: "followups-nav", href: "/follow-ups", perm: "follow_ups" },
      { label: "Rate Calculator", icon: "calculator", href: "/calculator", perm: "calculator" },
      { label: "Settings", icon: "settings-nav", href: "/settings", perm: "settings" },
    ],
  },
  {
    key: "operations",
    name: "Operations",
    icon: "truck",
    access: "Shipments, Excel import, Internal Transfers",
    pages: [
      { label: "All Operations", icon: "truck", href: "/operations", perm: "operations" },
      // Its own permission: a role can have transfers without the shipments, or the other way round
      { label: "Internal Transfers", icon: "converted", href: "/operations/transfers", perm: "transfers" },
    ],
  },
  {
    // Was "BDE" (same key, so the module keeps its identity). Opened by the "users" permission, as under Sales: the API
    // guards /users, /roles and /permissions with it, and it also marks administrators. Role Management has no sidebar
    // entry of its own (owner's choice, 3 Dec 2026): it is the Role tab of User Management, /users/roles.
    key: "bde",
    name: "Users Management",
    icon: "profile-tick",
    access: "User Management, Role Management",
    pages: [{ label: "User Management", icon: "profile-tick", href: "/users", perm: "users" }],
  },
  { key: "finance", name: "Finance", icon: "bitcoin-card", access: "Dashboard, Leads, Follow Ups", pages: [] },
];

/** Pages that belong to no one module: in every workspace's sidebar. */
export const SHARED: NavPage[] = [{ label: "Notifications", icon: "notification-bing", href: "/notifications", perm: "notifications" }];
export const MODULES_PAGE: NavPage = { label: "All modules", icon: "colorfilter", href: "/modules", perm: "modules" };

/** Does `href` (a nav page) cover `pathname`? "/" only itself; others their sub-pages too (/leads/123). */
export const covers = (href: string, pathname: string) => (href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`));

export const can = (perms: readonly string[], page: NavPage) => perms.includes(page.perm);

/** Modules with at least one page the role may open, each with only those pages. */
export function modulesFor(perms: readonly string[]): Module[] {
  return MODULES.map((m) => ({ ...m, pages: m.pages.filter((p) => can(perms, p)) })).filter((m) => m.pages.length);
}

/** The module a page belongs to, or undefined (the Modules page, Notifications, unknown paths). */
export const moduleOf = (pathname: string) => MODULES.find((m) => m.pages.some((p) => covers(p.href, pathname)));

/** Every page the shell knows, for its "No access" check. */
export const ALL_PAGES: NavPage[] = [...MODULES.flatMap((m) => m.pages), ...SHARED, MODULES_PAGE];
/** The page an address belongs to: the most specific one (/operations/transfers/1 is Internal Transfers, not All Operations). */
export const pageOf = (pathname: string) =>
  ALL_PAGES.filter((p) => covers(p.href, pathname)).reduce<NavPage | undefined>((best, p) => (!best || p.href.length > best.href.length ? p : best), undefined);

/**
 * Where a user goes after signing in: the address they first asked for when it is one of this site's pages they may
 * open (never another site), else the Modules page, else the first page their role allows.
 */
export function landing(perms: readonly string[], next?: string | null): string {
  if (next && next.startsWith("/") && !next.startsWith("//") && !next.startsWith("/\\")) {
    const page = pageOf(next.split(/[?#]/)[0]!);
    if (page && can(perms, page)) return next;
  }
  if (can(perms, MODULES_PAGE)) return MODULES_PAGE.href;
  return modulesFor(perms)[0]?.pages[0]?.href ?? SHARED.find((p) => can(perms, p))?.href ?? MODULES_PAGE.href;
}
