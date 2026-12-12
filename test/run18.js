// Voci che cantano per ogni strofa: la prima strofa con soprani, contralti e bassi (coro a tre voci senza
// accompagnamento: i bassi fanno il basso, le altre voci completano l'accordo) e la seconda con tutto il coro.
// Anche soprani-tenori-bassi e contralti-tenori-bassi con la melodia ai tenori, nei cinque caratteri e in tre
// colori, a voci insieme e tenute, con e senza bom bom; le strofe con quattro voci identiche a prima; le linee
// (basso walking, passaggi cromatici) solo dove canta il coro; esportazioni con le pause dove una voce tace.
// Esce con codice 1 se qualcosa non va.
const path = require('path');
for (const f of ['theory', 'harmonize', 'parsers', 'exporters', 'arrange']) require(path.join(__dirname, '../js', f + '.js'));
const S = globalThis.SATB, P = S.parsers, A = S.arrange, E = S.engine, T = S.theory, X = S.exporters, mod = T.mod;
const src = require('fs').readFileSync(path.join(__dirname, 'run15.js'), 'utf8');
const SONGS = eval('(' + src.slice(src.indexOf('const SONGS = {') + 14, src.indexOf('};', src.indexOf('const SONGS = {')) + 1) + ')');
// Nearer, My God, to Thee (Lowell Mason, 1856; pubblico dominio), soprano e accordi dell'armonizzazione originale
SONGS.nearer = `X:1
T:Nearer, My God, to Thee
M:6/4
L:1/4
Q:1/4=160
K:G
"G"B3 "D7"A2 "Em"G | "C"G2 E E3 | "G"D3 G2 B | "D"A3- A2 z |
w: Near- er, my God, to Thee, near- er to Thee!
w: Though like the wan- der- er, the sun gone down,
"G"B3 "D7"A2 "Em"G | "C"G2 E E3 | "G/D"(D2 G) "D"F2 "D7"A | "G"G3- G2 z |
w: E'en though it be a cross that_ rais- eth me,
w: Dark- ness be o- ver me, my_ rest a stone;
"G"d3 "C/G"e2 "G"d | d2 B d3 | d3 "C"e2 "G"d | "D/F#"d2 "G"B "D"A3 |
w: Still all my song shall be, near- er, my God, to Thee,
w: Yet in my dreams I'd be near- er, my God, to Thee,
"G"B3 "D7"A2 "Em"G | "C"G2 E E3 | "G/D"(D2 G) "D"F2 "D7"A | "G"G3- G2 z |]
w: Near- er, my God, to Thee, near-_ er to Thee!
w: Near- er, my God, to Thee, near-_ er to Thee!`;
let fails = 0;
const check = (c, ...msg) => { if (!c) { fails++; console.log('ERRORE', ...msg); } };
const ALL = [true, true, true, true];
function run(name, strofe, o) {
  o = o || {};
  const base = P.parseABC(SONGS[name]), vs = E.voiceSetup('amatoriale', o.voci || null);
  const sf = strofe.map(x => Object.assign({ colore: 0, mv: 0, mode: 'homo', pos: 'sotto', pop: 0, bom: false }, x));
  const arr = A.arrange(base, { strofe: sf, ranges: vs.ranges, red: vs.red, choices: o.choices || {}, seed: 0 });
  const res = E.harmonize(arr.song, { sections: arr.sections, preset: 'amatoriale', inv: true, seed: 0, voci: o.voci || null, padSyl: 'Uh', diff: 1 });
  return { base, arr, res, song: arr.song };
}
const inSec = (res, v, sc) => res.voices[v].filter(e => e.midi != null && e.start >= sc.start && e.start < sc.end);
const roleOf = (ch, p) => (T.toneOfPc(ch, mod(p, 12)) || {}).role;
// statistiche di una strofa: basso sulla fondamentale, accordi senza terza, incroci, note fuori estensione
function stats(r, k) {
  const sc = r.res.sections[k], ranges = r.res.ranges;
  const sl = r.res.slots.filter(x => !x.rest && x.voicing && x.sec === k);
  const plain = sl.filter(x => x.ch.bass == null && x.voicing[3] != null);
  const third = sl.filter(x => x.ch.tones.some(t => t.role === 'third'));
  const noThird = third.filter(x => !x.voicing.some(p => p != null && roleOf(x.ch, p) === 'third'));
  let cross = 0, out = 0;
  for (const x of sl) {
    const v = x.voicing, ord = sc.order;
    for (let q = 0; q + 1 < ord.length; q++) if (v[ord[q]] != null && v[ord[q + 1]] != null && v[ord[q]] < v[ord[q + 1]]) cross++;
    for (let i = 0; i < 4; i++) if (i !== x.mv && v[i] != null && (v[i] < ranges[i][0] - 2 || v[i] > ranges[i][1] + 2)) out++;
  }
  const last = plain[plain.length - 1];
  return { n: sl.length, roots: plain.filter(x => roleOf(x.ch, x.voicing[3]) === 'root').length / Math.max(1, plain.length), lastRoot: !last || roleOf(last.ch, last.voicing[3]) === 'root', noThird: noThird.length, third: third.length, cross, out };
}

// 1. le voci di una strofa
check(String(E.voiceOrder(0, 'sotto', [true, true, false, true])) === '0,1,3', 'SAB nell\'ordine del coro');
check(String(E.voiceOrder(2, 'sopra', [false, true, false, true])) === '1,2,3', 'CTB con la melodia ai tenori');
check(E.secVoices(0, 'sotto', [false, false, false, true]).red && E.secVoices(0, 'sotto', [true, true, true, false]).red, 'due voci, o tre senza bassi: con l\'accompagnamento');
check(E.secVoices(0, 'sotto', [false, false, true, true]).part, 'STB: coro a tre voci');
check(!E.secVoices(0, 'sotto', ALL).part && !E.secVoices(0, 'sotto', ALL).red, 'coro intero');

// 2. Nearer, My God, to Thee: strofa 1 SAB, strofa 2 tutto il coro
{
  const r = run('nearer', [{ voci: [true, true, false, true] }, { voci: ALL }]);
  const [s0, s1] = r.res.sections;
  console.log('nearer SAB', JSON.stringify(stats(r, 0)), r.res.warnings.length, 'avvisi');
  check(String(s0.order) === '0,1,3' && s0.part && !s0.red && String(s1.order) === '0,1,2,3' && !s1.part, 'sezioni', s0.order, s1.order);
  check(!inSec(r.res, 2, s0).length && inSec(r.res, 2, s1).length > 20, 'i tenori tacciono solo nella prima strofa');
  check(inSec(r.res, 1, s0).length > 20 && inSec(r.res, 3, s0).length > 20, 'contralti e bassi cantano nella prima strofa');
  const st = stats(r, 0);
  check(st.roots >= 0.85 && st.lastRoot, 'a tre voci i bassi fanno il basso', st.roots, st.lastRoot);
  check(st.noThird === 0, 'accordi senza terza', st.noThird);
  check(!st.cross && !st.out, 'incroci o note fuori', st.cross, st.out);
  check(!r.res.warnings.some(w => w.kind !== 'info'), 'avvisi', r.res.warnings.map(w => w.pos + ' ' + w.msg));
  check(String(r.res.sing) === 'true,true,true,true', 'cantano tutte nel brano');
  // esportazioni: quattro parti, con le pause dei tenori nella prima strofa
  const xml = X.toMusicXML(r.song, r.res), abc = X.toABC(r.song, r.res, { barsPerLine: 4 }), mid = X.toMIDI(r.song, r.res);
  check((xml.match(/<part id="P\d"/g) || []).length === 4 && /%%score \[S A T B\]/.test(abc) && mid[11] === 5, 'esportazioni a quattro voci');
  const tRest = r.res.voices[2].filter(e => e.start < s0.end).every(e => e.midi == null);
  check(tRest, 'tenori in pausa per tutta la prima strofa');
  // la seconda strofa a quattro voci: come se tutte le strofe avessero tutto il coro (dalla seconda battuta, dopo l'attacco)
  const q = run('nearer', [{ voci: ALL }, { voci: ALL }]), q0 = run('nearer', [{}, {}]);
  check(JSON.stringify(q.res.voices) === JSON.stringify(q0.res.voices), 'voci di tutte le strofe = coro intero di prima');
  const bar2 = s1.start + E.barLen(r.song);
  const late = (x, v) => x.res.voices[v].filter(e => e.start >= bar2).map(e => [e.start, e.midi]);
  const same = [0, 1, 2, 3].filter(v => JSON.stringify(late(r, v)) === JSON.stringify(late(q, v))).length;
  check(same >= 3, 'la seconda strofa a quattro voci come senza la prima a tre', same);
}

// 3. tante combinazioni a tre voci con i bassi: nessun errore, i bassi fanno il basso, terza quasi sempre
{
  const SETS = [['SAB', [true, true, false, true], 0], ['STB', [true, false, true, true], 0], ['CTB', [false, true, true, true], 2]];
  let n = 0, roots = 0, noThird = 0, third = 0, cross = 0, out = 0, err = 0, lastBad = 0, bomBad = 0, par = 0;
  for (const name of ['maggiore', 'minore', 'tre4', 'nearer', 'brigata']) for (const [sn, on, mv] of SETS) for (const pop of [0, 1, 2, 3, 4]) for (const colore of [0, 2, 4]) for (const mode of ['homo', 'pad']) {
    const bom = pop === 2 && colore === 2;
    const r = run(name, [{ voci: on, mv, pop, colore, mode, bom }, { voci: ALL, pop, colore }]);
    const st = stats(r, 0);
    n++; roots += st.roots; noThird += st.noThird; third += st.third; cross += st.cross; out += st.out;
    if (!st.lastRoot) lastBad++;
    err += r.res.warnings.filter(w => w.kind === 'err').length;
    par += r.res.warnings.filter(w => w.kind === 'warn' && /parallele/.test(w.msg) && w.t < r.res.sections[0].end).length;
    const off = [0, 1, 2, 3].find(i => !on[i] && i !== mv);
    if (inSec(r.res, off, r.res.sections[0]).length) check(false, name, sn, 'canta la voce spenta');
    if (bom) {
      // bom bom con tre voci: solo «bom» nel basso, mai sopra la voce più grave sopra di lui
      const B = inSec(r.res, 3, r.res.sections[0]);
      if (!B.length || B.some(e => !e.lyric || e.lyric.text !== 'bom')) bomBad++;
      for (const e of B) for (const v of [0, 1, 2]) for (const u of r.res.voices[v]) if (u.midi != null && u.start <= e.start && u.start + u.dur > e.start && u.midi < e.midi) bomBad++;
    }
    const xml = X.toMusicXML(r.song, r.res);
    if (!/<part id="P4"/.test(xml)) check(false, name, sn, 'MusicXML senza bassi');
  }
  console.log('tre voci', n, 'prove: bassi sulla fondamentale', (100 * roots / n).toFixed(0) + '%, accordi senza terza', noThird + '/' + third, 'incroci', cross, 'fuori', out, 'errori', err, 'ultimo accordo non in fondamentale', lastBad, 'parallele', par);
  check(roots / n >= 0.75, 'bassi sulla fondamentale', roots / n);
  check(noThird / third <= 0.03, 'accordi senza terza', noThird, third);
  check(!cross && !out && !err && !lastBad && !bomBad, 'incroci, note fuori, errori, ultimo accordo, bom bom', cross, out, err, lastBad, bomBad);
  check(par <= n * 0.15, 'parallele', par);
}

// 4. linee scelte tra le idee: dove canta il coro (anche a tre voci con i bassi) sì, con l'accompagnamento no
{
  const lines = on => { const r = run('maggiore', [{ voci: on, colore: 2 }, { voci: on, colore: 2 }]); return r.arr.ideas.filter(x => x.line).length + r.arr.more.filter(x => x.line).length; };
  const full = lines(ALL), sab = lines([true, true, false, true]), duo = lines([false, false, false, true]);
  console.log('linee tra le idee', { full, sab, duo });
  check(full > 0 && sab === full && duo === 0, 'linee', full, sab, duo);
  // una strofa con l'accompagnamento e una col coro: le linee solo nella seconda
  const r = run('maggiore', [{ voci: [false, false, false, true], colore: 2 }, { voci: ALL, colore: 2 }]);
  const secOf = x => x.sec;
  check(r.arr.ideas.concat(r.arr.more).filter(x => x.line).every(x => secOf(x) === 1), 'linee solo nella strofa col coro');
}

// 5. le strofe senza voci scelte usano quelle del brano (opts.voci), come prima
{
  const a = run('maggiore', [{}], { voci: { on: [true, true, false, true] } }), b = run('maggiore', [{ voci: [true, true, false, true] }]);
  check(JSON.stringify(a.res.voices) === JSON.stringify(b.res.voices), 'voci del brano = voci della strofa');
}

console.log(fails ? fails + ' ERRORI' : 'run18 ok');
process.exit(fails ? 1 : 0);
