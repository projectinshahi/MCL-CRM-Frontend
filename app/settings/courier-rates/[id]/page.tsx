"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useState } from "react";
import { useRemove, useToast } from "@/components/feedback";
import { CardDetailsForm, CardDetailsView, cardBody, missing, NewCardDialog } from "@/components/rates/CardDetailsForm";
import { CountryGroups } from "@/components/rates/CountryGroups";
import { card, h2, primary, RatesFrame, secondary } from "@/components/rates/RatesFrame";
import { DetailSkeleton } from "@/components/skeletons";
import { LoadFailed, Spinner } from "@/components/ui";
import { api, dateTime, fieldErrors, useApi } from "@/lib/api";
import { label, RATE_TYPES, type CardFields, type RateCard, type RateCardDetail } from "@/lib/rates";

const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

// One rate card: its details (shown as saved; Edit details opens their form), then its country groups, each with its
// countries, surcharge and weight-slab prices, saved on its own; Duplicate starts a new card from this one.
export default function RateCardPage() {
  const { id } = useParams<{ id: string }>();
  const c = useApi<RateCardDetail>(`/rate-cards/${id}`);
  const [form, setForm] = useState<CardFields | null>(null); // the details while being edited
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [duplicating, setDuplicating] = useState(false);
  const toast = useToast();
  const router = useRouter();
  const { remove, removing } = useRemove(() => router.push("/settings/courier-rates"));
  const data = c.data;
  const save = async () => {
    if (!form || saving) return;
    const e = missing(form);
    if (Object.keys(e).length) return setErrors(e);
    setSaving(true);
    setErrors({});
    try {
      const saved = await api<RateCard>(`/rate-cards/${id}`, { method: "PATCH", body: cardBody(form) });
      toast.success("Rate card saved", saved.name);
      c.mutate((d) => ({ ...d, ...saved })); // shown as saved at once
      setForm(null);
    } catch (err) {
      setErrors(fieldErrors(err));
      toast.apiError(err, "Couldn't save the rate card");
    } finally {
      setSaving(false);
    }
  };

  return (
    <RatesFrame action={<Link href="/settings/courier-rates" className={secondary}>Back to rate cards</Link>}>
      {!data && !c.error && <DetailSkeleton />}
      {!data && c.error && <LoadFailed what="rate card" onRetry={c.reload} />}
      {data && (
        <>
          <section className={card}>
            <div className="flex flex-col gap-0.5">
              <h2 className={h2}>{data.name}</h2>
              <p className="text-[14px] text-nav">
                {label(RATE_TYPES, data.rateType)} · {plural(data.groups, "country group")} · {plural(data.prices, "price")} · by {data.createdBy.name}, {dateTime(data.createdAt)}
              </p>
            </div>
            {form ? <CardDetailsForm value={form} onChange={setForm} errors={errors} /> : <CardDetailsView value={data} />}
            <div className="flex flex-wrap justify-between gap-2">
              <button
                suppressHydrationWarning
                type="button"
                disabled={removing === id}
                onClick={() =>
                  remove(id, {
                    path: `/rate-cards/${id}`,
                    title: "Delete rate card?",
                    message: (
                      <>
                        <b className="text-black">{data.name}</b> and its {plural(data.groups, "country group")} with {plural(data.prices, "price")} will be deleted. The calculator stops using it at once.
                      </>
                    ),
                    confirmLabel: "Delete",
                    success: "Rate card deleted",
                    successDetail: data.name,
                    failTitle: "Couldn't delete the rate card",
                  })
                }
                className="flex h-10 cursor-pointer items-center gap-2 rounded-[12px] border border-danger/50 px-4 text-[14px] font-medium text-danger transition-colors hover:bg-danger/5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus disabled:cursor-wait disabled:opacity-60"
              >
                Delete rate card
              </button>
              {form ? (
                <div className="flex flex-wrap gap-2">
                  <button
                    suppressHydrationWarning
                    type="button"
                    onClick={() => {
                      setForm(null);
                      setErrors({});
                    }}
                    disabled={saving}
                    className={secondary}
                  >
                    Cancel
                  </button>
                  <button suppressHydrationWarning type="button" onClick={save} disabled={saving} className={primary}>
                    {saving && <Spinner />}
                    Save details
                  </button>
                </div>
              ) : (
                <div className="flex flex-wrap gap-2">
                  <button suppressHydrationWarning type="button" onClick={() => setDuplicating(true)} className={secondary}>
                    Duplicate
                  </button>
                  <button suppressHydrationWarning type="button" onClick={() => setForm(data)} className={primary}>
                    Edit details
                  </button>
                </div>
              )}
            </div>
          </section>

          {/* Named as the equation chosen (DS, ESS or Surcharge), as soon as it is picked */}
          <CountryGroups cardId={id} formulaMode={(form ?? data).formulaMode} groups={data.countryGroups} onSaved={c.reload} />
          {duplicating && <NewCardDialog initial={{ ...data, active: false }} copyFrom={{ id, name: data.name }} onClose={() => setDuplicating(false)} />}
        </>
      )}
    </RatesFrame>
  );
}
