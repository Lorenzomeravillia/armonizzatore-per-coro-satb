// Carattere popolare: 0 classico, 1 terze, 2 popolare, 3 a orecchio. Dal livello 1 la seconda voce (quella vicina
// alla melodia) la segue a terze o seste nella scala, nota per nota anche nei melismi e nelle voci tenute (dove
// canta le parole), torna nell'accordo alla fine; il basso sta sulla fondamentale; dal livello 2 le quinte e
// ottave parallele sono tollerate e segnalate come volute. Il livello 0 è identico a prima.
const path = require('path');
const assert = require('assert');
for (const f of ['theory', 'harmonize', 'parsers', 'exporters', 'arrange']) require(path.join(__dirname, '../js', f + '.js'));
const S = globalThis.SATB, P = S.parsers, A = S.arrange, E = S.engine, T = S.theory, X = S.exporters, mod = T.mod;

const SONGS = {
  maggiore: `X:1
T:Maggiore
M:4/4
L:1/4
K:G
D | "G"G G B d | "C"e2 d B | "G"d B G B | "D"A3 D | "G"G G B d | "C"e2 d B | "G"d B "D7"A A | "G"G3 |]
w: A-ma-zing grace how sweet the sound that saved a wretch like me I once was lost but now am found was blind but now I see
w: 'Twas grace that taught my heart to fear and grace my fears re-lieved how pre-cious did that grace ap-pear the hour I first be-lieved`,
  minore: `X:1
T:Minore
M:3/4
L:1/8
K:Am
E2 | "Am"A3 B c2 | "Dm"d3 c B2 | "E"B2 ^G2 E2 | "Am"A4 c2 | "G"B3 A G2 | "C"G2 E2 G2 | "E7"^G3 A B2 | "Am"A4 |]
w: Quan-do sa-rò la-ssù su-i mon-ti can-te-rò la mia can-zo-ne per te ca-ra`,
  melisma: `X:1
T:Melismi
M:4/4
L:1/8
K:D
"D"F2 (FA) "G"B2 (BA) | "D"A2 (FD) "A"E4 | "D"F2 (FA) "G"B2 (dc) | "A"(BA) "A7"(GE) "D"D4 |]
w: Va pen-sie-ro sull' a-li do-ra-te va ti po-sa sui cli-vi`,
  tre4: `X:1
T:Tre quarti
M:3/4
L:1/4
K:A
E | "A"A A B | "A"c2 B | "D"d c B | "E"B2 E | "A"A A B | "A"c2 e | "E"d c B | "A"A2 |]
w: Se tu vens ca-su ta cre-tis la che lor mi han so-te-rat al è un splaz plen di ste-lu-tis`,
  // La brigata Garibaldi in Fa: con la melodia ai tenori e l'armonia sopra, sul Do di «for-ti» (accordo di Fa) i
  // contralti a terze cantavano Mi, la settima maggiore
  brigata: `X:1
T:Brigata
M:2/4
L:1/8
K:F
"F"A,/C/ | "Bb"d3d/d/ | dded | "F"ccAB | "C7"cBAG | "F"F2z2 |]
w: fug-ge~al-lor, sia-mo fie-ri, sia-mo for-ti per scac-cia-re l'in-va-sor`,
};
const ranges = E.voiceSetup('amatoriale').ranges;
function run(name, pop, o) {
  o = o || {};
  const song = P.parseABC(SONGS[name]);
  const vs = E.voiceSetup('amatoriale', o.voci);
  const n = o.verses || 1;
  const strofe = Array.from({ length: n }, () => Object.assign({ colore: o.colore || 0, mv: o.mv || 0, mode: o.mode || 'homo', pos: 'sotto' }, pop == null ? {} : { pop }));
  const arr = A.arrange(song, { strofe, ranges: vs.ranges, red: vs.red, choices: {}, seed: 0 });
  const res = E.harmonize(arr.song, { sections: arr.sections, preset: 'amatoriale', inv: true, seed: 0, padSyl: 'Uh', diff: 1, voci: o.voci });
  return { song: arr.song, res, arr };
}
const at = (evs, t) => evs.find(e => e.start <= t && t < e.start + e.dur);
function stats(song, res, mv, j, below) {
  const V = res.voices, scale = E.keyScale(song);
  let n = 0, th = 0, outScale = 0, sylMel = 0, sylSec = 0;
  for (const m of song.melody) {
    const a = at(V[j], m.start);
    if (!a || a.midi == null) continue;
    n++;
    const d = below ? m.midi - a.midi : a.midi - m.midi;
    if ([3, 4, 8, 9].includes(d)) { th++; continue; }
    // prima del colore Ricco la terza sotto che sarebbe la sesta aggiunta (il La sotto il Do di un accordo di Do)
    // è vietata dove si sente come accordo (in battere, da un quarto in su): lì la seconda voce prende un'altra
    // nota, e conta come terza
    const sl = res.slots.find(x => !x.rest && x.voicing && x.start <= m.start && m.start < x.end);
    if (below && sl && sl.colore < 2 && T.chordPcs(sl.ch, true).includes(mod(m.midi, 12)) && (m.dur >= 4 || (sl.down && sl.start === m.start)) &&
      [3, 4].some(k => scale.has(mod(m.midi - k, 12)) && mod(m.midi - k - sl.ch.root, 12) === 9)) th++;
  }
  for (const sl of res.slots) {
    if (sl.rest || !sl.voicing) continue;
    const pcs = T.chordPcs(sl.ch, true);
    for (const e of V[j]) if (e.midi != null && e.start >= sl.start && e.start < sl.end && !scale.has(mod(e.midi, 12)) && !pcs.includes(mod(e.midi, 12))) outScale++;
  }
  // le sillabe della melodia dove l'accordo suona (sulla levata senza accordo le altre voci tacciono)
  for (const m of song.melody) if (m.lyric && m.lyric.text && res.slots.some(sl => !sl.rest && sl.start <= m.start && m.start < sl.end)) sylMel++;
  for (const e of V[j]) if (e.lyric && e.lyric.text && e.lyric.text !== 'Uh') sylSec++;
  let root = 0, nb = 0, rc = 0, nc = 0, lastRoot = true;
  for (const sl of res.slots) if (!sl.rest && sl.voicing && sl.voicing[3] != null && sl.ch.bass == null) {
    nb++; if (mod(sl.voicing[3], 12) === sl.ch.root) root++;
    if ((sl.chg || sl.last) && !sl.line) { nc++; if (mod(sl.voicing[3], 12) === sl.ch.root) rc++; }
    if (sl.last && mod(sl.voicing[3], 12) !== sl.ch.root) lastRoot = false;
  }
  // il basso come linea: quanti movimenti per grado, quanti salti più larghi di una quinta (non l'ottava)
  const B = V[3].filter(e => e.midi != null);
  let moves = 0, steps = 0, big = 0, pass = 0;
  for (let k = 1; k < B.length; k++) { const d = Math.abs(B[k].midi - B[k - 1].midi); if (d) { moves++; if (d <= 2) steps++; if (d > 7 && d !== 12) big++; } }
  for (const sl of res.slots) if (!sl.rest && sl.voicing && sl.voicing[3] != null && !T.chordPcs(sl.ch, true).includes(mod(sl.voicing[3], 12))) pass++;
  return { n, th, share: th / Math.max(1, n), outScale, sylMel, sylSec, root: root / Math.max(1, nb), rootChg: rc / Math.max(1, nc), lastRoot, step: steps / Math.max(1, moves), big: big / Math.max(1, moves), pass };
}
const check = (c, msg) => { if (!c) { console.log('ERRORE', msg); process.exitCode = 1; } };

// 0: identico a prima (senza carattere)
for (const name of Object.keys(SONGS)) for (const mode of ['homo', 'pad']) {
  const a = run(name, null, { mode, verses: 2, colore: 2 }), b = run(name, 0, { mode, verses: 2, colore: 2 });
  assert.strictEqual(JSON.stringify(a.res.voices), JSON.stringify(b.res.voices), name + ' ' + mode + ': il carattere classico cambia le voci');
}
// le terze contate qui sono in Leggero, dove la seconda voce può aggiungere colore (il Mi sul Do di un Fa): in
// Semplice dove la terza sarebbe una nota di colore la seconda voce prende la sesta o un'altra nota dell'accordo
for (const name of Object.keys(SONGS)) for (const mode of ['homo', 'pad']) {
  if (name === 'brigata') continue;
  const line = [];
  let prev = null, prev0 = 0, share0 = 0;
  for (const pop of [0, 1, 2, 3]) {
    const { song, res } = run(name, pop, { mode, colore: 1 });
    const s = stats(song, res, 0, 1, true);
    line.push('pop' + pop + ' terze ' + s.th + '/' + s.n + ' basso fond. ' + Math.round(s.root * 100) + '% (al cambio ' + Math.round(s.rootChg * 100) + '%) grado ' + Math.round(s.step * 100) + '% salti ' + Math.round(s.big * 100) + '% pass. ' + s.pass);
    // la melodia non cambia, le voci stanno nell'estensione
    assert.deepStrictEqual(res.voices[0].filter(e => e.midi != null).map(e => e.midi), song.melody.map(m => m.midi), name + ': melodia cambiata');
    res.voices.forEach((evs, v) => { if (v) for (const e of evs) if (e.midi != null) check(e.midi >= ranges[v][0] - 2 && e.midi <= ranges[v][1] + 2, name + ' pop' + pop + ' voce ' + v + ' fuori estensione ' + T.noteName(e.midi)); });
    const par = res.warnings.filter(w => /parallele/.test(w.msg));
    if (pop >= 1) {
      // (0,75: in Leggero la cadenza prende la settima di dominante, e sotto la settima i contralti tengono la
      // sensibile invece di seguire la melodia a terze)
      check(s.share >= (pop === 1 ? 0.7 : 0.75), name + ' ' + mode + ' pop' + pop + ': poche terze ' + s.th + '/' + s.n);
      // il basso canta una linea, come negli arrangiamenti per coro popolare presi a modello: la fondamentale dove l'accordo
      // cambia e sull'ultimo accordo, per il resto rivolti e (dal Leggero) note di passaggio; pochi salti larghi
      check(s.rootChg >= 0.7, name + ' ' + mode + ' pop' + pop + ': basso non sulla fondamentale dove cambia l\'accordo ' + s.rootChg.toFixed(2));
      check(s.lastRoot, name + ' ' + mode + ' pop' + pop + ': ultimo accordo senza la fondamentale al basso');
      check(s.big <= 0.15, name + ' ' + mode + ' pop' + pop + ': salti larghi nel basso ' + s.big.toFixed(2));
      check(s.outScale === 0, name + ' pop' + pop + ': seconda voce fuori scala');
      // ogni livello popolare ha molte più terze del classico; tra un livello e l'altro le altre voci cambiano
      // disposizione e qualche terza può non starci (il tenore occupa la sesta): si tollera poco
      // (con le linee cantabili anche il Classico va più spesso a terze con la melodia: il distacco è un po' minore)
      check(s.share >= share0 + 0.2, name + ' ' + mode + ' pop' + pop + ': terze come nel classico');
      check(s.share >= prev.share - 0.16, name + ' ' + mode + ': più popolare, meno terze');
    }
    if (pop <= 1) check(!par.some(w => w.kind !== 'warn'), name + ': parallele volute in classico');
    if (pop >= 2) check(par.every(w => w.kind === 'info'), name + ' pop' + pop + ': parallele non segnate come volute');
    // con le voci tenute il controllo guarda le note dell'accordo (anche quelle classiche ne hanno): non di più
    if (pop === 0) prev0 = par.length;
    if (pop === 1) check(mode === 'pad' ? par.length <= prev0 : !par.length, name + ' ' + mode + ' pop1: quinte o ottave parallele ' + par.map(w => w.pos).join(','));
    // ultima nota: la seconda voce nell'accordo
    const lastSl = res.slots.filter(x => !x.rest).pop(), lastA = res.voices[1].filter(e => e.midi != null).pop();
    check(T.chordPcs(lastSl.ch, true).includes(mod(lastA.midi, 12)), name + ' pop' + pop + ': ultima nota della seconda voce fuori accordo');
    // voci tenute: la seconda voce canta tutte le sillabe
    if (mode === 'pad' && pop >= 1) check(s.sylSec === s.sylMel, name + ' pop' + pop + ': sillabe della seconda voce ' + s.sylSec + '/' + s.sylMel);
    // la seconda voce non fa una nona minore col basso quando attaccano insieme o su una nota lunga (nel minore:
    // il Fa sopra il Mi della dominante); le note di passaggio in tempo debole vanno bene
    if (pop >= 1) for (const a of res.voices[1]) if (a.midi != null) for (const b of res.voices[3]) {
      if (b.midi == null || !(b.start < a.start + a.dur && a.start < b.start + b.dur)) continue;
      if (((a.midi - b.midi) % 12 + 12) % 12 === 1 && (a.start === b.start || a.dur >= 8)) check(false, name + ' ' + mode + ' pop' + pop + ': nona minore col basso a ' + a.start + ' ' + T.noteName(a.midi) + '/' + T.noteName(b.midi));
    }
    // esportazioni
    const xml = X.toMusicXML(song, res), abc = X.toABC(song, res, { barsPerLine: 4 }), mid = X.toMIDI(song, res);
    check(xml.includes('<lyric') && abc.includes('V:') && mid.length > 100, name + ': esportazioni');
    if (pop === 0) share0 = s.share;
    prev = s;
  }
  console.log(name, mode, line.join(' · '));
}
// Semplice: dove la melodia è una nota dell'accordo, le altre voci ci stanno anche loro (niente settime, seste o
// none aggiunte, come il Mi sopra il Do di un accordo di Fa); fuori accordo solo quando lo è anche la melodia.
// Negli altri colori la seconda voce può aggiungere colore, ma mai mezzo tono sopra una nota dell'accordo o il basso
function colourTones(song, res, mv, colore) {
  const chAt = t => { let c = null; for (const x of song.chords) if (x.start <= t + 1e-9) c = x; return c; };
  const melAt = t => song.melody.find(n => n.start <= t && t < n.start + n.dur);
  const out = [];
  res.voices.forEach((ev, v) => {
    if (v === mv) return;
    for (const e of ev) {
      if (e.midi == null) continue;
      const c = chAt(e.start), m = melAt(e.start);
      if (!c || c.ch.nc || !m) continue;
      const pcs = T.chordPcs(c.ch, true);
      if (pcs.includes(mod(e.midi, 12)) || !pcs.includes(mod(m.midi, 12))) continue;
      // (un passaggio cromatico scelto tra le idee è voluto)
      const sl = res.slots.find(x => x.start <= e.start && e.start < x.end);
      if (sl && sl.line && sl.line.ok && sl.orn && sl.orn[v] && sl.line.type === 'chr') continue;
      const b = res.voices[3].find(x => x.midi != null && x.start <= e.start && e.start < x.start + x.dur);
      // (e prima del colore Ricco la sesta aggiunta dove si sente come accordo: in battere e da un quarto in su)
      const heard = m.dur >= 4 || (sl && sl.down && e.start === sl.start && m.start === sl.start);
      const avoid = pcs.some(q => mod(e.midi - q, 12) === 1) || (v !== 3 && b && mod(e.midi - b.midi, 12) === 1) || (colore < 3 && heard && mod(e.midi - c.ch.root, 12) === 9);
      if (colore === 0 || (avoid && v === (mv === 2 ? 1 : mv + 1))) out.push(VN[v] + ' ' + T.noteName(e.midi) + '@' + e.start + ' su ' + c.ch.sym + ' (melodia ' + T.noteName(m.midi) + ')');
    }
  });
  return out;
}
const VN = ['S', 'A', 'T', 'B'];
{
  let n = 0;
  for (const name of Object.keys(SONGS)) for (const mv of [0, 2]) for (const pos of ['sotto', 'sopra']) for (const mode of ['homo', 'pad']) for (const pop of [0, 1, 2, 3]) for (const colore of [0, 1, 2]) {
    const song0 = P.parseABC(SONGS[name]), vs = E.voiceSetup('amatoriale');
    const arr = A.arrange(song0, { strofe: [{ colore, mv, mode, pos, pop }], ranges: vs.ranges, red: vs.red, choices: {}, seed: 0 });
    const res = E.harmonize(arr.song, { sections: arr.sections, preset: 'amatoriale', inv: true, seed: 0, padSyl: 'Uh', diff: 1 });
    const bad = colourTones(arr.song, res, mv, colore);
    // le linee scelte tra le idee (basso walking, passaggi) e gli abbellimenti dei colori più ricchi sono note di
    // passaggio volute: qui conta la seconda voce popolare e, in Semplice, ogni voce
    if (pop >= 1 || colore === 0) check(!bad.length, name + ' mv' + mv + ' ' + pos + ' ' + mode + ' pop' + pop + ' colore ' + colore + ': ' + bad.slice(0, 3).join(', '));
    n++;
  }
  // il caso della Brigata: melodia ai tenori, armonia sopra, terze; sul Do (accordo di Fa) i contralti non fanno Mi
  for (const mode of ['homo', 'pad']) for (const pop of [1, 2, 3]) {
    const song0 = P.parseABC(SONGS.brigata), vs = E.voiceSetup('amatoriale');
    const arr = A.arrange(song0, { strofe: [{ colore: 0, mv: 2, mode, pos: 'sopra', pop }], ranges: vs.ranges, red: vs.red, choices: {}, seed: 0 });
    const res = E.harmonize(arr.song, { sections: arr.sections, preset: 'amatoriale', inv: true, seed: 0, padSyl: 'Uh', diff: 1 });
    const f = arr.song.chords.find(c => c.ch.sym === 'F' && c.start > 0);
    const alto = res.voices[1].filter(e => e.midi != null && e.start >= f.start && e.start < f.start + 4);
    check(alto.length && alto.every(e => mod(e.midi, 12) !== 4), 'brigata ' + mode + ' pop' + pop + ': Mi dei contralti sull\'accordo di Fa ' + alto.map(e => T.noteName(e.midi)).join(' '));
  }
  console.log('note di colore in Semplice: nessuna in', n, 'casi');
  // le seste aggiunte (Do6, Lam6, le linee che ci passano) solo dal colore Ricco: tra le idee e negli accordi scelti
  let six = 0;
  for (const name of Object.keys(SONGS)) for (const colore of [1, 2, 3, 4]) {
    const song0 = P.parseABC(SONGS[name]), vs = E.voiceSetup('amatoriale');
    const arr = A.arrange(song0, { strofe: [{ colore, mv: 0, mode: 'homo', pos: 'sotto', pop: 1 }], ranges: vs.ranges, red: vs.red, choices: {}, seed: 0 });
    const hasSix = ch => ch && !ch.nc && ch.tones.some(t => t.role === 'sixth');
    const low = arr.ideas.filter(x => x.lvl < 2 && x.to.some(c => hasSix(c.ch)));   // livello 2: Ricco e Molto ricco
    check(!low.length, name + ': idee con la sesta prima di Ricco ' + low.map(x => x.to.map(c => c.sym).join(' ')).join('; '));
    const orig = new Set(song0.chords.map(c => c.sym));
    const chosen = arr.song.chords.filter(c => hasSix(c.ch) && !orig.has(c.sym));
    if (colore < 3) check(!chosen.length, name + ' colore ' + colore + ': sesta aggiunta ' + chosen.map(c => c.sym).join(' '));
    else six += arr.ideas.filter(x => x.to.some(c => hasSix(c.ch))).length;
  }
  // da Ricco la seconda voce a terze può di nuovo aggiungere la sesta (il La sotto il Do di un accordo di Do)
  let six2 = 0;
  for (const name of Object.keys(SONGS)) for (const pop of [1, 2, 3]) {
    const song0 = P.parseABC(SONGS[name]), vs = E.voiceSetup('amatoriale');
    const arr = A.arrange(song0, { strofe: [{ colore: 3, mv: 0, mode: 'homo', pos: 'sotto', pop }], ranges: vs.ranges, red: vs.red, choices: {}, seed: 0 });
    const res = E.harmonize(arr.song, { sections: arr.sections, preset: 'amatoriale', inv: true, seed: 0, padSyl: 'Uh', diff: 1 });
    for (const sl of res.slots) if (!sl.rest && sl.voicing && sl.voicing[1] != null && !T.chordPcs(sl.ch, true).includes(mod(sl.voicing[1], 12)) && mod(sl.voicing[1] - sl.ch.root, 12) === 9) six2++;
  }
  console.log('seste aggiunte: nessuna prima di Ricco; idee con la sesta da Ricco', six, '| seconda voce sulla sesta in Ricco', six2);
  check(six2 > 0, 'Ricco: la seconda voce non aggiunge mai la sesta');
  check(six > 0, 'da Ricco nessuna idea con la sesta');
}
// melodia ai tenori: i contralti sopra, a terze o seste
{
  const { song, res } = run('maggiore', 1, { mv: 2 });
  const s = stats(song, res, 2, 1, false);
  console.log('tenori, contralti sopra:', s.th + '/' + s.n);
  check(s.share >= 0.6, 'melodia ai tenori: contralti poco a terze ' + s.th + '/' + s.n);
}
// voci ridotte: soprani e contralti
{
  const voci = { on: [true, true, false, false], ranges: [null, null, null, null] };
  const a = run('maggiore', 0, { voci }), b = run('maggiore', 2, { voci });
  const sa = stats(a.song, a.res, 0, 1, true), sb = stats(b.song, b.res, 0, 1, true);
  console.log('due voci: classico', sa.th + '/' + sa.n, 'popolare', sb.th + '/' + sb.n);
  check(sb.share >= 0.8 && sb.share >= sa.share, 'due voci: poche terze');
}
// due strofe con caratteri diversi: solo la seconda popolare
{
  const song = P.parseABC(SONGS.maggiore), vs = E.voiceSetup('amatoriale');
  const arr = A.arrange(song, { strofe: [{ colore: 0, mv: 0, mode: 'homo', pop: 0 }, { colore: 0, mv: 0, mode: 'homo', pop: 3 }], ranges: vs.ranges, choices: {}, seed: 0 });
  const res = E.harmonize(arr.song, { sections: arr.sections, preset: 'amatoriale', inv: true, seed: 0, padSyl: 'Uh', diff: 1 });
  const L = song.end;
  const half = (k) => { const mel = arr.song.melody.filter(m => m.start >= k * L && m.start < (k + 1) * L); let n = 0, th = 0; for (const m of mel) { const a = at(res.voices[1], m.start); if (a && a.midi != null) { n++; if ([3, 4, 8, 9].includes(m.midi - a.midi)) th++; } } return th / n; };
  console.log('strofa classica', half(0).toFixed(2), 'strofa a orecchio', half(1).toFixed(2));
  check(half(1) > half(0) + 0.2, 'il carattere vale per strofa');
}
// come negli arrangiamenti per coro popolare presi a modello: il basso canta una linea (dal Leggero con note di passaggio, che
// arrivano e se ne vanno per grado), la voce interna tiene la nota sullo stesso accordo, in Popolare i tenori
// cantano il basso all'unisono o all'ottava, a orecchio una voce canta la melodia all'ottava
{
  let passN = 0, passBad = [], innerPairs = 0, innerLeaps = 0;
  const dblB = [], dblV = [], noisy = [];
  for (const name of Object.keys(SONGS)) for (const pop of [1, 2, 3]) for (const colore of [0, 1]) {
    const { song, res } = run(name, pop, { colore });
    // i raddoppi voluti non riempiono i controlli di ottave parallele
    const oct = res.warnings.filter(w => /^Ottave parallele (Soprani–Tenori|Tenori–Bassi)/.test(w.msg)).length;
    if (pop >= 2 && oct > 2) noisy.push(name + ' pop' + pop + ' colore ' + colore + ': ' + oct);
    const sl = res.slots.filter(x => !x.rest && x.voicing);
    // note di passaggio del basso: solo dal Leggero, per grado
    const B = res.voices[3].filter(e => e.midi != null);
    B.forEach((e, k) => {
      const s = sl.find(x => x.start <= e.start && e.start < x.end);
      if (!s || e.orn || T.chordPcs(s.ch, true).includes(mod(e.midi, 12)) || s.line) return;
      passN++;
      const ok = colore >= 1 && k > 0 && k + 1 < B.length && Math.abs(e.midi - B[k - 1].midi) <= 2 && Math.abs(B[k + 1].midi - e.midi) <= 2 && Math.abs(e.midi - B[k - 1].midi) >= 1;
      if (!ok) passBad.push(name + ' pop' + pop + ' colore ' + colore + ' a ' + e.start + ' ' + T.noteName(e.midi));
    });
    // la voce interna (i tenori, con la melodia ai soprani e i contralti seconda voce) sullo stesso accordo
    if (pop === 1) for (let k = 1; k < sl.length; k++) {
      const a = sl[k - 1], b = sl[k];
      if (a.ch.sym !== b.ch.sym || a.voicing[2] == null || b.voicing[2] == null) continue;
      innerPairs++;
      if (Math.abs(a.voicing[2] - b.voicing[2]) > 2) innerLeaps++;
    }
    // tenori col basso (Popolare) e melodia all'ottava (a orecchio)
    if (pop === 2) dblB.push(sl.filter(x => x.voicing[2] - x.voicing[3] === 12 || x.voicing[2] === x.voicing[3]).length / sl.length);
    if (pop === 3) {
      const T2 = res.voices[2];
      const mel = song.melody.filter(m => sl.some(x => !x.last && x.start <= m.start && m.start < x.end));
      dblV.push(mel.filter(m => { const e = at(T2, m.start); return e && e.midi === m.midi - 12; }).length / mel.length);
    }
  }
  const avg = a => a.reduce((x, y) => x + y, 0) / a.length;
  console.log('basso di passaggio:', passN, 'note, fuori regola', passBad.length, '| voce interna sullo stesso accordo: salti', innerLeaps + '/' + innerPairs,
    '| tenori col basso', Math.round(avg(dblB) * 100) + '%', '| melodia all\'ottava', Math.round(avg(dblV) * 100) + '%');
  check(passN >= 5, 'il basso non ha note di passaggio');
  check(!passBad.length, 'note di passaggio del basso fuori regola: ' + passBad.slice(0, 5).join('; '));
  check(innerLeaps <= innerPairs * 0.25, 'la voce interna salta sullo stesso accordo ' + innerLeaps + '/' + innerPairs);
  check(avg(dblB) >= 0.3, 'Popolare: tenori poco col basso');
  check(Math.min(...dblV) >= 0.8, 'a orecchio: melodia poco raddoppiata ' + dblV.map(x => x.toFixed(2)).join(' '));
  check(!noisy.length, 'raddoppi segnalati come ottave parallele: ' + noisy.join('; '));
  // melodia ai tenori, a orecchio: i bassi la cantano un'ottava sotto
  const { song, res } = run('brigata', 3, { mv: 2 });
  const mel = song.melody.filter(m => res.slots.some(x => !x.rest && !x.last && x.start <= m.start && m.start < x.end));
  const share = mel.filter(m => { const e = at(res.voices[3], m.start); return e && e.midi === m.midi - 12; }).length / mel.length;
  console.log('melodia ai tenori, a orecchio: bassi all\'ottava', Math.round(share * 100) + '%');
  check(share >= 0.8, 'a orecchio con la melodia ai tenori: bassi poco all\'ottava');
}
console.log(process.exitCode ? 'carattere popolare: errori' : 'carattere popolare ok');
