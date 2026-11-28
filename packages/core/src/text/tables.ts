/** Inclusive code point ranges that are invisible to humans and stripped at parse time. */
export const INVISIBLE_RANGES: ReadonlyArray<readonly [number, number]> = [
  [0x200b, 0x200f], // zero-width space/joiners, LRM, RLM
  [0x202a, 0x202e], // bidi embeddings/overrides
  [0x2060, 0x2064], // word joiner, invisible operators
  [0x2066, 0x2069], // bidi isolates
  [0x061c, 0x061c], // Arabic letter mark
  [0xfeff, 0xfeff], // BOM / zero-width no-break space
  [0x00ad, 0x00ad], // soft hyphen
  [0xe0000, 0xe007f], // Unicode tag block
  [0xfe00, 0xfe0f], // variation selectors
  [0x0000, 0x0008], // C0 controls except \t (09) and \n (0A)
  [0x000b, 0x001f], // C0 controls (VT, FF, CR, ...) ; \r is converted to \n before stripping
  [0x007f, 0x007f], // DEL
  [0x0080, 0x009f], // C1 controls
];

/** Whitespace code points (other than '\n') replaced by a plain space. */
export const UNUSUAL_WHITESPACE: ReadonlySet<number> = new Set([
  0x00a0,
  0x1680,
  0x2000, 0x2001, 0x2002, 0x2003, 0x2004, 0x2005, 0x2006, 0x2007, 0x2008, 0x2009, 0x200a,
  0x202f,
  0x205f,
  0x3000,
  0x0009, // tab
]);

export function isInvisibleCodePoint(cp: number): boolean {
  if (cp === 0x0a || cp === 0x09) return false;
  for (const [lo, hi] of INVISIBLE_RANGES) {
    if (cp >= lo && cp <= hi) return true;
  }
  return false;
}

export function formatCodePoint(cp: number): string {
  return `U+${cp.toString(16).toUpperCase().padStart(4, '0')}`;
}

export const QUOTE_DASH_FOLD: ReadonlyMap<number, string> = new Map<number, string>([
  ...[0x2018, 0x2019, 0x201a, 0x201b, 0x2032, 0x2039, 0x203a].map((c) => [c, "'"] as const),
  ...[0x201c, 0x201d, 0x201e, 0x201f, 0x2033, 0x00ab, 0x00bb].map((c) => [c, '"'] as const),
  ...[0x2010, 0x2011, 0x2012, 0x2013, 0x2014, 0x2015, 0x2212, 0xfe58, 0xfe63, 0xff0d].map(
    (c) => [c, '-'] as const,
  ),
]);
