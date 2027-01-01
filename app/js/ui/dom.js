// Small DOM helpers. Everything on screen is built with createElement and text nodes.

const SVG_NS = 'http://www.w3.org/2000/svg';

function fill(node, props, children) {
  for (const [key, value] of Object.entries(props ?? {})) {
    if (value === undefined || value === null || value === false) continue;
    if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
    else if (key === 'checked' || key === 'disabled' || key === 'hidden' || key === 'value') node[key] = value;
    else node.setAttribute(key, value === true ? '' : String(value));
  }
  node.append(...children.flat().filter((c) => c !== null && c !== undefined && c !== false));
  return node;
}

/** h('p', { class: 'note', onclick: fn }, 'text', child, null) */
export function h(tag, props, ...children) {
  return fill(document.createElement(tag), props, children);
}

/** Same as h() for SVG elements. */
export function s(tag, props, ...children) {
  return fill(document.createElementNS(SVG_NS, tag), props, children);
}

const ICONS = {
  share: ['M12 3v12', 'M8 7l4-4 4 4', 'M5 12v7h14v-7'],
  drop: ['M12 3c3.5 4.2 6 7.4 6 10.5a6 6 0 0 1-12 0C6 10.4 8.5 7.2 12 3z'],
  close: ['M7 7l10 10', 'M17 7L7 17'],
  check: ['M5 12.5l4.5 4.5L19 7.5'],
  left: ['M14.5 6l-6 6 6 6'],
  right: ['M9.5 6l6 6-6 6'],
  today: ['M4 12a8 8 0 1 0 16 0a8 8 0 1 0-16 0', 'M10 12a2 2 0 1 0 4 0a2 2 0 1 0-4 0'],
  calendar: ['M7 5h10a3 3 0 0 1 3 3v9a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3V8a3 3 0 0 1 3-3z', 'M4 10h16', 'M9 3v4', 'M15 3v4'],
  list: ['M5 7h14', 'M5 12h14', 'M5 17h14'],
  pen: ['M4 20h4l11-11-4-4L4 16v4z'],
  plus: ['M12 5v14', 'M5 12h14'],
  lock: ['M7 11h10a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2z', 'M8 11V8a4 4 0 0 1 8 0v3'],
  eye: ['M2.5 12s3.5-6.5 9.5-6.5 9.5 6.5 9.5 6.5-3.5 6.5-9.5 6.5S2.5 12 2.5 12z', 'M9.5 12a2.5 2.5 0 1 0 5 0a2.5 2.5 0 1 0-5 0'],
  erase: ['M9 6h11v12H9l-6-6z', 'M12 10l4 4', 'M16 10l-4 4'],
  moon: ['M19.5 14.5A8 8 0 1 1 9.5 4.5a6.5 6.5 0 0 0 10 10z'],
};

/** Decorative icon (hidden from screen readers). */
export function icon(name, size = 22, strokeWidth = 2) {
  return s('svg', {
    'aria-hidden': 'true', width: size, height: size, viewBox: '0 0 24 24', fill: 'none',
    stroke: 'currentColor', 'stroke-width': strokeWidth, 'stroke-linecap': 'round', 'stroke-linejoin': 'round',
  }, ICONS[name].map((d) => s('path', { d })));
}

let counter = 0;
/** A unique element id, to tie a label or an error to its field. */
export const uid = (prefix) => `${prefix}-${++counter}`;
