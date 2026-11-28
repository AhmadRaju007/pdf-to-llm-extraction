// Builds dist/<option>/index.html (the outer page) from shared/outer.template.html,
// <option>/meta.json, <option>/note.html and the option's colour tokens.
// Usage: node outer.mjs <option>
import fs from 'node:fs';
import path from 'node:path';

const option = process.argv[2];
if (!option) fail('usage: node outer.mjs <option>');

const prototypesRoot = path.resolve(import.meta.dirname, '..');
const optionRoot = path.join(prototypesRoot, option);
const distRoot = path.join(prototypesRoot, 'dist', option);
const neutralThemePath = path.resolve(prototypesRoot, '..', 'src', 'themes', 'neutral.css');

function fail(message) {
  console.error(`outer.mjs: ${message}`);
  process.exit(1);
}

function readText(filePath) {
  if (!fs.existsSync(filePath)) fail(`missing ${filePath}`);
  return fs.readFileSync(filePath, 'utf8');
}

function escapeHtml(text) {
  return text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
}

// ---- tokens ----

const TOKEN_GROUPS = [
  { title: 'Surfaces', names: ['background', 'card', 'popover', 'muted', 'secondary', 'border', 'input', 'ring'] },
  { title: 'Text', names: ['foreground', 'card-foreground', 'muted-foreground', 'secondary-foreground'] },
  { title: 'Brand', names: ['primary', 'primary-foreground', 'accent', 'accent-foreground'] },
  {
    title: 'Semantic',
    names: [
      'destructive', 'destructive-foreground', 'success', 'success-foreground', 'warning', 'warning-foreground',
      'info', 'info-foreground', 'highlight', 'highlight-foreground',
    ],
  },
  { title: 'Status', names: null },
];

function findBlockBody(css, selectorPattern) {
  const match = css.match(new RegExp(`${selectorPattern}\\s*\\{([^}]*)\\}`));
  return match ? match[1] : null;
}

function parseDeclarations(blockBody) {
  const tokens = new Map();
  for (const match of blockBody.matchAll(/--([\w-]+)\s*:\s*([^;]+);/g)) {
    tokens.set(match[1], match[2].trim());
  }
  return tokens;
}

function readThemeTokens(css) {
  const themeMatch = css.match(/\[data-theme="([\w-]+)"\]/);
  if (!themeMatch) fail('theme css has no [data-theme="..."] block');
  const themeId = themeMatch[1];
  const lightBody = findBlockBody(css, `\\[data-theme="${themeId}"\\]`);
  const darkBody = findBlockBody(css, `\\[data-theme="${themeId}"\\]\\.dark`);
  if (!lightBody || !darkBody) fail(`theme "${themeId}" needs a light block and a .dark block`);
  return { light: parseDeclarations(lightBody), dark: parseDeclarations(darkBody) };
}

function renderValueCell(value) {
  if (!value) return '<td><span class="token-value">-</span></td>';
  const safeValue = escapeHtml(value);
  return `<td><span class="token-value"><span class="swatch" style="background:${safeValue}"></span><span>${safeValue}</span></span></td>`;
}

function renderGroup(title, names, tokens) {
  const rows = names
    .filter((name) => tokens.light.has(name) || tokens.dark.has(name))
    .map((name) => `<tr><td class="token-name">${name}</td>${renderValueCell(tokens.light.get(name))}${renderValueCell(tokens.dark.get(name))}</tr>`);
  if (rows.length === 0) return '';
  const openAttribute = title === 'Status' ? '' : ' open';
  return `<details class="token-group"${openAttribute}><summary>${title}</summary><table class="token-table"><thead><tr><th scope="col">Token</th><th scope="col">Light</th><th scope="col">Dark</th></tr></thead><tbody>${rows.join('')}</tbody></table></details>`;
}

function renderTokens(tokens) {
  const statusNames = [...tokens.light.keys()].filter((name) => name.startsWith('status-') && !name.endsWith('-border'));
  return TOKEN_GROUPS.map((group) => renderGroup(group.title, group.names ?? statusNames, tokens)).join('\n');
}

// ---- page ----

const meta = JSON.parse(readText(path.join(optionRoot, 'meta.json')));
for (const key of ['id', 'name', 'title', 'oneLine']) {
  if (typeof meta[key] !== 'string' || !meta[key]) fail(`meta.json needs a non-empty "${key}"`);
}
const note = readText(path.join(optionRoot, 'note.html')).trim();
const themeOverridePath = path.join(optionRoot, 'theme.css');
const themePath = fs.existsSync(themeOverridePath) ? themeOverridePath : neutralThemePath;
const tokensHtml = renderTokens(readThemeTokens(readText(themePath)));

const replacements = {
  '{{TITLE}}': escapeHtml(meta.title),
  '{{NAME}}': escapeHtml(meta.name),
  '{{ONE_LINE}}': escapeHtml(meta.oneLine),
  '{{NOTE}}': note,
  '{{TOKENS}}': tokensHtml,
};
let page = readText(path.join(prototypesRoot, 'shared', 'outer.template.html'));
for (const [placeholder, value] of Object.entries(replacements)) {
  page = page.replaceAll(placeholder, () => value);
}

if (/<!doctype|<(html|head|body)[\s>]/i.test(page)) fail('the outer page must not contain doctype, html, head or body tags');
if (!page.startsWith('<title>')) fail('the outer page must start with <title>');
if (page.includes('{{')) fail('an unreplaced {{placeholder}} is left in the outer page');

if (!fs.existsSync(distRoot)) fail(`${distRoot} does not exist. Run inline.mjs first.`);
const outputPath = path.join(distRoot, 'index.html');
fs.writeFileSync(outputPath, page);
console.log(`outer.mjs: wrote ${outputPath} (${fs.statSync(outputPath).size} bytes, tokens from ${path.relative(prototypesRoot, themePath)})`);
