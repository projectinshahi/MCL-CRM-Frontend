"use client";

import { MODULES } from "@/lib/modules";
import { check, codesOf, permissionTree, setAction, setCodes, type Check } from "@/lib/permissionTree";

// The Create New Role pills (Figma 1:7850; Ellipse 45 → "Property 1=Variant2" when on), grouped by module. A dot is
// filled when everything under it is granted, half-filled when some is (aria-pressed "mixed"), empty when none is.
const DOT: Record<Check, string> = {
  all: "bg-[#848bff]",
  some: "bg-[linear-gradient(90deg,#848bff_50%,rgb(66_66_66/0.2)_50%)] dark:bg-[linear-gradient(90deg,#848bff_50%,rgb(255_255_255/0.14)_50%)]",
  none: "bg-[rgb(66_66_66/0.2)] dark:bg-[rgb(255_255_255/0.14)]",
};

/** One permission pill; pressing a partial one grants everything under it. */
function Pill({ state, label, aria, title, onToggle, small = false }: { state: Check; label: string; aria?: string; title?: string; onToggle: (on: boolean) => void; small?: boolean }) {
  return (
    <button
      suppressHydrationWarning
      type="button"
      aria-pressed={state === "all" ? true : state === "some" ? "mixed" : false}
      aria-label={aria}
      title={title}
      onClick={() => onToggle(state !== "all")}
      className={`flex cursor-pointer items-center gap-2 rounded-full border border-stroke2 bg-[rgb(71_215_251/0.2)] py-1 pr-3.5 pl-1 font-medium whitespace-nowrap text-nav focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus ${small ? "text-[13px]" : "min-w-[150px] text-[14px]"}`}
    >
      <span className={`shrink-0 rounded-full border border-[#104b58] dark:border-stroke ${small ? "size-5" : "size-6"} ${DOT[state]}`} />
      {label}
    </button>
  );
}

const count = (codes: string[], selected: string[]) => `${codes.filter((c) => selected.includes(c)).length}/${codes.length}`;
const heading = "text-[12px] font-semibold tracking-[0.08em] text-muted uppercase";

/**
 * Role permissions as pills under each module (lib/permissionTree.ts): a module's "Select all" grants or removes all of
 * it, a page pill all of that page; Internal Transfers' actions sit under it. Hover a pill to see what it covers.
 */
export function PermissionTree({ catalogue, value, onChange }: { catalogue: { code: string; label: string }[]; value: string[]; onChange: (codes: string[]) => void }) {
  const groups = permissionTree(MODULES, catalogue);
  const all = groups.flatMap(codesOf);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Pill state={check(all, value)} label="Select all modules" onToggle={(on) => onChange(on ? all : [])} />
        <span className="text-[13px] text-nav">{count(all, value)} selected</span>
      </div>

      {groups.map((g) => {
        const codes = codesOf(g);
        return (
          <section key={g.key} aria-label={`${g.name} permissions`} className="flex flex-col gap-2.5 border-t border-stroke2 pt-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className={heading}>{g.name}</h4>
              {codes.length ? (
                <span className="flex items-center gap-2.5">
                  <span className="text-[13px] text-nav">{count(codes, value)}</span>
                  <Pill small state={check(codes, value)} label="Select all" aria={`All of ${g.name}`} onToggle={(on) => onChange(setCodes(value, codes, on))} />
                </span>
              ) : (
                <span className="text-[13px] text-nav opacity-70">{g.note}</span>
              )}
            </div>
            {codes.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {g.entries.map((e) =>
                  e.actions ? (
                    // An entry with its own actions takes a full row: its pill, then the actions under it
                    <div key={e.key} className="flex w-full flex-col items-start gap-2">
                      <Pill state={check(e.codes, value)} label={e.label} title={e.includes} onToggle={(on) => onChange(setCodes(value, e.codes, on))} />
                      <div className="flex flex-wrap gap-2 pl-8">
                        {e.actions.map((a) => (
                          <Pill key={a.code} small state={value.includes(a.code) ? "all" : "none"} label={a.label} aria={`${e.label}: ${a.label}`} onToggle={(on) => onChange(setAction(value, e, a.code, on))} />
                        ))}
                      </div>
                    </div>
                  ) : (
                    <Pill key={e.key} state={check(e.codes, value)} label={e.label} title={e.includes} onToggle={(on) => onChange(setCodes(value, e.codes, on))} />
                  ),
                )}
              </div>
            )}
          </section>
        );
      })}

      <p className="text-[13px] text-nav opacity-80">
        The pages a role can open come from these permissions. <b className="font-semibold">All Records</b> lets it see every user&apos;s leads, customers and
        follow-ups; without it, people see only their own. In Internal Transfers, Create and Accept also tick View (needed to open the page); View alone grants
        nothing else.
      </p>
    </div>
  );
}
