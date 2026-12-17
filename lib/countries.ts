// Countries named in typed or pasted text (the rate cards' country picker, 2026-12-16), matched against the API's
// GET /settings/countries/lookup: folded name, courier alias ("UK", "UAE", "KSA", "USA"), ISO code ("AE", "ARE": its keys
// are lower case, not folded) or a sheet's region ("GCC", "Europe") → country name(s).

/** Folds a country name exactly like the API (MCL-CRM-Backend lib/countries.ts `fold`): accents, case, "&" / "and",
 *  "St." / "Saint" and punctuation aside. */
export const foldCountry = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/\bst\b\.?/g, "saint")
    .replace(/['’.]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

/** Text that holds a list: what is pasted or typed with separators is added at once. */
export const isList = (s: string) => /[,;/|\n\t]/.test(s);

/**
 * The countries a text names, in the order named, once each: a pasted list ("UAE, KSA; Oman"), a group name
 * ("US, MX & Canada", "Europe / UK", "GCC - AE, BH"), codes ("DE", "ARE"). It is split at , ; / | · tabs, new lines and
 * " - "; a piece that isn't a country is split again at "&" / "and" ("MX & Canada", while "Bosnia & Herzegovina" stays
 * whole); "(…)" is left out ("APAC (excl. AU & NZ)" names none). unknown: the pieces that name no country.
 */
export function countriesIn(text: string, lookup: Readonly<Record<string, string[]>>) {
  const found: string[] = [];
  const unknown: string[] = [];
  const take = (piece: string) => {
    const hit = lookup[foldCountry(piece)] ?? lookup[piece.trim().toLowerCase()];
    for (const name of hit ?? []) if (!found.includes(name)) found.push(name);
    return !!hit;
  };
  if (take(text)) return { found, unknown }; // one name, commas and all ("Korea, Republic of")
  for (const raw of text.replace(/\([^)]*\)/g, " ").split(/[,;/|·\n\t]|\s[-–]\s/)) {
    const piece = raw.trim();
    if (!piece || take(piece)) continue;
    const parts = piece.split(/\s*&\s*|\s+and\s+/i).map((p) => p.trim()).filter(Boolean);
    if (parts.length < 2) unknown.push(piece);
    else for (const part of parts) if (!take(part)) unknown.push(part);
  }
  return { found, unknown };
}
