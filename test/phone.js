// Prova su telefono (390x674: iPhone nel browser, con le barre del browser; tocco): barra compatta, viste, evidenziazione delle sole voci udibili,
// sistema in ascolto sempre in vista, scorrimento col dito che non sposta l'audio, tocco su una nota.
const { chromium } = require('playwright');
const path = require('path');
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 674 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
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
    // il fondo visibile è sopra la barra delle schede
    const low = Math.min(innerHeight, document.getElementById('side').getBoundingClientRect().top);
    return { pos: document.getElementById('pos').textContent, voices, lit: lit.length, litTop: Math.round(top), litBot: Math.round(bot), barBottom: Math.round(bar.bottom), barH: Math.round(bar.height), H: Math.round(low), sy: Math.round(scrollY), pill: document.getElementById('pill').hidden ? '' : document.getElementById('pill').textContent };
  });
  const systemsVisible = () => page.evaluate(() => {
    const bar = document.getElementById('player').getBoundingClientRect();
    const svg = document.querySelector('#score svg'); const hs = [];
    for (let i = 0; i < 40; i++) { const els = svg.querySelectorAll('.abcjs-l' + i); if (!els.length) continue; let t = 1e9, b = -1e9; els.forEach(e => { const r = e.getBoundingClientRect(); if (!r.width && !r.height) return; t = Math.min(t, r.top); b = Math.max(b, r.bottom); }); hs.push(b - t); }
    const avail = document.getElementById('side').getBoundingClientRect().top - bar.height;
    const avg = hs.slice(1).reduce((a, b) => a + b, 0) / Math.max(1, hs.length - 1);
    return { systems: hs.length, avgH: Math.round(avg), perScreen: +(avail / avg).toFixed(2) };
  });
  // la barra delle schede in fondo è sempre in vista; la vista e lo zoom si aprono dal pulsante Vista
  console.log('tab bar', await page.evaluate(() => document.getElementById('stabs').offsetHeight + 'px'), 'vista', await page.textContent('#viewBtn'));
  await page.tap('#viewBtn'); await sleep(200);
  console.log('bar', await state().then(s => s.barH + 'px'), 'zoom', await page.textContent('#zoomVal'), 'adatta', await page.getAttribute('#zoomFit', 'aria-pressed'));
  // sistemi interi in vista quando un sistema è allineato sotto la barra (come dopo un giro di pagina)
  const wholeInView = () => page.evaluate(() => {
    const bar = document.getElementById('player'), svg = document.querySelector('#score svg');
    const box = i => { const els = svg.querySelectorAll('.abcjs-l' + i); let t = 1e9, b = -1e9; els.forEach(e => { const r = e.getBoundingClientRect(); if (!r.width && !r.height) return; t = Math.min(t, r.top); b = Math.max(b, r.bottom); }); return els.length ? { t, b } : null; };
    const res = [];
    for (let k = 0; k < 40; k++) {
      const r0 = box(k); if (!r0) break;
      scrollTo(0, scrollY + r0.t - bar.offsetHeight - 6);
      const top = bar.getBoundingClientRect().bottom, low = document.getElementById('side').getBoundingClientRect().top; let n = 0;
      for (let j = k; j < 40; j++) { const r = box(j); if (!r) break; if (r.t >= top - 1 && r.b <= low + 1) n++; else break; }
      res.push(n);
    }
    const bars = [];
    for (let l = 0; l < 60; l++) { const ns = svg.querySelectorAll('.abcjs-note.abcjs-l' + l + '.abcjs-v0'); if (!ns.length) break; bars.push(new Set([...ns].map(n => n.getAttribute('class').match(/abcjs-m(\d+)/)[1])).size); }
    return { wholeSystemsPerScreen: res.join(','), barsPerSystem: bars.join(',') };
  });
  for (const v of ['full', 'melody', 'short']) {
    await page.selectOption('#view', v); await sleep(400);
    console.log('view', v, await page.textContent('#zoomVal'), JSON.stringify(await systemsVisible()), JSON.stringify(await wholeInView()));
  }
  await page.click('#zoomOut'); await page.click('#zoomOut'); await sleep(400);
  console.log('short 80%', JSON.stringify(await systemsVisible()), await page.textContent('#zoomVal'));
  await page.selectOption('#view', 'full'); await page.click('#zoomFit'); await sleep(400);
  // pizzico con due dita: allargando le note diventano più grandi, "Adatta" si spegne
  const pz = async (from, to) => {
    const t = (type, d) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: 195 - d, y: 420, id: 1 }, { x: 195 + d, y: 430, id: 2 }] });
    await t('touchStart', from);
    for (let i = 1; i <= 8; i++) { await t('touchMove', from + (to - from) * i / 8); await sleep(16); }
    await t('touchEnd');
    await sleep(500);
  };
  const z0 = await page.textContent('#zoomVal'), sy0 = await page.evaluate(() => scrollY);
  await pz(40, 70);
  console.log('pinch out', z0, '->', await page.textContent('#zoomVal'), 'adatta', await page.getAttribute('#zoomFit', 'aria-pressed'), 'page zoom', await page.evaluate(() => visualViewport.scale));
  await pz(80, 45);
  console.log('pinch in ->', await page.textContent('#zoomVal'));
  await page.click('#zoomFit'); await sleep(400);
  console.log('adatta ->', await page.textContent('#zoomVal'));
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
  const marks = await page.evaluate(() => {
    const ms = [...document.querySelectorAll('.marks i.on')];
    const g = document.querySelector('#score g.on .abcjs-notehead');
    if (!g || !ms.length) return { marks: ms.length };
    const r = g.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    const over = ms.some(m => { const q = m.getBoundingClientRect(); return q.left <= cx && cx <= q.right && q.top <= cy && cy <= q.bottom; });
    return { marks: ms.length, overNote: over, color: getComputedStyle(ms[0]).backgroundColor };
  });
  console.log('highlight marks', JSON.stringify(marks));
  await page.screenshot({ path: path.join(__dirname, 'shot-phone-lit.png') });
  // solo voci udibili (sul telefono le voci si aprono dal pulsante S C T B)
  await page.tap('#voicesBtn'); await sleep(250);
  await page.tap('#vc0 .nm'); await sleep(250);
  console.log('S muted -> lit voices', (await state()).voices, 'marks', await page.evaluate(() => document.querySelectorAll('.marks i.on:not(.ly)').length));
  await page.tap('#vc3 .so'); await sleep(250);
  console.log('solo B -> lit voices', (await state()).voices, 'marks', await page.evaluate(() => document.querySelectorAll('.marks i.on:not(.ly)').length));
  await page.tap('#vc3 .so'); await page.tap('#vc0 .nm'); await sleep(250);
  console.log('all on -> lit voices', (await state()).voices, '·', await page.getAttribute('#voicesBtn', 'aria-label'));
  await page.tap('#voicesBtn'); await sleep(250);
  await page.tap('#play'); await sleep(200);
  console.log('paused', JSON.stringify(await state()), 'cue', await page.evaluate(() => document.querySelectorAll('#score .cue').length));

  // riparte dall'inizio, poi scorrimento col dito durante l'ascolto: l'audio NON deve spostarsi
  await page.fill('#tempo', '90'); await page.dispatchEvent('#tempo', 'change'); await sleep(300);
  await page.tap('#rew'); await page.tap('#play'); await sleep(1500);
  const before = await state();
  await swipe(200, 590, -420);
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
    const low = document.getElementById('side').getBoundingClientRect().top;
    const n = notes.find(e => { const r = e.getBoundingClientRect(); return r.top > 200 && r.bottom < low - 20; });
    if (!n) return null;
    // sulla testa della nota: un tocco sulla sillaba apre la correzione del testo
    const h = n.querySelector('.abcjs-notehead') || n;
    const r = h.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, cls: n.getAttribute('class') };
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
  await swipe(200, 590, -400, 6);
  await sleep(60);
  await page.touchscreen.tap(200, 400); await sleep(300);
  console.log('tap to stop a fling while stopped -> pos', JSON.stringify((await state()).pos));
  await page.screenshot({ path: path.join(__dirname, 'shot-phone-play.png') });
  console.log(errs.length ? 'ERRORS\n' + errs.join('\n') : 'no errors');
  await browser.close();
})();
