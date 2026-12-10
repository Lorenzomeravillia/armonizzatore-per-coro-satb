// Tonalità: accordi suggeriti dall'editor, tonalità letta dai file MIDI, trasposizione portata nell'editor
const path = require('path');
for (const f of ['theory', 'harmonize', 'parsers', 'exporters', 'sketch']) require(path.join(__dirname, '../js', f + '.js'));
const S = globalThis.SATB, T = S.theory, P = S.parsers, E = S.engine, K = S.sketch;
let bad = 0;
const check = (ok, what) => { if (!ok) { bad++; console.log('ERRORE', what); } };
const syms = key => K.palette(key).map(p => p[0]).join(' ');

// 1. gli accordi suggeriti sono quelli della tonalità del brano, con la grafia giusta
const pal = {
  'Do maggiore': [{ fifths: 0, mode: 'major' }, 'C Dm Em F G G7 Am Bdim D7 E7 A7 C7 Fm'],
  'Re maggiore': [{ fifths: 2, mode: 'major' }, 'D Em F#m G A A7 Bm C#dim E7 F#7 B7 D7 Gm'],
  'Si♭ maggiore': [{ fifths: -2, mode: 'major' }, 'Bb Cm Dm Eb F F7 Gm Adim C7 D7 G7 Bb7 Ebm'],
  'Mi♭ maggiore': [{ fifths: -3, mode: 'major' }, 'Eb Fm Gm Ab Bb Bb7 Cm Ddim F7 G7 C7 Eb7 Abm'],
  'La minore': [{ fifths: 0, mode: 'minor' }, 'Am Dm E E7 F C G Bm7b5 G7 A7 D A'],
  'Re minore': [{ fifths: -1, mode: 'minor' }, 'Dm Gm A A7 Bb F C Em7b5 C7 D7 G D'],
  'Fa♯ minore': [{ fifths: 3, mode: 'minor' }, 'F#m Bm C# C#7 D A E G#m7b5 E7 F#7 B F#'],
};
for (const [name, [key, want]] of Object.entries(pal)) {
  check(T.keyName(key) === name, 'nome della tonalità ' + T.keyName(key));
  check(syms(key) === want, name + ': ' + syms(key));
}
console.log('accordi suggeriti per tonalità ok (' + Object.keys(pal).length + ')');

// 2. file MIDI: l'armatura dichiarata si controlla sulle note
function vlq(n) { const b = [n & 0x7f]; while ((n >>= 7)) b.unshift((n & 0x7f) | 0x80); return b; }
function midi(notes, keySig) { // notes: [midi, crome]; 480 tick per semiminima
  const ev = [];
  ev.push(0, 0xff, 0x58, 4, 4, 2, 24, 8);
  if (keySig) ev.push(0, 0xff, 0x59, 2, keySig.fifths & 0xff, keySig.mode === 'minor' ? 1 : 0);
  for (const [m, d] of notes) { ev.push(0, 0x90, m, 80); ev.push(...vlq(d * 240), 0x80, m, 0); }
  ev.push(0, 0xff, 0x2f, 0);
  const hdr = [0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 0, 0, 1, 0x01, 0xe0];
  const len = ev.length, trk = [0x4d, 0x54, 0x72, 0x6b, (len >>> 24) & 255, (len >>> 16) & 255, (len >>> 8) & 255, len & 255];
  return new Uint8Array(hdr.concat(trk, ev)).buffer;
}
const N = s => s.trim().split(/\s+/).map(t => { const [p, d] = t.split(':'); const m = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }[p[0]] + (p[1] === '#' ? 1 : p[1] === 'b' ? -1 : 0); return [12 * (+p.slice(-1) + 1) + m, +d || 2]; });
// Bella ciao (la minore), Amazing Grace (sol maggiore), Re maggiore, inizio dell'Internazionale in Si♭
const bella = N('E4:1 A4:1 B4:1 C5:1 A4:4 E4:1 A4:1 B4:1 C5:1 A4:4 E4:1 A4:1 B4:1 C5:2 B4:1 A4:1 C5:2 B4:1 A4:1 E5:2 E5:2 E5:1 E5:1 D5:1 E5:1 F5:1 F5:4 F5:1 E5:1 D5:1 F5:1 E5:4 E5:1 D5:1 C5:1 B4:2 E5:2 C5:2 B4:2 A4:4');
const grace = N('D4:2 G4:4 B4:1 G4:1 B4:4 A4:2 G4:4 E4:2 D4:4 D4:2 G4:4 B4:1 G4:1 B4:4 A4:2 D5:6 B4:2 D5:4 B4:1 G4:1 B4:4 A4:2 G4:4 E4:2 D4:4 D4:2 G4:4 B4:1 G4:1 B4:4 A4:2 G4:6');
const solMag = N('G4:2 B4:2 D5:2 B4:2 C5:2 A4:2 F#4:4 G4:2 A4:2 B4:2 C5:2 D5:2 E5:2 F#4:2 A4:2 G4:2 F#4:2 E4:2 D4:2 F#4:2 A4:2 D5:4 C5:2 B4:2 A4:2 F#4:2 G4:6');
const reMag = N('D4:2 F#4:2 A4:2 F#4:2 G4:2 B4:2 A4:4 F#4:2 E4:2 D4:2 C#4:2 E4:2 A4:2 F#4:4 D4:2 E4:2 F#4:2 G4:2 A4:2 B4:2 C#5:2 D5:4 A4:2 F#4:2 E4:2 D4:6');
const inter = N('F4:2 Bb4:3 A4:1 C5:1 Bb4:1 F4:1 D4:1 G4:4 Eb4:2 C4:2 F4:3 Eb4:1 D4:1 C4:1 Bb3:1 A3:1 Bb3:6 F4:2 Bb4:3 A4:1 C5:1 Bb4:1 F4:1 D4:1 G4:4 Eb4:2 Eb4:1 G4:1 C5:3 Bb4:1 A4:1 G4:1 F4:1 E4:1 F4:6');
const cases = [
  ['Bella ciao, armatura senza modo', bella, { fifths: 0, mode: 'major' }, 'La minore'],
  ['Bella ciao, armatura giusta', bella, { fifths: 0, mode: 'minor' }, 'La minore'],
  ['Bella ciao, nessuna armatura', bella, null, 'La minore'],
  // melodia pentatonica che sta tutta anche in Do maggiore: l'armatura dichiarata resta
  ['Amazing Grace, armatura di Do', grace, { fifths: 0, mode: 'major' }, 'Do maggiore'],
  ['Sol maggiore con il fa♯, Do maggiore scritto per abitudine', solMag, { fifths: 0, mode: 'major' }, 'Sol maggiore'],
  ['Amazing Grace, armatura giusta', grace, { fifths: 1, mode: 'major' }, 'Sol maggiore'],
  ['Re maggiore, armatura giusta', reMag, { fifths: 2, mode: 'major' }, 'Re maggiore'],
  ['Re maggiore, Do maggiore scritto per abitudine', reMag, { fifths: 0, mode: 'major' }, 'Re maggiore'],
  ['Internazionale in Si♭, armatura giusta', inter, { fifths: -2, mode: 'major' }, 'Si♭ maggiore'],
];
for (const [what, notes, ks, want] of cases) {
  const song = P.midiToSong(P.readMIDI(midi(notes, ks)), { melody: 0, chords: -1 });
  const got = T.keyName(song.key);
  check(got === want, what + ': ' + got);
}
console.log('tonalità dei file MIDI ok (' + cases.length + ')');

// 3. brano trasportato: l'editor riceve melodia, accordi e tonalità nuovi
const abc = `X:1
T:Prova
M:4/4
L:1/4
K:Bb
"Bb"F B A c | "Gm"B G "Eb"E G | "F7"F E D C | "Bb"B,4 |]`;
const base = P.parseABC(abc);
const tr = E.transposeSong(base, 4); // Si♭ → Re
const doc = K.fromSong(tr, tr.chords.map(c => ({ start: c.start, sym: c.ch.sym })));
check(T.keyName(doc.key) === 'Re maggiore', 'tonalità nell\'editor: ' + T.keyName(doc.key));
check(K.chordList(doc).map(c => c.sym).join(' ') === 'D Bm G A7 D', 'accordi trasportati: ' + K.chordList(doc).map(c => c.sym).join(' '));
check(K.palette(doc.key)[0][0] === 'D' && K.palette(doc.key)[2][0] === 'F#m', 'accordi suggeriti in Re: ' + syms(doc.key));
check(doc.notes[0].p === base.melody[0].midi + 4 && doc.notes[0].sp.step === 'A', 'prima nota La: ' + K.nameOf(doc.notes[0].sp));
const back = P.parseABC(K.toABC(doc).abc);
check(T.keyName(back.key) === 'Re maggiore' && back.melody[0].midi === base.melody[0].midi + 4, 'ABC dell\'editor nella nuova tonalità');
console.log('trasposizione nell\'editor ok');
if (bad) { console.log(bad + ' errori'); process.exit(1); }
console.log('tonalità ok');
