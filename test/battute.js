// Battute nell'editor: scelte per numero, copiate, tagliate e incollate, con l'avviso quando si scriverebbe sopra
// delle note. Il caso: un MIDI con la prima strofa su un'altra traccia, quindi le prime battute vuote da riempire
// copiando la strofa dopo. In più: il tocco sulla partitura prende la nota della riga giusta anche toccando le sillabe
// sotto o le sigle sopra (prima, tra due righe vicine, poteva prendere la riga accanto).
const { chromium, devices } = require('playwright');
const path = require('path');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const ABC = `X:1
T:Strofe dal MIDI
M:4/4
L:1/4
Q:1/4=100
K:G
"G"z4 | "C"z4 | "D"z4 | "G"z4 |
"G"G A B G | "C"c B "Am"A2 | "D"F G A F- | "G"F2 G2 |]
w: se-con-da stro-fa can-ta-ta be-ne fi-ne`;
const SAVED = { v: 1, tab: 'abc', abc: ABC, chords: null, opts: { preset: 'amatoriale', inv: true, transpose: 0, padSyl: 'Uh', diff: 1, strofe: [{ colore: 0, mv: 0, mode: 'homo', pos: 'sotto' }], choices: {}, cv: 2 }, tempo: 100, seed: 0 };

(async () => {
  const browser = await chromium.launch();
  let bad = 0;
  const err = (...a) => { bad++; console.log('ERRORE', ...a); };
  for (const [name, ctxOpts] of [['phone', Object.assign({}, devices['iPhone 13'])], ['desktop', { viewport: { width: 1360, height: 860 } }]]) {
    const ctx = await browser.newContext(ctxOpts);
    const page = await ctx.newPage();
    const errs = [];
    page.on('pageerror', e => errs.push('pageerror: ' + e.message));
    page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errs.push(m.text()); });
    await page.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
    await page.goto('file://' + path.resolve(__dirname, '../index.html'));
    await page.evaluate(() => localStorage.clear());
    await page.reload(); await sleep(1500);
    const tap = async (x, y) => { if (name === 'phone') await page.touchscreen.tap(x, y); else await page.mouse.click(x, y); await sleep(160); };

    // ---------- il tocco prende la riga giusta (esempio con testo e accordi in ogni riga) ----------
    await page.click('#openEd2'); await sleep(1400);
    // punti in fondo alle sillabe e in cima alle sigle (i più vicini alla riga accanto), ricalcolati prima di ogni tocco
    const probeAt = (l, kind, k) => page.evaluate(({ l, kind, k }) => {
      const box = document.getElementById('edScore'), vr = document.getElementById('edView').getBoundingClientRect();
      const rs = [...box.querySelectorAll('.abcjs-' + kind + '.abcjs-l' + l)].map(e => e.getBoundingClientRect()).filter(r => r.width);
      const r = rs[k];
      if (!r) return null;
      const p = { line: l, x: (r.left + r.right) / 2, y: kind === 'lyric' ? r.bottom - 3 : r.top + 3 };
      return p.y > vr.top + 4 && p.y < vr.bottom - 4 ? p : null;
    }, { l, kind, k });
    const nLines = await page.evaluate(() => { let l = 0; while (document.querySelector('#edScore .abcjs-l' + l)) l++; return l; });
    let wrong = 0, oldWrong = 0, tried = 0;
    for (let l = 0; l < nLines; l++) for (const [kind, nk] of [['lyric', 6], ['chord', 4]]) for (let k = 0; k < nk; k++) {
      // la riga in vista
      await page.evaluate(l => { const e = document.querySelector('#edScore .abcjs-staff.abcjs-l' + l); if (e) e.scrollIntoView({ block: 'center' }); }, l);
      const p = await probeAt(l, kind, k);
      if (!p) continue;
      tried++;
      // come sceglieva prima: fascia del pentagramma da 40 px sopra a 50 sotto, poi distanza orizzontale
      const old = await page.evaluate(({ x, y }) => {
        const ed = SATB.editor._state, box = document.getElementById('edScore');
        const rect = l => { let r = null; for (const e of box.querySelectorAll('.abcjs-staff.abcjs-l' + l)) { const b = e.getBoundingClientRect(); r = r ? { top: Math.min(r.top, b.top), bottom: Math.max(r.bottom, b.bottom) } : { top: b.top, bottom: b.bottom }; } return r; };
        let best = null, bd = Infinity;
        for (const it of ed.els) {
          if (it.idx < 0) continue;
          let r = null; for (const e of it.els) { const b = e.getBoundingClientRect(); if (!b.width && !b.height) continue; r = r ? { left: Math.min(r.left, b.left), right: Math.max(r.right, b.right), top: Math.min(r.top, b.top), bottom: Math.max(r.bottom, b.bottom) } : b; }
          if (!r) continue;
          const sr = rect(it.line), dy = sr ? Math.max(0, sr.top - 40 - y, y - sr.bottom - 50) : Math.abs(y - (r.top + r.bottom) / 2);
          const dd = Math.abs(x - (r.left + r.right) / 2) + dy * 4;
          if (dd < bd) { bd = dd; best = it.line; }
        }
        return best;
      }, p);
      if (old !== p.line) oldWrong++;
      await tap(p.x, p.y);
      const got = await page.evaluate(() => { const ed = SATB.editor._state, x = ed.els.find(e => e.idx === ed.sel); return x ? x.line : null; });
      if (got !== p.line) { wrong++; if (wrong < 4) err(name, 'tocco sulla riga sbagliata', JSON.stringify(p), got); }
    }
    const probes = { length: tried };
    console.log(name, 'tocchi su sillabe e sigle:', probes.length, 'sbagliati ora', wrong, '(prima ' + oldWrong + ')');
    if (probes.length < 6) err(name, 'pochi punti per la prova dei tocchi', probes.length);
    await page.click('#edClose'); await sleep(500);

    // ---------- il brano: quattro battute vuote, poi la strofa ----------
    await page.evaluate(s => { localStorage.clear(); localStorage.setItem('satb-armonizzatore-v1', JSON.stringify(s)); }, SAVED);
    await page.reload(); await sleep(1500);
    await page.click('#openEd2'); await sleep(1400);
    const doc = () => page.evaluate(() => { const d = SATB.editor._state.doc, st = SATB.sketch.starts(d); return d.notes.map((n, i) => n.p == null ? null : [st[i], n.p]).filter(Boolean); });
    const before = await doc();
    // Seleziona → «Battute…»
    await page.click('#edSel'); await sleep(300);
    const row = await page.evaluate(() => {
      const r = document.querySelector('.edstatus'), b = document.getElementById('edBarsBtn');
      return { vis: !b.hidden && b.getBoundingClientRect().width > 0, fits: r.scrollWidth <= r.clientWidth + 1, status: document.getElementById('edStatus').textContent };
    });
    if (!row.vis || !row.fits) err(name, 'pulsante Battute… nella riga di stato', JSON.stringify(row));
    await page.click('#edBarsBtn'); await sleep(500);
    if (!(await page.isVisible('#edBars'))) err(name, 'pannello Battute non aperto');
    const ui = () => page.evaluate(() => ({
      a: document.getElementById('edBarsA').value, b: document.getElementById('edBarsB').value,
      opts: [...document.getElementById('edBarsA').options].map(o => o.textContent),
      what: document.getElementById('edBarsWhat').textContent, hint: document.getElementById('edBarsHint').textContent,
      clip: document.getElementById('edBarsClipTxt').textContent, pasteBox: !document.getElementById('edBarsPasteBox').hidden,
      to: document.getElementById('edBarsTo').value, warn: document.getElementById('edBarsWarn').hidden ? '' : document.getElementById('edBarsWarn').textContent,
      danger: document.getElementById('edBarsPaste').classList.contains('danger'), pbtn: document.getElementById('edBarsPaste').textContent,
      ch: document.getElementById('edBarsCh').checked, ly: document.getElementById('edBarsLy').checked,
      bands: [...document.querySelectorAll('#edMarks .edmark')].map(m => (m.classList.contains('dest') ? 'dest' : 'src')),
      toast: document.getElementById('edToast').textContent,
      focus: ['edBarsA', 'edBarsB', 'edBarsTo'].filter(id => document.getElementById(id).classList.contains('on')),
    }));
    let u = await ui();
    console.log(name, 'pannello', JSON.stringify({ a: u.a, b: u.b, opts: u.opts.slice(0, 6), what: u.what, clip: u.clip, bands: u.bands }));
    if (u.opts[0] !== '1 · vuota' || u.opts[4] !== '5') err(name, 'battute vuote segnate nell\'elenco', u.opts.slice(0, 5));
    // dalla 5 alla 8
    await page.selectOption('#edBarsA', '5'); await sleep(200);
    await page.selectOption('#edBarsB', '8'); await sleep(300);
    u = await ui();
    if (u.what !== 'Batt. 5–8 (4 battute): 12 note.') err(name, 'battute scelte', u.what);
    if (!u.bands.includes('src')) err(name, 'fasce delle battute scelte', u.bands);
    if (name === 'phone') await page.screenshot({ path: path.join(__dirname, 'shot-phone-battute.png') });
    await page.click('#edBarsCopy'); await sleep(400);
    u = await ui();
    console.log(name, 'copiate', JSON.stringify({ clip: u.clip, to: u.to, warn: u.warn, pbtn: u.pbtn, ch: u.ch, ly: u.ly, bands: u.bands, toast: u.toast }));
    if (!/^Negli appunti: battute 5–8 · 12 note, accordi e testo\.$/.test(u.clip)) err(name, 'appunti', u.clip);
    if (u.to !== '1' || u.warn || u.danger || u.pbtn !== 'Incolla') err(name, 'incolla nelle battute vuote senza avviso', u.to, u.warn, u.pbtn);
    if (u.ch || u.ly) err(name, 'accordi e testo non spuntati (le battute vuote hanno già gli accordi)', u.ch, u.ly);
    if (!u.bands.includes('dest')) err(name, 'fascia dove si incolla', u.bands);
    if (JSON.stringify(u.focus) !== '["edBarsTo"]') err(name, 'dopo Copia si sceglie dove incollare', u.focus);
    // battuta 7: ci sono note → avviso, e il pulsante cambia
    await page.selectOption('#edBarsTo', '7'); await sleep(300);
    u = await ui();
    console.log(name, 'sopra le note', u.warn, '|', u.pbtn);
    if (!/^⚠ Nelle battute 7–10 ci sono già 5 note: incollando le sostituisci\. Annulla le rimette\. La melodia si allunga fino alla battuta 10\.$/.test(u.warn) || !u.danger || u.pbtn !== 'Sostituisci e incolla') err(name, 'avviso di sovrascrittura', u.warn, u.pbtn);
    if (name === 'phone') await page.screenshot({ path: path.join(__dirname, 'shot-phone-battute-avviso.png') });
    // anche gli accordi: l'avviso lo dice
    await page.check('#edBarsCh'); await sleep(200);
    u = await ui();
    if (!/con i loro accordi/.test(u.warn)) err(name, 'avviso con gli accordi', u.warn);
    await page.uncheck('#edBarsCh'); await sleep(200);
    // toccando la partitura si sceglie la battuta da cui incollare: la 1
    const at = t => page.evaluate(tt => { const ed = SATB.editor._state, it = ed.els.find(x => x.idx >= 0 && x.t === tt); it.els[0].scrollIntoView({ block: 'center' }); const r = it.els[0].getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }, t);
    const p1 = await at(0);
    await tap(p1.x, p1.y);
    u = await ui();
    if (u.to !== '1' || u.warn) err(name, 'tocco sulla partitura per la battuta da cui incollare', u.to, u.warn);
    await page.click('#edBarsPaste'); await sleep(500);
    const after = await doc();
    const want = before.map(([t, p]) => [t - 64, p]).concat(before);
    if (JSON.stringify(after) !== JSON.stringify(want)) err(name, 'note dopo l\'incolla', JSON.stringify(after));
    u = await ui();
    console.log(name, 'incollate', u.toast, '|', u.what);
    if (!/^Incollate nelle battute 1–4\. Annulla le toglie\.$/.test(u.toast)) err(name, 'messaggio dopo l\'incolla', u.toast);
    // il testo resta sulle sue note: le note nuove non ne hanno
    const ly = await page.evaluate(() => SATB.editor._state.doc.lyrics[0]);
    if (!/se-con-da stro-fa can-ta-ta be-ne fi-ne$/.test(ly)) err(name, 'testo', ly);
    // Annulla rimette com'era
    await page.click('#edBarsClose'); await sleep(300);
    await page.click('#edUndo'); await sleep(300);
    if (JSON.stringify(await doc()) !== JSON.stringify(before)) err(name, 'Annulla dopo l\'incolla');
    await page.click('#edRedo'); await sleep(300);
    // Elimina le battute 3–4: la musica dopo torna indietro di due battute; Annulla le rimette
    await page.click('#edSel'); await sleep(200); await page.click('#edBarsBtn'); await sleep(400);
    await page.selectOption('#edBarsA', '3'); await sleep(150);
    await page.selectOption('#edBarsB', '4'); await sleep(150);
    const delBtn = await page.evaluate(() => { const b = document.getElementById('edBarsDel'), r = b.getBoundingClientRect(); return { on: !b.disabled, vis: r.width > 0 && r.right <= innerWidth }; });
    if (!delBtn.on || !delBtn.vis) err(name, 'pulsante Elimina', JSON.stringify(delBtn));
    await page.click('#edBarsDel'); await sleep(500);
    const del = await doc();
    const wantDel = after.filter(([t]) => t < 32).concat(after.filter(([t]) => t >= 64).map(([t, p]) => [t - 32, p]));
    if (JSON.stringify(del) !== JSON.stringify(wantDel)) err(name, 'note dopo Elimina', JSON.stringify(del));
    u = await ui();
    console.log(name, 'eliminate', u.toast, '|', u.what);
    if (!/^Eliminate le battute 3–4 \(5 note, 2 accordi\): la musica dopo è tornata indietro di 2 battute\. Annulla le rimette\.$/.test(u.toast)) err(name, 'messaggio dopo Elimina', u.toast);
    if (u.a !== '3' || u.b !== '3') err(name, 'battute scelte dopo Elimina', u.a, u.b);
    const lyDel = await page.evaluate(() => SATB.editor._state.doc.lyrics[0]);
    if (!/se-con-da stro-fa can-ta-ta be-ne fi-ne$/.test(lyDel)) err(name, 'testo dopo Elimina', lyDel);
    if (name === 'desktop') {
      // Canc con il pannello aperto (anche con l'elenco attivo) elimina la battuta scelta
      await page.selectOption('#edBarsA', '1'); await sleep(150);
      await page.selectOption('#edBarsB', '1'); await sleep(150);
      await page.keyboard.press('Delete'); await sleep(400);
      const del2 = await doc();
      if (del2.length !== wantDel.length - 4 || del2[0][0] !== 0) err(name, 'Canc elimina la battuta 1', JSON.stringify(del2.slice(0, 4)));
      await page.click('#edBarsClose'); await sleep(200);
      await page.click('#edUndo'); await sleep(300);
    } else { await page.click('#edBarsClose'); await sleep(200); }
    await page.click('#edUndo'); await sleep(300);
    if (JSON.stringify(await doc()) !== JSON.stringify(after)) err(name, 'Annulla dopo Elimina', JSON.stringify((await doc()).slice(0, 6)));
    // tocco: prima la battuta d'inizio, poi quella di fine; Taglia la 8; Scegli le note
    await page.click('#edSel'); await sleep(200); await page.click('#edBarsBtn'); await sleep(400);
    await page.click('#edBarsA'); await page.keyboard.press('Escape').catch(() => {}); await sleep(100);
    await page.evaluate(() => { const B = SATB.editor._state.bars; B.focus = 'a'; });
    let q = await at(120); await tap(q.x, q.y);
    q = await at(120); await tap(q.x, q.y);
    u = await ui();
    if (u.a !== '8' || u.b !== '8') err(name, 'battuta scelta toccando', u.a, u.b);
    await page.click('#edBarsCut'); await sleep(400);
    const cut = await doc();
    if (cut.some(([t]) => t >= 112) || !cut.some(([t]) => t === 108)) err(name, 'Taglia lascia pause nella 8', JSON.stringify(cut.slice(-4)));
    u = await ui();
    if (!/^Negli appunti: battuta 8 · 2 note/.test(u.clip)) err(name, 'appunti dopo Taglia', u.clip);
    await page.selectOption('#edBarsA', '5'); await sleep(150);
    await page.selectOption('#edBarsB', '6'); await sleep(150);
    await page.click('#edBarsPick'); await sleep(400);
    const multi = await page.evaluate(() => ({ multi: (SATB.editor._state.multi || []).length, sheet: SATB.editor._state.sheet, st: document.getElementById('edStatus').textContent }));
    if (multi.multi !== 7 || multi.sheet) err(name, 'Scegli le note', JSON.stringify(multi));
    // al computer: Ctrl+C sulle note scelte copia le loro battute, Ctrl+V apre il pannello sulla battuta scelta
    if (name === 'desktop') {
      await page.keyboard.press('Control+c'); await sleep(400);
      u = await ui();
      if (!/^Negli appunti: battute 5–6 · 7 note/.test(u.clip)) err(name, 'Ctrl+C', u.clip);
      await page.click('#edBarsClose'); await sleep(200);
      await page.evaluate(() => { SATB.editor._state.sel = 0; });
      await page.keyboard.press('Control+v'); await sleep(400);
      u = await ui();
      if (u.to !== '1' || !/^⚠ Nelle battute 1–2/.test(u.warn)) err(name, 'Ctrl+V apre il pannello con l\'avviso', u.to, u.warn);
      await page.click('#edBarsClose'); await sleep(200);
    } else await page.click('#edSel').catch(() => {});
    // gli appunti restano anche chiudendo l'editor
    const saved = await page.evaluate(() => !!localStorage.getItem('satb-editor-appunti'));
    if (!saved) err(name, 'appunti salvati');
    // Armonizza: la pagina ha la melodia nuova
    await page.click('#edApply'); await sleep(1500);
    const pg = await page.evaluate(() => ({ first: SATB._st.song.melody.slice(0, 4).map(n => n.start + ':' + n.midi), n: SATB._st.song.melody.length, warn: SATB._st.res.warnings.filter(w => w.kind === 'err').length }));
    if (pg.first.join(' ') !== '0:67 4:69 8:71 12:67' || pg.n < 20 || pg.warn) err(name, 'melodia armonizzata con le battute incollate', JSON.stringify(pg));
    for (const e of errs) err(name, e);
    await ctx.close();
  }
  await browser.close();
  if (bad) { console.log('battute: ' + bad + ' errori'); process.exit(1); }
  console.log('battute ok');
})();
