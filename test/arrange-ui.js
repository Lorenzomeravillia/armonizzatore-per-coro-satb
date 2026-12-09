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
    // alternative visibili e una scelta a mano
    await page.click('#ideasAll'); await sleep(200);
    const before = await info();
    const off = await page.$('#ideas li.off input');
    if (off) { await off.click(); await sleep(900); }
    const after = await info();
    console.log(name, 'alternative', before.shown, 'scelta a mano: usate', before.items, '->', after.items, 'reset visibile', await page.isVisible('#ideasReset'));
    await page.click('#ideasReset'); await sleep(900);
    console.log(name, 'reset: usate', (await info()).items);
    // menu a schede: una scheda alla volta, Armonizza sempre in vista
    const tabs = async () => page.evaluate(() => ['pnMel', 'pnAcc', 'pnCoro', 'pnStr'].map(id => document.getElementById(id).hidden ? 0 : 1).join(''));
    console.log(name, 'schede', await tabs());
    if (await tabs() !== '1000' || !(await page.isVisible('#go'))) console.log(name, 'ERRORE schede all\'avvio');
    // tre strofe con il piano tipico (scheda Strofe), difficoltà facile (scheda Coro)
    await page.click('#tbStr'); await sleep(200);
    if (await tabs() !== '0001' || !(await page.isVisible('#go'))) console.log(name, 'ERRORE scheda Strofe');
    await page.selectOption('#nStrofe', '3'); await sleep(900);
    await page.click('#plan'); await sleep(1200);
    await page.click('#tbCoro'); await sleep(200);
    await page.click('#diff0'); await sleep(1000);
    await page.click('#tbStr'); await sleep(200);
    console.log(name, '3 strofe', JSON.stringify(await info()));
    await page.selectOption('#view', 'melody'); await sleep(900);
    const lyr = await page.evaluate(() => [...document.querySelectorAll('#score .abcjs-lyric')].length);
    console.log(name, 'vista testo alla melodia: sillabe disegnate', lyr);
    await page.click('#ideasBox h2');
    await page.evaluate(() => document.getElementById('ideasBox').scrollIntoView());
    await sleep(300);
    await page.screenshot({ path: path.join(__dirname, 'shot-' + name + '-ideas.png') });
    await page.evaluate(() => document.getElementById('strofe').scrollIntoView({ block: 'center' }));
    await sleep(200);
    await page.screenshot({ path: path.join(__dirname, 'shot-' + name + '-strofe.png') });
    // si suona da un'idea
    const pb = await page.$('#ideas li.on .play1');
    if (pb) { await pb.click(); await sleep(600); console.log(name, 'ascolto da idea:', await page.textContent('#pos')); await page.click('#play'); }
    console.log(name, 'errori', errs.length ? errs : 'nessuno');
    await ctx.close();
  }
  await browser.close();
})();
