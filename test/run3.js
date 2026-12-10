// Prova delle strofe, del colore e delle idee armoniche (senza browser).
// Per ogni canzone, difficoltà e colore: nessuna quinta o ottava parallela (abbellimenti compresi),
// durate valide, esportazioni non vuote, scelte dell'utente rispettate. Esce con codice 1 se qualcosa non va.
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
w: 'Twas grace_ that taught my heart to fear and grace my_ fears re-lieved how
"G"d2 B/G/ | "G7"B2 A | "C"G2 E | "G"D2 D | "G"G2 "Em"B/G/ | "D7"B2 A | "G"G3 |]
w: once was_ lost but now am found was blind but_ now I see
w: pre-cious_ did that grace ap-pear the hour I_ first be-lieved`,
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
  valzer: `X:1
T:Valzer
M:3/4
L:1/4
K:F
C | "F"F2 A | "F"c2 A | "Bb"d2 c | "F"A2 F | "C7"G2 A | "C7"B2 G | "F"A3- | "F"A2 C |
"F"F2 A | "F"c2 f | "Bb"d2 B | "Gm"G2 B | "C7"A2 G | "C7"E2 G | "F"F3- | F2 |]`,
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
for (const [name, abc] of Object.entries(SONGS)) {
  const song = S.parsers.parseABC(abc);
  if (name === 'amazing' && song.verses !== 2) fail(name, 'strofe lette', song.verses);
  for (const diff of [0, 1, 2]) for (const lvl of [0, 1, 2, 3, 4, 5]) {
    const strofe = [{ colore: lvl, mv: 0, mode: 'homo' }, { colore: lvl, mv: 2, mode: 'homo' }, { colore: lvl, mv: 0, mode: 'pad' }];
    const arr = A.arrange(song, { strofe, ranges, choices: {}, seed: 0 });
    const res = E.harmonize(arr.song, { sections: arr.sections, preset: 'amatoriale', diff, padSyl: 'Uh' });
    const tag = name + ' diff ' + diff + ' colore ' + lvl;
    if (arr.sections.length !== 3) fail(tag, 'sezioni', arr.sections.length);
    if (lvl === 0 && (arr.chosen.length || arr.ideas.length)) fail(tag, 'idee al colore Semplice', arr.chosen.length, arr.ideas.length);
    const tooBold = arr.ideas.filter(x => x.lvl > A.LV[lvl].max);
    if (tooBold.length) fail(tag, 'idee oltre il colore', tooBold.map(x => x.type + x.lvl).join(' '));
    const par = parallels(res, arr.song);
    if (par.length) fail(tag, 'parallele', par.slice(0, 4).join(', '));
    if (res.voices.some(v => v.some(e => !(e.dur > 0)))) fail(tag, 'durata non valida');
    const d = A.difficulty(arr.song, res);
    if (d.length !== 4) fail(tag, 'stima difficoltà', d.length);
    const abcOut = S.exporters.toABC(arr.song, res, { barsPerLine: 4, lyricsFor: 'mel' });
    const xml = S.exporters.toMusicXML(arr.song, res);
    if (!abcOut.includes('V:') || !xml.includes('<score-partwise')) fail(tag, 'esportazione');
    console.log(tag.padEnd(28), 'idee', String(arr.chosen.length).padStart(2), 'su', String(arr.ideas.length).padStart(3), '|', d.map(x => 'SCTB'[x.v] + x.level).join(' '));
  }
  // una scelta forzata entra, una rifiutata resta fuori
  const strofe = [{ colore: 3, mv: 0, mode: 'homo' }];
  const base = A.arrange(song, { strofe, ranges, choices: {}, seed: 0 });
  const off = base.ideas.find(x => !x.on), on = base.ideas.find(x => x.on);
  if (off) {
    const r = A.arrange(song, { strofe, ranges, choices: { [off.key]: true }, seed: 0 });
    if (!r.ideas.find(x => x.key === off.key).on) fail(name, 'idea forzata non usata', off.key);
  }
  if (on) {
    const r = A.arrange(song, { strofe, ranges, choices: { [on.key]: false }, seed: 0 });
    if (r.ideas.find(x => x.key === on.key).on) fail(name, 'idea rifiutata ancora usata', on.key);
  }
  // togliere idee una per una (in ogni colore e con altre soluzioni) non ne fa entrare di nuove
  for (const lvl of [1, 2, 3, 4, 5]) for (const seed of [0, 3]) {
    const sf = [{ colore: lvl, mv: 0, mode: 'homo' }, { colore: lvl, mv: 2, mode: 'homo' }];
    const choices = {};
    let prev = A.arrange(song, { strofe: sf, ranges, choices, seed }).chosen.map(x => x.key);
    const n0 = prev.length;
    while (prev.length) {
      choices[prev[0]] = false;
      const now = A.arrange(song, { strofe: sf, ranges, choices, seed }).chosen.map(x => x.key);
      const extra = now.filter(k => !prev.includes(k));
      if (extra.length || now.length !== prev.length - 1) { fail(name, 'colore ' + lvl + ' seme ' + seed + ': togliendo ' + prev[0] + ' entrano', extra.join(' ') || '(nessuna)', now.length, prev.length); break; }
      prev = now;
    }
    if (lvl === 5 && seed === 0) console.log(name.padEnd(12), 'tolte una per una:', n0, 'idee');
  }
}
console.log(fails ? fails + ' errori' : 'arrange ok');
process.exit(fails ? 1 : 0);
