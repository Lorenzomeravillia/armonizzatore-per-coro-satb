// Prova delle voci ridotte nella pagina: solo una seconda voce (bassi) con la propria estensione, sotto o sopra
// la melodia per strofa; partitura, mixer, pulsante delle voci, basi ed export con le sole voci che cantano.
const { chromium, devices } = require('playwright');
const path = require('path');
const sleep = ms => new Promise(r => setTimeout(r, ms));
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
    await page.evaluate(() => localStorage.clear());
    await page.reload(); await sleep(1200);
    const info = () => page.evaluate(() => {
      const vis = id => { const e = document.getElementById(id); return !!e && !e.hidden && e.offsetParent !== null; };
      return {
        staves: document.querySelectorAll('#score .abcjs-staff').length,
        systems: new Set([...document.querySelectorAll('#score .abcjs-staff')].map(e => (e.getAttribute('class').match(/abcjs-l\d+/) || [''])[0])).size,
        abc: document.getElementById('abcOut').textContent,
        mixBtns: [0, 1, 2, 3].map(i => !document.getElementById('vc' + i).hidden),
        mixRows: [0, 1, 2, 3].map(i => !document.getElementById('mxr' + i).hidden),
        basi: [0, 1, 2, 3].map(i => !document.getElementById('bvl' + i).hidden),
        vb: document.getElementById('voicesBtn').textContent,
        ladder: [...document.querySelectorAll('#ladder .lrow span:first-child')].map(s => s.textContent),
        facts: document.getElementById('facts').textContent,
        selects: document.querySelectorAll('#strofe select').length,
        armonia: document.querySelectorAll('#strofe .spos').length,
        hint: document.getElementById('vociHint').textContent,
        std: vis('vociStd'), all: vis('vociAll'),
        notes: document.querySelectorAll('#score .abcjs-note').length,
      };
    });
    const a = await info();
    if (!/%%score \[\(S A\) \(T B\)\]|%%score \[S A T B\]/.test(a.abc) || a.mixBtns.some(x => !x) || a.ladder.length !== 4) err(name, 'avvio non a 4 voci', JSON.stringify(a.mixBtns), a.ladder);
    if (a.all) err(name, '«Coro a 4 voci» visibile con il coro completo');
    // scheda Coro: solo una seconda voce (bassi), estensione da basso-baritono
    await page.click('#tbCoro'); await sleep(300);
    if (!(await page.isVisible('#vociDuo'))) err(name, 'pulsante seconda voce non visibile');
    await page.click('#vociDuo'); await sleep(900);
    const b = await info();
    console.log(name, 'seconda voce', JSON.stringify({ staves: b.staves, systems: b.systems, mix: b.mixBtns, vb: b.vb, ladder: b.ladder, facts: b.facts }));
    if (!/%%score \[S B\]/.test(b.abc) || /\[V:A\]|\[V:T\]/.test(b.abc)) err(name, 'ABC con voci che tacciono', b.abc.split('\n').slice(0, 12).join(' / '));
    if (b.staves !== b.systems * 2) err(name, 'righi per sistema', b.staves, b.systems);
    if (String(b.mixBtns) !== 'true,false,false,true' || String(b.mixRows) !== 'true,false,false,true' || String(b.basi) !== 'true,false,false,true') err(name, 'mixer/basi con voci mute', b.mixBtns, b.mixRows, b.basi);
    if (b.vb !== 'SB') err(name, 'pulsante voci', b.vb);
    if (b.ladder.length !== 2) err(name, 'estensioni', b.ladder);
    if (!/armonia: bassi/.test(b.facts)) err(name, 'riepilogo', b.facts);
    if (!b.std || !b.all) err(name, 'pulsanti estensioni standard / coro a 4');
    const range = await page.evaluate(() => [...document.querySelectorAll('#voci select')].slice(6, 8).map(s => s.selectedOptions[0].textContent));
    if (range.join('-') !== 'Fa2-Fa4') err(name, 'estensione bassi', range);
    const disabled = await page.evaluate(() => [1, 2].map(i => document.getElementById('voce' + i).checked));
    if (disabled.some(Boolean)) err(name, 'contralti/tenori ancora accesi');
    const soDis = await page.evaluate(() => document.getElementById('voce0').disabled && document.getElementById('voce0').checked);
    if (!soDis) err(name, 'i soprani con la melodia devono restare accesi');
    // le note dei bassi stanno nell'estensione scelta, sotto la melodia; le voci che tacciono non hanno note
    const bass = await page.evaluate(() => {
      const r = SATB._st.res, ps = r.voices[3].filter(e => e.midi != null).map(e => e.midi);
      const under = r.voices[3].every(e => e.midi == null || r.voices[0].every(m => m.midi == null || m.start + m.dur <= e.start || m.start >= e.start + e.dur || m.midi > e.midi));
      return { lo: Math.min(...ps), hi: Math.max(...ps), n: ps.length, under, mute: [1, 2].every(v => r.voices[v].every(e => e.midi == null)), sing: r.sing };
    });
    if (!(bass.lo >= 41 && bass.hi <= 65 && bass.n > 20 && bass.under && bass.mute)) err(name, 'note dei bassi', JSON.stringify(bass));
    // estensione a mano: la nota più acuta dei bassi a Mi4
    await page.evaluate(() => { const s = [...document.querySelectorAll('#voci select')][7]; s.value = '64'; s.dispatchEvent(new Event('change')); });
    await sleep(700);
    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('satb-armonizzatore-v1')).opts.voci);
    if (JSON.stringify(saved) !== JSON.stringify({ on: [false, false, false, true], ranges: [null, null, null, [41, 64]] })) err(name, 'voci salvate', JSON.stringify(saved));
    const hiNote = await page.evaluate(() => Math.max(...SATB._st.res.voices[3].filter(e => e.midi != null).map(e => e.midi)));
    if (hiNote > 64) err(name, 'bassi oltre Mi4', hiNote);
    // due strofe: la seconda con la melodia ai tenori e i bassi sopra
    await page.click('#tbStr'); await sleep(300);
    if (name === 'phone' && !(await page.isVisible('#nStrofe'))) { await page.click('#tbStr'); await sleep(300); }
    await page.selectOption('#nStrofe', '2'); await sleep(900);
    const c0 = await info();
    if (c0.armonia !== 2 || c0.selects !== 8) err(name, 'riga Armonia nelle strofe', c0.armonia, c0.selects);
    await page.evaluate(() => {
      const sel = document.querySelector('#strofe select[aria-label="Melodia della strofa 2"]');
      sel.value = '2'; sel.dispatchEvent(new Event('change'));
    });
    await sleep(700);
    await page.click('#strofe .spos:nth-of-type(2) button:nth-child(2)').catch(() => {});
    if (!(await page.evaluate(() => document.querySelectorAll('#strofe .spos')[1].querySelectorAll('button')[1].getAttribute('aria-pressed') === 'true')))
      await page.evaluate(() => document.querySelectorAll('#strofe .spos')[1].querySelectorAll('button')[1].click());
    await sleep(900);
    const c = await info();
    console.log(name, 'due strofe', JSON.stringify({ staves: c.staves, systems: c.systems, mix: c.mixBtns, vb: c.vb, ladder: c.ladder, facts: c.facts }));
    if (String(c.mixBtns) !== 'true,false,true,true' || c.vb !== 'STB') err(name, 'con la melodia ai tenori nella seconda strofa', c.mixBtns, c.vb);
    const st2 = await page.evaluate(() => JSON.parse(localStorage.getItem('satb-armonizzatore-v1')).opts.strofe);
    if (st2[1].pos !== 'sopra' || st2[1].mv !== 2) err(name, 'strofa 2 salvata', JSON.stringify(st2));
    // la seconda strofa: bassi sopra i tenori (nell'ABC del pannello: rigo T e B)
    const order = await page.evaluate(() => {
      const abc = document.getElementById('abcOut').textContent;
      const pick = id => [...abc.matchAll(new RegExp('\\[V:' + id + '\\]([^\\n]*)', 'g'))].map(m => m[1]).join(' ');
      return { t: pick('T'), b: pick('B') };
    });
    if (!order.t || !order.b) err(name, 'righi T e B nella seconda strofa');
    const above = await page.evaluate(() => {
      const r = SATB._st.res, s2 = r.sections[1];
      const bs = r.voices[3].filter(e => e.midi != null && e.start >= s2.start);
      const with_ = e => r.voices[2].filter(m => m.midi != null && !(m.start + m.dur <= e.start || m.start >= e.start + e.dur));
      // con l'estensione fino a Mi4 e la melodia che sale a Re4 qualche unisono è inevitabile, incroci no
      return { n: bs.length, cross: bs.filter(e => with_(e).some(m => m.midi > e.midi)).length, uni: bs.filter(e => with_(e).some(m => m.midi === e.midi)).length };
    });
    if (!(above.n > 10 && !above.cross && above.uni <= 2)) err(name, 'nella seconda strofa i bassi devono stare sopra la melodia dei tenori', JSON.stringify(above));
    if (name === 'phone') await page.screenshot({ path: path.join(__dirname, 'shot-phone-voci-strofe.png') });
    // scheda Coro: la schermata delle voci
    await page.click('#tbCoro'); await sleep(300);
    if (name === 'phone' && !(await page.isVisible('#vociDuo'))) { await page.click('#tbCoro'); await sleep(300); }
    await page.evaluate(() => document.getElementById('vociBox').scrollIntoView({ block: 'center' }));
    await sleep(200);
    await page.screenshot({ path: path.join(__dirname, 'shot-' + name + '-voci.png') });
    // export: MusicXML e MIDI con tre parti (S, T, B)
    const exp = await page.evaluate(() => {
      const X = SATB.exporters, st = SATB._st, x = X.toMusicXML(st.song, st.res), m = X.toMIDI(st.song, st.res);
      return { parts: (x.match(/<part id="P\d"/g) || []).join(','), tracks: m[11], abc: X.toABC(st.song, st.res, {}).match(/%%score[^\n]*/)[0] };
    });
    if (exp.parts !== '<part id="P1",<part id="P3",<part id="P4"' || exp.tracks !== 4 || exp.abc !== '%%score [S T B]') err(name, 'export', JSON.stringify(exp));
    // torna al coro a 4 voci
    await page.click('#vociAll'); await sleep(900);
    const d = await info();
    if (d.mixBtns.some(x => !x) || d.ladder.length !== 4 || d.armonia !== 0) err(name, 'ritorno a 4 voci', d.mixBtns, d.ladder.length, d.armonia);
    // l'estensione dei bassi scelta a mano resta finché non si torna alle standard
    if (!d.std) err(name, 'estensione a mano persa');
    await page.click('#vociStd'); await sleep(700);
    const e = await info();
    if (e.std) err(name, 'estensioni standard');
    // riapertura: le voci salvate tornano
    await page.click('#vociDuo'); await sleep(700);
    await page.reload(); await sleep(1400);
    const f = await info();
    if (String(f.mixBtns) !== 'true,false,true,true' && String(f.mixBtns) !== 'true,false,false,true') err(name, 'dopo il ricaricamento', f.mixBtns);
    if (errs.length) err(name, errs.join(' | '));
    await ctx.close();
  }
  await browser.close();
  console.log(bad ? bad + ' ERRORE' : 'voci ok');
  process.exit(bad ? 1 : 0);
})();
