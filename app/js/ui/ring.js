// The cycle ring (ARCHITECTURE.md, "The cycle ring"). Also meant for the partner view, so
// it needs only { cycleLength, periodLength, last, cycleDay, periodDay, current }.
import { h, s, icon } from './dom.js';
import { fr } from '../fr.js';
import { diffDays } from '../core/dates.js';

const R = 116;
const C = 2 * Math.PI * R;
const CENTRE = 140;

const circle = (props) => s('circle', { cx: CENTRE, cy: CENTRE, r: R, ...props });

/** Arc covering the cycle days `from` to `to` (1-based, inclusive), clipped to the ring. */
function arc(from, to, n, colour) {
  const a = Math.max(1, from);
  const b = Math.min(n, to);
  if (b < a) return null;
  const length = ((b - a + 1) / n) * C;
  return circle({
    class: colour,
    'stroke-dasharray': `${length.toFixed(2)} ${C.toFixed(2)}`,
    'stroke-dashoffset': (-((a - 1) / n) * C).toFixed(2),
  });
}

/** Centre of a cycle day on the ring. A day past the end stays at the end. */
function point(day, n) {
  const angle = (Math.min(day, n + 0.5) - 0.5) / n * 2 * Math.PI;
  return { cx: (CENTRE + R * Math.sin(angle)).toFixed(1), cy: (CENTRE - R * Math.cos(angle)).toFixed(1) };
}

export function cycleRing(cycle) {
  const n = cycle.cycleLength;
  const dayOf = (date) => diffDays(cycle.last.start, date) + 1;
  const { current } = cycle;
  const ovulation = current ? dayOf(current.ovulation) : 0;
  // After travelling west, a start can be "tomorrow": the count still begins at 1.
  const cycleDay = Math.max(1, cycle.cycleDay);
  const inPeriod = cycle.periodDay !== null && cycle.periodDay !== undefined;
  return h('div', { class: 'ring' },
    s('svg', { role: 'img', 'aria-label': fr.home.ringLabel(n, cycleDay), viewBox: '0 0 280 280' },
      s('g', { transform: `rotate(-90 ${CENTRE} ${CENTRE})`, fill: 'none', 'stroke-width': 20 },
        circle({ class: 'ring-track' }),
        arc(1, cycle.periodLength, n, 'ring-period'),
        current && arc(dayOf(current.fertileStart), dayOf(current.fertileEnd), n, 'ring-fertile')),
      ovulation >= 1 && ovulation <= n && s('circle', { class: 'ring-ovulation', r: 4, ...point(ovulation, n) }),
      s('circle', { class: 'ring-today', r: 13, 'stroke-width': 4, ...point(cycleDay, n) })),
    h('div', { class: 'ring-text', 'aria-hidden': 'true' },
      h('div', null, fr.home.day),
      h('div', { class: inPeriod ? 'ring-day ring-day-period' : 'ring-day' }, String(inPeriod ? Math.max(1, cycle.periodDay) : cycleDay)),
      h('div', null, inPeriod ? fr.home.ofPeriod : fr.home.ofCycle)));
}

/** The ring without any estimate: no data yet, or data too old. */
export function emptyRing() {
  return h('div', { class: 'ring ring-empty', 'aria-hidden': 'true' },
    s('svg', { viewBox: '0 0 280 280' },
      s('g', { fill: 'none', 'stroke-width': 20 }, circle({ class: 'ring-track' }))),
    h('div', { class: 'ring-text' }, icon('moon', 64, 1.5)));
}

export function ringLegend() {
  const item = (look, text) => h('li', null, h('span', { class: `dot ${look}` }), text);
  return h('ul', { class: 'legend' },
    item('dot-period', fr.home.legendPeriod),
    item('dot-fertile', fr.home.legendFertile),
    item('dot-today', fr.home.legendToday));
}
