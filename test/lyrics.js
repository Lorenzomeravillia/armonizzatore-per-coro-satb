// Prova del testo sillabato nella pagina (telefono e computer): «Testo sillabato» apre l'editor sul testo,
// il contatore dice quante sillabe mancano, saved_a mette due sillabe sulla stessa nota (saved‿a nella partitura),
// «Armonizza» torna alla pagina. Un MusicXML con <elision> si legge come una sillaba sola. «Legatura» su una nota
// lunga che passa la stanghetta la divide in due note, e se ne abbassa una sola. Un tocco su una sillaba della
// partitura della pagina apre la barra del testo: la correzione va nella melodia della pagina e nell'editor.
// «Dividi in sillabe» divide un testo italiano scritto normalmente; i tasti - e _ scrivono i due segni con un tocco.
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
    // il testo si corregge anche dalla partitura della pagina: un tocco su una sillaba apre la barra
    const tapLyr = async (txt, nth) => {
      const q = await page.evaluate(([txt, nth]) => {
        const els = [...document.querySelectorAll('#score .abcjs-lyric')].filter(e => e.textContent.replace(/[-\s]+$/, '') === txt);
        const e = els[nth || 0];
        if (!e) return null;
        e.scrollIntoView({ block: 'center' });
        const r = e.getBoundingClientRect();
        return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
      }, [txt, nth]);
      if (!q) return false;
      await sleep(250);
      if (name === 'phone') await page.touchscreen.tap(q.x, q.y); else await page.mouse.click(q.x, q.y);
      await sleep(450);
      return true;
    };
    const bar = () => page.evaluate(() => ({
      open: !document.getElementById('lyrBar').hidden, val: document.getElementById('lyrIn').value,
      pos: document.getElementById('lyrPos').textContent, focus: document.activeElement && document.activeElement.id,
      mark: !!document.querySelector('.lyrmark'),
      // il testo delle strofe della melodia della pagina, come lo scrive l'editor
      w: SATB.sketch.fromSong(SATB.parsers.parseABC(document.getElementById('abc').value), []).lyrics,
      lyr: [...document.querySelectorAll('#score .abcjs-lyric')].map(e => e.textContent),
    }));
    check(await tapLyr('sweet'), name + ' sillaba "sweet" nella partitura');
    const b0 = await bar();
    check(b0.open && b0.val === 'sweet' && b0.focus === 'lyrIn' && b0.mark, name + ' barra del testo aperta su "sweet" ' + JSON.stringify(b0).slice(0, 200));
    await page.keyboard.type('dolce'); await page.keyboard.press('Enter'); await sleep(250);
    const b1 = await bar();
    check(b1.val === 'the' && /sweet/.test(b1.w.join()) === false && /how dolce the sound/.test(b1.w[0]), name + ' Invio scrive "dolce" e passa a "the" ' + JSON.stringify(b1.w));
    // trattino in fondo: la parola continua e si passa da soli alla nota dopo; spazio su una sillaba scelta: la si lascia
    await page.keyboard.type('a-'); await sleep(250);
    const b2 = await bar();
    check(b2.val === 'sound' && /dolce a-sound that/.test(b2.w[0]), name + ' "a-" passa alla nota dopo ' + JSON.stringify([b2.val, b2.w[0]]));
    await page.keyboard.type(' '); await sleep(250);
    const b3 = await bar();
    check(b3.val === 'that' && b3.w[0] === b2.w[0], name + ' spazio: nota dopo senza cambiare ' + JSON.stringify([b3.val, b3.w[0]]));
    await sleep(900);
    const b4 = await bar();
    check(b4.lyr.includes('dolce') && b4.lyr.some(t => /^a-?$/.test(t.trim())) && b4.open && b4.mark, name + ' la partitura ridisegnata con "dolce" e la barra ancora aperta ' + b4.lyr.slice(0, 12).join(' '));
    if (name === 'phone') await page.screenshot({ path: path.join(__dirname, 'shot-phone-testo-partitura.png') });
    // seconda strofa (la seconda riga w:)
    if (await tapLyr('taught')) {
      const b5 = await bar();
      check(b5.val === 'taught' && /^Strofa 2/.test(b5.pos), name + ' sillaba della strofa 2 ' + JSON.stringify([b5.val, b5.pos]));
      await page.keyboard.type('told'); await page.keyboard.press('Enter'); await sleep(250);
      const b6 = await bar();
      check(/that told my/.test(b6.w[1]) && /dolce a-sound/.test(b6.w[0]), name + ' strofa 2 corretta ' + JSON.stringify(b6.w));
    } else check(false, name + ' nessun "taught" nella partitura');
    await page.click('#lyrClose'); await sleep(300);
    const b7 = await bar();
    check(!b7.open && !b7.mark, name + ' «Fatto» chiude la barra');
    // una nota (non la sillaba) parte ancora da lì
    const nh = await page.evaluate(() => {
      const e = [...document.querySelectorAll('#score .abcjs-note .abcjs-notehead')].find(x => { const r = x.getBoundingClientRect(); return r.top > 120 && r.bottom < innerHeight - 160; });
      if (!e) return null;
      const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    });
    if (nh) {
      if (name === 'phone') await page.touchscreen.tap(nh.x, nh.y); else await page.mouse.click(nh.x, nh.y);
      await sleep(500);
      const pl = await page.evaluate(() => ({ lab: document.getElementById('play').getAttribute('aria-label'), bar: !document.getElementById('lyrBar').hidden }));
      check(pl.lab === 'Pausa' && !pl.bar, name + ' tocco su una nota: si ascolta da lì ' + JSON.stringify(pl));
      if (pl.lab === 'Pausa') await page.click('#play');
    } else check(false, name + ' nessuna testa di nota in vista');
    // l'editor ritrova il testo corretto
    if (name === 'phone' && !(await page.isVisible('#openEdLyr'))) { await page.click('#tbMel'); await sleep(400); }
    await page.click('#openEdLyr'); await sleep(700);
    const tx = await page.evaluate(() => [...document.querySelectorAll('#edLyrList textarea')].map(t => t.value));
    check(/dolce a-sound/.test(tx[0]) && /that told my/.test(tx[1] || ''), name + ' l\'editor ha il testo corretto ' + JSON.stringify(tx));
    await page.click('#edClose'); await sleep(400);
    if (name === 'phone' && await page.isVisible('#sheet')) { /* il pannello resta com'era */ }
    // MusicXML con due sillabe sulla stessa nota
    const xmlText = await page.evaluate(() => {
      const xml = '<?xml version="1.0"?><score-partwise version="3.1"><part-list><score-part id="P1"><part-name>S</part-name></score-part></part-list><part id="P1"><measure number="1"><attributes><divisions>1</divisions><key><fifths>0</fifths></key><time><beats>2</beats><beat-type>4</beat-type></time></attributes>'
        + '<note><pitch><step>C</step><octave>4</octave></pitch><duration>1</duration><type>quarter</type><lyric number="1"><syllabic>single</syllabic><text>che</text><elision>‿</elision><syllabic>single</syllabic><text>il</text></lyric></note>'
        + '<note><pitch><step>D</step><octave>4</octave></pitch><duration>1</duration><type>quarter</type><lyric number="1"><syllabic>single</syllabic><text>mio cuor</text></lyric></note></measure></part></score-partwise>';
      return SATB.parsers.musicXMLToSong(xml).melody.map(n => n.lyric && n.lyric.text);
    });
    check(JSON.stringify(xmlText) === JSON.stringify(['che‿il', 'mio‿cuor']), name + ' MusicXML con <elision>: ' + JSON.stringify(xmlText));
    // legatura dentro una nota lunga (2/4, Re che passa la stanghetta): un tocco sulla nota, «Legatura» la divide,
    // ▼ abbassa solo quella scelta, il testo resta sulle sue note
    if (!(await page.isVisible('#abc'))) { await page.click('#tbMel'); await sleep(400); }
    if (!(await page.isVisible('#abc'))) { await page.click('#tabAbc'); await sleep(200); }
    await page.fill('#abc', 'X:1\nT:Legatura\nM:2/4\nL:1/8\nK:D\n"A"A, D3- | "D"D3 E | "A"D A,3 |]\nw: mo fon-do spez-ze\n');
    await sleep(1500);
    if (name === 'phone' && !(await page.isVisible('#openEd'))) { await page.click('#tbMel'); await sleep(400); }
    await page.click('#openEd'); await sleep(800);
    const pt = i => page.evaluate(i => {
      const x = SATB.editor._state.els.find(e => e.idx === i);
      const r = x.els[0].getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    }, i);
    const p1 = await pt(1);
    if (name === 'phone') await page.touchscreen.tap(p1.x, p1.y); else await page.mouse.click(p1.x, p1.y);
    await sleep(300);
    const t0 = await page.evaluate(() => ({ sel: SATB.editor._state.sel, pressed: document.getElementById('edTie').getAttribute('aria-pressed'), dis: document.getElementById('edTie').disabled, n: SATB.editor._state.doc.notes.length }));
    check(t0.sel === 1 && t0.pressed === 'true' && !t0.dis, name + ' nota lunga scelta, Legatura premuta ' + JSON.stringify(t0));
    await page.click('#edTie'); await sleep(400);
    const t1 = await page.evaluate(() => { const e = SATB.editor._state; return { n: e.doc.notes.length, d: e.doc.notes.slice(1, 3).map(x => x.d + ':' + x.p), sel: e.sel, pressed: document.getElementById('edTie').getAttribute('aria-pressed'), lyr: e.doc.lyrics[0], toast: document.getElementById('edToast').textContent }; });
    check(t1.n === t0.n + 1 && t1.d.join() === '6:62,6:62' && t1.pressed === 'false', name + ' Legatura divide la nota ' + JSON.stringify(t1));
    check(t1.lyr === 'mo fon-_ do spez-ze', name + ' testo dopo la divisione: ' + t1.lyr);
    // la seconda metà: un semitono sotto (Do♯)
    const p2 = await pt(2);
    if (name === 'phone') await page.touchscreen.tap(p2.x, p2.y); else await page.mouse.click(p2.x, p2.y);
    await sleep(300);
    await page.click('#edDown'); await sleep(400);
    const t2 = await page.evaluate(() => SATB.editor._state.doc.notes.map(x => x.p).join());
    check(t2 === '57,62,61,64,62,57', name + ' abbassata solo la seconda: ' + t2);
    if (name === 'phone') await page.screenshot({ path: path.join(__dirname, 'shot-phone-slega.png') });
    // Annulla rimette la nota intera
    await page.click('#edUndo'); await sleep(250); await page.click('#edUndo'); await sleep(300);
    const t3 = await page.evaluate(() => SATB.editor._state.doc.notes.map(x => x.d).join());
    check(t3 === '2,12,2,2,6', name + ' Annulla: ' + t3);
    await page.click('#edApply'); await sleep(1200);
    // sillabazione automatica: il testo scritto normalmente si divide da solo, la sinalefe si toglie e si rimette
    if (!(await page.isVisible('#abc'))) { await page.click('#tbMel'); await sleep(400); }
    if (!(await page.isVisible('#abc'))) { await page.click('#tabAbc'); await sleep(200); }
    await page.fill('#abc', 'X:1\nT:Sillabe\nM:4/4\nL:1/4\nK:C\n"C"C D E F | "G"G A B c | "C"c4 |]\n');
    await sleep(1500);
    if (name === 'phone' && !(await page.isVisible('#openEdLyr'))) { await page.click('#tbMel'); await sleep(400); }
    await page.click('#openEdLyr'); await sleep(700);
    const ta0 = '#edLyrList textarea >> nth=0';
    await page.fill(ta0, 'Noi siamo gli ultimi del mondo'); await sleep(300);
    const tapB = async sel => { if (name === 'phone') await page.tap(sel); else await page.click(sel); await sleep(350); };
    await tapB('#edSyl');
    const s1 = await page.inputValue(ta0), hs1 = await head();
    check(s1 === 'Noi sia-mo gli_ul-ti-mi del mon-do' && /una per nota/.test(hs1), name + ' «Dividi in sillabe» ' + JSON.stringify([s1, hs1]));
    await tapB('#edSylSin');
    const s2 = await page.inputValue(ta0);
    check(s2 === 'Noi sia-mo gli ul-ti-mi del mon-do', name + ' senza sinalefe: ' + s2);
    await tapB('#edSylSin');
    check(await page.inputValue(ta0) === s1, name + ' sinalefe rimessa');
    if (name === 'phone') await page.screenshot({ path: path.join(__dirname, 'shot-phone-sillabe.png') });
    // i tasti - e _: il segno entra dove c'è il cursore e il cursore resta nella casella
    await page.fill(ta0, 'Noi sia-mo gli ul-ti-mi del mondo');
    await page.focus(ta0);
    await page.evaluate(() => { const t = document.querySelector('#edLyrList textarea'); const p = t.value.indexOf(' ul'); t.setSelectionRange(p, p + 1); });
    await tapB('#edKeyUs');
    await page.evaluate(() => { const t = document.querySelector('#edLyrList textarea'); t.setSelectionRange(t.value.length - 2, t.value.length - 2); });
    await tapB('#edKeyHy');
    const k1 = await page.evaluate(() => ({ v: document.querySelector('#edLyrList textarea').value, f: document.activeElement && document.activeElement.tagName, doc: SATB.editor._state.doc.lyrics[0] }));
    check(k1.v === 'Noi sia-mo gli_ul-ti-mi del mon-do' && k1.f === 'TEXTAREA' && k1.doc === k1.v, name + ' tasti _ e - nel testo ' + JSON.stringify(k1));
    await tapB('#edLyrGo'); await sleep(1500);
    // nella barra sotto la partitura: - in fondo alla sillaba scelta e si passa alla nota dopo
    check(await tapLyr('Noi'), name + ' sillaba "Noi" nella partitura');
    await tapB('#lyrKeyHy');
    const k2 = await bar();
    check(k2.val === 'sia-' && /^Noi-sia-mo/.test(k2.w[0]) && k2.focus === 'lyrIn', name + ' tasto - nella barra: ' + JSON.stringify([k2.val, k2.w[0], k2.focus]));
    await page.keyboard.type('se'); await tapB('#lyrKeyUs'); await page.keyboard.type('un'); await page.keyboard.press('Enter'); await sleep(250);
    const k3 = await bar();
    check(/Noi-se_un mo/.test(k3.w[0]), name + ' tasto _ nella barra: ' + k3.w[0]);
    if (name === 'phone') await page.screenshot({ path: path.join(__dirname, 'shot-phone-tasti.png') });
    await tapB('#lyrClose');
    check(!errs.length, name + ' errori: ' + errs.join(' | '));
    console.log(name, 'contatore:', h1, '· pagina:', (after.abc.match(/[^ ]* saved‿a[^ ]* [^ ]*/) || [''])[0]);
    await ctx.close();
  }
  await browser.close();
  console.log(bad ? bad + ' errori' : 'testo sillabato nella pagina ok');
  process.exit(bad ? 1 : 0);
})();
