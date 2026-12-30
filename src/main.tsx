import { useEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { Analytics } from "@vercel/analytics/react";
import { Bookmark, Check, ChevronDown, ChevronLeft, ChevronRight, Copy, MapPin, Search, SearchX, SlidersHorizontal, X, ArrowDownUp, type LucideIcon } from "lucide-react";
import Papa from "papaparse";
import csv from "../data/companies.csv?raw";
import { createSearch, type Company, type SearchResult } from "./search";
import { HighlightedName } from "./HighlightedName";
import { Skyline } from "./Skyline";
import "@fontsource-variable/inter";
import "./style.css";

const { data } = Papa.parse<Company>(csv, { header: true, skipEmptyLines: true });
const search = createSearch(data);
const options = (field: "state" | "status") => [...new Set(data.map(c => c[field]))].sort();
const states = options("state");
const statuses = options("status");
const pageSize = 10;
const date = new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" });
const capital = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 });
const sortOptions = ["Relevance", "Name A–Z", "Newest first", "Oldest first", "Highest capital"];
const emptyMessages = {
  too_broad: ["Add a company name", "Include a distinctive word before the legal suffix, or enter a CIN."],
  too_long: ["Search is too long", "Shorten your search to 256 characters or fewer."],
  no_match: ["No companies found", "Check the spelling, use fewer words, try the company’s old name or enter its company number (CIN)."],
};

function queryPreview(query: string) {
  const characters = Array.from(query.trim().slice(0, 100));
  return characters.length > 48 ? characters.slice(0, 48).join("") + "…" : characters.join("");
}

function Dropdown({ label, icon: Icon, value, values, change, placeholder }: {
  label: string; icon: LucideIcon; value: string; values: string[];
  change: (value: string) => void; placeholder?: string;
}) {
  return <label className="picker">
    <Icon size={17} aria-hidden="true" />
    <span>{value || placeholder}</span>
    <ChevronDown size={15} aria-hidden="true" />
    <select aria-label={label} value={value} onChange={e => change(e.target.value)}>
      {placeholder && <option value="">{placeholder}</option>}
      {values.map(option => <option key={option}>{option}</option>)}
    </select>
  </label>;
}

function CompanyRow({ hit, saved, toggle, query, groupApproximate }: {
  hit: SearchResult; saved: boolean; toggle: () => void; query: string; groupApproximate: boolean;
}) {
  const { company: c, match } = hit;
  const [copyState, setCopyState] = useState("");
  useEffect(() => {
    if (!copyState) return;
    const timer = setTimeout(() => setCopyState(""), 1800);
    return () => clearTimeout(timer);
  }, [copyState]);
  async function copy() {
    try {
      await navigator.clipboard.writeText(c.company_number);
      setCopyState("Copied");
    } catch { setCopyState("Select the CIN to copy manually"); }
  }
  const initials = c.name.split(" ").slice(0, 2).map(w => w[0]).join("");
  const approximate = match?.kind === "approximate";
  return <li className="record columns-grid">
    <div className="identity flex items-center gap-3.5">
      <span aria-hidden="true" className={`avatar tint-${c.name.charCodeAt(0) % 6}`}>{initials}</span>
      <div className="min-w-0">
        <h2>{match?.field === "name"
          ? <HighlightedName name={c.name} query={query} approximate={approximate} />
          : c.name}</h2>
        {match?.field === "old_name" && <p className="previous">Formerly <HighlightedName name={c.old_name} query={query} approximate={approximate} /></p>}
        <div className="flex items-center gap-1 text-slate-500">
          <span className="cin">{c.company_number}</span>
          <button className="icon copy" onClick={copy} aria-label={`Copy CIN ${c.company_number}`} title="Copy CIN">
            {copyState === "Copied" ? <Check size={15} /> : <Copy size={14} />}
          </button>
          <span role="status" className={copyState ? "copy-message" : "sr-only"}>{copyState}</span>
        </div>
        {approximate && !groupApproximate && <p className="text-xs font-medium text-amber-800">Possible {match.field === "company_number" ? "CIN" : "name"} match</p>}
        {match?.field === "company_number" && !approximate && <p className="previous">{match.kind === "exact" ? "Exact" : "Partial"} CIN match</p>}
      </div>
    </div>
    <span className="state"><span className="mobile-label">State</span>{c.state}</span>
    <span className="badge" data-status={c.status}>{c.status}</span>
    <span className="date"><span className="mobile-label">Incorporated</span>{date.format(new Date(c.incorporated))}</span>
    <span className="capital"><span className="mobile-label">Paid-up capital</span>{capital.format(Number(c.paid_up_capital_inr))}</span>
    <button type="button" aria-pressed={saved} aria-label={`${saved ? "Unsave" : "Save"} ${c.name} ${c.company_number}`}
      title={saved ? "Remove from saved" : "Save company"} onClick={toggle} className="icon save">
      <Bookmark size={19} fill={saved ? "currentColor" : "none"} />
    </button>
  </li>;
}

function readSaved(): string[] {
  try {
    const ids = JSON.parse(localStorage.getItem("filesure.saved") || "[]");
    return Array.isArray(ids) ? ids.filter(id => typeof id === "string") : [];
  } catch { return []; }
}

function App() {
  const [query, setQuery] = useState("");
  const [state, setState] = useState("");
  const [status, setStatus] = useState("");
  const [sort, setSort] = useState(sortOptions[0]);
  const [saved, setSaved] = useState(readSaved);
  const [savedOnly, setSavedOnly] = useState(false);
  const [page, setPage] = useState(1);
  const input = useRef<HTMLInputElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    const shortcut = (e: KeyboardEvent) => {
      if (e.key === "/" && !e.ctrlKey && !e.metaKey && !e.altKey && !(e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement)) {
        e.preventDefault();
        input.current?.focus();
      }
    };
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  }, []);
  function toggleSave(id: string) {
    const next = saved.includes(id) ? saved.filter(item => item !== id) : [...saved, id];
    setSaved(next);
    try { localStorage.setItem("filesure.saved", JSON.stringify(next)); } catch { /* session only */ }
  }
  function change(set: (value: string) => void) {
    return (value: string) => { set(value); setPage(1); };
  }
  function reset() {
    setQuery(""); setState(""); setStatus(""); setPage(1); setSort(sortOptions[0]);
  }
  const response = useMemo(() => search(query, { state, status }), [query, state, status]);
  const results = useMemo(() => {
    const list = savedOnly ? response.results.filter(h => saved.includes(h.company.company_number)) : [...response.results];
    switch (sort) {
      case "Name A–Z": return list.sort((a,b) => a.company.name.localeCompare(b.company.name, "en"));
      case "Newest first": return list.sort((a,b) => b.company.incorporated.localeCompare(a.company.incorporated));
      case "Oldest first": return list.sort((a,b) => a.company.incorporated.localeCompare(b.company.incorporated));
      case "Highest capital": return list.sort((a,b) => Number(b.company.paid_up_capital_inr) - Number(a.company.paid_up_capital_inr));
      default: return list;
    }
  }, [response, savedOnly, saved, sort]);
  const pages = Math.ceil(results.length / pageSize);
  const current = Math.min(page, pages || 1);
  const start = (current - 1) * pageSize;
  const visible = results.slice(start, start + pageSize);
  const groupApproximate = visible.length > 0 && visible.every(({ match }) =>
    match?.kind === "approximate" && match.field !== "company_number");

  const filtered = Boolean(state || status);
  const invalid = response.reason === "too_broad" || response.reason === "too_long";
  const emptySaved = savedOnly && !saved.length && !invalid;
  // Only run a second search when an empty filtered view needs an explanation.
  const excluded = filtered && !results.length && !invalid && !emptySaved
    ? search(query).results.filter(hit => !savedOnly || saved.includes(hit.company.company_number)).length
    : 0;
  const [title, hint] = emptySaved ? ["No saved companies yet", "Use the bookmark beside a company to save it on this device."]
    : excluded ? [`Filters hide ${excluded} ${excluded === 1 ? "match" : "matches"}`, "Clear the filters to see results across all states and statuses."]
    : emptyMessages[response.reason ?? "no_match"];

  function clearFilters() {
    setState(""); setStatus(""); setPage(1);
  }
  function tryExample(example: string) {
    setSavedOnly(false);
    clearFilters();
    setQuery(example);
    input.current?.focus();
  }
  function recover() {
    if (emptySaved) { setSavedOnly(false); reset(); }
    if (excluded) clearFilters();
    input.current?.focus();
    if (!excluded && !emptySaved) input.current?.select();
  }
  function goTo(next: number) {
    setPage(next);
    heading.current?.focus({ preventScroll: true });
    heading.current?.scrollIntoView({ block: "start" });
  }
  return <>
    <header><div className="wrap flex h-full items-center justify-between">
      <a href="./" className="logo flex items-center gap-2" aria-label="FileSure home">
        <svg width="34" height="36" viewBox="0 0 34 36" aria-hidden="true">
          <path fill="#2259dc" d="M2 5Q2 2 5 2H32L26 10H11V32L2 35Z"/>
          <path fill="#418cff" d="M14 13H28L22 21H14Z"/>
        </svg>FileSure
      </a>
      <nav aria-label="Companies" className="flex h-full gap-7">
        {[false,true].map(tab => <button key={String(tab)} aria-pressed={savedOnly === tab}
          onClick={() => { if (tab !== savedOnly) { setSavedOnly(tab); reset(); } }}>
          {tab ? <Bookmark size={17}/> : <Search size={17}/>}
          {tab ? "Saved" : "Search"}{tab && saved.length > 0 && <span>{saved.length}</span>}
        </button>)}
      </nav>
    </div></header>
    <main>
      <section className="hero">
        <div className="wrap relative">
          <Skyline />
          <h1>{savedOnly ? "Saved companies" : "Company search"}</h1>
          <p className="subtitle">{savedOnly ? "Search the companies you’ve bookmarked on this device." : "Find Indian companies by current name, former name or CIN."}</p>
          <div role="search" className="toolbar">
            <div className="input-wrap flex min-w-0 flex-1 items-center gap-3">
              <Search size={22} className="shrink-0 text-blue-600"/>
              <input ref={input} aria-label="Company name, former name or CIN" placeholder="Search by company name or CIN" value={query}
                onChange={e => change(setQuery)(e.target.value)} onKeyDown={e => { if (e.key === "Escape") change(setQuery)(""); }} />
              {query ? <button className="icon" aria-label="Clear search" onClick={() => { change(setQuery)(""); input.current?.focus(); }}><X size={19}/></button> : <kbd>/</kbd>}
            </div>
            <Dropdown label="State" icon={MapPin} placeholder="All states" value={state} values={states} change={change(setState)}/>
            <Dropdown label="Status" icon={SlidersHorizontal} placeholder="All statuses" value={status} values={statuses} change={change(setStatus)}/>
          </div>
        </div>
      </section>
      <section className="wrap results">
        <div className="summary flex items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <h2 ref={heading} tabIndex={-1} aria-live="polite">{results.length} {results.length === 1 ? "company" : "companies"}</h2>
            {filtered && !excluded && !emptySaved && <button className="link" onClick={clearFilters}>Clear filters</button>}
          </div>
          {results.length > 0 && <Dropdown label="Sort results" icon={ArrowDownUp} value={sort} values={sortOptions} change={change(setSort)}/>}
        </div>
        {results.length > 0 ? <>
          {groupApproximate && <p role="status" className="close-matches">Showing close matches for “{query.trim()}”</p>}
          <div className="list">
            <div className="labels columns-grid" aria-hidden="true">
              <span>Company</span><span>State</span><span>Status</span><span>Incorporated</span><span>Paid-up capital</span>
            </div>
            <ul>{visible.map(hit => {
              const id = hit.company.company_number;
              return <CompanyRow key={id} hit={hit} query={query} groupApproximate={groupApproximate} saved={saved.includes(id)} toggle={() => toggleSave(id)}/>;
            })}</ul>
          </div>
          {pages > 1 && <div className="pagination flex items-center justify-between">
            <span>{start + 1}–{Math.min(start+pageSize, results.length)} of {results.length}</span>
            <div className="flex items-center gap-3">
              <button disabled={current === 1} aria-label="Previous page" onClick={() => goTo(current-1)}><ChevronLeft size={18}/></button>
              Page {current} of {pages}
              <button disabled={current === pages} aria-label="Next page" onClick={() => goTo(current+1)}><ChevronRight size={18}/></button>
            </div>
          </div>}
        </> : <div className="empty" role="status">
          <SearchX size={34} className="mx-auto mb-4 text-blue-600"/>
          <h2>{title}{!emptySaved && !invalid && query.trim() && <> for “<bdi>{queryPreview(query)}</bdi>”</>}</h2>
          {invalid && <div className="query-preview">“<bdi>{queryPreview(query)}</bdi>”</div>}
          <p>{hint}</p>
          <button className="link" onClick={recover}>
            {emptySaved ? "Browse companies" : excluded ? "Clear filters" : "Edit search"}
          </button>
          {!emptySaved && !excluded && <div className="examples">
            <span>{savedOnly || filtered ? "Try a search across all companies" : "Try an example"}</span>
            {["Manthan Logistics", "Bluepeak Infra"].map(example =>
              <button key={example} onClick={() => tryExample(example)}>{example}</button>
            )}
          </div>}
        </div>}
      </section>
    </main>
  </>;
}

createRoot(document.getElementById("root")!).render(
  <>
    <App />
    <Analytics />
  </>
);
