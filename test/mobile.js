// Telefono: barra d'ascolto di una riga (voci a richiesta), schermo acceso durante l'ascolto, pannello che si chiude
// trascinandolo giù o col tasto Indietro di Android, editor che si chiude col tasto Indietro, telefono in orizzontale.
const { chromium } = require('playwright');
const path = require('path');
const assert = require('assert');
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 674 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  // un finto tasto Indietro (CloseWatcher) e un finto blocco dello schermo, per vedere che cosa chiede la pagina
  await ctx.addInitScript(() => {
    window.__cw = [];
    window.CloseWatcher = class {
      constructor() { this.alive = true; window.__cw.push(this); }
      destroy() { this.alive = false; }
      back() { if (!this.alive) return; this.alive = false; if (this.onclose) this.onclose(); }
    };
    window.__wake = { active: 0, requests: 0 };
    Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: { request: async () => {
      window.__wake.requests++; window.__wake.active++;
      const l = new EventTarget(); let on = true;
      l.release = async () => { if (!on) return; on = false; window.__wake.active--; l.dispatchEvent(new Event('release')); };
      return l;
    } } });
  });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', e => errs.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errs.push(m.text()); });
  await page.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
  await page.goto('file://' + path.resolve(__dirname, '../index.html'));
  await page.evaluate(() => localStorage.clear()); await page.reload(); await sleep(1300);
  const back = () => page.evaluate(() => { const w = [...window.__cw].reverse().find(x => x.alive); if (w) w.back(); return !!w; });
  const listening = () => page.evaluate(() => window.__cw.filter(x => x.alive).length);
  const panel = () => page.evaluate(() => document.documentElement.classList.contains('panel-on'));
  const cdp = await ctx.newCDPSession(page);
  const drag = async (sel, dy, steps, pause) => {
    const b = await (await page.$(sel)).boundingBox(), x = b.x + 60, y = b.y + 20;
    const t = (type, yy) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y: yy }] });
    await t('touchStart', y);
    for (let i = 1; i <= steps; i++) { await t('touchMove', y + dy * i / steps); await sleep(pause); }
    await t('touchEnd');
  };

  // 1. barra d'ascolto di una riga; le voci si aprono a richiesta e non cambiano la dimensione delle note
  const h0 = await page.evaluate(() => document.getElementById('player').offsetHeight);
  assert.ok(h0 < 70, 'barra d\'ascolto compatta: ' + h0);
  assert.ok(!(await page.isVisible('#vc0 .so')), 'voci chiuse all\'avvio');
  assert.strictEqual(await page.getAttribute('#voicesBtn', 'aria-label'), 'Voci: tutte');
  const z0 = await page.textContent('#zoomVal');
  await page.tap('#voicesBtn'); await sleep(300);
  assert.ok(await page.isVisible('#vc0 .so'), 'voci aperte');
  assert.strictEqual(await page.getAttribute('#voicesBtn', 'aria-expanded'), 'true');
  await page.tap('#vc2 .so'); await sleep(150);
  assert.strictEqual(await page.getAttribute('#voicesBtn', 'aria-label'), 'Voci: solo tenori');
  await page.tap('#vc2 .so'); await page.tap('#vc0 .nm'); await sleep(150);
  assert.strictEqual(await page.getAttribute('#voicesBtn', 'aria-label'), 'Voci: senza soprani');
  assert.strictEqual(await page.evaluate(() => document.querySelector('#voicesBtn b').className), 'off', 'soprani barrati nel pulsante');
  await page.tap('#vc0 .nm'); await page.tap('#voicesBtn'); await sleep(400);
  assert.strictEqual(await page.textContent('#zoomVal'), z0, 'aprire e chiudere le voci non cambia lo zoom');
  console.log('barra', h0 + 'px, zoom', z0);

  // 2. schermo acceso durante l'ascolto, libero in pausa
  await page.tap('#play'); await sleep(700);
  assert.strictEqual((await page.evaluate(() => window.__wake)).active, 1, 'schermo acceso mentre suona');
  await page.tap('#play'); await sleep(300);
  assert.strictEqual((await page.evaluate(() => window.__wake)).active, 0, 'in pausa lo schermo si può spegnere');

  // 3. pannello: il tasto Indietro lo chiude; chiuso in altro modo non resta in ascolto del tasto
  await page.evaluate(() => scrollTo(0, 0)); await sleep(200);
  await page.tap('#tbCoro'); await sleep(400);
  assert.ok(await panel());
  assert.ok(await back(), 'il pannello ascolta il tasto Indietro'); await sleep(200);
  assert.ok(!(await panel()), 'Indietro chiude il pannello');
  await page.tap('#tbCoro'); await sleep(300);
  await page.tap('#tbStr'); await sleep(300);
  assert.strictEqual(await listening(), 1, 'cambiare scheda non aggiunge altri ascolti');
  await page.tap('#sheetClose'); await sleep(200);
  assert.strictEqual(await listening(), 0, 'chiuso con Chiudi: niente in ascolto');

  // 4. trascinando giù l'intestazione il pannello si chiude; un trascinamento corto lo lascia com'era
  await page.tap('#tbStr'); await sleep(400);
  await drag('.shead', 25, 6, 50); await sleep(400);
  assert.ok(await panel(), 'trascinamento corto: resta aperto');
  assert.strictEqual(await page.evaluate(() => document.getElementById('spanels').style.transform), '', 'torna al suo posto');
  await drag('.shead', 160, 8, 16); await sleep(500);
  assert.ok(!(await panel()), 'trascinato giù: chiuso');
  assert.strictEqual(await listening(), 0);
  // i pulsanti dell'intestazione funzionano ancora con un tocco
  await page.tap('#tbStr'); await sleep(400);
  await page.tap('#sheetPlay'); await sleep(500);
  assert.strictEqual(await page.evaluate(() => document.getElementById('play').getAttribute('aria-label')), 'Pausa', 'Ascolta nel pannello');
  await page.tap('#sheetPlay'); await sleep(200);
  await page.tap('#sheetClose'); await sleep(200);

  // 5. editor: Indietro chiude prima il foglio aperto (accordi), poi l'editor
  await page.evaluate(() => scrollTo(0, 0));
  await page.tap('#openEd2'); await sleep(800);
  await page.tap('#edChordBtn'); await sleep(400);
  assert.ok(await page.isVisible('#edChords'));
  await back(); await sleep(300);
  assert.ok(!(await page.isVisible('#edChords')) && await page.evaluate(() => SATB.editor.isOpen()), 'Indietro chiude il foglio, l\'editor resta');
  await back(); await sleep(300);
  assert.ok(!(await page.evaluate(() => SATB.editor.isOpen())), 'Indietro chiude l\'editor');
  assert.strictEqual(await listening(), 0);
  // chiuso con Chiudi: niente in ascolto
  await page.tap('#openEd2'); await sleep(700);
  await page.tap('#edClose'); await sleep(300);
  assert.strictEqual(await listening(), 0, 'editor chiuso con Chiudi: niente in ascolto');

  // 6. telefono in orizzontale: intestazione e barre basse
  await page.setViewportSize({ width: 844, height: 390 }); await sleep(800);
  const land = await page.evaluate(() => ({
    top: document.querySelector('.top').offsetHeight, tagline: getComputedStyle(document.querySelector('.top p')).display,
    player: document.getElementById('player').offsetHeight, tabs: document.getElementById('stabs').offsetHeight,
  }));
  console.log('orizzontale', JSON.stringify(land));
  assert.ok(land.top < 70 && land.tagline === 'none' && land.player < 70 && land.tabs < 50, 'orizzontale compatto');
  await page.screenshot({ path: path.join(__dirname, 'shot-phone-landscape.png') });

  assert.deepStrictEqual(errs, []);
  console.log('telefono: barra, voci, schermo acceso, pannello, Indietro ok');
  await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
