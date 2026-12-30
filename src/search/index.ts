import { isLegalSuffixOnly, matchName, matchNumber, matchesCore, prepareName } from "./matching";

export interface Company {
  company_number: string;
  name: string;
  old_name: string;
  state: string;
  status: string;
  incorporated: string;
  paid_up_capital_inr: string;
}

type Field = "company_number" | "name" | "old_name";
type Tier = NonNullable<ReturnType<typeof matchName>>;
type Kind = Exclude<Tier, "twoEdit">;
type Filters = Partial<Pick<Company, "state" | "status">>;

export interface SearchResult {
  company: Company;
  match: { field: Field; kind: Kind; value: string; explanation: string } | null;
  score: number;
}

export interface SearchResponse {
  results: SearchResult[];
  reason: "too_broad" | "too_long" | "no_match" | null;
}

const points = { exact: 100, prefix: 80, words: 80, partial: 60, approximate: 40, twoEdit: 30 };
const bonus = { company_number: 2, name: 1, old_name: 0 };
const labels = { company_number: "company number", name: "current name", old_name: "former name" };
const reasons = {
  exact: "Exact match", prefix: "Starts with query", words: "All words matched",
  partial: "Partial match", approximate: "Possible match",
};

function result(company: Company, field: Field, tier: Tier, coreMatch = false): SearchResult {
  const kind = tier === "twoEdit" ? "approximate" : tier;
  const value = company[field];
  return {
    company,
    score: points[tier] + bonus[field] + (coreMatch ? 0.5 : 0),
    match: { field, kind, value, explanation: `${reasons[kind]} on ${labels[field]}: ${value}` },
  };
}

export function createSearch(companies: readonly Company[]) {
  const index = companies.map(company => ({
    company,
    current: prepareName(company.name),
    former: company.old_name ? prepareName(company.old_name) : null,
    number: company.company_number.toUpperCase(),
  }));

  return function search(input: string, filters: Filters = {}): SearchResponse {
    const text = input.trim();
    if (text.length > 256) return { results: [], reason: "too_long" };
    const query = prepareName(text);
    if (text && !query.compact) return { results: [], reason: "no_match" };
    if (text && isLegalSuffixOnly(query)) return { results: [], reason: "too_broad" };
    const digits = /\d/.test(query.compact);
    const numberQuery = text.normalize("NFKC").toUpperCase().replace(/[\s-]/g, "");
    const results: SearchResult[] = [];
    const twoEditFallbacks: SearchResult[] = [];

    for (const { company, current, former, number } of index) {
      if (filters.state && company.state !== filters.state) continue;
      if (filters.status && company.status !== filters.status) continue;
      if (!text) {
        results.push({ company, match: null, score: 0 });
        continue;
      }

      // For numeric input, consider exact names before accepting a weaker CIN hit.
      if (digits) {
        const kind = matchNumber(numberQuery, number);
        if (kind === "exact") results.push(result(company, "company_number", kind));
        else if (current.compact === query.compact) results.push(result(company, "name", "exact", true));
        else if (former?.compact === query.compact) results.push(result(company, "old_name", "exact", true));
        else if (kind) results.push(result(company, "company_number", kind));
        continue;
      }
      const currentKind = matchName(query, current);
      const formerKind = former && matchName(query, former);
      const useFormer = formerKind && (!currentKind || points[formerKind] > points[currentKind]);
      const tier = useFormer ? formerKind : currentKind;
      const name = useFormer ? former : current;
      if (!tier || !name) continue;
      const target = tier === "twoEdit" ? twoEditFallbacks : results;
      target.push(result(company, useFormer ? "old_name" : "name", tier, matchesCore(query, name, tier)));
    }
    // Resolve fallbacks after filtering so the decision is independent of CSV order.
    if (twoEditFallbacks.length && !results.some(({ match }) =>
      match?.kind === "prefix" || match?.kind === "exact")) {
      results.push(...twoEditFallbacks);
    }
    results.sort((a, b) => b.score - a.score ||
      Number(b.company.status === "Active") - Number(a.company.status === "Active") ||
      a.company.company_number.localeCompare(b.company.company_number, "en"));
    return { results, reason: results.length ? null : "no_match" };
  };
}
