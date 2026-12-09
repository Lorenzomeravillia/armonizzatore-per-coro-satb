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
    // movimento: nella battuta in levare si conta come nella battuta intera (i tempi irregolari per gruppi)
    const bl = barLen(song), inBar = b === 0 && hasPickup(song) ? t - bars[0] + bl - (bars[1] - bars[0]) : t - bars[b];
    const beat = T.groupIndex(song.meter, inBar) + 1;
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

  // ---------- sezioni (strofe): voce della melodia, stile e colore di ciascuna ----------
  function secIndex(secs, t) { let k = 0; for (let i = 0; i < secs.length; i++) if (secs[i].start <= t) k = i; return k; }
  function makeSections(song, opts) {
    const src = opts.sections && opts.sections.length ? opts.sections : [{ start: 0, end: song.end, mv: opts.melVoice, mode: opts.mode, colore: opts.colore || 0 }];
    const secs = src.map(sc => Object.assign({ mv: 0, mode: 'homo', colore: 0 }, sc));
    secs[0].start = 0; secs[secs.length - 1].end = song.end;
    return secs;
  }

  // ---------- costruzione dei momenti in cui le voci cambiano ----------
  function buildSlots(song, opts, secs) {
    secs = secs || makeSections(song, opts);
    const end = song.end, beat = beatLen(song);
    const B = new Set([0, end]);
    for (const sc of secs) { if (sc.start < end) B.add(sc.start); }
    for (const c of song.chords) if (c.start < end) B.add(c.start);
    const lyr = secs.map(sc => song.melody.some(n => n.lyric && n.start >= sc.start && n.start < sc.end));
    for (let i = 0; i < song.melody.length; i++) {
      const n = song.melody[i], si = secIndex(secs, n.start);
      if (secs[si].mode !== 'homo') continue;
      const ch = chordAt(song, n.start);
      const isCT = ch && !ch.nc && T.chordPcs(ch, true).includes(mod(n.midi, 12));
      // con il testo: tutte le voci cantano ogni sillaba; senza testo: si muovono sulle note dell'accordo
      if (lyr[si] ? !!n.lyric : (isCT && (n.dur >= 2 || n.start % beat === 0))) B.add(n.start);
      const next = song.melody[i + 1];
      const nEnd = n.start + n.dur;
      if (nEnd < end && (!next || next.start > nEnd)) B.add(nEnd);
      if (next && next.start > nEnd) B.add(next.start);
      if (i === 0 && n.start > 0) B.add(n.start);
    }
    const pts = [...B].filter(x => x >= 0 && x <= end).sort((a, b) => a - b);
    const slots = [];
    for (let i = 0; i + 1 < pts.length; i++) {
      const s = pts[i], e = pts[i + 1];
      if (e <= s) continue;
      const si = secIndex(secs, s), sc = secs[si];
      const ch = chordAt(song, s);
      let rest = !ch || ch.nc;
      const sounding = melAt(song, s);
      if (sc.mode === 'homo' && !sounding) rest = true;
      const slot = { start: s, end: e, ch, rest, ref: null, lyric: null, melMin: null, melMax: null, sec: si, mv: sc.mv, mode: sc.mode, colore: sc.colore, ext: !!opts.ext || sc.colore >= 1 };
      if (!rest) {
        const inSpan = song.melody.filter(n => n.start < e && n.start + n.dur > s);
        if (sc.mode === 'homo') slot.ref = sounding.midi;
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
        const endMel = melAt(song, e - 1);
        slot.lastMel = endMel ? endMel.midi : null;
      }
      // unisce pause consecutive della stessa strofa
      const last = slots[slots.length - 1];
      if (rest && last && last.rest && last.sec === si) { last.end = e; continue; }
      slots.push(slot);
    }
    return slots;
  }

  // ---------- generazione delle disposizioni possibili ----------
  function genCands(ctx, slot, relax) {
    const melVoice = slot.mv, ch = slot.ch, ref = slot.ref;
    const widen = relax >= 2 ? 2 : 0;
    const ranges = ctx.ranges.map(r => [r[0] - widen, r[1] + widen]);
    const upperPcs = new Set(ch.tones.filter(t => t.role !== 'bass' && (slot.ext || t.role !== 'ext')).map(t => mod(ch.root + t.iv, 12)));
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
      else if (t.role === 'ext') c += slot.ext ? 8 : 0;
    }
    const tonic = ctx.tonic, lt = mod(tonic + 11, 12);
    const relRoot = mod(root - tonic, 12);
    const isDom = relRoot === 7 || relRoot === 11;
    const minorish = ch.tones.some(t => t.role === 'third' && t.iv === 3);
    const dom7 = !minorish && ch.tones.some(t => t.role === 'sev' && t.iv === 10);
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
      else if (role === 'third' && dom7) d += 25; // terza delle dominanti secondarie: è una sensibile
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
      if (i === slot.mv || v[i] == null) continue;
      const d = v[i] - ctx.centers[i];
      c += (i === 3 ? 0.04 : 0.06) * d * d;
    }
    const g01 = v[0] != null && v[1] != null ? v[0] - v[1] : 0, g12 = v[1] != null && v[2] != null ? v[1] - v[2] : 0;
    if (g01 > 7) c += (g01 - 7) * 0.8;
    if (g12 > 7) c += (g12 - 7) * 0.6;
    for (let i = 0; i < 3; i++) if (v[i] != null && v[i] === v[i + 1]) c += 10;
    if (m != null && !T.chordPcs(ch, true).includes(mod(m, 12))) {
      for (let i = 0; i < 4; i++) {
        if (i === slot.mv || v[i] == null) continue;
        const iv = mod(Math.abs(v[i] - m), 12);
        if (iv === 1 || iv === 11) c += 8;
      }
    }
    if (slot.mode === 'pad' && slot.melMin != null) {
      const below = slot.mv + 1, above = slot.mv - 1;
      if (below <= 3 && v[below] != null && v[below] > slot.melMin) c += (v[below] - slot.melMin) * 2;
      if (above >= 0 && v[above] != null && v[above] < slot.melMax) c += (slot.melMax - v[above]) * 2;
    }
    if (ctx.seed) c += hash([ctx.seed, idx, ...v.map(x => x == null ? -1 : x)]) * 7;
    return c;
  }

  const perfect = x => x % 12 === 0 || x % 12 === 7;
  // difficoltà: 0 facile, 1 media, 2 impegnativa
  function transCost(ctx, P, C, prevSlot, slot, afterRest) {
    let c = 0;
    const w = afterRest ? 0.4 : 1, D = ctx.diff;
    const mvA = prevSlot.mv, mvB = slot.mv;
    for (let i = 0; i < 4; i++) {
      if (P[i] == null || C[i] == null) continue;
      if (i === mvA || i === mvB) continue;
      const d = Math.abs(C[i] - P[i]);
      if (i === 3) {
        let x = 0.35 * d + (d === 6 ? 8 : 0) + (d > 12 ? 40 : 0) + (D === 0 ? (d > 7 ? 15 : 0) + (d === 6 ? 10 : 0) : 0);
        if (d > 2 && (!ctx.scale.has(mod(C[i], 12)) || !ctx.scale.has(mod(P[i], 12)))) x += [14, 5, 1][D];
        c += w * x; continue;
      }
      let x = d;
      if (d > 4) x += (d - 4) * 2.5;
      if (d > 7) x += (d - 7) * 5;
      if (d > 12) x += 60;
      if (d === 6) x += 6;
      if (D === 0) { if (d > 5) x += 25; if (d === 6) x += 14; }
      else if (D === 2 && d > 4) x *= 0.8;
      // note cromatiche: si raggiungono e si lasciano per grado congiunto (una terza va ancora bene)
      if (d > 2) {
        const far = d > 4 ? 1 : 0.3;
        if (!ctx.scale.has(mod(C[i], 12))) x += [20, 8, 2][D] * far;
        if (!ctx.scale.has(mod(P[i], 12))) x += [12, 5, 1][D] * far;
      }
      // tensioni (note aggiunte, sesta, settima non di dominante): preparate e risolte per grado
      if (slot.tens && slot.tens.has(mod(C[i], 12)) && d > 2) x += [20, 6, 1][D];
      if (prevSlot.tens && prevSlot.tens.has(mod(P[i], 12)) && d > 2) x += [12, 4, 1][D];
      c += w * x;
    }
    if (afterRest) return c;
    // la melodia arriva al cambio d'accordo dall'ultima nota che ha cantato, non dalla prima
    const lm = prevSlot.lastMel != null && P[mvA] != null ? prevSlot.lastMel : null;
    const pv = i => (i === mvA && lm != null ? lm : P[i]);
    for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) {
      const pi = pv(i), pj = pv(j);
      if (pi == null || pj == null || C[i] == null || C[j] == null) continue;
      if (pi === C[i] && pj === C[j]) continue;
      const a = Math.abs(pi - pj), b = Math.abs(C[i] - C[j]);
      if (!perfect(a) || !perfect(b) || a % 12 !== b % 12) continue;
      const di = Math.sign(C[i] - pi), dj = Math.sign(C[j] - pj);
      if (di !== 0 && di === dj) c += 70;
      else if (di !== 0 && dj !== 0) c += 25;
      else c += 10;
    }
    if (P[0] != null && C[0] != null && P[3] != null && C[3] != null) {
      const ds = C[0] - pv(0), db = C[3] - P[3];
      if (Math.sign(ds) === Math.sign(db) && ds !== 0 && perfect(C[0] - C[3]) && Math.abs(ds) > 2) c += 15;
    }
    for (let i = 0; i < 3; i++) {
      if (P[i] == null || C[i] == null || P[i + 1] == null || C[i + 1] == null) continue;
      if (C[i] < P[i + 1] || C[i + 1] > P[i]) c += 12;
    }
    // canto popolare: la voce vicina alla melodia la segue a terze o seste parallele
    if (slot.colore >= 1 && mvA === mvB) {
      const m = mvB, j = m === 2 ? 1 : m + 1;
      if (P[m] != null && C[m] != null && P[j] != null && C[j] != null) {
        const a = Math.abs(P[m] - P[j]), b = Math.abs(C[m] - C[j]), dm = C[m] - P[m], dj = C[j] - P[j];
        if ([3, 4, 8, 9].includes(a) && [3, 4, 8, 9].includes(b) && dm !== 0 && Math.sign(dm) === Math.sign(dj) && Math.abs(dj) <= 2) c -= slot.colore >= 2 ? 6 : 4;
      }
    }
    const pc = prevSlot.ch, cc = slot.ch;
    if (pc && cc && pc !== cc) {
      const tonic = ctx.tonic, lt = mod(tonic + 11, 12);
      const pr = mod(pc.root - tonic, 12), cr = mod(cc.root - tonic, 12);
      const skip = i => i === mvA || i === mvB || P[i] == null || C[i] == null;
      if ((pr === 7 || pr === 11) && (cr === 0 || cr === 9)) {
        for (let i = 0; i < 3; i++) {
          if (skip(i)) continue;
          if (mod(P[i], 12) === lt && C[i] - P[i] !== 1) c += i === 0 ? 12 : 4;
        }
      } else if (mod(cc.root - pc.root, 12) === 5 && pc.tones.some(t => t.role === 'third' && t.iv === 4) && pc.tones.some(t => t.role === 'sev' && t.iv === 10)) {
        // dominante secondaria: la sua terza sale di semitono
        const l2 = mod(pc.root + 4, 12);
        for (let i = 0; i < 3; i++) {
          if (skip(i)) continue;
          if (mod(P[i], 12) === l2 && C[i] - P[i] !== 1) c += i === 0 ? 10 : 4;
        }
      }
      const s7 = pc.tones.find(t => t.role === 'sev');
      if (s7 && pc.sym !== cc.sym) {
        const spc = mod(pc.root + s7.iv, 12);
        for (let i = 0; i < 4; i++) {
          if (skip(i)) continue;
          if (mod(P[i], 12) !== spc) continue;
          const dd = C[i] - P[i];
          if (!(dd === -1 || dd === -2 || dd === 0)) c += i === 3 ? 5 : 10;
        }
      }
    }
    return c;
  }

  // tensioni di un accordo: note aggiunte, sesta, settima degli accordi che non sono di dominante
  function tensionPcs(ch) {
    if (!ch || ch.nc) return null;
    const dom = ch.tones.some(t => t.role === 'third' && t.iv === 4) && ch.tones.some(t => t.role === 'sev' && t.iv === 10);
    const out = new Set();
    for (const t of ch.tones) if (t.role === 'ext' || t.role === 'sixth' || (t.role === 'sev' && !dom && t.iv !== 9)) out.add(mod(ch.root + t.iv, 12));
    return out.size ? out : null;
  }
  function keyScale(song) {
    const tonic = T.keyTonic(song.key), minor = song.key.mode === 'minor';
    const sc = (minor ? [0, 2, 3, 5, 7, 8, 10, 9, 11] : [0, 2, 4, 5, 7, 9, 11]).map(x => mod(tonic + x, 12));
    return new Set(sc);
  }

  // prima coppia di note in moto parallelo di quinta o ottava che coinvolge un abbellimento: {s, v} da togliere
  function ornParallels(voices, slots) {
    const ornAt = new Map();
    for (const s of slots) if (s.orn) for (const v in s.orn) for (const p of s.orn[v]) { ornAt.set(p.t + ':' + v, { s, v }); ornAt.set(s.end + ':' + v, ornAt.get(s.end + ':' + v) || { s, v }); }
    if (!ornAt.size) return null;
    const pts = new Set();
    voices.forEach(v => v.forEach(e => pts.add(e.start)));
    const ts = [...pts].sort((a, b) => a - b);
    const idx = voices.map(() => 0);
    const at = (v, t) => { const evs = voices[v]; let k = idx[v]; while (k + 1 < evs.length && evs[k + 1].start <= t) k++; idx[v] = k; const e = evs[k]; return e && e.start <= t && t < e.start + e.dur ? e.midi : null; };
    let P = voices.map((_, v) => at(v, ts[0]));
    for (let k = 1; k < ts.length; k++) {
      const t = ts[k], C = voices.map((_, v) => at(v, t));
      for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) {
        if (P[i] == null || P[j] == null || C[i] == null || C[j] == null || P[i] === P[j]) continue;
        if (P[i] === C[i] || P[j] === C[j]) continue;
        const a = Math.abs(P[i] - P[j]) % 12, b = Math.abs(C[i] - C[j]) % 12;
        if ((a === 7 || a === 0) && a === b && Math.sign(C[i] - P[i]) === Math.sign(C[j] - P[j])) {
          const hit = ornAt.get(t + ':' + i) || ornAt.get(t + ':' + j);
          if (hit) return hit;
        }
      }
      P = C;
    }
    return null;
  }

  // ---------- abbellimenti: ritardi e note di passaggio nelle voci che non hanno la melodia ----------
  // quanto dura la prima parte di un momento che si divide in due (null se è troppo breve)
  function splitAt(len) {
    if (len >= 8 && len % 8 === 0) return len / 2;
    if (len >= 8 && len % 4 === 0) return len - 4;
    if (len === 6) return 4;
    if (len === 4) return 2;
    return null;
  }
  function ornament(song, ctx, chain) {
    const D = ctx.diff, bars = allBars(song), bl = barLen(song);
    const barOf = t => { let b = 0; while (b + 1 < bars.length && bars[b + 1] <= t) b++; return b; };
    const melIn = (s, e) => song.melody.filter(n => n.start < e && n.start + n.dur > s);
    const clash = (a, b) => { const x = mod(a - b, 12); return x === 1 || x === 11; };
    const cnt = {};
    const room = (key, max) => { cnt[key] = cnt[key] || 0; return cnt[key] < max; };
    const take = key => { cnt[key] = (cnt[key] || 0) + 1; };
    // 1. ritardi 4-3 e 9-8 quando cambia l'accordo
    const sus = [];
    for (let k = 1; k < chain.length; k++) {
      const node = chain[k], prev = chain[k - 1], s = node.slot, ps = prev.slot;
      if (node.afterRest || s.colore < 2 || !s.ch || !ps.ch || s.ch === ps.ch || s.ch.sym === ps.ch.sym) continue;
      const len = s.end - s.start, sp = splitAt(len);
      if (!sp || len < (D === 0 ? 8 : 4)) continue;
      const P = ps.voicing, C = s.voicing, bass = C[3];
      if (bass == null) continue;
      const pcs = new Set(s.ch.tones.map(t => mod(s.ch.root + t.iv, 12)));
      for (let i = 0; i < 3; i++) {
        if (i === s.mv || i === ps.mv || P[i] == null || C[i] == null) continue;
        const p = P[i], q = C[i], step = p - q;
        if (step !== 1 && step !== 2) continue;
        if (pcs.has(mod(p, 12))) continue;
        const ib = mod(p - bass, 12), qb = mod(q - bass, 12);
        const kind = ib === 5 && (qb === 3 || qb === 4) ? '4-3' : ib === 2 && qb === 0 && D >= 1 ? '9-8' : null;
        if (!kind) continue;
        let ok = true;
        for (let j = 0; j < 4 && ok; j++) {
          if (j === i || C[j] == null) continue;
          if (j !== 3 && mod(C[j], 12) === mod(q, 12)) ok = false;
          if (clash(C[j], p)) ok = false;
        }
        for (const n of melIn(s.start, s.start + sp)) if (mod(n.midi, 12) === mod(q, 12) || clash(n.midi, p)) ok = false;
        if (!ok) continue;
        const rel = mod(s.ch.root - ctx.tonic, 12);
        sus.push({ s, i, p, q, sp, score: (rel === 7 ? 3 : 0) + (kind === '4-3' ? 1 : 0) - k * 0.001 });
      }
    }
    sus.sort((a, b) => b.score - a.score);
    for (const x of sus) {
      if (x.s.orn && x.s.orn[x.i]) continue;
      const per = x.s.colore >= 3 ? 1 : 2, key = 'r' + Math.floor(barOf(x.s.start) / per);
      if (!room(key, 1)) continue;
      take(key);
      x.s.orn = x.s.orn || {};
      x.s.orn[x.i] = [{ t: x.s.start, midi: x.p }, { t: x.s.start + x.sp, midi: x.q }];
    }
    // 2. note di passaggio quando una voce salta di terza (o, con il colore più forte, passaggi cromatici)
    const pass = [];
    for (let k = 1; k < chain.length; k++) {
      const node = chain[k], prev = chain[k - 1], s = node.slot, ps = prev.slot;
      if (node.afterRest || ps.colore < 1) continue;
      const len = ps.end - ps.start, sp = splitAt(len);
      if (!sp || len < (ps.mode === 'homo' && ps.colore < 2 ? 8 : 4)) continue;
      const P = ps.voicing, C = s.voicing, t0 = ps.start + sp;
      const mel = melIn(t0, ps.end), melEnd = melIn(ps.end - 1, ps.end)[0];
      for (let i = 0; i < 4; i++) {
        if (i === s.mv || i === ps.mv || P[i] == null || C[i] == null) continue;
        if (i !== 3 && (ps.colore < 2 || D === 0)) continue;
        if (ps.orn || (s.orn && s.orn[i])) continue;
        const d = C[i] - P[i], ad = Math.abs(d), dir = Math.sign(d);
        let x = null, chroma = false;
        if (ad === 3 || ad === 4) {
          const opts = ad === 4 ? [2, 1, 3] : [2, 1];
          for (const o of opts) { const y = P[i] + dir * o; if (ctx.scale.has(mod(y, 12))) { x = y; break; } }
        } else if (ad === 2 && ps.colore >= 3 && D >= 1) { x = P[i] + dir; chroma = true; }
        if (x == null) continue;
        let ok = true;
        for (const n of mel) if (clash(n.midi, x) || n.midi === x) ok = false;
        for (let j = 0; j < 4 && ok; j++) {
          if (j === i || P[j] == null || C[j] == null) continue;
          const a = j === ps.mv ? (melEnd ? melEnd.midi : P[j]) : P[j];
          if (j !== ps.mv && clash(a, x)) ok = false;
          const iv1 = Math.abs(x - a), iv2 = Math.abs(C[i] - C[j]);
          if (perfect(iv1) && perfect(iv2) && iv1 % 12 === iv2 % 12 && Math.sign(C[j] - a) === Math.sign(C[i] - x) && C[j] !== a) ok = false;
        }
        if (i < 3 && P[i + 1] != null && x <= P[i + 1]) ok = false;
        if (i > 0 && i - 1 !== ps.mv && P[i - 1] != null && x >= P[i - 1]) ok = false;
        if (!ok) continue;
        pass.push({ ps, i, x, sp, score: (i === 3 ? 3 : 0) + (chroma ? 1 : 0) - k * 0.001 });
      }
    }
    pass.sort((a, b) => b.score - a.score);
    for (const y of pass) {
      if (y.ps.orn) continue;
      const b = barOf(y.ps.start), max = [0, 1, 2, 3][y.ps.colore];
      if (!room('p' + b, max) || !room('p' + b + 'v' + y.i, 1)) continue;
      take('p' + b); take('p' + b + 'v' + y.i);
      y.ps.orn = y.ps.orn || {};
      y.ps.orn[y.i] = [{ t: y.ps.start, midi: y.ps.voicing[y.i] }, { t: y.ps.start + y.sp, midi: y.x }];
    }
  }

  function harmonize(song, opts) {
    opts = Object.assign({ mode: 'homo', melVoice: 0, preset: 'amatoriale', inv: true, ext: false, seed: 0, padSyl: 'Uh', diff: 1, colore: 0 }, opts || {});
    const preset = PRESETS[opts.preset] || PRESETS.amatoriale;
    const secs = makeSections(song, opts);
    const ctx = { ranges: preset.ranges, centers: preset.centers, inv: opts.inv, seed: opts.seed, tonic: T.keyTonic(song.key), diff: Math.max(0, Math.min(2, opts.diff | 0)), scale: keyScale(song) };
    const slots = buildSlots(song, opts, secs);
    const warnings = [];
    let nPlay = 0;
    for (const sl of slots) if (!sl.rest) nPlay++;
    const K = nPlay > 160 ? 100 : 160;
    let prev = null, prevSlot = null, gap = false;
    const chain = [];
    slots.forEach((slot, idx) => {
      if (slot.rest) { gap = true; return; }
      slot.tens = tensionPcs(slot.ch);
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
    if (opts.ornaments !== false) ornament(song, ctx, chain);
    analyse(song, ctx, chain, warnings, secs);
    let voices = buildVoices(song, slots, opts, secs);
    for (let round = 0; round < 12; round++) {
      const bad = ornParallels(voices, slots);
      if (!bad) break;
      delete bad.s.orn[bad.v];
      voices = buildVoices(song, slots, opts, secs);
    }
    return { voices, slots, warnings, ranges: preset.ranges, preset, melVoice: secs[0].mv, sections: secs, opts };
  }

  function analyse(song, ctx, chain, warnings, secs) {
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
    for (const sc of secs) {
      const r = ctx.ranges[sc.mv], nm = VOICE_NAMES[sc.mv].toLowerCase();
      const mel = song.melody.filter(n => n.start >= sc.start && n.start < sc.end);
      const low = mel.filter(n => n.midi < r[0]), high = mel.filter(n => n.midi > r[1]);
      if (low.length) warnings.push({ kind: 'warn', t: low[0].start, msg: 'La melodia scende sotto l\'estensione dei ' + nm + ' (' + low.length + (low.length === 1 ? ' nota)' : ' note)') });
      if (high.length) warnings.push({ kind: 'warn', t: high[0].start, msg: 'La melodia sale sopra l\'estensione dei ' + nm + ' (' + high.length + (high.length === 1 ? ' nota)' : ' note)') });
    }
    warnings.sort((a, b) => a.t - b.t);
    for (const w of warnings) w.pos = posLabel(song, w.t);
  }

  function buildVoices(song, slots, opts, secs) {
    const fifths = song.key.fifths;
    const voices = [[], [], [], []];
    for (let i = 0; i < 4; i++) {
      const out = voices[i];
      const rest = (s, d) => { const prev = out[out.length - 1]; if (prev && prev.midi == null && prev.start + prev.dur === s) prev.dur += d; else out.push({ start: s, dur: d, midi: null }); };
      for (const sc of secs) {
        if (sc.mv === i) {
          // la melodia, con il suo ritmo
          let t = sc.start;
          for (const n of song.melody) {
            if (n.start < sc.start || n.start >= sc.end) continue;
            if (n.start > t) rest(t, n.start - t);
            const dur = Math.min(n.dur, sc.end - n.start);
            out.push({ start: n.start, dur, midi: n.midi, spell: n.spell || T.spellInKey(n.midi, fifths), lyric: n.lyric || null, mel: true });
            t = n.start + dur;
          }
          if (t < sc.end) rest(t, sc.end - t);
          continue;
        }
        for (const s of slots) {
          if (s.start < sc.start || s.start >= sc.end) continue;
          const dur = s.end - s.start;
          const p = s.rest || !s.voicing ? null : s.voicing[i];
          if (p == null) { rest(s.start, dur); continue; }
          const pad = s.mode === 'pad';
          let lyric = pad ? null : s.lyric;
          const pieces = s.orn && s.orn[i] ? s.orn[i] : [{ t: s.start, midi: p }];
          pieces.forEach((pc, k) => {
            const st0 = pc.t, en = k + 1 < pieces.length ? pieces[k + 1].t : s.end;
            const prev = out[out.length - 1];
            if (k === 0) {
              const hold = prev && prev.midi === pc.midi && prev.start + prev.dur === st0 && (pad || !lyric);
              if (hold) { prev.dur += en - st0; return; }
              const ly = pad ? (opts.padSyl ? { text: opts.padSyl, syl: 'single' } : null) : lyric;
              out.push({ start: st0, dur: en - st0, midi: pc.midi, spell: T.spellInChord(pc.midi, s.ch, fifths), lyric: ly });
            } else {
              out.push({ start: st0, dur: en - st0, midi: pc.midi, spell: T.spellInChord(pc.midi, s.ch, fifths), lyric: null, melisma: !pad && !!lyric, orn: true });
            }
          });
        }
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

  S.engine = { harmonize, buildSlots, makeSections, keyScale, transposeSong, suggestTranspose, PRESETS, VOICE_NAMES, barLen, beatLen, allBars, hasPickup, posLabel, chordAt };
})(globalThis.SATB = globalThis.SATB || {});
