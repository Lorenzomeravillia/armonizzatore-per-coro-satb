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
const arr = A.arrange(base, { strofe: [{ colore: 2 }, { colore: 5, mv: 1 }], choices: {}, seed: 0 });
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
// timbri del mixer: note finite, livello vicino a quello della voce, attacco senza scatti
const rms = a => { let q = 0; for (const x of a) q += x * x; return Math.sqrt(q / a.length); };
const ref = new Float32Array(2 * I.RATE);
I.renderNote(ref, 1, 60, 0.1, 0.8);
I.TIMBRES.forEach((name, t) => {
  if (!t) return;
  for (const m of [40, 60, 81]) {
    const bt = new Float32Array(2 * I.RATE);
    I.renderNote(bt, 1, m, 0.1, 0.8, t);
    if (bt.some(x => !isFinite(x))) { fail('timbro con valori non numerici', name, m); continue; }
    if (Math.abs(bt[n0 + 1]) > 0.02) fail('timbro con attacco brusco', name, m, bt[n0 + 1]);
    if (m === 60) { const r = rms(bt) / rms(ref); if (!(r > 0.4 && r < 2.5)) fail('livello del timbro', name, r.toFixed(2)); }
  }
});
// cambia il timbro di una voce sola: le altre tracce non si ricalcolano
const syn = new S.Synth();
const tr1 = syn.ready(res.voices, tempo);
syn.tim = [0, 0, 4, 0];
const t1 = Date.now(), tr2 = syn.ready(res.voices, tempo), ms2 = Date.now() - t1;
if (tr2 === tr1) fail('il timbro nuovo non ricalcola niente');
[0, 1, 3].forEach(v => { if (tr2.stems[v] !== tr1.stems[v]) fail('traccia ricalcolata senza bisogno', v); });
if (tr2.stems[2] === tr1.stems[2] || !tr2.stems[2]) fail('la traccia col timbro nuovo non cambia');
if (tr2.len !== tr1.len) fail('lunghezza diversa col timbro nuovo');
// basi da esportare: livelli giusti, musica a picco 0.9, attacco di metronomo nel posto giusto
const corr = (a, st, off) => { let ab = 0, aa = 0, bb = 0; for (let i = 0; i < st.length; i += 3) { const x = a[off + i], y = st[i]; ab += x * y; aa += x * x; bb += y * y; } return ab / Math.sqrt(aa * bb || 1); };
const lead = 2.5, pre = Math.round(lead * I.RATE);
const solo = syn.mixTrack(res.voices, tempo, [1, 0, 0, 0], [], lead);
if (solo.length !== pre + tr2.len) fail('lunghezza della base', solo.length, pre + tr2.len);
if (solo.slice(0, pre).some(x => x !== 0)) fail('rumore prima della musica');
let pkm = 0; for (let i = pre; i < solo.length; i++) pkm = Math.max(pkm, Math.abs(solo[i]));
if (Math.abs(pkm - 0.9) > 0.01) fail('picco della base', pkm);
if (corr(solo, tr2.stems[0], pre) < 0.99) fail('la base «solo soprani» non è la traccia dei soprani');
const senza = syn.mixTrack(res.voices, tempo, [0, 1, 1, 1], [], lead);
const guida = syn.mixTrack(res.voices, tempo, [0.1, 1, 1, 1], [], lead);
const impara = syn.mixTrack(res.voices, tempo, [1, 0.15, 0.15, 0.15], [], lead);
const cs = corr(senza, tr2.stems[0], pre), cg = corr(guida, tr2.stems[0], pre), ci = corr(impara, tr2.stems[0], pre);
if (!(cs < cg && cg < ci && ci > 0.8)) fail('la voce da studiare non ha il livello giusto', cs.toFixed(2), cg.toFixed(2), ci.toFixed(2));
const clicks = [{ t: 0.25, accent: true }, { t: 1, accent: false }];
const conClic = syn.mixTrack(res.voices, tempo, [0, 1, 1, 1], clicks, lead);
const c0 = Math.round(0.25 * I.RATE);
let pkc = 0; for (let i = c0; i < c0 + 400; i++) pkc = Math.max(pkc, Math.abs(conClic[i]));
if (!(pkc > 0.2 && pkc < 0.6)) fail('clic del metronomo', pkc);
if (conClic.slice(0, c0).some(x => x !== 0)) fail('rumore prima del primo clic');
console.log('timbri: una voce ricalcolata in ' + ms2 + ' ms; voce studiata ' + [cs, cg, ci].map(x => x.toFixed(2)).join(' / '));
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
