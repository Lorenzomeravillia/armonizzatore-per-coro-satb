/* Motore di armonizzazione a 4 voci: melodia + accordi dati -> Soprano, Contralto, Tenore, Basso.
   Regole della scrittura corale classica, scelta della soluzione migliore con programmazione dinamica. */
(function (S) {
  'use strict';
  const T = S.theory, mod = T.mod;
  const VOICE_NAMES = ['Soprani', 'Contralti', 'Tenori', 'Bassi'];
  const PRESETS = {
    amatoriale: { label: 'Coro amatoriale', ranges: [[60, 79], [55, 72], [48, 65], [41, 60]], centers: [69, 63, 56, 49] },
    esteso: { label: 'Estensione completa', ranges: [[59, 81], [53, 74], [47, 69], [40, 62]], centers: [70, 64, 57, 49] },
  };

  function barLen(song) { return song.meter.num * 16 / song.meter.den; }
  function beatLen(song) {
    const { num, den } = song.meter;
    return (den === 8 && num % 3 === 0 && num > 3) ? 6 : 16 / den;
  }
  function allBars(song) {
    const bars = (song.bars && song.bars.length ? song.bars.slice() : [0]);
    const bl = barLen(song);
    while (bars[bars.length - 1] + bl < song.end) bars.push(bars[bars.length - 1] + bl);
    return bars;
  }
  function hasPickup(song) {
    const b = song.bars || [];
    return b.length > 1 && b[1] - b[0] < barLen(song) && b[0] === 0;
  }
  function posLabel(song, t) {
    const bars = allBars(song);
    let b = 0;
    while (b + 1 < bars.length && bars[b + 1] <= t) b++;
    const no = hasPickup(song) ? b : b + 1;
    const beat = Math.floor((t - bars[b]) / beatLen(song)) + 1;
    return 'batt. ' + no + (beat > 1 ? ' (' + beat + '° tempo)' : '');
  }
  function chordAt(song, t) {
    let c = null;
    for (const x of song.chords) { if (x.start <= t) c = x.ch; else break; }
    return c;
  }
  function melAt(song, t) {
    for (const n of song.melody) if (n.start <= t && t < n.start + n.dur) return n;
    return null;
  }

  // ---------- costruzione dei momenti in cui le voci cambiano ----------
  function buildSlots(song, opts) {
    const end = song.end, beat = beatLen(song);
    const B = new Set([0, end]);
    for (const c of song.chords) if (c.start < end) B.add(c.start);
    if (opts.mode === 'homo') {
      const hasLyrics = song.melody.some(n => n.lyric);
      for (let i = 0; i < song.melody.length; i++) {
        const n = song.melody[i], ch = chordAt(song, n.start);
        const isCT = ch && !ch.nc && T.chordPcs(ch, true).includes(mod(n.midi, 12));
        // con il testo: tutte le voci cantano ogni sillaba; senza testo: si muovono sulle note dell'accordo
        if (hasLyrics ? !!n.lyric : (isCT && (n.dur >= 2 || n.start % beat === 0))) B.add(n.start);
        const next = song.melody[i + 1];
        const nEnd = n.start + n.dur;
        if (nEnd < end && (!next || next.start > nEnd)) B.add(nEnd);
        if (next && next.start > nEnd) B.add(next.start);
      }
      if (song.melody.length && song.melody[0].start > 0) B.add(song.melody[0].start);
    }
    const pts = [...B].filter(x => x >= 0 && x <= end).sort((a, b) => a - b);
    const slots = [];
    for (let i = 0; i + 1 < pts.length; i++) {
      const s = pts[i], e = pts[i + 1];
      if (e <= s) continue;
      const ch = chordAt(song, s);
      let rest = !ch || ch.nc;
      const sounding = melAt(song, s);
      if (opts.mode === 'homo' && !sounding) rest = true;
      const slot = { start: s, end: e, ch, rest, ref: null, lyric: null, melMin: null, melMax: null };
      if (!rest) {
        const inSpan = song.melody.filter(n => n.start < e && n.start + n.dur > s);
        if (opts.mode === 'homo') slot.ref = sounding.midi;
        else {
          const pcs = T.chordPcs(ch, true);
          const ct = inSpan.filter(n => pcs.includes(mod(n.midi, 12)));
          if (sounding && pcs.includes(mod(sounding.midi, 12))) slot.ref = sounding.midi;
          else if (ct.length) slot.ref = ct.slice().sort((a, b) => b.dur - a.dur)[0].midi;
          else if (sounding) slot.ref = sounding.midi;
          else if (inSpan.length) slot.ref = inSpan[0].midi;
        }
        if (inSpan.length) {
          slot.melMin = Math.min(...inSpan.map(n => n.midi));
          slot.melMax = Math.max(...inSpan.map(n => n.midi));
        }
        if (sounding && sounding.start === s && sounding.lyric) slot.lyric = sounding.lyric;
      }
      // unisce pause consecutive
      const last = slots[slots.length - 1];
      if (rest && last && last.rest) { last.end = e; continue; }
      slots.push(slot);
    }
    return slots;
  }

  // ---------- generazione delle disposizioni possibili ----------
  function genCands(ctx, slot, relax) {
    const { melVoice } = ctx, ch = slot.ch, ref = slot.ref;
    const widen = relax >= 2 ? 2 : 0;
    const ranges = ctx.ranges.map(r => [r[0] - widen, r[1] + widen]);
    const upperPcs = new Set(ch.tones.filter(t => t.role !== 'bass' && (ctx.ext || t.role !== 'ext')).map(t => mod(ch.root + t.iv, 12)));
    let bassPcs;
    if (ch.bass != null) bassPcs = [ch.bass];
    else {
      bassPcs = [ch.root];
      if (ctx.inv) for (const t of ch.tones) if (['third', 'fifth', 'sev'].includes(t.role)) bassPcs.push(mod(ch.root + t.iv, 12));
    }
    const lists = [0, 1, 2, 3].map(i => {
      if (i === melVoice) return [ref];
      const pcs = i === 3 ? bassPcs : [...upperPcs];
      const out = [];
      for (let p = ranges[i][1]; p >= ranges[i][0]; p--) if (pcs.includes(mod(p, 12))) out.push(p);
      return out;
    });
    const res = [], v = [null, null, null, null];
    const maxGap = [relax >= 1 ? 19 : 12, relax >= 1 ? 19 : 12, 24];
    (function rec(i, above, aboveIdx) {
      if (i === 4) { res.push(v.slice()); return; }
      for (const p of lists[i]) {
        if (p == null) { v[i] = null; rec(i + 1, above, aboveIdx); return; }
        if (above != null) {
          if (p > above) continue;
          if (aboveIdx === i - 1 && above - p > maxGap[i - 1]) continue;
        }
        v[i] = p; rec(i + 1, p, i);
      }
    })(0, null, -1);
    return res;
  }

  function hash(a) { let h = 2166136261; for (const x of a) { h ^= (x | 0) + 0x9e3779b9; h = Math.imul(h, 16777619); } return ((h >>> 0) % 10000) / 10000; }

  function staticCost(ctx, slot, v, idx) {
    const ch = slot.ch, root = ch.root, m = slot.ref;
    let c = 0;
    const pcs = v.filter(x => x != null).map(x => mod(x, 12));
    const count = {};
    for (const p of pcs) count[p] = (count[p] || 0) + 1;
    const has = iv => count[mod(root + iv, 12)] > 0;
    for (const t of ch.tones) {
      if (t.role === 'bass') continue;
      if (has(t.iv)) continue;
      if (t.role === 'root') c += 50;
      else if (t.role === 'third' || t.role === 'sus') c += 45;
      else if (t.role === 'sev' || t.role === 'sixth') c += 20;
      else if (t.role === 'fifth') c += t.altered ? 15 : 3;
      else if (t.role === 'ext') c += ctx.ext ? 8 : 0;
    }
    const tonic = ctx.tonic, lt = mod(tonic + 11, 12);
    const relRoot = mod(root - tonic, 12);
    const isDom = relRoot === 7 || relRoot === 11;
    const minorish = ch.tones.some(t => t.role === 'third' && t.iv === 3);
    for (const k in count) {
      const n = count[k];
      if (n < 2) continue;
      const t = T.toneOfPc(ch, +k);
      const role = t ? t.role : 'nct';
      let d = 0;
      if (role === 'root') d = 0;
      else if (role === 'fifth') d = 2;
      else if (role === 'third') d = minorish ? 2 : 6;
      else if (role === 'sev') d = 25;
      else d = 12;
      if (+k === lt && isDom) d += 30;
      c += d * (n - 1) + (n >= 3 ? 15 * (n - 2) : 0);
    }
    const bassNote = v[3];
    if (bassNote != null && ch.bass == null) {
      const t = T.toneOfPc(ch, mod(bassNote, 12));
      if (t && t.role === 'third') c += 5;
      else if (t && t.role === 'fifth') c += 22;
      else if (t && t.role === 'sev') c += 14;
    }
    for (let i = 0; i < 4; i++) {
      if (i === ctx.melVoice || v[i] == null) continue;
      const d = v[i] - ctx.centers[i];
      c += (i === 3 ? 0.04 : 0.06) * d * d;
    }
    const g01 = v[0] != null && v[1] != null ? v[0] - v[1] : 0, g12 = v[1] != null && v[2] != null ? v[1] - v[2] : 0;
    if (g01 > 7) c += (g01 - 7) * 0.8;
    if (g12 > 7) c += (g12 - 7) * 0.6;
    for (let i = 0; i < 3; i++) if (v[i] != null && v[i] === v[i + 1]) c += 10;
    if (m != null && !T.chordPcs(ch, true).includes(mod(m, 12))) {
      for (let i = 0; i < 4; i++) {
        if (i === ctx.melVoice || v[i] == null) continue;
        const iv = mod(Math.abs(v[i] - m), 12);
        if (iv === 1 || iv === 11) c += 8;
      }
    }
    if (ctx.mode === 'pad' && slot.melMin != null) {
      const below = ctx.melVoice + 1, above = ctx.melVoice - 1;
      if (below <= 3 && v[below] != null && v[below] > slot.melMin) c += (v[below] - slot.melMin) * 2;
      if (above >= 0 && v[above] != null && v[above] < slot.melMax) c += (slot.melMax - v[above]) * 2;
    }
    if (ctx.seed) c += hash([ctx.seed, idx, ...v.map(x => x == null ? -1 : x)]) * 7;
    return c;
  }

  const perfect = x => x % 12 === 0 || x % 12 === 7;
  function transCost(ctx, P, C, prevSlot, slot, afterRest) {
    let c = 0;
    const w = afterRest ? 0.4 : 1;
    for (let i = 0; i < 4; i++) {
      if (P[i] == null || C[i] == null) continue;
      if (i === ctx.melVoice) continue;
      const d = Math.abs(C[i] - P[i]);
      if (i === 3) { c += w * (0.35 * d + (d === 6 ? 8 : 0) + (d > 12 ? 40 : 0)); continue; }
      let x = d;
      if (d > 4) x += (d - 4) * 2.5;
      if (d > 7) x += (d - 7) * 5;
      if (d > 12) x += 60;
      if (d === 6) x += 6;
      c += w * x;
    }
    if (afterRest) return c;
    for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) {
      if (P[i] == null || P[j] == null || C[i] == null || C[j] == null) continue;
      if (P[i] === C[i] && P[j] === C[j]) continue;
      const a = Math.abs(P[i] - P[j]), b = Math.abs(C[i] - C[j]);
      if (!perfect(a) || !perfect(b) || a % 12 !== b % 12) continue;
      const di = Math.sign(C[i] - P[i]), dj = Math.sign(C[j] - P[j]);
      if (di !== 0 && di === dj) c += 70;
      else if (di !== 0 && dj !== 0) c += 25;
      else c += 10;
    }
    if (P[0] != null && C[0] != null && P[3] != null && C[3] != null) {
      const ds = C[0] - P[0], db = C[3] - P[3];
      if (Math.sign(ds) === Math.sign(db) && ds !== 0 && perfect(C[0] - C[3]) && Math.abs(ds) > 2) c += 15;
    }
    for (let i = 0; i < 3; i++) {
      if (P[i] == null || C[i] == null || P[i + 1] == null || C[i + 1] == null) continue;
      if (C[i] < P[i + 1] || C[i + 1] > P[i]) c += 12;
    }
    const pc = prevSlot.ch, cc = slot.ch;
    if (pc && cc && pc !== cc) {
      const tonic = ctx.tonic, lt = mod(tonic + 11, 12);
      const pr = mod(pc.root - tonic, 12), cr = mod(cc.root - tonic, 12);
      if ((pr === 7 || pr === 11) && (cr === 0 || cr === 9)) {
        for (let i = 0; i < 3; i++) {
          if (i === ctx.melVoice || P[i] == null || C[i] == null) continue;
          if (mod(P[i], 12) === lt && C[i] - P[i] !== 1) c += i === 0 ? 12 : 4;
        }
      }
      const s7 = pc.tones.find(t => t.role === 'sev');
      if (s7 && pc.sym !== cc.sym) {
        const spc = mod(pc.root + s7.iv, 12);
        for (let i = 0; i < 4; i++) {
          if (i === ctx.melVoice || P[i] == null || C[i] == null) continue;
          if (mod(P[i], 12) !== spc) continue;
          const dd = C[i] - P[i];
          if (!(dd === -1 || dd === -2 || dd === 0)) c += i === 3 ? 5 : 10;
        }
      }
    }
    return c;
  }

  function harmonize(song, opts) {
    opts = Object.assign({ mode: 'homo', melVoice: 0, preset: 'amatoriale', inv: true, ext: false, seed: 0, padSyl: 'Uh' }, opts || {});
    const preset = PRESETS[opts.preset] || PRESETS.amatoriale;
    const ctx = { melVoice: opts.melVoice, ranges: preset.ranges, centers: preset.centers, inv: opts.inv, ext: opts.ext, seed: opts.seed, mode: opts.mode, tonic: T.keyTonic(song.key) };
    const slots = buildSlots(song, opts);
    const warnings = [];
    const K = 160;
    let prev = null, prevSlot = null, gap = false;
    const chain = [];
    slots.forEach((slot, idx) => {
      if (slot.rest) { gap = true; return; }
      let cands = [], relax = 0;
      for (relax = 0; relax <= 3 && !cands.length; relax++) cands = genCands(ctx, slot, relax);
      relax--;
      slot.relax = relax;
      if (!cands.length) {
        slot.rest = true; gap = true;
        warnings.push({ kind: 'err', t: slot.start, msg: 'Nessuna disposizione possibile per «' + slot.ch.sym + '» con questa melodia' });
        return;
      }
      let scored = cands.map(v => ({ v, s: staticCost(ctx, slot, v, idx) })).sort((a, b) => a.s - b.s).slice(0, K);
      const cost = new Float64Array(scored.length), back = new Int32Array(scored.length).fill(-1);
      for (let c = 0; c < scored.length; c++) {
        let best = 0, bi = -1;
        if (prev) {
          best = Infinity;
          for (let p = 0; p < prev.scored.length; p++) {
            const x = prev.cost[p] + transCost(ctx, prev.scored[p].v, scored[c].v, prevSlot, slot, gap);
            if (x < best) { best = x; bi = p; }
          }
        }
        cost[c] = best + scored[c].s; back[c] = bi;
      }
      const node = { slot, scored, cost, back, afterRest: gap };
      chain.push(node); prev = node; prevSlot = slot; gap = false;
    });
    // ricostruzione all'indietro
    if (chain.length) {
      let bi = 0, bc = Infinity;
      const last = chain[chain.length - 1];
      for (let c = 0; c < last.cost.length; c++) if (last.cost[c] < bc) { bc = last.cost[c]; bi = c; }
      for (let k = chain.length - 1; k >= 0; k--) {
        chain[k].slot.voicing = chain[k].scored[bi].v;
        bi = chain[k].back[bi];
      }
    }
    analyse(song, ctx, chain, warnings);
    const voices = buildVoices(song, slots, opts);
    return { voices, slots, warnings, ranges: preset.ranges, preset, melVoice: opts.melVoice, opts };
  }

  function analyse(song, ctx, chain, warnings) {
    const pairName = (i, j) => VOICE_NAMES[i] + '–' + VOICE_NAMES[j];
    for (let k = 0; k < chain.length; k++) {
      const s = chain[k].slot, v = s.voicing, ch = s.ch;
      const pcs = v.filter(x => x != null).map(x => mod(x, 12));
      const third = ch.tones.find(t => t.role === 'third' || t.role === 'sus');
      if (third && !pcs.includes(mod(ch.root + third.iv, 12))) warnings.push({ kind: 'warn', t: s.start, msg: 'Accordo «' + ch.sym + '» senza terza' });
      if (s.relax >= 1) warnings.push({ kind: 'info', t: s.start, msg: s.relax >= 2 ? 'Note al limite dell\'estensione' : 'Spaziatura larga tra le voci' });
      if (k === 0 || chain[k].afterRest) continue;
      const P = chain[k - 1].slot.voicing;
      for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) {
        if (P[i] == null || P[j] == null || v[i] == null || v[j] == null) continue;
        if (P[i] === v[i] && P[j] === v[j]) continue;
        const a = Math.abs(P[i] - P[j]), b = Math.abs(v[i] - v[j]);
        const di = Math.sign(v[i] - P[i]), dj = Math.sign(v[j] - P[j]);
        if (perfect(a) && a % 12 === b % 12 && di !== 0 && di === dj)
          warnings.push({ kind: 'warn', t: s.start, msg: (a % 12 === 7 ? 'Quinte' : 'Ottave') + ' parallele ' + pairName(i, j) });
      }
    }
    const r = ctx.ranges[ctx.melVoice];
    const low = song.melody.filter(n => n.midi < r[0]), high = song.melody.filter(n => n.midi > r[1]);
    if (low.length) warnings.push({ kind: 'warn', t: low[0].start, msg: 'La melodia scende sotto l\'estensione dei ' + VOICE_NAMES[ctx.melVoice].toLowerCase() + ' (' + low.length + ' note)' });
    if (high.length) warnings.push({ kind: 'warn', t: high[0].start, msg: 'La melodia sale sopra l\'estensione dei ' + VOICE_NAMES[ctx.melVoice].toLowerCase() + ' (' + high.length + ' note)' });
    warnings.sort((a, b) => a.t - b.t);
    for (const w of warnings) w.pos = posLabel(song, w.t);
  }

  function buildVoices(song, slots, opts) {
    const fifths = song.key.fifths;
    const voices = [[], [], [], []];
    const mel = voices[opts.melVoice];
    let t = 0;
    for (const n of song.melody) {
      if (n.start > t) mel.push({ start: t, dur: n.start - t, midi: null });
      mel.push({ start: n.start, dur: n.dur, midi: n.midi, spell: n.spell || T.spellInKey(n.midi, fifths), lyric: n.lyric || null });
      t = n.start + n.dur;
    }
    if (t < song.end) mel.push({ start: t, dur: song.end - t, midi: null });
    for (let i = 0; i < 4; i++) {
      if (i === opts.melVoice) continue;
      const out = voices[i];
      for (const s of slots) {
        const dur = s.end - s.start;
        const p = s.rest || !s.voicing ? null : s.voicing[i];
        const prev = out[out.length - 1];
        if (p == null) {
          if (prev && prev.midi == null) prev.dur += dur;
          else out.push({ start: s.start, dur, midi: null });
          continue;
        }
        let lyric = null;
        if (opts.mode === 'homo') lyric = s.lyric;
        const hold = prev && prev.midi === p && prev.start + prev.dur === s.start && (opts.mode === 'pad' || !lyric);
        if (hold) { prev.dur += dur; continue; }
        if (opts.mode === 'pad') lyric = opts.padSyl ? { text: opts.padSyl, syl: 'single' } : null;
        out.push({ start: s.start, dur, midi: p, spell: T.spellInChord(p, s.ch, fifths), lyric });
      }
    }
    return voices;
  }

  function transposeSong(song, k) {
    if (!k) return song;
    const key = T.keyFromTonic(mod(T.keyTonic(song.key) + k, 12), song.key.mode);
    return Object.assign({}, song, {
      key,
      melody: song.melody.map(n => Object.assign({}, n, { midi: n.midi + k, spell: T.spellInKey(n.midi + k, key.fifths) })),
      chords: song.chords.map(c => ({ start: c.start, ch: T.transposeChord(c.ch, k, key.fifths) })),
    });
  }

  function suggestTranspose(song, presetName, melVoice) {
    const r = (PRESETS[presetName] || PRESETS.amatoriale).ranges[melVoice];
    const center = (PRESETS[presetName] || PRESETS.amatoriale).centers[melVoice];
    if (!song.melody.length) return 0;
    let best = 0, bc = Infinity;
    const total = song.melody.reduce((a, n) => a + n.dur, 0);
    for (let k = -6; k <= 6; k++) {
      let c = Math.abs(k) * 0.3, mean = 0;
      for (const n of song.melody) {
        const p = n.midi + k;
        if (p < r[0]) c += (r[0] - p) * 4 * n.dur / total * 10;
        if (p > r[1]) c += (p - r[1]) * 4 * n.dur / total * 10;
        mean += p * n.dur / total;
      }
      c += Math.abs(mean - center) * 0.15;
      if (c < bc) { bc = c; best = k; }
    }
    return best;
  }

  S.engine = { harmonize, buildSlots, transposeSong, suggestTranspose, PRESETS, VOICE_NAMES, barLen, beatLen, allBars, hasPickup, posLabel, chordAt };
})(globalThis.SATB = globalThis.SATB || {});
