// Turns the Vite output of one option into a single self-contained dist/<option>/app.html.
// Usage: node inline.mjs <option>
import fs from 'node:fs';
import path from 'node:path';

const option = process.argv[2];
if (!option) fail('usage: node inline.mjs <option>');

const outDir = path.resolve(import.meta.dirname, '..', 'dist', option);
if (!fs.existsSync(outDir)) fail(`${outDir} does not exist. Run the vite build first.`);

function fail(message) {
  console.error(`inline.mjs: ${message}`);
  process.exit(1);
}

function findFile(directory, fileName) {
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const fullPath = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      const found = findFile(fullPath, fileName);
      if (found) return found;
    } else if (entry.name === fileName) {
      return fullPath;
    }
  }
  return null;
}

function readAttribute(tag, attribute) {
  const match = tag.match(new RegExp(`\\s${attribute}=["']([^"']*)["']`));
  return match ? match[1] : null;
}

function readReferencedFile(htmlDirectory, reference) {
  const filePath = path.resolve(htmlDirectory, reference);
  if (!fs.existsSync(filePath)) fail(`cannot find ${reference} (looked for ${filePath})`);
  return fs.readFileSync(filePath, 'utf8');
}

// Keeps the inlined text from ending its own <script> or <style> element, or opening an HTML comment.
function escapeScript(code) {
  return code.replaceAll('</script', '<\\/script').replaceAll('<!--', '<\\!--');
}

function escapeStyle(css) {
  return css.replaceAll('</style', '<\\/style');
}

const htmlPath = findFile(outDir, 'app.html');
if (!htmlPath) fail('no app.html in the build output');
const htmlDirectory = path.dirname(htmlPath);
let html = fs.readFileSync(htmlPath, 'utf8');

html = html.replace(/<script\b[^>]*\bsrc=["'][^"']+["'][^>]*>\s*<\/script>/g, (tag) => {
  const code = readReferencedFile(htmlDirectory, readAttribute(tag, 'src'));
  const type = readAttribute(tag, 'type');
  const typeAttribute = type ? ` type="${type}"` : '';
  return `<script${typeAttribute}>${escapeScript(code)}</script>`;
});

html = html.replace(/<link\b[^>]*>/g, (tag) => {
  const rel = readAttribute(tag, 'rel');
  if (rel === 'modulepreload') return '';
  if (rel !== 'stylesheet') return tag;
  const css = readReferencedFile(htmlDirectory, readAttribute(tag, 'href'));
  return `<style>${escapeStyle(css)}</style>`;
});

// Replace the whole output folder with the one file.
fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(outDir, { recursive: true });
const finalPath = path.join(outDir, 'app.html');
fs.writeFileSync(finalPath, html);

// Fail loudly if anything still points outside the file.
const withoutInlineCode = html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/g, '<script></script>').replace(/<style\b[^>]*>[\s\S]*?<\/style>/g, '<style></style>');
const problems = [];
for (const match of withoutInlineCode.matchAll(/\s(?:src|href)=["']([^"']*)["']/g)) {
  const url = match[1];
  if (!url.startsWith('data:') && !url.startsWith('#')) problems.push(`external reference: ${url}`);
}
if (/fonts\.googleapis|gstatic/.test(html)) problems.push('contains a fonts.googleapis or gstatic string');
if (problems.length > 0) fail(`app.html is not self-contained:\n  ${problems.join('\n  ')}`);

const dataUriCount = (html.match(/url\(["']?data:/g) ?? []).length;
console.log(`inline.mjs: wrote ${finalPath} (${fs.statSync(finalPath).size} bytes, ${dataUriCount} data: urls in CSS)`);
