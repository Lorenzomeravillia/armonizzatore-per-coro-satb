// Caricare un file: il tipo si riconosce dal contenuto (anche senza estensione), su iPhone e iPad il pulsante non
// filtra i tipi (iOS ingrigisce .abc e .mxl, che non conosce), un PDF o una foto si dicono invece di finire nell'ABC
const { chromium, devices } = require('playwright');
const path = require('path');
const sleep = ms => new Promise(r => setTimeout(r, ms));
let bad = 0;
const err = (...a) => { bad++; console.log('ERRORE', ...a); };
const GORIZIA = `X:1
T:O Gorizia tu sei maledetta
C:Tradizionale (1916)
M:3/4
L:1/8
Q:1/4=125
K:Em
B,B, | "Em"G2 G3 G | "B7"G2 F3 G | "Em"F2 E4- | E3 z ee |
w: La mat-ti-na del cin-que d'a-go-sto si muo-
"Am"d2 c3 d | "D7"e2 d2 c2 | "G"c2 B4- | "Em"B3 z Bc |
w: ve-van le trup-pe~i-ta-lia-ne per Go-
"Am"d2 c3 B | "B7"A2 G3 F | "Em"E2 B4- | B3 z cB |
w: ri-zia le ter-re lon-ta-ne e do-
"Am"A2 F3 G | "B7"A2 F3 ^D | "Em"E6- | E2 z2 |]
w: len-te o-gnun si par-tì.
`;
(async () => {
  const browser = await chromium.launch();
  for (const [name, opt] of [['desktop', { viewport: { width: 1280, height: 860 } }], ['iphone', devices['iPhone 13']]]) {
    const ctx = await browser.newContext(opt);
    const page = await ctx.newPage();
    const errs = [];
    page.on('pageerror', e => errs.push(e.message));
    await page.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
    await page.goto('file://' + path.resolve(__dirname, '../index.html'));
    await page.evaluate(() => { localStorage.clear(); localStorage.setItem('satb-start-x', '1'); });
    await page.reload(); await sleep(1300);
    const accept = await page.evaluate(() => document.getElementById('file').getAttribute('accept'));
    if (name === 'iphone' ? accept !== null : !/\.abc/.test(accept || '')) err(name, 'filtro dei tipi', accept);
    const put = async (fname, data, mime) => { await page.setInputFiles('#file', { name: fname, mimeType: mime || '', buffer: Buffer.from(data) }); await sleep(1200); };
    const state = () => page.evaluate(() => ({ facts: document.getElementById('facts').textContent, file: document.getElementById('fileName').textContent, abc: document.getElementById('abc').value.slice(0, 40), mel: SATB.parsers.parseABC(document.getElementById('abc').value).melody.length, toast: (document.querySelector('.toast.show') || {}).textContent || '', midi: !document.getElementById('midiSel').hidden }));
    // un ABC con il suo nome, e lo stesso senza estensione
    await put('o-gorizia.abc', GORIZIA);
    let s = await state();
    if (!/^Mi minore/.test(s.facts) || s.mel !== 39 || !/O Gorizia/.test(s.abc)) err(name, 'ABC .abc', JSON.stringify(s));
    await page.click('#example').catch(() => {}); await sleep(800);
    await put('gorizia', GORIZIA);
    s = await state();
    if (!/^Mi minore/.test(s.facts) || s.mel !== 39) err(name, 'ABC senza estensione', JSON.stringify(s));
    // un MIDI e un MusicXML fatti dalla pagina, anche senza estensione
    const ex = await page.evaluate(() => { const X = SATB.exporters, st = SATB._st; return { mid: Array.from(X.toMIDI(st.song, st.res)), xml: X.toMusicXML(st.song, st.res) }; });
    await put('prova', Uint8Array.from(ex.mid));
    s = await state();
    if (!s.midi || s.file !== 'File: prova' || !/^Mi minore/.test(s.facts)) err(name, 'MIDI senza estensione', JSON.stringify(s));
    await put('prova.dat', ex.xml);
    s = await state();
    if (s.file !== 'File: prova.dat' || s.midi || !/^Mi minore/.test(s.facts)) err(name, 'MusicXML senza estensione giusta', JSON.stringify(s));
    // PDF e foto: un messaggio, la pagina resta com'era
    const before = await state();
    await put('spartito.pdf', '%PDF-1.4\n%âãÏÓ\n1 0 obj\n', 'application/pdf');
    s = await state();
    console.log(name, 'pdf:', s.file);
    if (!/«spartito\.pdf» è un PDF: servono un MIDI, un MusicXML o un ABC\. Uno spartito in PDF o in foto va prima trascritto\./.test(s.file) || s.facts !== before.facts || s.abc !== before.abc) err(name, 'PDF', JSON.stringify(s));
    await put('foto.jpg', Uint8Array.from([0xFF, 0xD8, 0xFF, 0xE0, 0, 16, 74, 70, 73, 70]), 'image/jpeg');
    s = await state();
    if (!/è un'immagine/.test(s.file) || s.facts !== before.facts) err(name, 'foto', JSON.stringify(s));
    await put('note.bin', Uint8Array.from([1, 2, 0, 3, 4]));
    s = await state();
    if (!/non è un file di musica che so leggere/.test(s.file)) err(name, 'file sconosciuto', s.file);
    // Safari vecchio (prima di iOS 14): senza Blob.arrayBuffer e Blob.text si legge con FileReader
    await page.evaluate(() => { delete Blob.prototype.arrayBuffer; delete Blob.prototype.text; });
    await page.click('#example').catch(() => {}); await sleep(800);
    await put('o-gorizia.abc', GORIZIA);
    s = await state();
    if (!/^Mi minore/.test(s.facts) || s.mel !== 39) err(name, 'ABC senza Blob.text', JSON.stringify(s));
    await put('prova.mid', Uint8Array.from(ex.mid));
    s = await state();
    if (!s.midi || s.file !== 'File: prova.mid') err(name, 'MIDI senza Blob.arrayBuffer', JSON.stringify(s));
    for (const e of errs) err(name, 'pageerror:', e);
    console.log(name, 'ok:', JSON.stringify({ accept: accept && accept.slice(0, 30) }));
    await ctx.close();
  }
  await browser.close();
  if (bad) { console.log('file: ' + bad + ' errori'); process.exit(1); }
  console.log('caricamento dei file ok');
})();
