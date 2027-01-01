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
const IS_BINARY = (buf) => buf.subarray(0, 8000).includes(0);
const ONLY_IN = (...files) => new Set(files.map((f) => path.join('app', f)));
// [pattern, message, files where it is allowed]
const JS_RULES = [
  [/(?<!['"])\bfetch\b(?!['"])/g, 'fetch (the service worker uses cache.addAll)'],
  [/\b(XMLHttpRequest|WebSocket|EventSource|sendBeacon|RTCPeerConnection|WebTransport|importScripts)\b/g, 'network API'],
  [/\b(localStorage|sessionStorage|cookieStore|getDirectory)\b|document\.cookie/g, 'forbidden storage'],
  [/\bindexedDB\b/g, 'indexedDB outside the vault', ONLY_IN('js/store/vault.js')],
  [/(?<!['"])\bcaches\b/g, 'Cache API outside sw.js', ONLY_IN('sw.js')],
  [/\b(window|globalThis|self|document|location|navigation)\s*\[/g, 'computed access to a global'],
  [/\beval\s*\(|\bFunction\s*\(|\bDOMParser\b|setHTMLUnsafe|insertAdjacentHTML|document\.write/g, 'dynamic code or HTML injection'],
  [/\b(innerHTML|outerHTML|srcdoc)\b/g, 'HTML injection'],
  [/\bwindow\.open\b|\blocation\s*\.\s*(assign|replace)\b|\blocation(\s*\.\s*(href|host|hostname|search|pathname|hash))?\s*=(?!=)/g, 'navigation'],
  [/\bnavigation\s*\.\s*navigate\b|\b(self|globalThis|top|parent|frames)\s*\.\s*open\b/g, 'navigation'],
  [/\.href\s*=(?!=)|setAttribute\(\s*['"]href/g, 'href set outside js/ui/download.js', ONLY_IN('js/ui/download.js')],
  [/\bconsole\b/g, 'console output'],
];

/** True when the module itself defines or imports an `open`, so that `open(` is not window.open. */
function hasOwnOpen(text) {
  if (/\b(?:function|const|let)\s+open\b/.test(text)) return true;
  return [...text.matchAll(/\bimport\s*\{([^}]*)\}/g)].some(([, names]) =>
    names.split(',').some((name) => name.trim().split(/\s+as\s+/).at(-1) === 'open'));
}

/** The text from `start` to the bracket that closes the call, strings skipped. */
function restOfCall(text, start) {
  let depth = 1;
  for (let i = start; i < text.length; i++) {
    const c = text[i];
    if (c === "'" || c === '"' || c === '`') {
      while (++i < text.length && text[i] !== c) if (text[i] === '\\') i++;
    } else if ('([{'.includes(c)) depth++;
    else if (')]}'.includes(c) && --depth === 0) return text.slice(start, i);
  }
  return text.slice(start);
}

/**
 * h('a' | 'link' | 'meta' | 'iframe' | 'script', …): an address must be a plain string, and the
 * properties must be written in place, otherwise nothing can be checked.
 */
function scanAddresses(file, text) {
  for (const m of text.matchAll(/\bh\(\s*(['"`])(a|link|meta|iframe|script)\1\s*(,?)/g)) {
    const props = m[3] ? restOfCall(text, m.index + m[0].length).trim() : '';
    const literal = /(['"]?)\b(?:href|src|content)\1\s*:\s*(?:'[^'\\]*'|"[^"\\]*")\s*(?=[,}])/g;
    const unsafe = props.startsWith('{')
      ? /\b(?:href|src|content)\b|\.\.\.|\{\s*\[|,\s*\[/.test(props.replace(literal, ''))
      : !/^(?:$|(?:null|undefined)\b)/.test(props);
    if (unsafe) report(file, text.slice(0, m.index).split('\n').length, `address built at runtime: h('${m[2]}', …)`);
  }
}

for (const file of walk(APP)) {
  const ext = path.extname(file);
  if (path.basename(file).startsWith('LICENSE')) continue; // licence texts quote their own URLs
  const buf = readFileSync(file);
  if (IS_BINARY(buf)) continue;
  const text = buf.toString('utf8');

  scan(file, text, /\b(?:https?|wss?|ftp):\/\/[^\s"'`)<>]+/g, 'remote URL in app/', (m) => !ALLOWED_URLS.has(m[0]));
  scan(file, text, /(["'`(=]\s*)\/\/[a-z0-9-]+\.[a-z]{2,}/gi, 'protocol-relative URL in app/');

  if (ext === '.js' || ext === '.mjs') {
    for (const [regex, message, allowed] of JS_RULES) {
      if (!allowed?.has(rel(file))) scan(file, text, regex, message);
    }
  }
  if (ext === '.js' || ext === '.mjs') {
    if (!hasOwnOpen(text)) scan(file, text, /(?<![.\w$])open\s*\(/g, 'window.open');
    scanAddresses(file, text);
  }
  if (ext === '.css') scan(file, text, /@import\b/g, '@import in CSS');
  if (ext === '.html' || ext === '.svg') {
    const flat = text.replace(/<!--[\s\S]*?-->/g, '').replace(/\s+/g, ' ');
    scan(file, flat, /<[^>]*\son[a-z]+\s*=/gi, 'inline event handler');
    if (ext === '.svg') scan(file, flat, /<(script|foreignObject)\b/gi, 'active content in SVG');
    else {
      scan(file, flat, /<[^>]*\sstyle\s*=/gi, 'inline style attribute');
      scan(file, flat, /<script\b(?![^>]*\bsrc=)[^>]*>/gi, 'inline <script>');
      scan(file, flat, /<(style|iframe|object|embed|form|base)\b/gi, 'forbidden element');
      // ---------- 2. The CSP, in every page ----------
      const m = /<meta http-equiv="Content-Security-Policy" content="([^"]*)">/.exec(flat);
      if (!m) report(file, 1, 'Content-Security-Policy meta tag is missing');
      else {
        if (m[1] !== CSP) report(file, 1, 'Content-Security-Policy differs from the contract');
        if (/<(script|link)\b/i.test(flat.slice(0, m.index))) report(file, 1, 'the CSP must come before any script or link');
      }
    }
  }
}

// ---------- 3. Nothing personal in the repository ----------
const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+/g;
const EMAIL_OK = /@(example\.(com|org|net)|users\.noreply\.github\.com|anthropic\.com)$/i;
for (const file of walk(REPO)) {
  if (path.basename(file) === 'package-lock.json') continue;
  const buf = readFileSync(file);
  if (IS_BINARY(buf)) continue;
  const text = buf.toString('utf8');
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
