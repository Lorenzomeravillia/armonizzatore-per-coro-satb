// Dove cadono le idee armoniche scelte da sole: per ogni brano di prova e ogni colore, le frasi trovate
// (battuta della cadenza e nota più alta) e le idee scelte, con il loro posto nella frase (cad, apice).
// Uso: node tools/idee/posizioni.js [--quiet]. Esce con 1 se un'idea scelta da sola cade fuori posto o se la
// stessa idea torna in due frasi vicine.
const path = require('path'), fs = require('fs');
for (const f of ['theory', 'harmonize', 'parsers', 'exporters', 'arrange']) require(path.join(__dirname, '../../js', f + '.js'));
const S = globalThis.SATB, E = S.engine, A = S.arrange, P = S.parsers;
const quiet = process.argv.includes('--quiet');
const src = f => fs.readFileSync(path.join(__dirname, '../..', f), 'utf8');
const SONGS = { esempio: eval(src('js/app.js').match(/const EXAMPLE = (`[\s\S]*?`);/)[1]) };
// i brani delle prove senza browser
const EXAMPLE = SONGS.esempio;
for (const f of ['test/run3.js', 'test/run4.js']) {
  const m = src(f).match(/const SONGS = (\{[\s\S]*?\n\});/);
  if (m) Object.assign(SONGS, eval('(' + m[1] + ')'));
}
const ranges = E.PRESETS.amatoriale.ranges;
let bad = 0;
const bar = (song, t) => E.posLabel ? E.posLabel(song, t) : t;
for (const [name, abc] of Object.entries(SONGS)) {
  const song = P.parseABC(abc);
  if (!song.chords.length) continue;
  for (const lvl of [1, 2, 3, 4, 5]) {
    for (const seed of [0, 1, 2]) {
      const strofe = [{ colore: lvl, mv: 0, mode: 'homo' }, { colore: lvl, mv: 0, mode: 'homo' }];
      const arr = A.arrange(song, { strofe, ranges, choices: {}, seed });
      const phs = A.phrases(arr.song, arr.sections);
      const errs = [];
      for (const x of arr.chosen) {
        if (!x.spot) errs.push('fuori posto ' + x.key);
        const y = arr.chosen.find(y => y !== x && (y.type === x.type || /^walk/.test(y.type) && /^walk/.test(x.type)) && Math.abs(y.ph - x.ph) <= 1);
        if (y) errs.push('ripetuta ' + x.key + ' ' + y.key);
      }
      bad += errs.length;
      if (!quiet && seed === 0 && lvl % 2 === 1 || errs.length) {
        console.log(`\n${name} colore ${A.LEVELS[lvl]} seed ${seed}`);
        if (lvl === 1 && seed === 0) console.log('  frasi:', phs.map(p => `[${bar(arr.song, p.start)}… cad ${bar(arr.song, p.cad)}, apice ${bar(arr.song, p.apex.s)}]`).join(' '));
        for (const x of arr.chosen) console.log('  ', (x.spot || '-----').padEnd(6), 'frase', String(x.ph).padStart(2), bar(arr.song, x.s), x.title, x.to.map(t => t.sym).join(' '));
        for (const e of errs) console.log('   ERRORE', e);
      }
    }
  }
}
console.log(bad ? `\n${bad} problemi` : '\nidee tutte al loro posto');
process.exit(bad ? 1 : 0);
