const MAX_SEARCH_TOKENS = 120;
const MIN_TOKEN_LENGTH = 2;
const MAX_PREFIX_LENGTH = 12;
const MAX_QUERY_TERMS = 5;

export function normalizeSearchText(input: string): string {
  return input
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

function splitWords(input: string): string[] {
  return normalizeSearchText(input)
    .split(/[^a-z0-9]+/)
    .filter(word => word.length >= MIN_TOKEN_LENGTH);
}

/**
 * Builds normalized lowercase word & prefix tokens for Firestore `array-contains` search.
 * Prioritizes title words first and caps total tokens to stay far below Firestore index limits.
 */
export function buildSearchTokens(title: string, text: string): string[] {
  const tokens = new Set<string>();
  const words = [...splitWords(title), ...splitWords(text)];

  for (const word of words) {
    if (tokens.size >= MAX_SEARCH_TOKENS) {
      break;
    }
    tokens.add(word);

    const maxPrefix = Math.min(word.length - 1, MAX_PREFIX_LENGTH);
    for (let len = MIN_TOKEN_LENGTH; len <= maxPrefix; len += 1) {
      if (tokens.size >= MAX_SEARCH_TOKENS) {
        break;
      }
      tokens.add(word.slice(0, len));
    }
  }

  return [...tokens];
}

/**
 * Extracts normalized search terms from a user query string.
 * Returns terms sorted longest-first so index 0 is the most selective Firestore `array-contains` token.
 */
export function extractQueryTokens(rawQuery: string): string[] {
  const unique = [...new Set(splitWords(rawQuery))].slice(0, MAX_QUERY_TERMS);
  return unique.sort((a, b) => b.length - a.length);
}

/**
 * Checks whether a post's title and text match all secondary query terms (prefix or word match).
 */
export function matchesAllQueryTokens(
  title: string,
  text: string,
  queryTokens: string[],
): boolean {
  if (queryTokens.length <= 1) {
    return true;
  }
  const haystackWords = splitWords(`${title} ${text}`);
  return queryTokens.every(term =>
    haystackWords.some(word => word.startsWith(term)),
  );
}
