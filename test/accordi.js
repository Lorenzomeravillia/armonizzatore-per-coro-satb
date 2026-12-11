// Accordi dalla partitura: tenendo premuto su una sigla si apre una barra per cambiarla (sigle della tonalità o
// scritta a mano, anche all'italiana) o toglierla; tenendo premuto nella riga delle sigle sopra una nota se ne
// aggiunge una. La modifica va nella riga degli accordi e nell'ABC e vale per tutte le strofe; con il brano
// trasportato la sigla scelta si legge nella tonalità della partitura; un accordo di un'idea armonica, tolto,
// spegne l'idea. Cambiare (o aggiungere) un accordo vale per la sua battuta: se l'accordo di prima continuava,
// alla battuta dopo torna (come per una cadenza d'inganno), e l'avviso ha «Tienilo anche dopo». In più: scrivendo nel pannello sul telefono il pannello diventa la pagina (niente posizione
// fissa, che su iPhone spostava il cursore) e finito di scrivere tutto torna allo stesso punto.
const { chromium, devices } = require('playwright');
const path = require('path');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const ABC = `X:1
T:Prova accordi
M:2/4
L:1/8
Q:1/4=100
K:D
A,/D/ | "D"FFFE | ED2A, | "G"GGzG | GGAG | "A7"AA/G/FE | "D"D2z2 |]
w: O mia bel-la mo-ret-ti-na l'I-ta-lia sen-te, cam-mi-na al-le-gra tan-do la sua can-zon. fin
w: Con la mi-tra-glia fis-sa e con le bom-be a ma-no ai tra-di-tor fa-sci-sti glie-le fa-re mo
`;
const opts = (o) => Object.assign({ preset: 'amatoriale', inv: true, transpose: 0, padSyl: 'Uh', diff: 1, strofe: [{ colore: 0, mv: 0, mode: 'homo', pos: 'sotto' }, { colore: 0, mv: 0, mode: 'homo', pos: 'sotto' }], choices: {}, cv: 2 }, o);
const saved = (o) => ({ v: 1, tab: 'abc', abc: ABC, chords: null, opts: opts(o), tempo: 100, seed: 0 });

(async () => {
  const browser = await chromium.launch();
  let bad = 0;
  const err = (...a) => { bad++; console.log('ERRORE', ...a); };
  const eq = (a, b, what) => { if (JSON.stringify(a) !== JSON.stringify(b)) err(what, JSON.stringify(a), '≠', JSON.stringify(b)); };
  for (const [name, ctxOpts] of [['phone', Object.assign({}, devices['iPhone 13'])], ['desktop', { viewport: { width: 1360, height: 860 } }]]) {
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
    const cdp = name === 'phone' ? await ctx.newCDPSession(page) : null;
    // tocco lungo: sul telefono un dito fermo, al computer il tasto tenuto giù
    const hold = async (x, y) => {
      if (cdp) {
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
        await sleep(650);
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      } else { await page.mouse.move(x, y); await page.mouse.down(); await sleep(650); await page.mouse.up(); }
      await sleep(250);
    };
    const tap = async (sel) => { if (name === 'phone') await page.tap(sel); else await page.click(sel); };
    // la sigla numero i del brano (in ordine di tempo), portata in vista
    const chordAt = async i => { await page.evaluate(i => document.querySelectorAll('#score text.abcjs-chord')[i].scrollIntoView({ block: 'center' }), i); await sleep(350); return page.evaluate(i => {
      const S = SATB._st, els = [...document.querySelectorAll('#score text.abcjs-chord')];
      const r = els[i].getBoundingClientRect(), c = S.song.chords[i];
      return { x: r.left + r.width / 2, y: r.top + r.height / 2, txt: els[i].textContent, t: c.start, sym: c.ch.sym, idea: c.idea || null, n: els.length, nc: S.song.chords.length };
    }, i); };
    const bar = () => page.evaluate(() => ({ open: !document.getElementById('chBar').hidden, pos: document.getElementById('chPos').textContent, val: document.getElementById('chIn').value, del: document.getElementById('chDel').disabled, hint: document.getElementById('chHint').textContent }));
    const line = () => page.evaluate(() => document.getElementById('chords').value.replace(/\s+/g, ' ').trim());
    const abcChords = () => page.evaluate(() => (document.getElementById('abc').value.match(/"[^"]+"/g) || []).join(''));

    // ---------- cambiare un accordo con una sigla della tonalità ----------
    await load({});
    let c = await chordAt(0);
    eq(c.n, c.nc, name + ': una sigla disegnata per ogni accordo');
    eq(c.txt, 'D', name + ': prima sigla');
    await hold(c.x, c.y);
    let b = await bar();
    if (!b.open) err(name + ': la barra dell\'accordo non si apre');
    if (name === 'phone') await page.screenshot({ path: path.join(__dirname, 'shot-phone-accordi.png') });
    eq(b.pos, 'Accordo · batt. 1', name + ': posizione nella barra');
    eq(b.val, 'D', name + ': sigla nella casella');
    eq(b.del, false, name + ': Togli attivo su un accordo scritto');
    if (!/tutte le strofe/.test(b.hint)) err(name + ': con due strofe la barra dice che vale per tutte', b.hint);
    const playing = await page.evaluate(() => document.getElementById('play').getAttribute('aria-label'));
    if (/Pausa/.test(playing)) err(name + ': il tocco lungo non deve far partire l\'ascolto');
    await tap('#chChips button[aria-label^="Bm "]'); await sleep(1300);
    b = await bar();
    if (b.open) err(name + ': la barra resta aperta dopo la scelta');
    // il Re continuava nella battuta 2: lì torna
    eq(await line(), '| | Bm | D | G | | | A7 | D |', name + ': riga degli accordi dopo Bm (alla battuta 2 torna D)');
    eq(await abcChords(), '"Bm""D""G""A7""D"', name + ': accordi nell\'ABC dopo Bm');
    let toastTxt = await page.evaluate(() => document.getElementById('toast').textContent);
    eq(toastTxt, 'Accordo Bm a batt. 1, in tutte le strofe; dalla batt. 2 torna D Tienilo anche dopo', name + ': avviso dopo il cambio');
    // le due strofe hanno lo stesso accordo: nella seconda la sigla è ancora Bm
    const both = await page.evaluate(() => SATB._st.song.chords.filter(c => c.ch.sym === 'Bm').map(c => c.start));
    eq(both.length, 2, name + ': Bm in tutte e due le strofe');
    // «Tienilo anche dopo»: il Si minore continua fino al Sol
    await tap('#toast.show .tact'); await sleep(1300);
    eq(await line(), '| | Bm | | G | | | A7 | D |', name + ': Tienilo anche dopo');
    eq(await abcChords(), '"Bm""G""A7""D"', name + ': accordi nell\'ABC con Bm tenuto');
    toastTxt = await page.evaluate(() => document.getElementById('toast').textContent);
    eq(toastTxt, 'Bm continua fino all\'accordo scritto dopo', name + ': avviso dopo Tienilo anche dopo');

    // ---------- dalla seconda strofa, su un punto vuoto: si aggiunge, scritto all'italiana ----------
    let spot = await page.evaluate(() => {
      const S = SATB._st, L = S.arr.sections[1].start;
      const it = S.map.find(q => q.v === 0 && !q.rest && q.t === L + 12); // batt. 2, secondo attacco (Re da un quarto)
      it.els[0].scrollIntoView({ block: 'center' });
      const sy = S.systems[it.sys];
      const top = Math.min(...[...document.querySelectorAll('#score .abcjs-staff.abcjs-l' + sy.line)].map(e => e.getBoundingClientRect().top));
      const r = it.els[0].getBoundingClientRect();
      return { x: r.left + r.width / 2, y: top - 12, t: it.t };
    });
    await sleep(350);
    Object.assign(spot, await page.evaluate(t => {
      const S = SATB._st, it = S.map.find(q => q.v === 0 && !q.rest && q.t === t), sy = S.systems[it.sys];
      const top = Math.min(...[...document.querySelectorAll('#score .abcjs-staff.abcjs-l' + sy.line)].map(e => e.getBoundingClientRect().top));
      const r = it.els[0].getBoundingClientRect();
      return { x: r.left + r.width / 2, y: top - 12 };
    }, spot.t));
    await hold(spot.x, spot.y);
    b = await bar();
    if (!b.open) err(name + ': tocco lungo nella riga delle sigle non apre la barra');
    eq(b.pos, 'Nuovo accordo · batt. 9', name + ': posizione del nuovo accordo (seconda strofa, numerazione della partitura)');
    eq(b.val, '', name + ': casella vuota per un accordo nuovo');
    eq(b.del, true, name + ': Togli spento dove l\'accordo continua');
    await tap('#chIn'); await page.keyboard.type('Mim7'); await page.keyboard.press('Enter'); await sleep(1300);
    eq(await line(), '| | Bm | . Em7 . . | G | | | A7 | D |', name + ': Em7 aggiunto sulla seconda croma della battuta 2');
    const em = await page.evaluate(() => SATB._st.song.chords.filter(c => c.ch.sym === 'Em7').map(c => c.start));
    eq(em.length, 2, name + ': Em7 anche nella prima strofa');

    // ---------- sigla sbagliata: resta aperta con la spiegazione; Esc chiude senza cambiare ----------
    c = await chordAt(1);
    await hold(c.x, c.y);
    await page.evaluate(() => { const i = document.getElementById('chIn'); i.value = 'Hx'; });
    await page.evaluate(() => document.getElementById('chClose').click()); await sleep(200);
    b = await bar();
    if (!b.open || !/non è una sigla/.test(b.hint)) err(name + ': sigla sbagliata', JSON.stringify(b));
    // un tocco sulla partitura chiude la barra e non fa partire l'ascolto
    if (name === 'phone') await page.touchscreen.tap(c.x, c.y + 60); else await page.mouse.click(c.x, c.y + 60);
    await sleep(300);
    b = await bar();
    if (b.open) err(name + ': un tocco sulla partitura chiude la barra');
    eq(await line(), '| | Bm | . Em7 . . | G | | | A7 | D |', name + ': chiusa senza cambiare');

    // ---------- togliere ----------
    c = await chordAt(1); // Em7 della prima strofa
    eq(c.sym, 'Em7', name + ': seconda sigla');
    await hold(c.x, c.y);
    await tap('#chDel'); await sleep(1300);
    eq(await line(), '| | Bm | | G | | | A7 | D |', name + ': Em7 tolto');
    toastTxt = await page.evaluate(() => document.getElementById('toast').textContent);
    eq(toastTxt, 'Tolto l\'accordo a batt. 2, in tutte le strofe', name + ': avviso dopo Togli');

    // ---------- un accordo nuovo a metà della battuta 3: alla battuta 4 torna il Sol, che continuava ----------
    const spot3 = async () => {
      await page.evaluate(() => SATB._st.map.find(q => q.v === 0 && !q.rest && q.t === 24).els[0].scrollIntoView({ block: 'center' }));
      await sleep(350);
      return page.evaluate(() => {
        const S = SATB._st, it = S.map.find(q => q.v === 0 && !q.rest && q.t === 24), sy = S.systems[it.sys];
        const top = Math.min(...[...document.querySelectorAll('#score .abcjs-staff.abcjs-l' + sy.line)].map(e => e.getBoundingClientRect().top));
        const r = it.els[0].getBoundingClientRect();
        return { x: r.left + r.width / 2, y: top - 12 };
      });
    };
    spot = await spot3();
    await hold(spot.x, spot.y);
    b = await bar();
    eq(b.pos, 'Nuovo accordo · batt. 3 (2° tempo)', name + ': nuovo accordo a metà della battuta 3');
    await tap('#chChips button[aria-label^="Em "]'); await sleep(1300);
    const mid = await page.evaluate(() => SATB._st.song.chords.filter(c => c.start >= 18 && c.start < 34).map(c => c.ch.sym + '@' + c.start));
    eq(mid, ['G@18', 'Em@24', 'G@26'], name + ': Em a metà battuta, poi torna G');
    toastTxt = await page.evaluate(() => document.getElementById('toast').textContent);
    eq(toastTxt, 'Accordo Em a batt. 3 (2° tempo), in tutte le strofe; dalla batt. 4 torna G Tienilo anche dopo', name + ': avviso del nuovo accordo');

    // ---------- brano trasportato: la sigla si legge nella tonalità della partitura ----------
    await load({ transpose: 2 });
    c = await chordAt(0);
    eq(c.txt, 'E', name + ': prima sigla trasportata');
    await hold(c.x, c.y);
    await tap('#chChips button[aria-label^="A "]'); await sleep(1300); // IV di Mi
    eq(await line(), '| | G | D | G | | | A7 | D |', name + ': nella riga resta la tonalità originale (G = IV di Re), e alla battuta 2 torna D');
    toastTxt = await page.evaluate(() => document.getElementById('toast').textContent);
    eq(toastTxt, 'Accordo A a batt. 1, in tutte le strofe; dalla batt. 2 torna E Tienilo anche dopo', name + ': nell\'avviso l\'accordo che torna è nella tonalità della partitura');
    const shown = await page.evaluate(() => SATB._st.song.chords[0].ch.sym);
    eq(shown, 'A', name + ': in partitura A');

    // ---------- accordo di un'idea armonica: Togli spegne l'idea ----------
    await load({ strofe: [{ colore: 4, mv: 0, mode: 'homo', pos: 'sotto' }] });
    const iIdx = await page.evaluate(() => SATB._st.song.chords.findIndex(c => c.idea));
    if (iIdx < 0) err(name + ': nessuna idea armonica nell\'esempio di prova');
    else {
      c = await chordAt(iIdx);
      await hold(c.x, c.y);
      b = await bar();
      if (!/idea armonica/.test(b.hint)) err(name + ': la barra dice che l\'accordo viene da un\'idea', b.hint);
      eq(b.del, false, name + ': Togli attivo su un accordo di un\'idea');
      await tap('#chDel'); await sleep(1300);
      const ch = await page.evaluate(() => JSON.parse(localStorage.getItem('satb-armonizzatore-v1')).opts.choices);
      eq(ch[c.idea], false, name + ': idea spenta');
      const still = await page.evaluate(k => SATB._st.song.chords.some(c => c.idea === k), c.idea);
      if (still) err(name + ': l\'accordo dell\'idea è ancora in partitura');
    }

    // ---------- un tocco breve su una nota fa ancora partire l'ascolto ----------
    await load({});
    c = await chordAt(0);
    const note = await page.evaluate(() => { const it = SATB._st.map.find(q => q.v === 0 && !q.rest && q.t === 4); const r = it.els[0].getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
    if (name === 'phone') await page.touchscreen.tap(note.x, note.y); else await page.mouse.click(note.x, note.y);
    await sleep(500);
    const lab = await page.evaluate(() => document.getElementById('play').getAttribute('aria-label'));
    if (!/Pausa/.test(lab)) err(name + ': un tocco breve su una nota deve far partire l\'ascolto', lab);
    await page.evaluate(() => document.getElementById('play').click()); await sleep(200);

    // ---------- telefono: scrivendo nel pannello il pannello diventa la pagina ----------
    if (name === 'phone') {
      await page.evaluate(() => window.scrollTo(0, 400)); await sleep(200);
      await page.tap('#tbMel'); await sleep(500);
      const y0 = await page.evaluate(() => window.scrollY);
      await page.tap('#abc'); await sleep(400);
      const s1 = await page.evaluate(() => {
        const r = document.getElementById('abc').getBoundingClientRect();
        return { typing: document.documentElement.classList.contains('typing'), main: getComputedStyle(document.querySelector('.main')).display, pos: getComputedStyle(document.getElementById('spanels')).position, side: getComputedStyle(document.getElementById('side')).position, top: r.top };
      });
      eq([s1.typing, s1.main, s1.pos, s1.side], [true, 'none', 'static', 'static'], 'phone: scrivendo il pannello è nel flusso della pagina');
      if (s1.top < 0 || s1.top > 140) err('phone: la casella scrivendo sta in alto', s1.top);
      // una modifica mentre si scrive: la partitura (nascosta) si ridisegna dopo
      await page.keyboard.press('End'); await page.keyboard.type(' '); await sleep(1300);
      await page.evaluate(() => document.activeElement.blur()); await sleep(400);
      const s2 = await page.evaluate(() => ({ typing: document.documentElement.classList.contains('typing'), main: getComputedStyle(document.querySelector('.main')).display, y: window.scrollY, w: document.querySelector('#score svg').getBoundingClientRect().width, redraw: !!SATB._st.redraw }));
      eq([s2.typing, s2.main, s2.redraw], [false, 'block', false], 'phone: finito di scrivere torna tutto');
      if (Math.abs(s2.y - y0) > 2) err('phone: si torna allo stesso punto della pagina', y0, s2.y);
      if (s2.w < 300) err('phone: partitura ridisegnata alla larghezza giusta', s2.w);
    }
    if (errs.length) err(name + ': errori nella pagina', errs.join(' | '));
    await ctx.close();
  }
  await browser.close();
  if (bad) { console.log(bad + ' errori'); process.exit(1); }
  console.log('accordi: ok');
})();
