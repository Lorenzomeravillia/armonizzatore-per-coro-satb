// Note forse scritte nell'ottava sbagliata: i salti di più di un'ottava cambiano "livello", il livello che dura
// di più è quello giusto e le note sugli altri livelli sono segnalate, a gruppi, con lo spostamento consigliato.
const path = require('path');
const assert = require('assert');
for (const f of ['theory', 'harmonize', 'parsers', 'exporters', 'arrange']) require(path.join(__dirname, '../js', f + '.js'));
const A = globalThis.SATB.arrange;

const mel = ps => ps.map((m, i) => ({ start: i * 4, dur: 4, midi: m }));
const sus = ps => A.octaveSuspects(mel(ps));

// due note un'ottava sopra in mezzo alla frase
let g = sus([60, 62, 64, 77, 76, 62, 60]);
assert.strictEqual(g.length, 1);
assert.deepStrictEqual([g[0].n, g[0].oct, g[0].start, g[0].end, g[0].from, g[0].to], [2, -1, 12, 20, 64, 77]);

// una nota due ottave sopra
g = sus([60, 62, 64, 89, 62, 60, 59]);
assert.strictEqual(g.length, 1);
assert.deepStrictEqual([g[0].n, g[0].oct], [1, -2]);

// una nota un'ottava sotto
g = sus([72, 71, 69, 55, 67, 69, 72]);
assert.strictEqual(g.length, 1);
assert.deepStrictEqual([g[0].n, g[0].oct], [1, 1]);

// il brano comincia un'ottava sopra: sono le prime note a essere segnalate, non il resto
g = sus([84, 83, 81, 67, 65, 64, 62, 60, 62, 64]);
assert.strictEqual(g.length, 1);
assert.deepStrictEqual([g[0].n, g[0].oct, g[0].start], [3, -1, 0]);

// salti d'ottava veri (12 semitoni) e melodie normali: niente
assert.deepStrictEqual(sus([60, 72, 71, 67, 64, 60]), []);
assert.deepStrictEqual(sus([67, 72, 76, 74, 72, 76, 74, 72, 69, 67, 72]), []);
assert.deepStrictEqual(sus([60, 62]), []);
// pause ignorate
assert.deepStrictEqual(A.octaveSuspects([{ start: 0, dur: 4, midi: 60 }, { start: 4, dur: 4, midi: null }, { start: 8, dur: 4, midi: 62 }, { start: 12, dur: 4, midi: 64 }]), []);

// due gruppi distinti, uno sopra e uno sotto
g = sus([64, 65, 67, 81, 79, 65, 64, 62, 48, 62, 60, 59]);
assert.strictEqual(g.length, 2);
assert.deepStrictEqual(g.map(x => [x.n, x.oct]), [[2, -1], [1, 1]]);

// un tratto di quattro note un'ottava sopra (il caso di un MIDI da registrazione): si riporta giù tutto il tratto,
// non solo le due note che bastano a togliere i salti (la linea resterebbe a zig-zag)
g = sus([65, 67, 68, 84, 80, 82, 85, 65, 64, 65]);
assert.strictEqual(g.length, 1);
assert.deepStrictEqual([g[0].n, g[0].oct, g[0].from, g[0].to], [4, -1, 68, 84]);

// prima metà acuta e seconda grave, con quattro note un'ottava sopra in mezzo: si segnalano solo quelle
const ott = [65, 68, 72, 68, 70, 73, 77, 73, 75, 79, 75, 72, 77, 72, 65, 68, 84, 80, 82, 85, 65, 61, 63, 67, 72, 63, 65];
g = sus(ott);
assert.strictEqual(g.length, 1);
assert.deepStrictEqual([g[0].n, g[0].oct, g[0].start], [4, -1, 64]);

// un'ottava vera vicino a un salto sbagliato: si segnala solo la nota sbagliata
g = sus([60, 72, 71, 69, 86, 72, 71, 67]);
assert.strictEqual(g.length, 1);
assert.deepStrictEqual([g[0].n, g[0].oct, g[0].to], [1, -1, 86]);

console.log('run13 ok');
