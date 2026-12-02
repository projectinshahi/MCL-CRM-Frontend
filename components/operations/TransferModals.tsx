"use client";

import { useState } from "react";
import { Icon } from "@/components/Icon";
import { useToast } from "@/components/feedback";
import { DateField, Field, Modal, ModalActions, SelectField, TextArea, TextInput } from "@/components/ui";
import { api, fieldErrors, useApi, useDebounced } from "@/lib/api";
import { BRANCH_LABEL, BRANCHES, boxes, CARRIERS, otherBranch, route, shipmentLabel, type Branch, type ShipmentRef, type Transfer } from "@/lib/transfers";

const grid = "grid gap-4 sm:grid-cols-2";
const section = "border-b border-stroke2 pb-3 text-[16px] font-semibold tracking-[-0.32px] text-black";
/** "2026-12-02T14:05", local time: what <input type="datetime-local"> holds. */
const localNow = () => {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
};
const UNITS = [{ value: "cm", label: "cm" }, { value: "inch", label: "in" }];

/** Shipments to move with the transfer: search the shipments, pick any number; each can be removed again. */
function ShipmentPicker({ value, onChange, error }: { value: ShipmentRef[]; onChange: (v: ShipmentRef[]) => void; error?: string }) {
  const [search, setSearch] = useState("");
  const q = useDebounced(search.trim(), 250);
  const found = useApi<{ items: ShipmentRef[] }>("/operations/transfers/shipment-options", { q }, 0, { keep: true }).data?.items ?? [];
  const options = found.filter((s) => !value.some((v) => v.id === s.id)).map((s) => ({ value: s.id, label: shipmentLabel(s) }));
  return (
    <Field label="Linked Shipments / Orders (optional)" error={error}>
      <SelectField
        value=""
        options={options}
        display={value.length ? `${value.length} linked · add another…` : ""}
        placeholder="Search by AWB, forwarding no. or customer"
        onChange={(id) => {
          const s = found.find((x) => x.id === id);
          if (s) onChange([...value, s]);
          setSearch("");
        }}
        search={search}
        onSearch={setSearch}
        invalid={!!error}
      />
      {value.length > 0 && (
        <span className="flex flex-wrap gap-2">
          {value.map((s) => (
            <span key={s.id} className="flex items-center gap-1.5 rounded-[10px] border border-stroke2 bg-bg5 py-1 pr-1.5 pl-2.5 text-[13px] font-medium text-black">
              {shipmentLabel(s)}
              <button suppressHydrationWarning type="button" aria-label={`Remove ${s.awb ?? "shipment"}`} onClick={() => onChange(value.filter((x) => x.id !== s.id))} className="flex cursor-pointer rounded-full p-0.5 text-nav hover:bg-stroke2">
                <Icon name="close" size={14} />
              </button>
            </span>
          ))}
        </span>
      )}
    </Field>
  );
}

/**
 * Assign To: someone at the destination branch who can accept transfers (or anyone there). The list is the
 * destination's, so it changes with the branches; the caller resets the choice when they change.
 */
function AssignField({ branch, value, onChange, error }: { branch: Branch; value: string; onChange: (id: string) => void; error?: string }) {
  const people = useApi<{ items: { id: string; name: string; branch: string }[] }>("/operations/transfers/assignees", { branch });
  const anyone = `Anyone at ${BRANCH_LABEL[branch]}`;
  const options = [{ value: "", label: anyone }, ...(people.data?.items ?? []).map((u) => ({ value: u.id, label: u.branch === "all" ? `${u.name} (all branches)` : u.name }))];
  return (
    <Field label={`Assign To (at ${BRANCH_LABEL[branch]})`} error={error}>
      <SelectField
        value={value}
        options={options}
        display={people.data ? options.find((o) => o.value === value)?.label : value ? "Loading…" : anyone}
        onChange={onChange}
        invalid={!!error}
      />
      {people.data && !people.data.items.length && <span className="text-[12px] text-nav">Nobody at {BRANCH_LABEL[branch]} can accept transfers yet (Users → Branch, and Roles → Accept Transfers).</span>}
    </Field>
  );
}

type Draft = {
  from: Branch;
  assignedTo: string; // user id; "" = anyone at the destination
  transferDate: string;
  expectedDelivery: string;
  carrier: string;
  reference: string;
  shipments: ShipmentRef[];
  description: string;
  quantity: string;
  weight: string;
  length: string;
  width: string;
  height: string;
  unit: string;
  remarks: string;
};

/** Checks before sending; the API checks the same again (keys are its field names). */
function check(d: Draft) {
  const e: Record<string, string> = {};
  if (!/^[1-9]\d{0,5}$/.test(d.quantity.trim())) e.quantity = "Enter a whole number of 1 or more";
  if (!/^\d{1,7}(\.\d{1,3})?$/.test(d.weight.trim()) || !(Number(d.weight) > 0)) e.weightKg = "Enter a weight above 0 kg, with at most 3 decimals";
  const dims = { length: d.length, width: d.width, height: d.height };
  if (Object.values(dims).some((v) => v.trim()))
    for (const [k, v] of Object.entries(dims))
      if (!v.trim()) e[`dimensions.${k}`] = "Enter length, width and height, or none of them";
      else if (!/^\d{1,6}(\.\d{1,2})?$/.test(v.trim()) || !(Number(v) > 0)) e[`dimensions.${k}`] = "Enter a size above 0, with at most 2 decimals";
  if (!d.transferDate) e.transferDate = "Enter the date and time it was dispatched";
  else if (new Date(d.transferDate).getTime() > Date.now() + 5 * 60_000) e.transferDate = "The dispatch time can't be in the future";
  if (d.expectedDelivery && d.transferDate && d.expectedDelivery < d.transferDate.slice(0, 10)) e.expectedDelivery = "Can't be before the transfer date";
  return e;
}

/** Create Internal Transfer: from one of the user's branches to the other one. */
export function CreateTransferModal({ open, branches, onClose, onCreated }: { open: boolean; branches: Branch[]; onClose: () => void; onCreated: (t: Transfer) => void }) {
  const fresh = (): Draft => ({ from: branches[0] ?? "kochi", assignedTo: "", transferDate: localNow(), expectedDelivery: "", carrier: "", reference: "", shipments: [], description: "", quantity: "", weight: "", length: "", width: "", height: "", unit: "cm", remarks: "" });
  const [d, setD] = useState<Draft>(fresh);
  const [opened, setOpened] = useState(false);
  // A fresh form each time it opens
  if (open !== opened) {
    setOpened(open);
    if (open) setD(fresh());
  }
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const toast = useToast();
  const set = <K extends keyof Draft>(k: K) => (v: Draft[K]) => {
    setD((x) => ({ ...x, [k]: v }));
    setErrors((e) => ({ ...e, [k === "weight" ? "weightKg" : k === "assignedTo" ? "assignedToId" : ["length", "width", "height"].includes(k) ? `dimensions.${k}` : k]: "" }));
  };
  const to = otherBranch(d.from);

  const save = async () => {
    if (saving) return;
    const local = check(d);
    setErrors(local);
    if (Object.keys(local).length) return;
    setSaving(true);
    try {
      const t = await api<Transfer>("/operations/transfers", {
        method: "POST",
        body: {
          fromBranch: d.from,
          toBranch: to,
          assignedToId: d.assignedTo || null,
          transferDate: new Date(d.transferDate).toISOString(),
          expectedDelivery: d.expectedDelivery || null,
          carrier: d.carrier,
          reference: d.reference,
          shipmentIds: d.shipments.map((s) => s.id),
          description: d.description,
          quantity: d.quantity.trim(),
          weightKg: d.weight.trim(),
          dimensions: d.length.trim() ? { length: d.length.trim(), width: d.width.trim(), height: d.height.trim(), unit: d.unit } : null,
          remarks: d.remarks,
        },
      });
      toast.success(`Transfer ${t.code} dispatched`, `${route(t)}: ${BRANCH_LABEL[t.toBranch]} has been notified.`);
      onCreated(t);
    } catch (err) {
      setErrors(fieldErrors(err));
      toast.apiError(err, "Couldn't create the transfer");
    } finally {
      setSaving(false);
    }
  };

  const text = (k: keyof Draft, label: string, placeholder = "", required = false, errorKey: string = k) => (
    <Field label={label} error={errors[errorKey]} required={required}>
      <TextInput value={d[k] as string} onChange={(e) => set(k)(e.target.value as never)} placeholder={placeholder} aria-invalid={!!errors[errorKey]} aria-required={required || undefined} />
    </Field>
  );

  return (
    <Modal open={open} onClose={onClose} title="Create Internal Transfer" className="w-[640px]">
      <div className="flex flex-col gap-4">
        <div className={grid}>
          <Field label="From Warehouse / Branch" required error={errors.fromBranch}>
            <SelectField
              value={d.from}
              options={BRANCHES.filter((b) => branches.includes(b.value))}
              display={BRANCH_LABEL[d.from]}
              onChange={(v) => {
                // Another source means another destination, so another list of people to assign it to
                if (v !== d.from) set("assignedTo")("");
                set("from")(v as Branch);
              }}
            />
          </Field>
          {/* Always the other branch: picking From sets it */}
          <Field label="To Warehouse / Branch" required error={errors.toBranch}>
            <SelectField value={to} options={BRANCHES.filter((b) => b.value !== d.from)} display={BRANCH_LABEL[to]} onChange={() => {}} />
          </Field>
        </div>
        <AssignField branch={to} value={d.assignedTo} onChange={set("assignedTo")} error={errors.assignedToId} />
        <div className={grid}>
          <Field label="Transfer Date" required error={errors.transferDate}>
            <TextInput type="datetime-local" value={d.transferDate} max={localNow()} onChange={(e) => set("transferDate")(e.target.value)} aria-invalid={!!errors.transferDate} aria-required />
          </Field>
          <Field label="Expected Delivery Date" error={errors.expectedDelivery}>
            <DateField value={d.expectedDelivery} min={d.transferDate.slice(0, 10) || undefined} onChange={set("expectedDelivery")} invalid={!!errors.expectedDelivery} />
          </Field>
        </div>
        <div className={grid}>
          <Field label="Carrier / Transit Mode" error={errors.carrier}>
            <SelectField value={d.carrier} options={CARRIERS} onChange={set("carrier")} placeholder="eg, Internal Fleet" />
          </Field>
          {text("reference", "AWB / Docket / Vehicle No.", "eg, KL-07-AB-1234")}
        </div>
        <ShipmentPicker value={d.shipments} onChange={set("shipments")} error={errors.shipmentIds} />

        <h3 className={section}>Package Summary</h3>
        {text("description", "Item / Parcel Description", "eg, Documents and 3 cartons of samples")}
        <div className={grid}>
          {text("quantity", "Quantity (Boxes / Pieces)", "eg, 5", true)}
          {text("weight", "Total Weight (kg)", "eg, 12.5", true, "weightKg")}
        </div>
        <div className="grid gap-4 sm:grid-cols-4">
          {text("length", "Length", "eg, 40", false, "dimensions.length")}
          {text("width", "Width", "eg, 30", false, "dimensions.width")}
          {text("height", "Height", "eg, 20", false, "dimensions.height")}
          <Field label="Unit">
            <SelectField value={d.unit} options={UNITS} onChange={set("unit")} />
          </Field>
        </div>
        <Field label="Remarks / Handover Notes" error={errors.remarks}>
          <TextArea value={d.remarks} onChange={(e) => set("remarks")(e.target.value)} placeholder="eg, Handed to driver Suresh; 2 boxes fragile" />
        </Field>
      </div>
      <ModalActions onCancel={onClose} onDone={save} pending={saving} doneLabel="Dispatch Transfer" pendingLabel="Dispatching…" />
    </Modal>
  );
}

/** Accept Transfer (confirm what arrived) or Reject / Flag Discrepancy (with the reason): destination branch only. */
export function ReceiveTransferModal({ transfer: t, mode, onClose, onDone }: { transfer: Transfer | null; mode: "accept" | "reject"; onClose: () => void; onDone: (t: Transfer) => void }) {
  const [shown, setShown] = useState<string | null>(null);
  const [received, setReceived] = useState("");
  const [note, setNote] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const toast = useToast();
  const key = t ? `${t.id}:${mode}` : null;
  // A fresh form for each transfer it opens on
  if (key !== shown) {
    setShown(key);
    setReceived(t ? String(t.quantity) : "");
    setNote("");
    setErrors({});
  }
  const accept = mode === "accept";
  const noteKey = accept ? "note" : "reason";

  const save = async () => {
    if (!t || saving) return;
    const e: Record<string, string> = {};
    const qty = received.trim();
    if (qty && !/^\d{1,6}$/.test(qty)) e.receivedQuantity = "Enter the number of boxes received";
    else if (accept && qty && Number(qty) !== t.quantity && !note.trim()) e.note = `Say what was different: ${qty} of ${t.quantity} received`;
    if (!accept && !note.trim()) e.reason = "Say why it is rejected or what was wrong";
    setErrors(e);
    if (Object.keys(e).length) return;
    setSaving(true);
    try {
      const done = await api<Transfer>(`/operations/transfers/${t.id}/${mode}`, {
        method: "POST",
        body: { ...(qty && { receivedQuantity: qty }), [noteKey]: note.trim() || undefined },
      });
      toast.success(accept ? `${t.code} accepted` : `${t.code} rejected`, `${t.createdBy.name} and ${BRANCH_LABEL[t.fromBranch]} have been notified.`);
      onDone(done);
    } catch (err) {
      setErrors(fieldErrors(err));
      toast.apiError(err, accept ? "Couldn't accept the transfer" : "Couldn't reject the transfer");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open={!!t} onClose={onClose} title={accept ? "Accept Transfer" : "Reject / Flag Discrepancy"} className="w-[520px]">
      {t && (
        <div className="flex flex-col gap-4">
          <p className="rounded-[12px] bg-bg5 px-3.5 py-3 text-[14px] text-black">
            <span className="font-semibold">{t.code}</span> · {route(t)} · {boxes(t.quantity)}, {t.weightKg} kg · dispatched by {t.createdBy.name}
          </p>
          <Field label="Received Quantity (Boxes / Pieces)" error={errors.receivedQuantity}>
            <TextInput value={received} onChange={(e) => (setReceived(e.target.value), setErrors({}))} aria-invalid={!!errors.receivedQuantity} />
          </Field>
          <Field label={accept ? "Condition / Receiving Remarks" : "Reason"} required={!accept} error={errors[noteKey]}>
            <TextArea
              value={note}
              onChange={(e) => (setNote(e.target.value), setErrors({}))}
              placeholder={accept ? "eg, All boxes sealed and in good condition" : "eg, 2 boxes missing; 1 carton damaged"}
              aria-invalid={!!errors[noteKey]}
              aria-required={!accept || undefined}
            />
          </Field>
        </div>
      )}
      <ModalActions onCancel={onClose} onDone={save} pending={saving} doneLabel={accept ? "Accept Transfer" : "Reject Transfer"} pendingLabel="Saving…" />
    </Modal>
  );
}
