// Carattere «Inno» (valore 4): la scrittura degli inni a quattro voci, tarata su 321 inni dell'Open Hymnal
// (pubblico dominio). Voci di sopra strette, il basso che va per grado con i rivolti, la quarta e sesta di
// cadenza (la I in battere o a metà battuta prima di V–I in battere) e quelle di passaggio, sul basso fermo o
// con il basso che salta alla quinta sullo stesso accordo, la sensibile che sale anche nelle voci interne.
// Gli altri caratteri non cambiano; con meno voci Inno è come Classico.
const path = require('path');
for (const f of ['theory', 'harmonize', 'parsers', 'exporters', 'arrange']) require(path.join(__dirname, '../js', f + '.js'));
const S = globalThis.SATB, P = S.parsers, A = S.arrange, E = S.engine, T = S.theory, X = S.exporters, mod = T.mod;
const src = require('fs').readFileSync(path.join(__dirname, 'run15.js'), 'utf8');
const SONGS = eval('(' + src.slice(src.indexOf('const SONGS = {') + 14, src.indexOf('};', src.indexOf('const SONGS = {')) + 1) + ')');
Object.assign(SONGS, {
  innoSol: `X:1
T:Inno in Sol
M:4/4
L:1/4
K:G
D | "G"G "D"A "G"B "C"c | "G"d2 "D"A2 | "Em"B "C"c "G"d "D"A | "G"B2 "D"A2 | "G"G "C"E "D"F "G"G | "C"c "G"B "D"A "G"G | "G"B2 "D7"A2 | "G"G3 |]
w: lo-da-te~il Si-gno-re dal cie-lo lo-da-te-lo nel-le~al-tez-ze lo-da-te-lo voi tut-ti~i suoi an-ge-li lo-da-te-lo voi tut-te le sue schie-re`,
  innoRe: `X:1
T:Inno in Re minore
M:3/4
L:1/4
K:Dm
A | "Dm"d "A"^c "Dm"d | "Bb"B "Gm"G "A"A | "Dm"F "C"E "F"F | "Gm"G "A"A2 | "Dm"d "Bb"d "F"c | "Gm"B "Dm"A "Gm"G | "Dm"F2 "A"E | "Dm"D2 |]
w: Ve-ni Cre-a-tor Spi-ri-tus men-tes tu-o-rum vi-si-ta im-ple su-per-na gra-ti-a quae tu cre-a-sti`,
  innoFa: `X:1
T:Inno a cappella
M:2/2
L:1/4
K:F
"F"F A "C"G "F"F | "Bb"B A "F"G2 | "F"A c "Bb"d "F"c | "C"B A "C7"G2 | "F"F A "Bb"B d | "F"c A "C"G A | "F"A2 "C"G2 | "F"F4 |]
w: Cri-sto ri-sor-to~è in mez-zo~a noi can-tia-mo lie-ti~al Si-gno-re che ci~ha da-to la vi-ta la sua pa-ce~a noi`,
});
const check = (c, msg) => { if (!c) { console.log('ERRORE', msg); process.exitCode = 1; } };
const ranges = E.voiceSetup('amatoriale').ranges;
function run(name, pop, o) {
  o = o || {};
  const song = P.parseABC(SONGS[name]);
  const vs = E.voiceSetup('amatoriale', o.voci);
  const strofe = [Object.assign({ colore: o.colore || 0, mv: o.mv || 0, mode: o.mode || 'homo', pos: 'sotto', pop }, o.bom ? { bom: true } : {})];
  const arr = A.arrange(song, { strofe, ranges: vs.ranges, red: vs.red, choices: {}, seed: 0 });
  const res = E.harmonize(arr.song, { sections: arr.sections, preset: 'amatoriale', inv: true, seed: 0, padSyl: 'Uh', diff: 1, voci: o.voci });
  return { song: arr.song, res, arr };
}
const role = (ch, m) => { if (!ch || ch.nc || ch.bass != null || m == null) return null; const t = T.toneOfPc(ch, mod(m, 12)); return t ? t.role : null; };
const voiced = res => res.slots.filter(s => !s.rest && s.voicing);
const pars = res => res.warnings.filter(w => /parallele/.test(w.msg) && w.kind === 'warn').length;

// 1. gli altri caratteri non dipendono dai pesi di Inno; con meno voci Inno è Classico
{
  const keep = Object.assign({}, E.INNO);
  const base = {};
  for (const name of ['maggiore', 'minore', 'innoSol']) for (const pop of [0, 1, 2, 3]) base[name + pop] = JSON.stringify(run(name, pop, { colore: 2 }).res.voices);
  for (const k of Object.keys(E.INNO)) E.INNO[k] = E.INNO[k] * 7 + 3;
  for (const name of ['maggiore', 'minore', 'innoSol']) for (const pop of [0, 1, 2, 3]) check(JSON.stringify(run(name, pop, { colore: 2 }).res.voices) === base[name + pop], name + ' carattere ' + pop + ': cambia con i pesi di Inno');
  Object.assign(E.INNO, keep);
  const voci = { on: [true, true, true, false] };
  for (const name of ['maggiore', 'innoSol']) check(JSON.stringify(run(name, 4, { voci }).res.voices) === JSON.stringify(run(name, 0, { voci }).res.voices), name + ': con meno voci Inno non è come Classico');
  check(JSON.stringify(run('innoSol', 4).res.voices) !== JSON.stringify(run('innoSol', 0).res.voices), 'Inno uguale a Classico a quattro voci');
}

// 2. su tutti i brani, stili, colori e voci della melodia: regole di Inno
let n64 = 0, n64ok = 0, bad64 = [], c64 = 0, c64ok = 0, close = [0, 0], closeC = [0, 0], lt = [0, 0], ltC = [0, 0], inv2 = 0, inv2C = 0, slots = 0;
for (const name of Object.keys(SONGS)) for (const mode of ['homo', 'pad']) for (const colore of [0, 2, 4]) for (const mv of [0, 2]) {
  const id = name + ' ' + mode + ' col' + colore + ' mv' + mv;
  const r4 = run(name, 4, { mode, colore, mv }), r0 = run(name, 0, { mode, colore, mv });
  const { res, song } = r4;
  check(r4.arr.sections.every(s => s.inno && s.pop === 0), id + ': sezioni senza inno');
  // la melodia intatta, le voci nell'estensione, l'ultimo accordo con la fondamentale al basso
  const mel = res.voices[mv].filter(e => e.midi != null).map(e => e.start + ':' + e.midi).join();
  check(mel === song.melody.map(n => n.start + ':' + n.midi).join(), id + ': melodia cambiata');
  res.voices.forEach((evs, v) => { if (v !== mv) for (const e of evs) if (e.midi != null) check(e.midi >= ranges[v][0] - 2 && e.midi <= ranges[v][1] + 2, id + ' voce ' + v + ' fuori estensione ' + T.noteName(e.midi)); });
  const vs = voiced(res), last = vs[vs.length - 1];
  check(role(last.ch, last.voicing[3]) === 'root' || last.ch.bass != null, id + ': ultimo accordo senza la fondamentale al basso');
  // nessuna quinta o ottava parallela in più del Classico
  check(pars(res) <= pars(r0.res), id + ': parallele ' + pars(res) + ' contro ' + pars(r0.res) + ' del Classico');
  // la quarta e sesta: di cadenza (segnata), sullo stesso accordo dopo la fondamentale, sul basso fermo o
  // arrivando per grado; quella di cadenza resta sul basso e la voce con la quarta scende alla terza
  for (let k = 0; k < vs.length; k++) {
    const s = vs[k], p = vs[k - 1], b = s.voicing[3];
    if (colore === 0 && mode === 'homo') { slots++; if (role(s.ch, b) === 'fifth') inv2++; }
    if (s.c64) {
      c64++;
      const q = vs.slice(k + 1).find(x => x.ch.sym !== s.ch.sym);
      if (role(s.ch, b) === 'fifth' && q && q.voicing[3] === b && (s.voicing.some((m, i) => i !== 3 && m != null && q.voicing[i] != null && mod(m - b, 12) === 5 && m - q.voicing[i] >= 1 && m - q.voicing[i] <= 2) || mod(q.ch.root - s.ch.root, 12) !== 7)) c64ok++;
      continue;
    }
    if (role(s.ch, b) !== 'fifth' || !p || p.end !== s.start) continue;
    n64++;
    const pb = p.voicing[3], same = p.ch.sym === s.ch.sym;
    if ((same && role(p.ch, pb) === 'root') || pb === b || Math.abs(pb - b) <= 2 || same) n64ok++;
    else bad64.push(id + ' t' + s.start + ' ' + s.ch.sym + ' ' + T.noteName(pb) + '→' + T.noteName(b));
  }
  // voci strette e sensibile che sale, contro il Classico (melodia ai soprani, voci insieme)
  if (mv === 0 && mode === 'homo') for (const [rr, cl, ltc] of [[res, close, lt], [r0.res, closeC, ltC]]) {
    const v2 = voiced(rr), tonic = T.keyTonic(song.key);
    for (const s of v2) if (s.voicing[0] != null && s.voicing[2] != null) { cl[1]++; if (s.voicing[0] - s.voicing[2] <= 12) cl[0]++; }
    for (let k = 1; k < v2.length; k++) {
      const p = v2[k - 1], s = v2[k];
      if (p.end !== s.start || p.ch.sym === s.ch.sym || ![7, 11].includes(mod(p.ch.root - tonic, 12)) || mod(s.ch.root - tonic, 12) !== 0) continue;
      for (let i = 1; i < 3; i++) if (mod(p.voicing[i] - tonic, 12) === 11) { ltc[1]++; if (s.voicing[i] - p.voicing[i] === 1) ltc[0]++; }
    }
  }
  // esportazioni
  const xml = X.toMusicXML(song, res), abc = X.toABC(song, res), mid = X.toMIDI(song, res);
  check(xml.includes('<lyric') && abc.includes('V:') && mid.length > 100, id + ': esportazioni');
}
const pc = a => a[1] ? a[0] / a[1] : 1;
console.log('quarte e seste di cadenza', c64ok + '/' + c64, '| altre quarte e seste', n64ok + '/' + n64, '| secondo rivolto in Semplice', inv2 + '/' + slots,
  '| voci strette Inno', pc(close).toFixed(2), 'Classico', pc(closeC).toFixed(2), '| sensibile che sale (voci interne) Inno', lt.join('/'), 'Classico', ltC.join('/'));
check(c64 >= 20 && c64ok >= c64 * 0.6, 'quarta e sesta di cadenza poco usata ' + c64ok + '/' + c64);
// negli inni 7 quarte e seste su 100 (non di cadenza) arrivano di salto su un altro accordo
check(n64 >= 20 && bad64.length <= n64 * 0.1, 'quarte e seste fuori regola: ' + bad64.length + '/' + n64 + ' ' + bad64.slice(0, 5).join('; '));
check(inv2 >= slots * 0.03 && inv2 <= slots * 0.15, 'secondo rivolto in Semplice ' + inv2 + '/' + slots);
// (con le cadenze in stato fondamentale anche il Classico è più stretto di prima: 0,55 invece di 0,50)
check(pc(close) >= pc(closeC) + 0.03, 'voci di sopra non più strette del Classico');
// (con la settima di dominante alla cadenza la sensibile sale più spesso in tutti e due i caratteri: Inno da
// 0,63 a 0,72, Classico da 0,52 a 0,63; il distacco è un po' minore)
check(pc(lt) >= pc(ltC) + 0.05 && pc(lt) >= 0.65, 'sensibile delle voci interne che non sale più del Classico');

// 3. la quarta e sesta di cadenza dove la I è in battere prima di V–I: Inno in Sol, battute 4 e 7
{
  const { res } = run('innoSol', 4);
  const bar = t => Math.floor((t - 4) / 16) + 1;
  const at = res.slots.filter(s => s.c64 && s.voicing).map(s => bar(s.start) + ':' + T.noteName(s.voicing[3]));
  console.log('Inno in Sol, quarta e sesta di cadenza:', at.join(' '));
  check(at.some(x => /^4:Re/.test(x)) && at.some(x => /^7:Re/.test(x)), 'Inno in Sol: manca la quarta e sesta di cadenza ' + at.join(' '));
}

// 4. con i bassi «bom bom» e con le voci tenute Inno funziona
for (const name of ['innoSol', 'innoRe', 'tre4']) {
  const { res } = run(name, 4, { bom: true });
  const B = res.voices[3].filter(e => e.midi != null);
  check(B.length > 0 && B.every(e => e.lyric && e.lyric.text === 'bom'), name + ': bom bom con Inno');
}
if (!process.exitCode) console.log('inno ok');
