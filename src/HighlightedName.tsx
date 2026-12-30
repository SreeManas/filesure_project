import { normalizeName, oneEditApart, prepareName, twoEditsApart } from "./search/matching";

// Match on normalized words, but render slices of the original registered spelling.
export function HighlightedName({ name, query, approximate }: {
  name: string; query: string; approximate: boolean;
}) {
  const target = prepareName(query);
  if (!target.compact) return name;

  const parts = name.split(/([\p{L}\p{N}]+)/gu);
  const words = parts.map(normalizeName);
  const compact = words.join("");
  const start = compact.indexOf(target.compact);
  const core = prepareName(name).core;
  const closeCore = approximate && oneEditApart(target.compact, core);
  const closeFull = approximate && oneEditApart(target.compact, compact);
  let offset = 0;
  return parts.map((part, i) => {
    const word = words[i];
    if (!word) return part;
    const from = offset;
    offset += word.length;
    if (start >= 0) {
      const left = Math.max(0, start - from);
      const right = Math.min(word.length, start + target.compact.length - from);
      if (left >= right) return part;
      // Abbreviations such as Pvt expand during normalization.
      if (part.length !== word.length) return <mark key={i}>{part}</mark>;
      return [part.slice(0, left), <mark key={i}>{part.slice(left, right)}</mark>, part.slice(right)];
    }
    const matched = closeFull || (closeCore && from < core.length) ||
      target.words.some(term => term === word || (approximate && term.length >= 4 && (oneEditApart(term, word) || twoEditsApart(term, word))));
    return matched ? <mark key={i}>{part}</mark> : part;
  });
}
