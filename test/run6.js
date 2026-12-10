// Prova del motore audio senza browser: le quattro tracce si calcolano per intero (niente valori non
// numerici, livello giusto, durata giusta) e il file WAV ha l'intestazione corretta. Esce con 1 se qualcosa non va.
const path = require('path');
const fs = require('fs');
for (const f of ['theory', 'harmonize', 'parsers', 'exporters', 'arrange', 'synth', 'sing']) require(path.join(__dirname, '../js', f + '.js'));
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
// ---------- il canto con le parole ----------
const G = S.sing;
const ph = (w, lang) => G.word(w, lang).map(p => p.join(' ')).join(' | ');
[[['cia', 'o'], 'tS a | o'], [['fi', 'glio'], 'f i | L o'], [['scien', 'za'], 'S e n | ts a'], [['chie', 'sa'], 'k j e | z a'],
 [['guer', 'ra'], 'g w e r | r a'], [['ac', 'qua'], 'a k | k w a'], [['a', 'mo', 're'], 'a | m o | r e'], [['o', 'gni'], 'o | J i'],
 [['gio', 'ia'], 'dZ o | j a'], [['spe', 'ran', 'za'], 's p e | r a n | ts a'], [['mor', 'rò'], 'm o r | r O'], [['pe', 'sce'], 'p e | S e'],
 [['sve', 'glia', 'ta'], 'z v e | L a | t a'], [['Mm'], 'm m'], [['sù in'], 's u i n']]
  .forEach(([w, want]) => { const got = ph(w, 'it'); if (got !== want) fail('pronuncia italiana', w.join('-'), got, '≠', want); });
[[['a', 'ma', 'zing'], '@ | m eI | z I N'], [['grace'], 'g R eI s'], [['night'], 'n aI t'], [['make'], 'm eI k'], [['ship'], 'S I p'],
 [['thing'], 'T I N'], [['phone'], 'f oU n'], [['knee'], 'n i'], [['write'], 'R aI t'], [['shining'], 'S aI n I N'], [['sing', 'ing'], 's I N | I N'],
 [['beau', 'ti', 'ful'], 'b j u | t I | f U l'], [['through'], 'T R u'], [['cat'], 'k { t']]
  .forEach(([w, want]) => { const got = ph(w, 'en'); if (got !== want) fail('pronuncia inglese', w.join('-'), got, '≠', want); });
if (G.detect(base.melody.filter(n => n.lyric).map(n => n.lyric.text)) !== 'en') fail('Amazing Grace non risulta in inglese');
if (G.detect(['U', 'na', 'mat', 'ti', 'na', 'mi', 'son', 'sve', 'glia', 'to', 'o', 'bel', 'la', 'ciao', 'par', 'ti', 'gia', 'no', 'por', 'ta', 'mi', 'via']) !== 'it') fail('Bella ciao non risulta in italiano');
// una nota per sillaba, poi un melisma: le note senza testo continuano la vocale
const evs = [{ start: 4, dur: 8, midi: 60, lyric: { text: 'sa', syl: 'begin' } }, { start: 12, dur: 8, midi: 62, lyric: { text: 'la', syl: 'end' } },
  { start: 20, dur: 4, midi: 64, lyric: null, melisma: true }, { start: 24, dur: 8, midi: null }, { start: 32, dur: 8, midi: 60, lyric: { text: 'ti', syl: 'single' } }];
const spuS = 0.1, pl = G._plan(2, evs, spuS, 'it');
if (pl.syls.length !== 3 || pl.syls[1].notes.length !== 2) fail('sillabe e melismi', pl.syls.length, pl.syls[1] && pl.syls[1].notes.length);
const sb = new Float32Array(5 * I.RATE), gs = G.render(sb, 2, evs, spuS, 'it');
let sSteps = 0; while (!gs.next().done) sSteps++;
const dB = (a, z) => { let q = 0; const i0 = Math.round(a * I.RATE), i1 = Math.round(z * I.RATE); for (let i = i0; i < i1; i++) q += sb[i] * sb[i]; return 10 * Math.log10(q / (i1 - i0) + 1e-20); };
if (sb.some(x => !isFinite(x))) fail('canto: valori non numerici');
const vow = dB(0.45, 0.75), sCons = dB(0.33, 0.39), before = dB(0, 0.3), after = dB(2.6, 3.1);
// la vocale al livello del timbro «Voce» (~ -29 dB), la s prima del tempo e più piana, silenzio prima e nella pausa
if (Math.abs(vow + 29.1) > 1.5) fail('canto: livello della vocale', vow.toFixed(1));
if (!(sCons < vow - 3 && sCons > vow - 16)) fail('canto: livello della s', (sCons - vow).toFixed(1));
if (before > -100 || after > -60) fail('canto: rumore fuori dalle note', before.toFixed(0), after.toFixed(0));
if (pl.syls[0].ant <= 0.04) fail('canto: la consonante non anticipa il tempo', pl.syls[0].ant);
// vocali diverse, spettri diversi: «i» ha molte più frequenze acute di «u», «a» più energia sopra i 600 Hz
const band = (txt, lo, hi) => {
  const b = new Float32Array(2 * I.RATE), g = G.render(b, 2, [{ start: 0, dur: 16, midi: 55, lyric: { text: txt, syl: 'single' } }], 0.1, 'it');
  while (!g.next().done);
  const L = 2048, x = b.subarray(8000, 8000 + L);
  let e = 0, all = 0;
  for (let k = 1; k < L / 2; k++) {
    let re = 0, im = 0;
    for (let i = 0; i < L; i += 2) { const w = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / L), a = 2 * Math.PI * k * i / L; re += x[i] * w * Math.cos(a); im -= x[i] * w * Math.sin(a); }
    const p = re * re + im * im, f = k * I.RATE / L; all += p; if (f >= lo && f < hi) e += p;
  }
  return e / all;
};
const iHi = band('i', 1800, 3500), uHi = band('u', 1800, 3500), aMid = band('a', 550, 1100), uMid = band('u', 550, 1100);
if (!(iHi > 4 * uHi)) fail('canto: «i» non più chiara di «u»', iHi.toFixed(3), uHi.toFixed(3));
if (!(aMid > 2 * uMid)) fail('canto: «a» non più aperta di «u»', aMid.toFixed(3), uMid.toFixed(3));
// nel motore: «Parole» per i soprani, il resto non si ricalcola; cambiare lingua ricalcola solo chi canta
const syn2 = new S.Synth();
syn2.tim = [6, 0, 0, 0];
const ts1 = syn2.ready(res.voices, tempo);
if (ts1.lang !== 'en' || !ts1.stems[0]) fail('canto nel motore', ts1.lang);
syn2.lang = 'it';
const ts2 = syn2.ready(res.voices, tempo);
if (ts2 === ts1 || ts2.stems[0] === ts1.stems[0] || [1, 2, 3].some(v => ts2.stems[v] !== ts1.stems[v])) fail('cambio di lingua: ricalcolo sbagliato');
syn2.tim = [6, 0, 0, 1];
const ts3 = syn2.ready(res.voices, tempo);
if (ts3.stems[0] !== ts2.stems[0]) fail('la voce che canta si ricalcola senza bisogno');
const corrS = (a, b) => { let ab = 0, aa = 0, bb = 0; for (let i = 0; i < a.length; i += 5) { ab += a[i] * b[i]; aa += a[i] * a[i]; bb += b[i] * b[i]; } return ab / Math.sqrt(aa * bb || 1); };
if (corrS(ts1.stems[0], ts2.stems[0]) > 0.9) fail('italiano e inglese suonano uguali');
console.log('canto: ' + sSteps + ' pezzi; vocale ' + vow.toFixed(1) + ' dB, s ' + (sCons - vow).toFixed(1) + ' dB; i/u acuti ' + (iHi / uHi).toFixed(0) + '×, a/u apertura ' + (aMid / uMid).toFixed(1) + '×');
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
