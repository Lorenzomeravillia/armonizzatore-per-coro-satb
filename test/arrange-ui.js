// Prova delle strofe, della difficoltà e delle idee armoniche nella pagina (computer e telefono).
const { chromium, devices } = require('playwright');
const path = require('path');
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const browser = await chromium.launch();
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
    const info = () => page.evaluate(() => ({
      strofe: document.querySelectorAll('#strofe select').length / 3,
      facts: document.getElementById('facts').textContent,
      ideas: document.getElementById('ideasFacts').textContent,
      items: document.querySelectorAll('#ideas li.on').length,
      shown: document.querySelectorAll('#ideas li:not(.grp):not(.none)').length,
      diff: document.getElementById('diffEst').textContent,
      checks: [...document.querySelectorAll('#checks li')].map(l => l.textContent).slice(0, 3).join(' | '),
      notes: document.querySelectorAll('#score .abcjs-note').length,
    }));
    console.log(name, 'avvio', JSON.stringify(await info()));
    // idee: aperte al computer, chiuse sul telefono (si aprono con Mostra)
    const ideasOpen = await page.evaluate(() => !document.getElementById('ideasBody').hidden);
    console.log(name, 'idee aperte all\'avvio', ideasOpen);
    if (ideasOpen !== (name === 'desktop')) console.log(name, 'ERRORE idee all\'avvio');
    if (!ideasOpen) { await page.click('#ideasToggle'); await sleep(200); }
    // alternative visibili e una scelta a mano
    await page.click('#ideasAll'); await sleep(200);
    const before = await info();
    const off = await page.$('#ideas li.off input');
    if (off) { await off.click(); await sleep(900); }
    const after = await info();
    console.log(name, 'alternative', before.shown, 'scelta a mano: usate', before.items, '->', after.items, 'reset visibile', await page.isVisible('#ideasReset'));
    await page.click('#ideasReset'); await sleep(900);
    console.log(name, 'reset: usate', (await info()).items);
    // menu a schede: una scheda alla volta; sul telefono la scheda si apre come pannello sopra la barra in fondo
    const tabs = async () => page.evaluate(() => ['pnMel', 'pnAcc', 'pnStr', 'pnCoro'].map(id => document.getElementById(id).hidden ? 0 : 1).join(''));
    const sheet = () => page.evaluate(() => document.documentElement.classList.contains('panel-on'));
    console.log(name, 'schede', await tabs(), 'pannello aperto', await sheet());
    if (await tabs() !== '1000' || await sheet() || !(await page.isVisible('#tbCoro'))) console.log(name, 'ERRORE schede all\'avvio');
    // tre strofe con il piano tipico (scheda Strofe), difficoltà facile (scheda Coro)
    await page.click('#tbStr'); await sleep(300);
    if (await tabs() !== '0010' || !(await page.isVisible('#nStrofe')) || (await sheet()) !== (name === 'phone')) console.log(name, 'ERRORE scheda Strofe');
    await page.selectOption('#nStrofe', '3'); await sleep(900);
    await page.click('#plan'); await sleep(1200);
    await page.click('#tbCoro'); await sleep(200);
    await page.click('#diff0'); await sleep(1000);
    await page.click('#tbStr'); await sleep(200);
    console.log(name, '3 strofe', JSON.stringify(await info()));
    if (name === 'phone') {
      // un altro tocco sulla scheda aperta chiude il pannello; la vista si apre dal pulsante Vista
      await page.click('#tbStr'); await sleep(300);
      if (await sheet()) console.log(name, 'ERRORE il pannello non si chiude');
      await page.click('#viewBtn'); await sleep(200);
    }
    await page.selectOption('#view', 'melody'); await sleep(900);
    console.log(name, 'pulsante vista:', await page.textContent('#viewBtn'));
    const lyr = await page.evaluate(() => [...document.querySelectorAll('#score .abcjs-lyric')].length);
    console.log(name, 'vista testo alla melodia: sillabe disegnate', lyr);
    await page.click('#ideasBox h2');
    await page.evaluate(() => document.getElementById('ideasBox').scrollIntoView());
    await sleep(300);
    await page.screenshot({ path: path.join(__dirname, 'shot-' + name + '-ideas.png') });
    if (name === 'phone') { await page.evaluate(() => scrollTo(0, 0)); await page.click('#tbStr'); await sleep(700); }
    else await page.evaluate(() => document.getElementById('strofe').scrollIntoView({ block: 'center' }));
    await sleep(200);
    await page.screenshot({ path: path.join(__dirname, 'shot-' + name + '-strofe.png') });
    if (name === 'phone') { await page.click('#sheetClose'); await sleep(300); }
    // si suona da un'idea
    const pb = await page.$('#ideas li.on .play1');
    if (pb) { await pb.click(); await sleep(600); console.log(name, 'ascolto da idea:', await page.textContent('#pos')); await page.click('#play'); }
    console.log(name, 'errori', errs.length ? errs : 'nessuno');
    await ctx.close();
  }
  await browser.close();
})();
