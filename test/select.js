// Prova della scelta di più note nell'editor: tenere premuta una nota e trascinare (telefono),
// tocchi che aggiungono e tolgono, nuova altezza a tutte con le loro durate, Seleziona/Fine, ▲, cancella;
// al computer Maiusc+clic, Ctrl+clic, Maiusc+frecce, tastiera. Esce con 1 se qualcosa non va.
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
  await page.click('#openEd2'); await sleep(700);
  await page.evaluate(() => { document.getElementById('edView').scrollTop = 0; });
  await sleep(150);
  return { ctx, page };
}
const st = page => page.evaluate(() => {
  const e = SATB.editor._state;
  return {
    multi: e.multi && e.multi.slice(), sel: e.sel, n: e.doc.notes.length, pending: !!e.pending,
    notes: e.doc.notes.map(n => [n.p, n.d]), status: document.getElementById('edStatus').textContent,
    repl: document.getElementById('edRepl').hidden ? null : document.getElementById('edRepl').textContent,
    selBtn: document.getElementById('edSel').textContent, marks: document.querySelectorAll('#edMarks .edmark').length,
    cls: document.getElementById('ed').classList.contains('multi'), toast: document.getElementById('edToast').textContent,
    scroll: document.getElementById('edView').scrollTop,
  };
});
// il punto della nota i, portata in vista nella partitura se serve
const pt = (page, i) => page.evaluate(i => {
  const x = SATB.editor._state.els.find(e => e.idx === i);
  const v = document.getElementById('edView'), vr = v.getBoundingClientRect();
  let r = x.els[0].getBoundingClientRect();
  if (r.top < vr.top + 10 || r.bottom > vr.bottom - 10) { v.scrollTop += r.top - vr.top - v.clientHeight / 2; r = x.els[0].getBoundingClientRect(); }
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
}, i);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

(async () => {
  const browser = await chromium.launch();
  // ---------- telefono ----------
  {
    const errs = [];
    const { ctx, page } = await setup(browser, devices['iPhone 13'], errs);
    const cdp = await ctx.newCDPSession(page);
    const touch = (type, p) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: p.x, y: p.y }] });
    let s = await st(page);
    const orig = s.notes;
    check(s.selBtn === 'Seleziona' && !s.multi, 'pulsante Seleziona all\'apertura');
    // uno scorrimento veloce non entra nella selezione
    const a0 = await pt(page, 6);
    await touch('touchStart', a0);
    for (let k = 1; k <= 5; k++) { await touch('touchMove', { x: a0.x, y: a0.y - k * 12 }); await sleep(16); }
    await touch('touchEnd'); await sleep(600);
    s = await st(page);
    check(!s.multi, 'scorrere non seleziona');
    await page.evaluate(() => { document.getElementById('edView').scrollTop = 0; }); await sleep(150);
    // tieni premuto sulla nota 4 e trascina fino alla 7
    const p4 = await pt(page, 4), p7 = await pt(page, 7);
    const sc0 = (await st(page)).scroll;
    await touch('touchStart', p4); await sleep(650);
    s = await st(page);
    check(same(s.multi, [4]) && s.cls && s.marks === 1, 'tenendo premuto entra nella selezione: ' + JSON.stringify(s.multi));
    for (let k = 1; k <= 6; k++) { await touch('touchMove', { x: p4.x + (p7.x - p4.x) * k / 6, y: p4.y + (p7.y - p4.y) * k / 6 }); await sleep(40); }
    await touch('touchEnd'); await sleep(300);
    s = await st(page);
    console.log('trascinata', JSON.stringify(s.multi), '| stato:', s.status, '| fasce', s.marks);
    check(same(s.multi, [4, 5, 6, 7]), 'trascinando si prende il tratto');
    check(s.scroll === sc0, 'trascinando la partitura non scorre: ' + sc0 + ' -> ' + s.scroll);
    check(s.selBtn === 'Fine' && /4 note scelte/.test(s.status), 'riga di stato nella selezione: ' + s.status);
    // tocchi: aggiunge la 10, toglie la 6
    await page.touchscreen.tap((await pt(page, 10)).x, (await pt(page, 10)).y); await sleep(250);
    await page.touchscreen.tap((await pt(page, 6)).x, (await pt(page, 6)).y); await sleep(250);
    s = await st(page);
    check(same(s.multi, [4, 5, 7, 10]), 'tocchi che aggiungono e tolgono: ' + JSON.stringify(s.multi));
    // nuova altezza dal rigo, poi ✓
    const pb = await (await page.$('#edPad')).boundingBox();
    await page.touchscreen.tap(pb.x + pb.width * 0.7, pb.y + pb.height * 0.62); await sleep(300);
    s = await st(page);
    console.log('in attesa:', s.status, '|', s.repl);
    check(s.pending && /Sostituisci 4 note con/.test(s.repl || ''), 'pulsante Sostituisci per le note scelte');
    await page.evaluate(() => { document.getElementById('edView').scrollTop = 0; });
    await page.screenshot({ path: path.join(__dirname, 'shot-phone-editor-select.png') });
    await page.click('#edOk'); await sleep(350);
    s = await st(page);
    const P = s.notes[4][0];
    const changedOk = [4, 5, 7, 10].every(i => s.notes[i][0] === P && s.notes[i][1] === orig[i][1]);
    const othersOk = s.notes.every((x, i) => [4, 5, 7, 10].includes(i) || same(x, orig[i]));
    console.log('sostituite:', s.toast);
    check(!s.multi && !s.cls && s.n === orig.length && changedOk && othersOk && s.sel === 10, 'nuova altezza a tutte con le loro durate');
    await page.click('#edUndo'); await sleep(300);
    s = await st(page);
    check(same(s.notes, orig) && !s.multi, 'annulla rimette le note');
    // Seleziona con la nota scelta, ▲ la alza di un grado, Fine esce
    await page.touchscreen.tap((await pt(page, 2)).x, (await pt(page, 2)).y); await sleep(250);
    await page.click('#edSel'); await sleep(250);
    s = await st(page);
    check(same(s.multi, [2]) && /1 nota scelta/.test(s.status), 'Seleziona parte dalla nota scelta: ' + s.status);
    await page.touchscreen.tap((await pt(page, 3)).x, (await pt(page, 3)).y); await sleep(250);
    await page.click('#edUp'); await sleep(300);
    s = await st(page);
    check(s.notes[2][0] > orig[2][0] && s.notes[3][0] > orig[3][0] && same(s.multi, [2, 3]), '▲ alza tutte le note scelte');
    await page.click('#edSel'); await sleep(250);
    s = await st(page);
    check(!s.multi && s.selBtn === 'Seleziona' && s.sel === 3, 'Fine esce dalla selezione');
    // cancella due note scelte
    const n1 = s.n;
    await page.click('#edSel'); await sleep(200);
    await page.touchscreen.tap((await pt(page, 5)).x, (await pt(page, 5)).y); await sleep(250);
    await page.click('#edDel'); await sleep(300);
    s = await st(page);
    check(s.n === n1 - 2 && !s.multi, 'cancella le note scelte: ' + n1 + ' -> ' + s.n);
    console.log('telefono errori', errs.length ? errs : 'nessuno');
    if (errs.length) bad++;
    await ctx.close();
  }
  // ---------- computer ----------
  {
    const errs = [];
    const { ctx, page } = await setup(browser, { viewport: { width: 1280, height: 860 } }, errs);
    let s = await st(page);
    const orig = s.notes;
    const click = async (i, mod) => { const p = await pt(page, i); if (mod) await page.keyboard.down(mod); await page.mouse.click(p.x, p.y); if (mod) await page.keyboard.up(mod); await sleep(200); };
    await click(3);
    await click(6, 'Shift');
    s = await st(page);
    check(same(s.multi, [3, 4, 5, 6]), 'Maiusc+clic: ' + JSON.stringify(s.multi));
    await click(8, 'Control');
    await click(4, 'Control');
    s = await st(page);
    check(same(s.multi, [3, 5, 6, 8]), 'Ctrl+clic: ' + JSON.stringify(s.multi));
    // una pausa tra le note scelte resta pausa
    await page.keyboard.press('Escape'); await sleep(150);
    await click(12); await click(12, 'Shift');
    await page.keyboard.press('0'); await sleep(250);
    s = await st(page);
    check(s.notes[12][0] == null && s.notes[12][1] === orig[12][1] && !s.multi, 'nota scelta diventa pausa con la sua durata');
    await click(11); await click(13, 'Shift');
    await page.keyboard.press('c'); await sleep(150);
    await page.keyboard.press('Enter'); await sleep(300);
    s = await st(page);
    const pc = s.notes[11][0];
    console.log('computer:', s.toast);
    check(pc % 12 === 0 && s.notes[13][0] === pc && s.notes[12][0] == null && s.notes[11][1] === orig[11][1] && s.notes[13][1] === orig[13][1] && /pausa resta/.test(s.toast), 'tastiera: Do a tutte, la pausa resta');
    // Maiusc+frecce dal cursore
    await click(20);
    await page.keyboard.press('Shift+ArrowRight'); await page.keyboard.press('Shift+ArrowRight'); await page.keyboard.press('Shift+ArrowRight'); await sleep(200);
    s = await st(page);
    check(same(s.multi, [21, 22, 23]), 'Maiusc+frecce: ' + JSON.stringify(s.multi));
    await page.keyboard.press('Shift+ArrowLeft'); await sleep(150);
    s = await st(page);
    check(same(s.multi, [21, 22]), 'Maiusc+freccia indietro accorcia: ' + JSON.stringify(s.multi));
    // una semiminima a tutte (le durate cambiano tutte), poi Esc
    await page.keyboard.press('5'); await sleep(250);
    s = await st(page);
    check(s.notes[21][1] === 4 && s.notes[22][1] === 4 && same(s.multi, [21, 22]), 'durata a tutte le note scelte');
    await page.keyboard.press('Escape'); await sleep(150);
    s = await st(page);
    check(!s.multi && s.sel === 22, 'Esc esce dalla selezione');
    await page.screenshot({ path: path.join(__dirname, 'shot-desktop-editor-select.png') });
    console.log('computer errori', errs.length ? errs : 'nessuno');
    if (errs.length) bad++;
    await ctx.close();
  }
  await browser.close();
  console.log(bad ? bad + ' errori' : 'selezione di più note ok');
  process.exit(bad ? 1 : 0);
})();
