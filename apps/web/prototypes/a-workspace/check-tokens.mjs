// Checks the workspace theme: every token neutral.css defines exists in both blocks, and the WCAG pairs hold.
// Usage: node apps/web/prototypes/a-workspace/check-tokens.mjs   (exit 1 with a readable list on failure)
import fs from 'node:fs';
import path from 'node:path';
import { converter, parse, wcagContrast } from 'culori';

const here = import.meta.dirname;
const THEME_ID = 'workspace';
const NEUTRAL_PATH = path.resolve(here, '..', '..', 'src', 'themes', 'neutral.css');
const THEME_PATH = path.join(here, 'theme.css');
const TEXT_MINIMUM = 4.5;
const NON_TEXT_MINIMUM = 3;

function blockBody(css, selector) {
  const escaped = selector.replaceAll('[', '\\[').replaceAll(']', '\\]').replaceAll('.', '\\.');
  const match = css.match(new RegExp(`${escaped}\\s*\\{([^}]*)\\}`));
  return match ? match[1] : null;
}

function declarations(body) {
  const tokens = new Map();
  for (const match of body.matchAll(/--([\w-]+)\s*:\s*([^;]+);/g)) tokens.set(match[1], match[2].trim());
  return tokens;
}

function readBlocks(css, themeId) {
  const light = blockBody(css, `[data-theme="${themeId}"]`);
  const dark = blockBody(css, `[data-theme="${themeId}"].dark`);
  if (!light || !dark) throw new Error(`theme "${themeId}" needs a light block and a .dark block`);
  return { light: declarations(light), dark: declarations(dark) };
}

const toRgb = converter('rgb');

/** Parses a token value and composites any alpha over the surface it sits on. */
function opaqueColour(value, surfaceValue) {
  const colour = parse(value);
  if (!colour) return null;
  const alpha = colour.alpha ?? 1;
  if (alpha >= 1) return colour;
  const top = toRgb(colour);
  const base = toRgb(parse(surfaceValue));
  const mix = (a, b) => a * alpha + b * (1 - alpha);
  return { mode: 'rgb', r: mix(top.r, base.r), g: mix(top.g, base.g), b: mix(top.b, base.b) };
}

const STATUS_NAMES = ['queued', 'extracting', 'extracted', 'failed', 'superseded', 'pending', 'approved', 'corrected', 'carried-over', 'gap'];

function textPairs() {
  const pairs = [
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
    ['success-foreground', 'success'],
    ['warning-foreground', 'warning'],
    ['info-foreground', 'info'],
    ['highlight-foreground', 'highlight'],
    ['sidebar-foreground', 'sidebar'],
    ['sidebar-primary-foreground', 'sidebar-primary'],
    ['sidebar-accent-foreground', 'sidebar-accent'],
  ];
  for (const name of STATUS_NAMES) {
    pairs.push([`status-${name}-foreground`, `status-${name}`]);
    pairs.push([`status-${name}-foreground`, 'background']);
  }
  return pairs;
}

const NON_TEXT_PAIRS = [
  ['ring', 'background'],
  ['input', 'background'],
  ['sidebar-ring', 'sidebar'],
  ['sidebar-primary', 'sidebar'],
];

function checkPairs(mode, tokens, pairs, minimum, label, failures) {
  const background = tokens.get('background');
  for (const [foregroundName, surfaceName] of pairs) {
    const foreground = tokens.get(foregroundName);
    const surface = tokens.get(surfaceName);
    if (!foreground || !surface) continue;
    const surfaceColour = opaqueColour(surface, background);
    const foregroundColour = opaqueColour(foreground, surface);
    if (!surfaceColour || !foregroundColour) {
      failures.push(`${mode}: cannot parse ${foregroundName} or ${surfaceName}`);
      continue;
    }
    const ratio = wcagContrast(foregroundColour, surfaceColour);
    if (process.env.CHECK_TOKENS_VERBOSE) console.log(`${mode}: ${foregroundName} on ${surfaceName} ${ratio.toFixed(2)}`);
    if (ratio < minimum) {
      failures.push(`${mode}: ${label} ${foregroundName} on ${surfaceName} is ${ratio.toFixed(2)}:1, needs ${minimum}:1`);
    }
  }
}

const failures = [];
const neutral = readBlocks(fs.readFileSync(NEUTRAL_PATH, 'utf8'), 'neutral');
const workspace = readBlocks(fs.readFileSync(THEME_PATH, 'utf8'), THEME_ID);

for (const mode of ['light', 'dark']) {
  for (const name of neutral[mode].keys()) {
    if (!workspace[mode].has(name)) failures.push(`${mode}: missing token --${name}`);
  }
  for (const name of workspace[mode].keys()) {
    if (!neutral[mode].has(name)) failures.push(`${mode}: extra token --${name} (neutral does not define it)`);
  }
  checkPairs(mode, workspace[mode], textPairs(), TEXT_MINIMUM, 'text', failures);
  checkPairs(mode, workspace[mode], NON_TEXT_PAIRS, NON_TEXT_MINIMUM, 'non-text', failures);
}

if (failures.length > 0) {
  console.error(`check-tokens: ${failures.length} problem(s)`);
  for (const failure of failures) console.error(`  FAIL ${failure}`);
  process.exit(1);
}
const counts = `${workspace.light.size} light tokens, ${workspace.dark.size} dark tokens`;
console.log(`check-tokens: OK (${counts}; ${textPairs().length} text pairs and ${NON_TEXT_PAIRS.length} non-text pairs per mode)`);
