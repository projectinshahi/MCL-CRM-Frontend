import Link from "next/link";
import type { ReactNode } from "react";
import { SkeletonLines } from "@/components/skeletons";

// The report building blocks shared by Dashboard → report (app/reports) and Leads → Monthly Reports.
export const reportLink = "hover:text-link hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus";

/** A figure at the top of a report (the same look as the dashboard's cards); `value` null = still loading. */
export function Figure({ label, value, caption }: { label: string; value: string | null; caption?: string }) {
  return (
    <div className="flex min-w-0 flex-col gap-1 rounded-[16px] border border-stroke2 bg-primary px-4 py-3.5">
      <p className="text-[13px] font-medium text-nav opacity-80">{label}</p>
      {value === null ? <SkeletonLines rows={1} /> : <p className="text-[24px] leading-7 font-bold text-black">{value}</p>}
      {caption && <p className="text-[12px] text-nav opacity-70">{caption}</p>}
    </div>
  );
}

export type Part = { key: string; label: ReactNode; count: number; note?: string; href?: string };
/** One breakdown (by stage, source, month…): each part's count and share, linking to that part alone where it can. */
export function Breakdown({ title, parts, total }: { title: string; parts: Part[] | null; total: number }) {
  return (
    <div className="flex min-w-0 flex-1 flex-col gap-3 rounded-[16px] border border-stroke2 bg-primary p-4">
      <p className="text-[16px] font-semibold tracking-[-0.32px] text-black">{title}</p>
      {!parts && <SkeletonLines rows={3} />}
      {parts?.length === 0 && <p className="text-[14px] text-nav">Nothing to break down.</p>}
      <ul className="flex flex-col gap-2.5">
        {parts?.map((p) => (
          <li key={p.key} className="flex flex-col gap-1">
            <div className="flex items-center justify-between gap-3 text-[14px] text-black">
              {p.href ? <Link href={p.href} className={`min-w-0 break-words ${reportLink}`}>{p.label}</Link> : <span className="min-w-0 break-words">{p.label}</span>}
              <span className="shrink-0 font-medium">
                {p.count} · {total ? Math.round((p.count / total) * 1000) / 10 : 0}%{p.note && <span className="ml-1 text-[13px] font-normal text-nav">{p.note}</span>}
              </span>
            </div>
            <div className="h-1.5 rounded-full bg-stroke2">
              <div className="h-full rounded-full bg-button" style={{ width: `${total ? (p.count / total) * 100 : 0}%` }} />
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
