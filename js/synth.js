/* Sintetizzatore corale: una voce "uh" per parte, volume e solo per ciascuna.
   Il suono non si genera mentre suona: le quattro voci si calcolano prima (in JavaScript, a pezzi, senza
   bloccare la pagina) e il brano suona come un file audio WAV nel lettore audio del browser (<audio>).
   Sul telefono e nelle app (schermata Home, app che aprono la pagina) il lettore audio è molto più solido
   dell'audio generato al momento: suona anche con l'interruttore del silenzioso, riparte dopo essere
   passati a un'altra app, non gracchia sui telefoni lenti. Il mixer rimescola le voci già pronte. */
(function (S) {
  'use strict';
  const RATE = 16000;          // basta per una voce "uh": sopra i 4 kHz il timbro non ha quasi nulla
  const GAIN = 2.8;            // livello di uscita (con un limite contro la saturazione)
  const FORMANTS = [[650, 1100], [600, 1000], [450, 850], [400, 800]];
  const REL = 0.12, TAIL = 1.4;

  // ---------- filtri e oscillatori ----------
  function biquad(type, f, q) {
    const w = 2 * Math.PI * f / RATE, cs = Math.cos(w), al = Math.sin(w) / (2 * q);
    let b0, b1, b2;
    if (type === 'bp') { b0 = al; b1 = 0; b2 = -al; } else { b0 = (1 - cs) / 2; b1 = 1 - cs; b2 = (1 - cs) / 2; }
    const a0 = 1 + al;
    return [b0 / a0, b1 / a0, b2 / a0, -2 * cs / a0, (1 - al) / a0];
  }
  // dente di sega con le correzioni polyBLEP: niente fischi di aliasing sulle note acute
  function blep(t, dt) {
    if (t < dt) { t /= dt; return t + t - t * t - 1; }
    if (t > 1 - dt) { t = (t - 1) / dt; return t * t + t + t + 1; }
    return 0;
  }

  // una nota nella traccia della voce v: due denti di sega appena scordati, vibrato che arriva piano,
  // due formanti della vocale e un passa-basso (Q come il Q=0.5 dB del passa-basso del browser), inviluppo con attacco morbido e coda breve
  function renderNote(buf, v, midi, t, dur, tim) {
    if (tim && tim !== SING) { renderInst(buf, tim, midi, t, dur); return; }
    const f = 440 * Math.pow(2, (midi - 69) / 12);
    const n0 = Math.max(0, Math.round(t * RATE));
    const nDur = Math.max(1, Math.round(dur * RATE)), nRel = Math.round(REL * RATE);
    const nEnd = Math.min(buf.length, n0 + nDur + nRel);
    const [fa, fb] = FORMANTS[v];
    const [a0, a1, a2, a3, a4] = biquad('bp', fa, 4), [b0, b1, b2, b3, b4] = biquad('bp', fb, 6), [c0, c1, c2, c3, c4] = biquad('lp', 900, 1.06);
    let ax1 = 0, ax2 = 0, ay1 = 0, ay2 = 0, bx1 = 0, bx2 = 0, by1 = 0, by2 = 0, cx1 = 0, cx2 = 0, cy1 = 0, cy2 = 0;
    const dt1 = f / RATE, dt2 = f * Math.pow(2, 7 / 1200) / RATE;
    let p1 = 0, p2 = 0.37;
    const lw = 2 * Math.PI * (5 + v * 0.2) / RATE, lc = Math.cos(lw), ls = Math.sin(lw);
    let vc = 1, vs = 0;                                        // vibrato: seno calcolato per rotazione
    const vibUp = Math.max(1, Math.min(0.5, dur * 0.6) * RATE), vibMax = 9 * 0.000578; // fino a 9 centesimi
    const peak = 0.22, att = Math.max(1, Math.round(Math.min(0.07, dur / 3) * RATE));
    const dk = Math.exp(-1 / (0.2 * RATE));
    let dec = 1, env = 0, relFrom = 0;
    for (let i = 0, n = n0; n < nEnd; i++, n++) {
      if (i < att) env = peak * i / att;
      else if (i < nDur) { dec *= dk; env = peak * (0.8 + 0.2 * dec); relFrom = env; }
      else env = relFrom * (1 - (i - nDur) / nRel);
      const nc = vc * lc - vs * ls; vs = vs * lc + vc * ls; vc = nc;
      const vib = 1 + vs * vibMax * (i < vibUp ? i / vibUp : 1);
      const d1 = dt1 * vib, d2 = dt2 * vib;
      p1 += d1; if (p1 >= 1) p1 -= 1;
      p2 += d2; if (p2 >= 1) p2 -= 1;
      const x = 0.5 * ((2 * p1 - 1 - blep(p1, d1)) + (2 * p2 - 1 - blep(p2, d2)));
      const ya = a0 * x + a1 * ax1 + a2 * ax2 - a3 * ay1 - a4 * ay2; ax2 = ax1; ax1 = x; ay2 = ay1; ay1 = ya;
      const yb = b0 * x + b1 * bx1 + b2 * bx2 - b3 * by1 - b4 * by2; bx2 = bx1; bx1 = x; by2 = by1; by1 = yb;
      const yc = c0 * x + c1 * cx1 + c2 * cx2 - c3 * cy1 - c4 * cy2; cx2 = cx1; cx1 = x; cy2 = cy1; cy1 = yc;
      buf[n] += env * (1.2 * ya + 0.7 * yb + 0.25 * yc);
    }
  }

  // ---------- altri timbri ----------
  // Non vogliono imitare gli strumenti: servono a distinguere le voci a orecchio (per esempio la propria parte
  // con un timbro diverso dalle altre). Ognuno è una forma d'onda (le armoniche) letta a velocità variabile,
  // con il suo inviluppo; il pianoforte passa da un suono brillante a uno scuro mentre si spegne.
  // I livelli (peak) danno a ogni timbro più o meno la stessa energia della voce "uh".
  // «Parole» non è uno strumento: è la voce che canta il testo (sing.js)
  const TIMBRES = ['Voce', 'Organo', 'Flauto', 'Clarinetto', 'Archi', 'Pianoforte', 'Parole'], SING = 6;
  const tabCache = new Map();
  function waveTable(amps) {
    const N = 1024, t = new Float32Array(N + 1);
    let pk = 0;
    for (let i = 0; i < N; i++) {
      let x = 0;
      for (let k = 0; k < amps.length; k++) if (amps[k]) x += amps[k] * Math.sin(2 * Math.PI * (k + 1) * i / N);
      t[i] = x; if (Math.abs(x) > pk) pk = Math.abs(x);
    }
    for (let i = 0; i < N; i++) t[i] /= pk || 1;
    t[N] = t[0];
    return t;
  }
  // armoniche fino a 7 kHz (oltre, con 16000 campioni al secondo, tornerebbero indietro come fischi)
  function harmonics(f, fn) {
    const a = [];
    for (let k = 1; k * f < 7000 && k <= 24; k++) a.push(fn(k));
    return a;
  }
  function timbreSpec(tim, f) {
    switch (tim) {
      case 1: return { amps: harmonics(f, k => [1, 0.6, 0.3, 0.25, 0, 0.12, 0, 0.08][k - 1] || 0), att: 0.012, rel: 0.05, peak: 0.07 };
      case 2: return { amps: harmonics(f, k => [1, 0.16, 0.05, 0.02][k - 1] || 0), att: 0.07, rel: 0.1, vib: [5, 7, 0.2], noise: 0.05, peak: 0.065 };
      case 3: return { amps: harmonics(f, k => (k % 2 ? 1 : 0.06) / k * Math.exp(-(k - 1) * f / 3200)), att: 0.03, rel: 0.07, vib: [4.5, 3, 0.3], peak: 0.047 };
      case 4: return { amps: harmonics(f, k => Math.exp(-(k - 1) * f / 2600) / k), att: 0.14, rel: 0.2, vib: [5.5, 11, 0.15], peak: 0.064 };
      default: return { amps: harmonics(f, k => [1, 0.5, 0.3, 0.18, 0.1, 0.06][k - 1] || 0), amps2: harmonics(f, k => [1, 0.22, 0.06][k - 1] || 0), att: 0.004, rel: 0.12, decay: Math.min(1.6, Math.max(0.45, 0.9 * Math.sqrt(262 / f))), peak: 0.11 };
    }
  }
  function tableFor(tim, midi, which) {
    const key = tim + ':' + midi + ':' + which;
    let t = tabCache.get(key);
    if (!t) {
      const sp = timbreSpec(tim, 440 * Math.pow(2, (midi - 69) / 12));
      t = waveTable(which && sp.amps2 ? sp.amps2 : sp.amps);
      tabCache.set(key, t);
    }
    return t;
  }
  function renderInst(buf, tim, midi, t, dur) {
    const f = 440 * Math.pow(2, (midi - 69) / 12), sp = timbreSpec(tim, f);
    const A = tableFor(tim, midi, 0), B = sp.amps2 ? tableFor(tim, midi, 1) : null;
    const n0 = Math.max(0, Math.round(t * RATE));
    const nDur = Math.max(1, Math.round(dur * RATE)), nRel = Math.round(sp.rel * RATE);
    const nEnd = Math.min(buf.length, n0 + nDur + nRel);
    const att = Math.max(1, Math.round(Math.min(sp.att, dur / 3) * RATE));
    const dt = f / RATE * 1024;
    const vib = sp.vib, vw = vib ? 2 * Math.PI * vib[0] / RATE : 0, vd = vib ? vib[1] * 0.000578 : 0, vUp = vib ? Math.max(1, vib[2] * RATE) : 1;
    const dk = Math.exp(-1 / ((sp.decay || 0.25) * RATE)), bk = Math.exp(-1 / (0.22 * RATE));
    let ph = 0, env = 0, dec = 1, bright = 1, relFrom = 0, nz = 0, seed = (midi * 7919 + n0) | 0;
    for (let i = 0, n = n0; n < nEnd; i++, n++) {
      if (i < att) env = i / att;
      else if (i < nDur) { dec *= dk; env = sp.decay ? dec : 0.85 + 0.15 * dec; relFrom = env; }
      else env = relFrom * (1 - (i - nDur) / nRel);
      const step = vib && i > vUp * 0.5 ? dt * (1 + vd * Math.sin(vw * i) * Math.min(1, (i - vUp * 0.5) / vUp)) : dt;
      ph += step; if (ph >= 1024) ph -= 1024;
      const j = ph | 0, fr = ph - j;
      let x = A[j] + (A[j + 1] - A[j]) * fr;
      if (B) { bright *= bk; x = bright * x + (1 - bright) * (B[j] + (B[j + 1] - B[j]) * fr); }
      if (sp.noise) { seed = (seed * 1103515245 + 12345) | 0; nz += 0.18 * (((seed >>> 8) & 0xffff) / 32768 - 1 - nz); x += sp.noise * 6 * nz * env; }
      buf[n] += sp.peak * env * x;
    }
  }

  // riverbero leggero (Freeverb: otto filtri a pettine in parallelo e quattro passa-tutto in serie),
  // con lo stato conservato, così si calcola a pezzi
  function reverb() {
    const sc = RATE / 44100;
    const cb = [1116, 1188, 1277, 1356, 1422, 1491, 1557, 1617].map(n => new Float32Array(Math.round(n * sc)));
    const ab = [556, 441, 341, 225].map(n => new Float32Array(Math.round(n * sc)));
    const ci = new Int32Array(8), cs = new Float64Array(8), ai = new Int32Array(4);
    const fb = 0.8, damp = 0.3, WET = 0.5;
    return function (buf, from, to) {
      for (let n = from; n < to; n++) {
        const x = buf[n] * 0.015;
        let out = 0;
        for (let k = 0; k < 8; k++) {
          const b = cb[k], i = ci[k], y = b[i];
          cs[k] = y * (1 - damp) + cs[k] * damp;
          b[i] = x + cs[k] * fb;
          ci[k] = i + 1 === b.length ? 0 : i + 1;
          out += y;
        }
        for (let k = 0; k < 4; k++) {
          const b = ab[k], i = ai[k], y = b[i];
          b[i] = out + y * 0.5;
          ai[k] = i + 1 === b.length ? 0 : i + 1;
          out = y - out;
        }
        buf[n] += out * WET;
      }
    };
  }

  // ---------- file WAV (16 bit, mono) ----------
  function wav(samples) {
    const n = samples.length, buf = new ArrayBuffer(44 + n * 2), d = new DataView(buf);
    const w = (o, s) => { for (let i = 0; i < s.length; i++) d.setUint8(o + i, s.charCodeAt(i)); };
    w(0, 'RIFF'); d.setUint32(4, 36 + n * 2, true); w(8, 'WAVE'); w(12, 'fmt ');
    d.setUint32(16, 16, true); d.setUint16(20, 1, true); d.setUint16(22, 1, true);
    d.setUint32(24, RATE, true); d.setUint32(28, RATE * 2, true); d.setUint16(32, 2, true); d.setUint16(34, 16, true);
    w(36, 'data'); d.setUint32(40, n * 2, true);
    const pcm = new Int16Array(buf, 44, n);
    for (let i = 0; i < n; i++) { const x = samples[i]; pcm[i] = x >= 1 ? 32767 : x <= -1 ? -32767 : x * 32767; }
    return new Blob([buf], { type: 'audio/wav' });
  }
  let silence = null;
  const SILENCE = () => silence || (silence = URL.createObjectURL(wav(new Float32Array(RATE / 20))));

  // ---------- calcolo delle quattro tracce, a pezzi ----------
  // voices: array di 4 liste di eventi {start, dur, midi}; tempo in semiminime al minuto;
  // tim: il timbro di ogni voce; reuse: le tracce già calcolate che non cambiano (stesso brano, stesso timbro);
  // lang: la lingua del testo per le voci che cantano le parole
  function* job(voices, tempo, out, tim, reuse, lang) {
    tim = tim || [0, 0, 0, 0];
    const spu = 60 / tempo / 4;
    const end = voices.reduce((m, vs) => vs.length ? Math.max(m, vs[vs.length - 1].start + vs[vs.length - 1].dur) : m, 0);
    const N = Math.ceil((end * spu + TAIL) * RATE);
    // ogni traccia, finita, si conserva in 16 bit con il suo fattore di scala: metà della memoria
    out.spu = spu; out.len = N; out.stems = []; out.scale = [];
    for (let v = 0; v < 4; v++) {
      if (reuse && reuse[v]) { out.stems.push(reuse[v].stem); out.scale.push(reuse[v].scale); continue; }
      const buf = new Float32Array(N);
      let k = 0;
      if (tim[v] === SING && S.sing) k = yield* S.sing.render(buf, v, voices[v] || [], spu, lang || 'it');
      else for (const n of voices[v] || []) {
        if (n.midi == null) continue;
        renderNote(buf, v, n.midi, n.start * spu, Math.max(0.05, n.dur * spu - 0.03), tim[v] === SING ? 0 : tim[v]);
        if (++k % 8 === 0) yield;
      }
      if (!k) { out.stems.push(null); out.scale.push(0); continue; }
      const rv = reverb();
      for (let s = 0; s < N; s += 4096) { rv(buf, s, Math.min(N, s + 4096)); yield; }
      let pk = 0;
      for (let i = 0; i < N; i++) { const x = buf[i] < 0 ? -buf[i] : buf[i]; if (x > pk) pk = x; }
      const q = new Int16Array(N), m = pk ? 32767 / pk : 0;
      for (let i = 0; i < N; i++) q[i] = buf[i] * m;
      out.stems.push(q); out.scale.push(pk / 32767);
      yield;
    }
    out.done = true;
  }

  function Synth() {
    this.vol = Synth.VOL.slice(); this.mute = [false, false, false, false]; this.solo = -1; this.tim = [0, 0, 0, 0];
    this.lang = 'auto';   // la lingua del testo cantato: 'it', 'en' o 'auto' (si riconosce dal testo)
    this.playing = false; this.spu = 0.16; this.from = 0;
    this.track = null; this.gen = null; this.timer = 0;
    this.el = null; this.bel = null; this.url = null; this.blips = new Map();
    this.onEnd = null; this.onPause = null; this.onResume = null;
  }
  Synth.RATE = RATE;
  Synth.VOL = [0.9, 0.75, 0.75, 0.85];
  Synth.TIMBRES = TIMBRES;
  Synth.SING = SING;
  // la lingua in cui si cantano le parole di questo brano
  const langOf = new WeakMap();
  Synth.prototype.singLang = function (voices) {
    if (this.lang === 'it' || this.lang === 'en') return this.lang;
    if (!S.sing || !voices) return 'it';
    let l = langOf.get(voices);
    if (!l) {
      const t = [];
      for (const vs of voices) for (const e of vs) if (e.mel && e.lyric && e.lyric.text) t.push(e.lyric.text);
      langOf.set(voices, l = S.sing.detect(t));
    }
    return l;
  };
  Synth.prototype.ensure = function () {
    if (this.el) return;
    const mk = () => { const a = new Audio(); a.preload = 'auto'; a.setAttribute('playsinline', ''); return a; };
    this.el = mk(); this.bel = mk();
    this.el.addEventListener('ended', () => {
      if (!this.playing) return;
      this.playing = false;
      if (this.onEnd) this.onEnd();
    });
    // pausa che non abbiamo chiesto noi (telefonata, un'altra app che suona, il telefono che sospende
    // la pagina): la pagina lo sa e al prossimo tocco riparte da lì
    this.el.addEventListener('pause', () => {
      if (!this.playing || !this.el.paused || this.el.ended) return;
      const pos = this.position();
      this.playing = false;
      if (this.onPause) this.onPause(pos);
    });
    // Play dallo schermo di blocco o dalle cuffie dopo una pausa: riparte la pagina, da dove era rimasta
    this.el.addEventListener('play', () => {
      if (this.playing || !this.url || this.el.src !== this.url || !this.onResume) return;
      this.el.pause();
      this.onResume();
    });
  };
  Synth.prototype.gains = function () {
    return [0, 1, 2, 3].map(i => (this.solo >= 0 ? this.solo === i : !this.mute[i]) ? this.vol[i] : 0);
  };
  // comincia a calcolare le tracce di un brano (a pezzi, senza bloccare la pagina); play() le aspetta
  Synth.prototype.prepare = function (voices, tempo) {
    const old = this.track, tim = this.tim.slice(), lang = tim.includes(SING) ? this.singLang(voices) : '';
    if (old && old.voices === voices && old.tempo === tempo && old.tim.join() === tim.join() && old.lang === lang) return old;
    clearTimeout(this.timer);
    // cambia solo il timbro di qualche voce (o la lingua di quelle che cantano): le altre tracce restano
    const same = (x, v) => old.tim[v] === x && (x !== SING || old.lang === lang);
    const reuse = old && old.done && old.voices === voices && old.tempo === tempo ? tim.map((x, v) => same(x, v) ? { stem: old.stems[v], scale: old.scale[v] } : null) : null;
    const tr = this.track = { voices, tempo, tim, lang, done: false, peak: 0 };
    const g = this.gen = job(voices, tempo, tr, tim, reuse, lang);
    const slice = () => {
      if (this.gen !== g) return;
      const until = performance.now() + 8;
      while (performance.now() < until) if (g.next().done) return;
      this.timer = setTimeout(slice, 0);
    };
    this.timer = setTimeout(slice, 0);
    return tr;
  };
  Synth.prototype.ready = function (voices, tempo) {
    const tr = this.prepare(voices, tempo);
    if (!tr.done) { clearTimeout(this.timer); const g = this.gen; while (!g.next().done); }
    if (!tr.peak) {
      // livello: lo stesso per ogni miscela, scelto perché tutte le voci insieme non saturino
      const Z = new Int16Array(tr.len);
      const [a, b, c, d] = tr.stems.map(x => x || Z), [ka, kb, kc, kd] = tr.scale.map((x, v) => x * Synth.VOL[v]);
      let pk = 0;
      for (let i = 0; i < tr.len; i++) { const x = Math.abs(ka * a[i] + kb * b[i] + kc * c[i] + kd * d[i]); if (x > pk) pk = x; }
      tr.peak = pk || 1;
    }
    return tr;
  };
  // la miscela delle voci da un punto in poi (in sedicesimi), come file WAV
  // (il livello è lo stesso per ogni miscela; se il mixer alza le voci e si satura, si abbassa tutto)
  Synth.prototype.mixFrom = function (tr, from) {
    const s0 = Math.min(tr.len, Math.max(0, Math.round(from * tr.spu * RATE)));
    const n = tr.len - s0, g = this.gains();
    const parts = [];
    tr.stems.forEach((st, v) => { if (st && g[v]) parts.push([st, g[v] * tr.scale[v]]); });
    const out = new Float32Array(n);
    for (const [st, gv] of parts) for (let i = 0; i < n; i++) out[i] += gv * st[s0 + i];
    let pk = 0;
    for (let i = 0; i < n; i++) { const x = out[i] < 0 ? -out[i] : out[i]; if (x > pk) pk = x; }
    const k = Math.min(GAIN, 0.92 / tr.peak, pk ? 0.98 / pk : GAIN);
    for (let i = 0; i < n; i++) out[i] *= k;
    return URL.createObjectURL(wav(out));
  };
  // una base da esportare: le voci con i loro livelli (0–1, già moltiplicati per il mixer), il brano intero,
  // prima le battute d'attacco (clicks: {t in secondi, accent}); il picco della musica a 0.9
  Synth.prototype.mixTrack = function (voices, tempo, levels, clicks, lead) {
    const tr = this.ready(voices, tempo);
    const pre = Math.round((lead || 0) * RATE);
    const out = new Float32Array(pre + tr.len);
    tr.stems.forEach((st, v) => {
      const gv = st ? levels[v] * tr.scale[v] : 0;
      if (gv) for (let i = 0; i < tr.len; i++) out[pre + i] += gv * st[i];
    });
    let pk = 0;
    for (let i = pre; i < out.length; i++) { const x = out[i] < 0 ? -out[i] : out[i]; if (x > pk) pk = x; }
    const k = pk ? 0.9 / pk : 1;
    for (let i = pre; i < out.length; i++) out[i] *= k;
    // clic di legno: un colpo breve e smorzato, più acuto sul primo tempo della battuta
    for (const c of clicks || []) {
      const n0 = Math.round(c.t * RATE), f = c.accent ? 1760 : 1320, len = Math.round(0.05 * RATE);
      for (let i = 0; i < len && n0 + i < out.length; i++) out[n0 + i] += (c.accent ? 0.5 : 0.36) * Math.exp(-i / (0.008 * RATE)) * Math.sin(2 * Math.PI * f * i / RATE);
    }
    return out;
  };
  Synth.prototype.start = function (url) {
    const el = this.el, old = this.url;
    this.url = url;
    el.src = url;
    const p = el.play();
    if (old) URL.revokeObjectURL(old);
    if (p && p.catch) p.catch(e => {
      if (this.url !== url || !this.playing || (e && e.name === 'AbortError')) return;
      this.playing = false;
      if (this.onPause) this.onPause(this.from, e);
    });
  };
  Synth.prototype.play = function (voices, tempo, from, onEnd) {
    this.ensure();
    this.stop();
    const tr = this.ready(voices, tempo);
    this.spu = tr.spu; this.from = from; this.onEnd = onEnd;
    this.playing = true;
    this.start(this.mixFrom(tr, from));
  };
  Synth.prototype.position = function () {
    if (!this.playing || !this.el) return null;
    return this.from + (this.el.currentTime || 0) / this.spu;
  };
  // mute, solo e volumi: con l'ascolto in corso si rimescola e si riprende dallo stesso punto
  Synth.prototype.applyGains = function () {
    if (!this.playing || !this.track || !this.track.done) return;
    const pos = this.position();
    this.from = pos;
    this.start(this.mixFrom(this.track, pos));
  };
  Synth.prototype.stop = function () {
    this.playing = false;
    if (this.el && !this.el.paused) this.el.pause();
  };
  // anteprima breve di una nota (o di un accordo) mentre si scrive; tones: [[voce, midi], ...]
  Synth.prototype.blip = function (tones, dur) {
    this.ensure();
    dur = dur || 0.5;
    const g = this.gains(), key = tones.map(t => t.join(':')).join(',') + '|' + dur + '|' + g.join(',');
    let url = this.blips.get(key);
    if (!url) {
      const buf = new Float32Array(Math.ceil((dur + REL + 0.35) * RATE));
      for (const [v, m] of tones) if (g[v]) renderNote(buf, v, m, 0.01, dur);
      reverb()(buf, 0, buf.length);
      let pk = 0;
      for (let i = 0; i < buf.length; i++) pk = Math.max(pk, Math.abs(buf[i]));
      const k = Math.min(GAIN * 0.85, pk ? 0.85 / pk : 1);
      for (let i = 0; i < buf.length; i++) buf[i] *= k;
      url = URL.createObjectURL(wav(buf));
      this.blips.set(key, url);
      if (this.blips.size > 60) { const k0 = this.blips.keys().next().value; URL.revokeObjectURL(this.blips.get(k0)); this.blips.delete(k0); }
    }
    const b = this.bel;
    b.src = url;
    const p = b.play();
    if (p && p.catch) p.catch(() => { /* senza un tocco il telefono non lascia suonare */ });
  };
  // da chiamare dentro un gesto dell'utente (tocco, clic): sul telefono il lettore audio parte la prima
  // volta solo così; dopo può ripartire anche da solo (per esempio quando cambiano gli accordi)
  Synth.prototype.unlock = function () {
    this.ensure();
    for (const a of [this.el, this.bel]) {
      if (a.unlocked || !a.paused) continue;
      a.unlocked = true;
      const s = SILENCE();
      a.src = s;
      const p = a.play();
      if (p && p.then) p.then(() => { if (a.src === s) a.pause(); }, e => { if (e && e.name === 'NotAllowedError') a.unlocked = false; });
    }
  };
  S.Synth = Synth;
  S.synthInternals = { renderNote, reverb, wav, job, RATE, TIMBRES };
})(globalThis.SATB = globalThis.SATB || {});
