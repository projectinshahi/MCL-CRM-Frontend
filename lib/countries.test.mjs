// Run: npm test. The rate cards' country picker reads typed or pasted countries (2026-12-16); the lookup is a small
// stand-in for GET /settings/countries/lookup (keys folded like the API).
import assert from "node:assert/strict";
import { test } from "node:test";
import { countriesIn, foldCountry, isList } from "./countries.ts";

const lookup = {
  uae: ["United Arab Emirates"], ksa: ["Saudi Arabia"], oman: ["Oman"], bhr: ["Bahrain"], kw: ["Kuwait"],
  us: ["United States"], mx: ["Mexico"], canada: ["Canada"], au: ["Australia"], nz: ["New Zealand"], uk: ["United Kingdom"],
  "bosnia and herzegovina": ["Bosnia & Herzegovina"], "korea republic of": ["South Korea"], "sao tome and principe": ["São Tomé & Príncipe"],
  europe: ["France", "United Kingdom", "Kosovo"], gcc: ["United Arab Emirates", "Qatar"], ae: ["United Arab Emirates"],
  st: ["São Tomé & Príncipe"], "saint lucia": ["St. Lucia"],
};
const names = (text) => countriesIn(text, lookup);

test("folds like the API: accents, case, & / and, St. / Saint, punctuation", () => {
  assert.equal(foldCountry("São Tomé & Príncipe"), "sao tome and principe");
  assert.equal(foldCountry("St. Kitts & Nevis"), foldCountry("Saint Kitts and Nevis"));
  assert.equal(foldCountry("  U.A.E "), "uae");
});

test("a pasted list: names, aliases and codes at once; what isn't a country is told", () => {
  assert.deepEqual(names("UAE, KSA; oman\nBHR | kw\tAtlantis"), { found: ["United Arab Emirates", "Saudi Arabia", "Oman", "Bahrain", "Kuwait"], unknown: ["Atlantis"] });
  assert.equal(isList("UAE, KSA"), true);
  assert.equal(isList("Saudi"), false);
});

test("the sheets' group names", () => {
  assert.deepEqual(names("US, MX & Canada").found, ["United States", "Mexico", "Canada"]);
  assert.deepEqual(names("AU & NZ").found, ["Australia", "New Zealand"]);
  assert.deepEqual(names("Europe / UK").found, ["France", "United Kingdom", "Kosovo"]);
  assert.deepEqual(names("GCC - AE"), { found: ["United Arab Emirates", "Qatar"], unknown: [] });
  assert.deepEqual(names("Zone F · Europe"), { found: ["France", "United Kingdom", "Kosovo"], unknown: ["Zone F"] });
  assert.deepEqual(names("APAC (excl. AU & NZ)"), { found: [], unknown: ["APAC"] });
});

test("names that hold & or a comma stay whole", () => {
  assert.deepEqual(names("Bosnia & Herzegovina").found, ["Bosnia & Herzegovina"]);
  assert.deepEqual(names("Korea, Republic of").found, ["South Korea"]);
  assert.deepEqual(names("Sao Tome and Principe, MX").found, ["São Tomé & Príncipe", "Mexico"]);
});

test("codes are read as typed, never folded: ST is São Tomé & Príncipe, St. Lucia stays a name", () => {
  assert.deepEqual(names("ST, St. Lucia").found, ["São Tomé & Príncipe", "St. Lucia"]);
});
