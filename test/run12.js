// Voci ridotte: una o due voci oltre la melodia (per esempio una seconda voce per un brano pop, con
// l'accompagnamento). Le voci prendono le note che fanno sentire l'accordo (terza, settima, sesta, note
// aggiunte), quasi mai fondamentale e quinta; stanno sotto o sopra la melodia come chiesto per ogni strofa,
// nell'estensione scelta; le voci che tacciono non compaiono negli export.
const path = require('path');
const assert = require('assert');
for (const f of ['theory', 'harmonize', 'parsers', 'exporters', 'arrange']) require(path.join(__dirname, '../js', f + '.js'));
const S = globalThis.SATB, P = S.parsers, A = S.arrange, E = S.engine, T = S.theory, X = S.exporters, mod = T.mod;

const POP = `X:1
T:Pop
M:4/4
L:1/8
K:C
"C"E2 G2 G2 E2 | "Am7"A2 G2 E2 C2 | "Fmaj7"F2 A2 c2 A2 | "G7"B2 A2 G4 |
"Csus4"F2 F2 "C"E4 | "Cadd9"D2 E2 G2 E2 | "Dm7"F2 E2 D2 C2 | "G"D4 B,4 |
"C"C2 E2 G2 c2 | "Em7"B2 G2 E2 G2 | "F"A2 c2 "G7"B2 G2 | "C"c8 |]
w: la la la la la la la la la la la la la la la la la la la la la la la la la la la la la la la la la la la la la la la la la la la la`;

function run(voci, strofe, o) {
  o = o || {};
  const song = P.parseABC(o.abc || POP);
  const vs = E.voiceSetup('amatoriale', voci);
  const arr = A.arrange(song, { strofe, ranges: vs.ranges, choices: {}, seed: o.seed || 0, red: vs.red });
  const res = E.harmonize(arr.song, { sections: arr.sections, preset: 'amatoriale', inv: true, seed: o.seed || 0, padSyl: 'Uh', diff: o.diff == null ? 1 : o.diff, voci });
  const st = { n: 0, third: 0, thirdNeed: 0, sev: 0, sevNeed: 0, rootFifth: 0, out: 0, wrongSide: 0, uni: 0 };
  for (const sl of res.slots) {
    if (sl.rest || !sl.voicing) continue;
    const v = sl.voicing, ch = sl.ch, pcs = v.filter(x => x != null).map(x => mod(x, 12));
    const t3 = ch.tones.find(t => t.role === 'third' || t.role === 'sus'), t7 = ch.tones.find(t => t.role === 'sev' || t.role === 'sixth');
    if (t3) { st.thirdNeed++; if (pcs.includes(mod(ch.root + t3.iv, 12))) st.third++; }
    if (t7) { st.sevNeed++; if (pcs.includes(mod(ch.root + t7.iv, 12))) st.sev++; }
    for (const i of sl.order) {
      if (i === sl.mv || v[i] == null) continue;
      st.n++;
      const t = T.toneOfPc(ch, mod(v[i], 12));
      if (t && (t.role === 'root' || (t.role === 'fifth' && !t.altered))) st.rootFifth++;
      if (v[i] < res.ranges[i][0] || v[i] > res.ranges[i][1]) st.out++;
      const pos = arr.sections[sl.sec].pos;
      if ((pos === 'sotto' && v[i] > v[sl.mv]) || (pos === 'sopra' && v[i] < v[sl.mv])) st.wrongSide++;
      if (v[i] === v[sl.mv]) st.uni++;
    }
  }
  st.par = res.warnings.filter(w => /parallele/.test(w.msg)).length;
  st.err = res.warnings.filter(w => w.kind === 'err').length;
  return { res, arr, st };
}

// ---- impostazioni ----
const def = E.voiceSetup('amatoriale', null);
assert.deepStrictEqual(def.on, [true, true, true, true]); assert.strictEqual(def.red, false);
assert.deepStrictEqual(def.ranges, E.PRESETS.amatoriale.ranges);
const own = E.voiceSetup('amatoriale', { on: [true, false, false, true], ranges: [null, null, null, [43, 65]] });
assert.strictEqual(own.red, true);
assert.deepStrictEqual(own.ranges[3], [43, 65]);
assert.strictEqual(own.centers[3], Math.round(43 + 22 * 0.45));
assert.deepStrictEqual(own.centers[0], E.PRESETS.amatoriale.centers[0]);
// un'estensione troppo stretta (meno di 5 semitoni) non vale
assert.deepStrictEqual(E.voiceSetup('amatoriale', { ranges: [[60, 63], null, null, null] }).ranges[0], E.PRESETS.amatoriale.ranges[0]);
assert.deepStrictEqual(E.voiceOrder(0, 'sotto', [true, true, true, true]), [0, 1, 2, 3]);
assert.deepStrictEqual(E.voiceOrder(0, 'sotto', [false, false, false, true]), [0, 3]);
assert.deepStrictEqual(E.voiceOrder(2, 'sopra', [false, false, false, true]), [3, 2]);
assert.deepStrictEqual(E.voiceOrder(0, 'sopra', [false, true, true, false]), [1, 2, 0]);
// tre voci con i bassi: coro senza accompagnamento, nell'ordine del coro (sotto o sopra non conta)
assert.deepStrictEqual(E.voiceOrder(0, 'sopra', [false, true, false, true]), [0, 1, 3]);
assert.deepStrictEqual(E.secVoices(0, 'sotto', [true, true, false, true]), { on: [true, true, false, true], order: [0, 1, 3], red: false, part: true });
assert.deepStrictEqual(E.secVoices(2, 'sotto', [false, false, false, true]), { on: [false, false, true, true], order: [2, 3], red: true, part: false });
assert.deepStrictEqual(E.secVoices(0, 'sotto', [true, true, true, false]).red, true);

const BB = [43, 65]; // basso-baritono
const duo = { on: [true, false, false, true], ranges: [null, null, null, BB] };
// ---- una seconda voce sotto la melodia ----
const a = run(duo, [{ colore: 1, mv: 0, mode: 'homo', pos: 'sotto' }]);
console.log('sotto', JSON.stringify(a.st));
assert.deepStrictEqual(a.res.sing, [true, false, false, true]);
assert.ok(a.res.voices[1].every(e => e.midi == null) && a.res.voices[2].every(e => e.midi == null), 'contralti e tenori tacciono');
assert.ok(a.st.n > 30);
assert.ok(a.st.third / a.st.thirdNeed >= 0.85, 'terza quasi sempre presente');
assert.ok(a.st.sev / a.st.sevNeed >= 0.5, 'settima o sesta almeno una volta su due');
assert.ok(a.st.rootFifth / a.st.n <= 0.2, 'fondamentale e quinta raramente');
assert.strictEqual(a.st.out, 0); assert.strictEqual(a.st.wrongSide, 0); assert.strictEqual(a.st.uni, 0);
assert.strictEqual(a.st.par, 0); assert.strictEqual(a.st.err, 0);
// la voce resta sotto tutte le note della melodia, anche quelle di passaggio
for (const e of a.res.voices[3]) {
  if (e.midi == null) continue;
  for (const m of a.res.voices[0]) if (m.midi != null && m.start < e.start + e.dur && m.start + m.dur > e.start) assert.ok(m.midi > e.midi, 'sotto la melodia a ' + e.start);
}
// niente linee (walking, cromatismi) con meno voci
assert.ok(!(a.arr.song.lines || []).length && !(a.res.lines || []).length);

// ---- sopra la melodia ai tenori ----
const b = run({ on: [false, false, true, true], ranges: [null, null, null, BB] }, [{ colore: 1, mv: 2, mode: 'homo', pos: 'sopra' }]);
console.log('sopra', JSON.stringify(b.st));
assert.deepStrictEqual(b.res.sing, [false, false, true, true]);
assert.ok(b.st.third / b.st.thirdNeed >= 0.8 && b.st.rootFifth / b.st.n <= 0.2);
assert.strictEqual(b.st.out, 0); assert.strictEqual(b.st.wrongSide, 0); assert.strictEqual(b.st.par, 0);

// ---- due voci sotto la melodia: accordo completo ----
// (contralti e tenori: con i bassi le tre voci sono un coro senza accompagnamento, provato in run18)
const c = run({ on: [true, true, true, false] }, [{ colore: 1, mv: 0, mode: 'homo', pos: 'sotto' }]);
console.log('trio', JSON.stringify(c.st));
assert.strictEqual(c.st.third, c.st.thirdNeed);
assert.ok(c.st.sev / c.st.sevNeed >= 0.9);
assert.strictEqual(c.st.out, 0); assert.strictEqual(c.st.wrongSide, 0); assert.strictEqual(c.st.par, 0);
// le due voci armonizzate non si incrociano
for (const sl of c.res.slots) if (sl.voicing && sl.voicing[1] != null && sl.voicing[2] != null) assert.ok(sl.voicing[1] >= sl.voicing[2]);

// ---- tenuti, colore più ricco: la voce tiene l'accordo ----
const d = run(duo, [{ colore: 2, mv: 0, mode: 'pad', pos: 'sotto' }], { diff: 2 });
assert.ok(d.st.third / d.st.thirdNeed >= 0.85 && d.st.out === 0 && d.st.par === 0);

// ---- più strofe: la voce passa sopra quando la melodia va ai tenori ----
// (i soprani spenti: cantano solo la melodia della prima strofa; accesi canterebbero anche nella seconda)
const solo = { on: [false, false, false, true], ranges: [null, null, null, BB] };
const e = run(solo, [{ colore: 0, mv: 0, mode: 'homo', pos: 'sotto' }, { colore: 1, mv: 2, mode: 'homo', pos: 'sopra' }]);
assert.deepStrictEqual(e.res.sing, [true, false, true, true]);
assert.strictEqual(e.st.wrongSide, 0); assert.strictEqual(e.st.out, 0);
assert.deepStrictEqual(e.res.sections.map(s => s.order), [[0, 3], [3, 2]]);
const e2 = run(duo, [{ colore: 0, mv: 0, mode: 'homo', pos: 'sotto' }, { colore: 1, mv: 2, mode: 'homo', pos: 'sopra' }]);
// con i soprani accesi la seconda strofa ha tre voci con i bassi: coro senza accompagnamento, bassi sotto
assert.deepStrictEqual(e2.res.sections.map(s => s.order), [[0, 3], [0, 2, 3]]);
assert.deepStrictEqual(e2.res.sections.map(s => [s.red, s.part]), [[true, false], [false, true]]);

// ---- estensione stretta: unisono o incrocio solo se non c'è altro, e detto nelle indicazioni; mai fuori ----
const f = run({ on: [false, false, true, true], ranges: [null, null, null, [43, 60]] }, [{ colore: 0, mv: 2, mode: 'homo', pos: 'sopra' }]);
console.log('stretta', JSON.stringify(f.st));
assert.strictEqual(f.st.out, 0);
if (f.st.uni || f.st.wrongSide) assert.ok(f.res.warnings.some(w => /l'estensione non basta/.test(w.msg)));

// ---- export: solo le voci che cantano ----
const abc = X.toABC(a.arr.song, a.res, {}), abc2 = X.toABC(a.arr.song, a.res, { staves: 2, lyricsFor: 'mel' });
assert.ok(/%%score \[S B\]/.test(abc) && !/\[V:A\]|\[V:T\]/.test(abc) && /C:Armonizzazione a 2 voci/.test(abc));
assert.ok(/%%score \[S B\]/.test(abc2) && /V:S clef=treble name="S\." snm="S\."\n/.test(abc2) && /V:B clef=bass name="B\." snm="B\."\n/.test(abc2));
const xml = X.toMusicXML(a.arr.song, a.res);
assert.strictEqual((xml.match(/<score-part /g) || []).length, 2);
assert.deepStrictEqual(xml.match(/<part id="P\d"/g), ['<part id="P1"', '<part id="P4"']);
assert.ok((xml.match(/<harmony>/g) || []).length > 5, 'le sigle restano sulla prima parte');
const mid = X.toMIDI(a.arr.song, a.res);
assert.strictEqual(mid[11], 3, 'MIDI: traccia del tempo + 2 voci');
// partitura ridotta con la melodia ai tenori nella seconda strofa: S da solo, T e B sullo stesso rigo
const abc3 = X.toABC(e.arr.song, e.res, { staves: 2, lyricsFor: 'mel' });
assert.ok(/%%score \[S \(T B\)\]/.test(abc3), abc3.split('\n').slice(0, 10).join('\n'));
assert.deepStrictEqual(X.staffLayout(e.res, 2), [[0], [2, 3]]);
assert.deepStrictEqual(X.staffLayout(e.res, 4), [[0], [2], [3]]);

// ---- coro completo: niente cambia ----
const g = run(null, [{ colore: 1, mv: 0, mode: 'homo' }]);
assert.deepStrictEqual(g.res.sing, [true, true, true, true]);
assert.strictEqual(g.res.red, false);
assert.ok(/%%score \[S A T B\]/.test(X.toABC(g.arr.song, g.res, {})) && /C:Armonizzazione a 4 voci miste/.test(X.toABC(g.arr.song, g.res, {})));
assert.strictEqual(X.toMIDI(g.arr.song, g.res)[11], 5);
console.log('run12 ok');
