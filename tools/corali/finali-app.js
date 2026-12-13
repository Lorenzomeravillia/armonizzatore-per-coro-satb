// Come chiude l'app: per ogni brano di prova, colore e variante, l'accordo sull'ultima nota di ogni frase e di
// ogni strofa dopo le idee armoniche, e la nota del basso e dei soprani nel finale.
// Uso: node tools/corali/finali-app.js [--quiet]. Esce con 1 se una strofa non chiude su una triade semplice con
// la fondamentale al basso (nei 623 corali misurati con finali.py non succede mai), o se una nota aggiunta
// (sesta, nona, settima maggiore) cade sull'ultimo accordo di una frase.
const path = require('path'), fs = require('fs');
for (const f of ['theory', 'harmonize', 'parsers', 'exporters', 'arrange']) require(path.join(__dirname, '../../js', f + '.js'));
const S = globalThis.SATB, E = S.engine, A = S.arrange, P = S.parsers, T = S.theory;
const quiet = process.argv.includes('--quiet');
const src = f => fs.readFileSync(path.join(__dirname, '../..', f), 'utf8');
const EXAMPLE = eval(src('js/app.js').match(/const EXAMPLE = (`[\s\S]*?`);/)[1]);
const SONGS = { esempio: EXAMPLE };
for (const f of ['test/run3.js', 'test/run4.js']) {
  const m = src(f).match(/const SONGS = (\{[\s\S]*?\n\});/);
  if (m) Object.assign(SONGS, eval('(' + m[1] + ')'));
}
const ranges = E.PRESETS.amatoriale.ranges;
const chordAt = (chords, t) => { let c = null; for (const x of chords) if (x.start <= t) c = x; return c; };
const plainTriad = ch => ch && !ch.nc && ch.bass == null && ['maj', 'min'].includes(A.quality(ch)) && ch.tones.every(t => ['root', 'third', 'fifth'].includes(t.role));
let bad = 0, fin = 0, cad = 0, badCad = 0, badSound = 0;
const seen = {}, used = {};
for (const [name, abc] of Object.entries(SONGS)) {
  const song = P.parseABC(abc);
  if (!song.chords.length) continue;
  for (const lvl of [1, 2, 3, 4, 5]) for (const seed of [0, 1, 2, 3]) {
    const strofe = [{ colore: lvl, mv: 0, mode: 'homo' }, { colore: lvl, mv: 0, mode: 'homo' }];
    const arr = A.arrange(song, { strofe, ranges, choices: {}, seed });
    for (const x of arr.chosen) { const k = A.LEVELS[lvl] + ' | ' + x.title + ' ' + x.variant + (x.spot === 'cad' ? (x.lastCad ? ' (fine strofa)' : ' (cadenza)') : ' (apice)'); used[k] = (used[k] || 0) + 1; }
    // le note che suonano davvero alla fine: tutte nella triade, il basso sulla fondamentale
    if (seed === 0) {
      const r = E.harmonize(arr.song, { sections: arr.sections, preset: 'amatoriale', inv: true, seed, padSyl: 'Uh', diff: 1 });
      for (const sc of arr.sections) {
        const c = chordAt(arr.song.chords, sc.end - 1e-3);
        const snd = r.voices.map(v => v.filter(e => e.midi != null && e.start < sc.end - 1e-3 && e.start + e.dur >= sc.end - 1e-3).pop()).filter(Boolean).map(e => e.midi);
        if (!c || c.ch.nc || snd.length < 3 || !plainTriad(c.ch) && !c.idea) continue;
        const tri = new Set(T.chordPcs(Object.assign({}, c.ch, { tones: c.ch.tones.filter(t => ['root', 'third', 'fifth'].includes(t.role)) }), true));
        if (snd.some(m => !tri.has(T.mod(m, 12))) || T.mod(Math.min(...snd), 12) !== c.ch.root) { badSound++; if (!quiet) console.log(name, A.LEVELS[lvl], 'suona alla fine', snd.join(' '), 'su', c.ch.sym); }
      }
    }
    for (const ph of A.phrases(arr.song, arr.sections)) {
      const last = ph.end >= arr.sections[ph.sec].end, c = chordAt(arr.song.chords, ph.cad);
      if (!c) continue;
      // gli accordi scritti da chi usa l'app restano come sono: si guardano solo quelli cambiati da un'idea
      const own = chordAt(song.chords.map(x => ({ start: x.start + arr.sections[ph.sec].start - arr.sections[0].start, ch: x.ch })), ph.cad);
      if (own && own.ch.sym === c.ch.sym) { if (last) fin++; else cad++; continue; }
      const tens = !plainTriad(Object.assign({}, c.ch, { bass: null }));
      if (last) { fin++; if (!plainTriad(c.ch)) { bad++; seen[c.ch.sym + ' in fine strofa, ' + A.LEVELS[lvl]] = (seen[c.ch.sym + ' in fine strofa, ' + A.LEVELS[lvl]] || 0) + 1; if (!quiet) console.log(name, A.LEVELS[lvl], 'seed', seed, 'strofa', ph.sec + 1, 'chiude su', c.ch.sym); } }
      else { cad++; if (tens) { badCad++; seen[c.ch.sym + ' in fine frase'] = (seen[c.ch.sym + ' in fine frase'] || 0) + 1; } }
    }
  }
}
console.log(`fine strofa: ${fin - bad} su ${fin} su una triade semplice; fine frase: ${badCad} su ${cad} con una nota aggiunta`);
console.log(`finali che suonano fuori dalla triade o senza la fondamentale al basso: ${badSound}`);
if (!quiet) { console.log(seen); console.log(Object.entries(used).sort((a, b) => a[0].localeCompare(b[0])).map(([k, v]) => String(v).padStart(4) + ' ' + k).join('\n')); }
process.exit(bad || badCad || badSound ? 1 : 0);
