/* Sintetizzatore corale semplice con Web Audio: una voce "uh/ah" per parte, volume e solo per ciascuna. */
(function (S) {
  'use strict';
  const FORMANTS = [[650, 1100], [600, 1000], [450, 850], [400, 800]];
  function Synth() {
    this.ctx = null; this.timer = null; this.playing = false;
    this.vol = [0.9, 0.75, 0.75, 0.85]; this.mute = [false, false, false, false]; this.solo = -1;
    this.nodes = []; this.blips = null;
  }
  Synth.prototype.ensure = function () {
    if (this.ctx) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    const ctx = this.ctx = new AC();
    this.master = ctx.createGain(); this.master.gain.value = 0.5;
    const comp = ctx.createDynamicsCompressor();
    this.master.connect(comp); comp.connect(ctx.destination);
    // riverbero leggero generato
    const len = ctx.sampleRate * 1.6, ir = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3); }
    const conv = ctx.createConvolver(); conv.buffer = ir;
    const wet = ctx.createGain(); wet.gain.value = 0.22;
    conv.connect(wet); wet.connect(this.master);
    this.bus = [0, 1, 2, 3].map(i => {
      const g = ctx.createGain();
      g.connect(this.master); g.connect(conv);
      return g;
    });
    this.applyGains();
  };
  Synth.prototype.applyGains = function () {
    if (!this.bus) return;
    for (let i = 0; i < 4; i++) {
      const on = this.solo >= 0 ? this.solo === i : !this.mute[i];
      this.bus[i].gain.setTargetAtTime(on ? this.vol[i] : 0, this.ctx.currentTime, 0.03);
    }
  };
  Synth.prototype.note = function (v, midi, t, dur) {
    const ctx = this.ctx, f = 440 * Math.pow(2, (midi - 69) / 12);
    const o1 = ctx.createOscillator(), o2 = ctx.createOscillator();
    o1.type = 'sawtooth'; o2.type = 'sawtooth';
    o1.frequency.value = f; o2.frequency.value = f; o2.detune.value = 7;
    const lfo = ctx.createOscillator(), lg = ctx.createGain();
    lfo.frequency.value = 5 + v * 0.2; lg.gain.value = 0;
    lg.gain.setValueAtTime(0, t); lg.gain.linearRampToValueAtTime(9, t + Math.min(0.5, dur * 0.6));
    lfo.connect(lg); lg.connect(o1.detune); lg.connect(o2.detune);
    const src = ctx.createGain(); src.gain.value = 0.5;
    o1.connect(src); o2.connect(src);
    const env = ctx.createGain();
    const [a, b] = FORMANTS[v];
    for (const [fr, q, g] of [[a, 4, 1.2], [b, 6, 0.7]]) {
      const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = fr; bp.Q.value = q;
      const gg = ctx.createGain(); gg.gain.value = g;
      src.connect(bp); bp.connect(gg); gg.connect(env);
    }
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 900; lp.Q.value = 0.5;
    const lpg = ctx.createGain(); lpg.gain.value = 0.25;
    src.connect(lp); lp.connect(lpg); lpg.connect(env);
    const peak = 0.22, att = Math.min(0.07, dur / 3), rel = 0.12;
    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime(peak, t + att);
    env.gain.setTargetAtTime(peak * 0.8, t + att, 0.2);
    env.gain.setValueAtTime(peak * 0.8, Math.max(t + att, t + dur - 0.02));
    env.gain.linearRampToValueAtTime(0, t + dur + rel);
    env.connect(this.bus[v]);
    const stop = t + dur + rel + 0.05;
    for (const o of [o1, o2, lfo]) { o.start(t); o.stop(stop); }
    this.nodes.push(o1, o2, lfo);
    return { env, oscs: [o1, o2, lfo] };
  };
  // anteprima breve di una nota (o di un accordo) mentre si scrive: la precedente sfuma subito
  // tones: [[voce, midi], ...]
  Synth.prototype.blip = function (tones, dur) {
    this.ensure();
    if (this.ctx.state === 'suspended') this.ctx.resume();
    const now = this.ctx.currentTime;
    if (this.blips) for (const b of this.blips) {
      b.env.gain.cancelScheduledValues(now); b.env.gain.setTargetAtTime(0, now, 0.012);
      for (const o of b.oscs) { try { o.stop(now + 0.08); } catch (e) { /* già fermo */ } }
    }
    const keep = this.nodes; this.nodes = [];
    this.blips = tones.map(([v, m]) => this.note(v, m, now + 0.015, dur || 0.5));
    this.nodes = keep;
  };
  // da chiamare dentro un gesto dell'utente (tocco, clic): su iPhone l'audio parte solo così
  Synth.prototype.unlock = function () {
    this.ensure();
    if (this.ctx.state === 'suspended') this.ctx.resume();
  };
  // voices: array di 4 liste di eventi {start, dur, midi}; tempo in semiminime al minuto
  Synth.prototype.play = function (voices, tempo, from, onEnd) {
    this.ensure();
    this.stop();
    if (this.ctx.state === 'suspended') this.ctx.resume();
    const spu = 60 / tempo / 4;
    this.spu = spu; this.from = from; this.t0 = this.ctx.currentTime + 0.12;
    const evs = [];
    voices.forEach((vs, v) => vs.forEach(n => {
      if (n.midi == null || n.start + n.dur <= from) return;
      const s = Math.max(n.start, from);
      evs.push({ v, midi: n.midi, t: this.t0 + (s - from) * spu, dur: (n.start + n.dur - s) * spu - 0.03 });
    }));
    evs.sort((a, b) => a.t - b.t);
    const end = Math.max(from, ...voices.map(vs => vs.length ? vs[vs.length - 1].start + vs[vs.length - 1].dur : 0));
    this.endTime = this.t0 + (end - from) * spu + 0.3;
    this.nodes = []; this.playing = true;
    let i = 0;
    const pump = () => {
      const horizon = this.ctx.currentTime + 1.2;
      while (i < evs.length && evs[i].t < horizon) { const e = evs[i++]; this.note(e.v, e.midi, e.t, Math.max(0.05, e.dur)); }
      if (this.ctx.currentTime > this.endTime) { this.stop(); if (onEnd) onEnd(); }
    };
    pump();
    this.timer = setInterval(pump, 200);
  };
  Synth.prototype.position = function () {
    if (!this.playing) return null;
    return this.from + (this.ctx.currentTime - this.t0) / this.spu;
  };
  Synth.prototype.stop = function () {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    if (this.nodes) for (const o of this.nodes) { try { o.stop(); } catch (e) { /* già fermo */ } }
    this.nodes = [];
    this.playing = false;
  };
  S.Synth = Synth;
})(globalThis.SATB = globalThis.SATB || {});
