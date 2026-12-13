// Prova delle linee (senza browser): basso walking, basso walking cromatico e passaggio cromatico.
// Ci sono da Leggero in su e mai in Semplice; ognuna, scelta da sola, si scrive davvero nelle voci: il basso
// una nota per tempo che arriva al nuovo accordo per grado (il walking semplice senza note fuori dalla
// scala, quello cromatico con almeno una), il passaggio cromatico con il semitono in una voce; nessuna quinta
// o ottava parallela, la melodia intatta, il basso nella sua estensione. Due linee sulla stessa battuta non
// stanno insieme. In 7/8 niente walking (i tempi sono crome). Esce con 1 se qualcosa non va.
const path = require('path');
for (const f of ['theory', 'harmonize', 'parsers', 'exporters', 'arrange']) require(path.join(__dirname, '../js', f + '.js'));
const S = globalThis.SATB, E = S.engine, A = S.arrange;

const SONGS = {
  amazing: `X:1
T:Amazing Grace
M:3/4
L:1/4
K:G
D | "G"G2 B/G/ | "G7"B2 A | "C"G2 E | "G"D2 D | "G"G2 B/G/ | "Em"B2 A | "D"d3- | "D7"d2 B |
w: A-ma-zing_ grace how sweet the sound that saved a_ wretch like me I
"G"d2 B/G/ | "G7"B2 A | "C"G2 E | "G"D2 D | "G"G2 "Em"B/G/ | "D7"B2 A | "G"G3 |]
w: once was_ lost but now am found was blind but_ now I see`,
  minore: `X:1
T:Prova minore
M:4/4
L:1/8
K:Am
"Am"A2 B2 c2 d2 | "Am"e4 e4 | "Dm"f2 e2 d2 c2 | "E"B4 B4 | "Am"c2 B2 A2 c2 | "F"A2 G2 F2 A2 | "E"B4 "E7"^G4 | "Am"A8 |]`,
  lunghi: `X:1
T:Accordi lunghi
M:4/4
L:1/4
K:C
"C"E E G G | "C"c2 G2 | "F"A A G F | "C"E4 | "Am"A2 E2 | "Am"C D E2 | "F"F E D C | "G7"D4 |
"C"E E G G | "C7"c2 _B2 | "F"A A G F | "Fm"_A2 F2 | "C"G2 E2 | "G7"D2 F2 | "C"C4 |]`,
  seiottavi: `X:1
T:Sei ottavi
M:6/8
L:1/8
K:D
"D"F2 A d2 A | "G"B3 G3 | "D"A2 F D2 F | "A"E3 E3 | "D"F2 A d2 c | "G"B2 G "A"E2 C | "D"D6 |]`,
  alla_breve: `X:1
T:Alla breve
M:2/2
L:1/4
K:F
"F"A2 c2 | "Bb"d2 B2 | "F"A2 F2 | "C"G4 | "Dm"F2 A2 | "Bb"B2 d2 | "C7"c2 B2 | "F"A4 |]`,
  setteottavi: `X:1
T:Sette ottavi
M:7/8
L:1/8
K:C
"C"E2 G2 c3 | "F"A2 F2 A3 | "G"B2 d2 G3 | "C"c4 G3 |]`,
};

let fails = 0;
const fail = (...a) => { fails++; console.log('ERRORE', ...a); };
function at(evs, t) { for (const e of evs) if (e.start <= t && t < e.start + e.dur) return e.midi; return null; }
function parallels(res, song) {
  const pts = new Set();
  res.voices.forEach(v => v.forEach(e => pts.add(e.start)));
  const ts = [...pts].sort((a, b) => a - b), out = [];
  for (let k = 1; k < ts.length; k++) {
    const P = res.voices.map(v => at(v, ts[k - 1])), C = res.voices.map(v => at(v, ts[k]));
    for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) {
      if ([P[i], P[j], C[i], C[j]].some(x => x == null)) continue;
      if (P[i] === C[i] && P[j] === C[j]) continue;
      const a = Math.abs(P[i] - P[j]) % 12, b = Math.abs(C[i] - C[j]) % 12;
      const di = Math.sign(C[i] - P[i]), dj = Math.sign(C[j] - P[j]);
      if ((a === 7 || a === 0) && a === b && di !== 0 && di === dj && P[i] !== P[j]) out.push(E.posLabel(song, ts[k]) + ' ' + (a ? '5' : '8') + ' ' + i + j);
    }
  }
  return out;
}

const ranges = E.PRESETS.amatoriale.ranges;
let tried = 0, applied = 0;
const kinds = { walk: 0, walkc: 0, chr: 0 };
for (const [name, abc] of Object.entries(SONGS)) {
  const song = S.parsers.parseABC(abc);
  const scale = E.keyScale(song), beat = E.beatLen(song);
  const lines = lvl => A.arrange(song, { strofe: [{ colore: lvl, mv: 0, mode: 'homo' }], ranges, choices: {}, seed: 0 }).ideas.filter(x => A.LINE.has(x.type));
  if (lines(0).length) fail(name, 'linee in Semplice');
  const all = lines(5);
  // il basso che cammina nella scala è di livello 1 (da Leggero); le linee cromatiche di livello 2 (da Ricco)
  if (all.some(x => x.lvl !== (x.type === 'walk' ? 1 : 2))) fail(name, 'linee di livello sbagliato');
  if (lines(1).length !== all.filter(x => x.type === 'walk').length) fail(name, 'in Leggero non ci sono tutti i bassi walking', lines(1).length, all.length);
  if (lines(1).some(x => x.type !== 'walk')) fail(name, 'linee cromatiche in Leggero');
  if (lines(3).length !== all.length) fail(name, 'in Ricco non ci sono tutte le linee', lines(3).length, all.length);
  if (name === 'setteottavi' && all.some(x => x.type !== 'chr')) fail(name, 'walking in 7/8');
  if (name !== 'setteottavi' && !all.some(x => x.type === 'walk')) fail(name, 'nessun basso walking');
  // ogni linea scelta da sola, in tre stili
  for (const x of all) for (const mode of ['homo', 'pad']) for (const diff of [0, 1, 2]) {
    const tag = name + ' ' + x.key + ' ' + mode + ' diff ' + diff;
    const arr = A.arrange(song, { strofe: [{ colore: 1, mv: 0, mode }], ranges, choices: { [x.key]: true }, seed: 0 });
    const me = arr.chosen.find(y => y.key === x.key);
    if (!me) { fail(tag, 'scelta ma non usata'); continue; }
    if (arr.song.chords.length !== A.arrange(song, { strofe: [{ colore: 1, mv: 0, mode }], ranges, choices: { [x.key]: true }, seed: 0 }).song.chords.length) fail(tag, 'accordi instabili');
    const res = E.harmonize(arr.song, { sections: arr.sections, preset: 'amatoriale', diff, padSyl: 'Uh' });
    const r = (res.lines || []).find(y => y.key === x.key);
    if (!r) { fail(tag, 'il motore non ha ricevuto la linea'); continue; }
    tried++;
    const par = parallels(res, arr.song);
    if (par.length) fail(tag, 'parallele', par.slice(0, 3).join(', '));
    const mel = res.voices[0].filter(e => e.midi != null).map(e => e.midi).join();
    if (mel !== arr.song.melody.map(n => n.midi).join()) fail(tag, 'melodia cambiata');
    if (res.voices[3].some(e => e.midi != null && (e.midi < ranges[3][0] - 2 || e.midi > ranges[3][1] + 2))) fail(tag, 'basso fuori estensione');
    if (!r.ok) continue;
    applied++; kinds[x.type]++;
    if (x.type === 'chr') {
      const ev = res.voices[r.voice].filter(e => e.start >= x.s - 8 && e.start < x.e && e.midi != null);
      if (!ev.some(e => !scale.has(((e.midi % 12) + 12) % 12))) fail(tag, 'nessuna nota cromatica nella voce', r.voice);
      if (r.names.length !== 3) fail(tag, 'nomi del passaggio', r.names);
      continue;
    }
    const n = Math.round((x.e - x.s) / beat), notes = r.notes;
    if (notes.length !== n + 1) { fail(tag, 'note della linea', notes.length, n + 1); continue; }
    for (let j = 0; j < n; j++) if (at(res.voices[3], x.s + j * beat) !== notes[j]) fail(tag, 'basso al tempo', j + 1, at(res.voices[3], x.s + j * beat), notes[j]);
    if (at(res.voices[3], x.e) !== notes[n]) fail(tag, 'arrivo del basso', at(res.voices[3], x.e), notes[n]);
    const step = Math.abs(notes[n] - notes[n - 1]);
    if (step < 1 || step > 2) fail(tag, 'non arriva per grado', notes.join(' '));
    const chrom = notes.slice(1, n).filter(m => !scale.has(((m % 12) + 12) % 12)).length;
    if (x.type === 'walk' && chrom) fail(tag, 'walking semplice con note cromatiche', r.names.join(' '));
    if (x.type === 'walkc' && !chrom) fail(tag, 'walking cromatico senza note cromatiche', r.names.join(' '));
    for (let j = 1; j <= n; j++) if (Math.abs(notes[j] - notes[j - 1]) > (diff === 0 ? 5 : 7)) fail(tag, 'salto troppo grande', notes.join(' '));
    const xml = S.exporters.toMusicXML(arr.song, res), abcOut = S.exporters.toABC(arr.song, res, { barsPerLine: 4, lyricsFor: 'mel' });
    if (!xml.includes('<score-partwise') || !abcOut.includes('V:')) fail(tag, 'esportazione');
  }
  // due linee sulla stessa battuta: ne entra una sola
  const w = all.find(x => x.type === 'walk'), wc = w && all.find(x => x.type === 'walkc' && x.s === w.s);
  if (w && wc) {
    const arr = A.arrange(song, { strofe: [{ colore: 1, mv: 0, mode: 'homo' }], ranges, choices: { [w.key]: true, [wc.key]: true }, seed: 0 });
    const on = arr.chosen.filter(y => y.key === w.key || y.key === wc.key);
    if (on.length !== 1) fail(name, 'walking e walking cromatico insieme', on.length);
  }
  const ex = all.filter(x => x.type === 'walk').slice(0, 1).map(x => {
    const arr = A.arrange(song, { strofe: [{ colore: 1, mv: 0, mode: 'homo' }], ranges, choices: { [x.key]: true }, seed: 0 });
    const r = E.harmonize(arr.song, { sections: arr.sections, padSyl: 'Uh' }).lines.find(y => y.key === x.key);
    return r && r.ok ? r.names.join('-') : '-';
  });
  console.log(name.padEnd(12), 'linee', String(all.length).padStart(2), '·', ['walk', 'walkc', 'chr'].map(t => t + ' ' + all.filter(x => x.type === t).length).join(', '), '· es.', ex.join(' '));
}
const ratio = applied / tried;
console.log('linee scritte nelle voci: ' + applied + ' su ' + tried + ' (' + Math.round(ratio * 100) + '%) · walk ' + kinds.walk + ', walkc ' + kinds.walkc + ', chr ' + kinds.chr);
if (ratio < 0.8) fail('troppe linee proposte che poi non si possono scrivere', applied, tried);
console.log(fails ? fails + ' errori' : 'linee ok');
process.exit(fails ? 1 : 0);
