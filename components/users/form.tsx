import type { ReactNode } from "react";
import { Icon } from "@/components/Icon";
import { FIELD_LABEL, FieldError, RequiredMark } from "@/components/ui";

// User / Role overlays (1:7919, 1:7950, 1:7850, 1:7806): dark 1px stroke, wider action buttons.
export const USER_MODAL = "border-[#1e2834]! dark:border-stroke2!";
export const WIDE_ACTIONS = "[&_button]:px-5";

export function UField({ label, gap = "gap-1.5", children, error, htmlFor, required = false }: { label: string; gap?: string; children: ReactNode; error?: string; htmlFor?: string; required?: boolean }) {
  const text = (
    <span className={FIELD_LABEL}>
      {label}
      {required && <RequiredMark />}
    </span>
  );
  return (
    <div className={`flex w-full min-w-0 flex-col ${gap}`}>
      {htmlFor ? (
        <>
          <label htmlFor={htmlFor} className="flex w-fit">
            {text}
          </label>
          {children}
        </>
      ) : (
        <label className="contents">
          {text}
          {children}
        </label>
      )}
      <FieldError message={error} />
    </div>
  );
}

export function FieldLabel({ children }: { children: ReactNode }) {
  return <p className={FIELD_LABEL}>{children}</p>;
}

// Permission chip (role cards, Edit Role)
export function Chip({ label, children }: { label: string; children?: ReactNode }) {
  return (
    <span className="relative shrink-0 rounded-full border border-stroke2 bg-[rgb(71_215_251/0.2)] px-3 py-1 text-[13px] font-medium whitespace-nowrap text-nav">
      {label}
      {children}
    </span>
  );
}

export const toggle = (list: string[], p: string) => (list.includes(p) ? list.filter((x) => x !== p) : [...list, p]);

// Role Name input with the designed caret (decorative: role names are typed)
export function CaretInput({ caret, children }: { caret: string; children: ReactNode }) {
  return (
    <div className="relative w-full">
      {children}
      <Icon name="caret-down" size={20} className={`pointer-events-none absolute top-1/2 -translate-y-1/2 ${caret}`} />
    </div>
  );
}
