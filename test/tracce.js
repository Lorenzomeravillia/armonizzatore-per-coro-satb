// Importando un MIDI con più tracce si apre la scelta della melodia: ogni traccia si ascolta (▶, poi Ferma) e
// «Melodia» la sceglie. Il file è un corale esportato dall'app (una traccia per voce). Esce con codice 1 se qualcosa non va.
const { chromium, devices } = require('playwright');
const path = require('path');
for (const f of ['theory', 'harmonize', 'parsers', 'exporters', 'arrange']) require(path.join(__dirname, '../js', f + '.js'));
const S = globalThis.SATB;
let bad = 0;
const check = (c, msg) => { if (!c) { bad++; console.log('ERRORE', msg); } };
const song = S.parsers.parseABC('X:1\nM:4/4\nL:1/4\nK:G\n"G"G G "C"E "D"D | "G"G A "Em"B "D"A | "C"c B "Am"A "D"G | "G"G4 |]');
const res = S.engine.harmonize(song, {});
const mid = Buffer.from(S.exporters.toMIDI(song, res));
(async () => {
  const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  for (const [name, opt] of [['desktop', { viewport: { width: 1280, height: 860 } }], ['iphone', devices['iPhone 13']]]) {
    const page = await (await browser.newContext(opt)).newPage();
    const errs = []; page.on('pageerror', e => errs.push(e.message));
    await page.goto('file://' + path.resolve(__dirname, '../index.html'));
    await page.waitForTimeout(1200);
    await page.setInputFiles('#file', { name: 'corale.mid', mimeType: 'audio/midi', buffer: mid });
    await page.waitForTimeout(2000);
    check(await page.$eval('#dlgTracks', d => d.open), name + ': la scelta della traccia non si apre');
    const rows = await page.$$eval('#trkList li', l => l.map(x => ({ cur: x.getAttribute('aria-current'), t: x.querySelector('b').textContent })));
    check(rows.length === 4 && rows[0].cur === 'true' && rows[0].t === 'Soprano', name + ': tracce ' + JSON.stringify(rows));
    await page.click('#trkList li:nth-child(2) .tplay');
    await page.waitForTimeout(800);
    check(await page.$eval('#trkList li:nth-child(2) .tplay', b => b.getAttribute('aria-label')) === 'Ferma', name + ': l\'ascolto della traccia non parte');
    await page.click('#trkList li:nth-child(2) .tplay');
    check(/^Ascolta/.test(await page.$eval('#trkList li:nth-child(2) .tplay', b => b.getAttribute('aria-label'))), name + ': l\'ascolto non si ferma');
    const pick = rows[1].t;
    await page.click('#trkList li:nth-child(2) .btn.small');
    await page.waitForTimeout(1500);
    check(!(await page.$eval('#dlgTracks', d => d.open)), name + ': la finestra resta aperta');
    check((await page.$eval('#melTrack', s => s.selectedOptions[0].textContent)).startsWith(pick), name + ': melodia non cambiata');
    check(await page.evaluate(() => SATB._st.song && SATB._st.song.melody.length > 0), name + ': brano vuoto');
    if (!(await page.isVisible('#trkOpen'))) await page.click('#tbMel');
    await page.waitForTimeout(400);
    await page.click('#trkOpen');
    await page.waitForTimeout(500);
    check(await page.$eval('#trkList li:first-child b', b => b.textContent) === pick, name + ': riaperta, in cima non c\'è la traccia scelta');
    check(!errs.length, name + ': errori ' + errs.join(' | '));
    console.log(name, bad ? 'errori' : 'ok');
  }
  await browser.close();
  console.log(bad ? 'scelta della traccia: errori' : 'scelta della traccia ok');
  process.exit(bad ? 1 : 0);
})();
