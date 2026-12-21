import test from 'node:test'; import assert from 'node:assert/strict';
import { fromReadings, fromRate, clockMinutes, parseNum, num } from '../app/js/calc.js';
import { makeCsv, makeBackup, readBackup, samples, clean, blank } from '../app/js/data.js';
import { summary, trend, report, range, within } from '../app/js/stats.js';
const ok = (r, h, d, m, s) => { assert.equal(r.ok, true); assert.equal(r.lph, h); assert.equal(+r.lpd.toFixed(6), d); assert.equal(+r.m3d.toFixed(6), m); assert.equal(num(r.lps, 3), s); };
test('mandatory case', () => ok(fromReadings({ start: 1000, end: 1000.15, unit: 'm3', minutes: 30 }), 300, 7200, 7.2, '0.083'));
test('litres readings', () => ok(fromReadings({ start: 0, end: 150, unit: 'l', minutes: 30 }), 300, 7200, 7.2, '0.083'));
test('direct rates', () => { ok(fromRate({ value: 1, unit: 'lps' }), 3600, 86400, 86.4, '1.000'); ok(fromRate({ value: 0.3, unit: 'm3h' }), 300, 7200, 7.2, '0.083'); });
test('guards', () => {
  const b = { start: 1, end: 2, unit: 'm3', minutes: 30 };
  assert.equal(fromReadings({ ...b, end: 0.5 }).code, 'negative'); assert.equal(fromReadings({ ...b, minutes: 0 }).code, 'time'); assert.equal(fromReadings({ ...b, minutes: -5 }).code, 'time');
  assert.equal(fromReadings({ ...b, start: NaN }).code, 'invalid'); assert.equal(fromReadings({ ...b, end: null }).code, 'incomplete'); assert.equal(fromReadings({ ...b, end: 1 }).lph, 0);
  assert.equal(fromRate({ value: -1, unit: 'lps' }).code, 'invalid'); assert.equal(fromRate({ value: null }).code, 'incomplete');
});
test('midnight rollover', () => { assert.deepEqual(clockMinutes('23:50', '00:20'), { minutes: 30, rolled: true }); assert.equal(clockMinutes('10:00', '10:00').minutes, 0); assert.equal(clockMinutes('', '10:00').minutes, null); });
test('number parsing', () => { assert.equal(parseNum('1,200.5'), 1200.5); assert.equal(parseNum(''), null); for (const x of ['0,5', '1.2.3', 'abc', '1e5', '.']) assert.ok(Number.isNaN(parseNum(x)), x); });
const F = (when, o = {}) => clean({ ...blank(), id: 'id-' + when + (o.id || ''), when, area: 'Pwllheli', ...o, id: ('id' + when + (o.area || '') + (o.status || '')).replace(/\W/g, '') });
test('CSV: BOM, injection, quotes', () => { const c = makeCsv([F('2026-03-12T10:00', { notes: '=HYPERLINK("x")', area: '+Bala', lossLph: 300 })]); assert.ok(c.startsWith('\uFEFF')); assert.ok(c.includes(`"'=HYPERLINK(""x"")"`)); assert.ok(c.includes(`"'+Bala"`)); assert.ok(c.includes(',300,7200,')); });
test('backup round trip and hostile import', () => {
  const s = samples(); const r = readBackup(makeBackup(s), []); assert.deepEqual(r.finds, s); assert.equal(readBackup(makeBackup(s), s).fresh.length, 0);
  assert.equal(readBackup('{', []).ok, false); assert.equal(readBackup('{"finds":[]}', []).ok, false);
  const j = JSON.parse(makeBackup([s[0], s[0], { id: '<img>' }, null])); const q = readBackup(JSON.stringify(j), []); assert.equal(q.finds.length, 1); assert.equal(q.bad, 3);
  assert.equal(clean({ ...s[0], material: '<b>', lossLph: -4, extra: 1 }).material, ''); assert.equal(clean({ ...s[0], lossLph: -4 }).lossLph, null); assert.ok(!('extra' in clean({ ...s[0], extra: 1 })));
});
const now = new Date(2026, 2, 11, 12, 0); // Wednesday 11 March 2026
test('stats and trend', () => {
  const a = [F('2026-03-09T09:00', { status: 'confirmed', lossLph: 500, minutes: 40, methods: ['correlator'] }), F('2026-03-10T09:00', { status: 'repaired', lossLph: 250, minutes: 44, methods: ['correlator', 'ground_mic'] }), F('2026-03-10T11:00', { status: 'suspected', lossLph: 9999 }), F('2026-03-11T08:00', { status: 'not_found' }), F('2026-03-02T09:00', { status: 'confirmed' }), F('2026-03-06T09:00', { status: 'confirmed' })];
  const s = summary(within(a, range('week', now))); assert.equal(s.finds, 3); assert.equal(s.jobs, 4); assert.equal(s.rate, .5); assert.equal(s.lpd, 18000); assert.equal(s.repairedLpd, 6000); assert.equal(s.avgMin, 42);
  assert.deepEqual(trend(a, now), { cur: 3, prev: 1, diff: 2 });
  assert.equal(report('quick', 'week', range('week', now), a, now), 'Week ending 15 March 2026 (so far): 3 finds (2 confirmed or repaired), ~18,000 litres/day of estimated loss located. 1 visit with no leak found. Main methods: correlator (2), ground mic (1). Average time on site: 42 min.');
  console.log(report('full', 'month', range('month', now), a, now));
  assert.match(report('quick', 'lastweek', range('lastweek', now), [], now), /no finds logged/);
});
test('week boundaries across year end and clock change', () => { assert.deepEqual(range('week', new Date(2027, 0, 1)), { from: '2026-12-28', to: '2027-01-03' }); assert.deepEqual(range('lastweek', new Date(2026, 2, 30, 1, 30)), { from: '2026-03-23', to: '2026-03-29' }); assert.deepEqual(range('week', new Date(2026, 2, 29, 23)), { from: '2026-03-23', to: '2026-03-29' }); });
