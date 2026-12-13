// Linee cantabili e cadenze: le voci che fanno l'armonia non fanno due salti di fila nella stessa direzione né
// avanti e indietro tra due note; l'ultimo accordo e le fini di frase hanno la fondamentale al basso, con la
// V–I in stato fondamentale. Si confronta il motore con le regole e senza (opts.line, opts.cad).
const path = require('path');
for (const f of ['theory', 'harmonize', 'parsers', 'exporters', 'arrange']) require(path.join(__dirname, '../js', f + '.js'));
const S = globalThis.SATB, T = S.theory, E = S.engine, A = S.arrange, mod = T.mod;
const check = (c, msg) => { if (!c) { console.log('ERRORE', msg); process.exitCode = 1; } };
const SONGS = {
  amazing: `X:1\nM:3/4\nL:1/4\nK:G\nD | "G"G2 B/G/ | "G7"B2 A | "C"G2 E | "G"D2 D | "G"G2 B/G/ | "Em"B2 A | "D"d3- | "D7"d2 B | "G"d2 B/G/ | "G7"B2 A | "C"G2 E | "G"D2 D | "G"G2 "Em"B/G/ | "D7"B2 A | "G"G3 |]`,
  pop: `X:1\nM:4/4\nL:1/8\nK:C\n"C"E2 G2 c2 B2 | "F"A2 c2 "C"G4 | "Am"A2 B2 c2 e2 | "Dm"d2 c2 "G"B4 | "C"c2 B2 A2 G2 | "F"F2 A2 "C"G2 E2 | "Dm"F2 E2 "G7"D2 B,2 | "C"C8 |]`,
  inno: `X:1\nM:4/4\nL:1/4\nK:G\nD | "G"G G "D"A A | "G"B2 "C"c2 | "G"B B "D7"A A | "G"G3 D | "G"G G "D"A A | "G"B2 "C"c2 | "G"B "D"A "D7"A2 | "G"G3 |]\nw: Lo-de~al Si-gno-re, can-ti-a-mo~in co-ro, lo-de~al Si-gno-re che ci dà la pa-ce.`,
  minore: `X:1\nM:3/4\nL:1/4\nK:Am\nE | "Am"A2 B | "Am"c2 B | "Dm"A2 F | "E"E3 | "Am"A2 B | "Dm"d2 c | "E7"B2 ^G | "Am"A3 |]`,
  sei: `X:1\nM:6/8\nL:1/8\nK:F\nC | "F"F2 F A2 A | "C7"G2 G B2 B | "F"A2 c "Bb"d2 B | "F"A3 "C7"G2 C | "F"F2 F A2 A | "Bb"B2 d "F"c2 A | "C7"G2 A B2 G | "F"F3-F2 |]`,
};
const vs = E.voiceSetup('amatoriale');
function run(abc, pop, o) {
  const song = S.parsers.parseABC(abc);
  const arr = A.arrange(song, { strofe: [{ colore: 0, mv: 0, mode: 'homo', pos: 'sotto', pop }], ranges: vs.ranges, red: vs.red, choices: {}, seed: 0 });
  const res = E.harmonize(arr.song, Object.assign({ sections: arr.sections, preset: 'amatoriale', inv: true, seed: 0, diff: 1, ornaments: false }, o));
  return { song, res, pl: res.slots.filter(s => !s.rest && s.voicing) };
}
function measure(r) {
  const m = { two: 0, abab: 0, mov: 0, vi: 0, viRoot: 0, lastRoot: true, par: r.res.warnings.filter(w => /parallele/.test(w.msg) && !/volute/.test(w.msg)).length };
  for (const i of [1, 2]) {
    const ln = [];
    for (const s of r.pl) { const x = s.voicing[i]; if (x != null && x !== ln[ln.length - 1]) ln.push(x); }
    for (let k = 1; k < ln.length; k++) {
      const d = ln[k] - ln[k - 1]; m.mov++;
      if (k >= 2) { const p = ln[k - 1] - ln[k - 2]; if (Math.abs(d) > 2 && Math.abs(p) > 2 && Math.sign(d) === Math.sign(p)) m.two++; }
      if (k >= 3 && ln[k] === ln[k - 2] && ln[k - 1] === ln[k - 3] && Math.abs(d) > 2) m.abab++;
    }
  }
  const last = r.pl[r.pl.length - 1];
  m.lastRoot = last.ch.bass != null || mod(last.voicing[3], 12) === last.ch.root;
  for (let k = 1; k < r.pl.length; k++) {
    const a = r.pl[k - 1], b = r.pl[k];
    if (!b.cad || a.ch.sym === b.ch.sym || a.ch.bass != null || b.ch.bass != null || mod(a.ch.root - b.ch.root, 12) !== 7) continue;
    m.vi++;
    if (mod(a.voicing[3], 12) === a.ch.root && mod(b.voicing[3], 12) === b.ch.root) m.viRoot++;
  }
  return m;
}
const tot = { on: { two: 0, abab: 0, vi: 0, viRoot: 0, par: 0 }, off: { two: 0, abab: 0, vi: 0, viRoot: 0, par: 0 } };
for (const [name, abc] of Object.entries(SONGS)) for (const pop of [0, 1, 4]) {
  const on = run(abc, pop), off = run(abc, pop, { line: false, cad: false });
  // (i segni delle cadenze servono alla misura anche senza le regole)
  on.pl.forEach((s, k) => { if (s.cad && off.pl[k]) off.pl[k].cad = true; });
  const a = measure(on), b = measure(off);
  for (const k of Object.keys(tot.on)) { tot.on[k] += a[k]; tot.off[k] += b[k]; }
  check(a.lastRoot, name + ' pop' + pop + ': ultimo accordo senza la fondamentale al basso');
  // la melodia non cambia e le voci restano nell'estensione
  check(on.res.voices[0].filter(e => e.midi != null).map(e => e.midi).join() === on.song.melody.map(n => n.midi).join(), name + ': melodia cambiata');
  on.res.voices.forEach((evs, v) => { if (v) for (const e of evs) if (e.midi != null) check(e.midi >= vs.ranges[v][0] - 2 && e.midi <= vs.ranges[v][1] + 2, name + ' pop' + pop + ' voce ' + v + ' fuori estensione'); });
  check(on.pl.some(s => s.cad) && on.pl[on.pl.length - 1].cad, name + ': fine di frase non riconosciuta');
}
console.log('con le regole', JSON.stringify(tot.on), '| senza', JSON.stringify(tot.off));
check(tot.on.two + tot.on.abab < tot.off.two + tot.off.abab, 'linee: due salti di fila e avanti-indietro non diminuiscono');
check(tot.on.viRoot >= tot.off.viRoot && tot.on.viRoot >= tot.on.vi * 0.8, 'cadenze V–I in stato fondamentale ' + tot.on.viRoot + '/' + tot.on.vi);
check(tot.on.par <= tot.off.par, 'più quinte e ottave parallele di prima: ' + tot.on.par + ' contro ' + tot.off.par);
console.log(process.exitCode ? 'linee e cadenze: errori' : 'linee e cadenze ok');
