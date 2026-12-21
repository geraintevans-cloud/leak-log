import { label, localStamp, dayOf, longDate, asDate } from './data.js';
import { num, nice, fmtHomes, HOME_L_PER_DAY, round } from './calc.js';

const iso = d => dayOf(localStamp(d));
const add = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n, d.getHours(), d.getMinutes());
export const monday = d => add(new Date(d.getFullYear(), d.getMonth(), d.getDate()), -((d.getDay() + 6) % 7));

export function range(key, now = new Date(), custom = {}) {
  const m = monday(now);
  if (key === 'week') return { from: iso(m), to: iso(add(m, 6)) };
  if (key === 'lastweek') return { from: iso(add(m, -7)), to: iso(add(m, -1)) };
  if (key === 'month') return { from: iso(new Date(now.getFullYear(), now.getMonth(), 1)), to: iso(new Date(now.getFullYear(), now.getMonth() + 1, 0)) };
  if (key === 'custom') return { from: custom.from, to: custom.to };
  return { from: '0000-00-00', to: '9999-99-99' };
}
export const within = (finds, r) => finds.filter(f => dayOf(f.when) >= r.from && dayOf(f.when) <= r.to);
export const isFind = f => f.status !== 'not_found';
export const isProven = f => f.status === 'confirmed' || f.status === 'repaired';

export function tally(finds, k) {
  const m = new Map();
  for (const f of finds) for (const v of [].concat(f[k])) if (v) m.set(v, (m.get(v) || 0) + 1);
  return [...m].sort((a, b) => b[1] - a[1] || label(k, a[0]).localeCompare(label(k, b[0])));
}
export function summary(list) {
  const finds = list.filter(isFind), proven = list.filter(isProven), timed = list.filter(f => f.minutes > 0);
  const sum = a => a.reduce((t, f) => t + (f.lossLph || 0) * 24, 0);
  const mins = timed.reduce((t, f) => t + f.minutes, 0);
  return {
    jobs: list.length, finds: finds.length, proven: proven.length, notFound: list.length - finds.length,
    rate: list.length ? proven.length / list.length : null,
    lpd: sum(proven), repairedLpd: sum(proven.filter(f => f.status === 'repaired')),
    noEstimate: proven.filter(f => f.lossLph == null).length,
    avgMin: timed.length ? mins / timed.length : null, totalMin: mins, timed: timed.length,
    methods: tally(finds, 'methods'), materials: tally(finds, 'material'), types: tally(finds, 'type'),
    largest: proven.filter(f => f.lossLph > 0).sort((a, b) => b.lossLph - a.lossLph)[0] || null
  };
}
// This week so far against last week up to the same moment.
export function trend(finds, now = new Date()) {
  const a = localStamp(monday(now)), b = localStamp(now), c = localStamp(add(monday(now), -7)), d = localStamp(add(now, -7));
  const n = (x, y) => finds.filter(f => isFind(f) && f.when >= x && f.when <= y).length;
  const cur = n(a, b), prev = n(c, d);
  return { cur, prev, diff: cur - prev };
}
export const approx = n => num(n >= 1000 ? Math.round(n / 100) * 100 : n >= 100 ? Math.round(n / 10) * 10 : n);
export const mins = m => m < 60 ? `${round(m)} min` : `${Math.floor(round(m) / 60)} h${round(m) % 60 ? ' ' + round(m) % 60 + ' min' : ''}`;
const short = { stick: 'listening stick', ground_mic: 'ground mic', correlator: 'correlator', loggers: 'noise loggers', step: 'step test', gas: 'tracer gas', visual: 'visual', other: 'other' };
const low = (k, v) => { const t = label(k, v); return /^(MDPE|PVC)/.test(t) ? t : t.toLowerCase(); };
const pl = (n, s) => `${n} ${s}${n === 1 ? '' : 's'}`;

export function heading(key, r, now = new Date()) {
  const today = iso(now);
  if (key === 'week' || key === 'lastweek') return `Week ending ${longDate(r.to)}${r.to > today ? ' (so far)' : ''}`;
  if (key === 'month') return asDate(r.from).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' }) + (r.to > today ? ' (so far)' : '');
  return r.from === r.to ? longDate(r.from) : `${longDate(r.from)} to ${longDate(r.to)}`;
}
export function report(style, key, r, finds, now = new Date()) {
  const s = summary(within(finds, r)), h = heading(key, r, now);
  if (!s.jobs) return `${h}: no finds logged.`;
  const top = (a, f) => a.slice(0, 3).map(([v, n]) => `${f(v)} (${n})`).join(', ');
  const meth = top(s.methods, v => short[v]), mat = top(s.materials, v => low('material', v));
  if (style === 'quick') {
    let t = `${h}: ${pl(s.finds, 'find')} (${s.proven} confirmed or repaired)`;
    t += s.lpd ? `, ~${approx(s.lpd)} litres/day of estimated loss located.` : '.';
    if (s.notFound) t += ` ${pl(s.notFound, 'visit')} with no leak found.`;
    if (meth) t += ` Main methods: ${meth}.`;
    if (s.avgMin) t += ` Average time on site: ${mins(s.avgMin)}.`;
    return t;
  }
  const o = [`Leak detection summary: ${h}`, '', `• Finds: ${s.finds} from ${pl(s.jobs, 'job')} logged`, `• Confirmed or repaired: ${s.proven} of ${s.jobs} (${Math.round(s.rate * 100)}%)`];
  if (s.lpd) {
    o.push(`• Estimated loss located: ~${approx(s.lpd)} litres/day (${num(s.lpd / 1000, 1)} m³/day), about ${fmtHomes(s.lpd / HOME_L_PER_DAY)} homes' daily use`);
    o.push(`• Of that, repaired so far: ~${approx(s.repairedLpd)} litres/day`);
  }
  if (s.avgMin) o.push(`• Time on site: ${mins(s.avgMin)} average, ${mins(s.totalMin)} in total`);
  if (meth) o.push(`• Main methods: ${meth}`);
  if (mat) o.push(`• Main pipe materials: ${mat}`);
  if (s.largest) {
    const f = s.largest, bits = [f.material && f.material !== 'unknown' && low('material', f.material), f.type && low('type', f.type)].filter(Boolean).join(', ');
    o.push(`• Largest single find: ~${nice(f.lossLph)} l/h (~${approx(f.lossLph * 24)} litres/day), ${bits ? bits + ', ' : ''}${f.area}, ${longDate(f.when)}`);
  }
  o.push('', `Loss figures are my own field estimates, not company data${s.noEstimate ? `; ${s.noEstimate} confirmed ${s.noEstimate === 1 ? 'find has' : 'finds have'} no estimate` : ''}.`);
  return o.join('\n');
}
