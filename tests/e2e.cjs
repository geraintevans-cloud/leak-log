const { chromium } = require('playwright'); const http = require('http'), fs = require('fs'), path = require('path'), assert = require('assert');
const root = path.join(__dirname, '../app'), shots = path.join(__dirname, 'shots'); fs.mkdirSync(shots, { recursive: true });
const types = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const srv = http.createServer((q, s) => { let f = path.join(root, decodeURIComponent(q.url.split('?')[0])); if (f.endsWith('/')) f += 'index.html'; fs.readFile(f, (e, b) => { s.writeHead(e ? 404 : 200, { 'content-type': types[path.extname(f)] || 'text/plain' }); s.end(b); }); });
let n = 0; const ok = m => console.log('ok', ++n, m);
srv.listen(8123, async () => {
  const b = await chromium.launch(); const errs = [], ext = [];
  try {
    const cx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, acceptDownloads: true, locale: 'en-GB', timezoneId: 'Europe/London', permissions: ['clipboard-read', 'clipboard-write'] });
    const p = await cx.newPage(); p.setDefaultTimeout(6000);
    p.on('console', m => m.type() === 'error' && errs.push(m.text())); p.on('pageerror', e => errs.push(String(e))); p.on('request', r => { if (!/^(http:\/\/localhost:8123|data:|blob:)/.test(r.url())) ext.push(r.url()); });
    const A = (a, v) => p.locator(`[data-act="${a}"]${v !== undefined ? `[data-v="${v}"]` : ''}`).first();
    const tab = async t => { await p.locator(`nav a[href="#${t}"]`).click(); await p.waitForSelector('main.p-' + t); }; const shot = x => p.screenshot({ path: `${shots}/${x}.png` });
    const audit = async w => {
      const r = await p.evaluate(() => ({ over: document.documentElement.scrollWidth - innerWidth, small: [...document.querySelectorAll('button,a,input:not([hidden]),textarea')].filter(e => { const q = e.getBoundingClientRect(); return q.width && (q.height < 47.5 || q.width < 44); }).map(e => e.outerHTML.slice(0, 90)) }));
      assert.ok(r.over <= 0, w + ' overflows by ' + r.over); assert.deepEqual(r.small, [], w + ' small targets');
    };
    const count = () => p.locator('.find').count();
    await p.goto('http://localhost:8123/'); await p.waitForSelector('.find'); assert.equal(await count(), 6); ok('sample data on first launch'); await shot('log'); await audit('log');
    await tab('dash'); await shot('dash'); await audit('dash'); await tab('report'); assert.match(await p.textContent('#rep-out'), /Sample finds are never/); ok('samples kept out of reports');
    // add
    let taps = 0; const T = async l => { taps++; await l.click(); };
    await tab('log'); await T(A('new')); await p.waitForSelector('#form'); await shot('form'); await audit('form');
    await A('save').click(); assert.ok(await p.isVisible('#area-err')); ok('area is required');
    await T(A('area', 'Pwllheli')); await T(A('pick', 'confirmed')); await T(A('pick', 'joint')); await T(A('pick', 'cast_iron')); await T(A('pick', 'correlator')); await T(A('pick', 'stick')); await T(A('pick', 'road')); await p.fill('#loss', '750'); taps++; assert.match(await p.textContent('#loss-hint'), /18,000/);
    await T(A('mins', '45')); await p.fill('#notes', 'near LL53 5AA'); assert.ok(await p.isVisible('#pc')); await A('save').click(); assert.ok(await p.isVisible('#form')); ok('postcode is stopped'); await p.fill('#notes', '=1+1 <b>x</b>');
    await p.waitForTimeout(350); await p.reload(); await p.waitForSelector('#form'); assert.equal(await p.inputValue('#loss'), '750'); assert.equal(await p.locator('.chip.on[data-v="cast_iron"]').count(), 1); ok('half-finished find survives reload');
    await T(A('save')); await p.waitForSelector('.find'); assert.equal(await count(), 7); ok(`find added in ${taps} taps`);
    await p.reload(); await p.waitForSelector('.find'); assert.equal(await count(), 7); ok('persists across reload');
    // edit, dirty-leave, duplicate, delete + undo
    const mine = () => p.locator('.find', { hasText: '750 l/h' }).first();
    await mine().click(); await A('pick', 'repaired').click(); await A('save').click(); await p.waitForSelector('.st.repaired'); ok('edit saves');
    await mine().click(); await p.fill('#loss', '1'); await A('back').click(); await p.click('#toast button'); assert.equal(await p.inputValue('#loss'), '1'); await p.fill('#loss', '750'); await A('save').click(); ok('unsaved edit can be recovered');
    await mine().click(); await A('dup').click(); await p.waitForTimeout(200); assert.equal(await p.inputValue('#area'), 'Pwllheli'); assert.equal(await p.inputValue('#loss'), ''); await shot('dup'); await A('save').click(); await p.waitForSelector('.find'); assert.equal(await count(), 8); ok('duplicate leaves loss blank');
    await mine().click(); await A('del').click(); await p.waitForSelector('#toast.show button'); assert.equal(await count(), 7); await p.click('#toast button'); await p.waitForTimeout(200); assert.equal(await count(), 8); assert.equal(await mine().count(), 1); ok('delete and undo');
    // calculator
    await tab('calc'); await p.fill('#c-start', '1000.000'); await p.fill('#c-end', '1000.150'); await p.fill('#c-minutes', '30'); const out = k => p.textContent(`[data-out="${k}"]`);
    assert.deepEqual([await out('lph'), await out('lpd'), await out('m3d'), await out('lps')], ['300', '7,200', '7.2', '0.083']); ok('calculator test case on screen'); await shot('calc'); await audit('calc');
    await p.fill('#c-end', '999'); assert.match(await p.textContent('#out'), /lower than the start/); await p.fill('#c-end', '1000.15'); await p.fill('#c-minutes', '0'); assert.match(await p.textContent('#out'), /more than zero/);
    await A('c-time', 'clock').click(); await p.fill('#c-t1', '23:50'); await p.fill('#c-t2', '00:20'); assert.equal(await out('lph'), '300'); assert.match(await p.textContent('#out'), /past midnight/); ok('guards and midnight rollover');
    await A('c-use').click(); await p.waitForSelector('#form'); assert.equal(await p.inputValue('#loss'), '300'); ok('Use in new find pre-fills l/h'); await A('area', 'Bangor').click(); await A('save').click(); await p.waitForSelector('.find');
    await mine().click(); await A('to-calc').click(); assert.match(await A('c-use').textContent(), /this find/); await A('c-use').click(); assert.equal(await p.inputValue('#loss'), '300'); assert.match(await p.textContent('h1'), /Edit/); await p.fill('#loss', '750'); await A('save').click(); await p.waitForSelector('.find'); ok('calculator returns to the find being edited');
    // timer
    await A('t-start').click(); await p.waitForTimeout(1200); await p.reload(); await p.waitForSelector('#clock'); await p.waitForTimeout(2100); assert.ok(await p.textContent('#clock') >= '00:00:02'); await A('t-pause').click(); const c1 = await p.textContent('#clock'); await p.waitForTimeout(1300); assert.equal(await p.textContent('#clock'), c1); await A('t-start').click(); await A('t-stop').click(); await shot('stop'); await p.click('dialog button[value=use]'); await p.waitForSelector('#form'); assert.equal(await p.inputValue('#mins'), '1'); await audit('timer form'); await p.waitForTimeout(300);
    await A('back').click(); ok('timer survives reload, pauses, fills time');
    // dashboard filter + report
    await tab('dash'); await p.waitForSelector('.bars'); await shot('dash-real'); await A('bar', 'cast_iron').click(); await p.waitForSelector('.tags'); assert.equal(await count(), 2); ok('tapping a bar filters the log'); await A('f-open').click(); await shot('filters'); await audit('filters'); await A('f-open').click(); await p.fill('[data-f=q]', 'zzz'); assert.equal(await count(), 0); await A('f-clear').click();
    await tab('report'); const q = await p.inputValue('#rep'); console.log(q); assert.match(q, /3 finds/); await A('r-copy').click(); assert.equal(await p.evaluate(() => navigator.clipboard.readText()), q); await A('r-style', 'full').click(); await A('r-key', 'month').click(); console.log(await p.inputValue('#rep')); await shot('report'); await audit('report'); await A('r-key', 'custom').click(); await p.fill('#r-from', '2026-01-02'); await p.fill('#r-to', '2026-01-01'); assert.match(await p.textContent('#rep-out'), /after the end/); ok('reports, copy and custom range');
    // clear samples only
    await tab('log'); assert.equal(await count(), 9); await A('clear-samples').click(); await p.waitForTimeout(200); assert.equal(await count(), 3); await p.reload(); await p.waitForSelector('.find'); assert.equal(await count(), 3); ok('clear samples keeps own finds, and they stay gone');
    // backup round trip
    const dump = () => p.evaluate(() => new Promise(r => { const o = indexedDB.open('leak-log'); o.onsuccess = () => { o.result.transaction('finds').objectStore('finds').getAll().onsuccess = e => { o.result.close(); r(e.target.result); }; }; }));
    const before = await dump(); await tab('tools'); await shot('tools'); await audit('tools');
    let [d] = await Promise.all([p.waitForEvent('download'), A('json').click()]); const jf = path.join(shots, d.suggestedFilename()); await d.saveAs(jf); assert.match(d.suggestedFilename(), /^leak-log-backup-\d{4}-\d\d-\d\d-\d{4}\.json$/);
    [d] = await Promise.all([p.waitForEvent('download'), A('csv').click()]); await d.saveAs(shots + '/x.csv'); assert.ok(fs.readFileSync(shots + '/x.csv', 'utf8').includes(`"'=1+1 <b>x</b>"`));
    await A('wipe').click(); await p.click('dialog button[value=yes]'); await p.waitForTimeout(200); assert.equal((await dump()).length, 0);
    await p.setInputFiles('#file', jf); await p.waitForSelector('#imp'); await shot('import'); await p.click('dialog button[value=merge]'); await p.waitForTimeout(300); assert.deepEqual(await dump(), before); ok('export, wipe, import restores exact records');
    await p.setInputFiles('#file', jf); await p.getByText('0 new, 3 already').waitFor(); await p.click('dialog button[value=replace]'); await p.waitForTimeout(300); assert.deepEqual(await dump(), before); await p.setInputFiles('#file', shots + '/x.csv'); await p.getByText("isn't a Leak Log backup").waitFor(); await p.click('dialog .stack button'); ok('merge skips duplicates, replace works, bad file refused');
    // modes
    for (const m of ['dark', 'night']) { await tab('tools'); await A('mode', m).click(); await tab('dash'); await shot(m + '-dash'); await tab('log'); await shot(m + '-log'); await A('new').click(); await p.waitForSelector('#form'); await p.waitForTimeout(150); await A('pick', 'pvc').click(); await shot(m + '-form'); await A('fresh').count() && await A('fresh').click(); await A('back').click(); }
    await p.reload(); await p.waitForSelector('.find'); assert.equal(await p.getAttribute('html', 'data-mode'), 'night'); ok('three modes, remembered');
    // contrast in every mode
    for (const m of ['day', 'dark', 'night']) { const bad = await p.evaluate(m => { document.documentElement.dataset.mode = m; const c = getComputedStyle(document.documentElement), g = v => c.getPropertyValue('--' + v).trim(), L = h => { h = h.replace(/^#(.)(.)(.)$/, '#$1$1$2$2$3$3'); const a = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255).map(x => x <= .03928 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4); return .2126 * a[0] + .7152 * a[1] + .0722 * a[2]; }; return [['ink', 'bg'], ['ink', 'card'], ['mute', 'bg'], ['mute', 'card'], ['on-pri', 'pri'], ['on-hi', 'hi'], ['bad', 'card'], ['bad', 'bad-bg'], ['ok', 'ok-bg'], ['warn', 'warn-bg'], ['ink', 'warn-bg'], ['ink', 'tint'], ['pri', 'card'], ['top-ink', 'top-btn']].map(([a, b]) => { const x = L(g(a)), y = L(g(b)); return [a, b, +((Math.max(x, y) + .05) / (Math.min(x, y) + .05)).toFixed(2)]; }).filter(r => r[2] < 4.5); }, m); console.log(m, 'contrast below 4.5:', JSON.stringify(bad)); assert.equal(bad.length, 0); } ok('contrast');
    // backup reminder
    await p.evaluate(() => new Promise(r => { const o = indexedDB.open('leak-log'); o.onsuccess = () => { const t = o.result.transaction('kv', 'readwrite'); t.objectStore('kv').put({ last: '2026-01-01T00:00:00.000Z', snooze: 0 }, 'backup'); t.oncomplete = () => { o.result.close(); r(); }; }; })); await p.reload(); await p.waitForSelector('#backup-note'); await A('snooze').click(); await p.waitForTimeout(250); assert.equal(await p.locator('#backup-note').count(), 0); ok('backup reminder shows and dismisses');
    // offline
    await p.evaluate(() => navigator.serviceWorker.ready); await p.reload(); srv.closeAllConnections(); await new Promise(r => srv.close(r)); await cx.setOffline(true); await p.goto('http://localhost:8123/#card'); await p.waitForSelector('.ac'); await shot('card'); await audit('card'); await p.reload(); await p.waitForSelector('.ac'); await tab('log'); assert.equal(await count(), 3); await A('new').click(); await A('area', 'Bangor').click(); await A('save').click(); await p.waitForSelector('.find'); await p.waitForTimeout(200); assert.equal(await count(), 4); ok('loads, reloads and saves with the server switched off');
    // narrow phone
    await p.setViewportSize({ width: 320, height: 640 }); for (const r of ['log', 'calc', 'dash', 'report', 'tools', 'card']) { await p.goto('http://localhost:8123/#' + r); await audit(r + ' 320px'); } await tab('log'); await A('t-start').click(); await audit('320 timer'); await shot('narrow'); ok('no overflow at 320px');
    assert.deepEqual(ext, []); assert.deepEqual(errs, []); ok('zero console errors, zero outside requests');
  } catch (e) { console.error('FAIL', e, errs); process.exitCode = 1; } finally { await b.close(); srv.close(); }
});
