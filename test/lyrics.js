// Prova del testo sillabato nella pagina (telefono e computer): «Testo sillabato» apre l'editor sul testo,
// il contatore dice quante sillabe mancano, saved_a mette due sillabe sulla stessa nota (saved‿a nella partitura),
// «Armonizza» torna alla pagina. Un MusicXML con <elision> si legge come una sillaba sola.
const { chromium, devices } = require('playwright');
const path = require('path');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const PAGE = 'file://' + path.resolve(__dirname, '../index.html');
let bad = 0;
const check = (ok, what) => { if (!ok) { bad++; console.log('ERRORE', what); } };
(async () => {
  const browser = await chromium.launch();
  for (const [name, opts] of [['phone', devices['iPhone 13']], ['desktop', { viewport: { width: 1360, height: 860 } }]]) {
    const ctx = await browser.newContext(opts);
    const page = await ctx.newPage();
    const errs = [];
    page.on('pageerror', e => errs.push('pageerror: ' + e.message));
    page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errs.push(m.text()); });
    await page.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
    await page.goto(PAGE);
    await page.evaluate(() => localStorage.clear());
    await page.reload(); await sleep(1300);
    if (name === 'phone') { await page.click('#tbMel'); await sleep(400); }
    if (name === 'phone') await page.screenshot({ path: path.join(__dirname, 'shot-phone-melodia.png') });
    await page.click('#openEdLyr'); await sleep(700);
    const open = await page.evaluate(() => ({ ed: !document.getElementById('ed').hidden, lyr: !document.getElementById('edLyr').hidden, n: document.querySelectorAll('#edLyrList textarea').length }));
    check(open.ed && open.lyr && open.n === 2, name + ' «Testo sillabato» apre l\'editor sul testo ' + JSON.stringify(open));
    const head = () => page.textContent('#edLyrList .lh >> nth=0');
    const h0 = await head();
    check(/sillabe per \d+ note: una per nota/.test(h0), name + ' contatore all\'apertura: ' + h0);
    const v0 = await page.inputValue('#edLyrList textarea >> nth=0');
    check(v0.includes('saved a_ wretch'), name + ' testo della strofa 1: ' + v0);
    await page.fill('#edLyrList textarea >> nth=0', v0.replace('saved a_ wretch', 'saved_a_ wretch'));
    await sleep(600);
    const h1 = await head();
    check(/manca 1 sillaba/.test(h1), name + ' contatore con saved_a: ' + h1);
    const inEd = await page.evaluate(() => [...document.querySelectorAll('#edScore .abcjs-lyric, .ed .abcjs-lyric')].map(e => e.textContent));
    check(inEd.some(t => t.startsWith('saved‿a')), name + ' partitura dell\'editor: ' + inEd.slice(0, 12).join(' '));
    // una sillaba in più: il contatore lo dice e mostra da dove
    await page.fill('#edLyrList textarea >> nth=0', v0 + ' ol-tre');
    await sleep(400);
    const h2 = await head();
    check(/avanzano 2 sillabe, da «ol»/.test(h2), name + ' contatore con sillabe in più: ' + h2);
    await page.fill('#edLyrList textarea >> nth=0', v0.replace('saved a_ wretch', 'saved_a_ wretch'));
    await sleep(400);
    if (name === 'phone') await page.screenshot({ path: path.join(__dirname, 'shot-phone-testo.png') });
    await page.click('#edLyrGo'); await sleep(1800);
    const after = await page.evaluate(() => ({
      ed: !document.getElementById('ed').hidden,
      abc: document.getElementById('abc').value.split('\n').filter(l => l.startsWith('w:')).join(' / '),
      lyr: [...document.querySelectorAll('#score .abcjs-lyric')].map(e => e.textContent),
    }));
    check(!after.ed, name + ' «Armonizza» chiude l\'editor');
    check(/saved‿a/.test(after.abc), name + ' riga w: nella pagina: ' + after.abc);
    check(after.lyr.filter(t => t === 'saved‿a').length >= 1, name + ' partitura della pagina: ' + after.lyr.slice(0, 14).join(' '));
    // dopo saved‿a la sillaba tenuta e wretch restano al loro posto: "a" non scivola sulla nota dopo
    check(!after.lyr.includes('a'), name + ' nessuna "a" staccata dopo saved‿a');
    // MusicXML con due sillabe sulla stessa nota
    const xmlText = await page.evaluate(() => {
      const xml = '<?xml version="1.0"?><score-partwise version="3.1"><part-list><score-part id="P1"><part-name>S</part-name></score-part></part-list><part id="P1"><measure number="1"><attributes><divisions>1</divisions><key><fifths>0</fifths></key><time><beats>2</beats><beat-type>4</beat-type></time></attributes>'
        + '<note><pitch><step>C</step><octave>4</octave></pitch><duration>1</duration><type>quarter</type><lyric number="1"><syllabic>single</syllabic><text>che</text><elision>‿</elision><syllabic>single</syllabic><text>il</text></lyric></note>'
        + '<note><pitch><step>D</step><octave>4</octave></pitch><duration>1</duration><type>quarter</type><lyric number="1"><syllabic>single</syllabic><text>mio cuor</text></lyric></note></measure></part></score-partwise>';
      return SATB.parsers.musicXMLToSong(xml).melody.map(n => n.lyric && n.lyric.text);
    });
    check(JSON.stringify(xmlText) === JSON.stringify(['che‿il', 'mio‿cuor']), name + ' MusicXML con <elision>: ' + JSON.stringify(xmlText));
    check(!errs.length, name + ' errori: ' + errs.join(' | '));
    console.log(name, 'contatore:', h1, '· pagina:', (after.abc.match(/[^ ]* saved‿a[^ ]* [^ ]*/) || [''])[0]);
    await ctx.close();
  }
  await browser.close();
  console.log(bad ? bad + ' errori' : 'testo sillabato nella pagina ok');
  process.exit(bad ? 1 : 0);
})();
