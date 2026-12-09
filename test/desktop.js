// Prova su computer: barra dell'ascolto, vista, rotella che sospende il seguire, pausa e ripresa, spazio.
const { chromium } = require('playwright');
const path = require('path');
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1360, height: 860 } });
  const errs = [];
  page.on('pageerror', e => errs.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errs.push(m.text()); });
  await page.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
  await page.goto('file://' + path.resolve(__dirname, '../index.html'));
  await page.evaluate(() => localStorage.clear());
  await page.reload(); await sleep(1000);
  const st = () => page.evaluate(() => {
    const bar = document.getElementById('player').getBoundingClientRect();
    const lit = [...document.querySelectorAll('#score .on')];
    let top = 1e9, bot = -1e9; lit.forEach(e => { const r = e.getBoundingClientRect(); top = Math.min(top, r.top); bot = Math.max(bot, r.bottom); });
    return { pos: document.getElementById('pos').textContent, lit: lit.length, vis: lit.length ? (bot > bar.bottom && top < innerHeight) : null, sy: Math.round(scrollY), barH: Math.round(bar.height), pill: document.getElementById('pill').hidden ? '' : document.getElementById('pill').textContent };
  });
  console.log('idle', JSON.stringify(await st()));
  await page.screenshot({ path: path.join(__dirname, 'shot-desktop.png') });
  await page.fill('#tempo', '220'); await page.dispatchEvent('#tempo', 'change'); await sleep(300);
  await page.click('#play'); await sleep(200);
  console.log('playing', JSON.stringify(await st()));
  let hidden = 0;
  for (let i = 0; i < 10; i++) { await sleep(300); const s = await st(); if (s.vis === false) hidden++; }
  console.log('follow hidden samples', hidden, 'sy', (await st()).sy);
  await page.mouse.move(700, 500); await page.mouse.wheel(0, -1500); await sleep(400);
  const a = await st(); console.log('wheel up ->', JSON.stringify(a));
  await sleep(1500); console.log('later ->', JSON.stringify(await st()));
  await page.keyboard.press('Escape');
  await page.evaluate(() => document.activeElement.blur());
  await page.keyboard.press(' '); await sleep(200);
  console.log('space -> paused', JSON.stringify(await st()), 'cue', await page.evaluate(() => document.querySelectorAll('#score .cue').length));
  await page.keyboard.press(' '); await sleep(300);
  console.log('space -> resumed', JSON.stringify(await st()));
  await page.click('#play');
  await page.selectOption('#view', 'short'); await sleep(300);
  await page.evaluate(() => scrollTo(0, 0)); await sleep(100);
  await page.screenshot({ path: path.join(__dirname, 'shot-desktop-short.png') });
  // la vista e lo zoom restano dopo il ricaricamento
  await page.click('#zoomOut'); await sleep(600);
  await page.reload(); await sleep(1000);
  console.log('after reload', await page.inputValue('#view'), await page.textContent('#zoomVal'));
  console.log(errs.length ? 'ERRORS\n' + errs.join('\n') : 'no errors');
  await browser.close();
})();
