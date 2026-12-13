// L'app armonizza le melodie degli inni con gli accordi ricavati dagli inni stessi (uno per tempo, uniti se uguali).
// Uso: node confronto.js inni4.json labels.json uscita.json [pop] [colore] [slash]
//   pop: 0 Classico, 1 Terze, 2 Popolare, 3 A orecchio, 4 Inno; slash=1 dà anche il basso degli inni (C/E)
//   labels.json: gli accordi per tempo scritti da analisi.py (quarto argomento); INNO='{"lead":7}' prova altri pesi;
//   AVVISI=1 conta gli avvisi del controllo della scrittura
const path = require('path'), fs = require('fs');
const APP = process.env.APP || path.join(__dirname, '../..');
for (const f of ['theory', 'harmonize', 'parsers', 'exporters', 'arrange']) require(path.join(APP, 'js', f + '.js'));
const S = globalThis.SATB, A = S.arrange, E = S.engine, T = S.theory;
if (process.env.INNO) Object.assign(E.INNO, JSON.parse(process.env.INNO));
if (process.env.STILL) Object.assign(E.STILL, JSON.parse(process.env.STILL));
const [src, labf, out, popA, colA, slashA] = process.argv.slice(2);
const pop = +(popA || 0), colore = +(colA || 0), slash = slashA === '1';
const hymns = JSON.parse(fs.readFileSync(src, 'utf8')), labs = JSON.parse(fs.readFileSync(labf, 'utf8'));
const SH = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'], FL = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
const res = [], fail = [], W = {};
hymns.forEach((h, i) => {
  const L = labs[String(i)];
  if (!L) return;
  const nm = h.key.fifths < 0 ? FL : SH;
  const chords = [];
  let prev = null;
  for (const [t, root, name, bass] of L) {
    if (root == null) continue;
    let sym = nm[root] + name + (slash && bass !== root ? '/' + nm[bass] : '');
    const k = slash ? sym : nm[root] + name;
    if (k === prev) continue;
    prev = k;
    chords.push({ start: t, ch: T.parseChord(sym) });
  }
  const melody = h.voices[0].map(n => ({ start: n.start, dur: n.dur, midi: n.midi, ...(n.syl ? { lyric: { text: n.syl } } : {}) }));
  const song = { title: h.title, key: { fifths: h.key.fifths, mode: h.key.mode === 'minor' ? 'minor' : 'major' }, meter: h.meter, tempo: 90,
    bars: h.bars.slice(), melody, chords, end: h.end, warnings: [], source: 'abc' };
  try {
    const vs = E.voiceSetup('amatoriale');
    const st = { colore, mv: 0, mode: 'homo', pos: 'sotto', pop };
    const arr = A.arrange(song, { strofe: [st], ranges: vs.ranges, red: vs.red, choices: {}, seed: 0 });
    const r = E.harmonize(arr.song, { sections: arr.sections, preset: 'amatoriale', inv: true, seed: 0, padSyl: 'Uh', diff: 1 });
    const voices = r.voices.map(v => v.filter(e => e.midi != null).map(e => ({ start: e.start, dur: e.dur, midi: e.midi })));
    voices[0] = h.voices[0];
    for (const w of r.warnings) { const k = w.kind + ': ' + w.msg.replace(/«[^»]*»/g, '«»').replace(/\d+/g, 'n'); W[k] = (W[k] || 0) + 1; }
    res.push(Object.assign({}, h, { voices }));
  } catch (e) { fail.push(h.title + ': ' + e.message); }
});
fs.writeFileSync(out, JSON.stringify(res));
console.log('armonizzati', res.length, '| errori', fail.length, fail.slice(0, 3));
if (process.env.AVVISI) console.log(Object.entries(W).sort((a, b) => b[1] - a[1]));
