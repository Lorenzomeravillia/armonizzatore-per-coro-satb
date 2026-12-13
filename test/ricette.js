// Ricette per strofa (computer e telefono): un tocco imposta colore, carattere, stile, bassi e voci della strofa,
// la difficoltà diventa la più facile tra le ricette in uso, Annulla rimette com'era; i menu stanno nelle Avanzate
// (chiuse all'inizio, aperte restano aperte anche dopo un ricaricamento); gli aiuti lunghi si piegano.
const { chromium, devices } = require('playwright');
const path = require('path');
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const browser = await chromium.launch();
  let bad = 0;
  const ok = (c, ...what) => { if (!c) { bad++; console.log('ERRORE', ...what); } };
  for (const [name, ctxOpts] of [['desktop', { viewport: { width: 1360, height: 860 } }], ['phone', Object.assign({}, devices['iPhone 13'])]]) {
    const ctx = await browser.newContext(ctxOpts);
    const page = await ctx.newPage();
    const errs = [];
    page.on('pageerror', e => errs.push('pageerror: ' + e.message));
    await page.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
    await page.goto('file://' + path.resolve(__dirname, '../index.html'));
    await page.evaluate(() => localStorage.clear()); await page.reload(); await sleep(1500);
    const openStrofe = async () => { await page.click('#tbStr'); await sleep(300); if (!(await page.isVisible('#strofe'))) { await page.click('#tbStr'); await sleep(300); } };
    await openStrofe();
    await page.selectOption('#nStrofe', '2'); await sleep(800);
    const S = () => page.evaluate(() => ({ sf: SATB._st.opts.strofe, diff: SATB._st.opts.diff,
      pressed: [...document.querySelectorAll('#strofe .ric [aria-pressed=true]')].map(b => b.id),
      sel: !!document.querySelector('#strofe select[aria-label="Colore della strofa 1"]'),
      vis: (() => { const s = document.querySelector('#strofe select[aria-label="Colore della strofa 1"]'); return !!(s && s.checkVisibility()); })() }));
    let s = await S();
    ok(s.sel && !s.vis, name, 'menu nelle Avanzate chiuse', JSON.stringify(s));
    ok(await page.evaluate(() => document.querySelectorAll('#strofe .ric').length === 2 && document.querySelectorAll('#strofe .ric button').length === 10), name, 'cinque ricette per strofa');
    // Coro popolare sulla strofa 2: solo quella cambia, parti facili
    await page.click('#ric1_pop'); await sleep(1200);
    s = await S();
    ok(s.sf[1].colore === 1 && s.sf[1].pop === 2 && s.sf[1].mode === 'homo' && !s.sf[1].bom && s.sf[0].colore === 0 && s.sf[0].pop === 0, name, 'coro popolare', JSON.stringify(s.sf));
    ok(s.diff === 0 && s.pressed.join() === 'ric1_pop', name, 'difficoltà e pulsante premuto', JSON.stringify(s));
    ok(/Strofa 2: Coro popolare/.test(await page.textContent('#toast')), name, 'avviso');
    // Tre voci sulla strofa 1: tacciono i tenori, il coro a tre voci canta
    await page.click('#ric0_tre'); await sleep(1500);
    s = await S();
    ok(s.sf[0].voci.join() === 'true,true,false,true' && s.sf[0].pop === 1, name, 'tre voci', JSON.stringify(s.sf[0]));
    // Accordi tenuti sulla strofa 1: la difficoltà resta facile per la strofa 2; Annulla rimette tre voci
    await page.click('#ric0_tenuti'); await sleep(1200);
    s = await S();
    ok(s.sf[0].mode === 'pad' && s.sf[0].voci.every(Boolean) && s.diff === 0, name, 'accordi tenuti', JSON.stringify(s));
    await page.click('#toast .tact'); await sleep(1200);
    s = await S();
    ok(s.sf[0].mode === 'homo' && s.sf[0].voci.join() === 'true,true,false,true' && s.pressed.join() === 'ric0_tre,ric1_pop', name, 'Annulla', JSON.stringify(s));
    // Arrangiamento ricco su entrambe: parti medie
    await page.click('#ric0_ricco'); await sleep(1200); await page.click('#ric1_ricco'); await sleep(1200);
    s = await S();
    ok(s.diff === 1 && s.sf.every(x => x.colore === 3), name, 'ricco: parti medie', JSON.stringify(s));
    // un menu cambiato a mano: nessuna ricetta premuta in quella strofa; le Avanzate aperte restano aperte
    await page.click('#strofe .sadv >> nth=0 >> summary'); await sleep(300);
    await page.selectOption('#strofe select[aria-label="Carattere della strofa 1"]', '4'); await sleep(1500);
    s = await S();
    ok(s.vis && s.pressed.join() === 'ric1_ricco', name, 'su misura', JSON.stringify(s));
    await page.reload(); await sleep(1500); await openStrofe();
    s = await S();
    ok(s.vis, name, 'Avanzate aperte dopo il ricaricamento');
    // aiuti lunghi piegati nella scheda Accordi
    await page.click('#tbAcc'); await sleep(300);
    const f = await page.evaluate(() => { const h = document.querySelector('#pnAcc p.hint.fold'), b = h && h.nextElementSibling; return h && { h: h.clientHeight, sh: h.scrollHeight, b: b.textContent, e: b.getAttribute('aria-expanded') }; });
    ok(f && f.h < f.sh && f.b === 'Mostra tutto' && f.e === 'false', name, 'aiuto piegato', JSON.stringify(f));
    await page.click('#pnAcc .hmore >> nth=0'); await sleep(200);
    const g = await page.evaluate(() => { const h = document.querySelector('#pnAcc p.hint.fold'); return { h: h.clientHeight, sh: h.scrollHeight, e: h.nextElementSibling.getAttribute('aria-expanded') }; });
    ok(g.h >= g.sh && g.e === 'true', name, 'aiuto aperto', JSON.stringify(g));
    ok(!errs.length, name, errs.join('; '));
    console.log(name, 'errori', bad ? bad : 'nessuno');
    await ctx.close();
  }
  await browser.close();
  console.log(bad ? 'ricette: ERRORI' : 'ricette: ok');
  process.exit(bad ? 1 : 0);
})();
