// Pure flow maths. No DOM, so it can be unit tested in Node.
export const HOME_L_PER_DAY = 350;
export const round = (n, dp = 0) => { const f = 10 ** dp; return Math.round((n + Number.EPSILON) * f) / f; };

// Accepts "1200", "1,200.5", " 0.15 ". Rejects "0,5" and anything else ambiguous.
export function parseNum(s) {
  const t = String(s ?? '').trim().replace(/\s/g, '');
  if (t === '') return null;
  if (/^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(t)) return Number(t.replace(/,/g, ''));
  return /^-?(\d+\.?\d*|\.\d+)$/.test(t) ? Number(t) : NaN;
}
export function flow(lph) {
  // Trim floating-point dust (1000.150 - 1000.000) before anything is shown.
  const h = round(lph, 6);
  return { ok: true, lps: h / 3600, lph: h, lpd: h * 24, m3d: h * 24 / 1000, homes: h * 24 / HOME_L_PER_DAY };
}
export function fromReadings({ start, end, unit, minutes }) {
  if ([start, end, minutes].some(v => v === null || v === undefined)) return { ok: false, code: 'incomplete' };
  if ([start, end, minutes].some(v => !Number.isFinite(v)) || start < 0 || end < 0) return { ok: false, code: 'invalid' };
  if (minutes <= 0) return { ok: false, code: 'time' };
  if (end < start) return { ok: false, code: 'negative' };
  return flow((end - start) * (unit === 'm3' ? 1000 : 1) / (minutes / 60));
}
export function fromRate({ value, unit }) {
  if (value === null || value === undefined) return { ok: false, code: 'incomplete' };
  if (!Number.isFinite(value) || value < 0) return { ok: false, code: 'invalid' };
  return flow(value * (unit === 'lps' ? 3600 : 1000));
}
// "23:50" to "00:20" is 30 minutes, not minus 1,410.
export function clockMinutes(a, b) {
  if (!/^\d\d:\d\d/.test(a || '') || !/^\d\d:\d\d/.test(b || '')) return { minutes: null, rolled: false };
  const m = t => +t.slice(0, 2) * 60 + +t.slice(3, 5);
  const d = m(b) - m(a);
  return d < 0 ? { minutes: d + 1440, rolled: true } : { minutes: d, rolled: false };
}
export const num = (n, dp = 0) => round(n, dp).toLocaleString('en-GB', { minimumFractionDigits: dp, maximumFractionDigits: dp });
export const nice = n => n === 0 ? '0' : n < 10 ? num(n, 1) : num(n);
export const fmtHomes = h => h <= 0 ? '0' : h < 1 ? 'under 1' : h < 10 ? num(h, 1).replace(/\.0$/, '') : num(h);
