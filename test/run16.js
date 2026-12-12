// Bassi «bom bom»: per ogni strofa che lo chiede i bassi cantano «bom» su ogni tempo (o su ogni battuta nei tempi
// in ottavi semplici), la fondamentale dove cambia l'accordo e in battere, poi fondamentale e quinta alternate,
// sempre sotto i tenori; sull'ultimo accordo un bom lungo. Niente walking né note di passaggio nel basso; con meno
// voci (senza il coro completo) il bom bom non c'è. Senza bom il risultato è identico a prima.
const path = require('path');
for (const f of ['theory', 'harmonize', 'parsers', 'exporters', 'arrange']) require(path.join(__dirname, '../js', f + '.js'));
const S = globalThis.SATB, P = S.parsers, A = S.arrange, E = S.engine, T = S.theory, X = S.exporters, mod = T.mod;
const src = require('fs').readFileSync(path.join(__dirname, 'run15.js'), 'utf8');
const SONGS = eval('(' + src.slice(src.indexOf('const SONGS = {') + 14, src.indexOf('};', src.indexOf('const SONGS = {')) + 1) + ')');
SONGS.seiottavi = `X:1
T:Sei ottavi
M:6/8
L:1/8
K:D
A | "D"d2 d c2 B | "G"B2 A "D"A2 F | "A"E2 F G2 E | "D"D3- D2 |]
w: Ve-ni-te tut-ti quan-ti can-ta-te tut-ti in-sie-me la ca-pan-na è qui`;
SONGS.duemezzi = `X:1
T:Alla breve
M:2/2
L:1/4
K:F
"F"F A c A | "Bb"B d "F"c2 | "C"G B "F"A F | "C7"E G "F"F2 |]
w: can-ta can-ta la can-zo-ne del-la se-ra che ri-tor-na per noi`;

const check = (c, msg) => { if (!c) { console.log('ERRORE', msg); process.exitCode = 1; } };
const at = (evs, t) => evs.find(e => e.start <= t && t < e.start + e.dur);
function run(name, o) {
  const song = P.parseABC(SONGS[name]);
  const vs = E.voiceSetup('amatoriale', o.voci);
  const st = Object.assign({ colore: 0, mv: 0, mode: 'homo', pos: 'sotto' }, o.strofa);
  const strofe = o.both ? [Object.assign({}, st, { bom: true }), Object.assign({}, st, { bom: false })] : [st];
  const arr = A.arrange(song, { strofe, ranges: vs.ranges, red: vs.red, choices: {}, seed: 0 });
  const res = E.harmonize(arr.song, { sections: arr.sections, preset: 'amatoriale', inv: true, seed: 0, padSyl: 'Uh', diff: 1, voci: o.voci });
  return { song: arr.song, res, arr };
}
const barsOf = song => { const bl = song.meter.num * 16 / song.meter.den, b = song.bars && song.bars.length ? song.bars.slice() : [0]; while (b[b.length - 1] + bl < song.end) b.push(b[b.length - 1] + bl); return b; };
const pulseOf = song => { const bl = song.meter.num * 16 / song.meter.den, beat = song.meter.den === 8 && song.meter.num % 3 === 0 && song.meter.num > 3 ? 6 : 16 / song.meter.den; return beat >= 4 ? beat : bl; };

// 1. senza bom (o con bom: false) le voci sono identiche
for (const name of ['maggiore', 'minore']) {
  const a = run(name, { strofa: { colore: 2, pop: 2 } }), b = run(name, { strofa: { colore: 2, pop: 2, bom: false } });
  check(JSON.stringify(a.res.voices) === JSON.stringify(b.res.voices), name + ': bom false cambia le voci');
}

// 2. le regole del bom bom su tutti i brani, stili, caratteri e colori
let atkN = 0, fifthN = 0, rootChg = 0, chgN = 0, cross = 0, offGrid = [], noLyr = 0, lastBad = [], par = [];
for (const name of Object.keys(SONGS)) for (const mode of ['homo', 'pad']) for (const pop of [0, 2, 3, 4]) for (const colore of [0, 2, 4]) {
  const { song, res, arr } = run(name, { strofa: { colore, pop, mode, bom: true } });
  const id = name + ' ' + mode + ' pop' + pop + ' col' + colore;
  const B = res.voices[3], pulse = pulseOf(song);
  check(!(arr.ideas || []).some(x => /^walk/.test(x.type)), id + ': idea walking proposta con il bom bom');
  const sounding = B.filter(e => e.midi != null);
  check(sounding.length > 0, id + ': nessun bom');
  for (const e of sounding) {
    atkN++;
    if (!(e.lyric && e.lyric.text === 'bom' && e.bom)) noLyr++;
    // gli attacchi: su un tempo della battuta, o dove cambia l'accordo
    const sl = res.slots.find(x => x.start <= e.start && e.start < x.end);
    const bar0 = barsOf(song).filter(b => b <= e.start).pop();
    const onGrid = (e.start - bar0) % pulse === 0;
    const chg = sl && sl.start === e.start;
    if (!onGrid && !chg) offGrid.push(id + ' t' + e.start);
    if (sl && sl.ch && !sl.ch.nc && sl.ch.bass == null && sl.start === e.start && (sl.chg || sl.down)) { chgN++; if (mod(e.midi, 12) === sl.ch.root) rootChg++; }
    if (sl && sl.ch && mod(e.midi - sl.ch.root, 12) === 7) fifthN++;
    const ten = at(res.voices[2], e.start);
    if (ten && ten.midi != null && e.midi > ten.midi) cross++;
  }
  // quinte e ottave parallele nuove tra il bom e le voci sopra (fuori dal carattere popolare, che le tollera)
  if (pop < 2) for (let k = 1; k < sounding.length; k++) {
    const p = sounding[k - 1], c = sounding[k];
    if (p.start + p.dur !== c.start || p.midi === c.midi) continue;
    for (let v = 0; v < 3; v++) {
      const u0 = at(res.voices[v], c.start - 1e-3), u1 = at(res.voices[v], c.start);
      if (!u0 || !u1 || u0.midi == null || u1.midi == null || u0.midi === u1.midi) continue;
      const a = Math.abs(u0.midi - p.midi) % 12, b = Math.abs(u1.midi - c.midi) % 12;
      if ((a === 0 || a === 7) && a === b && Math.sign(u1.midi - u0.midi) === Math.sign(c.midi - p.midi)) par.push(id + ' t' + c.start + ' ' + 'SAT'[v]);
    }
  }
  // l'ultimo accordo: un solo bom lungo, sulla fondamentale, fino alla fine
  const ls = res.slots.filter(x => !x.rest && x.voicing).pop(), lb = sounding[sounding.length - 1];
  if (!ls || !lb || lb.start !== ls.start || lb.start + lb.dur < ls.end || mod(lb.midi, 12) !== (ls.ch.bass != null ? ls.ch.bass : ls.ch.root)) lastBad.push(id);
}
console.log('bom bom: attacchi', atkN, '| sulla fondamentale dove cambia l\'accordo', rootChg + '/' + chgN, '| sulla quinta', fifthN,
  '| fuori tempo', offGrid.length, '| sopra i tenori', cross, '| parallele', par.length, '| ultimo accordo fuori regola', lastBad.length);
check(!noLyr, noLyr + ' note del basso senza «bom»');
check(!offGrid.length, 'bom fuori dai tempi: ' + offGrid.slice(0, 5).join('; '));
check(rootChg >= chgN * 0.95, 'bom poco sulla fondamentale dove cambia l\'accordo ' + rootChg + '/' + chgN);
check(fifthN >= atkN * 0.15, 'bom: poche quinte alternate ' + fifthN + '/' + atkN);
check(!cross, 'bom sopra i tenori: ' + cross);
check(!par.length, 'bom: quinte o ottave parallele ' + par.slice(0, 5).join('; '));
check(!lastBad.length, 'bom: ultimo accordo fuori regola ' + lastBad.slice(0, 5).join('; '));

// 3. in 4/4 un bom per tempo: sul brano in Sol, quattro attacchi per battuta piena
{
  const { song, res } = run('maggiore', { strofa: { colore: 0, pop: 0, bom: true } });
  const B = res.voices[3].filter(e => e.midi != null && e.start >= 4 && e.start < 4 + 16);
  console.log('4/4, prima battuta:', B.map(e => e.start + ':' + e.dur).join(' '));
  check(B.length === 4 && B.every(e => e.dur === 4), '4/4: non quattro bom da un quarto nella prima battuta');
  const C = run('seiottavi', { strofa: { colore: 0, pop: 0, bom: true } }).res.voices[3].filter(e => e.midi != null);
  check(C.filter(e => e.dur === 6).length >= 3, '6/8: bom non sui tempi puntati ' + C.map(e => e.start + ':' + e.dur).join(' '));
  const D = run('duemezzi', { strofa: { colore: 0, pop: 0, bom: true } }).res.voices[3].filter(e => e.midi != null);
  check(D.filter(e => e.dur === 8).length >= 4, '2/2: bom non sulle minime ' + D.map(e => e.start + ':' + e.dur).join(' '));
}

// 4. solo nella strofa che lo chiede; con meno voci niente bom
{
  const { song, res } = run('maggiore', { strofa: { colore: 2, pop: 2 }, both: true });
  const half = res.voices[3].filter(e => e.midi != null);
  const sec2 = res.slots.find(x => x.sec === 1 && !x.rest);
  const s2start = sec2 ? sec2.start : Infinity;
  const in1 = half.filter(e => e.start < s2start), in2 = half.filter(e => e.start >= s2start);
  check(in1.length && in1.every(e => e.bom), 'strofa 1: bassi senza bom');
  check(in2.length && !in2.some(e => e.bom || (e.lyric && e.lyric.text === 'bom')), 'strofa 2: bom dove non è chiesto');
  const red = run('maggiore', { strofa: { colore: 2, pop: 2, bom: true }, voci: { on: [true, false, false, true] } });
  check(!red.res.voices.some(v => v.some(e => e.bom || (e.lyric && e.lyric.text === 'bom'))), 'con meno voci il bom bom non deve esserci');
}

// 5. esportazioni: «bom» sotto il basso in ABC e MusicXML, e nel MIDI
{
  const { song, res } = run('maggiore', { strofa: { colore: 2, pop: 2, bom: true } });
  const abc = X.toABC(song, res);
  const L = abc.split('\n'), w = L.filter((l, k) => l.startsWith('w:') && L[k - 1] && L[k - 1].startsWith('[V:B]')).join(' ');
  check((w.match(/\bbom\b/g) || []).length >= 20 && !/[a-z]{4,}/.test(w.replace(/\bbom\b/g, '')), 'ABC: sotto il basso non solo «bom» ' + w.slice(0, 80));
  const xml = X.toMusicXML(song, res);
  check((xml.match(/<text>bom<\/text>/g) || []).length >= 20, 'MusicXML: pochi «bom»');
  const mid = X.toMIDI(song, res);
  check(Buffer.from(mid).includes(Buffer.from('bom')), 'MIDI: «bom» non nel testo');
}
console.log(process.exitCode ? 'bom bom: errori' : 'bom bom ok');
