import { readFileSync } from "node:fs";
import Papa from "papaparse";
import { describe, expect, it } from "vitest";
import { createSearch, type Company } from "../src/search";
import { damerauLevenshtein, oneEditApart } from "../src/search/matching";

const csv = readFileSync(new URL("../data/companies.csv", import.meta.url), "utf8");
const { data: companies, errors } = Papa.parse<Company>(csv, {
  header: true, skipEmptyLines: true,
});
const runSearch = createSearch(companies);
const search = (...args: Parameters<typeof runSearch>) => runSearch(...args).results;
const cin = "U16488TG1997PTC100685";
const twins = "Manthan Logistics Private Limited";

describe("nine acceptance scenarios", () => {
  it("finds an exact CIN regardless of case and formatting", () => {
    const hits = search("u16488-tg 1997ptc100685");
    expect(hits).toHaveLength(1);
    expect(hits[0].company.company_number).toBe(cin);
    expect(hits[0].match).toMatchObject({ field: "company_number", kind: "exact" });
  });

  it("recognizes misspellings including swapped letters", () => {
    for (const [query, expected] of [
      ["Manthn Logistics", "Manthan Logistics"],
      ["Manthan Logistcis", "Manthan Logistics"],
      ["Bluepek Infra", "Bluepeak Infra"],
      ["Kaveria Trading", "Kaveriya Trading"],
    ]) {
      const first = search(query)[0];
      expect(first.company.name, query).toContain(expected);
      expect(first.match?.kind).toBe("approximate");
    }
  });

  it("explains both former-name hits behind the exact current name", () => {
    const hits = search("Lotusfield Healthcare Pvt Ltd");
    expect(hits.map(hit => hit.company.name)).toEqual([
      "Lotusfield Healthcare Private Limited",
      "Tarangini Foods Private Limited",
      "Udayan Packaging Private Limited",
    ]);
    for (const hit of hits.slice(1)) {
      expect(hit.match?.field).toBe("old_name");
      expect(hit.match?.explanation).toContain("former name: Lotusfield Healthcare Pvt Ltd");
    }
  });

  it("preserves all five identical registrations and two near-twins", () => {
    const hits = search("Manthan Logistics");
    expect(hits).toHaveLength(7);
    expect(new Set(hits.map(hit => hit.company.company_number)).size).toBe(7);
    expect(hits.filter(hit => hit.company.name === twins)).toHaveLength(5);
    expect(search(twins).slice(0, 5).every(hit => hit.match?.kind === "exact")).toBe(true);
  });

  it("browses all records on blank input", () => {
    const hits = search("   ");
    expect(hits).toHaveLength(600);
    expect(hits.every(hit => hit.match === null)).toBe(true);
  });

  it("returns no matches for nonsense or punctuation", () => {
    for (const text of ["xyzqwerty999", "qwerty", "!!!"]) expect(search(text)).toEqual([]);
  });

  it("rejects very long input without truncating to a valid query", () => {
    expect(search(twins + "x".repeat(5000))).toEqual([]);
  });

  it("applies state and status together, including when browsing", () => {
    const filters = { state: "Telangana", status: "Active" };
    expect(search("Manthan Logistics", filters).map(hit => hit.company.company_number))
      .toEqual([cin, "U98736TG2000PTC157129"]);
    expect(search("", filters)).toHaveLength(companies.filter(c =>
      c.state === filters.state && c.status === filters.status).length);
  });

  it("restores all matches after clearing filters", () => {
    expect(search("Manthan Logistics", { status: "Strike Off" })).toEqual([]);
    expect(search("Manthan Logistics", {})).toHaveLength(7);
  });
});

describe("full dataset", () => {
  it("parses 600 distinct identifiers without CSV errors", () => {
    expect(errors).toEqual([]);
    expect(companies).toHaveLength(600);
    expect(new Set(companies.map(c => c.company_number)).size).toBe(600);
  });

  it("returns each of 600 CINs as a unique exact result", () => {
    for (const company of companies) {
      const hits = search(company.company_number);
      expect(hits, company.company_number).toHaveLength(1);
      expect(hits[0].company).toBe(company);
      expect(hits[0].match?.kind).toBe("exact");
    }
  });

  it("finds each of 90 former-name records by its own identity", () => {
    const renamed = companies.filter(c => c.old_name);
    expect(renamed).toHaveLength(90);
    for (const company of renamed) {
      const hit = search(company.old_name).find(h => h.company === company);
      expect(hit?.match, company.company_number).toMatchObject({
        field: "old_name", kind: "exact", value: company.old_name,
      });
    }
  });

  it("finds every current registration even for duplicate names", () => {
    for (const company of companies) {
      const hit = search(company.name).find(h => h.company === company);
      expect(hit?.match, company.company_number).toMatchObject({ field: "name", kind: "exact" });
    }
  });
});

describe("ranking and match boundaries", () => {
  it("normalizes punctuation, legal abbreviations and missing spaces", () => {
    expect(search("  MANTHAN   Logistics Pvt. Ltd. ")).toEqual(search(twins));
    expect(search("manthanlogistics")).toEqual(search("Manthan Logistics"));
    expect(search("Orchidale Electricals India Pvt Ltd")[0].match?.kind).toBe("exact");
  });

  it("prefers the closer business name before breaking ties by CIN", () => {
    for (const query of ["Bluepek Infra", "Bluepeak Infra"]) {
      expect(search(query)[0].company.name).toBe("Bluepeak Infra Private Limited");
    }
  });

  it("ranks exact former names above current prefixes, independently of CSV order", () => {
    const query = "Harbourly Electricals";
    const hits = search(query);
    expect(hits).toEqual(createSearch([...companies].reverse())(query).results);
    const renamed = companies.find(c => c.company_number === cin)!;
    const fixture = createSearch([{ ...renamed, old_name: query }, ...companies.filter(c => c !== renamed)]);
    const ranked = fixture(query).results;
    expect(ranked[0].match).toMatchObject({ field: "old_name", kind: "exact" });
    expect(ranked[1].match).toMatchObject({ field: "name", kind: "prefix" });
  });

  it("matches reordered words, substrings and a misspelled former name", () => {
    expect(search("Logistics Manthan")[0].match?.kind).toBe("words");
    expect(search("anthan")[0].match?.kind).toBe("partial");
    expect(search("Harbourly Electrcials").find(h => h.company.company_number === cin)?.match)
      .toMatchObject({ kind: "approximate", field: "old_name" });
  });

  it("labels uncertain CINs and never fuzzes short fragments", () => {
    for (const query of [cin.slice(0, -1) + "6", cin.slice(1), cin + "1", cin.replace("TG", "GT")]) {
      const hit = search(query)[0];
      expect(hit.company.company_number).toBe(cin);
      expect(hit.match).toMatchObject({ kind: "approximate", field: "company_number" });
      expect(hit.match?.explanation).toContain("Possible match");
    }
    expect(search("100685")[0].match?.kind).toBe("partial");
    expect(search("U16488")[0].match?.kind).toBe("prefix");
    expect(search(cin.slice(0, -2) + "99")).toEqual([]);
    expect(search("U16489").some(h => h.match?.kind === "approximate")).toBe(false);
  });

  it("requires exactly one insertion, deletion, substitution or adjacent swap", () => {
    for (const word of ["ac", "abbc", "axc", "bac"]) expect(oneEditApart("abc", word)).toBe(true);
    for (const word of ["abc", "cba", "a", "axy"]) expect(oneEditApart("abc", word)).toBe(false);
  });
});

describe("adversarial review", () => {
  const cases = [
    ["manthan logistics", 7, "U10578RJ2006PTC147813"],
    ["manthen logistiks", 7, "U10578RJ2006PTC147813"],
    ["harbourly trading", 2, "U23118KA1990PLC114796"],
    ["udayan healthcare", 5, "U36867UP2001PLC136990"],
    ["u16488tg1997ptc100685", 1, cin],
    ["100685", 1, cin],
    ["manthan logistics", 0, undefined, "Gujarat"],
    ["private limited", 0],
    ["xqzv", 0],
  ] as const;

  it("checks the nine requested counts and top identifiers", () => {
    for (const [query, count, first, state] of cases) {
      const hits = search(query, { state });
      expect(hits.length, query).toBe(count);
      expect(hits[0]?.company.company_number, query).toBe(first);
    }
    expect(search("harbourly trading")[1].match?.field).toBe("old_name");
  });

  it("allows two distinct misspelled words but not two edits in a seven-letter word", () => {
    const hits = search("manthen logistiks");
    expect(hits.map(h => h.company)).toEqual(search("manthan logistics").map(h => h.company));
    expect(hits.every(h => h.match?.kind === "approximate")).toBe(true);
    expect(search("manxxan logistics")).toEqual([]);
    expect(search("manthen manthen")).toEqual([]);
    expect(search("harbourlx tradinh").map(h => [h.company.company_number, h.match?.field]))
      .toEqual([["U23118KA1990PLC114796", "name"], ["U98736TG2000PTC157129", "old_name"]]);
  });

  it("suppresses legal suffixes alone, including abbreviations and typos", () => {
    for (const query of ["private limited", "limited", "private", "Pvt. Ltd.", "ltd",
      "privatelimited", "privte limited", "limted", "pvtltd"]) {
      expect(search(query).length, query).toBe(0);
    }
    expect(search(twins).filter(h => h.match?.kind === "exact")).toHaveLength(5);
  });

  it("keeps exact names ahead of a competing approximate CIN", () => {
    const typo = cin.slice(0, -1) + "6";
    // No names in the CSV contain digits, so simulate a collision.
    const mixed = createSearch([
      companies.find(c => c.company_number === cin)!,
      { ...companies[0], name: typo },
      { ...companies[1], old_name: typo },
    ]);
    expect(mixed(typo).results.map(h => [h.match?.field, h.match?.kind])).toEqual([
      ["name", "exact"], ["old_name", "exact"], ["company_number", "approximate"],
    ]);
    expect(mixed(cin).results[0].match?.kind).toBe("exact");
  });

  it("preserves every CIN within every duplicated registered name", () => {
    const groups = new Map<string, string[]>();
    for (const c of companies) {
      const ids = groups.get(c.name) ?? [];
      ids.push(c.company_number);
      groups.set(c.name, ids);
    }
    const duplicates = [...groups].filter(([, ids]) => ids.length > 1);
    expect(duplicates).toHaveLength(132);
    for (const [name, ids] of duplicates) {
      const found = search(name).filter(h => h.company.name === name);
      expect(found.map(h => h.company.company_number).sort()).toEqual(ids.sort());
    }
  });

  it("keeps scores, explanations and ordering across reversal and permutation", () => {
    const reversed = createSearch([...companies].reverse());
    // 137 is coprime to 600, so every row occurs once.
    const permuted = createSearch(companies.map((_, i) => companies[i * 137 % companies.length]));
    for (const [query, , , state] of cases) {
      const hits = runSearch(query, { state });
      expect(reversed(query, { state })).toEqual(hits);
      expect(permuted(query, { state })).toEqual(hits);
    }
  });
});

describe("status tie-breaks and response reasons", () => {
  it.each(["manthanlogistics", "logistics manthan"])("orders tied scores for %s", query => {
    const { results, reason } = runSearch(query);
    expect(reason).toBeNull();
    expect(results.map(h => h.company.company_number)).toEqual([
      "U10578RJ2006PTC147813", cin, "U41667KA1994PTC104110", "U98736TG2000PTC157129",
      "U10105KL2018PLC137675", "U36240MH2012PTC125756", "U42931RJ2008PTC175761",
    ]);
    expect(results.slice(0, 4).every(h => h.company.status === "Active")).toBe(true);
    expect(results[3].score).toBe(results[4].score);
  });

  it("keeps a higher-scoring struck-off registration ahead of an active former name", () => {
    const [first, second] = search("Lotusfield Healthcare Pvt Ltd");
    expect(first.company.status).toBe("Strike Off");
    expect(second.company.status).toBe("Active");
    expect(first.score).toBeGreaterThan(second.score);
  });

  it("distinguishes suppressed, overlength, unmatched and filtered searches", () => {
    expect(runSearch("Pvt. Ltd.")).toEqual({ results: [], reason: "too_broad" });
    expect(runSearch("x".repeat(257))).toEqual({ results: [], reason: "too_long" });
    for (const query of ["x".repeat(256), "!!!", "xqzv"]) {
      expect(runSearch(query)).toEqual({ results: [], reason: "no_match" });
    }
    expect(runSearch("manthan logistics", { state: "Gujarat" }))
      .toEqual({ results: [], reason: "no_match" });
    expect(runSearch("  ").reason).toBeNull();
  });
});

describe("search while typing", () => {
  it.each(["bluepek infa", "bluepek infr"])("finds all three Bluepeak Infra companies for %s", query => {
    const hits = search(query);
    expect(hits.map(hit => hit.company.name)).toEqual([
      "Bluepeak Infra Private Limited",
      "Bluepeak Infra India Private Limited",
      "Bluepeak Infra India Limited",
    ]);
    expect(hits.every(hit => hit.match?.kind === "approximate")).toBe(true);
  });

  it("keeps every keystroke nonempty and finds all seven registrations from manthen lo", () => {
    const text = "manthen logistiks";
    const expected = companies.filter(c => c.name.startsWith("Manthan Logistics"));
    expect(expected).toHaveLength(7);
    for (let length = 1; length <= text.length; length++) {
      const query = text.slice(0, length);
      const hits = search(query);
      expect(hits.length, query).toBeGreaterThan(0);
      if (query.startsWith("manthen lo")) {
        for (const company of expected) {
          expect(hits.find(h => h.company === company)?.match?.kind, query).toBe("approximate");
        }
      }
    }
  });

  it("allows an exact one-letter prefix but waits for five letters to correct it", () => {
    expect(search("manthen l").find(h => h.company.company_number === cin)?.match?.kind)
      .toBe("approximate");
    expect(search("manthen logx")).toEqual([]);
    for (const query of ["manthen logix", "manthen logsi", "manthen logst", "manthen loggi"]) {
      expect(search(query).find(h => h.company.company_number === cin)?.match?.kind, query)
        .toBe("approximate");
    }
    expect(search("manxxan l")).toEqual([]);
    expect(search("xqzv")).toEqual([]);
    expect(runSearch("private limited")).toEqual({ results: [], reason: "too_broad" });
  });

  it("ranks exact and literal prefix matches above corrected prefixes", () => {
    const fixture = createSearch(["Manthan Logistics", "Manthen Logis", "Manthen Logistics"]
      .map((name, i) => ({ ...companies[i], name, old_name: "" })));
    expect(fixture("manthen logis").results.map(h => h.match?.kind))
      .toEqual(["exact", "prefix", "approximate"]);
    expect(search("harbourlx tra").find(h => h.company.company_number === "U98736TG2000PTC157129")?.match)
      .toMatchObject({ field: "old_name", kind: "approximate" });
  });
});

describe("two edits in a complete word", () => {
  it("keeps only the seven literal Manthan Logistics prefixes for manthanlo", () => {
    const hits = search("manthanlo");
    expect(hits).toHaveLength(7);
    expect(hits.map(h => h.company)).toEqual(search("manthan logistics").map(h => h.company));
    expect(hits.every(h => h.match?.kind === "prefix")).toBe(true);
  });

  it("keeps one-edit hits and uses two-edit fallbacks when filters exclude the prefix", () => {
    const fixture = createSearch(["Healthcare India", "Helthcare", "Helthcre"].map((name, i) => ({
      ...companies[i], name, old_name: "", state: i === 0 ? "Delhi" : "Gujarat",
    })));
    expect(fixture("healthcare").results.map(h => h.company.name))
      .toEqual(["Healthcare India", "Helthcare"]);
    expect(fixture("healthcare", { state: "Gujarat" }).results.map(h => h.company.name))
      .toEqual(["Helthcare", "Helthcre"]);
  });

  it.each([
    ["udayan helthcre", "udayan healthcare", 5],
    ["manthan logistix", "manthan logistics", 7],
  ] as const)("finds the same registrations for %s as the correct spelling", (query, correct, count) => {
    const hits = search(query);
    expect(hits).toHaveLength(count);
    expect(hits.map(h => h.company)).toEqual(search(correct).map(h => h.company));
    expect(hits.every(h => h.match?.kind === "approximate")).toBe(true);
  });

  it("ranks manthan logistix below a one-edit complete word even when a shorter prefix is close", () => {
    const fixture = createSearch([
      { ...companies[0], name: "Manthan Logistics", old_name: "", status: "Active" },
      { ...companies[1], name: "Manthan Logistiz India", old_name: "", status: "Strike Off" },
    ]);
    const hits = fixture("manthan logistix").results;
    expect(hits[0].company.name).toBe("Manthan Logistiz India");
    expect(hits[0].score).toBeGreaterThan(hits[1].score);
  });

  it("supports adjacent swaps and overlapping edits in either direction", () => {
    for (const [a, b, distance] of [
      ["", "abc", 3], ["same", "same", 0], ["ab", "ba", 1],
      ["ca", "abc", 2], ["helthcre", "healthcare", 2], ["logistix", "logistics", 2],
    ] as const) {
      expect(damerauLevenshtein(a, b)).toBe(distance);
      expect(damerauLevenshtein(b, a)).toBe(distance);
    }
  });

  it("allows two edits earlier, but never against an unfinished prefix", () => {
    expect(search("helthcre udayan")).toHaveLength(5);
    expect(search("manxxan l")).toEqual([]);
    const fixture = createSearch([{ ...companies[0], name: "Udayan Healthcareplus", old_name: "" }]);
    expect(fixture("udayan helthcre").results).toEqual([]);
    expect(fixture("udayan helthcare").results[0].match?.kind).toBe("approximate");
    expect(search("udayan helthcrx")).toEqual([]);
  });
});
