// Static privacy lint. Run by `npm run check`. Fails on anything that could make the app
// talk to a network, weaken the CSP, or put personal data in the repository.
// Rules: docs/contracts/ARCHITECTURE.md, "Hard rules".
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const APP = path.join(REPO, 'app');

export const CSP =
  "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; font-src 'self'; " +
  "manifest-src 'self'; worker-src 'self'; connect-src 'none'; base-uri 'none'; form-action 'none'";

const TEXT_EXT = new Set(['.html', '.js', '.mjs', '.css', '.json', '.webmanifest', '.svg', '.md', '.txt', '.yml', '.yaml', '.ics']);
const SKIP_DIRS = new Set(['.git', 'node_modules', 'test-results']);

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    if (SKIP_DIRS.has(name)) continue;
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) walk(full, out);
    else out.push(full);
  }
  return out;
}

const problems = [];
const rel = (f) => path.relative(REPO, f);
function report(file, line, message) {
  problems.push(`${rel(file)}:${line}: ${message}`);
}
function scan(file, text, regex, message, filter = () => true) {
  text.split('\n').forEach((lineText, i) => {
    regex.lastIndex = 0;
    let m;
    while ((m = regex.exec(lineText)) !== null) {
      if (filter(m, lineText)) report(file, i + 1, `${message}: ${m[0]}`);
      if (!regex.global) break;
    }
  });
}

// ---------- 1. The app itself ----------
const ALLOWED_URLS = new Set(['http://www.w3.org/2000/svg', 'http://www.w3.org/1999/xlink']);
const NETWORK_APIS =
  /\b(XMLHttpRequest|WebSocket|EventSource|sendBeacon|RTCPeerConnection|WebTransport|importScripts|localStorage|sessionStorage)\b|document\.cookie/g;
const DYNAMIC_CODE = /\beval\s*\(|new\s+Function\s*\(|\.innerHTML\b|\.outerHTML\b|insertAdjacentHTML|document\.write/g;

for (const file of walk(APP)) {
  const ext = path.extname(file);
  const base = path.basename(file);
  if (!TEXT_EXT.has(ext)) continue;
  if (base.startsWith('LICENSE')) continue; // third-party licence texts quote their own URLs
  const text = readFileSync(file, 'utf8');

  scan(file, text, /\b(?:https?|wss?|ftp):\/\/[^\s"'`)<>]+/g, 'remote URL in app/', (m) => !ALLOWED_URLS.has(m[0]));
  scan(file, text, /(["'`(=]\s*)\/\/[a-z0-9-]+\.[a-z]{2,}/gi, 'protocol-relative URL in app/');

  if (ext === '.js') {
    scan(file, text, NETWORK_APIS, 'forbidden API');
    scan(file, text, DYNAMIC_CODE, 'forbidden dynamic code or HTML injection');
    if (rel(file) !== path.join('app', 'sw.js')) {
      scan(file, text, /\bfetch\s*\(/g, 'fetch() outside app/sw.js');
    }
    scan(file, text, /\bconsole\.(log|debug|info|trace|table|dir)\b/g, 'console output in app code');
  }
  if (ext === '.css') {
    scan(file, text, /@import\b/g, '@import in CSS');
  }
  if (ext === '.html') {
    scan(file, text, /\sstyle\s*=/gi, 'inline style attribute (blocked by the CSP)');
    scan(file, text, /\son[a-z]+\s*=/gi, 'inline event handler (blocked by the CSP)');
    scan(file, text, /<script\b(?![^>]*\bsrc=)[^>]*>/gi, 'inline <script>');
    scan(file, text, /<style\b/gi, 'inline <style>');
    scan(file, text, /<(iframe|object|embed|form)\b/gi, 'forbidden element');
  }
}

// ---------- 2. The CSP ----------
{
  const file = path.join(APP, 'index.html');
  const html = readFileSync(file, 'utf8');
  const m = /<meta http-equiv="Content-Security-Policy" content="([^"]*)">/.exec(html);
  if (!m) report(file, 1, 'Content-Security-Policy meta tag is missing');
  else if (m[1] !== CSP) report(file, 1, 'Content-Security-Policy differs from the contract');
  const head = html.slice(0, html.indexOf('Content-Security-Policy'));
  if (/<(script|link|style)\b/i.test(head)) report(file, 1, 'the CSP meta tag must come before any script, link or style');
}

// ---------- 3. Nothing personal in the repository ----------
const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+/g;
const EMAIL_OK = /@(example\.(com|org|net)|users\.noreply\.github\.com|anthropic\.com)$/i;
for (const file of walk(REPO)) {
  const ext = path.extname(file);
  if (!TEXT_EXT.has(ext)) continue;
  if (path.basename(file) === 'package-lock.json') continue;
  const text = readFileSync(file, 'utf8');
  scan(file, text, EMAIL, 'email address in the repository', (m) => {
    if (EMAIL_OK.test(m[0])) return false;
    return !/^[\w.-]*@\d/.test(m[0]); // "name@1.2.3" is a package version, not an address
  });
}

if (problems.length > 0) {
  console.error(`Static check failed (${problems.length}):`);
  for (const p of problems) console.error('  ' + p);
  process.exit(1);
}
console.log('Static check passed.');
