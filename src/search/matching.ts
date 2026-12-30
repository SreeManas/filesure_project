export function normalizeName(value: string) {
  return value.normalize("NFKC").toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ").trim()
    .replace(/\bpvt\b/g, "private")
    .replace(/\bltd\b/g, "limited");
}

export function prepareName(value: string) {
  const normalized = normalizeName(value);
  const core = normalized.replace(/ (private )?limited$/, "");
  return {
    compact: normalized.replaceAll(" ", ""),
    words: normalized.split(" "),
    core: core.replaceAll(" ", ""),
    coreWords: core.split(" "),
  };
}

type Name = ReturnType<typeof prepareName>;

// After the first difference, the rest must agree after one edit.
export function oneEditApart(a: string, b: string): boolean {
  if (a === b || Math.abs(a.length - b.length) > 1) return false;
  if (a.length > b.length) return oneEditApart(b, a);
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  if (a.length < b.length) return a.slice(i) === b.slice(i + 1);
  if (a.slice(i + 1) === b.slice(i + 1)) return true;
  return a[i] === b[i + 1] && a[i + 1] === b[i]
    && a.slice(i + 2) === b.slice(i + 2);
}

export function isLegalSuffixOnly(query: Name) {
  const suffixes = ["private", "limited", "privatelimited", "pvtltd", "privateltd", "pvtlimited"];
  const isSuffix = (word: string) => suffixes.some(s => word === s || oneEditApart(word, s));
  return isSuffix(query.compact) || query.words.every(isSuffix);
}

export function matchName(query: Name, name: Name) {
  if (name.compact === query.compact) return "exact";
  if (name.compact.startsWith(query.compact)) return "prefix";
  if (name.compact.includes(query.compact)) return "partial";

  const wordMatch = matchWords(query.words, name.words, true);
  if (wordMatch && wordMatch !== "twoEdit") return wordMatch;
  if (query.words.at(-1)!.length >= 5 && (oneEditApart(query.compact, name.compact) ||
      oneEditApart(query.compact, name.core))) return "approximate";
  return wordMatch;
}

export function matchesCore(query: Name, name: Name, tier: ReturnType<typeof matchName>) {
  if (query.core === name.core) return true;
  if (tier !== "approximate" && tier !== "twoEdit") return false;
  return oneEditApart(query.core, name.core) ||
    (query.coreWords.length === name.coreWords.length &&
      matchWords(query.coreWords, name.coreWords) !== undefined);
}

// Unrestricted Damerau–Levenshtein. The extra border represents a missing
// previous occurrence when looking up the cost of a transposition.
export function damerauLevenshtein(a: string, b: string): number {
  const limit = a.length + b.length;
  const d = Array.from({ length: a.length + 2 }, () => Array<number>(b.length + 2).fill(limit));
  for (let i = 0; i <= a.length; i++) d[i + 1][1] = i;
  for (let j = 0; j <= b.length; j++) d[1][j + 1] = j;

  const lastRow = new Map<string, number>();
  for (let i = 1; i <= a.length; i++) {
    let lastColumn = 0;
    for (let j = 1; j <= b.length; j++) {
      const row = lastRow.get(b[j - 1]) ?? 0;
      const col = lastColumn;
      const same = a[i - 1] === b[j - 1];
      if (same) lastColumn = j;
      d[i + 1][j + 1] = Math.min(
        d[i][j] + (same ? 0 : 1),
        d[i][j + 1] + 1,
        d[i + 1][j] + 1,
        d[row][col] + (i - row - 1) + 1 + (j - col - 1),
      );
    }
    lastRow.set(a[i - 1], i);
  }
  return d[a.length + 1][b.length + 1];
}

export function twoEditsApart(typed: string, word: string) {
  if (typed.length < 8 || Math.abs(typed.length - word.length) > 2) return false;
  // Each character absent from the other word costs at least one edit.
  // Reject unrelated pairs before allocating a distance matrix.
  let absent = 0;
  for (const letter of typed) {
    if (!word.includes(letter) && ++absent > 2) return false;
  }
  return damerauLevenshtein(typed, word) === 2;
}

function wordCost(typed: string, word: string, allowPrefix: boolean) {
  if (typed === word || (allowPrefix && word.startsWith(typed))) return 0;
  if (typed.length < 4) return Infinity;
  if (oneEditApart(typed, word)) return 1;
  if (twoEditsApart(typed, word)) return 2;
  if (allowPrefix && typed.length >= 5) {
    // Only the complete word can use two edits. A prefix may differ by one.
    for (const length of [typed.length, typed.length - 1, typed.length + 1]) {
      if (length < word.length && oneEditApart(typed, word.slice(0, length))) return 1;
    }
  }
  return Infinity;
}

// Pick distinct words and minimize the worst correction, keeping the existing
// limit of two misspelled tokens. Only the last typed word can be a prefix.
function matchWords(query: string[], words: string[], allowPrefix = false) {
  if (query.length > words.length) return;
  const remaining = [...words];
  const missing: string[] = [];
  const complete = allowPrefix ? query.slice(0, -1) : query;
  for (const term of complete) {
    const index = remaining.indexOf(term);
    if (index < 0) missing.push(term);
    else remaining.splice(index, 1);
  }
  if (missing.length > 2) return;
  if (allowPrefix) missing.push(query[query.length - 1]);

  function bestCost(index: number, available: string[], typos: number): number {
    if (index === missing.length) return 0;
    let best = Infinity;
    const prefix = allowPrefix && index === missing.length - 1;
    for (const [i, word] of available.entries()) {
      const cost = wordCost(missing[index], word, prefix);
      if (cost >= best || (cost > 0 && typos === 2)) continue;
      const rest = bestCost(index + 1, available.filter((_, j) => j !== i), typos + Number(cost > 0));
      best = Math.min(best, Math.max(cost, rest));
      if (best === 0) break;
    }
    return best;
  }

  switch (bestCost(0, remaining, 0)) {
    case 0: return "words";
    case 1: return "approximate";
    case 2: return "twoEdit";
  }
}

export function matchNumber(query: string, number: string) {
  if (query === number) return "exact";
  // A near-complete CIN with a missing end character is still uncertain.
  if (oneEditApart(query, number)) return "approximate";
  if (number.startsWith(query)) return "prefix";
  if (number.includes(query)) return "partial";
}
