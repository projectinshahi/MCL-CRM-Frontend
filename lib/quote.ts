// Rate Calculator → FedEx vs Aramex: the client's quote workbook, as MCL-CRM-Backend's /quote-book endpoints send it.
// Amounts are rupees (numbers, rounded to the paisa); percentages are percentages (30 = 30 %).

export type CustomerType = "co_courier" | "b2b" | "dc";
export const CUSTOMER_TYPES: { value: CustomerType; label: string }[] = [
  { value: "co_courier", label: "Co-Courier" },
  { value: "b2b", label: "B2B" },
  { value: "dc", label: "Direct Customer (DC)" },
];
export type ShipmentType = "envelope" | "pak" | "package";
export const SHIPMENT_TYPES: { value: ShipmentType; label: string }[] = [
  { value: "envelope", label: "Envelope" },
  { value: "pak", label: "Pak" },
  { value: "package", label: "Package" },
];

export type Version = { id: string; fileName: string; createdAt: string; createdBy: { id: string; name: string } };
export type BookCountry = { name: string; aramexOptions: string[]; aramexDefault: string | null };
export type Book = { version: Version | null; countries: BookCountry[]; gstPercent: number | null };

export type Carrier = { status: string; available: boolean; service: string | null; freight: number | null; surcharge: number | null; fsc: number | null; gst: number | null; total: number | null };
export type QuoteResult = {
  billableKg: number;
  fedex: Carrier & { zone: string | null; region: string; spotRate: boolean };
  aramex: Carrier;
  cheaper: "FedEx" | "Aramex" | "FedEx only" | "Aramex only" | "No rate available";
  difference: number | null;
  savingPercent: number | null;
  gstPercent: number;
  input: { customerType: CustomerType; customerTypeName: string; country: string; shipmentType: ShipmentType; weightKg: number; aramexOption: string | null };
  version: Version;
};

/** The weight charged for, as the workbook rounds it: up to the next 0.5 kg. */
export const billable = (kg: number) => (kg > 0 ? Math.ceil(kg * 2) / 2 : 0);
export const rupees = (n: number) => `₹${n.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export type QuoteSettings = {
  margins: { dc: number[]; co_courier: number[] };
  b2bDelta: number;
  fedexFsc: number;
  aramexFsc: number;
  gst: number;
  demandSurcharge: { region: string; perKg: number }[];
  minDemandSurcharge: number;
  essOverridePerKg: number | null;
};
export const SLAB_LABELS = ["Up to 3 kg", "3 – 6 kg", "6 – 11 kg", "11 kg +"];
export type VersionRow = Version & { fileSize: number; summary: { countries: number; fedexZones: number; aramexLines: number; aramexCountries: number }; inUse: boolean };
