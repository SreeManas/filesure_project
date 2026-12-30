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

  const wordMatch = matchWords(query.words, name.words);
  if (wordMatch) return wordMatch;
  if (query.compact.length >= 4 && (oneEditApart(query.compact, name.compact) ||
      oneEditApart(query.compact, name.core))) return "approximate";
}

export function matchesCore(query: Name, name: Name, approximate: boolean) {
  if (query.core === name.core) return true;
  if (!approximate) return false;
  return oneEditApart(query.core, name.core) ||
    (query.coreWords.length === name.coreWords.length &&
      matchWords(query.coreWords, name.coreWords) === "approximate");
}

function matchWords(query: string[], words: string[]) {
  // Consume each word once, reserving exact matches before trying typos.
  const remaining = [...words];
  const missing = query.filter(word => {
    const index = remaining.indexOf(word);
    if (index < 0) return true;
    remaining.splice(index, 1);
    return false;
  });
  if (!missing.length) return "words";
  if (missing.length > 2 || missing.some(word => word.length < 4)) return;
  // Two typos must match different words, even if both could match the same one.
  const [first, second] = missing;
  const matches = remaining.some((word, i) => oneEditApart(first, word) &&
    (!second || remaining.some((other, j) => i !== j && oneEditApart(second, other))));
  if (matches) return "approximate";
}

export function matchNumber(query: string, number: string) {
  if (query === number) return "exact";
  // A near-complete CIN with a missing end character is still uncertain.
  if (oneEditApart(query, number)) return "approximate";
  if (number.startsWith(query)) return "prefix";
  if (number.includes(query)) return "partial";
}
