// Battute nell'editor: copia, taglia e incolla per numero di battuta. Il caso da cui nasce: un MIDI con la prima
// strofa su un'altra traccia, quindi le prime battute della melodia vuote, da riempire copiando la strofa dopo.
// Incollare scrive sopra dall'inizio della battuta scelta: la musica dopo non si sposta, accordi e sillabe restano
// sulle loro note; le note che attraversano la stanghetta si dividono in pezzi legati.
const path = require('path');
const assert = require('assert');
for (const f of ['theory', 'harmonize', 'parsers', 'sketch']) require(path.join(__dirname, '../js', f + '.js'));
const S = globalThis.SATB, P = S.parsers, K = S.sketch;

// quattro battute vuote (la prima strofa era su un'altra traccia), poi la seconda strofa con accordi e testo
const ABC = `X:1
T:Strofe
M:4/4
L:1/4
K:G
"G"z4 | "C"z4 | "D"z4 | "G"z4 |
"G"G A B G | "C"c B "Am"A2 | "D"F G A F- | "G"F2 G2 |]
w: se-con-da stro-fa can-ta-ta be-ne fi-ne`;

const doc0 = () => K.fromSong(P.parseABC(ABC));
// sillaba di ogni nota (null se non ne riceve)
function syl(doc, v) {
  const sl = K.lyricSlots(doc.lyrics[v] || ''), out = doc.notes.map(() => null);
  K.bearers(doc).forEach((i, k) => { out[i] = sl[k] ? (sl[k].hold ? '_' : sl[k].skip ? '*' : sl[k].t) : null; });
  return out;
}
// note che suonano (inizio, midi), accordi (inizio, sigla)
const sounding = doc => { const st = K.starts(doc); return doc.notes.map((n, i) => n.p == null ? null : [st[i], n.p]).filter(Boolean); };
const chords = doc => K.chordList(doc).map(c => [c.t, c.sym]);
// le sillabe in ordine, legate al tempo della nota
const sylAt = (doc, v) => { const st = K.starts(doc), s = syl(doc, v); return doc.notes.map((n, i) => s[i] && s[i] !== '*' && s[i] !== '_' ? [st[i], s[i]] : null).filter(Boolean); };

// ---------- la struttura ----------
let d = doc0();
assert.strictEqual(K.lastBar(d), 8);
assert.deepStrictEqual(K.barsSpan(d, 5, 6), { a: 64, e: 96 });

// ---------- copia le battute 5–8, incolla nella 1: le prime battute si riempiono, il resto non si muove ----------
d = doc0();
const before = { snd: sounding(d), ch: chords(d), syl: sylAt(d, 0), tot: K.total(d) };
const clip = K.copyBars(d, 5, 8);
assert.strictEqual(clip.len, 64);
assert.strictEqual(clip.count, 12);
assert.deepStrictEqual(clip.chords.map(c => c.sym), ['G', 'C', 'Am', 'D', 'G']);
assert.strictEqual(clip.lyr[0].length, 12);
assert.deepStrictEqual(sounding(d), before.snd, 'copiare non cambia niente');
let info = K.pasteInfo(d, clip, 1);
assert.deepStrictEqual([info.notes, info.chords, info.syl, info.ext, info.last], [0, 4, 0, false, 4], 'battute vuote: niente da sovrascrivere');
K.pasteBars(d, clip, 1, {});
assert.strictEqual(K.total(d), before.tot, 'la lunghezza non cambia');
const after = sounding(d);
assert.deepStrictEqual(after.filter(x => x[0] >= 64), before.snd, 'la seconda strofa resta dov\'era');
assert.deepStrictEqual(after.filter(x => x[0] < 64), before.snd.map(([t, p]) => [t - 64, p]), 'la prima strofa ha le stesse note');
assert.deepStrictEqual(chords(d), before.ch, 'senza "anche gli accordi" restano quelli di prima');
assert.deepStrictEqual(sylAt(d, 0), before.syl, 'il testo resta sulle sue note; le note nuove non hanno sillabe');
// il Fa legato oltre la stanghetta resta una nota sola (disegnata in due pezzi legati)
const st = K.starts(d), iF = st.indexOf(44);
assert.deepStrictEqual([d.notes[iF].p, d.notes[iF].d], [66, 12], 'Fa legato');
// l'ABC si rilegge uguale
const back = K.fromSong(P.parseABC(K.toABC(d).abc));
assert.deepStrictEqual(sounding(back), after);
assert.deepStrictEqual(sylAt(back, 0), before.syl);

// ---------- con il testo e gli accordi ----------
d = doc0();
K.pasteBars(d, clip, 1, { lyrics: true, chords: true });
const sy = sylAt(d, 0);
assert.deepStrictEqual(sy.filter(x => x[0] < 64).map(x => x[1]), before.syl.map(x => x[1]), 'le sillabe copiate sulle note nuove');
assert.deepStrictEqual(sy.filter(x => x[0] >= 64), before.syl, 'e quelle di prima al loro posto');
assert.deepStrictEqual(chords(d).filter(c => c[0] < 64), before.ch.filter(c => c[0] >= 64).map(([t, s]) => [t - 64, s]), 'gli accordi copiati al posto di quelli di prima');
assert.deepStrictEqual(chords(d).filter(c => c[0] >= 64), before.ch.filter(c => c[0] >= 64));

// ---------- incollare sopra delle note: l'avviso le conta, e la musica dopo non si sposta ----------
d = doc0();
const c2 = K.copyBars(d, 5, 5);
info = K.pasteInfo(d, c2, 7);
assert.deepStrictEqual([info.notes, info.chords, info.syl, info.ext], [4, 1, 4, false], 'batt. 7: quattro note (il Fa legato compreso), un accordo, quattro sillabe');
const pre7 = sounding(d);
const r = K.pasteBars(d, c2, 7, {});
assert.strictEqual(r.lost, 0, 'quattro note al posto di quattro: le sillabe restano tutte');
const snd7 = sounding(d);
assert.deepStrictEqual(snd7.filter(x => x[0] < 96), pre7.filter(x => x[0] < 96));
assert.deepStrictEqual(snd7.filter(x => x[0] >= 96 && x[0] < 112), [[96, 67], [100, 69], [104, 71], [108, 67]]);
// il Fa legato dalla 7 alla 8: resta solo il pezzo nella 8, che ora attacca
assert.deepStrictEqual(snd7.filter(x => x[0] >= 112), [[112, 66], [120, 67]]);
assert.ok(!d.notes[K.starts(d).indexOf(108)].tie, 'la nota prima della 8 non è più legata');
const s7 = sylAt(d, 0);
assert.deepStrictEqual(s7.filter(x => x[0] >= 96).map(x => x[1]), ['ta', 'be', 'ne', 'fi', 'ne'], 'le sillabe di prima sulle note nuove; il Fa che ora attacca non ne ha');
assert.deepStrictEqual(K.fromSong(P.parseABC(K.toABC(d).abc)).notes.length, d.notes.length);

// ---------- incollare oltre la fine: la melodia si allunga ----------
d = doc0();
info = K.pasteInfo(d, clip, 9);
assert.deepStrictEqual([info.notes, info.ext, info.last], [0, true, 12]);
K.pasteBars(d, clip, 9, { lyrics: true });
assert.strictEqual(K.total(d), 192);
assert.strictEqual(K.lastBar(d), 12);
assert.deepStrictEqual(sounding(d).filter(x => x[0] >= 128), before.snd.map(([t, p]) => [t + 64, p]));
assert.strictEqual(sylAt(d, 0).length, 24);

// ---------- tagliare: copia e lascia pause; gli accordi restano, le sillabe del tratto si tolgono ----------
d = doc0();
const cut = K.copyBars(d, 6, 6);
K.clearBars(d, 6, 6);
assert.deepStrictEqual(cut.notes.map(n => n.p), [72, 71, 69]);
assert.deepStrictEqual(sounding(d).filter(x => x[0] >= 80 && x[0] < 96), []);
assert.deepStrictEqual(chords(d), before.ch);
assert.deepStrictEqual(sylAt(d, 0).map(x => x[1]), ['se', 'con', 'da', 'stro', 'ta', 'be', 'ne', 'fi', 'ne']);
assert.deepStrictEqual(sylAt(d, 0).filter(x => x[0] >= 96), before.syl.filter(x => x[0] >= 96), 'il testo dopo resta sulle sue note');
// e rincollando nello stesso posto (con il testo) torna come prima
K.pasteBars(d, cut, 6, { lyrics: true });
assert.deepStrictEqual(sounding(d), before.snd);
assert.deepStrictEqual(sylAt(d, 0), before.syl);

// ---------- nota che attraversa l'inizio del tratto: negli appunti è il pezzo dentro, senza sillaba ----------
d = doc0();
const c8 = K.copyBars(d, 8, 8);
assert.deepStrictEqual(c8.notes.map(n => [n.p, n.d, !!n.tie]), [[66, 8, false], [67, 8, false]]);
assert.deepStrictEqual(c8.lyr[0], ['*', 'ne']);

// ---------- levare e più strofe ----------
const PICK = `X:1
T:Levare
M:3/4
L:1/4
K:F
C | "F"F2 A | "C"G2 E | "F"F3 |]
w: un due tre quat-tro cin-que
w: u-no due tre quat-tro`;
d = K.fromSong(P.parseABC(PICK));
assert.strictEqual(d.pickup, 4);
assert.deepStrictEqual(K.barsSpan(d, 0, 0), { a: 0, e: 4 });
const cp = K.copyBars(d, 0, 1);
assert.strictEqual(cp.len, 16);
assert.strictEqual(cp.lyr.length, 2);
assert.deepStrictEqual(cp.lyr.map(x => x.join(' ')), ['un due tre', 'u- no due']);
K.pasteBars(d, cp, 3, { lyrics: true });
assert.deepStrictEqual(sounding(d).filter(x => x[0] >= 28).map(x => x[1]), [60, 65, 69]);
assert.deepStrictEqual(sylAt(d, 1).map(x => x[1]).join(' '), 'u no due tre quat u no due');

// ---------- il testo: posti sostituiti senza toccare il resto ----------
assert.strictEqual(K.lyrSplice('a b c d', 1, 2, ['x']), 'a x d');
assert.strictEqual(K.lyrSplice('a b\nc d', 2, 0, ['x', 'y']), 'a b\nx y c d');
assert.strictEqual(K.lyrSplice('a b', 4, 0, ['x']), 'a b * * x');
assert.strictEqual(K.lyrSplice('a b', 4, 0, ['*', '*']), 'a b');
assert.strictEqual(K.lyrSplice('glo- ri- a', 1, 1, ['*']), 'glo- * a');
assert.strictEqual(K.lyrSplice('a b c', 1, 2, []), 'a');

console.log('run14 ok');
