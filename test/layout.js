// Impaginazione: con "Adatta" e con zoom diversi, niente sillabe attaccate e niente fuori dal bordo; battute per sistema.
const { chromium } = require('playwright');
const path = require('path');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const DENSE = `X:1
T:Prova fitta
M:4/4
L:1/8
Q:1/4=96
K:D
"D"F F A A "Bm"B A F D | "G"G G B B "A"A2 A2 | "D"F F A A "Bm"B A F D | "Em"E F G A "A7"A4 |
w: tan-te sil-la-be ve-lo-ci per ve-de-re se si to-cca-no can-ta-no tut-ti in-sie-me sen-za fer-mar-si mai
"G"B B d d "D/F#"A A F2 | "Em"G F E D "A"C2 A,2 | "D"D F A d "A7"c B A G | "D"F8 |]
w: an-co-ra u-na fra-se lun-ga che va fi-no al-la fi-ne di que-sto bra-no fat-to per pro-va-re fine`;
(async () => {
  const browser = await chromium.launch();
  let problems = 0;
  for (const [w, h, mobile] of [[390, 674, true], [430, 800, true], [1360, 860, false]]) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, isMobile: mobile, hasTouch: mobile });
    const page = await ctx.newPage();
    await page.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
    await page.goto('file://' + path.resolve(__dirname, '../index.html'));
    await page.evaluate(() => localStorage.clear()); await page.reload(); await sleep(900);
    // sul telefono la vista e lo zoom stanno nella barra che si apre con "Vista"
    if (mobile) { await page.click('#viewBtn'); await sleep(200); }
    for (const [name, abc] of [['esempio', null], ['fitta', DENSE]]) {
      if (abc) {
        // la melodia è nella scheda Melodia (sul telefono un pannello); Ctrl+Invio armonizza subito
        if (mobile) { await page.click('#tbMel'); await sleep(300); }
        await page.fill('#abc', abc); await page.keyboard.press('Control+Enter'); await sleep(700);
        if (mobile) { await page.click('#sheetClose'); await sleep(300); }
      }
      for (const view of ['full', 'short']) {
        await page.selectOption('#view', view); await sleep(400);
        for (const zoom of ['fit', 'out', 'out']) {
          if (zoom === 'fit') await page.click('#zoomFit'); else await page.click('#zoomOut');
          await sleep(400);
          const r = await page.evaluate(() => {
            const svg = document.querySelector('#score svg');
            const rows = {};
            svg.querySelectorAll('.abcjs-lyric').forEach(e => {
              const c = e.getAttribute('class'), k = (c.match(/abcjs-l\d+/) || [''])[0] + (c.match(/abcjs-v\d+/) || [''])[0];
              const q = e.getBoundingClientRect(); if (q.width && e.textContent.trim()) (rows[k] = rows[k] || []).push({ left: q.left, right: q.right, top: q.top, t: e.textContent });
            });
            let lyr = 0, over = 0;
            let ex = '';
            for (const k in rows) { const a = rows[k].sort((x, y) => x.left - y.left); for (let i = 1; i < a.length; i++) if (a[i - 1].right > a[i].left - (/-$/.test(a[i - 1].t) ? -0.5 : 1) && Math.abs(a[i - 1].top - a[i].top) < 4) { lyr++; ex = ex || '«' + a[i - 1].t + '|' + a[i].t + '»'; } }
            const sr = svg.getBoundingClientRect();
            svg.querySelectorAll('[class*="abcjs-l"]').forEach(e => { const q = e.getBoundingClientRect(); if (q.width && q.right > sr.right + 1) over++; });
            const bars = [];
            for (let l = 0; l < 60; l++) { const ns = svg.querySelectorAll('.abcjs-note.abcjs-l' + l + '.abcjs-v0'); if (!ns.length) break; bars.push(new Set([...ns].map(n => n.getAttribute('class').match(/abcjs-m(\d+)/)[1])).size); }
            return { zoom: document.getElementById('zoomVal').textContent, lyr, over, ex, bars: bars.join(' ') };
          });
          if (r.lyr || r.over) problems++;
          console.log(String(w).padEnd(5), name.padEnd(8), view.padEnd(6), zoom.padEnd(4), r.zoom.padEnd(5), 'battute per sistema:', r.bars.padEnd(16), (r.lyr ? 'SILLABE ATTACCATE: ' + r.lyr + ' ' + r.ex + ' ' : '') + (r.over ? 'FUORI DAL BORDO: ' + r.over : '') || 'ok');
        }
      }
    }
    await ctx.close();
  }
  console.log(problems ? 'problemi: ' + problems : 'impaginazione ok');
  await browser.close();
})();
