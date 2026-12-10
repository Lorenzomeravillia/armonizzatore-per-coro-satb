// Prova del modello dell'editor (senza browser): dal brano all'editor e ritorno in ABC senza perdite,
// stanghette automatiche, levare, legature, testo su più righe, tempi composti. Esce con codice 1 se qualcosa non va.
const path = require('path');
const fs = require('fs');
for (const f of ['theory', 'harmonize', 'parsers', 'exporters', 'arrange', 'sketch']) require(path.join(__dirname, '../js', f + '.js'));
const S = globalThis.SATB, P = S.parsers, K = S.sketch;
let fails = 0;
const fail = (...a) => { fails++; console.log('ERRORE', ...a); };
const app = fs.readFileSync(path.join(__dirname, '../js/app.js'), 'utf8');
const EXAMPLE = eval(app.match(/const EXAMPLE = (`[\s\S]*?`);/)[1]);
const SONGS = {
  esempio: EXAMPLE,
  minore: 'X:1\nT:Minore\nM:4/4\nL:1/8\nK:Am\n"Am"A2 B2 c2 d2 | "Am"e4 e4 | "Dm"f2 e2 d2 c2 | "E"B4 B4 | "Am"c2 B2 A2 c2 | "F"A2 G2 F2 A2 | "E"B4 "E7"^G4 | "Am"A8 |]',
  valzer: 'X:1\nT:Valzer\nM:3/4\nL:1/4\nK:F\nC | "F"F2 A | "F"c2 A | "Bb"d2 c | "F"A2 F | "C7"G2 A | "C7"B2 G | "F"A3- | "F"A2 C |\n"F"F2 A | "F"c2 f | "Bb"d2 B | "Gm"G2 B | "C7"A2 G | "C7"E2 G | "F"F3- | F2 |]',
  seiottavi: 'X:1\nT:Sei ottavi\nM:6/8\nL:1/8\nK:D\nA | "D"d2 e f2 g | "A"a3- a2 A | "G"B2 c d2 B | "A7"A6- | A3 z2 |]\nw: Al-la mat-ti-na pre-sto _ va-do al mar\n',
  dorico: 'X:1\nT:Dorico\nM:2/4\nL:1/8\nK:Ddor\n"Dm"D2 F2 | "C"E2 G2 | "Dm"A2 B2 | "G"=B4 | "Dm"d4 |]',
};
const mel = s => s.melody.map(n => n.start + ':' + n.dur + ':' + n.midi).join(' ');
const chs = s => s.chords.map(c => c.start + ':' + c.ch.sym).join(' ');
const lys = s => [0, 1].map(k => s.melody.map(n => (n.lyrics && n.lyrics[k] ? n.lyrics[k].text + n.lyrics[k].syl[0] : '.')).join(' ')).join(' / ');
for (const [name, txt] of Object.entries(SONGS)) {
  const a = P.parseABC(txt);
  const doc = K.fromSong(a);
  const out = K.toABC(doc).abc;
  const b = P.parseABC(out);
  if (mel(a) !== mel(b)) fail(name, 'note diverse');
  if (chs(a) !== chs(b)) fail(name, 'accordi diversi', chs(a), '|', chs(b));
  if (lys(a) !== lys(b)) fail(name, 'testo diverso');
  if (a.bars.join() !== b.bars.join()) fail(name, 'stanghette diverse', a.bars.join(), '|', b.bars.join());
  if ((a.verses || 1) !== (b.verses || 1)) fail(name, 'strofe', a.verses, b.verses);
  if (a.key.fifths !== b.key.fifths) fail(name, 'armatura', a.key.fifths, b.key.fifths);
  // il disegno per l'editor: una nota disegnata per ogni pezzo
  const v = K.toABC(doc, { forView: true });
  if (!v.pieces.length || v.pieces.some(i => i < 0 || i >= doc.notes.length)) fail(name, 'pezzi del disegno');
  console.log(name.padEnd(10), 'note', doc.notes.length, 'levare', doc.pickup, 'strofe', doc.lyrics.length);
}
// schizzo: note senza badare alle battute, le stanghette si mettono da sole
const d = K.emptyDoc();
d.meter = { num: 3, den: 4 };
const G = { step: 'G', alter: 0, oct: 4 }, A = { step: 'A', alter: 0, oct: 4 };
for (const [sp, dur] of [[G, 4], [A, 8], [G, 8], [A, 2], [G, 2], [A, 12], [G, 4]]) d.notes.push({ p: K.midiOf(sp), sp, d: dur });
let s = P.parseABC(K.toABC(d).abc);
if (s.bars.join() !== '0,12,24,36') fail('schizzo: stanghette', s.bars.join());
if (s.melody.length !== 7 || s.melody[2].dur !== 8) fail('schizzo: note legate oltre la stanghetta', s.melody.map(n => n.dur).join());
let t = K.tailInfo(d);
if (!t || t.missing !== 8) fail('schizzo: ultima battuta', JSON.stringify(t));
// levare scelta dalla nota: la battuta 1 comincia lì
d.pickup = 4;
s = P.parseABC(K.toABC(d).abc);
if (s.bars.join() !== '0,4,16,28') fail('levare', s.bars.join());
if (K.posLabel(d, 4) !== 'batt. 1' || K.posLabel(d, 0) !== 'batt. 0, 3° tempo') fail('numeri di battuta', K.posLabel(d, 4), K.posLabel(d, 0));
// legatura tra due note uguali: nel brano diventano una nota sola
d.notes = [{ p: 67, sp: G, d: 4, tie: true }, { p: 67, sp: G, d: 4 }, { p: 69, sp: A, d: 4 }];
d.pickup = 0; d.lyrics = ['la la'];
s = P.parseABC(K.toABC(d).abc);
if (s.melody.length !== 2 || s.melody[0].dur !== 8 || !s.melody[1].lyric) fail('legatura', s.melody.map(n => n.dur + (n.lyric ? n.lyric.text : '')).join());
// trasposizione e cambio di armatura
const e = K.fromSong(P.parseABC(SONGS.valzer));
K.transpose(e, 2);
if (K.abcKey(e.key) !== 'G' || e.notes.find(n => n.ch).ch !== 'G') fail('trasposizione', K.abcKey(e.key), e.notes.find(n => n.ch).ch);
// tavolozza degli accordi
if (K.palette({ fifths: 1, mode: 'major' }).map(x => x[0]).slice(0, 6).join() !== 'G,Am,Bm,C,D,D7') fail('tavolozza', K.palette({ fifths: 1, mode: 'major' }).map(x => x[0]).join());
// testo: sillabe, tenute e note saltate
const sl = K.lyricSlots('A-ma-zing_ grace * how');
if (sl.length !== 7 || !sl[3].hold || !sl[5].skip || sl[6].t !== 'how') fail('sillabe', JSON.stringify(sl));
// accordi dentro una nota lunga (più accordi per battuta, a livello di ottavi)
let f = K.fromSong(P.parseABC('X:1\nM:4/4\nL:1/8\nK:C\n"C"c4- "G7"c2- "F"c2 | "C"e8 |]'));
if (f.notes.length !== 2 || !f.notes[0].mid || f.notes[0].mid.map(m => m.o + m.sym).join() !== '8G7,12F') fail('accordi dentro la nota', JSON.stringify(f.notes[0]));
s = P.parseABC(K.toABC(f).abc);
if (s.melody.length !== 2 || s.melody[0].dur !== 16 || s.chords.map(c => c.start + c.ch.sym).join() !== '0C,8G7,12F,16C') fail('accordi dentro la nota: ritorno', mel(s), chs(s));
f = K.emptyDoc();
f.notes = [{ p: 72, sp: { step: 'C', alter: 0, oct: 5 }, d: 16 }, { p: 74, sp: { step: 'D', alter: 0, oct: 5 }, d: 16 }];
for (const [t0, sym] of [[0, 'C'], [6, 'Am'], [10, 'F'], [16, 'G']]) if (!K.setChordAt(f, t0, sym)) fail('accordo in', t0);
if (K.setChordAt(f, 40, 'C')) fail('accordo oltre la fine');
if (K.chordList(f).map(c => c.t + c.sym).join() !== '0C,6Am,10F,16G') fail('elenco accordi', JSON.stringify(K.chordList(f)));
if (K.soundingAt(f, 8) !== 'Am' || K.chordAt(f, 8) !== null) fail('accordo che suona', K.soundingAt(f, 8));
if (K.chordSlots(f, 1).length !== 8 || K.chordSlots(f, 1)[3].sym !== 'Am' || !K.chordSlots(f, 1)[3].ok) fail('caselle degli accordi', JSON.stringify(K.chordSlots(f, 1)));
s = P.parseABC(K.toABC(f).abc);
if (chs(s) !== '0:C 6:Am 10:F 16:G' || s.melody.length !== 2) fail('accordi a croma: ritorno', chs(s), mel(s));
f.notes[0].d = 8; K.fixMid(f, 0);
if (f.notes[0].mid.length !== 1 || f.notes[1].ch !== 'G') fail('nota accorciata', JSON.stringify(f.notes.slice(0, 2)));
// tempi irregolari: 7/8 per gruppi, M:3+2+2/8, crome unite per gruppo, note che non scavalcano i gruppi
const g = K.emptyDoc();
g.meter = { num: 7, den: 8, groups: [3, 2, 2] };
for (const dur of [2, 2, 2, 4, 4, 14]) g.notes.push({ p: 67, sp: G, d: dur });
let abc = K.toABC(g).abc;
if (!/M:3\+2\+2\/8/.test(abc) || !/GGG G2 G2 \| G3- G4 \|\]/.test(abc)) fail('7/8 (3+2+2) in ABC', abc);
s = P.parseABC(abc);
if (s.meter.num !== 7 || (s.meter.groups || []).join() !== '3,2,2' || s.bars.join() !== '0,14' || s.melody.length !== 6) fail('7/8: ritorno', JSON.stringify(s.meter), s.bars.join(), s.melody.length);
if (K.posLabel(g, 6) !== 'batt. 1, 2° tempo' || K.chordSlots(g, 1).filter(x => x.group).map(x => x.t).join() !== '0,6,10') fail('7/8: tempi e gruppi', K.posLabel(g, 6), JSON.stringify(K.chordSlots(g, 1)));
if (S.theory.meterLabel(s.meter) !== '7/8 (3+2+2)') fail('nome del tempo', S.theory.meterLabel(s.meter));
// chiavi: violino ottava sotto (scritta un'ottava sopra) e basso, le altezze restano quelle
for (const clef of ['treble-8', 'bass']) {
  const c = K.emptyDoc(); c.clef = clef;
  c.notes = [{ p: 48, sp: { step: 'C', alter: 0, oct: 3 }, d: 4 }, { p: 55, sp: { step: 'G', alter: 0, oct: 3 }, d: 4 }];
  const out = K.toABC(c).abc, back = P.parseABC(out);
  if (!out.includes('clef=' + clef) || back.clef !== clef || mel(back) !== '0:4:48 4:4:55') fail('chiave ' + clef, out, mel(back));
  if (K.fromSong(back).clef !== clef) fail('chiave dal brano', clef);
}
// partitura a 4 righi: i tenori in chiave di violino ottava sotto si scrivono un'ottava sopra (niente tagli in basso)
{
  const song = P.parseABC(EXAMPLE), res = S.engine.harmonize(song, {});
  const ten = S.exporters.toABC(song, res).split('\n').filter(l => l.startsWith('[V:T]')).join(' ');
  if (/[A-Ga-g],/.test(ten)) fail('tenori un\'ottava sopra', ten.slice(0, 80));
}
// riga degli accordi della pagina: anche accordi a croma (fuori dai movimenti) tornano al loro posto
{
  const song = P.parseABC('X:1\nM:4/4\nL:1/8\nK:C\n"C"c3 "F"c "G7"d4 | "C"e2 "Am"e2 "Dm"f "G"f3 | "C"c8 |]');
  const line = P.formatChordLine(song), back = P.parseChordLine(line, song).chords.map(c => c.start + c.ch.sym).join();
  if (back !== song.chords.map(c => c.start + c.ch.sym).join()) fail('riga degli accordi a crome', line, back);
  const line2 = P.formatChordLine(P.parseABC(SONGS.valzer));
  if (/\. \. \./.test(line2)) fail('riga degli accordi a movimenti', line2);
}
// togliere la legatura dentro una nota lunga: due note uguali, il testo resta al suo posto
{
  // 2/4: Re lungo sei crome che passa la stanghetta (Re. ⁀ Re.), come da un MIDI
  const song = P.parseABC('X:1\nM:2/4\nL:1/8\nK:D\n"A"A, D3- | "D"D3 E | "A"D A,3 |]\nw: mo fon-do spez-ze\n');
  const doc = K.fromSong(song);
  const i = doc.notes.findIndex(n => n.d === 12);
  if (i < 0) fail('divisione: nota lunga non trovata', doc.notes.map(n => n.d).join());
  else {
    const t = K.splitAt(doc, i), st = K.starts(doc);
    if (t !== st[i] + 6) fail('divisione: punto', t, st[i]);
    const before = K.lyricSlots(doc.lyrics[0]).length;
    if (!K.splitNote(doc, i)) fail('divisione non fatta');
    const a = doc.notes[i], b2 = doc.notes[i + 1];
    if (a.d !== 6 || b2.d !== 6 || a.p !== b2.p || a.tie || b2.ch !== 'D') fail('divisione: note', JSON.stringify([a, b2]));
    // la seconda è una nota nuova che riceve una sillaba: nel testo entra un _ e le sillabe dopo non si spostano
    if (doc.lyrics[0] !== 'mo fon-_ do spez-ze') fail('divisione: testo', doc.lyrics[0]);
    if (K.lyricSlots(doc.lyrics[0]).length !== before + 1) fail('divisione: sillabe', doc.lyrics[0]);
    const s2 = P.parseABC(K.toABC(doc).abc);
    const ly = s2.melody.map(n => n.lyric ? n.lyric.text : '');
    const j = s2.melody.findIndex(n => n.lyric && n.lyric.text === 'do');
    if (j < 0 || s2.melody[j].midi !== 64 || s2.melody[j - 1].lyric || s2.melody[j - 2].lyric.text !== 'fon') fail('divisione: do non sulla sua nota', ly.join(' '));
    // ora si abbassa solo la seconda
    b2.sp = { step: 'C', alter: 1, oct: 4 }; b2.p = 61;
    const s3 = P.parseABC(K.toABC(doc).abc);
    if (s3.melody.filter(n => n.midi === 61).length !== 1) fail('divisione: abbassata una sola', s3.melody.map(n => n.midi).join());
    // nessuna altra legatura da togliere
    if (K.splitAt(doc, i) != null) fail('divisione: il primo pezzo si divide ancora');
  }
  // accordo a metà della nota: va sul pezzo giusto
  const d2 = K.emptyDoc(); d2.meter = { num: 2, den: 4 };
  d2.notes = [{ p: 62, sp: { step: 'D', alter: 0, oct: 4 }, d: 4, ch: 'G' }, { p: 64, sp: { step: 'E', alter: 0, oct: 4 }, d: 12, ch: 'C', mid: [{ o: 4, sym: 'F' }, { o: 8, sym: 'G7' }] }];
  d2.lyrics = ['la luce'];
  K.splitNote(d2, 1);
  const [x, y] = [d2.notes[1], d2.notes[2]];
  if (x.d !== 4 || y.d !== 8 || x.ch !== 'C' || x.mid || y.ch !== 'F' || !y.mid || y.mid[0].o !== 4 || y.mid[0].sym !== 'G7') fail('divisione: accordi', JSON.stringify([x, y]));
  if (d2.lyrics[0] !== 'la luce') fail('divisione: testo in fondo', d2.lyrics[0]);
  // tempi in ottavi: Re lungo un 7/8 intero (2+2+3) si disegna a pezzi legati e si divide al primo gruppo
  const d3 = K.emptyDoc(); d3.meter = { num: 7, den: 8, groups: [2, 2, 3] };
  d3.notes = [{ p: 62, sp: { step: 'D', alter: 0, oct: 4 }, d: 14 }];
  const t3 = K.splitAt(d3, 0);
  if (t3 == null || t3 <= 0 || t3 >= 14) fail('divisione in 7/8', t3);
  // una nota scritta con una figura sola non si divide
  const d4 = K.emptyDoc(); d4.notes = [{ p: 60, sp: { step: 'C', alter: 0, oct: 4 }, d: 8 }];
  if (K.splitAt(d4, 0) != null) fail('una minima in 4/4 non ha legature');
  // legare e slegare due note uguali tiene il testo al suo posto (il _ entra ed esce)
  const d5 = K.emptyDoc();
  d5.notes = [60, 60, 62, 64].map(p => ({ p, sp: { step: { 60: 'C', 62: 'D', 64: 'E' }[p], alter: 0, oct: 4 }, d: 4 }));
  d5.notes[0].tie = true; d5.lyrics = ['sol la mi', 'do_ re mi'];
  delete d5.notes[0].tie; K.lyrInsertHold(d5, K.bearers(d5).indexOf(1));
  if (d5.lyrics.join('|') !== 'sol_ la mi|do__ re mi') fail('slegare: testo', d5.lyrics.join('|'));
  d5.notes[0].tie = true; K.lyrDropHold(d5, 1);
  if (d5.lyrics.join('|') !== 'sol la mi|do_ re mi') fail('legare: testo', d5.lyrics.join('|'));
}
console.log(fails ? fails + ' errori' : 'editor ok');
process.exit(fails ? 1 : 0);
