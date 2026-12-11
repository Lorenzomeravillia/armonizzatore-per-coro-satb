// Colori delle strofe e idee armoniche: tornando dall'editor («Armonizza» dopo aver corretto il brano) colori e
// scelte restano; ogni azione che riporta le strofe in Semplice o azzera le scelte lo dice con un avviso e un
// pulsante che rimette com'era (brano nuovo, colore Semplice, «Togli tutte», «Torna alle scelte automatiche»);
// cambiare il numero di strofe non azzera le scelte. «Tutti i colori» mostra anche le idee dei colori più ricchi,
// con l'etichetta del colore (Leggero, Ricco, Audace), da spuntare una a una, anche in Semplice.
const { chromium, devices } = require('playwright');
const path = require('path');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const ABC = `X:1
T:Prova colori
M:4/4
L:1/4
Q:1/4=100
K:G
D | "G"G G B d | "C"e2 d B | "G"d B G B | "D"A3 D | "G"G G B d | "C"e2 d B | "G"d B "D7"A A | "G"G3 |]
w: A-ma-zing grace how sweet the sound that saved a wretch like me I once was lost but now am found was blind but now I see
w: 'Twas grace that taught my heart to fear and grace my fears re-lieved how pre-cious did that grace ap-pear the hour I first be-lieved
`;
const opts = (o) => Object.assign({ preset: 'amatoriale', inv: true, transpose: 0, padSyl: 'Uh', diff: 1, strofe: [{ colore: 1, mv: 0, mode: 'homo', pos: 'sotto' }, { colore: 1, mv: 0, mode: 'homo', pos: 'sotto' }], choices: {}, cv: 2 }, o);
const saved = (o) => ({ v: 1, tab: 'abc', abc: ABC, chords: null, opts: opts(o), tempo: 100, seed: 0, view: { v: 2, layout: 'full', zoom: 'auto', follow: true, ideasAll: false, ideasOpen: true } });

(async () => {
  const browser = await chromium.launch();
  let bad = 0;
  const err = (...a) => { bad++; console.log('ERRORE', ...a); };
  const eq = (a, b, what) => { if (JSON.stringify(a) !== JSON.stringify(b)) err(what, JSON.stringify(a), '≠', JSON.stringify(b)); };
  const ok = (c, what) => { if (!c) err(what); };
  for (const [name, ctxOpts] of [['desktop', { viewport: { width: 1360, height: 860 } }], ['phone', Object.assign({}, devices['iPhone 13'])]]) {
    const ctx = await browser.newContext(ctxOpts);
    const page = await ctx.newPage();
    const errs = [];
    page.on('pageerror', e => errs.push('pageerror: ' + e.message));
    page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errs.push(m.text()); });
    await page.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
    await page.goto('file://' + path.resolve(__dirname, '../index.html'));
    const load = async o => {
      await page.evaluate(s => { localStorage.clear(); localStorage.setItem('satb-armonizzatore-v1', JSON.stringify(s)); }, saved(o));
      await page.reload(); await sleep(1800);
    };
    const state = () => page.evaluate(() => {
      const S = SATB._st;
      return { col: S.opts.strofe.map(x => x.colore), n: S.opts.strofe.length, choices: S.opts.choices, chosen: S.arr.chosen.map(x => x.key), list: S.arr.ideas.length, more: (S.arr.more || []).length,
        toast: document.getElementById('toast').classList.contains('show') ? document.getElementById('toast').textContent : '', act: (document.querySelector('#toast .tact') || {}).textContent || '' };
    });
    const undo = async () => {
      const b = await page.$('#toast.show .tact');
      if (!b) { err(name, 'avviso senza pulsante'); return; }
      if (name === 'phone') await b.tap(); else await b.click();
      await sleep(900);
    };
    const click = async sel => { await page.evaluate(sel => document.querySelector(sel).click(), sel); await sleep(900); };

    await load({});
    let s = await state();
    console.log(name, 'Leggero:', s.list, 'idee,', s.chosen.length, 'usate,', s.more, 'dei colori più ricchi');
    ok(s.chosen.length > 0 && s.more > 0, name + ' idee in Leggero e idee dei colori più ricchi');

    if (name === 'desktop') {
      // etichette: tutte le idee del colore scelto sono «Leggero»
      const tags = await page.$$eval('#ideas li .lv', els => els.map(e => e.textContent));
      ok(tags.length && tags.every(t => t === 'Leggero'), 'etichette Leggero: ' + tags.join(','));
      eq(await page.textContent('#ideasMore'), 'Tutti i colori (+' + s.more + ')', 'pulsante Tutti i colori');
      // tolgo un'idea a mano, poi editor e «Armonizza»: colori e scelta restano
      const k0 = s.chosen[0];
      await page.evaluate(k => { const li = [...document.querySelectorAll('#ideas li')].find(li => li.querySelector('input') && li.querySelector('input').checked); li.querySelector('input').click(); }, k0);
      await sleep(900);
      const before = (await state()).choices;
      ok(Object.values(before).includes(false), 'idea tolta a mano');
      await page.click('#openEd2'); await sleep(700);
      await page.click('#edApply'); await sleep(1600);
      s = await state();
      eq(s.col, [1, 1], 'colori dopo l\'editor');
      eq(s.choices, before, 'scelte dopo l\'editor');
      ok(!s.toast || !/Semplice/.test(s.toast), 'nessun avviso di Semplice dopo l\'editor: ' + s.toast);
      console.log(name, 'dopo l\'editor:', JSON.stringify(s.col), Object.keys(s.choices).length, 'scelte');

      // tutti i colori: le idee in più, con etichetta Ricco o Audace e bordo tratteggiato
      await click('#ideasMore');
      const ex = await page.$$eval('#ideas li.extra', els => els.map(li => li.querySelector('.lv').textContent));
      eq(ex.length, s.more, 'idee dei colori più ricchi nella lista');
      ok(ex.every(t => t === 'Ricco' || t === 'Audace'), 'etichette delle idee in più: ' + [...new Set(ex)].join(','));
      eq(await page.getAttribute('#ideasMore', 'aria-pressed'), 'true', 'Tutti i colori premuto');
      ok(await page.isHidden('#ideasAll'), 'con tutti i colori «Mostra le alternative» non serve');
      const border = await page.$eval('#ideas li.extra', li => getComputedStyle(li).borderTopStyle);
      eq(border, 'dashed', 'bordo delle idee in più');
      // spunto un'idea Ricco o Audace: entra, scelta da me
      const pick = await page.evaluate(() => { const li = document.querySelector('#ideas li.extra'); li.querySelector('input').click(); return li.querySelector('.c').textContent; });
      await sleep(1000);
      s = await state();
      const forced = Object.keys(s.choices).filter(k => s.choices[k] === true);
      ok(forced.length === 1 && s.chosen.includes(forced[0]), 'idea di un colore più ricco spuntata: ' + pick);
      const onExtra = await page.$$eval('#ideas li.extra.on', els => els.length);
      eq(onExtra, 1, 'idea in più accesa nella lista');
      console.log(name, 'spuntata', pick, forced[0]);
      // tolta la spunta: torna fuori, senza scelta salvata
      await page.evaluate(() => document.querySelector('#ideas li.extra.on input').click()); await sleep(1000);
      s = await state();
      ok(!Object.keys(s.choices).some(k => s.choices[k] === true), 'idea in più tolta: nessuna scelta rimasta');

      // Togli tutte → avviso con Annulla
      const used = s.chosen.length, ch0 = s.choices;
      await click('#ideasNone');
      s = await state();
      eq(s.chosen.length, 0, 'Togli tutte');
      ok(/restano gli accordi scritti/.test(s.toast) && s.act === 'Annulla', 'avviso di Togli tutte: ' + s.toast);
      await undo();
      s = await state();
      eq(s.chosen.length, used, 'Annulla rimette le idee');
      eq(s.choices, ch0, 'Annulla rimette le scelte');

      // Torna alle scelte automatiche → avviso con Annulla
      await click('#ideasReset');
      s = await state();
      ok(/scelte automatiche/.test(s.toast), 'avviso di Torna alle scelte automatiche: ' + s.toast);
      eq(s.choices, {}, 'scelte azzerate');
      await undo();
      eq((await state()).choices, ch0, 'Annulla rimette le scelte (2)');

      // colore Semplice per la strofa 1 → avviso con Annulla
      await page.evaluate(() => { const sel = document.querySelector('select[aria-label="Colore della strofa 1"]'); sel.value = '0'; sel.dispatchEvent(new Event('change', { bubbles: true })); });
      await sleep(900);
      s = await state();
      eq(s.col, [0, 1], 'strofa 1 in Semplice');
      ok(/Strofa 1 in Semplice/.test(s.toast) && s.act === 'Annulla', 'avviso del colore Semplice: ' + s.toast);
      await undo();
      eq((await state()).col, [1, 1], 'Annulla rimette Leggero');

      // tre strofe: le scelte restano
      await page.evaluate(() => { const sel = document.getElementById('nStrofe'); sel.value = '3'; sel.dispatchEvent(new Event('change', { bubbles: true })); });
      await sleep(1000);
      s = await state();
      eq(s.col, [1, 1, 1], 'tre strofe, la terza come l\'ultima');
      eq(s.choices, ch0, 'scelte con tre strofe');

      // brano nuovo (esempio): Semplice, avviso con «Rimetti Leggero»
      await click('#example'); await sleep(800);
      s = await state();
      ok(s.col.every(c => c === 0), 'esempio in Semplice');
      ok(/Brano nuovo/.test(s.toast) && s.act === 'Rimetti Leggero', 'avviso del brano nuovo: ' + s.toast + ' / ' + s.act);
      await undo();
      s = await state();
      ok(s.col.every(c => c === 1) && s.chosen.length > 0, 'Rimetti Leggero: ' + JSON.stringify(s.col));

      // in Semplice: nessuna idea, ma «Tutti i colori» le mostra tutte e se ne sceglie una
      await load({ strofe: [{ colore: 0, mv: 0, mode: 'homo', pos: 'sotto' }, { colore: 0, mv: 0, mode: 'homo', pos: 'sotto' }] });
      s = await state();
      eq([s.list, s.chosen.length], [0, 0], 'Semplice senza idee');
      ok(s.more > 0 && await page.isVisible('#ideasMore'), 'Semplice: Tutti i colori in vista');
      ok(/Tutti i colori/.test(await page.textContent('#ideas')), 'Semplice: la nota dice di «Tutti i colori»');
      await click('#ideasMore');
      const tg = await page.$$eval('#ideas li.extra .lv', els => [...new Set(els.map(e => e.textContent))]);
      ok(tg.includes('Leggero'), 'Semplice: etichette ' + tg.join(','));
      await page.evaluate(() => document.querySelector('#ideas li.extra input').click()); await sleep(1000);
      s = await state();
      eq(s.chosen.length, 1, 'Semplice: un\'idea scelta a mano');
      await page.screenshot({ path: path.resolve(__dirname, 'shot-desktop-colori.png') });
    } else {
      // sul telefono: l'avviso del brano nuovo si tocca sopra la barra delle schede
      await click('#example'); await sleep(800);
      s = await state();
      ok(/Brano nuovo/.test(s.toast), 'telefono: avviso del brano nuovo');
      const vis = await page.evaluate(() => { const b = document.querySelector('#toast .tact').getBoundingClientRect(); const e = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2); return { y: Math.round(b.bottom), h: innerHeight, top: e && e.classList.contains('tact') }; });
      ok(vis.top && vis.y < vis.h, 'telefono: pulsante dell\'avviso toccabile ' + JSON.stringify(vis));
      await page.screenshot({ path: path.resolve(__dirname, 'shot-phone-colori.png') });
      await undo();
      s = await state();
      ok(s.col.every(c => c === 1), 'telefono: Rimetti Leggero ' + JSON.stringify(s.col));
    }
    if (errs.length) err(name, errs.join(' | ')); else console.log(name, 'errori nessuno');
    await ctx.close();
  }
  await browser.close();
  console.log(bad ? 'colori: ' + bad + ' errori' : 'colori: ok');
  process.exit(bad ? 1 : 0);
})();
