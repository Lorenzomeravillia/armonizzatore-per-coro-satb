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
  function renderNote(buf, v, midi, t, dur) {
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
  // voices: array di 4 liste di eventi {start, dur, midi}; tempo in semiminime al minuto
  function* job(voices, tempo, out) {
    const spu = 60 / tempo / 4;
    const end = voices.reduce((m, vs) => vs.length ? Math.max(m, vs[vs.length - 1].start + vs[vs.length - 1].dur) : m, 0);
    const N = Math.ceil((end * spu + TAIL) * RATE);
    // ogni traccia, finita, si conserva in 16 bit con il suo fattore di scala: metà della memoria
    out.spu = spu; out.len = N; out.stems = []; out.scale = [];
    for (let v = 0; v < 4; v++) {
      const buf = new Float32Array(N);
      let k = 0;
      for (const n of voices[v] || []) {
        if (n.midi == null) continue;
        renderNote(buf, v, n.midi, n.start * spu, Math.max(0.05, n.dur * spu - 0.03));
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
    this.vol = [0.9, 0.75, 0.75, 0.85]; this.mute = [false, false, false, false]; this.solo = -1;
    this.playing = false; this.spu = 0.16; this.from = 0;
    this.track = null; this.gen = null; this.timer = 0;
    this.el = null; this.bel = null; this.url = null; this.blips = new Map();
    this.onEnd = null; this.onPause = null; this.onResume = null;
  }
  Synth.RATE = RATE;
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
    if (this.track && this.track.voices === voices && this.track.tempo === tempo) return this.track;
    clearTimeout(this.timer);
    const tr = this.track = { voices, tempo, done: false, peak: 0 };
    const g = this.gen = job(voices, tempo, tr);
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
      const [a, b, c, d] = tr.stems.map(x => x || Z), [ka, kb, kc, kd] = tr.scale.map((x, v) => x * this.vol[v]);
      let pk = 0;
      for (let i = 0; i < tr.len; i++) { const x = Math.abs(ka * a[i] + kb * b[i] + kc * c[i] + kd * d[i]); if (x > pk) pk = x; }
      tr.peak = pk || 1;
    }
    return tr;
  };
  // la miscela delle voci da un punto in poi (in sedicesimi), come file WAV
  Synth.prototype.mixFrom = function (tr, from) {
    const s0 = Math.min(tr.len, Math.max(0, Math.round(from * tr.spu * RATE)));
    const n = tr.len - s0, g = this.gains(), k = Math.min(GAIN, 0.92 / tr.peak);
    const parts = [];
    tr.stems.forEach((st, v) => { if (st && g[v]) parts.push([st, g[v] * k * tr.scale[v]]); });
    const out = new Float32Array(n);
    for (const [st, gv] of parts) for (let i = 0; i < n; i++) out[i] += gv * st[s0 + i];
    return URL.createObjectURL(wav(out));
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
  S.synthInternals = { renderNote, reverb, wav, job, RATE };
})(globalThis.SATB = globalThis.SATB || {});
