// Prova dell'editor a tocco nella pagina (telefono con tocco vero e computer con tastiera).
const { chromium, devices } = require('playwright');
const path = require('path');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const PAGE = 'file://' + path.resolve(__dirname, '../index.html');
let bad = 0;
const check = (ok, what) => { if (!ok) { bad++; console.log('ERRORE', what); } };
async function setup(browser, ctxOpts, errs) {
  const ctx = await browser.newContext(ctxOpts);
  const page = await ctx.newPage();
  page.on('pageerror', e => errs.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errs.push(m.text()); });
  await page.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
  await page.goto(PAGE);
  await page.evaluate(() => localStorage.clear());
  await page.reload(); await sleep(1300);
  return { ctx, page };
}
const state = page => page.evaluate(() => {
  const e = SATB.editor._state, K = SATB.sketch;
  return { n: e.doc.notes.length, sel: e.sel, pending: e.pending && K.nameOf(K.spOfDia(e.pending.d, e.pending.alter)), status: document.getElementById('edStatus').textContent, caret: !document.getElementById('edCaret').hidden };
});
(async () => {
  const browser = await chromium.launch();
  // ---------- telefono ----------
  {
    const errs = [];
    const { ctx, page } = await setup(browser, devices['iPhone 13'], errs);
    const abc0 = await page.inputValue('#abc');
    await page.click('#openEd2'); await sleep(600);
    let s = await state(page);
    console.log('telefono aperto', JSON.stringify(s));
    // 32 note: l'accordo D7 a metà della nota legata non la divide più
    const n0 = s.n;
    check(n0 === 32 && s.sel === 31 && s.caret, 'apertura con la melodia della pagina');
    // "Legatura" scritta tutta attaccata (niente spazio tra "Lega" e "tura")
    const tieW = await page.evaluate(() => { const sp = document.querySelector('#edTie > span'); const t = document.createElement('span'); t.style.font = getComputedStyle(sp).font; t.textContent = 'Legatura'; document.body.appendChild(t); const r = [sp.getBoundingClientRect().width, t.getBoundingClientRect().width]; t.remove(); return r; });
    check(tieW[0] > 0 && Math.abs(tieW[0] - tieW[1]) < 1.5, 'Legatura senza spazio: ' + tieW.join(' / '));
    await page.evaluate(() => { document.getElementById('edView').scrollTop = 0; });
    await page.screenshot({ path: path.join(__dirname, 'shot-phone-editor.png') });
    // tocco su una nota disegnata: diventa la nota scelta
    const at = await page.evaluate(() => { const x = SATB.editor._state.els.find(e => e.idx === 2); const r = x.els[0].getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
    await page.touchscreen.tap(at.x, at.y); await sleep(250);
    s = await state(page);
    check(s.sel === 2, 'tocco su una nota: ' + s.sel);
    // trascinamento col dito sul rigo: l'altezza cambia e si sente, alzando il dito resta in attesa
    const cdp = await ctx.newCDPSession(page);
    const pb = await (await page.$('#edPad')).boundingBox();
    const x = pb.x + pb.width * 0.75;
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y: pb.y + pb.height * 0.3 }] });
    const seen = [];
    for (const f of [0.35, 0.4, 0.45, 0.5, 0.55]) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: pb.y + pb.height * f }] }); await sleep(50); seen.push((await state(page)).pending); }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await sleep(150);
    s = await state(page);
    console.log('trascinamento', seen.join(' → '), '| in attesa:', s.pending);
    check(new Set(seen).size >= 3 && s.pending && s.n === n0, 'trascinamento sul rigo');
    await page.click('#edRepl'); await sleep(250);
    s = await state(page);
    check(s.n === n0 && s.status.includes(seen[seen.length - 1]), 'sostituisci la nota scelta: ' + s.status);
    await page.click('#edUndo'); await sleep(250);
    check((await state(page)).status.includes('Si'), 'annulla');
    // una nota nuova: tocco, durata (che la inserisce), punto dopo
    await page.click('#edNext'); await sleep(150);
    await page.mouse.click(x, pb.y + pb.height * 0.5); await sleep(150);
    await page.click('#edDurs [data-d="2"]'); await sleep(250);
    s = await state(page);
    check(s.n === n0 + 1 && s.sel === 4 && /croma$/.test(s.status), 'inserisci con la durata: ' + s.status);
    await page.click('#edDot'); await sleep(250);
    check(/croma puntata/.test((await state(page)).status), 'punto dopo l\'inserimento');
    await page.click('#edDel'); await sleep(250);
    check((await state(page)).n === n0, 'cancella');
    // accordo dalla tavolozza: passa alla battuta seguente
    await page.click('#edChordBtn'); await sleep(250);
    const sel0 = (await state(page)).sel;
    await page.click('#edChGrid button[data-sym="Em"]'); await sleep(250);
    const sel1 = (await state(page)).sel;
    const ch = await page.evaluate(i => SATB.editor._state.doc.notes[i].ch, sel0);
    console.log('accordo', ch, 'nota', sel0, '→', sel1);
    check(ch === 'Em' && sel1 > sel0, 'accordo e passaggio alla battuta seguente');
    // ascolto dal foglio degli accordi: dalla battuta scelta, pausa che porta il foglio dove ci si è fermati
    const chs = await page.evaluate(() => { const e = SATB.editor._state, K = SATB.sketch; return { t: e.chT, bar: K.barOf(e.doc, e.chT), s: K.barSpan(e.doc, K.barOf(e.doc, e.chT)).s }; });
    await page.evaluate(() => { document.getElementById('edChords').scrollTop = 9999; });
    await sleep(100);
    const vis = await page.evaluate(() => { const b = document.getElementById('edChPlay').getBoundingClientRect(), sh = document.getElementById('edChords').getBoundingClientRect(); return b.top >= sh.top - 1 && b.bottom <= sh.bottom && b.width > 30; });
    check(vis, 'pulsante di ascolto in vista anche scorrendo il foglio');
    await page.click('#edChPlay'); await sleep(250);
    const lit = await page.evaluate(() => [...document.querySelectorAll('#edScore .ed-play')].length);
    check(await page.getAttribute('#edChPlay', 'aria-pressed') === 'true', 'ascolto partito dal foglio degli accordi');
    await page.screenshot({ path: path.join(__dirname, 'shot-phone-editor-chplay.png') });
    await sleep(3300);
    await page.click('#edChPlay'); await sleep(250);
    const chs2 = await page.evaluate(() => { const e = SATB.editor._state, K = SATB.sketch; return { t: e.chT, bar: K.barOf(e.doc, e.chT), s: K.barSpan(e.doc, K.barOf(e.doc, e.chT)).s, open: e.sheet }; });
    console.log('ascolto dagli accordi: da batt.', chs.bar, '→ pausa a batt.', chs2.bar, 'note accese', lit);
    check(await page.getAttribute('#edChPlay', 'aria-pressed') === 'false' && chs2.open === 'edChords', 'pausa');
    check(chs2.bar > chs.bar && chs2.bar <= chs.bar + 3 && chs2.t === chs2.s, 'in pausa il foglio va all\'inizio della battuta in cui ci si è fermati: ' + JSON.stringify(chs2));
    await page.screenshot({ path: path.join(__dirname, 'shot-phone-editor-chords.png') });
    await page.click('#edChClose'); await sleep(200);
    await page.click('#edUndo'); await sleep(200);
    // ascolto
    await page.click('#edPlay'); await sleep(1200);
    check(await page.textContent('#edPlayTxt') === 'Ferma', 'ascolto');
    await page.click('#edPlay'); await sleep(150);
    // chiudi e riapri: la stessa bozza; Armonizza senza cambiare: la stessa melodia nella pagina
    const before = await state(page);
    await page.click('#edClose'); await sleep(300);
    await page.click('#openEd2'); await sleep(500);
    const after = await state(page);
    check(after.sel === before.sel && after.n === before.n, 'riapertura con la stessa bozza');
    await page.click('#edApply'); await sleep(1500);
    const abc1 = await page.inputValue('#abc');
    const same = await page.evaluate(([a, b]) => { const P = SATB.parsers; const m = s => { const x = P.parseABC(s); return x.melody.map(n => n.start + ':' + n.dur + ':' + n.midi + ':' + (n.lyrics || []).map(l => l && l.text).join('/')).join(' ') + '|' + x.chords.map(c => c.start + c.ch.sym).join(' '); }; return m(a) === m(b); }, [abc0, abc1]);
    console.log('dopo Armonizza:', await page.textContent('#facts'));
    check(same, 'Armonizza senza modifiche lascia la stessa melodia');
    // melodia nuova dal foglio nuovo (3/4), testo, Armonizza
    await page.click('#openEd2'); await sleep(500);
    await page.click('#edTitle'); await page.click('#edSetNew'); await sleep(200);
    check(await page.isVisible('#edNew'), 'foglio nuovo dalle impostazioni');
    await page.fill('#edNewTitle', 'Prova'); await page.click('#edNewMeter [data-m="3/4"]'); await page.click('#edNewGo'); await sleep(300);
    for (const f of [0.6, 0.55, 0.5, 0.55, 0.6, 0.45, 0.5]) { await page.mouse.click(x, pb.y + pb.height * f); await sleep(60); await page.click('#edDurs [data-d="4"]'); await sleep(100); }
    await page.click('#edLyrBtn'); await sleep(200);
    await page.fill('#edLyrList textarea', 'Que-sta è u-na pro-va bre-ve');
    await sleep(500);
    await page.click('#edLyrClose'); await sleep(250);
    await page.screenshot({ path: path.join(__dirname, 'shot-phone-editor-new.png') });
    await page.click('#edApply'); await sleep(1500);
    const facts = await page.textContent('#facts'), title = await page.textContent('#storeName');
    console.log('nuova melodia nella pagina:', title, '·', facts);
    check(title === 'Prova' && /3 battute/.test(facts), 'nuova melodia armonizzata');
    check(!(await page.evaluate(() => document.documentElement.classList.contains('panel-on'))), 'dopo l\'editor il pannello è chiuso');
    // foglio vuoto dalla pagina (scheda Melodia, sul telefono un pannello): 7/8 (3+2+2), chiave di basso; accordi a crome
    await page.click('#tbMel'); await sleep(300);
    await page.click('#openEdNew'); await sleep(600);
    check(await page.isVisible('#edNew'), 'Melodia nuova apre il foglio nuovo');
    await page.fill('#edNewTitle', 'Danza'); await page.click('#edNewClef [data-clef="bass"]');
    await page.click('#edNewMeter [data-m="7/8:2+2+3"]'); await page.selectOption('#edNewMeterAll', '7/8:3+2+2');
    await page.click('#edNewGo'); await sleep(400);
    const pb2 = await (await page.$('#edPad')).boundingBox();
    for (const [f, dd] of [[0.5, 4], [0.45, 2], [0.4, 4], [0.45, 4], [0.5, 8], [0.55, 4], [0.5, 2]]) { await page.mouse.click(pb2.x + pb2.width * 0.75, pb2.y + pb2.height * f); await sleep(60); await page.click('#edDurs [data-d="' + dd + '"]'); await sleep(80); }
    const low = await page.evaluate(() => SATB.editor._state.doc.notes.every(n => n.p < 60));
    check(low, 'note in chiave di basso');
    await page.click('#edChordBtn'); await sleep(300);
    check(await page.evaluate(() => SATB.editor._state.chT) === 0, 'accordi dalla prima battuta');
    check(await page.locator('#edChStrip .chs').count() === 7, 'sette caselle in 7/8');
    await page.click('#edChAdv [data-adv="beat"]');
    await page.click('#edChGrid button[data-sym="C"]'); await sleep(150);
    await page.click('#edChStrip .chs >> nth=1'); await sleep(150);
    await page.click('#edChGrid button[data-sym="F"]'); await sleep(150);
    await page.click('#edChGrid button[data-sym="G"]'); await sleep(150);
    const chl = await page.evaluate(() => SATB.sketch.chordList(SATB.editor._state.doc).map(c => c.t + c.sym).join());
    console.log('accordi in 7/8', chl);
    check(chl === '0C,2F,6G', 'accordi a crome e al tempo dopo: ' + chl);
    await page.screenshot({ path: path.join(__dirname, 'shot-phone-editor-78.png') });
    await page.click('#edChClose'); await sleep(200);
    await page.click('#edApply'); await sleep(1500);
    const f2 = await page.textContent('#facts'), cl2 = await page.inputValue('#chords');
    console.log('7/8 nella pagina:', f2, '|', cl2.trim());
    check(/7\/8 \(3\+2\+2\)/.test(f2) && /^\| C F \. G \|/.test(cl2.trim()), '7/8 e accordi nella pagina');
    check(/M:3\+2\+2\/8/.test(await page.inputValue('#abc')) && /clef=bass/.test(await page.inputValue('#abc')), 'ABC con tempo e chiave');
    check(errs.length === 0, 'errori nel telefono: ' + errs.join(' | '));
    await ctx.close();
  }
  // ---------- computer: tastiera ----------
  {
    const errs = [];
    const { ctx, page } = await setup(browser, { viewport: { width: 1360, height: 860 } }, errs);
    await page.click('#openEdNew'); await sleep(500);
    await page.click('#edNewGo'); await sleep(200);
    for (const k of ['g', '5', 'a', '5', 'b', '4', 'c', '4', 'd', '6', 'e', '.', '5', 'f', '#', '3', '0']) { await page.keyboard.press(k); await sleep(30); }
    await sleep(300);
    const seq = await page.evaluate(() => SATB.editor._state.doc.notes.map(n => (n.p == null ? 'z' : SATB.sketch.nameOf(n.sp)) + n.d).join(' '));
    console.log('tastiera', seq);
    check(seq === 'Sol4 La4 Si2 Do2 Re8 Mi6 Fa♯1 z1', 'note dalla tastiera');
    await page.keyboard.press('Control+z'); await sleep(150);
    check((await state(page)).n === 7, 'Ctrl+Z');
    await page.screenshot({ path: path.join(__dirname, 'shot-desktop-editor.png') });
    await page.keyboard.press('Escape');
    check(errs.length === 0, 'errori nel computer: ' + errs.join(' | '));
    await ctx.close();
  }
  await browser.close();
  console.log(bad ? bad + ' errori' : 'editor nella pagina ok');
  process.exit(bad ? 1 : 0);
})();
