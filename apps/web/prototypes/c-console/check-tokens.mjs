// Checks theme.css: every token neutral.css has is defined in both blocks, and WCAG contrast holds.
// Usage: node apps/web/prototypes/c-console/check-tokens.mjs   (exit 1 with a list on failure)
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { formatHex, parse, wcagContrast } from 'culori';

const THEME_ID = 'console';
const here = import.meta.dirname;
const themeCss = readFileSync(path.join(here, 'theme.css'), 'utf8');
const neutralCss = readFileSync(path.join(here, '../../src/themes/neutral.css'), 'utf8');

const STATUS_NAMES = [
  'queued', 'extracting', 'extracted', 'failed', 'superseded',
  'pending', 'approved', 'corrected', 'carried-over', 'gap',
];

const TEXT_PAIRS = [
  ['foreground', 'background'],
  ['card-foreground', 'card'],
  ['popover-foreground', 'popover'],
  ['primary-foreground', 'primary'],
  ['secondary-foreground', 'secondary'],
  ['muted-foreground', 'background'],
  ['muted-foreground', 'muted'],
  ['muted-foreground', 'card'],
  ['muted-foreground', 'sidebar'],
  ['accent-foreground', 'accent'],
  ['destructive-foreground', 'destructive'],
  ['destructive', 'background'],
  ['destructive', 'card'],
  ['primary', 'background'],
  ['success-foreground', 'success'],
  ['warning-foreground', 'warning'],
  ['info-foreground', 'info'],
  ['highlight-foreground', 'highlight'],
  ['sidebar-foreground', 'sidebar'],
  ['sidebar-primary-foreground', 'sidebar-primary'],
  ['sidebar-accent-foreground', 'sidebar-accent'],
  ...STATUS_NAMES.flatMap((name) => [
    [`status-${name}-foreground`, `status-${name}`],
    [`status-${name}-foreground`, 'background'],
    [`status-${name}-foreground`, 'card'],
  ]),
];

const NON_TEXT_PAIRS = [
  ['ring', 'background'],
  ['ring', 'card'],
  ['input', 'background'],
];

function parseBlock(css, selector) {
  const start = css.indexOf(`${selector} {`);
  if (start < 0) return undefined;
  const body = css.slice(css.indexOf('{', start) + 1, css.indexOf('}', start));
  const tokens = {};
  for (const match of body.matchAll(/--([\w-]+):\s*([^;]+);/g)) tokens[match[1]] = match[2].trim();
  return tokens;
}

function toOpaque(value, backdrop) {
  const parsed = parse(value);
  if (!parsed) throw new Error(`Cannot parse colour "${value}"`);
  const alpha = parsed.alpha ?? 1;
  if (alpha >= 1 || !backdrop) return parsed;
  const top = parse(formatHex(parsed));
  const under = parse(formatHex(backdrop));
  return {
    mode: 'rgb',
    r: top.r * alpha + under.r * (1 - alpha),
    g: top.g * alpha + under.g * (1 - alpha),
    b: top.b * alpha + under.b * (1 - alpha),
  };
}

function contrast(block, foregroundToken, backgroundToken) {
  const page = toOpaque(block.background, undefined);
  const background = toOpaque(block[backgroundToken], page);
  const foreground = toOpaque(block[foregroundToken], background);
  return wcagContrast(foreground, background);
}

const failures = [];
const neutralBlock = parseBlock(neutralCss, '[data-theme="neutral"]');
const modes = { light: `[data-theme="${THEME_ID}"]`, dark: `[data-theme="${THEME_ID}"].dark` };

for (const [mode, selector] of Object.entries(modes)) {
  const block = parseBlock(themeCss, selector);
  if (!block) {
    failures.push(`${mode}: block ${selector} is missing`);
    continue;
  }
  for (const token of Object.keys(neutralBlock)) {
    if (!(token in block)) failures.push(`${mode}: token --${token} is missing`);
  }
  const lines = [];
  const runPairs = (pairs, minimum) => {
    for (const [foregroundToken, backgroundToken] of pairs) {
      if (!(foregroundToken in block) || !(backgroundToken in block)) continue;
      const ratio = contrast(block, foregroundToken, backgroundToken);
      lines.push(`${mode.padEnd(5)} ${foregroundToken} on ${backgroundToken}: ${ratio.toFixed(2)}`);
      if (ratio < minimum) {
        failures.push(`${mode}: ${foregroundToken} on ${backgroundToken} is ${ratio.toFixed(2)} (needs ${minimum})`);
      }
    }
  };
  runPairs(TEXT_PAIRS, 4.5);
  runPairs(NON_TEXT_PAIRS, 3);
  if (process.argv.includes('--verbose')) console.log(lines.join('\n'));
}

if (failures.length > 0) {
  console.error(`console theme: ${failures.length} problem(s)`);
  for (const failure of failures) console.error(`  - ${failure}`);
  process.exit(1);
}
console.log(`console theme: OK (${TEXT_PAIRS.length} text pairs and ${NON_TEXT_PAIRS.length} non-text pairs in each of light and dark, all tokens present)`);
