// Prova del motore audio senza browser: le quattro tracce si calcolano per intero (niente valori non
// numerici, livello giusto, durata giusta) e il file WAV ha l'intestazione corretta. Esce con 1 se qualcosa non va.
const path = require('path');
const fs = require('fs');
for (const f of ['theory', 'harmonize', 'parsers', 'exporters', 'arrange', 'synth']) require(path.join(__dirname, '../js', f + '.js'));
const S = globalThis.SATB, P = S.parsers, E = S.engine, A = S.arrange, I = S.synthInternals;
let fails = 0;
const fail = (...a) => { fails++; console.log('ERRORE', ...a); };
const app = fs.readFileSync(path.join(__dirname, '../js/app.js'), 'utf8');
const EXAMPLE = eval(app.match(/const EXAMPLE = (`[\s\S]*?`);/)[1]);
const base = P.parseABC(EXAMPLE);
const arr = A.arrange(base, { strofe: [{ colore: 1 }, { colore: 3, mv: 1 }], choices: {}, seed: 0 });
const res = E.harmonize(arr.song, { sections: arr.sections });
const tempo = 96, out = {};
const t0 = Date.now();
const g = I.job(res.voices, tempo, out);
let steps = 0;
while (!g.next().done) steps++;
const ms = Date.now() - t0;
const spu = 60 / tempo / 4;
const expect = Math.ceil((arr.song.end * spu + 1.4) * I.RATE);
if (!out.done || out.len !== expect) fail('lunghezza', out.len, expect);
if (steps < 20) fail('il calcolo non si divide in pezzi', steps);
out.stems.forEach((st, v) => {
  if (!st) { fail('traccia vuota', v); return; }
  let nz = 0;
  for (let i = 0; i < st.length; i += 7) if (st[i] !== 0) nz++;
  if (nz < st.length / 70) fail('traccia quasi muta', v, nz);
  const peak = out.scale[v] * 32767;
  if (!(peak > 0.02 && peak < 2)) fail('livello della traccia', v, peak);
});
// una nota sola: niente NaN, attacco morbido (nessun salto all'inizio), coda che si spegne
const b = new Float32Array(I.RATE);
I.renderNote(b, 0, 69, 0.1, 0.5);
if (b.some(x => !isFinite(x))) fail('valori non numerici');
const n0 = Math.round(0.1 * I.RATE);
if (Math.abs(b[n0 + 1]) > 0.01) fail('attacco brusco', b[n0 + 1]);
if (b.slice(Math.round(0.75 * I.RATE)).some(x => x !== 0)) fail('la nota non finisce');
let pk = 0; for (const x of b) pk = Math.max(pk, Math.abs(x));
if (!(pk > 0.05 && pk < 1)) fail('livello di una nota', pk);
// WAV: intestazione e campioni
const blob = I.wav(Float32Array.from([0, 0.5, -0.5, 2, -2]));
blob.arrayBuffer().then(ab => {
  const d = new DataView(ab), s = (o, n) => String.fromCharCode(...new Uint8Array(ab, o, n));
  if (s(0, 4) !== 'RIFF' || s(8, 4) !== 'WAVE' || s(36, 4) !== 'data') fail('intestazione WAV');
  if (d.getUint32(24, true) !== I.RATE || d.getUint16(34, true) !== 16 || d.getUint32(40, true) !== 10) fail('formato WAV');
  const pcm = [0, 1, 2, 3, 4].map(i => d.getInt16(44 + 2 * i, true));
  if (pcm.join() !== '0,16383,-16383,32767,-32767') fail('campioni WAV', pcm.join());
  console.log('audio: ' + (out.len / I.RATE).toFixed(1) + ' s calcolati in ' + ms + ' ms, ' + steps + ' pezzi');
  console.log(fails ? fails + ' errori' : 'audio ok');
  process.exit(fails ? 1 : 0);
});
