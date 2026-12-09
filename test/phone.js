// Prova su telefono (390x750, tocco): barra compatta, viste, evidenziazione delle sole voci udibili,
// sistema in ascolto sempre in vista, scorrimento col dito che non sposta l'audio, tocco su una nota.
const { chromium } = require('playwright');
const path = require('path');
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 750 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', e => errs.push('pageerror: ' + e.message));
  page.on('console', m => { if (/^DBG/.test(m.text())) console.log('   ', m.text()); if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errs.push(m.text()); });
  await page.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
  await page.goto('file://' + path.resolve(__dirname, '../index.html'));
  await page.evaluate(() => localStorage.clear());
  await page.reload(); await sleep(1000);
  const cdp = await ctx.newCDPSession(page);
  // trascinamento col dito: eventi di tocco veri, il browser scorre la pagina da sé
  const swipe = async (x, y, dy, steps = 12) => {
    const t = (type, yy) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y: yy }] });
    await t('touchStart', y);
    for (let i = 1; i <= steps; i++) { await t('touchMove', y + dy * i / steps); await sleep(16); }
    await t('touchEnd');
  };
  const state = () => page.evaluate(() => {
    const bar = document.getElementById('player').getBoundingClientRect();
    const lit = [...document.querySelectorAll('#score .on')];
    const voices = [...new Set(lit.map(e => (e.getAttribute('class').match(/abcjs-v(\d)/) || [])[1]))].sort().join('');
    let top = 1e9, bot = -1e9;
    lit.forEach(e => { const r = e.getBoundingClientRect(); top = Math.min(top, r.top); bot = Math.max(bot, r.bottom); });
    return { pos: document.getElementById('pos').textContent, voices, lit: lit.length, litTop: Math.round(top), litBot: Math.round(bot), barBottom: Math.round(bar.bottom), barH: Math.round(bar.height), H: innerHeight, sy: Math.round(scrollY), pill: document.getElementById('pill').hidden ? '' : document.getElementById('pill').textContent };
  });
  const systemsVisible = () => page.evaluate(() => {
    const bar = document.getElementById('player').getBoundingClientRect();
    const svg = document.querySelector('#score svg'); const hs = [];
    for (let i = 0; i < 40; i++) { const els = svg.querySelectorAll('.abcjs-l' + i); if (!els.length) continue; let t = 1e9, b = -1e9; els.forEach(e => { const r = e.getBoundingClientRect(); if (!r.width && !r.height) return; t = Math.min(t, r.top); b = Math.max(b, r.bottom); }); hs.push(b - t); }
    const avail = innerHeight - bar.height;
    const avg = hs.slice(1).reduce((a, b) => a + b, 0) / Math.max(1, hs.length - 1);
    return { systems: hs.length, avgH: Math.round(avg), perScreen: +(avail / avg).toFixed(2) };
  });
  console.log('bar', await state().then(s => s.barH + 'px'));
  for (const v of ['full', 'melody', 'short']) {
    await page.selectOption('#view', v); await sleep(300);
    console.log('view', v, JSON.stringify(await systemsVisible()));
  }
  await page.click('#zoomOut'); await page.click('#zoomOut'); await sleep(400);
  console.log('short 80%', JSON.stringify(await systemsVisible()), await page.textContent('#zoomVal'));
  await page.selectOption('#view', 'full'); await page.click('#zoomIn'); await page.click('#zoomIn'); await sleep(300);
  await page.screenshot({ path: path.join(__dirname, 'shot-phone-top.png') });

  // ascolto veloce: la musica che suona deve restare in vista
  await page.fill('#tempo', '200'); await page.dispatchEvent('#tempo', 'change'); await sleep(400);
  await page.evaluate(() => scrollTo(0, 0));
  await page.tap('#play');
  let bad = 0, part = 0, samples = 0, maxSy = 0;
  for (let i = 0; i < 26; i++) {
    await sleep(350);
    const s = await state();
    if (!s.lit) continue;
    samples++; maxSy = Math.max(maxSy, s.sy);
    if (s.litTop < s.barBottom - 2 || s.litBot > s.H + 2) { part++; }
    if (s.litBot < s.barBottom + 20 || s.litTop > s.H - 20) { bad++; console.log('  NOT VISIBLE', JSON.stringify(s)); }
  }
  console.log('follow: samples', samples, 'hidden', bad, 'partly hidden (page turn under way)', part, 'scrolled to', maxSy);
  // solo voci udibili
  await page.tap('#vc0 .nm'); await sleep(250);
  console.log('S muted -> lit voices', (await state()).voices);
  await page.tap('#vc3 .so'); await sleep(250);
  console.log('solo B -> lit voices', (await state()).voices);
  await page.tap('#vc3 .so'); await page.tap('#vc0 .nm'); await sleep(250);
  console.log('all on -> lit voices', (await state()).voices);
  await page.tap('#play'); await sleep(200);
  console.log('paused', JSON.stringify(await state()), 'cue', await page.evaluate(() => document.querySelectorAll('#score .cue').length));

  // riparte dall'inizio, poi scorrimento col dito durante l'ascolto: l'audio NON deve spostarsi
  await page.fill('#tempo', '90'); await page.dispatchEvent('#tempo', 'change'); await sleep(300);
  await page.tap('#rew'); await page.tap('#play'); await sleep(1500);
  const before = await state();
  await swipe(200, 650, -420);
  await sleep(300);
  const after = await state();
  console.log('swipe: before', before.pos, 'sy', before.sy, '-> after', after.pos, 'sy', after.sy, 'pill:', after.pill);
  // il pulsante riporta alla musica
  if (after.pill) { await page.tap('#pill'); await sleep(900); const s = await state(); console.log('pill tap ->', s.pos, 'sy', s.sy, 'lit in view', s.litTop >= s.barBottom - 2 && s.litBot <= s.H + 2, 'pill', s.pill); }
  // scorrimento piccolo che lascia in vista il sistema: si riprende da soli
  await swipe(200, 400, -30, 4);
  await sleep(1800);
  console.log('small swipe, then idle -> pill', JSON.stringify((await state()).pill));
  await page.tap('#play');
  // tocco su una nota: parte da lì
  const target = await page.evaluate(() => {
    const notes = [...document.querySelectorAll('#score .abcjs-note.abcjs-v2')];
    const n = notes.find(e => { const r = e.getBoundingClientRect(); return r.top > 200 && r.bottom < innerHeight - 20; });
    if (!n) return null;
    const r = n.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.bottom - 4, cls: n.getAttribute('class') };
  });
  if (target) {
    await page.touchscreen.tap(target.x, target.y); await sleep(500);
    const s = await state();
    console.log('tap note', target.cls.match(/abcjs-m\d+/)[0], '->', s.pos, 'playing', s.lit > 0);
    if (s.lit) await page.tap('#play');
  } else console.log('no note found to tap');
  // un tocco che ferma lo scorrimento non deve far partire l'audio
  if ((await state()).lit) await page.tap('#play');
  await page.tap('#rew'); await sleep(100);
  await swipe(200, 650, -400, 6);
  await sleep(60);
  await page.touchscreen.tap(200, 400); await sleep(300);
  console.log('tap to stop a fling while stopped -> pos', JSON.stringify((await state()).pos));
  await page.screenshot({ path: path.join(__dirname, 'shot-phone-play.png') });
  console.log(errs.length ? 'ERRORS\n' + errs.join('\n') : 'no errors');
  await browser.close();
})();
