export const OPTS = {
  material: [['mdpe', 'MDPE / alkathene'], ['pvc', 'PVC'], ['cast_iron', 'Cast iron'], ['ductile_iron', 'Ductile iron'], ['ac', 'Asbestos cement'], ['steel', 'Steel'], ['lead', 'Lead'], ['copper', 'Copper'], ['unknown', 'Unknown']],
  size: [['service', 'Service (< 50 mm)'], ['small', 'Small main (50–100 mm)'], ['medium', 'Medium main (150–250 mm)'], ['trunk', 'Trunk main (300 mm+)'], ['unknown', 'Unknown']],
  type: [['main', 'Main'], ['comm', 'Communication pipe'], ['supply', 'Supply pipe'], ['joint', 'Joint'], ['ferrule', 'Ferrule'], ['valve', 'Valve'], ['hydrant', 'Hydrant'], ['meter', 'Meter'], ['fitting', 'Fitting'], ['other', 'Other']],
  methods: [['stick', 'Listening stick'], ['ground_mic', 'Ground microphone'], ['correlator', 'Correlator'], ['loggers', 'Noise loggers'], ['step', 'Step test'], ['gas', 'Tracer gas'], ['visual', 'Visual / surface water'], ['other', 'Other']],
  surface: [['road', 'Road'], ['footway', 'Footway'], ['verge', 'Verge'], ['field', 'Field'], ['private', 'Private land']],
  status: [['suspected', 'Suspected'], ['confirmed', 'Confirmed'], ['repaired', 'Repaired'], ['not_found', 'Not found']]
};
export const label = (k, v) => (OPTS[k].find(o => o[0] === v) || [, 'Not recorded'])[1];
export const AREAS = ['Pwllheli', 'Caernarfon', 'Bangor', 'Porthmadog', 'Dolgellau', 'Cricieth'];

const pad = n => String(n).padStart(2, '0');
// Local wall-clock string: a find logged at 01:30 on a night shift stays on that date.
export const localStamp = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
export const dayOf = s => s.slice(0, 10);
export const asDate = s => new Date(s.length === 10 ? s + 'T00:00' : s);
export const longDate = s => asDate(s).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
export const uid = () => crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2, 12);

export const blank = () => ({ when: localStamp(), area: '', material: '', size: '', type: '', methods: [], surface: '', lossLph: null, minutes: null, status: 'suspected', notes: '' });

const text = (v, n) => typeof v === 'string' ? v.slice(0, n) : '';
const pick = (k, v) => OPTS[k].some(o => o[0] === v) ? v : '';
const pos = v => typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null;
// Whitelists fields and values, so a damaged or hand-edited backup can't put junk in the log.
export function clean(r) {
  if (!r || typeof r !== 'object' || !/^[\w-]{4,64}$/.test(r.id || '')) return null;
  if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(r.when || '') || isNaN(asDate(r.when)) || !text(r.area, 60).trim()) return null;
  const iso = v => typeof v === 'string' && !isNaN(Date.parse(v)) ? v : new Date().toISOString();
  return {
    id: r.id, when: r.when, area: text(r.area, 60).trim(), material: pick('material', r.material), size: pick('size', r.size), type: pick('type', r.type),
    methods: Array.isArray(r.methods) ? [...new Set(r.methods)].filter(m => pick('methods', m)) : [], surface: pick('surface', r.surface),
    lossLph: pos(r.lossLph), minutes: pos(r.minutes), status: pick('status', r.status) || 'suspected', notes: text(r.notes, 500),
    sample: r.sample === true, createdAt: iso(r.createdAt), updatedAt: iso(r.updatedAt)
  };
}
export const makeBackup = finds => JSON.stringify({ app: 'leak-log', version: 1, exportedAt: new Date().toISOString(), finds }, null, 2);
export function readBackup(txt, existing) {
  let j; try { j = JSON.parse(txt.replace(/^\uFEFF/, '')); } catch { return { ok: false }; }
  if (!j || j.app !== 'leak-log' || !Array.isArray(j.finds)) return { ok: false };
  const seen = new Set(), finds = []; let bad = 0;
  for (const r of j.finds) { const c = clean(r); if (!c || seen.has(c.id)) { bad++; continue; } seen.add(c.id); finds.push(c); }
  const have = new Set(existing.map(f => f.id));
  return { ok: true, finds, fresh: finds.filter(f => !have.has(f.id)), bad, exportedAt: j.exportedAt };
}
const cell = v => {
  if (typeof v === 'number') return String(v);
  let s = String(v ?? '');
  if (/^[\s]*[=+\-@]/.test(s) || /^[\t\r]/.test(s)) s = "'" + s; // stop Excel running it as a formula
  return '"' + s.replace(/"/g, '""') + '"';
};
export function makeCsv(finds) {
  const L = (k, v) => v ? label(k, v) : '';
  const rows = finds.map(f => [f.when.slice(8, 10) + '/' + f.when.slice(5, 7) + '/' + f.when.slice(0, 4), f.when.slice(11), f.area, L('material', f.material), L('size', f.size), L('type', f.type), f.methods.map(m => label('methods', m)).join('; '), L('surface', f.surface), f.lossLph ?? '', f.lossLph == null ? '' : Math.round(f.lossLph * 24), f.minutes ?? '', L('status', f.status), f.notes]);
  const head = ['Date', 'Time', 'Area', 'Pipe material', 'Pipe size', 'Leak type', 'Detection methods', 'Surface', 'Estimated loss (l/h)', 'Estimated loss (l/day)', 'Time spent (min)', 'Status', 'Notes'];
  return '\uFEFF' + [head, ...rows].map(r => r.map(cell).join(',')).join('\r\n') + '\r\n';
}
export function samples(now = new Date()) {
  const mk = (hoursAgo, o) => { const d = new Date(now - hoursAgo * 36e5), t = d.toISOString(); return { id: 'sample-' + hoursAgo, ...blank(), ...o, when: localStamp(d), sample: true, createdAt: t, updatedAt: t }; };
  return [
    mk(3, { area: 'Pwllheli', material: 'cast_iron', size: 'small', type: 'joint', methods: ['stick', 'correlator'], surface: 'road', lossLph: 1200, minutes: 60, status: 'confirmed', notes: 'Clear correlation, good contact both ends.' }),
    mk(26, { area: 'Caernarfon', material: 'mdpe', size: 'service', type: 'ferrule', methods: ['ground_mic'], surface: 'footway', lossLph: 300, minutes: 45, status: 'repaired', notes: 'Quiet on plastic, found by ground mic.' }),
    mk(51, { area: 'Porthmadog', material: 'ac', size: 'medium', type: 'main', methods: ['loggers', 'correlator'], surface: 'verge', lossLph: 2500, minutes: 90, status: 'confirmed', notes: 'Loggers narrowed it down overnight.' }),
    mk(148, { area: 'Bangor', material: 'copper', size: 'service', type: 'supply', methods: ['stick'], surface: 'private', lossLph: 90, minutes: 30, status: 'suspected', notes: '' }),
    mk(219, { area: 'Dolgellau', material: 'ductile_iron', size: 'medium', type: 'hydrant', methods: ['visual', 'stick'], surface: 'verge', lossLph: 450, minutes: 30, status: 'repaired', notes: 'Surface water after a dry spell.' }),
    mk(390, { area: 'Pwllheli', material: 'pvc', size: 'small', type: '', methods: ['step', 'ground_mic'], surface: 'field', lossLph: null, minutes: 120, status: 'not_found', notes: 'Noise traced to a pump.' })
  ];
}
// Bulk-wave velocities in water-filled pipe. Basis is explained on the card itself.
export const ACOUSTIC = [
  ['cast_iron', '1,150–1,320', 'Carries well', 'Listening stick, correlator, noise loggers'],
  ['ductile_iron', '1,180–1,330', 'Carries well', 'Listening stick, correlator, noise loggers'],
  ['steel', '1,140–1,320', 'Carries well', 'Listening stick, correlator, noise loggers'],
  ['copper', '1,200–1,300', 'Carries well', 'Listening stick on the stop tap, ground microphone'],
  ['ac', '1,000–1,110', 'Moderate', 'Correlator with closer spacing, ground microphone'],
  ['lead', '1,050–1,230', 'Moderate to poor', 'Listening stick, ground microphone'],
  ['pvc', '350–500', 'Poor, fades quickly', 'Correlator with hydrophones, ground microphone, tracer gas'],
  ['mdpe', '260–500', 'Very poor, fades fastest', 'Ground microphone, tracer gas, correlator at short spacing']
];
