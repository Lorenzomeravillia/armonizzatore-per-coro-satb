// Accordi ricavati dalle voci di un ABC a più voci senza sigle (canoni, duetti, cori già armonizzati).
// Fra Martino a due voci in Fa: tutto Fa (il canone sta su un accordo solo), mai Sol o Do maggiore
// presi da un'altra tonalità. Esce con codice 1 se qualcosa non va.
const path = require('path');
for (const f of ['theory', 'harmonize', 'parsers']) require(path.join(__dirname, '../js', f + '.js'));
const S = globalThis.SATB, T = S.theory, P = S.parsers;
const check = (c, msg) => { if (!c) { console.log('ERRORE', msg); process.exitCode = 1; } };
const line = s => P.formatChordLine(s).replace(/\s+/g, ' ').trim();

const FRA = `X:1\nT:Fra Martino\nM:4/4\nL:1/8\n%%score Voce1 Voce2\nV:Voce1 clef=treble\nV:Voce2 clef=treble\nK:F
V:Voce1\nF2 G2 A2 F2 | F2 G2 A2 F2 | A2 B2 c4 | A2 B2 c4 |\nw:Fra Mar-ti-no, cam-pa-na-ro, dor-mi tu? dor-mi tu?
cdcB A2 F2 | cdcB A2 F2 | F2 C2 F4 | F2 C2 F4 |]
V:Voce2\nz8 | z8 | F2 G2 A2 F2 | F2 G2 A2 F2 |\nA2 B2 c4 | A2 B2 c4 | cdcB A2 F2 | cdcB A2 F2 |]`;
const fra = P.parseABC(FRA);
console.log('fra', line(fra));
check(fra.key.fifths === -1, 'Fra Martino è in Fa');
check(fra.melody.length === 32, 'la melodia è la prima voce (' + fra.melody.length + ' note)');
check(fra.chords.length && fra.chords.every(c => c.ch.sym === 'F'), 'Fra Martino: solo Fa (' + line(fra) + ')');
check(fra.chords.some(c => c.start === 0), 'anche le battute a una voce hanno l\'accordo');
check(fra.warnings.some(w => /2 voci/.test(w)), 'manca l\'avviso sugli accordi ricavati');

const cases = {
  duo: [`X:1\nM:4/4\nL:1/4\nK:C\nV:1\nC C G G | A A G2 | F F E E | D D C2 |]\nV:2\nE, E, E E | F F E2 | D D C C | B, B, C2 |]`, '| C | F . C | Dm . C | G . C |'],
  minore: [`X:1\nM:4/4\nL:1/4\nK:Am\nV:1\nA B c d | e2 A2 | G A B ^G | A4 |]\nV:2\nC D E F | C2 C2 | E E E E | A,4 |]`, null],
};
for (const [name, [abc, want]] of Object.entries(cases)) {
  const s = P.parseABC(abc), l = line(s);
  console.log(name, l);
  if (want) check(l === want, name + ': ' + l + ' invece di ' + want);
  const scale = new Set((s.key.mode === 'minor' ? [0, 2, 3, 5, 7, 8, 10, 11] : [0, 2, 4, 5, 7, 9, 11]).map(x => T.mod(T.keyTonic(s.key) + x, 12)));
  for (const c of s.chords) check(scale.has(T.chordPcs(c.ch)[0]), name + ': fondamentale fuori tonalità ' + c.ch.sym);
}
// una voce sola o sigle scritte: nulla cambia
check(!P.parseABC(`X:1\nM:4/4\nL:1/4\nK:F\nF G A F |]`).chords.length, 'una voce sola senza sigle: nessun accordo');
const wr = P.parseABC(`X:1\nM:4/4\nL:1/4\nK:F\nV:1\n"Bb"F G A F |]\nV:2\nD E F D |]`);
check(line(wr) === '| Bb |', 'le sigle scritte restano (' + line(wr) + ')');
