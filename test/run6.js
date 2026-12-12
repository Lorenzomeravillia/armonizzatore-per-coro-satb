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
// (le basi senza riverbero: così si confrontano con le tracce; il riverbero si prova più sotto)
S.Synth.FX.rev = 0;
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
// ---------- il suono: coro, legato, vibrato, riverbero, stereo ----------
// altezza con l'autocorrelazione (finestre di 30 ms), in centesimi rispetto a hz0
const f0 = (x, t, hz0) => {
  const i0 = Math.round(t * I.RATE), len = Math.round(0.03 * I.RATE), c = l => { let a = 0, e1 = 0, e2 = 0; for (let i = i0; i < i0 + len; i++) { a += x[i] * x[i + l]; e1 += x[i] * x[i]; e2 += x[i + l] * x[i + l]; } return a / Math.sqrt(e1 * e2 + 1e-20); };
  let bl = 0, best = -2;
  for (let l = Math.floor(I.RATE / (hz0 * 1.25)); l <= Math.ceil(I.RATE / (hz0 * 0.8)); l++) { const v = c(l); if (v > best) { best = v; bl = l; } }
  const y0 = c(bl - 1), y1 = c(bl), y2 = c(bl + 1), d = 0.5 * (y0 - y2) / (y0 - 2 * y1 + y2);
  return 1200 * Math.log2(I.RATE / (bl + d) / hz0);
};
const vibOf = (o, v, m) => {
  const bv = new Float32Array(4 * I.RATE), hz0 = 440 * Math.pow(2, (m - 69) / 12);
  I.renderNote(bv, v, m, 0.1, 3, 0, o);
  const c = []; for (let t = 1.2; t < 2.9; t += 0.01) c.push(f0(bv, t, hz0));
  const mean = c.reduce((a, x) => a + x, 0) / c.length;
  let zc = 0; for (let i = 1; i < c.length; i++) if ((c[i - 1] - mean) * (c[i] - mean) < 0) zc++;
  return { mean, ext: (Math.max(...c) - Math.min(...c)) / 2, hz: zc / 2 / (c.length * 0.01), early: (() => { const e = []; for (let t = 0.12; t < 0.24; t += 0.01) e.push(f0(bv, t, hz0)); return (Math.max(...e) - Math.min(...e)) / 2; })() };
};
// il vibrato fa quello che dice il mixer: profondità e velocità, e arriva dopo l'attacco
const vA = vibOf({ vib: 20, hz: 5.5, coro: false }, 1, 64), vB = vibOf({ vib: 40, hz: 6.5, coro: false }, 2, 57), v0 = vibOf({ vib: 0, coro: false }, 0, 72);
if (!(vA.ext > 15 && vA.ext < 30 && Math.abs(vA.hz - 5.5) < 0.4)) fail('vibrato 20 centesimi a 5,5 Hz', vA.ext.toFixed(1), vA.hz.toFixed(2));
if (!(vB.ext > 33 && vB.ext < 50 && Math.abs(vB.hz - 6.5) < 0.4)) fail('vibrato 40 centesimi a 6,5 Hz', vB.ext.toFixed(1), vB.hz.toFixed(2));
if (!(v0.ext < 6)) fail('senza vibrato la nota oscilla', v0.ext.toFixed(1));
if (!(vA.early < 6)) fail('il vibrato non aspetta dopo l\'attacco', vA.early.toFixed(1));
if ([vA, vB, v0].some(x => Math.abs(x.mean) > 5)) fail('nota stonata', [vA, vB, v0].map(x => x.mean.toFixed(1)).join());
// il coro: intonato in media, diverso dalla voce sola, stesso livello
const vC = vibOf({ vib: 20, hz: 5.5, coro: true }, 1, 64);
if (Math.abs(vC.mean) > 6) fail('coro stonato', vC.mean.toFixed(1));
const lvl = o => { const b2 = new Float32Array(3 * I.RATE); I.renderNote(b2, 1, 64, 0.1, 2, 0, o); return rms(b2.subarray(Math.round(0.5 * I.RATE), Math.round(2 * I.RATE))); };
const lSolo = lvl({ coro: false }), lCoro = lvl({ coro: true });
if (Math.abs(20 * Math.log10(lCoro / lSolo)) > 2) fail('il coro cambia il livello', (20 * Math.log10(lCoro / lSolo)).toFixed(1));
// legato: tra due note diverse il suono non si interrompe; sulla stessa nota si riprende (calo udibile)
const leg = (m2) => {
  const b3 = new Float32Array(2 * I.RATE), gg = I.voice(b3, 1, [{ t0: 0.1, t1: 0.7, midi: 64 }, { t0: 0.7, t1: 1.3, midi: m2 }], { coro: false });
  while (!gg.next().done);
  const w = r0 => rms(b3.subarray(Math.round(r0 * I.RATE), Math.round((r0 + 0.01) * I.RATE)));
  let lo = 1; for (let t = 0.66; t < 0.74; t += 0.005) lo = Math.min(lo, w(t));
  return lo / w(0.5);
};
const dipStep = leg(65), dipSame = leg(64);
if (!(dipStep > 0.6)) fail('legato: il suono si interrompe tra due note', dipStep.toFixed(2));
if (!(dipSame < 0.6 && dipSame > 0.15)) fail('nota ripetuta: niente ripresa', dipSame.toFixed(2));
// le vocali: «a» più aperta (energia tra 600 e 1300 Hz) di «u»
const bandV = vowel => {
  const b4 = new Float32Array(2 * I.RATE); I.renderNote(b4, 2, 50, 0.1, 1.5, 0, { vowel, vib: 0, coro: false });
  const L = 2048, x = b4.subarray(8000, 8000 + L); let e = 0, all = 0;
  for (let k = 1; k < L / 2; k++) { let re = 0, im = 0; for (let i = 0; i < L; i += 2) { const w = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / L), a = 2 * Math.PI * k * i / L; re += x[i] * w * Math.cos(a); im -= x[i] * w * Math.sin(a); } const p = re * re + im * im, f = k * I.RATE / L; all += p; if (f >= 600 && f < 1300) e += p; }
  return e / all;
};
const vU = bandV('u'), vO = bandV('o'), vAa = bandV('a');
if (!(vAa > vO && vO > vU)) fail('vocali u < o < a', vU.toFixed(3), vO.toFixed(3), vAa.toFixed(3));
// regolazioni salvate: valori fuori misura riportati nei limiti
const cf = S.Synth.cleanFx({ rev: 400, room: 7, vib: -3, vibHz: 99, coro: 'sì', vowel: 'x' });
if (cf.rev !== 100 || cf.room !== 1 || cf.vib !== 0 || cf.vibHz !== 7.5 || cf.coro !== true || cf.vowel !== 'o') fail('regolazioni non pulite', JSON.stringify(cf));
// il riverbero: tempi diversi per ambiente, stereo vero (destra e sinistra diverse), nessun valore strano
const t60 = [0, 1, 2].map(room => {
  const imp = new Float32Array(8 * I.RATE); imp[100] = 1;
  const L = new Float32Array(imp.length), R = new Float32Array(imp.length);
  I.plate(room)(imp, 0, imp.length, L, R, 0, 1);
  if (L.some(x => !isFinite(x))) fail('riverbero: valori non numerici', room);
  const e = []; for (let i = 0; i + 800 <= L.length; i += 800) { let q = 0; for (let k = i; k < i + 800; k++) q += L[k] * L[k] + R[k] * R[k]; e.push(q); }
  const sc = []; let acc = 0; for (let i = e.length - 1; i >= 0; i--) { acc += e[i]; sc[i] = acc; }
  const db = sc.map(x => 10 * Math.log10(x / sc[0])), a = db.findIndex(x => x < -5), z = db.findIndex(x => x < -25);
  let lr = 0, ll = 0, rr = 0; for (let i = 0; i < L.length; i++) { lr += L[i] * R[i]; ll += L[i] * L[i]; rr += R[i] * R[i]; }
  if (Math.abs(lr / Math.sqrt(ll * rr)) > 0.2) fail('riverbero: destra e sinistra uguali', room);
  return (z - a) * 0.05 * 3;
});
if (!(t60[0] > 0.7 && t60[0] < 1.4 && t60[1] > 1.4 && t60[1] < 2.4 && t60[2] > 2.4 && t60[2] < 4)) fail('tempi di riverberazione', t60.map(x => x.toFixed(2)).join());
// nel mixer: il riverbero non ricalcola le voci; ne cambia la quantità; le voci stanno nello spazio
const syn3 = new S.Synth();
Object.assign(S.Synth.FX, S.Synth.FX0, { rev: 0 });
const tq = syn3.ready(res.voices, tempo), dry = syn3.mixChannels(tq, 0);
S.Synth.FX.rev = 60;
const tq2 = syn3.ready(res.voices, tempo), wetM = syn3.mixChannels(tq2, 0);
if (tq2 !== tq) fail('il riverbero ricalcola le voci');
if (dry.length !== 2 || wetM[0].length <= dry[0].length) fail('stereo e coda del riverbero', dry.length, wetM[0].length, dry[0].length);
const rd = rms(wetM[0].map((x, i) => x - (dry[0][i] || 0))) / rms(dry[0]);
if (!(rd > 0.35 && rd < 0.9)) fail('quantità di riverbero al 60%', rd.toFixed(2));
// soprani più a sinistra, contralti più a destra
syn3.solo = 0; const sL = syn3.mixChannels(tq2, 0); syn3.solo = 1; const aL = syn3.mixChannels(tq2, 0); syn3.solo = -1;
if (!(rms(sL[0]) > 1.4 * rms(sL[1]) && rms(aL[1]) > 1.4 * rms(aL[0]))) fail('voci nello spazio', (rms(sL[0]) / rms(sL[1])).toFixed(2), (rms(aL[1]) / rms(aL[0])).toFixed(2));
// ripartire a metà: il riverbero è già pieno (le note di prima suonano ancora nella coda)
const half = Math.round(res.voices[0][res.voices[0].length - 1].start / 2), mid = syn3.mixChannels(tq2, half), s0 = Math.round(half * tq2.spu * I.RATE);
const fullL = wetM[0].subarray(s0, s0 + 4000), midL = mid[0].subarray(0, 4000);
if (rms(fullL.map((x, i) => x - midL[i])) > 0.05 * rms(fullL)) fail('ripartendo a metà il riverbero riparte da zero');
// vibrato e coro ricalcolano le voci che cantano «Voce», non gli strumenti
syn3.tim = [0, 0, 0, 1];
const tv1 = syn3.ready(res.voices, tempo);
S.Synth.FX.coro = false;
const tv2 = syn3.ready(res.voices, tempo);
if (tv2.stems[3] !== tv1.stems[3] || tv2.stems[0] === tv1.stems[0]) fail('coro: ricalcolo sbagliato');
// la base mono col riverbero: un po' di coda dopo la musica, picco a 0.9
S.Synth.FX.rev = 40;
const bR = syn3.mixTrack(res.voices, tempo, [1, 1, 1, 1], [], 0);
let pkR = 0; for (const x of bR) pkR = Math.max(pkR, Math.abs(x));
if (!(bR.length > tv2.len) || Math.abs(pkR - 0.9) > 0.01) fail('base con il riverbero', bR.length, tv2.len, pkR);
Object.assign(S.Synth.FX, S.Synth.FX0);
console.log('suono: vibrato ±' + vA.ext.toFixed(0) + ' c a ' + vA.hz.toFixed(1) + ' Hz, ±' + vB.ext.toFixed(0) + ' c a ' + vB.hz.toFixed(1) + ' Hz; legato ' + dipStep.toFixed(2) + ', ripresa ' + dipSame.toFixed(2) + '; riverbero ' + t60.map(x => x.toFixed(1)).join('/') + ' s');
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
// la i o la u tonica dei monosillabi resta vocale (mio, Dio, io, lui, due); più, suoi, fiore hanno la semivocale
[[['mio'], 'm i o'], [['Dio'], 'd i o'], [['io'], 'i o'], [['lui'], 'l u i'], [['due'], 'd u e'], [['più'], 'p j u'], [['suoi'], 's w o i'], [['fio', 're'], 'f j o | r e']]
  .forEach(([w, want]) => { const got = ph(w, 'it'); if (got !== want) fail('iato e dittonghi', w.join('-'), got, '≠', want); });
// r, doppie e gn: due sillabe da mezzo secondo (tenori), misurate sul suono
const two = (a, b) => {
  const evs2 = [{ start: 4, dur: 4, midi: 57, lyric: { text: a, syl: 'begin' } }, { start: 8, dur: 4, midi: 57, lyric: { text: b, syl: 'end' } }];
  const bf = new Float32Array(2 * I.RATE), g = G.render(bf, 2, evs2, 0.125, 'it', { vib: 0, coro: false });
  while (!g.next().done);
  const e = []; for (let j = 0; j + 32 <= bf.length; j += 32) { let q = 0; for (let i = j; i < j + 32; i++) q += bf[i] * bf[i]; e.push(10 * Math.log10(q / 32 + 1e-20)); }
  return { e, pl: G._plan(2, evs2, 0.125, 'it') };
};
// valli di almeno 12 dB e 8 ms tra 0.62 e 1.15 s (i battiti della r, le chiusure)
const valleys = ({ e }) => { const a = 310, z = 575, ref = Math.max(...e.slice(a, z)); let n = 0, run = 0; for (let j = a; j <= z; j++) { if (j < z && ref - e[j] >= 12) run++; else { if (run >= 4) n++; run = 0; } } return n; };
const silence = ({ e }) => { const a = 300, z = 600, ref = Math.max(...e.slice(a, z)); let best = 0, run = 0; for (let j = a; j < z; j++) { if (e[j] < ref - 30) best = Math.max(best, ++run); else run = 0; } return best * 2; };
const taps = ({ pl }) => pl.segs.filter(s => s.tg.av === 0.02).length;
const vPart = valleys(two('par', 'tì')), vPat = valleys(two('pa', 'tì'));
if (!(vPart >= vPat + 2)) fail('canto: la r di «partì» non si sente', vPart, vPat);
const tTerra = taps(two('ter', 'ra')), tTera = taps(two('te', 'ra')), tAmor = taps(two('a', 'mor'));
if (tTerra !== 3 || tTera !== 1 || tAmor !== 2) fail('canto: battiti della r (terra, tera, amor)', tTerra, tTera, tAmor);
const gNote = silence(two('no', 'te')), gNotte = silence(two('not', 'te'));
if (!(gNotte >= 4 * gNote && gNotte >= 100)) fail('canto: doppia t poco marcata', gNote, gNotte);
const gn = two('o', 'gna').pl, jSeg = gn.segs.find(s => s.tg.lp === 1400), glide = jSeg && gn.segs.find(s => Math.abs(s.t0 - jSeg.t1) < 1e-9);
if (!gn.syls[1].gem || !jSeg || jSeg.t1 - jSeg.t0 < 0.1 || !glide || glide.tg.F[1] < 2000) fail('canto: gn corta o senza uscita verso la i', jSeg && (jSeg.t1 - jSeg.t0).toFixed(3));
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
console.log('canto: ' + sSteps + ' pezzi; vocale ' + vow.toFixed(1) + ' dB, s ' + (sCons - vow).toFixed(1) + ' dB; i/u acuti ' + (iHi / uHi).toFixed(0) + '×, a/u apertura ' + (aMid / uMid).toFixed(1) + '×; r: partì ' + vPart + ' valli, patì ' + vPat + '; t doppia ' + gNotte + ' ms, scempia ' + gNote + ' ms');
// WAV: intestazione e campioni
const blob = I.wav(Float32Array.from([0, 0.5, -0.5, 2, -2]));
blob.arrayBuffer().then(ab => {
  const d = new DataView(ab), s = (o, n) => String.fromCharCode(...new Uint8Array(ab, o, n));
  if (s(0, 4) !== 'RIFF' || s(8, 4) !== 'WAVE' || s(36, 4) !== 'data') fail('intestazione WAV');
  if (d.getUint32(24, true) !== I.RATE || d.getUint16(34, true) !== 16 || d.getUint32(40, true) !== 10) fail('formato WAV');
  const pcm = [0, 1, 2, 3, 4].map(i => d.getInt16(44 + 2 * i, true));
  if (pcm.join() !== '0,16383,-16383,32767,-32767') fail('campioni WAV', pcm.join());
  return I.wav([Float32Array.from([0.5, 0]), Float32Array.from([-0.5, 0.25])]).arrayBuffer();
}).then(ab => {
  const d = new DataView(ab);
  if (d.getUint16(22, true) !== 2 || d.getUint32(28, true) !== I.RATE * 4 || d.getUint32(40, true) !== 8) fail('WAV stereo: formato');
  const pcm = [0, 1, 2, 3].map(i => d.getInt16(44 + 2 * i, true));
  if (pcm.join() !== '16383,-16383,0,8191') fail('WAV stereo: campioni alternati', pcm.join());
  console.log('audio: ' + (out.len / I.RATE).toFixed(1) + ' s calcolati in ' + ms + ' ms, ' + steps + ' pezzi');
  console.log(fails ? fails + ' errori' : 'audio ok');
  process.exit(fails ? 1 : 0);
});
