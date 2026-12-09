// La melodia scritta non cambia: gli accordi (scritti, scelti dalle idee armoniche, a metà di una nota)
// non spezzano mai le note della melodia, né nella partitura né nel MusicXML né nell'editor.
// Gli accordi scritti senza punti cadono sui movimenti. Esce con codice 1 se qualcosa non va.
const path = require('path');
const fs = require('fs');
for (const f of ['theory', 'harmonize', 'parsers', 'exporters', 'arrange', 'sketch']) require(path.join(__dirname, '../js', f + '.js'));
const S = globalThis.SATB, P = S.parsers, X = S.exporters, E = S.engine, A = S.arrange, K = S.sketch;
let fails = 0;
const fail = (...a) => { fails++; console.log('ERRORE', ...a); };
const app = fs.readFileSync(path.join(__dirname, '../js/app.js'), 'utf8');
const EXAMPLE = eval(app.match(/const EXAMPLE = (`[\s\S]*?`);/)[1]);
const mel = s => s.melody.map(n => n.start + ':' + n.dur + ':' + n.midi).join(' ');
const chs = list => list.map(c => c.start + (c.ch ? c.ch.sym : c.sym)).join(',');
const at = (abc, line) => P.parseChordLine(line, P.parseABC(abc)).chords.map(c => c.start).join(',');

// 1. accordi senza punti: sui movimenti, i primi più lunghi
const W = 'X:1\nM:4/4\nL:1/8\nK:C\nc8 |]';
if (at(W, '| Dm Em G |') !== '0,8,12') fail('3 accordi in 4/4', at(W, '| Dm Em G |'));
if (at(W, '| C G |') !== '0,8') fail('2 accordi in 4/4', at(W, '| C G |'));
if (at(W, '| C D E F G |') !== '0,4,8,12,14') fail('5 accordi in 4/4 (a crome)', at(W, '| C D E F G |'));
if (at('X:1\nM:3/4\nL:1/4\nK:C\nc3 |]', '| C G |') !== '0,8') fail('2 accordi in 3/4');
if (at('X:1\nM:2+2+3/8\nL:1/8\nK:C\nc2 c2 c3 |]', '| C G |') !== '0,8') fail('2 accordi in 7/8 (2+2+3)');
if (at('X:1\nM:2+2+3/8\nL:1/8\nK:C\nc2 c2 c3 |]', '| C F G |') !== '0,4,8') fail('3 accordi in 7/8 (2+2+3)');
if (at('X:1\nM:6/8\nL:1/8\nK:C\nc6 |]', '| C G |') !== '0,6') fail('2 accordi in 6/8');
// levare di due movimenti: gli accordi sui movimenti della levare
if (at('X:1\nM:4/4\nL:1/8\nK:C\nG2 A2 | c8 |]', '| G D | C F G |') !== '0,4,8,16,20') fail('levare', at('X:1\nM:4/4\nL:1/8\nK:C\nG2 A2 | c8 |]', '| G D | C F G |'));

// 2. la parte con la melodia è uguale con e senza accordi (a parte le sigle e la voce invisibile con le sigle)
const sOnly = abc => abc.split('\n').filter(l => l.startsWith('[V:S]')).map(l => l.replace(/"[^"]*"/g, '').replace(/ &[^|]*?(?= \|)/g, '')).join('\n');
const head = abc => abc.split('\n').filter(l => /^[A-Z]:/.test(l) && !l.startsWith('V:')).join('\n') + '\n';
function check(name, abc, line, colore) {
  const base = P.parseABC(abc);
  const cl = line ? P.parseChordLine(line, base).chords : base.chords;
  let song = Object.assign({}, base, { chords: cl });
  const arr = A.arrange(song, { strofe: [{ v: 0, colore: colore || 0 }], choices: {}, seed: 0 });
  song = arr.song;
  const res = E.harmonize(song, { sections: arr.sections });
  for (const staves of [4, 2]) {
    const withCh = X.toABC(song, res, { staves, showLyrics: false });
    const noCh = X.toABC(Object.assign({}, song, { chords: [] }), res, { staves, showLyrics: false });
    if (sOnly(withCh) !== sOnly(noCh)) fail(name, 'la melodia cambia con gli accordi (' + staves + ' righi)', '\n' + sOnly(withCh), '\n' + sOnly(noCh));
    // rilette, le righe del soprano danno la melodia e gli accordi, ognuno al suo posto
    const back = P.parseABC(head(withCh) + withCh.split('\n').filter(l => l.startsWith('[V:S]')).join('\n').replace(/\[V:S\] /g, ''));
    if (mel(back) !== mel(song)) fail(name, 'melodia riletta diversa', staves);
    if (chs(back.chords) !== chs(song.chords)) fail(name, 'accordi riletti diversi', staves, chs(back.chords), '|', chs(song.chords));
  }
  const xml = X.toMusicXML(song, res), xmlNo = X.toMusicXML(Object.assign({}, song, { chords: [] }), res);
  const p1 = x => x.split('<part id="P1">')[1].split('</part>')[0].replace(/<harmony>.*?<\/harmony>/g, '');
  if (p1(xml) !== p1(xmlNo)) fail(name, 'MusicXML: la melodia cambia con gli accordi');
  if ((xml.match(/<harmony>/g) || []).length !== song.chords.length) fail(name, 'MusicXML: sigle', (xml.match(/<harmony>/g) || []).length, song.chords.length);
  return { song, res, xml };
}
// il caso della prova: nota tenuta per tutta la battuta, tre accordi senza punti; e la linea cromatica
const PROVA = 'X:1\nT:Nuova melodia\nM:4/4\nL:1/8\nK:Dm\nF B A2 d e g f | d8 |]';
const r = check('prova', PROVA, '| Dm | Dm Em G |', 0);
check('prova con le idee', PROVA, '| Dm | Dm Em G |', 3);
const sLine = X.toABC(r.song, r.res, {}).split('\n').filter(l => l.startsWith('[V:S]')).join(' ');
if (!/d16 & x8 "Em"x4 "G"x4 \|\]/.test(sLine)) fail('prova: semibreve intera e sigle sulla voce invisibile', sLine);
if (!/<offset>8<\/offset>/.test(r.xml)) fail('prova: MusicXML con <offset>');
check('esempio', EXAMPLE, null, 0);
check('esempio colore 3', EXAMPLE, null, 3);
check('accordi a crome', 'X:1\nM:4/4\nL:1/8\nK:C\nc4 d4 | e8 | g4- g2 f2 | e8 |]', '| C . . F . G . . | C . . . . . Am . | F . G7 . . . C . | C |', 0);
check('sette ottavi', 'X:1\nM:2+2+3/8\nL:1/8\nK:G\nG2 B2 d3 | c4 B3 | A7 |]', '| G C D | C . G | D . . D7 |', 0);
check('levare', 'X:1\nM:3/4\nL:1/4\nK:F\nC | F3 | A2 c | f3 |]', '| C | F Bb | F C | F |', 0);

// 3. editor: un accordo dentro una nota non la divide (né nel disegno né nell'ABC che torna alla pagina)
{
  const f = K.fromSong(P.parseABC('X:1\nM:4/4\nL:1/8\nK:C\n"C"c4- "G7"c2- "F"c2 | "C"e8 |]'));
  const out = K.toABC(f).abc;
  const body = out.split('\n').filter(l => !/^[A-Za-z]:/.test(l)).join(' ');
  if (/-/.test(body.replace(/"[^"]*"/g, ''))) fail('editor: nota divisa', body);
  if (!/"C"c8 & x4 "G7"x2 "F"x2/.test(body)) fail('editor: sigle sulla voce invisibile', body);
  const v = K.toABC(f, { forView: true });
  if (v.pieces.length !== 2) fail('editor: un pezzo per nota nel disegno', v.pieces.join());
  const back = P.parseABC(out);
  if (mel(back) !== '0:16:72 16:16:76' || chs(back.chords) !== '0C,8G7,12F,16C') fail('editor: ritorno', mel(back), chs(back.chords));
  // accordo a metà di una nota legata oltre la stanghetta: va nella battuta dopo
  const g = K.fromSong(P.parseABC('X:1\nM:4/4\nL:1/8\nK:C\n"C"c4 e4- | e4 "G"d4 |]'));
  K.setChordAt(g, 20, 'Am');
  const gb = P.parseABC(K.toABC(g).abc);
  if (chs(gb.chords) !== '0C,20Am,24G' || mel(gb) !== '0:8:72 8:16:76 24:8:74') fail('editor: accordo dopo la stanghetta', chs(gb.chords), mel(gb));
}
// 4. tante prove di armonizzazione (altre soluzioni, colori, idee, strofe, viste): la melodia di partenza non si tocca
{
  const base = P.parseABC(EXAMPLE), before = JSON.stringify(base);
  for (let seed = 0; seed < 12; seed++) {
    const strofe = [{ colore: seed % 4, mv: 0, mode: 'homo' }, { colore: 3, mv: seed % 3, mode: seed % 2 ? 'pad' : 'homo' }];
    const arr = A.arrange(Object.assign({}, base, { chords: base.chords }), { strofe, choices: {}, seed });
    const res = E.harmonize(arr.song, { sections: arr.sections, seed, diff: seed % 3 });
    X.toABC(arr.song, res, { staves: seed % 2 ? 2 : 4, lyricsFor: seed % 3 ? 'mel' : null }); X.toMusicXML(arr.song, res); X.toMIDI(arr.song, res);
  }
  if (JSON.stringify(base) !== before) fail('dopo tante prove la melodia di partenza è cambiata');
}
console.log(fails ? fails + ' errori' : 'melodia intatta');
process.exit(fails ? 1 : 0);
