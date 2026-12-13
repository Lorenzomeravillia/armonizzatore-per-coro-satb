// Carattere delle strofe (computer e telefono): il menu «Carattere» di ogni strofa va dal coro classico al canto
// popolare. Cambiarlo cambia solo quella strofa: la voce vicina alla melodia la segue a terze (o seste), il basso
// attacca ogni accordo sulla fondamentale (in mezzo può muoversi per grado); resta salvato. Con lo stile Tenuti la seconda voce canta le parole con la melodia mentre
// le altre tengono l'accordo. Sul telefono la riga sta nella larghezza dello schermo.
const { chromium, devices } = require('playwright');
const path = require('path');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const ABC = `X:1
T:Prova carattere
M:4/4
L:1/4
Q:1/4=100
K:G
D | "G"G G B d | "C"e2 d B | "G"d B G B | "D"A3 D | "G"G G B d | "C"e2 d B | "G"d B "D7"A A | "G"G3 |]
w: A-ma-zing grace how sweet the sound that saved a wretch like me I once was lost but now am found was blind but now I see
w: 'Twas grace that taught my heart to fear and grace my fears re-lieved how pre-cious did that grace ap-pear the hour I first be-lieved
`;
const strofa = o => Object.assign({ colore: 1, mv: 0, mode: 'homo', pos: 'sotto' }, o);
const saved = () => ({ v: 1, tab: 'abc', abc: ABC, chords: null, tempo: 100, seed: 0,
  opts: { preset: 'amatoriale', inv: true, transpose: 0, padSyl: 'Uh', diff: 1, strofe: [strofa(), strofa()], choices: {}, cv: 2 },
  view: { v: 2, layout: 'full', zoom: 'auto', follow: true, ideasAll: false, ideasOpen: true } });

(async () => {
  const browser = await chromium.launch();
  let bad = 0;
  const err = (...a) => { bad++; console.log('ERRORE', ...a); };
  const ok = (c, ...what) => { if (!c) err(...what); };
  for (const [name, ctxOpts] of [['desktop', { viewport: { width: 1360, height: 860 } }], ['phone', Object.assign({}, devices['iPhone 13'])]]) {
    const ctx = await browser.newContext(ctxOpts);
    const page = await ctx.newPage();
    // i menu di ogni strofa stanno nel pannello Avanzate: qui lo teniamo sempre aperto
    await page.addInitScript(() => addEventListener('DOMContentLoaded', () => new MutationObserver(() => document.querySelectorAll('#strofe details.sadv:not([open])').forEach(d => { d.open = true; })).observe(document.body, { childList: true, subtree: true })));
    const errs = [];
    page.on('pageerror', e => errs.push('pageerror: ' + e.message));
    page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errs.push(m.text()); });
    await page.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
    await page.goto('file://' + path.resolve(__dirname, '../index.html'));
    await page.evaluate(s => { localStorage.clear(); localStorage.setItem('satb-armonizzatore-v1', JSON.stringify(s)); }, saved());
    await page.reload(); await sleep(1800);
    const openStrofe = async () => {
      await page.click('#tbStr'); await sleep(300);
      if (!(await page.isVisible('#strofe'))) { await page.click('#tbStr'); await sleep(300); }
    };
    // per ogni strofa: quota di note della melodia con la seconda voce (contralti) a terza o sesta, basso sulla
    // fondamentale dove l'accordo cambia, sillabe dei contralti
    const state = () => page.evaluate(() => {
      const S = SATB._st, r = S.res, T = SATB.theory, secs = S.arr.sections;
      const at = (v, t) => r.voices[v].find(e => e.start <= t && t < e.start + e.dur);
      const per = secs.map(sc => {
        let n = 0, th = 0, root = 0, nb = 0, syl = 0, alto = 0;
        for (const m of r.voices[0]) {
          if (m.midi == null || m.start < sc.start || m.start >= sc.end) continue;
          const a = at(1, m.start); if (!a || a.midi == null) continue;
          n++; if ([3, 4, 8, 9].includes(m.midi - a.midi)) th++;
          if (m.lyric) { syl++; if (a.start === m.start && a.lyric && a.lyric.text === m.lyric.text) alto++; }
        }
        const chs = S.arr.song.chords || [];
        for (const b of r.voices[3]) {
          if (b.midi == null || b.start < sc.start || b.start >= sc.end) continue;
          const c = chs.filter(x => x.start <= b.start).pop(); if (!c || !c.ch || c.ch.nc || c.ch.bass != null) continue;
          if (c.start !== b.start) continue;
          nb++; if (T.mod(b.midi - c.ch.root, 12) === 0) root++;
        }
        return { th: n ? th / n : 0, root: nb ? root / nb : 0, syl, alto };
      });
      return { pop: S.opts.strofe.map(x => x.pop | 0), mode: S.opts.strofe.map(x => x.mode), per,
        sel: [...document.querySelectorAll('#strofe .keys[aria-label^="Carattere"]')].map(s => s.value),
        opts: [...(document.querySelector('#strofe .keys[aria-label^="Carattere"]') || { children: [] }).children].map(o => o.textContent),
        notes: document.querySelectorAll('#score .abcjs-note').length,
        info: [...document.querySelectorAll('#checks li')].map(l => l.textContent).filter(t => /volute/.test(t)).length,
        saved: (JSON.parse(localStorage.getItem('satb-armonizzatore-v1')).opts.strofe || []).map(x => x.pop | 0) };
    });
    const pick = async (label, v) => { await page.click('#strofe [aria-label="' + label + '"] [data-v="' + v + '"]'); await sleep(1000); };

    await openStrofe();
    const a = await state();
    console.log(name, 'classico', JSON.stringify(a.per));
    ok(a.sel.join() === '0,0' && a.opts.join() === 'Classico,Inno,Terze,Popolare,A orecchio', name, 'menu Carattere', JSON.stringify(a.sel), a.opts.join());
    ok(a.notes > 40, name, 'partitura', a.notes);

    // strofa 1 popolare: terze e basso sulla fondamentale (dove cambia l'accordo) solo lì
    await pick('Carattere della strofa 1', '2');
    const b = await state();
    console.log(name, 'strofa 1 popolare', JSON.stringify(b.per), 'info', b.info);
    ok(b.pop.join() === '2,0' && b.saved.join() === '2,0', name, 'carattere salvato', b.pop, b.saved);
    ok(b.per[0].th >= 0.8 && b.per[0].th > a.per[0].th + 0.2, name, 'terze nella strofa 1', a.per[0].th, b.per[0].th);
    ok(b.per[0].root >= 0.8, name, 'basso sulla fondamentale nella strofa 1', b.per[0].root);
    ok(Math.abs(b.per[1].th - a.per[1].th) <= 0.15, name, 'la strofa 2 non cambia', a.per[1].th, b.per[1].th);
    ok(b.notes > 40, name, 'partitura dopo il cambio', b.notes);

    // tenuti: i contralti cantano le parole con la melodia, gli altri tengono
    await pick('Stile della strofa 1', 'pad');
    const c = await state();
    console.log(name, 'tenuti + popolare', JSON.stringify(c.per[0]));
    ok(c.mode[0] === 'pad' && c.per[0].alto >= c.per[0].syl - 1, name, 'sillabe dei contralti nei Tenuti', c.per[0].alto + '/' + c.per[0].syl);
    ok(c.per[0].th >= 0.7, name, 'terze nei Tenuti', c.per[0].th);
    const held = await page.evaluate(() => {
      const r = SATB._st.res, sc = SATB._st.arr.sections[0];
      return r.voices[2].filter(e => e.midi != null && e.start >= sc.start && e.start < sc.end).length;
    });
    ok(held < c.per[0].syl, name, 'i tenori tengono l\'accordo', held, c.per[0].syl);

    // ricaricando la pagina il carattere resta
    await page.reload(); await sleep(1800);
    await openStrofe();
    const d = await state();
    ok(d.sel.join() === '2,0' && d.pop.join() === '2,0', name, 'carattere dopo il ricaricamento', d.sel);

    // tornando a Classico la strofa torna come prima
    await pick('Stile della strofa 1', 'homo');
    await pick('Carattere della strofa 1', '0');
    const e = await state();
    ok(Math.abs(e.per[0].th - a.per[0].th) < 1e-9, name, 'Classico come all\'inizio', a.per[0].th, e.per[0].th);

    // Inno nella strofa 1: salvato, voci diverse dal Classico solo lì, partitura intera; tornando a Classico come prima
    const voci = () => page.evaluate(() => { const S = SATB._st, sc = S.arr.sections; return { v: sc.map(x => JSON.stringify(S.res.voices.map(vv => vv.filter(e => e.start >= x.start && e.start < x.end).map(e => e.midi)))), rest2: JSON.stringify(S.res.voices.map(vv => vv.filter(e => e.start >= sc[1].start + 20).map(e => e.start + ':' + e.midi))), inno: sc.map(x => !!x.inno) }; });
    const g0 = await voci();
    await pick('Carattere della strofa 1', '4');
    const g = await state(), g1 = await voci();
    console.log(name, 'strofa 1 Inno', JSON.stringify(g.pop), JSON.stringify(g1.inno));
    ok(g.pop.join() === '4,0' && g.saved.join() === '4,0' && g.sel.join() === '4,0', name, 'Inno salvato', g.pop, g.saved, g.sel);
    // la strofa 2 resta com'era dopo la prima battuta (lì le voci ripartono dall'ultimo accordo della strofa 1)
    ok(g1.inno.join() === 'true,false' && g1.v[0] !== g0.v[0] && g1.rest2 === g0.rest2, name, 'Inno cambia solo la strofa 1', JSON.stringify(g1.inno), g1.v[0] === g0.v[0], g1.rest2 === g0.rest2);
    ok(g.notes > 40, name, 'partitura con Inno', g.notes);
    await pick('Carattere della strofa 1', '0');
    const g2 = await voci();
    ok(g2.v.join() === g0.v.join(), name, 'da Inno a Classico come prima');

    // bassi «bom bom» nella strofa 2: i bassi cantano «bom» solo lì, sotto il loro rigo; resta salvato
    const bom = () => page.evaluate(() => {
      const S = SATB._st, secs = S.arr.sections, B = S.res.voices[3].filter(e => e.midi != null);
      const inSec = (e, k) => e.start >= secs[k].start && e.start < secs[k].end;
      return { sel: [...document.querySelectorAll('#strofe .keys[aria-label^="Bassi"]')].map(x => x.value),
        armonia: document.querySelectorAll('#strofe [aria-label^="Voci sotto o sopra"]').length,
        b1: B.filter(e => inSec(e, 0) && e.lyric && e.lyric.text === 'bom').length,
        b2: B.filter(e => inSec(e, 1)).length, bom2: B.filter(e => inSec(e, 1) && e.lyric && e.lyric.text === 'bom').length,
        svg: [...document.querySelectorAll('#score text')].filter(t => t.textContent.trim() === 'bom').length,
        saved: (JSON.parse(localStorage.getItem('satb-armonizzatore-v1')).opts.strofe || []).map(x => !!x.bom) };
    });
    const f0 = await bom();
    ok(f0.sel.join() === ',' && f0.b1 === 0 && f0.bom2 === 0, name, 'all\'inizio niente bom', JSON.stringify(f0));
    await pick('Bassi della strofa 2', 'bom');
    const f1 = await bom();
    console.log(name, 'bom bom nella strofa 2', JSON.stringify(f1));
    ok(f1.sel.join() === ',bom' && f1.saved.join() === 'false,true', name, 'menu Bassi salvato', JSON.stringify(f1));
    ok(f1.b2 >= 20 && f1.bom2 === f1.b2 && f1.b1 === 0, name, '«bom» solo nella strofa 2', JSON.stringify(f1));
    ok(f1.svg >= 20, name, '«bom» scritto in partitura', f1.svg);
    await page.reload(); await sleep(1800);
    await openStrofe();
    const f2 = await bom();
    ok(f2.sel.join() === ',bom' && f2.bom2 === f1.bom2, name, 'bom bom dopo il ricaricamento', JSON.stringify(f2));
    if (name === 'phone') {
      const bx = await page.evaluate(() => {
        const s = document.querySelector('#strofe .keys[aria-label="Bassi della strofa 2"]'); s.scrollIntoView({ block: 'center' });
        const r = s.getBoundingClientRect(), o = s.querySelector('[aria-pressed=true]');
        return { left: r.left, right: r.right, h: r.height, w: innerWidth, fits: s.scrollWidth <= s.clientWidth + 1, txt: o.textContent };
      });
      ok(bx.left >= 0 && bx.right <= bx.w && bx.h >= 30, name, 'menu Bassi sul telefono', JSON.stringify(bx));
    }
    // con meno voci (solo una seconda voce) al posto di Bassi c'è «Armonia»; tornando a 4 voci il bom bom torna
    await page.click('#tbCoro'); await sleep(300);
    if (!(await page.isVisible('#vociDuo'))) { await page.click('#tbCoro'); await sleep(300); }
    await page.click('#vociDuo'); await sleep(1200);
    await openStrofe();
    const f3 = await bom();
    ok(f3.sel.length === 0 && f3.armonia === 2 && f3.svg === 0, name, 'con meno voci niente menu Bassi né bom', JSON.stringify(f3));
    await page.click('#tbCoro'); await sleep(300);
    if (!(await page.isVisible('#vociAll'))) { await page.click('#tbCoro'); await sleep(300); }
    await page.click('#vociAll'); await sleep(1200);
    await openStrofe();
    const f4 = await bom();
    ok(f4.sel.join() === ',bom' && f4.bom2 >= 20, name, 'a 4 voci il bom bom torna', JSON.stringify(f4));
    await pick('Bassi della strofa 2', '');

    if (name === 'phone') {
      // la riga sta nello schermo e il menu è comodo da toccare
      const box = await page.evaluate(() => {
        const s = document.querySelector('#strofe .keys[aria-label="Carattere della strofa 2"]'), r = s.getBoundingClientRect();
        s.scrollIntoView({ block: 'center' });
        return { left: r.left, right: r.right, h: r.height, w: innerWidth };
      });
      ok(box.left >= 0 && box.right <= box.w && box.h >= 30, name, 'riga Carattere sul telefono', JSON.stringify(box));
      await sleep(300);
      await page.screenshot({ path: path.join(__dirname, 'shot-phone-carattere.png') });
    }
    if (errs.length) err(name, errs.join(' | '));
    await ctx.close();
  }
  await browser.close();
  console.log(bad ? 'carattere (pagina): ' + bad + ' errori' : 'carattere (pagina) ok');
  process.exit(bad ? 1 : 0);
})();
