// Checks the Reading room theme: every token neutral.css defines exists in both blocks, and the WCAG pairs hold.
// Usage: node apps/web/prototypes/b-reading-room/check-tokens.mjs   (exit 1 with a readable list on failure)
import fs from 'node:fs';
import path from 'node:path';
import { formatHex, parse, wcagContrast } from 'culori';

const THEME_ID = 'reading-room';
const here = import.meta.dirname;
const NEUTRAL_PATH = path.resolve(here, '..', '..', 'src', 'themes', 'neutral.css');
const THEME_PATH = path.join(here, 'theme.css');
const TEXT_MINIMUM = 4.5;
const NON_TEXT_MINIMUM = 3;
const MODES = ['light', 'dark'];

const STATUS_NAMES = [
  'queued',
  'extracting',
  'extracted',
  'failed',
  'superseded',
  'pending',
  'approved',
  'corrected',
  'carried-over',
  'gap',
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
  ['accent-foreground', 'accent'],
  ['destructive-foreground', 'destructive'],
  ['destructive', 'background'],
  ['primary', 'background'],
  ['primary', 'card'],
  ['success-foreground', 'success'],
  ['warning-foreground', 'warning'],
  ['info-foreground', 'info'],
  ['highlight-foreground', 'highlight'],
  ['sidebar-foreground', 'sidebar'],
  ...STATUS_NAMES.flatMap((name) => [
    [`status-${name}-foreground`, `status-${name}`],
    [`status-${name}-foreground`, 'background'],
    [`status-${name}-foreground`, 'card'],
  ]),
];

const NON_TEXT_PAIRS = [
  ['ring', 'background'],
  ['input', 'background'],
];

function blockBody(css, selector) {
  const start = css.indexOf(`${selector} {`);
  if (start < 0) return null;
  return css.slice(css.indexOf('{', start) + 1, css.indexOf('}', start));
}

function declarations(body) {
  const tokens = new Map();
  for (const match of body.matchAll(/--([\w-]+)\s*:\s*([^;]+);/g)) tokens.set(match[1], match[2].trim());
  return tokens;
}

function readBlocks(css, themeId) {
  const light = blockBody(css, `[data-theme="${themeId}"]`);
  const dark = blockBody(css, `[data-theme="${themeId}"].dark`);
  if (light === null || dark === null) throw new Error(`theme "${themeId}" needs a light block and a .dark block`);
  return { light: declarations(light), dark: declarations(dark) };
}

function toRgb(value, backdrop) {
  const colour = parse(value);
  if (!colour) throw new Error(`cannot parse colour "${value}"`);
  const alpha = colour.alpha ?? 1;
  const solid = parse(formatHex(colour));
  if (alpha >= 1 || !backdrop) return solid;
  return {
    mode: 'rgb',
    r: solid.r * alpha + backdrop.r * (1 - alpha),
    g: solid.g * alpha + backdrop.g * (1 - alpha),
    b: solid.b * alpha + backdrop.b * (1 - alpha),
  };
}

function contrast(tokens, foregroundName, backgroundName) {
  const page = toRgb(tokens.get('background'), null);
  const background = toRgb(tokens.get(backgroundName), page);
  const foreground = toRgb(tokens.get(foregroundName), background);
  return wcagContrast(foreground, background);
}

function missingTokens(neutral, theme, mode) {
  return [...neutral[mode].keys()]
    .filter((name) => !theme[mode].has(name))
    .map((name) => `${mode}: token --${name} is missing`);
}

function weakPairs(theme, mode, pairs, minimum) {
  const failures = [];
  for (const [foregroundName, backgroundName] of pairs) {
    if (!theme[mode].has(foregroundName) || !theme[mode].has(backgroundName)) continue;
    const ratio = contrast(theme[mode], foregroundName, backgroundName);
    if (ratio < minimum) {
      failures.push(`${mode}: ${foregroundName} on ${backgroundName} is ${ratio.toFixed(2)}:1 (needs ${minimum}:1)`);
    }
  }
  return failures;
}

function main() {
  const neutral = readBlocks(fs.readFileSync(NEUTRAL_PATH, 'utf8'), 'neutral');
  const theme = readBlocks(fs.readFileSync(THEME_PATH, 'utf8'), THEME_ID);
  const failures = MODES.flatMap((mode) => [
    ...missingTokens(neutral, theme, mode),
    ...weakPairs(theme, mode, TEXT_PAIRS, TEXT_MINIMUM),
    ...weakPairs(theme, mode, NON_TEXT_PAIRS, NON_TEXT_MINIMUM),
  ]);
  const tokenCount = theme.light.size;
  if (failures.length > 0) {
    console.error(`theme "${THEME_ID}" has ${failures.length} problem(s):`);
    for (const failure of failures) console.error(`  ${failure}`);
    process.exit(1);
  }
  const pairCount = TEXT_PAIRS.length + NON_TEXT_PAIRS.length;
  console.log(`theme "${THEME_ID}": ${tokenCount} tokens in both blocks, ${pairCount} contrast pairs checked per mode, all pass.`);
}

main();
