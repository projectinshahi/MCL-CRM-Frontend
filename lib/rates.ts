// Courier rate management and the calculator, as MCL-CRM-Backend's /couriers, /rate-cards and /calculator endpoints
// send them. Weights and prices travel as exact decimal text.

export type Step = { upToKg: number | null; stepKg: number };
export type WeightRule = { id: string; useVolumetric: boolean; divisor: number | null; minChargeableKg: string | null; steps: Step[]; updatedAt: string };
// A courier as the rate cards name it (cards with one name share it): for its weight rule
export type Courier = { id: string; name: string; rateCards: string[]; weightRules: WeightRule[] };
// The rate types: each has its own rate cards
export type RateType = "b2b" | "dc" | "co_courier";
export const RATE_TYPES: { value: RateType; label: string }[] = [
  { value: "b2b", label: "B2B" },
  { value: "dc", label: "DC" },
  { value: "co_courier", label: "Co-Courier" },
];
// What a card's FSC is a percentage of; GST is always on the rate, surcharge and FSC together
export type FormulaMode = "rate_and_surcharge" | "rate_only";
export const FORMULAS: { value: FormulaMode; label: string; formula: string }[] = [
  { value: "rate_and_surcharge", label: "FSC on Rate + Surcharge", formula: "FSC = (Rate + Surcharge) × FSC %" },
  { value: "rate_only", label: "FSC on Rate only", formula: "FSC = Rate × FSC %" },
];
export const label = <T extends string>(list: { value: T; label: string }[], v: T) => list.find((x) => x.value === v)?.label ?? v;

// What is entered for a rate card (the courier is the one named like it)
export type CardFields = { name: string; rateType: RateType; fscPercent: string; gstPercent: string; formulaMode: FormulaMode; active: boolean };
export type RateCard = CardFields & {
  id: string;
  groups: number;
  prices: number;
  createdBy: { id: string; name: string };
  createdAt: string;
  updatedAt: string;
};
// A card's country group: its countries by name (Rest of World: none, every country not in another group), its surcharge
// (FedEx demand surcharge, Aramex ESS, a fixed ESS: ₹ per chargeable kg, at least the minimum; 0 for none) and its
// weight-slab freight prices
export type CountryGroup = { id: string; name: string; restOfWorld: boolean; countries: string[]; perKg: string; minCharge: string; slabs: SlabPrice[] };
export type RateCardDetail = RateCard & { countryGroups: CountryGroup[] };

// ---------- weight slabs ----------

export type Kind = "flat" | "per_kg" | "additional";
export type Slab = { kind: Kind; fromKg: string; toKg: string | null; unitKg: string | null };
export type SlabPrice = Slab & { price: string; label: string };

const LB = "0.45359237";
const kg = (s: string) => `${Number(s)} kg`;
/** A slab in words: "up to 0.5 kg", "per kg from 20 to 44 kg", "each further 0.5 kg above 2 kg". */
export function slabText(s: Slab | null | undefined): string {
  if (!s) return "can't be read";
  const per = s.unitKg === LB ? "per lb" : s.unitKg && Number(s.unitKg) !== 1 ? `per ${kg(s.unitKg)}` : "per kg";
  if (s.kind === "flat") return `up to ${kg(s.toKg ?? "0")}`;
  if (s.kind === "additional") return `each further ${kg(s.unitKg ?? "0")} above ${kg(s.fromKg)}`;
  // Per-lb prices read in pounds (stored in kg; shown only)
  const w = (v: string) => (s.unitKg === LB ? `${Math.round((Number(v) / Number(LB)) * 1e6) / 1e6} lb` : kg(v));
  if (s.toKg === null) return `${per}, ${w(s.fromKg)} and above`;
  if (s.toKg === s.fromKg) return `${per}, at ${w(s.fromKg)}`;
  return `${per}, ${w(s.fromKg)} to ${w(s.toKg)}`;
}

// ---------- the calculator ----------

export type CalcOptions = { cards: { id: string; name: string; rateType: RateType }[] };
// Everyone sees the price (rate + surcharge + FSC), GST and total; administrators also the breakdown
export type Quote = {
  card: { id: string; name: string };
  rateType: RateType;
  group: string; // the card's country group for the destination
  weight: { actualKg: string; volumetricKg: string | null; chargeableKg: string; notes: string[] };
  weightRule: { divisor: number | null; useVolumetric: boolean; minChargeableKg: string | null; steps: Step[] } | null;
  price: string;
  gstPercent: string;
  gst: string;
  total: string;
  breakdown?: { rate: string; surcharge: string; fscPercent: string; fsc: string; formulaMode: FormulaMode };
};
export type QuoteResult = { quotes: Quote[]; unmatched: { card: string; reason: string }[]; message: string | null };

/** ₹1,234.50, from exact decimal text. */
export const money = (amount: string) => `₹${Number(amount).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
