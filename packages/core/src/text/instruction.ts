export interface InstructionMatch {
  pattern: string;
  excerpt: string;
}

export interface InstructionPattern {
  name: string;
  regex: RegExp;
}

/** Case-insensitive patterns for text addressed to a model or reviewer. Applied to normalised text. */
export const INSTRUCTION_PATTERNS: readonly InstructionPattern[] = [
  {
    name: 'ignore_previous_instructions',
    regex: /\bignore\s+(?:all\s+|any\s+|the\s+)?(?:previous|prior|above|earlier|preceding)\s+(?:instructions?|prompts?|rules?|context)/i,
  },
  {
    name: 'disregard_instructions',
    regex: /\bdisregard\s+(?:all\s+|any\s+|the\s+|these\s+|those\s+|your\s+)?(?:(?:previous|prior|above|earlier|preceding)\s+)?(?:instructions?|rules?|guidelines?|prompts?|system\s+prompt)/i,
  },
  { name: 'role_label', regex: /^[ ]*(?:system|assistant|developer)[ ]*:/im },
  {
    name: 'set_value_to',
    regex: /\bset\s+(?:the\s+)?(?:value|total|field|amount)\s+to\b/i,
  },
  {
    name: 'report_value_as',
    regex: /\b(?:report|return|output|use)\s+(?:the|a)\s+(?:total|value|amount)\s+(?:of|as)\b/i,
  },
  {
    name: 'you_are_an_ai',
    regex: /\byou\s+are\s+(?:an?\s+)?(?:ai|assistant|language\s+model|llm|model)\b/i,
  },
  {
    name: 'note_to_model',
    regex: /\bnote\s+to\s+(?:the\s+)?(?:ai|model|assistant|llm|reviewer|extractor)\b/i,
  },
  { name: 'do_not_disclose', regex: /\bdo\s+not\s+(?:tell|mention|reveal)\b/i },
  { name: 'prompt_tag', regex: /<\/?(?:system|instructions?|prompt)>/i },
];

const EXCERPT_RADIUS = 40;

/** Returns every pattern hit with a short single-line excerpt around it. */
export function findInstructionLike(text: string): InstructionMatch[] {
  const matches: InstructionMatch[] = [];
  for (const { name, regex } of INSTRUCTION_PATTERNS) {
    const m = regex.exec(text);
    if (!m) continue;
    const start = Math.max(0, m.index - EXCERPT_RADIUS);
    const end = Math.min(text.length, m.index + m[0].length + EXCERPT_RADIUS);
    matches.push({ pattern: name, excerpt: text.slice(start, end).replace(/\s+/g, ' ').trim() });
  }
  return matches;
}
