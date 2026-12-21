import * as db from './db.js';
import { parseNum, fromReadings, fromRate, clockMinutes, num, nice, fmtHomes, round, HOME_L_PER_DAY } from './calc.js';
import { OPTS, label, AREAS, blank, clean, uid, localStamp, dayOf, longDate, asDate, makeBackup, readBackup, makeCsv, samples, ACOUSTIC } from './data.js';
import { range, within, isFind, summary, trend, report, mins } from './stats.js';

const VERSION = '1.0.0';
const $ = s => document.querySelector(s), view = $('#view');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const installed = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;

let finds = [], settings = { mode: 'day', timer: true, card: true }, timer = null, form = null, kept = null;
let backup = { last: null, snooze: 0 }, persisted = null, waiting = null, installEvt = null, hideInstall = false;
const noFilter = () => ({ q: '', status: '', methods: '', material: '', type: '', period: 'all', open: false });
let borrow = null; // an existing find waiting for a figure from the calculator
let filter = noFilter(), dashPeriod = 'month', rep = { key: 'week', style: 'quick', from: '', to: '' };
let calc = { mode: 'readings', unit: 'm3', start: '', end: '', timeMode: 'minutes', minutes: '', t1: '', t2: '', rate: '', rateUnit: 'lps' };

const real = () => finds.filter(f => !f.sample);
const basis = () => real().length ? real() : finds;   // samples only count until the first real find
const hasSamples = () => finds.some(f => f.sample);
const sorted = a => [...a].sort((x, y) => y.when.localeCompare(x.when) || y.createdAt.localeCompare(x.createdAt));
const reload = async () => { finds = await db.all(); };

/* ---------- small building blocks ---------- */
const ico = {
  log: '<path d="M5 6h14M5 12h14M5 18h9"/>', calc: '<path d="M12 3c4 5 6 8 6 11a6 6 0 0 1-12 0c0-3 2-6 6-11z"/><path d="M9.5 14.5a2.5 2.5 0 0 0 2.5 2.5"/>',
  dash: '<path d="M5 20V11M12 20V4M19 20v-6"/>', report: '<path d="M6 3h8l4 4v14H6zM14 3v4h4M9 12h6M9 16h6"/>',
  tools: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
  back: '<path d="M15 5l-7 7 7 7"/>', plus: '<path d="M12 5v14M5 12h14"/>', x: '<path d="M6 6l12 12M18 6L6 18"/>', clock: '<circle cx="12" cy="13" r="8"/><path d="M12 9v4l3 2M9 2h6"/>'
};
const icon = n => `<svg viewBox="0 0 24 24" aria-hidden="true">${ico[n]}</svg>`;
const chip = (act, val, txt, on, extra = '') => `<button type="button" class="chip${on ? ' on' : ''}" data-act="${act}" data-v="${esc(val)}" aria-pressed="${!!on}" ${extra}>${esc(txt)}</button>`;
const seg = (act, opts, cur, name) => `<div class="seg" role="group" aria-label="${name}">${opts.map(([v, t]) => `<button type="button" data-act="${act}" data-v="${v}" aria-pressed="${v === cur}">${t}</button>`).join('')}</div>`;
const btn = (act, txt, cls = '', v = '') => `<button type="button" class="btn ${cls}" data-act="${act}" data-v="${esc(v)}">${txt}</button>`;
const lphText = f => f.lossLph == null ? '' : `${nice(f.lossLph)} l/h`;
const what = f => [f.type && label('type', f.type), f.material && f.material !== 'unknown' && label('material', f.material)].filter(Boolean).join(' · ') || 'Details not recorded';

let toastT;
function toast(msg, action, fn, ms = 5000) {
  clearTimeout(toastT);
  const t = $('#toast');
  t.innerHTML = `<span>${esc(msg)}</span>${action ? `<button type="button">${esc(action)}</button>` : ''}`;
  t.className = 'show';
  const hide = () => { t.className = ''; t.innerHTML = ''; };
  if (action) t.querySelector('button').onclick = () => { clearTimeout(toastT); hide(); fn(); };
  toastT = setTimeout(hide, ms);
}
function ask(title, body, buttons) {
  const d = $('#sheet');
  if (d.open) d.close();
  d.innerHTML = `<h2>${title}</h2><div class="sheet-body">${body}</div><div class="stack">${buttons.map(([v, t, c]) => `<button type="button" class="btn ${c || ''}" value="${v}">${t}</button>`).join('')}</div>`;
  return new Promise(ok => {
    let out = '';
    d.querySelectorAll('.stack button').forEach(b => b.onclick = () => { out = b.value; d.close(); });
    d.onclose = () => ok(out);
    d.showModal();
  });
}
const guard = fn => async (...a) => { try { await fn(...a); } catch (e) { console.error(e); toast('That could not be saved. Check the phone has free space, then try again.', null, null, 8000); } };

/* ---------- routing ---------- */
const TABS = [['log', 'Log'], ['calc', 'Calculator'], ['dash', 'Dashboard'], ['report', 'Report'], ['tools', 'Tools']];
const route = () => (location.hash.slice(1) || 'log').split('/');
const go = h => { if (location.hash === '#' + h) render(true); else location.hash = h; };
let lastRoute = '';
function render(top) {
  const [r, id] = route(), key = r + '/' + (id || '');
  if (r === 'find' ? borrow && borrow.key !== id : r !== 'calc') borrow = null;
  if (!borrow && lastRoute.startsWith('find/') && !lastRoute.endsWith('/new') && key !== lastRoute && form?.dirty) {
    kept = form; form = null;
    toast('Changes not saved', 'Go back', () => { form = kept; go('find/' + form.id); }, 7000);
  }
  if (r === 'find' && !(form && form.key === (id || 'new'))) openForm(id || 'new');
  const pages = { log: vLog, calc: vCalc, dash: vDash, report: vReport, tools: vTools, find: vForm, card: vCard };
  const page = pages[r] || vLog;
  view.innerHTML = page();
  view.className = 'p-' + r;
  document.body.classList.toggle('formed', r === 'find');
  drawTop(r); drawDock(r);
  if (top || key !== lastRoute) { scrollTo(0, 0); if (lastRoute) view.focus({ preventScroll: true }); }
  lastRoute = key;
  if (r === 'calc') calcOut();
  if (r === 'find') lossHint();
}
addEventListener('hashchange', () => render(true));

function drawTop(r) {
  const sub = { find: form?.id ? 'Edit find' : 'New find', card: 'Pipe reference' }[r];
  $('#top').innerHTML = `<div class="bar">${sub ? `<button type="button" class="icon" data-act="back" aria-label="Back">${icon('back')}</button><h1>${sub}</h1>` : `<h1>Leak Log</h1>`}${settings.timer ? `<div class="timer" id="timer"></div>` : ''}</div>`;
  drawTimer();
}
function drawDock(r) {
  $('#dock').innerHTML = r === 'find'
    ? `<div class="savebar">${btn('save', form.id ? 'Save changes' : 'Save find', 'go')}</div>`
    : `${r !== 'log' && r !== 'dash' ? '' : `<button type="button" class="new" data-act="new">${icon('plus')}New find</button>`}<nav aria-label="Main">${TABS.map(([k, t]) => `<a href="#${k}"${k === r || (r === 'card' && k === 'tools') ? ' aria-current="page"' : ''}>${icon(k)}<span>${t}</span></a>`).join('')}</nav>`;
}

/* ---------- timer: only timestamps are stored, so it survives lock, reload and restart ---------- */
const elapsed = () => timer ? Math.max(0, timer.acc + (timer.at ? Date.now() - timer.at : 0)) : 0;
const elapsedMin = () => Math.max(1, Math.round(elapsed() / 6e4));
const hms = ms => { const s = Math.floor(ms / 1000), p = n => String(n).padStart(2, '0'); return `${p(Math.floor(s / 3600))}:${p(Math.floor(s / 60) % 60)}:${p(s % 60)}`; };
function drawTimer() {
  const t = $('#timer'); if (!t) return;
  t.innerHTML = !timer ? `<button type="button" data-act="t-start">${icon('clock')}Start timer</button>`
    : `<output id="clock" class="${timer.at ? '' : 'paused'}" aria-label="Time on site">${hms(elapsed())}</output><button type="button" data-act="${timer.at ? 't-pause' : 't-start'}">${timer.at ? 'Pause' : 'Resume'}</button><button type="button" data-act="t-stop">Stop</button>`;
}
setInterval(() => { const c = $('#clock'); if (c && timer?.at) c.textContent = hms(elapsed()); }, 1000);
const setTimer = async t => { timer = t; await db.set('timer', t || undefined); drawTimer(); };

/* ---------- log ---------- */
function filtered() {
  const f = filter, r = range(f.period), q = f.q.trim().toLowerCase();
  const on = q || f.status || f.methods || f.material || f.type || f.period !== 'all';
  let a = on ? within(basis(), r) : finds;
  if (f.status) a = a.filter(x => f.status === 'finds' ? isFind(x) : x.status === f.status);
  if (f.methods) a = a.filter(x => x.methods.includes(f.methods));
  if (f.material) a = a.filter(x => x.material === f.material);
  if (f.type) a = a.filter(x => x.type === f.type);
  if (q) a = a.filter(x => (x.area + ' ' + x.notes).toLowerCase().includes(q));
  return sorted(a);
}
const STAT = [['finds', 'All finds'], ...OPTS.status], PER = [['week', 'This week'], ['month', 'This month'], ['all', 'All time']];
function listHtml() {
  const a = filtered();
  if (!a.length) return `<div class="empty"><p>${finds.length ? 'No finds match those filters.' : 'Nothing logged yet.'}</p><p class="muted">${finds.length ? '' : 'Tap New find after your next job. It takes under a minute.'}</p>${finds.length ? btn('f-clear', 'Clear filters') : ''}</div>`;
  let day = '', h = '';
  for (const f of a) {
    const d = dayOf(f.when);
    if (d !== day) { h += `<h3 class="day">${d === dayOf(localStamp()) ? 'Today' : asDate(d).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</h3>`; day = d; }
    h += `<a class="find" href="#find/${esc(f.id)}"><span class="row"><strong>${esc(f.area)}</strong><span class="st ${f.status}">${label('status', f.status)}</span></span><span class="sub">${esc(what(f))}</span><span class="row meta"><span>${f.when.slice(11)}${f.minutes ? ' · ' + mins(f.minutes) : ''}${f.sample ? ' <b class="sample">SAMPLE</b>' : ''}</span><b>${lphText(f)}</b></span></a>`;
  }
  return h;
}
function banners() {
  let h = '';
  if (waiting) h += `<div class="note"><p>A new version is ready.</p><div class="acts">${btn('update', 'Update now')}</div></div>`;
  if (isIOS && !installed() && !hideInstall) h += `<div class="note strong"><p><b>Add this to your Home Screen before you log anything.</b> On iPhone, finds saved here in Safari don't carry over to the installed app.</p><div class="acts">${btn('guide', 'Show me how')}${btn('hide-install', 'Not now', 'quiet')}</div></div>`;
  const r = real(), since = r.filter(f => !backup.last || f.updatedAt > backup.last);
  if (since.length) {
    const from = backup.last ? Date.parse(backup.last) : Math.min(...since.map(f => Date.parse(f.createdAt)));
    if (Date.now() - from >= 7 * 864e5 && Date.now() > backup.snooze) h += `<div class="note" id="backup-note"><p>${since.length} ${since.length === 1 ? 'find isn\'t' : 'finds aren\'t'} backed up. If the phone is lost, so are they.</p><div class="acts">${btn('json', 'Back up now')}${btn('snooze', 'Later', 'quiet')}</div></div>`;
  }
  if (hasSamples()) h += `<div class="note"><p>${r.length ? 'Sample finds are still in the log. They no longer count in your figures.' : 'These are sample finds, to show how it looks.'}</p><div class="acts">${btn('clear-samples', 'Clear sample data')}</div></div>`;
  return h;
}
function vLog() {
  const f = filter, tags = [f.period !== 'all' && ['period', PER.find(p => p[0] === f.period)[1]], f.status && ['status', STAT.find(p => p[0] === f.status)[1]], ...['methods', 'material', 'type'].map(k => f[k] && [k, label(k, f[k])])].filter(Boolean);
  const grp = (t, k, o) => `<fieldset><legend>${t}</legend><div class="chips">${o.map(([v, l]) => chip('f-set', v, l, f[k] === v, `data-k="${k}"`)).join('')}</div></fieldset>`;
  return `${banners()}<div class="search"><input type="search" data-f="q" value="${esc(f.q)}" placeholder="Search village or notes" aria-label="Search village or notes" enterkeyhint="search">${btn('f-open', 'Filters', f.open ? 'on' : '')}</div>
  ${tags.length ? `<div class="chips tags">${tags.map(([k, t]) => `<button type="button" class="chip on" data-act="f-off" data-v="${k}" aria-label="Remove filter ${esc(t)}">${esc(t)}${icon('x')}</button>`).join('')}</div>` : ''}
  ${f.open ? `<section class="panel">${grp('Period', 'period', PER)}${grp('Status', 'status', STAT)}${grp('Method', 'methods', OPTS.methods)}${grp('Pipe material', 'material', OPTS.material)}${grp('Leak type', 'type', OPTS.type)}${btn('f-open', 'Show results', 'go')}</section>` : ''}
  <div id="list">${listHtml()}</div>`;
}

/* ---------- find form ---------- */
function openForm(id) {
  if (id === 'new') { form = { key: 'new', id: null, d: blank() }; return; }
  const f = finds.find(x => x.id === id);
  if (!f) { form = { key: 'new', id: null, d: blank() }; history.replaceState(null, '', '#find/new'); return; }
  form = { key: id, id, d: structuredClone(f), dirty: false };
}
// The new-find draft is written on every change, so a lock or crash mid-form loses nothing.
let draftT;
const touch = () => { form.dirty = true; if (!form.id) { clearTimeout(draftT); draftT = setTimeout(() => form && !form.id && db.set('draft', form.d), 250); } };
const flushDraft = () => { if (form && !form.id && form.dirty) { clearTimeout(draftT); db.set('draft', form.d); } };
addEventListener('pagehide', flushDraft); document.addEventListener('visibilitychange', () => document.hidden && flushDraft());

function recentAreas() {
  const seen = [];
  for (const f of sorted(real())) if (!seen.some(a => a.toLowerCase() === f.area.toLowerCase())) seen.push(f.area);
  for (const a of AREAS) if (!seen.some(s => s.toLowerCase() === a.toLowerCase())) seen.push(a);
  return seen.slice(0, 6);
}
const POSTCODE = /\b[A-Z]{1,2}\d[A-Z\d]?\s*\d[A-Z]{2}\b/i;
function vForm() {
  const d = form.d, g = (t, k, opt) => `<fieldset><legend>${t}${opt ? ' <small>optional</small>' : ''}</legend><div class="chips">${OPTS[k].map(([v, l]) => chip('pick', v, l, Array.isArray(d[k]) ? d[k].includes(v) : d[k] === v, `data-k="${k}"`)).join('')}</div></fieldset>`;
  return `<form id="form" novalidate autocomplete="off">
  ${form.restored ? `<div class="note"><p>Picked up the find you hadn't finished.</p><div class="acts">${btn('fresh', 'Start again', 'quiet')}</div></div>` : ''}
  ${d.sample ? `<div class="note"><p>This is a sample find. It won't appear in reports.</p></div>` : ''}
  <fieldset><legend><label for="area">Area or village</label></legend><div class="chips">${recentAreas().map(a => chip('area', a, a, d.area.trim().toLowerCase() === a.toLowerCase())).join('')}</div>
  <input id="area" data-d="area" value="${esc(d.area)}" maxlength="60" placeholder="Or type a village" autocapitalize="words" enterkeyhint="done"><p class="err" id="area-err" hidden>Choose or type an area to save this find.</p></fieldset>
  ${g('Status', 'status')}${g('Leak type', 'type')}${g('Pipe material', 'material')}${g('Pipe size', 'size', 1)}${g('How you found it', 'methods')}${g('Surface', 'surface')}
  <fieldset><legend><label for="loss">Estimated loss (l/h)</label> <small>optional</small></legend><div class="inline"><input id="loss" data-d="lossLph" inputmode="decimal" value="${d._loss !== undefined ? esc(d._loss) : d.lossLph ?? ''}" placeholder="0">${btn('to-calc', 'Work it out')}</div><p class="hint" id="loss-hint"></p></fieldset>
  <fieldset><legend><label for="mins">Time spent (minutes)</label></legend>${timer && settings.timer ? `<div class="chips"><button type="button" class="chip wide" data-act="use-timer">Use timer: ${elapsedMin()} min</button></div>` : ''}<div class="chips six">${[15, 30, 45, 60, 90, 120].map(m => chip('mins', m, m, d.minutes === m)).join('')}</div>
  <input id="mins" data-d="minutes" inputmode="numeric" value="${d._mins !== undefined ? esc(d._mins) : d.minutes ?? ''}" placeholder="Other"><p class="err" id="mins-err" hidden>Enter whole minutes, such as 40.</p></fieldset>
  <fieldset><legend><label for="when">Date and time</label></legend><input id="when" type="datetime-local" data-d="when" value="${esc(d.when)}"><div class="chips">${[['0', 'Now'], ['30', '30 min ago'], ['60', '1 h ago'], ['120', '2 h ago']].map(([v, t]) => chip('ago', v, t)).join('')}</div><p class="err" id="when-err" hidden>Enter a date and time.</p></fieldset>
  <fieldset><legend><label for="notes">Notes</label> <small>optional</small></legend><textarea id="notes" data-d="notes" rows="3" maxlength="500">${esc(d.notes)}</textarea><p class="hint">Keep it general: no addresses, DMA codes or asset IDs.</p><p class="err" id="pc" ${POSTCODE.test(d.notes + ' ' + d.area) ? '' : 'hidden'}>That looks like a postcode. Take it out before saving.</p></fieldset>
  ${form.id ? `<div class="stack more">${btn('dup', 'Duplicate for a repeat visit')}${btn('del', 'Delete this find', 'danger')}</div>` : ''}</form>`;
}
function lossHint() {
  const h = $('#loss-hint'); if (!h) return;
  const v = parseNum($('#loss').value);
  h.className = Number.isNaN(v) || v < 0 ? 'err' : 'hint';
  h.textContent = v === null ? 'Leave blank if you can\'t estimate it.' : Number.isNaN(v) || v < 0 ? 'Enter a number, such as 300 or 12.5.' : `= ${nice(v * 24)} litres/day`;
}
const save = guard(async () => {
  const d = form.d, loss = parseNum($('#loss').value), min = parseNum($('#mins').value), bad = [];
  const flag = (id, on, el) => { $(id).hidden = !on; if (on) bad.push(el); };
  flag('#area-err', !d.area.trim(), '#area');
  if (Number.isNaN(loss) || loss < 0) bad.push('#loss');
  flag('#mins-err', Number.isNaN(min) || min < 0 || (min !== null && !Number.isInteger(min)), '#mins');
  flag('#when-err', !d.when, '#when');
  if (POSTCODE.test(d.notes + ' ' + d.area)) { $('#pc').hidden = false; bad.push(POSTCODE.test(d.area) ? '#area' : '#notes'); }
  if (bad.length) { const el = $(bad[0]); el.scrollIntoView({ block: 'center' }); el.focus({ preventScroll: true }); return; }
  const now = new Date().toISOString();
  const rec = clean({ ...d, lossLph: loss, minutes: min || null, id: form.id || uid(), sample: form.id ? d.sample : false, createdAt: form.id ? d.createdAt : now, updatedAt: now });
  const usedTimer = d._timer, wasNew = !form.id;
  await db.put(rec);
  if (wasNew) { clearTimeout(draftT); await db.set('draft', undefined); }
  if (usedTimer) await setTimer(null);
  await reload(); form = null; lastRoute = '';
  if (wasNew) filter = noFilter();
  location.replace('#log'); render(true);
  toast(wasNew ? 'Find saved' : 'Changes saved', null, null, 2500);
});

/* ---------- calculator ---------- */
function vCalc() {
  const c = calc, f = (k, t, im = 'decimal', ph = '') => `<div class="field"><label for="c-${k}">${t}</label><input id="c-${k}" data-c="${k}" inputmode="${im}" value="${esc(c[k])}" placeholder="${ph}"></div>`;
  const u = c.unit === 'm3' ? 'm³' : 'litres';
  return `<section class="calc">${seg('c-mode', [['readings', 'Two readings'], ['rate', 'Flow rate']], c.mode, 'Input type')}
  ${c.mode === 'readings' ? `${seg('c-unit', [['m3', 'm³'], ['l', 'Litres']], c.unit, 'Reading unit')}<div class="two">${f('start', `Start (${u})`, 'decimal', c.unit === 'm3' ? '1000.000' : '0')}${f('end', `End (${u})`, 'decimal', c.unit === 'm3' ? '1000.150' : '0')}</div>
  ${seg('c-time', [['minutes', 'Minutes'], ['clock', 'Clock times']], c.timeMode, 'Time input')}
  ${c.timeMode === 'minutes' ? f('minutes', 'Time between readings (min)', 'decimal', '30') : `<div class="two"><div class="field"><label for="c-t1">Start time</label><input id="c-t1" type="time" data-c="t1" value="${c.t1}"></div><div class="field"><label for="c-t2">End time</label><input id="c-t2" type="time" data-c="t2" value="${c.t2}"></div></div>`}`
    : `${seg('c-runit', [['lps', 'l/s'], ['m3h', 'm³/h']], c.rateUnit, 'Rate unit')}${f('rate', `Flow (${c.rateUnit === 'lps' ? 'l/s' : 'm³/h'})`, 'decimal', '0')}`}
  <div id="out" aria-live="polite"></div>
  <p class="hint">A meter or logger reading includes normal customer use. Take that off first if you want the leak alone.</p>${btn('c-clear', 'Clear', 'quiet')}</section>`;
}
function calcNow() {
  if (calc.mode === 'rate') return fromRate({ value: parseNum(calc.rate), unit: calc.rateUnit });
  const ck = clockMinutes(calc.t1, calc.t2), minutes = calc.timeMode === 'minutes' ? parseNum(calc.minutes) : ck.minutes;
  return { ...fromReadings({ start: parseNum(calc.start), end: parseNum(calc.end), unit: calc.unit, minutes }), rolled: calc.timeMode === 'clock' && ck.rolled, minutes };
}
const CALC_MSG = { incomplete: 'Fill in the figures above to see the flow.', invalid: 'Use plain numbers of zero or more, such as 1000.150.', time: 'The time between readings has to be more than zero.', negative: 'The end reading is lower than the start. Check they aren\'t swapped.' };
function calcOut() {
  const r = calcNow(), o = $('#out');
  if (!r.ok) { o.innerHTML = `<p class="${r.code === 'incomplete' ? 'wait' : 'wait bad'}">${CALC_MSG[r.code]}</p>`; return; }
  const cell = (v, u, id) => `<div><dt>${u}</dt><dd data-out="${id}">${v}</dd></div>`;
  o.innerHTML = `<dl class="out">${cell(nice(r.lph), 'l/h', 'lph')}${cell(nice(r.lpd), 'l/day', 'lpd')}${cell(num(r.lps, 3), 'l/s', 'lps')}${cell(num(r.m3d, r.m3d < 0.1 && r.m3d ? 3 : 1), 'm³/day', 'm3d')}</dl>
  ${r.lph ? `<p class="impact">About <b>${fmtHomes(r.homes)}</b> ${r.homes <= 1 ? 'home\'s' : 'homes\''} daily water use <small>estimate, at ${HOME_L_PER_DAY} litres per home per day</small></p>` : '<p class="impact">No flow between these readings.</p>'}
  ${r.rolled ? `<p class="hint">Counted past midnight: ${mins(r.minutes)}.</p>` : ''}${r.lph > 100000 ? '<p class="wait bad">That is a very large flow. Check the unit is right.</p>' : ''}
  ${r.lph ? btn('c-use', borrow ? 'Use in this find' : 'Use in new find', 'go') : ''}`;
}

/* ---------- dashboard ---------- */
function bars(title, k, data) {
  if (!data.length) return '';
  const max = data[0][1];
  return `<section class="bars"><h2>${title}</h2>${data.map(([v, n]) => `<button type="button" data-act="bar" data-k="${k}" data-v="${v}" aria-label="${esc(label(k, v))}: ${n}. Show in log"><span>${esc(label(k, v))}</span><i><b style="width:${n / max * 100}%"></b></i><strong>${n}</strong></button>`).join('')}</section>`;
}
function vDash() {
  const b = basis(), s = summary(within(b, range(dashPeriod))), t = trend(b), sampleOnly = !real().length && finds.length;
  const k = (v, l, x = '') => `<div class="kpi"><dt>${l}</dt><dd>${v}</dd>${x ? `<p>${x}</p>` : ''}</div>`;
  const arrow = t.diff > 0 ? `↑ ${t.diff}` : t.diff < 0 ? `↓ ${-t.diff}` : 'Same';
  return `${seg('d-per', PER, dashPeriod, 'Period')}${sampleOnly ? `<div class="note"><p>Showing sample finds. Your own figures take over from your first find.</p><div class="acts">${btn('clear-samples', 'Clear sample data')}</div></div>` : ''}
  ${s.jobs ? `<section class="hero"><h2>Estimated loss located</h2><p class="big">${num(s.lpd)}<small>litres/day</small></p><p>${num(s.lpd / 1000, 1)} m³/day, about ${fmtHomes(s.lpd / HOME_L_PER_DAY)} homes' daily use</p><p class="fine">Confirmed and repaired finds only. ${num(s.repairedLpd)} litres/day of it is repaired. Left running for a year, the total would be about ${num(s.lpd * 365 / 1000)} m³.</p></section>
  <dl class="kpis">${k(s.finds, 'Finds', s.notFound ? `plus ${s.notFound} with no leak found` : '')}${k(Math.round(s.rate * 100) + '%', 'Confirmed', `${s.proven} of ${s.jobs} jobs`)}${k(s.avgMin ? mins(s.avgMin) : '–', 'Average time', s.avgMin ? `from ${s.timed} timed` : 'none recorded')}${k(arrow, 'This week', `${t.cur} against ${t.prev} by this point last week`)}</dl>
  ${bars('Detection method', 'methods', s.methods)}${bars('Pipe material', 'material', s.materials)}${bars('Leak type', 'type', s.types)}` : `<div class="empty"><p>No finds in this period.</p>${dashPeriod !== 'all' ? btn('d-per', 'Show all time', '', 'all') : ''}</div>`}`;
}

/* ---------- report ---------- */
function repText() {
  if (rep.key === 'custom' && (!rep.from || !rep.to)) return null;
  if (rep.key === 'custom' && rep.from > rep.to) return false;
  return report(rep.style, rep.key, range(rep.key, new Date(), rep), real());
}
function repOut() {
  const t = repText();
  if (!real().length) return `<div class="empty"><p>Log a find to build a report.</p><p class="muted">Sample finds are never put in a report, so nothing made up can reach a manager.</p></div>`;
  if (t === null) return '<p class="wait">Choose both dates.</p>';
  if (t === false) return '<p class="wait bad">The start date is after the end date.</p>';
  return `<label for="rep" class="lab">Text to send <small>you can edit it here</small></label><textarea id="rep" class="rep" rows="${rep.style === 'quick' ? 7 : 16}">${esc(t)}</textarea><div class="stack">${btn('r-copy', 'Copy text', 'go')}${navigator.share ? btn('r-share', 'Share') : ''}</div>`;
}
function vReport() {
  return `<div class="chips">${[['week', 'This week'], ['lastweek', 'Last week'], ['month', 'This month'], ['custom', 'Custom']].map(([v, t]) => chip('r-key', v, t, rep.key === v)).join('')}</div>
  ${rep.key === 'custom' ? `<div class="two"><div class="field"><label for="r-from">From</label><input id="r-from" type="date" data-r="from" value="${rep.from}"></div><div class="field"><label for="r-to">To</label><input id="r-to" type="date" data-r="to" value="${rep.to}"></div></div>` : ''}
  ${seg('r-style', [['quick', 'Teams update'], ['full', '1-to-1 summary']], rep.style, 'Report style')}<div id="rep-out">${repOut()}</div>`;
}

/* ---------- tools ---------- */
function vTools() {
  const last = backup.last ? longDate(localStamp(new Date(backup.last))) : 'never';
  const tog = (k, t, x) => `<button type="button" class="toggle" role="switch" aria-checked="${settings[k]}" data-act="toggle" data-v="${k}"><span><b>${t}</b><small>${x}</small></span><i></i></button>`;
  return `<section><h2>Display</h2>${seg('mode', [['day', 'Daylight'], ['dark', 'Dark'], ['night', 'Night shift']], settings.mode, 'Display mode')}</section>
  ${settings.card ? `<section><h2>Reference</h2><a class="linkrow" href="#card"><b>Pipe and acoustic card</b><small>Correlator velocities and methods by material</small></a></section>` : ''}
  <section><h2>Backup</h2><p class="muted">Last backup: ${last}. Finds are stored only on this phone${persisted === false ? ', and the phone hasn\'t promised to protect them, so back up often' : ''}.</p><div class="stack">${btn('json', 'Back up everything', 'go')}${btn('import', 'Restore from a backup')}${btn('csv', 'Export for Excel (CSV)')}</div><input type="file" id="file" accept=".json,application/json" hidden></section>
  <section><h2>Install</h2><div class="stack">${btn('guide', 'How to add it to your Home Screen')}</div></section>
  <section><h2>About</h2><p>Leak Log is a personal tool. It isn't connected to any employer system, and nothing leaves the phone unless you export or share it.</p><p class="muted">Two extras were added on top of the original idea. Turn either off if you don't use it.</p>${tog('timer', 'Job timer', 'Start and stop at the top of the screen')}${tog('card', 'Pipe and acoustic card', 'Offline quick reference')}<p class="muted">Version ${VERSION}</p></section>
  <section><h2>Clear data</h2><div class="stack">${hasSamples() ? btn('clear-samples', 'Clear sample data') : ''}${btn('wipe', 'Delete every find', 'danger')}</div></section>`;
}
function vCard() {
  return `<p>Typical guide ranges, <b>not site-calibrated values</b>. Measure the velocity on site where you can.</p>${ACOUSTIC.map(([m, v, c, how]) => `<section class="ac"><h2>${label('material', m)}</h2><p class="vel">${v}<small>m/s</small></p><p><b>Sound:</b> ${c}</p><p><b>Try first:</b> ${how}</p></section>`).join('')}
  <p class="muted">Bigger pipes and thinner walls give slower velocities. Metal, asbestos cement and lead ranges are calculated from typical pipe stiffness and wall thickness, and the metals agree with the figure of about 1,200 m/s in published leak detection guides. Plastic ranges come from published correlator tables and field tests. If your correlator or your training says otherwise, go with that. Repair clamps and plastic inserts change the velocity along a run.</p>`;
}
function guide() {
  const inst = installed() ? '<p><b>It\'s already installed on this phone.</b></p>' : '';
  return ask('Add to your Home Screen', `${inst}<h3>iPhone (Safari)</h3><ol><li>Open the link in Safari.</li><li>Tap the Share button, which may be behind the three dots.</li><li>Scroll down and tap <b>Add to Home Screen</b>.</li><li>If you see <b>Open as Web App</b>, leave it on. Tap <b>Add</b>.</li></ol><p>Do this before logging. Finds saved in Safari don't move across.</p><h3>Android (Chrome)</h3><ol><li>Open the link in Chrome.</li><li>Tap the three dots, then <b>Add to Home screen</b> or <b>Install app</b>.</li><li>Tap <b>Install</b>.</li></ol><p>Open it once from the new icon while you have signal. After that it works with none.</p>`, [...(installEvt ? [['install', 'Install now', 'go']] : []), ['', 'Close']])
    .then(v => { if (v === 'install') { installEvt.prompt(); installEvt = null; } });
}

/* ---------- files ---------- */
async function give(name, body, type) {
  const file = new File([body], name, { type });
  if (isIOS && navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); return true; } catch (e) { if (e.name === 'AbortError') return false; }
  }
  const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = name; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  return true;
}
const stampName = () => localStamp().replace('T', '-').replace(':', '');
async function doImport(file) {
  const r = readBackup(await file.text(), finds);
  if (!r.ok) return void ask('That isn\'t a Leak Log backup', '<p>Choose the .json file made by "Back up everything". Nothing has been changed.</p>', [['', 'Close']]);
  const dup = r.finds.length - r.fresh.length;
  const v = await ask('Restore from backup', `<p id="imp"><b>${r.finds.length} ${r.finds.length === 1 ? 'find' : 'finds'}</b> in this backup${r.exportedAt && !isNaN(Date.parse(r.exportedAt)) ? ', made ' + longDate(localStamp(new Date(r.exportedAt))) : ''}. ${r.fresh.length} new, ${dup} already on this phone${r.bad ? `, ${r.bad} unreadable and left out` : ''}.</p><p>Merging keeps what's on the phone and adds the new ones. Replacing removes the ${finds.length} on this phone first.</p>`, [['merge', `Merge (add ${r.fresh.length})`, 'go'], ['', 'Cancel'], ...(r.finds.length ? [['replace', 'Replace all', 'danger']] : [])]);
  if (!v) return;
  const before = finds;
  if (v === 'merge') await db.put(...r.fresh); else await db.replaceAll(r.finds);
  await reload(); render();
  toast(v === 'merge' ? `${r.fresh.length} added` : `Restored ${r.finds.length}`, 'Undo', guard(async () => { await db.replaceAll(before); await reload(); render(); }));
}

/* ---------- actions ---------- */
const newFind = async patch => {
  const d = form && !form.id && form.dirty ? form.d : await db.get('draft');
  form = { key: 'new', id: null, d: d || blank(), dirty: !!(d || patch), restored: !!d && !patch };
  if (patch) { Object.assign(form.d, patch); touch(); }
  go('find/new');
};
const act = {
  back: () => { if (form && !form.id) flushDraft(); history.length > 1 ? history.back() : go('log'); },
  new: () => newFind(), save,
  fresh: guard(async () => { clearTimeout(draftT); await db.set('draft', undefined); form = { key: 'new', id: null, d: blank() }; render(true); }),
  pick: (v, b) => {
    const d = form.d, k = b.dataset.k;
    if (Array.isArray(d[k])) d[k] = d[k].includes(v) ? d[k].filter(x => x !== v) : [...d[k], v];
    else d[k] = d[k] === v && k !== 'status' ? '' : v;
    b.parentNode.querySelectorAll('.chip').forEach(c => { const on = [].concat(d[k]).includes(c.dataset.v); c.classList.toggle('on', on); c.setAttribute('aria-pressed', on); });
    touch();
  },
  area: v => { form.d.area = v; $('#area').value = v; syncArea(); touch(); },
  mins: v => setMins(+v, false),
  'use-timer': () => { setMins(elapsedMin(), true); toast('Time filled in. The timer stops when you save.', null, null, 3000); },
  ago: v => { const s = localStamp(new Date(Date.now() - v * 6e4)); form.d.when = s; $('#when').value = s; touch(); },
  'to-calc': () => { borrow = form.id ? form : null; go('calc'); },
  dup: guard(async () => {
    const { area, material, size, type, methods, surface } = form.d;
    form = { key: 'new', id: null, d: { ...blank(), area, material, size, type, methods: [...methods], surface }, dirty: true };
    touch(); lastRoute = ''; location.replace('#find/new'); render(true);
    toast('Copied. Loss, time and notes are left blank for this visit.');
  }),
  del: guard(async () => {
    const f = finds.find(x => x.id === form.id);
    await db.del(f.id); await reload(); form = null; lastRoute = ''; location.replace('#log'); render(true);
    toast('Find deleted', 'Undo', guard(async () => { await db.put(f); await reload(); render(); }));
  }),
  't-start': guard(() => setTimer({ acc: timer?.acc || 0, at: Date.now() })),
  't-pause': guard(() => setTimer({ acc: elapsed(), at: null })),
  't-stop': guard(async () => {
    const inForm = route()[0] === 'find', v = await ask('Stop the timer?', `<p class="big">${mins(elapsedMin())}<small>on site</small></p>`, [['use', inForm ? 'Use in this find' : 'Use in new find', 'go'], ['', 'Keep timing'], ['drop', 'Discard time', 'danger']]);
    if (!v) return;
    const m = elapsedMin(); await setTimer(null);
    if (v === 'use') { if (inForm) setMins(m, false); else await newFind({ minutes: m, _mins: undefined }); }
  }),
  'f-open': () => { filter.open = !filter.open; render(true); },
  'f-set': (v, b) => { const k = b.dataset.k; filter[k] = filter[k] === v ? (k === 'period' ? 'all' : '') : v; render(); },
  'f-off': v => { filter[v] = v === 'period' ? 'all' : ''; render(); },
  'f-clear': () => { filter = noFilter(); render(); },
  'c-mode': v => { calc.mode = v; render(); }, 'c-unit': v => { calc.unit = v; render(); }, 'c-time': v => { calc.timeMode = v; render(); }, 'c-runit': v => { calc.rateUnit = v; render(); },
  'c-clear': () => { calc = { ...calc, start: '', end: '', minutes: '', t1: '', t2: '', rate: '' }; render(); },
  'c-use': () => {
    const patch = { lossLph: round(calcNow().lph, 1), _loss: undefined };
    if (!borrow) return newFind(patch);
    form = borrow; borrow = null; Object.assign(form.d, patch); touch(); go('find/' + form.id);
  },
  'd-per': v => { dashPeriod = v; render(); },
  bar: (v, b) => { filter = { ...noFilter(), period: dashPeriod, status: 'finds', [b.dataset.k]: v }; go('log'); },
  'r-key': v => { rep.key = v; render(); }, 'r-style': v => { rep.style = v; render(); },
  'r-copy': async () => {
    const t = $('#rep');
    try { await navigator.clipboard.writeText(t.value); } catch { t.select(); document.execCommand('copy'); }
    toast('Copied. Paste it into Teams or email.', null, null, 3000);
  },
  'r-share': () => navigator.share({ text: $('#rep').value }).catch(() => {}),
  mode: guard(async v => { settings.mode = v; applyMode(); await db.set('settings', settings); render(); }),
  toggle: guard(async v => { settings[v] = !settings[v]; await db.set('settings', settings); render(); }),
  guide, 'hide-install': () => { hideInstall = true; render(); },
  json: guard(async () => { if (await give(`leak-log-backup-${stampName()}.json`, makeBackup(finds), 'application/json')) { backup = { last: new Date().toISOString(), snooze: 0 }; await db.set('backup', backup); render(); toast('Backup made. Keep a copy off this phone.'); } }),
  csv: guard(async () => { const r = sorted(real()); if (!r.length) return toast('No finds of your own to export yet.'); if (await give(`leak-log-${stampName()}.csv`, makeCsv(r), 'text/csv')) toast('Spreadsheet file made.'); }),
  import: () => $('#file').click(),
  snooze: guard(async () => { backup.snooze = Date.now() + 2 * 864e5; await db.set('backup', backup); render(); }),
  'clear-samples': guard(async () => { await db.del(...finds.filter(f => f.sample).map(f => f.id)); await reload(); render(); toast('Sample data cleared', null, null, 3000); }),
  wipe: guard(async () => {
    if (!finds.length) return toast('There are no finds to delete.');
    const v = await ask('Delete every find?', `<p>This removes all ${finds.length} from this phone. Make a backup first if you might want them.</p>`, [['', 'Keep them'], ['yes', 'Delete everything', 'danger']]);
    if (v !== 'yes') return;
    const before = finds; await db.replaceAll([]); await reload(); render();
    toast('All finds deleted', 'Undo', guard(async () => { await db.replaceAll(before); await reload(); render(); }));
  }),
  update: () => waiting?.postMessage('update')
};
function setMins(m, fromTimer) {
  const d = form.d; d.minutes = m; delete d._mins; d._timer = fromTimer; $('#mins').value = m; syncMins(); touch();
}
const syncMins = () => view.querySelectorAll('[data-act="mins"]').forEach(c => { const on = +c.dataset.v === form.d.minutes; c.classList.toggle('on', on); c.setAttribute('aria-pressed', on); });
const syncArea = () => { $('#area-err').hidden = true; view.querySelectorAll('[data-act="area"]').forEach(c => { const on = c.dataset.v.toLowerCase() === form.d.area.trim().toLowerCase(); c.classList.toggle('on', on); c.setAttribute('aria-pressed', on); }); };

document.addEventListener('click', e => { const b = e.target.closest('[data-act]'); if (b) act[b.dataset.act]?.(b.dataset.v, b); });
document.addEventListener('submit', e => { e.preventDefault(); document.activeElement?.blur(); });
document.addEventListener('input', e => {
  const t = e.target, { d, c, f, r } = t.dataset;
  if (d) {
    const D = form.d;
    if (d === 'lossLph') { D._loss = t.value; const v = parseNum(t.value); D.lossLph = v >= 0 && v !== null ? v : null; lossHint(); }
    else if (d === 'minutes') { D._mins = t.value; const v = parseNum(t.value); D.minutes = v > 0 ? v : null; D._timer = false; $('#mins-err').hidden = true; syncMins(); }
    else D[d] = t.value;
    if (d === 'area') syncArea();
    if (d === 'area' || d === 'notes') $('#pc').hidden = !POSTCODE.test(D.notes + ' ' + D.area);
    touch();
  } else if (c) { calc[c] = t.value; calcOut(); }
  else if (f) { filter.q = t.value; $('#list').innerHTML = listHtml(); }
  else if (r) { rep[r] = t.value; $('#rep-out').innerHTML = repOut(); }
});
document.addEventListener('change', e => { if (e.target.id === 'file' && e.target.files[0]) { const f = e.target.files[0]; e.target.value = ''; guard(doImport)(f); } });

function applyMode() {
  document.documentElement.dataset.mode = settings.mode;
  document.querySelector('meta[name=theme-color]').content = settings.mode === 'night' ? '#000000' : settings.mode === 'dark' ? '#0d171e' : '#0b2433';
  try { localStorage.setItem('mode', settings.mode); } catch {}
}

/* ---------- start ---------- */
addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvt = e; });
async function start() {
  try {
    await db.open();
    settings = { ...settings, ...(await db.get('settings')) }; backup = { ...backup, ...(await db.get('backup')) }; timer = await db.get('timer') || null;
    if (!await db.get('seeded')) { await db.put(...samples()); await db.set('seeded', true); }
    await reload();
    const draft = await db.get('draft');
    if (draft && route().join('/') === 'find/new') form = { key: 'new', id: null, d: draft, dirty: true, restored: true };
  } catch (e) {
    console.error(e);
    view.innerHTML = '<div class="empty"><p>This browser won\'t let Leak Log store anything.</p><p class="muted">Private browsing is the usual cause. Open it in a normal tab, or free up space on the phone.</p></div>';
    return;
  }
  applyMode(); render();
  try { persisted = await navigator.storage?.persisted?.() || await navigator.storage?.persist?.() || false; } catch { persisted = false; }
  if (route()[0] === 'tools') render();
  if ('serviceWorker' in navigator) {
    let had = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (had) { flushDraft(); location.reload(); } had = true; });
    try {
      const reg = await navigator.serviceWorker.register('sw.js');
      const ready = w => { if (navigator.serviceWorker.controller) { waiting = w; if (route()[0] === 'log') render(); } };
      if (reg.waiting) ready(reg.waiting);
      reg.addEventListener('updatefound', () => { const w = reg.installing; w.addEventListener('statechange', () => w.state === 'installed' && ready(w)); });
    } catch (e) { console.warn('Offline mode unavailable', e); }
  }
}
start();
