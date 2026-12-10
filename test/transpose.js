// Brano trasportato nella pagina: l'editor si apre nella nuova tonalità (note, accordi, accordi suggeriti)
// e "Armonizza" lo lascia lì. Tonalità di un MusicXML senza modo.
const { chromium } = require('playwright');
const path = require('path');
const sleep = ms => new Promise(r => setTimeout(r, ms));
let bad = 0;
const check = (ok, what) => { if (!ok) { bad++; console.log('ERRORE', what); } };
(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1280, height: 860 } });
  const errs = [];
  page.on('pageerror', e => errs.push(e.message));
  await page.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
  await page.goto('file://' + path.resolve(__dirname, '../index.html'));
  await page.evaluate(() => { localStorage.clear(); localStorage.setItem('satb-start-x', '1'); });
  await page.reload(); await sleep(1300);
  const facts = () => page.evaluate(() => document.getElementById('facts').textContent);
  check((await facts()).startsWith('Sol maggiore'), 'esempio in Sol: ' + await facts());
  // trasporta di 2 semitoni: La maggiore
  await page.evaluate(() => { const s = document.getElementById('transpose'); s.value = '2'; s.dispatchEvent(new Event('change')); });
  await sleep(700);
  check((await facts()).startsWith('La maggiore'), 'pagina in La: ' + await facts());
  const cm = await page.evaluate(() => document.getElementById('chordMsg').textContent);
  check(/tonalità originale \(Sol maggiore\).*La maggiore/.test(cm), 'avviso nella scheda Accordi: ' + cm);
  const melPage = await page.evaluate(() => SATB.parsers.parseABC(document.getElementById('abc').value).melody[0].midi);
  await page.click('#openEd2'); await sleep(600);
  const ed = await page.evaluate(() => {
    const e = SATB.editor._state, K = SATB.sketch, T = SATB.theory;
    return { key: T.keyName(e.doc.key), first: e.doc.notes.find(n => n.p != null).p, firstName: K.nameOf(e.doc.notes.find(n => n.p != null).sp), chords: K.chordList(e.doc).map(c => c.sym).slice(0, 4).join(' ') };
  });
  console.log('editor', JSON.stringify(ed));
  check(ed.key === 'La maggiore', 'editor in La: ' + ed.key);
  check(ed.first === melPage + 2 && ed.firstName.startsWith('Mi'), 'prima nota un tono sopra: ' + ed.firstName);
  check(ed.chords === 'A A7 D A', 'accordi trasportati: ' + ed.chords);
  await page.click('#edChordBtn'); await sleep(300);
  const pal = await page.evaluate(() => [...document.querySelectorAll('#edChGrid button')].map(b => b.dataset.sym).slice(0, 7).join(' '));
  console.log('accordi suggeriti', pal);
  check(pal === 'A Bm C#m D E E7 F#m', 'accordi suggeriti in La: ' + pal);
  await page.click('#edChDone').catch(() => page.keyboard.press('Escape')); await sleep(200);
  await page.click('#edApply'); await sleep(900);
  const after = await page.evaluate(() => ({ t: document.getElementById('transpose').value, k: (document.getElementById('abc').value.match(/^K:.*$/m) || [''])[0], facts: document.getElementById('facts').textContent, mel: SATB.parsers.parseABC(document.getElementById('abc').value).melody[0].midi }));
  console.log('dopo Armonizza', JSON.stringify(after));
  check(after.t === '0' && after.k.trim() === 'K:A' && after.facts.startsWith('La maggiore') && after.mel === melPage + 2, 'dopo Armonizza resta in La');
  await page.click('#openEd2'); await sleep(500);
  check(await page.evaluate(() => SATB.theory.keyName(SATB.editor._state.doc.key)) === 'La maggiore', 'riaperto in La');
  await page.click('#edClose'); await sleep(200);
  // MusicXML senza <mode>: la minore riconosciuta dalle note
  const xmlKey = await page.evaluate(() => {
    const notes = [['E', 4, 1], ['A', 4, 1], ['B', 4, 1], ['C', 5, 1], ['A', 4, 4], ['E', 5, 2], ['D', 5, 1], ['C', 5, 1], ['B', 4, 2], ['G', 4, 1, 1], ['B', 4, 1], ['A', 4, 8]];
    const n = notes.map(([s, o, d, al]) => '<note><pitch><step>' + s + '</step>' + (al ? '<alter>1</alter>' : '') + '<octave>' + o + '</octave></pitch><duration>' + d + '</duration><type>eighth</type></note>').join('');
    const xml = (mode) => '<?xml version="1.0"?><score-partwise><part-list><score-part id="P1"><part-name>M</part-name></score-part></part-list><part id="P1"><measure number="1"><attributes><divisions>2</divisions><key><fifths>0</fifths>' + mode + '</key><time><beats>11</beats><beat-type>4</beat-type></time></attributes>' + n + '</measure></part></score-partwise>';
    return [SATB.theory.keyName(SATB.parsers.musicXMLToSong(xml('')).key), SATB.theory.keyName(SATB.parsers.musicXMLToSong(xml('<mode>major</mode>')).key)];
  });
  console.log('MusicXML', xmlKey.join(' / '));
  check(xmlKey[0] === 'La minore' && xmlKey[1] === 'Do maggiore', 'MusicXML: ' + xmlKey.join(' / '));
  check(!errs.length, 'errori: ' + errs.join(' | '));
  await browser.close();
  if (bad) { console.log(bad + ' errori'); process.exit(1); }
  console.log('trasposizione nella pagina ok');
})();
