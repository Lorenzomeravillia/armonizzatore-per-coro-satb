// Intervalli stretti nel grave e seconde tra voci vicine nelle armonizzazioni dell'app, per colore: da
// confrontare con i corali (tools/corali/ruvidezza.py). Uso: node tools/corali/ruvidezza-app.js
const path = require('path'), fs = require('fs');
for (const f of ['theory', 'harmonize', 'parsers', 'exporters', 'arrange']) require(path.join(__dirname, '../../js', f + '.js'));
const S = globalThis.SATB, E = S.engine, A = S.arrange, P = S.parsers;
const src = f => fs.readFileSync(path.join(__dirname, '../..', f), 'utf8');
const EXAMPLE = eval(src('js/app.js').match(/const EXAMPLE = (`[\s\S]*?`);/)[1]);
const SONGS = { esempio: EXAMPLE };
for (const f of ['test/run3.js', 'test/run4.js']) { const m = src(f).match(/const SONGS = (\{[\s\S]*?\n\});/); if (m) Object.assign(SONGS, eval('(' + m[1] + ')')); }
const vs = E.voiceSetup('amatoriale');
for (const lvl of [0, 1, 3, 5]) {
  let n = 0, low3 = 0, sec = 0, semi = 0;
  for (const abc of Object.values(SONGS)) {
    const song = P.parseABC(abc);
    if (!song.chords.length) continue;
    const arr = A.arrange(song, { strofe: [{ colore: lvl, mv: 0, mode: 'homo' }], ranges: vs.ranges, red: vs.red, choices: {}, seed: 0 });
    const r = E.harmonize(arr.song, { sections: arr.sections, preset: 'amatoriale', inv: true, seed: 0, padSyl: 'Uh', diff: 1 });
    const beat = E.beatLen(arr.song);
    const cuts = [...new Set(r.voices.flatMap(v => v.filter(e => e.midi != null).map(e => e.start)))].sort((a, b) => a - b);
    cuts.forEach((t, k) => {
      const end = k + 1 < cuts.length ? cuts[k + 1] : arr.song.end;
      if (end - t < beat) return;
      const m = r.voices.map(v => v.find(e => e.midi != null && e.start <= t && e.start + e.dur > t)).filter(Boolean).map(e => e.midi).sort((a, b) => a - b);
      if (m.length < 4) return;
      n++;
      if (m[0] < 48 && [3, 4].includes(m[1] - m[0])) low3++;
      const iv = m.slice(1).map((x, i) => x - m[i]);
      if (iv.some(x => x === 1 || x === 2)) sec++;
      if (iv.some(x => x === 1)) semi++;
    });
  }
  const pc = x => (100 * x / n).toFixed(1) + '%';
  console.log(A.LEVELS[lvl].padEnd(8), 'accordi', n, '| terza sopra un basso grave', pc(low3), '| due voci vicine a una seconda', pc(sec), '| a un semitono', pc(semi));
}
