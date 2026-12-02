// Operations → Internal Transfers: parcels moved between the branches (API: /operations/transfers).
import type { StatusTone } from "@/lib/status";

export type Branch = "kochi" | "kozhikode";
/** A user's branch (Users → edit): one branch, "all" (both), or null (neither). */
export type BranchAccess = Branch | "all";
export const BRANCHES: { value: Branch; label: string }[] = [
  { value: "kochi", label: "Kochi" },
  { value: "kozhikode", label: "Kozhikode" },
];
export const BRANCH_LABEL: Record<BranchAccess, string> = { kochi: "Kochi", kozhikode: "Kozhikode", all: "All branches" };
/** The branch a transfer from `b` goes to. */
export const otherBranch = (b: Branch): Branch => (b === "kochi" ? "kozhikode" : "kochi");
/** The branches someone works at. */
export const branchesOf = (b: BranchAccess | null | undefined): Branch[] => (b === "all" ? ["kochi", "kozhikode"] : b ? [b] : []);

export type TransferStatus = "in_transit" | "accepted" | "rejected";
export const STATUS: Record<TransferStatus, { label: string; tone: StatusTone }> = {
  in_transit: { label: "In Transit", tone: "amber" },
  accepted: { label: "Accepted", tone: "green" },
  rejected: { label: "Rejected / Discrepancy", tone: "red" },
};
export const CARRIERS = ["Internal Fleet", "Co-Courier", "Air Cargo", "Surface"];

export type ShipmentRef = { id: string; awb: string | null; customerName: string | null; destination: string | null };
export type Transfer = {
  id: string;
  code: string; // TRF-0001
  fromBranch: Branch;
  toBranch: Branch;
  transferDate: string;
  expectedDelivery: string | null; // YYYY-MM-DD
  carrier: string | null;
  reference: string | null; // AWB / docket / vehicle no.
  description: string | null;
  quantity: number;
  weightKg: number;
  dimensions: { length: number; width: number; height: number; unit: "cm" | "inch" } | null;
  remarks: string | null;
  status: TransferStatus;
  receivedQuantity: number | null;
  receiptNote: string | null;
  createdBy: { id: string; name: string };
  createdAt: string;
  assignedTo: { id: string; name: string } | null; // who at the destination should receive it (null: anyone there)
  receivedBy: { id: string; name: string } | null;
  receivedAt: string | null;
  shipments: ShipmentRef[];
  canAccept: boolean; // the reader may accept / reject it now
};

export const route = (t: Pick<Transfer, "fromBranch" | "toBranch">) => `${BRANCH_LABEL[t.fromBranch]} → ${BRANCH_LABEL[t.toBranch]}`;
export const boxes = (n: number) => `${n} ${n === 1 ? "box" : "boxes"}`;
export const shipmentLabel = (s: ShipmentRef) => [s.awb ?? "No AWB", s.customerName, s.destination].filter(Boolean).join(" · ");
export const dimensionsText = (d: Transfer["dimensions"]) => d && `${d.length} × ${d.width} × ${d.height} ${d.unit === "inch" ? "in" : "cm"}`;
