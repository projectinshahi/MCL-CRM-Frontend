"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useState, type ReactNode } from "react";
import { Icon } from "@/components/Icon";
import { ReceiveTransferModal } from "@/components/operations/TransferModals";
import { DetailSkeleton } from "@/components/skeletons";
import { Badge, LoadFailed } from "@/components/ui";
import { dateTime, day, useApi } from "@/lib/api";
import { BRANCH_LABEL, boxes, dimensionsText, route, shipmentLabel, STATUS, type Transfer } from "@/lib/transfers";

const card = "flex min-w-0 flex-col gap-5 rounded-[16px] border border-stroke2 bg-primary p-5";
const title = "border-b border-stroke2 pb-4 text-[18px] font-semibold tracking-[-0.36px] text-black";
const btn = "flex h-10 shrink-0 cursor-pointer items-center gap-2 rounded-[12px] px-3.5 text-[14px] font-medium whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus";

/** A labelled value; anything not recorded says so. */
function Info({ label, children }: { label: string; children: ReactNode }) {
  const empty = children === null || children === undefined || children === "";
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <span className="text-[13px] font-medium text-nav opacity-80">{label}</span>
      <span className={`text-[15px] font-medium break-words ${empty ? "text-nav opacity-60" : "text-black"}`}>{empty ? "Not provided" : children}</span>
    </div>
  );
}

export default function TransferPage() {
  const { id } = useParams<{ id: string }>();
  const transfer = useApi<Transfer>(`/operations/transfers/${id}`);
  const [receiving, setReceiving] = useState<"accept" | "reject" | null>(null);
  const t = transfer.data;

  return (
    <div className="flex flex-col gap-4 p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link href="/operations/transfers" aria-label="Back to Internal Transfers" className={`${btn} border border-stroke2 bg-primary px-2.5 text-nav hover:bg-bg5`}>
          <Icon name="arrow-right" size={18} className="rotate-180" />
          Internal Transfers
        </Link>
        {t?.canAccept && (
          <div className="flex flex-wrap gap-2">
            <button suppressHydrationWarning type="button" onClick={() => setReceiving("reject")} className={`${btn} border border-stroke2 bg-primary text-danger hover:bg-bg5`}>
              Reject / Flag Discrepancy
            </button>
            <button suppressHydrationWarning type="button" onClick={() => setReceiving("accept")} className={`${btn} bg-button text-white hover:bg-secondary`}>
              <Icon name="mark" size={16} className="text-white" />
              Accept Transfer
            </button>
          </div>
        )}
      </div>

      {!t && !transfer.error && <DetailSkeleton />}
      {!t && transfer.error && (transfer.error.status === 404 ? <p className="py-8 text-center text-[14px] text-nav">This transfer doesn&apos;t exist.</p> : <LoadFailed what="transfer" onRetry={transfer.reload} />)}
      {t && (
        <div className="flex flex-col gap-4 xl:flex-row xl:items-start">
          <div className="flex min-w-0 flex-1 flex-col gap-4">
            <section className={card}>
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-stroke2 pb-4">
                <div className="flex min-w-0 flex-col gap-0.5">
                  <span className="text-[13px] font-semibold text-selected">{t.code}</span>
                  <h1 className="text-[20px] font-semibold tracking-[-0.4px] text-black sm:text-[22px]">{route(t)}</h1>
                </div>
                <Badge label={STATUS[t.status].label} tone={STATUS[t.status].tone} />
              </div>
              <div className="grid gap-4 sm:grid-cols-3 sm:gap-x-4">
                <Info label="From Warehouse">{BRANCH_LABEL[t.fromBranch]}</Info>
                <Info label="To Warehouse">{BRANCH_LABEL[t.toBranch]}</Info>
                <Info label="Assigned To">{t.assignedTo ? t.assignedTo.name : `Anyone at ${BRANCH_LABEL[t.toBranch]}`}</Info>
                <Info label="Transfer Date">{dateTime(t.transferDate)}</Info>
                <Info label="Expected Delivery">{t.expectedDelivery && day(t.expectedDelivery)}</Info>
                <Info label="Carrier / Transit Mode">{t.carrier}</Info>
                <Info label="AWB / Docket / Vehicle No.">{t.reference}</Info>
              </div>
              <Info label="Remarks / Handover Notes">{t.remarks}</Info>
            </section>

            <section className={card}>
              <h2 className={title}>Package Summary</h2>
              <div className="grid gap-4 sm:grid-cols-4 sm:gap-x-4">
                <Info label="Quantity">{boxes(t.quantity)}</Info>
                <Info label="Total Weight">{`${t.weightKg} kg`}</Info>
                <Info label="Dimensions (L × W × H)">{dimensionsText(t.dimensions)}</Info>
                <Info label="Description">{t.description}</Info>
              </div>
            </section>

            <section className={card}>
              <h2 className={title}>Linked Shipments ({t.shipments.length})</h2>
              {t.shipments.length ? (
                <ul className="flex flex-col gap-2">
                  {t.shipments.map((s) => (
                    <li key={s.id} className="rounded-[12px] bg-bg5 px-3.5 py-2.5 text-[14px] font-medium text-black">
                      {shipmentLabel(s)}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-[14px] text-nav opacity-70">No shipments are linked to this transfer.</p>
              )}
            </section>
          </div>

          <section className={`${card} xl:w-[340px] xl:shrink-0`}>
            <h2 className={title}>Audit Trail</h2>
            <Info label="Dispatched By">{t.createdBy.name}</Info>
            <Info label="Dispatched At">{dateTime(t.createdAt)}</Info>
            <Info label={t.status === "rejected" ? "Rejected By" : "Accepted / Received By"}>{t.receivedBy?.name}</Info>
            <Info label={t.status === "rejected" ? "Rejected At" : "Accepted At"}>{t.receivedAt && dateTime(t.receivedAt)}</Info>
            {t.status !== "in_transit" && (
              <>
                <Info label="Received Quantity">{t.receivedQuantity != null && `${t.receivedQuantity} of ${t.quantity}`}</Info>
                <Info label={t.status === "rejected" ? "Reason" : "Receiving Remarks"}>{t.receiptNote}</Info>
              </>
            )}
            {t.status === "in_transit" && <p className="text-[14px] text-nav">Waiting for {BRANCH_LABEL[t.toBranch]} to accept it.</p>}
          </section>
        </div>
      )}

      <ReceiveTransferModal
        transfer={receiving && t ? t : null}
        mode={receiving ?? "accept"}
        onClose={() => setReceiving(null)}
        onDone={(done) => {
          setReceiving(null);
          transfer.mutate(() => done);
        }}
      />
    </div>
  );
}
