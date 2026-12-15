// ritornelli: js/ritornelli.js srotola |: :| :: e i finali [1 [2 (brani inventati)
const path = require('path'), assert = require('assert');
for (const f of ['theory', 'parsers', 'ritornelli']) require(path.join(__dirname, '../js', f + '.js'));
const S = globalThis.SATB;
const vt = (abc, id) => { let cur = null, body = false; const out = []; for (const l of abc.split('\n')) { const m = /^\s*\[?V:\s*([^\]\s]+)/.exec(l); if (!body) { if (/^K:/.test(l.trim())) body = true; if (!m || m[1] === id) out.push(l); continue; } if (m) cur = m[1]; if (cur === null || cur === id) out.push(l); } return out.join('\n'); };
function ex(abc) {
  const head = abc.split(/^K:.*$/m)[0] + /^K:.*$/m.exec(abc)[0];
  const s0 = S.parsers.parseABC(abc.includes('V:') ? vt(abc, /^V:\s*(\S+)/m.exec(abc)[1]) : abc);
  return S.ritornelli.expand(abc, { full: s0.meter.num * 16 / s0.meter.den, barLen: t => S.parsers.parseABC(head + '\n' + t).end });
}
const notes = (abc, id) => S.parsers.parseABC(id ? vt(abc, id) : abc, { tieSlots: true }).melody.map(e => (e.midi == null ? 'z' : e.midi) + '/' + e.dur).join(' ');
const H = 'X:1\nT:Prova\nM:2/4\nL:1/8\nK:C\n';
const same = (a, b, what) => { assert.strictEqual(notes(ex(a).abc), notes(b), what); };

// 1. anacrusi, ritornello con 1° e 2° finale (il 1° di due battute), poi seconda parte con lo stesso schema
same(H + 'G | "C"c2 d2 | e4 |1 d2 c2 | B4 :|2 c4 || "F"f2 f2 |: g4 |1 a4 :|2 b4 |]',
     H + 'G | c2 d2 | e4 | d2 c2 | B4 | c2 d2 | e4 | c4 | f2 f2 | g4 | a4 | g4 | b4 |]', 'anacrusi e finali');
// 2. :| senza |: torna all'inizio dopo l'anacrusi
same(H + 'G | c4 | d4 :| e4 |]', H + 'G | c4 | d4 | c4 | d4 | e4 |]', ':| senza |:');
// 3. :: chiude un ritornello e ne apre un altro
same(H + '|: c4 | d4 :: e4 | f4 :| g4 |]', H + 'c4 | d4 | c4 | d4 | e4 | f4 | e4 | f4 | g4 |]', '::');
// 4. finale scritto [1 dopo la stanghetta, e [1,2 / [3
same(H + '|: c4 |[1 d4 :|[2 e4 |]', H + 'c4 | d4 | c4 | e4 |]', '|[1');
same(H + '|: c4 [1,2 d4 :| [3 e4 |]', H + 'c4 | d4 | c4 | d4 | c4 | e4 |]', '[1,2 [3');
// 5. più voci restano allineate; le parole della seconda volta dalla seconda riga w:
const multi = 'X:1\nT:Voci\nM:2/4\nL:1/8\nK:G\nV:S name="S"\nV:B clef=bass name="B"\n[V:S] |: "G"G2 A2 | B4 :|\nw: la la lu\nw: bo bo be\n[V:B] |: G,4 | D,4 :|\n';
const r = ex(multi);
assert.strictEqual(notes(r.abc, 'S'), notes(H + 'G2 A2 | B4 | G2 A2 | B4 |'), 'soprano');
assert.strictEqual(notes(r.abc, 'B'), notes(H + 'G,4 | D,4 | G,4 | D,4 |'), 'basso');
assert.deepStrictEqual(S.parsers.parseABC(vt(r.abc, 'S'), { tieSlots: true }).melody.map(e => e.lyric && e.lyric.text), ['la', 'la', 'lu', 'bo', 'bo', 'be'], 'parole');
assert.ok(/"G"G2/.test(r.abc), 'la sigla resta attaccata alla sua battuta');
assert.deepStrictEqual(r.map, [0, 1, 0, 1], 'corrispondenza con le battute scritte');
// 6. i pezzi segnati sulle battute scritte si ripetono
const pz = ex('X:1\nT:P\nM:2/4\nL:1/8\nK:C\n% pezzi: Strofa = 1-2; Fine = 3-3\n|: c4 | d4 :| e4 |]\n');
assert.ok(/% pezzi: Strofa = 1-2; Strofa = 3-4; Fine = 5-5/.test(pz.abc), pz.abc);
// 7. senza ritornelli il testo non cambia; D.C. e Fine si segnalano
const plain = H + 'c4 | d4 | e4 |]';
assert.strictEqual(ex(plain).abc, plain); assert.strictEqual(ex(plain).changed, false);
assert.strictEqual(ex(H + '|: c4 :|').warn.length, 0);
assert.ok(ex(H + 'c4 | d4 !D.C.! |]').warn.length === 1 && ex(H + 'c4 | "^Fine"d4 |]').warn.length === 1, 'D.C. / Fine');
console.log('ritornelli ok');
// 8. armonizzatore: solo i finali, e ogni riga w: resta una strofa
const strofe = 'X:1\nT:S\nM:2/4\nL:1/8\nK:C\n|: c2 d2 | e4 :| f4 |]\nw: a b c d\nw: e f g h\n';
assert.strictEqual(S.ritornelli.expand(strofe, { soloFinali: true }).changed, false, 'senza finali non si tocca');
const fin = 'X:1\nT:S\nM:2/4\nL:1/8\nK:C\n|: c2 d2 |1 e4 :|2 f4 |]\nw: la la lu fi\nw: mo mo ma\n';
const rf = S.ritornelli.expand(fin, { soloFinali: true, strofe: true });
assert.strictEqual(notes(rf.abc), notes(H + 'c2 d2 | e4 | c2 d2 | f4 |'), 'finali per l\'armonizzatore');
assert.strictEqual((rf.abc.match(/^w:/mg) || []).length, 2, 'due strofe restano due righe w:');
console.log('ritornelli armonizzatore ok');
