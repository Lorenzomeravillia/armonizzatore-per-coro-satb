// Melodia troppo ampia per chi la canta: avvisi con «Cosa fare», spiegazione nella scheda Strofe (perché nessuna
// tonalità basta), note forse nell'ottava sbagliata aperte nell'editor già scelte e abbassate con 8ª↓, estensione
// allargata con un tocco, scala delle estensioni che non esce dal riquadro; Ctrl+freccia nell'editor.
const { chromium, devices } = require('playwright');
const path = require('path');
const sleep = ms => new Promise(r => setTimeout(r, ms));
// in Fa minore, a due voci; a batt. 5–6 quattro note scritte un'ottava sopra (la melodia arriva a Re♭6)
const ABC = `X:1
T:Prova ottave
M:4/4
L:1/8
Q:1/4=140
K:Fm
"Fm"F2 A2 c2 A2 | "Bbm"B2 d2 f2 d2 | "C7"e2 g2 e2 c2 | "Fm"f4 c4 |
"Fm"F2 A2 c'2 a2 | "Bbm"b2 d'2 F2 D2 | "C7"E2 G2 c2 E2 | "Fm"F8 |]
w: la la la la la la la la la la la la la la la la la la la la la la la la la la la la la la la`;
const SAVED = { v: 1, tab: 'abc', abc: ABC, chords: null, opts: { preset: 'amatoriale', inv: true, transpose: 0, padSyl: 'Uh', diff: 1, strofe: [{ colore: 0, mv: 0, mode: 'homo', pos: 'sotto' }], choices: {}, cv: 2, voci: { on: [false, false, false, true], ranges: [null, null, null, [41, 65]] } }, tempo: 140, seed: 0 };
(async () => {
  const browser = await chromium.launch();
  let bad = 0;
  const err = (...a) => { bad++; console.log('ERRORE', ...a); };
  for (const [name, ctxOpts] of [['desktop', { viewport: { width: 1360, height: 860 } }], ['phone', Object.assign({}, devices['iPhone 13'])]]) {
    const ctx = await browser.newContext(ctxOpts);
    const page = await ctx.newPage();
    const errs = [];
    page.on('pageerror', e => errs.push('pageerror: ' + e.message));
    page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errs.push(m.text()); });
    await page.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
    await page.goto('file://' + path.resolve(__dirname, '../index.html'));
    const load = async () => { await page.evaluate(s => { localStorage.clear(); localStorage.setItem('satb-armonizzatore-v1', JSON.stringify(s)); }, SAVED); await page.reload(); await sleep(1400); };
    await load();
    const info = () => page.evaluate(() => ({
      checks: [...document.querySelectorAll('#checks li')].map(l => l.textContent),
      cosa: document.querySelectorAll('#checks .cosa').length,
      dot: !document.getElementById('strDot').hidden,
      fit: document.getElementById('fitMsg').textContent,
      dn: document.getElementById('fitEdDn').hidden ? '' : document.getElementById('fitEdDn').textContent,
      wide: document.getElementById('fitWide').hidden ? '' : document.getElementById('fitWide').textContent,
      sus: SATB._st.fit.sus.length,
      ladder: [...document.querySelectorAll('#ladder .lrow')].map(r => { const t = r.querySelector('.track').getBoundingClientRect(), u = r.querySelector('.u'), ts = [...r.querySelectorAll('.t')].map(x => x.getBoundingClientRect()); return { inside: !u || (u.getBoundingClientRect().right <= t.right + 5 && u.getBoundingClientRect().left >= t.left - 1), labels: ts.every(x => x.right <= t.right + 2 && x.left >= t.left - 2), n: ts.length }; }),
      scale: [...document.querySelectorAll('#ladder .scale span')].map(s => s.textContent).join(' '),
    }));
    const a = await info();
    console.log(name, 'avvio', JSON.stringify({ checks: a.checks.slice(0, 3), cosa: a.cosa, dot: a.dot, sus: a.sus, scale: a.scale, ladder: a.ladder }));
    if (!a.checks.some(c => /Salto di più di un'ottava nella melodia \(La♭4 → Do6\): forse 4 note scritte un'ottava sopra/.test(c))) err(name, 'avviso del salto', a.checks);
    if (!a.checks.some(c => /La melodia sale sopra/.test(c)) || a.cosa < 2) err(name, '«Cosa fare» sugli avvisi della melodia', a.cosa);
    if (!a.dot) err(name, 'pallino sulla scheda Strofe');
    if (!a.ladder.every(x => x.inside && x.labels && x.n === 2)) err(name, 'scala delle estensioni', JSON.stringify(a.ladder));
    if (!/Do6$/.test(a.scale) && !/Do7$/.test(a.scale)) err(name, 'scala fino a Do7', a.scale);
    // «Cosa fare» porta alla spiegazione nella scheda Strofe
    await page.evaluate(() => scrollTo(0, 0));
    await page.click('#checks .cosa'); await sleep(600);
    if (!(await page.isVisible('#fit'))) err(name, 'riquadro della scheda Strofe non visibile');
    const b = await info();
    console.log(name, 'spiegazione', b.fit, '|', b.dn, '|', b.wide);
    if (!/Nessuna tonalità basta: la melodia va da Re♭4 a Re♭6 \(due ottave\), più dell'estensione dei soprani \(Do4–Sol5, un'ottava e una quinta\)/.test(b.fit)) err(name, 'spiegazione', b.fit);
    if (!/Salti di più di un'ottava nella melodia \(batt\. 5–6\)/.test(b.fit)) err(name, 'riga dei salti', b.fit);
    if (b.dn !== 'Nell\'editor: 4 note forse troppo acute' || b.wide !== 'Allarga l\'estensione dei soprani') err(name, 'pulsanti', b.dn, b.wide);
    if (name === 'phone') await page.screenshot({ path: path.join(__dirname, 'shot-phone-ottave.png') });
    // l'editor si apre con le quattro note scelte; 8ª↓ le abbassa
    await page.click('#fitEdDn'); await sleep(1200);
    const e = await page.evaluate(() => { const s = SATB.editor._state; return { open: SATB.editor.isOpen(), multi: s.multi && s.multi.map(i => s.doc.notes[i].p), oct: !document.getElementById('edOct').hidden, toast: document.getElementById('edToast').textContent }; });
    console.log(name, 'editor', JSON.stringify(e));
    if (!e.open || JSON.stringify(e.multi) !== '[84,80,82,85]' || !e.oct || !/4 note scelte/.test(e.toast)) err(name, 'editor con le note scelte', JSON.stringify(e));
    if (name === 'phone') await page.screenshot({ path: path.join(__dirname, 'shot-phone-ottave-editor.png') });
    await page.click('#edOctDn'); await sleep(400);
    const e2 = await page.evaluate(() => { const s = SATB.editor._state; return s.multi.map(i => s.doc.notes[i].p); });
    if (JSON.stringify(e2) !== '[72,68,70,73]') err(name, '8ª↓', e2);
    await page.click('#edApply'); await sleep(1600);
    const c = await info();
    console.log(name, 'dopo la correzione', JSON.stringify({ checks: c.checks.slice(0, 2), dot: c.dot, sus: c.sus }));
    if (c.sus || c.checks.some(x => /Salto|La melodia sale/.test(x)) || c.dot) err(name, 'dopo la correzione restano avvisi', c.checks, c.dot);
    // seconda strada: la melodia è giusta così, si allarga l'estensione dei soprani
    await load();
    await page.click('#checks .cosa'); await sleep(600);
    await page.click('#fitWide'); await sleep(1200);
    const d = await info();
    const voci = await page.evaluate(() => JSON.parse(localStorage.getItem('satb-armonizzatore-v1')).opts.voci.ranges[0]);
    console.log(name, 'estensione allargata', JSON.stringify({ voci, checks: d.checks.slice(0, 2) }));
    if (JSON.stringify(voci) !== '[60,85]' || d.checks.some(x => /La melodia sale/.test(x))) err(name, 'estensione allargata', voci, d.checks);
    if (!d.checks.some(x => /Salto/.test(x))) err(name, 'il salto resta segnalato');
    // tastiera: Ctrl+freccia su sposta di un'ottava la nota scelta
    if (name === 'desktop') {
      await page.click('#openEd2'); await sleep(1200);
      await page.evaluate(() => { const s = SATB.editor._state; s.sel = 0; });
      await page.keyboard.press('ArrowRight'); await page.keyboard.press('ArrowLeft'); await sleep(200);
      const p0 = await page.evaluate(() => { const s = SATB.editor._state; return s.doc.notes[s.sel].p; });
      await page.keyboard.press('Control+ArrowUp'); await sleep(300);
      const p1 = await page.evaluate(() => { const s = SATB.editor._state; return s.doc.notes[s.sel].p; });
      if (p1 - p0 !== 12) err(name, 'Ctrl+freccia su', p0, p1);
      await page.keyboard.press('Control+ArrowDown'); await sleep(300);
      const p2 = await page.evaluate(() => { const s = SATB.editor._state; return s.doc.notes[s.sel].p; });
      if (p2 !== p0) err(name, 'Ctrl+freccia giù', p0, p2);
    }
    if (errs.length) err(name, errs.join(' | '));
    await ctx.close();
  }
  await browser.close();
  console.log(bad ? bad + ' ERRORE' : 'ottave ok');
  process.exit(bad ? 1 : 0);
})();
