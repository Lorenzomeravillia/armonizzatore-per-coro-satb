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

  // ---------- voci che cantano ed estensioni ----------
  // voci: { on: [S, A, T, B] (true: la voce armonizza), ranges: [[da, a] o null per voce] } (null: tutte, del preset).
  // La voce con la melodia canta sempre. Estensioni a scelta (in semitoni MIDI) al posto di quelle del preset.
  function voiceSetup(presetName, voci) {
    const preset = PRESETS[presetName] || PRESETS.amatoriale;
    const on = [0, 1, 2, 3].map(i => !(voci && voci.on && voci.on[i] === false));
    const ranges = preset.ranges.map((r, i) => {
      const c = voci && voci.ranges && voci.ranges[i];
      return c && c[1] - c[0] >= 5 ? [c[0] | 0, c[1] | 0] : r.slice();
    });
    const centers = ranges.map((r, i) => ranges[i] === preset.ranges[i] || (r[0] === preset.ranges[i][0] && r[1] === preset.ranges[i][1]) ? preset.centers[i] : Math.round(r[0] + (r[1] - r[0]) * 0.45));
    return { preset, on, ranges, centers, red: on.some(x => !x) };
  }
  // le voci di una strofa dall'alto in basso: con tutte e quattro l'ordine del coro; con meno voci la melodia sta
  // sopra le altre (pos 'sotto': le voci armonizzano sotto) o sotto (pos 'sopra')
  function voiceOrder(mv, pos, on) {
    const act = [0, 1, 2, 3].filter(i => i === mv || on[i]);
    if (act.length === 4 || coroOf(mv, on)) return act;
    const h = act.filter(i => i !== mv);
    return pos === 'sopra' ? h.concat([mv]) : [mv].concat(h);
  }
  // coro senza accompagnamento con meno voci: almeno tre, con i bassi che non hanno la melodia. Le voci stanno
  // nell'ordine del coro, i bassi fanno il basso e le altre completano l'accordo (come nella scrittura a tre
  // voci SAB); con meno voci in altro modo (una seconda voce, o tre senza bassi) si scrive per voci con
  // l'accompagnamento, che suona il basso
  function coroOf(mv, on) {
    const act = [0, 1, 2, 3].filter(i => i === mv || on[i]);
    return act.length === 4 || (act.length === 3 && act.includes(3) && mv !== 3);
  }
  // le voci di una strofa: on (chi canta, la melodia sempre), order (dall'alto in basso), red (con meno voci,
  // per l'accompagnamento), part (coro con meno di quattro voci)
  function secVoices(mv, pos, on) {
    on = [0, 1, 2, 3].map(i => i === mv || !!(on && on[i] !== false));
    const order = voiceOrder(mv, pos, on), coro = coroOf(mv, on);
    return { on, order, red: !coro, part: coro && order.length < 4 };
  }

  // ---------- sezioni (strofe): voce della melodia, stile e colore di ciascuna ----------
  function secIndex(secs, t) { let k = 0; for (let i = 0; i < secs.length; i++) if (secs[i].start <= t) k = i; return k; }
  // bom bom: i bassi battono i tempi su «bom» mentre le altre voci cantano (le parole o l'accordo tenuto); solo
  // con il coro a quattro voci e quando i bassi non hanno la melodia
  const bomOf = sc => !!sc.bom && !sc.red && sc.mv !== 3;
  function makeSections(song, opts) {
    const src = opts.sections && opts.sections.length ? opts.sections : [{ start: 0, end: song.end, mv: opts.melVoice, mode: opts.mode, colore: opts.colore || 0 }];
    const on = voiceSetup(opts.preset, opts.voci).on;
    const secs = src.map(sc => Object.assign({ mv: 0, mode: 'homo', colore: 0, pos: 'sotto', pop: 0, bom: false, inno: false }, sc));
    // le voci di ogni strofa (sc.voci: quattro sì/no), o quelle del coro intero (opts.voci)
    for (const sc of secs) { const x = secVoices(sc.mv, sc.pos, Array.isArray(sc.voci) ? sc.voci : on); sc.order = x.order; sc.red = x.red; sc.part = x.part; }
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
    // dove la melodia tace per almeno una battuta (introduzione, interludio, finale strumentale) le altre voci
    // cantano lo stesso l'accordo, su «Uh»; le pause più corte (i respiri tra le frasi) restano pause
    const bl = barLen(song), gaps = [];
    if (opts.fill !== false) {
      let t = 0;
      for (const n of song.melody) { if (n.start - t >= bl) gaps.push([t, n.start]); t = Math.max(t, n.start + n.dur); }
      if (end - t >= bl) gaps.push([t, end]);
    }
    const inGap = (s, e) => gaps.some(g => s >= g[0] && e <= g[1]);
    const slots = [];
    for (let i = 0; i + 1 < pts.length; i++) {
      const s = pts[i], e = pts[i + 1];
      if (e <= s) continue;
      const si = secIndex(secs, s), sc = secs[si];
      const ch = chordAt(song, s);
      let rest = !ch || ch.nc;
      const sounding = melAt(song, s);
      let noMel = false;
      if (sc.mode === 'homo' && !sounding) { if (!rest && !sc.red && inGap(s, e)) noMel = true; else rest = true; }
      const slot = { noMel, start: s, end: e, ch, rest, ref: null, lyric: null, melMin: null, melMax: null, sec: si, mv: sc.mv, mode: sc.mode, colore: sc.colore, pop: Math.max(0, Math.min(3, sc.pop | 0)), ext: !!opts.ext || sc.colore >= 1 || !!sc.red, order: sc.order || [0, 1, 2, 3], red: !!sc.red, part: !!sc.part, bom: bomOf(sc), inno: !!sc.inno && !sc.red };
      if (noMel) { slot.pop = 0; slot.refLong = false; slot.lastMel = null; }
      else if (!rest) {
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
        // la nota della melodia all'attacco dura almeno un quarto (si sente come accordo, non come passaggio)
        slot.refLong = !!sounding && sounding.start + sounding.dur - s >= 4;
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

  // ---------- carattere popolare ----------
  // 0 classico, 1 a terze, 2 popolare, 3 a orecchio. La seconda voce è quella vicina alla melodia (sotto i
  // soprani i contralti, sotto i contralti i tenori, sopra i tenori i contralti; con meno voci quella accanto):
  // la segue a terze (o seste) diatoniche, anche dove la terza non è nell'accordo, come nei cori popolari
  function secondOf(slot) {
    const m = slot.mv, ord = slot.order || [0, 1, 2, 3];
    const k = ord.indexOf(m);
    if (slot.red) { const j = ord[k + 1] != null ? ord[k + 1] : ord[k - 1]; return j == null ? null : j; }
    // nel coro la voce accanto, sotto; sopra se sotto ci sono i bassi (che fanno il basso)
    const j = ord[k + 1] != null && ord[k + 1] !== 3 ? ord[k + 1] : ord[k - 1];
    return j == null || j === 3 ? null : j;
  }
  // la seconda voce sta sotto la melodia?
  function secondBelow(slot, j) { const ord = slot.order || [0, 1, 2, 3]; return ord.indexOf(j) > ord.indexOf(slot.mv); }
  // terze e seste diatoniche (nella scala) dalla nota m, sotto o sopra
  // (sc: la scala del momento, vedi popScale)
  function diaThirds(ctx, m, below, sixths, sc) {
    const out = [], S = sc || ctx.scale;
    for (const d of sixths === false ? [3, 4] : [3, 4, 8, 9]) { const p = below ? m - d : m + d; if (S.has(mod(p, 12))) out.push(p); }
    return out;
  }
  // la scala del momento: nel minore il sesto e il settimo grado seguono l'accordo (Fa diesis e Sol diesis
  // sulla dominante, Fa e Sol altrove); una nota alterata dell'accordo (il Fa diesis di Re7 in Do) prende il
  // posto della nota della scala con lo stesso nome
  function popScale(ctx, slot) {
    if (slot.psc) return slot.psc;
    const ch = slot.ch, t = ctx.tonic;
    if (!ch || ch.nc) return (slot.psc = ctx.scale);
    const pcs = T.chordPcs(ch, true), has = x => pcs.includes(mod(t + x, 12));
    let deg = ctx.minor ? [0, 2, 3, 5, 7] : [0, 2, 4, 5, 7, 9, 11];
    if (ctx.minor) { const sev = has(11) ? 11 : 10, six = has(9) ? 9 : has(8) ? 8 : sev === 11 ? 9 : 8; deg = deg.concat([six, sev]); }
    const sc = new Set(deg.map(x => mod(t + x, 12)));
    for (const c of pcs) if (!sc.has(c)) {
      const L = T.spellInChord(60 + c, ch, ctx.fifths).step;
      for (const p of [...sc]) if (!pcs.includes(p) && T.spellInKey(60 + p, ctx.fifths).step === L) sc.delete(p);
      sc.add(c);
    }
    return (slot.psc = sc);
  }
  const POPW = {
    third: [0, 14, 18, 22], sixth: [0, 8, 10, 12], other: [0, 6, 9, 12],   // seconda voce: premio a terze e seste
    nct: [0, 14, 8, 3],                                                    // seconda voce fuori accordo su nota dell'accordo
    par: [1, 1, 0.3, 0.05], lead: [1, 1, 0.4, 0.2],                        // quinte e ottave parallele, sensibile e settima
  };
  // quanto piace (o no) la disposizione v al carattere popolare della strofa
  function popCost(ctx, slot, v) {
    const P = slot.pop;
    if (!P || slot.ref == null) return 0;
    let c = 0;
    const j = secondOf(slot), m = slot.ref, x = j == null ? null : v[j];
    if (x != null) {
      const below = secondBelow(slot, j), d = below ? m - x : x - m;
      const pcs = T.chordPcs(slot.ch, true), inCh = pcs.includes(mod(x, 12)), melIn = pcs.includes(mod(m, 12));
      const dia = popScale(ctx, slot).has(mod(x, 12));
      if ((d === 3 || d === 4) && dia) c -= POPW.third[P];
      else if ((d === 8 || d === 9) && dia) c -= POPW.sixth[P];
      else c += POPW.other[P];
      if (!inCh) {
        c += melIn ? POPW.nct[P] : 0;
        // nel colore Semplice niente note di colore: se la melodia sta nell'accordo ci sta anche la seconda voce
        // (il Mi sopra il Do di un accordo di Fa è la settima maggiore); fuori accordo solo quando lo è anche la
        // melodia, come nota di passaggio a terze con lei
        if (melIn && !slot.colore) c += 300;
        // la sesta aggiunta (il La sopra un accordo di Do) solo dal colore Ricco: prima suona poco popolare; dove si
        // sente come accordo (in battere o su una nota da un quarto in su), non sulle crome di passaggio a terze
        else if (melIn && slot.colore < 2 && (slot.down || slot.refLong) && mod(x - slot.ch.root, 12) === 9) c += 300;   // colore della voce 2: Ricco
        // negli altri colori la seconda voce può aggiungere colore (il Mi su Fa), ma non una nota mezzo tono sopra
        // una nota dell'accordo o sopra il basso (il Do sull'accordo di Mi, una nona minore sopra il Si)
        else if (melIn && pcs.some(q => mod(x - q, 12) === 1)) c += 300;
        // mai una nona minore sopra il basso, nemmeno sulla nota di passaggio della melodia (ora che il basso
        // canta una linea e prende anche la terza dell'accordo)
        if (v[3] != null && mod(x - v[3], 12) === 1) c += 300;
        // sulle note lunghe e sull'ultimo accordo la seconda voce sta nell'accordo
        if (slot.end - slot.start >= 8) c += 12;
        if (slot.last) c += 60;
        // anche sul primo accordo della strofa e sulla nota tenuta delle voci tenute (da lì partono le terze)
        if (slot.first) c += 30;
        if (slot.mode === 'pad') c += 80;
      }
    }
    // il basso, come negli arrangiamenti per coro popolare presi a modello: sulla fondamentale dove l'accordo cambia e alla
    // fine, altrimenti libero di cantare una linea (rivolti per andare per grado, fondamentale e quinta
    // alternate sullo stesso accordo)
    const b = v[3];
    if (!slot.red && b != null && slot.ch.bass == null) {
      const t = T.toneOfPc(slot.ch, mod(b, 12)), role = t ? t.role : null;
      if (slot.last || slot.first) { if (role !== 'root') c += 30; }
      else if (slot.chg) {
        // sulla nota lunga dove arriva l'accordo (la fine di una frase) la fondamentale
        // (con le voci tenute l'accordo dura: anche lì la fondamentale)
        const long = slot.end - slot.start >= 8 || slot.mode === 'pad';
        if (role === 'third') c += long ? 16 : 4; else if (role === 'fifth') c += long ? 30 : 6;
      }
      else if (role === 'fifth') c -= 14;
    }
    return c;
  }

  // ---------- generazione delle disposizioni possibili ----------
  function genCands(ctx, slot, relax) {
    const melVoice = slot.mv, ch = slot.ch, ref = slot.ref;
    // l'estensione si allarga un poco solo con il coro completo: con meno voci è quella scelta da chi canta
    const widen = relax >= 2 && !slot.red ? 2 : 0;
    const ranges = ctx.ranges.map(r => [r[0] - widen, r[1] + widen]);
    const upperPcs = new Set(ch.tones.filter(t => t.role !== 'bass' && (slot.ext || t.role !== 'ext')).map(t => mod(ch.root + t.iv, 12)));
    let bassPcs;
    if (ch.bass != null) bassPcs = [ch.bass];
    else {
      bassPcs = [ch.root];
      // bom bom: il basso batte la fondamentale (e la quinta in mezzo, la scrive buildVoices)
      if (ctx.inv && !slot.bom) for (const t of ch.tones) if (['third', 'fifth', 'sev'].includes(t.role)) bassPcs.push(mod(ch.root + t.iv, 12));
    }
    const order = slot.order || [0, 1, 2, 3], red = !!slot.red;
    const lists = [0, 1, 2, 3].map(i => {
      if (!order.includes(i)) return [null];
      if (i === melVoice) return [slot.noMel ? null : ref];
      // la voce che raddoppia la melodia all'ottava (se tutta la melodia del momento ci sta); sull'ultimo accordo
      // canta la sua nota, perché l'accordo finale sia completo
      if (i === slot.dblV && ref != null && !slot.last) {
        const o = i > melVoice ? -12 : 12, lo = (slot.melMin != null ? slot.melMin : ref) + o, hi = (slot.melMax != null ? slot.melMax : ref) + o;
        if (lo >= ranges[i][0] - 2 && hi <= ranges[i][1] + 2) return [ref + o];
      }
      // con meno voci nessuna fa il basso (lo suona l'accompagnamento): tutte prendono le note dell'accordo
      const pcs = red ? [...upperPcs] : i === 3 ? bassPcs : [...upperPcs];
      const out = [];
      for (let p = ranges[i][1]; p >= ranges[i][0]; p--) if (pcs.includes(mod(p, 12))) out.push(p);
      // carattere popolare, dal colore Leggero: sullo stesso accordo il basso può passare per grado su una nota
      // della scala (la nota di passaggio del basso che canta la sua linea)
      if ((i === 3 || (i === 2 && slot.dblB)) && slot.passOk) {
        const sc = popScale(ctx, slot);
        for (let p = ranges[i][1]; p >= ranges[i][0]; p--) if (sc.has(mod(p, 12)) && !out.includes(p)) out.push(p);
        out.sort((a, b) => b - a);
      }
      // carattere popolare: la seconda voce può prendere la terza o la sesta della melodia anche fuori accordo
      if (slot.pop && ref != null && i === secondOf(slot) && i !== 3) {
        for (const p of diaThirds(ctx, ref, secondBelow(slot, i), undefined, popScale(ctx, slot))) if (p >= ranges[i][0] && p <= ranges[i][1] && !out.includes(p)) out.push(p);
        out.sort((a, b) => b - a);
      }
      return out;
    });
    const res = [], v = [null, null, null, null];
    const maxGap = [relax >= 1 ? 19 : 12, relax >= 1 ? 19 : 12, 24];
    // con meno voci, se la melodia esce dall'estensione e la voce non ci sta sotto (o sopra), all'ultimo tentativo
    // può incrociarla
    const cross = red && relax >= 3;
    // con meno voci la voce sta sotto (o sopra) tutte le note della melodia sull'accordo, senza unisono; se non si
    // può, solo la nota d'attacco (tentativo 1), poi anche all'unisono (2), infine incrociandola (3)
    const span = red && relax === 0, noUni = red && relax <= 1;
    const mLo = span && slot.melMin != null ? slot.melMin : ref, mHi = span && slot.melMax != null ? slot.melMax : ref;
    // nel coro la distanza massima tra due voci vicine: soprani-contralti e contralti-tenori un'ottava (con
    // il basso fino a due); senza la voce in mezzo (soprani e tenori, contralti e bassi) un po' di più
    const pairGap = (a, b) => b - a === 1 ? maxGap[b - 1] : b === 3 ? 24 : relax >= 1 ? 24 : 19;
    const gapMax = k => !red ? pairGap(order[k - 1], order[k]) : (order[k] === melVoice || order[k - 1] === melVoice) ? 40 : k === order.length - 1 ? 24 : maxGap[0];
    (function rec(k, above) {
      if (k === order.length) { res.push(v.slice()); return; }
      const i = order[k];
      for (const p of lists[i]) {
        if (p == null) { v[i] = null; rec(k + 1, above); return; }
        const isMel = i === melVoice, top = isMel ? mHi : p;
        if (above != null && !cross) {
          if (top > above) continue;
          if (noUni && top === above && (isMel || order[k - 1] === melVoice)) continue;
          if (above - p > gapMax(k)) continue;
        }
        if (cross && p === ref && i !== melVoice) continue;
        v[i] = p; rec(k + 1, isMel ? mLo : p);
      }
      v[i] = null;
    })(0, null);
    return res;
  }

  function hash(a) { let h = 2166136261; for (const x of a) { h ^= (x | 0) + 0x9e3779b9; h = Math.imul(h, 16777619); } return ((h >>> 0) % 10000) / 10000; }

  // con una o due voci oltre la melodia, cantate con l'accompagnamento: il colore dell'accordo prima di tutto.
  // Terza (o la nota sospesa), settima o sesta, le note scritte nella sigla (add9, 6, maj7) e la quinta alterata;
  // la fondamentale e la quinta quasi mai (le suona lo strumento), nessuna nota raddoppiata, niente unisono
  // con la melodia. La voce vicina alla melodia le sta a una distanza comoda da cantare insieme.
  function staticCostR(ctx, slot, v, idx) {
    const ch = slot.ch, root = ch.root, m = slot.ref, mv = slot.mv, order = slot.order;
    const harm = order.filter(i => i !== mv);
    let c = 0;
    const pcs = v.filter(x => x != null).map(x => mod(x, 12));
    for (const t of ch.tones) {
      if (t.role === 'bass') continue;
      if (pcs.includes(mod(root + t.iv, 12))) continue;
      if (t.role === 'third' || t.role === 'sus') c += 40;
      else if (t.role === 'sev' || t.role === 'sixth') c += 24;
      else if (t.role === 'ext') c += 12;
      else if (t.role === 'fifth' && t.altered) c += 12;
    }
    const melPc = m != null ? mod(m, 12) : null, seen = {};
    if (melPc != null) seen[melPc] = 1;
    for (const i of harm) {
      const p = v[i];
      if (p == null) continue;
      const pc = mod(p, 12), t = T.toneOfPc(ch, pc), role = t ? t.role : 'nct';
      if (role === 'root') c += 9;
      else if (role === 'fifth') c += t.altered ? 2 : 13;
      else if (role === 'ext') c += 2;
      if (seen[pc]) c += pc === melPc ? (p === m ? 45 : 22) : 18;
      seen[pc] = (seen[pc] || 0) + 1;
      const d = p - ctx.centers[i];
      c += 0.04 * d * d;
    }
    // distanza dalla melodia della voce più vicina (terze, seste, decime vanno bene) e tra le altre voci
    const k = order.indexOf(mv), near = order[k + 1] != null ? order[k + 1] : order[k - 1];
    if (m != null && near != null && v[near] != null) {
      const g = Math.abs(m - v[near]);
      if (g < 3) c += 6;
      if (g > 16) c += (g - 16) * 0.5;
    }
    for (let q = 0; q + 1 < order.length; q++) {
      const a = order[q], b = order[q + 1];
      if (a === mv || b === mv || v[a] == null || v[b] == null) continue;
      const g = v[a] - v[b];
      if (g > 12) c += (g - 12) * 0.6;
    }
    if (m != null && !T.chordPcs(ch, true).includes(melPc)) {
      for (const i of harm) {
        if (v[i] == null) continue;
        const iv = mod(Math.abs(v[i] - m), 12);
        if (iv === 1 || iv === 11) c += 8;
      }
    }
    if (slot.mode === 'pad' && slot.melMin != null) {
      const below = order[k + 1], above = order[k - 1];
      if (below != null && v[below] != null && v[below] > slot.melMin) c += (v[below] - slot.melMin) * 2;
      if (above != null && v[above] != null && v[above] < slot.melMax) c += (slot.melMax - v[above]) * 2;
    }
    if (ctx.seed) c += hash([ctx.seed, idx, ...v.map(x => x == null ? -1 : x)]) * 7;
    return c;
  }

  const CAD = { last: 60, end: 25, pre: 20 };
  function staticCost(ctx, slot, v, idx) {
    if (slot.red) return staticCostR(ctx, slot, v, idx) + popCost(ctx, slot, v);
    const ch = slot.ch, root = ch.root, m = slot.ref;
    let c = 0;
    // tenori col basso (Popolare): all'unisono o all'ottava contano come una voce sola
    const dT = slot.dblB && v[2] != null && v[3] != null && (v[2] - v[3] === 12 || v[2] === v[3]);
    const pcs = v.filter((x, i) => x != null && !(dT && i === 2)).map(x => mod(x, 12));
    const count = {};
    for (const p of pcs) count[p] = (count[p] || 0) + 1;
    const has = iv => count[mod(root + iv, 12)] > 0;
    // basso di passaggio (carattere popolare): la fondamentale l'ha appena cantata, non manca; non stride con
    // nessuna voce
    const bPass = slot.passOk && v[3] != null && !T.chordPcs(ch, true).includes(mod(v[3], 12));
    if (slot.dblV != null && v[slot.dblV] != null && m != null && Math.abs(v[slot.dblV] - m) === 12) c -= slot.last ? 0 : 35;
    if (slot.dblB && v[2] != null && v[3] != null) {
      if (dT) c -= 30;
      else if (slot.passOk && !T.chordPcs(ch, true).includes(mod(v[2], 12))) c += 300;
    }
    if (bPass) {
      c += 6;
      for (let i = 0; i < 3; i++) if (v[i] != null) { const iv = mod(v[i] - v[3], 12); if (iv === 1 || iv === 11 || iv === 6) c += 40; }
    }
    for (const t of ch.tones) {
      if (t.role === 'bass') continue;
      if (has(t.iv)) continue;
      if (t.role === 'root' && bPass) continue;
      if (t.role === 'root') c += 50;
      // (nel coro a tre voci la terza manca più facilmente: pesa di più, anche delle terze del carattere popolare)
      else if (t.role === 'third' || t.role === 'sus') c += slot.part ? 75 : 45;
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
      // Inno: nel primo rivolto si raddoppia volentieri anche la terza (la nota del basso), nel secondo la quinta
      if (slot.inno && v[3] != null && +k === mod(v[3], 12) && (role === 'third' || role === 'fifth')) d = role === 'third' && !minorish ? 1 : 0;
      if (+k === lt && isDom) d += 30;
      else if (role === 'third' && dom7) d += 25; // terza delle dominanti secondarie: è una sensibile
      // Inno: la fondamentale triplicata, senza quinta, va bene (la sensibile che sale alla tonica)
      // (e alla fine di una frase in ogni carattere: la sensibile della cadenza sale e l'accordo resta senza quinta)
      c += d * (n - 1) + (n >= 3 ? ((slot.inno || (ctx.cad && slot.cad)) && role === 'root' ? 5 : 15) * (n - 2) : 0);
    }
    const bassNote = v[3];
    if (bassNote != null && ch.bass == null) {
      const t = T.toneOfPc(ch, mod(bassNote, 12));
      if (t && t.role === 'third') c += slot.inno ? INNO.third : 5;
      // Inno: la quarta e sesta di cadenza (la I in un tempo forte prima della V che va alla I)
      else if (t && t.role === 'fifth') c += slot.c64 ? -INNO.c64 : 22;
      else if (t && t.role === 'sev') c += 14;
      // la cadenza in stato fondamentale: l'ultimo accordo, la fine di una frase e l'accordo che ci arriva
      // (l'ultimo accordo di Inno e del coro a tre voci ha già la sua regola, qui sotto)
      if (ctx.cad && !slot.bom && !slot.c64 && (!t || t.role !== 'root')) c += slot.last ? (slot.inno || slot.part ? 0 : CAD.last) : slot.cad ? CAD.end : slot.preCad ? CAD.pre : 0;
      // Inno: l'accordo finale con la fondamentale al basso (negli inni 97 volte su 100)
      if (slot.inno && slot.last && (!t || t.role !== 'root')) c += 60;
      // coro a tre voci: il basso sta volentieri sulla fondamentale (la terza la prende una voce di sopra) e ci
      // sta sempre sul primo e sull'ultimo accordo della strofa
      else if (slot.part) {
        if (t && t.role === 'third') c += 8;
        if ((slot.last || slot.first) && (!t || t.role !== 'root')) c += 40;
        // e sulla nota lunga dove arriva l'accordo (la fine di una frase)
        else if (slot.chg && slot.end - slot.start >= 8 && (!t || t.role !== 'root')) c += 20;
      }
    }
    for (let i = 0; i < 4; i++) {
      if (i === slot.mv || v[i] == null) continue;
      const d = v[i] - ctx.centers[i];
      c += (i === 3 ? 0.04 : slot.inno ? INNO.center : 0.06) * d * d;
    }
    let g01 = v[0] != null && v[1] != null ? v[0] - v[1] : 0, g12 = v[1] != null && v[2] != null ? v[1] - v[2] : 0;
    // nel coro a tre voci senza contralti: soprani e tenori entro l'ottava
    if (slot.part && v[1] == null && v[0] != null && v[2] != null) g12 = v[0] - v[2] - 5;
    if (g01 > 7) c += (g01 - 7) * 0.8;
    if (g12 > 7) c += (g12 - 7) * 0.6;
    // Inno: le voci di sopra strette (contralti a una terza, quarta o sesta dai soprani, tenori entro l'ottava)
    if (slot.inno) { if (g01 > INNO.gap) c += (g01 - INNO.gap) * INNO.gapW; if (g12 > INNO.gap) c += (g12 - INNO.gap) * INNO.gapW; }
    for (let i = 0; i < 3; i++) if (v[i] != null && v[i] === v[i + 1] && !(dT && i === 2)) c += slot.inno && i === 0 ? 3 : 10;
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
    return c + popCost(ctx, slot, v);
  }

  // carattere popolare, misurato sugli arrangiamenti per coro popolare presi a modello: il basso canta una linea, per grado
  // (o ribattendo, o di quarta, quinta e ottava), volentieri in moto contrario o a decime con la melodia; la
  // nota di passaggio del basso arriva e se ne va per grado; la voce interna (né melodia né seconda voce né
  // basso) tiene la sua nota finché l'accordo non cambia, invece di saltare tra le note dell'accordo
  function popLine(ctx, P, C, prevSlot, slot, m0) {
    let c = 0;
    const b0 = P[3], b1 = C[3];
    if (b0 != null && b1 != null && slot.mv !== 3 && prevSlot.mv !== 3) {
      const d = Math.abs(b1 - b0), db = b1 - b0;
      c += d === 0 ? 0 : d <= 2 ? -4 : d <= 4 ? 4 : d === 5 || d === 7 || d === 12 ? 1 : 6;
      const m1 = C[slot.mv];
      if (m0 != null && m1 != null && d > 0 && d <= 2 && m1 !== m0) {
        if (Math.sign(m1 - m0) !== Math.sign(db)) c -= 2;
        else if ([3, 4].includes(mod(m1 - b1, 12)) && [3, 4].includes(mod(m0 - b0, 12))) c -= 2;
      }
      const pIn = prevSlot.passOk && !T.chordPcs(prevSlot.ch, true).includes(mod(b0, 12));
      const cIn = slot.passOk && !T.chordPcs(slot.ch, true).includes(mod(b1, 12));
      if ((pIn || cIn) && !(d >= 1 && d <= 2)) c += 200;
    }
    const same = prevSlot.ch && slot.ch && prevSlot.ch.sym === slot.ch.sym, j = secondOf(slot);
    if (same) for (let i = 0; i < 3; i++) {
      if (i === slot.mv || i === prevSlot.mv || i === j || P[i] == null || C[i] == null) continue;
      const d = Math.abs(C[i] - P[i]);
      c += d === 0 ? -3 : d <= 2 ? 0 : 5;
    }
    return c;
  }

  const perfect = x => x % 12 === 0 || x % 12 === 7;
  // ---------- Inno ----------
  // misurato su 321 inni a quattro voci dell'Open Hymnal (pubblico dominio): voci di sopra strette, il basso che
  // va per grado con i rivolti, la quarta e sesta di cadenza e quelle di passaggio, sul basso fermo o con il basso
  // che salta alla quinta sullo stesso accordo, la sensibile che sale anche nelle voci interne
  const INNO = { center: 0.035, gap: 9, gapW: 1.5, lead: 7, third: 4, c64: 10, step: 1.5, arp: 10, ped: 12, passIn: 7, passOut: 7, leapOut: 6 };
  function innoBass(P, C, ps, s) {
    const b0 = P[3], b1 = C[3];
    if (b0 == null || b1 == null || !s.ch || !ps.ch || s.ch.nc || ps.ch.nc) return 0;
    const role = (ch, b) => { if (ch.bass != null) return null; const t = T.toneOfPc(ch, mod(b, 12)); return t ? t.role : null; };
    const r0 = role(ps.ch, b0), r1 = role(s.ch, b1), ad = Math.abs(b1 - b0), same = ps.ch.sym === s.ch.sym;
    let c = 0;
    // il basso va per grado dove cambia l'accordo
    if (!same && ad >= 1 && ad <= 2) c -= INNO.step;
    // quarta e sesta: sullo stesso accordo dopo la fondamentale, sul basso fermo, di passaggio
    if (r1 === 'fifth' && !s.c64) {
      if (same && r0 === 'root') c -= INNO.arp;
      else if (!same && ad === 0 && !s.down) c -= INNO.ped;
      else if (!same && ad >= 1 && ad <= 2 && !s.down) c -= INNO.passIn;
    }
    // e se ne va per grado
    if (r0 === 'fifth' && !ps.c64 && !same) c += ad >= 1 && ad <= 2 ? -INNO.passOut : ad > 2 ? INNO.leapOut : 0;
    return c;
  }

  // voci ferme: quando l'accordo resta e la melodia va avanti, negli inni dell'Open Hymnal contralti e tenori
  // ribattono la stessa nota una volta su due (nei corali di Bach una su dieci); il resto lo passano a un'altra
  // nota dell'accordo, di solito in moto contrario alla melodia. Senza questa regola l'app ribatteva otto volte su
  // dieci: la nota ferma costa un poco, e la voce che si muove contro la melodia guadagna
  const STILL = { hold: 4, contr: 1.5 };
  function stillCost(ctx, P, C, ps, s, pv) {
    if (!STILL.hold && !STILL.contr) return 0;
    if (!ps.ch || !s.ch || ps.ch.nc || s.ch.nc || ps.ch.sym !== s.ch.sym || ps.sec !== s.sec || ps.mv !== s.mv) return 0;
    const m = s.mv, m0 = pv(m), m1 = C[m];
    if (m0 == null || m1 == null || m0 === m1) return 0;
    const w = s.inno ? 1 : 0.7;
    let c = 0;
    for (let i = 0; i < 4; i++) {
      if (i === m || P[i] == null || C[i] == null || !lineFree(s, i) || !lineFree(ps, i)) continue;
      const d = C[i] - P[i];
      if (!d) c += STILL.hold * w;
      else if (Math.abs(d) <= 5 && Math.sign(d) !== Math.sign(m1 - m0)) c -= STILL.contr * w;
    }
    return c;
  }

  // difficoltà: 0 facile, 1 media, 2 impegnativa
  function transCost(ctx, P, C, prevSlot, slot, afterRest) {
    let c = 0;
    const w = afterRest ? 0.4 : 1, D = ctx.diff;
    const mvA = prevSlot.mv, mvB = slot.mv;
    for (let i = 0; i < 4; i++) {
      if (P[i] == null || C[i] == null) continue;
      if (i === mvA || i === mvB) continue;
      const d = Math.abs(C[i] - P[i]);
      if (i === 3 && !slot.red) {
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
    if (slot.pop && !slot.red) c += popLine(ctx, P, C, prevSlot, slot, pv(mvA));
    if (slot.inno && prevSlot.inno) c += innoBass(P, C, prevSlot, slot);
    if (!slot.pop && !slot.part) c += stillCost(ctx, P, C, prevSlot, slot, pv);
    for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) {
      const pi = pv(i), pj = pv(j);
      if (pi == null || pj == null || C[i] == null || C[j] == null) continue;
      if (pi === C[i] && pj === C[j]) continue;
      const a = Math.abs(pi - pj), b = Math.abs(C[i] - C[j]);
      if (!perfect(a) || !perfect(b) || a % 12 !== b % 12) continue;
      const di = Math.sign(C[i] - pi), dj = Math.sign(C[j] - pj), pw = POPW.par[slot.pop | 0];
      if (di !== 0 && di === dj) c += 70 * pw;
      else if (di !== 0 && dj !== 0) c += 25 * pw;
      else c += 10 * pw;
    }
    // e dalla nota con cui la melodia ha attaccato l'accordo prima: con una nota di passaggio in mezzo (Do–Si–La
    // sul basso Do–La) le ottave e le quinte si sentono lo stesso, da un tempo all'altro
    if (lm != null && lm !== P[mvA] && mvA === mvB && C[mvA] != null) for (let j = 0; j < 4; j++) {
      if (j === mvA || P[j] == null || C[j] == null || P[j] === C[j]) continue;
      const a = Math.abs(P[mvA] - P[j]), b = Math.abs(C[mvA] - C[j]);
      if (!perfect(a) || !perfect(b) || a % 12 !== b % 12) continue;
      if (Math.sign(C[mvA] - P[mvA]) === Math.sign(C[j] - P[j])) c += 45 * POPW.par[slot.pop | 0];
    }
    // voci esterne e sovrapposizioni, nell'ordine delle voci di questa strofa
    const ord = slot.order || [0, 1, 2, 3], top = ord[0], bot = ord[ord.length - 1];
    if (top !== bot && P[top] != null && C[top] != null && P[bot] != null && C[bot] != null) {
      const ds = C[top] - pv(top), db = C[bot] - P[bot];
      if (Math.sign(ds) === Math.sign(db) && ds !== 0 && perfect(C[top] - C[bot]) && Math.abs(ds) > 2) c += 15 * POPW.par[slot.pop | 0];
    }
    if (String(ord) === String(prevSlot.order || [0, 1, 2, 3])) for (let q = 0; q + 1 < ord.length; q++) {
      const i = ord[q], j = ord[q + 1];
      if (P[i] == null || C[i] == null || P[j] == null || C[j] == null) continue;
      if (C[i] < P[j] || C[j] > P[i]) c += 12;
    }
    // canto popolare: la voce vicina alla melodia la segue a terze o seste parallele (con meno voci sempre: è
    // il suono della seconda voce)
    if ((slot.colore >= 1 || slot.red) && mvA === mvB) {
      const m = mvB, k = ord.indexOf(m);
      const j = slot.red ? (ord[k + 1] != null ? ord[k + 1] : ord[k - 1]) : m === 2 ? 1 : m + 1;
      if (P[m] != null && C[m] != null && P[j] != null && C[j] != null) {
        const a = Math.abs(P[m] - P[j]), b = Math.abs(C[m] - C[j]), dm = C[m] - P[m], dj = C[j] - P[j];
        if ([3, 4, 8, 9, 15, 16].includes(a) && [3, 4, 8, 9, 15, 16].includes(b) && dm !== 0 && Math.sign(dm) === Math.sign(dj) && Math.abs(dj) <= 2) c -= slot.colore >= 2 || slot.red ? 6 : 4;
      }
    }
    // passaggio cromatico scelto tra le idee: serve una voce che vada di un tono, con il semitono in mezzo che
    // non stride con le altre voci né con la melodia e non fa quinte o ottave parallele
    if (slot.chrIn) c += chromOk(ctx, P, C, mvA, mvB, pv) ? -4 : 30;
    // carattere popolare: la seconda voce e la melodia si muovono insieme a terze o seste
    if (slot.pop && mvA === mvB) {
      const j = secondOf(slot), m = mvB;
      if (j != null && P[m] != null && C[m] != null && P[j] != null && C[j] != null) {
        const a = Math.abs(P[m] - P[j]), b = Math.abs(C[m] - C[j]), dm = C[m] - P[m], dj = C[j] - P[j];
        if ([3, 4, 8, 9].includes(a) && [3, 4, 8, 9].includes(b) && Math.sign(dm) === Math.sign(dj) && (dm !== 0 || dj === 0)) c -= [0, 5, 7, 9][slot.pop];
      }
    }
    const pc = prevSlot.ch, cc = slot.ch, lw = POPW.lead[slot.pop | 0];
    if (pc && cc && pc !== cc) {
      const tonic = ctx.tonic, lt = mod(tonic + 11, 12);
      const pr = mod(pc.root - tonic, 12), cr = mod(cc.root - tonic, 12);
      const skip = i => i === mvA || i === mvB || P[i] == null || C[i] == null;
      if ((pr === 7 || pr === 11) && (cr === 0 || cr === 9)) {
        for (let i = 0; i < (slot.red ? 4 : 3); i++) {
          if (skip(i)) continue;
          if (mod(P[i], 12) === lt && C[i] - P[i] !== 1) c += (i === 0 ? 12 : slot.inno ? INNO.lead : 4) * lw;
        }
      } else if (mod(cc.root - pc.root, 12) === 5 && pc.tones.some(t => t.role === 'third' && t.iv === 4) && pc.tones.some(t => t.role === 'sev' && t.iv === 10)) {
        // dominante secondaria: la sua terza sale di semitono
        const l2 = mod(pc.root + 4, 12);
        for (let i = 0; i < (slot.red ? 4 : 3); i++) {
          if (skip(i)) continue;
          if (mod(P[i], 12) === l2 && C[i] - P[i] !== 1) c += (i === 0 ? 10 : 4) * lw;
        }
      }
      const s7 = pc.tones.find(t => t.role === 'sev');
      if (s7 && pc.sym !== cc.sym) {
        const spc = mod(pc.root + s7.iv, 12);
        for (let i = 0; i < 4; i++) {
          if (skip(i)) continue;
          if (mod(P[i], 12) !== spc) continue;
          const dd = C[i] - P[i];
          if (!(dd === -1 || dd === -2 || dd === 0)) c += (i === 3 && !slot.red ? 5 : 10) * lw;
        }
      }
    }
    return c;
  }

  // ---------- linee cantabili ----------
  // Il costo dei passaggi guarda due accordi vicini; una parte si canta bene per come vanno tre o quattro note
  // di fila. Lungo la strada migliore ogni disposizione ricorda, voce per voce, gli ultimi due movimenti (senza
  // contare le note ribattute): H[i] l'ultimo, H[4 + i] quello prima. Le regole sono quelle del canto: dopo un
  // salto la voce torna indietro per grado; non due salti di fila nella stessa direzione; non avanti e indietro
  // tra le stesse due note; due gradi nella stessa direzione fanno una linea. Valgono per le voci che fanno
  // l'armonia: non per la melodia, per il basso del coro (che ha le sue regole), per la seconda voce a terze e
  // per i raddoppi all'ottava, che seguono la melodia o il basso.
  const LINE = { rec: 1.5, on: 6, onLeap: 4, zig: 2.5, arp: 3, arpWide: 4, abab: 10, step: 0.7 };
  function lineFree(slot, i) {
    if (i === slot.mv) return false;
    if (i === 3 && !slot.red) return false;
    if (slot.pop && i === secondOf(slot)) return false;
    if (slot.dblV === i || (slot.dblB && i === 2)) return false;
    return true;
  }
  function lineCost(ctx, H, P, C, prevSlot, slot) {
    // (dopo la fine di una frase la voce riparte da dove vuole)
    if (!H || prevSlot.sec !== slot.sec || prevSlot.cad) return 0;
    let c = 0;
    const w = [1.3, 1, 0.7][ctx.diff];
    for (let i = 0; i < 4; i++) {
      if (P[i] == null || C[i] == null || !lineFree(slot, i) || !lineFree(prevSlot, i)) continue;
      const d = C[i] - P[i], m1 = H[i], m2 = H[4 + i];
      if (!d || !m1) continue;
      const ad = Math.abs(d), a1 = Math.abs(m1), same = Math.sign(d) === Math.sign(m1);
      if (a1 > 4) {
        // dopo un salto: indietro per grado; avanti nella stessa direzione no, e ancora meno con un altro salto
        if (!same && ad <= 2) c -= LINE.rec * w;
        else if (same) c += (LINE.on + (ad > 2 ? LINE.onLeap : 0)) * w;
        else if (ad > 4) c += LINE.zig * w;
      } else if (a1 > 2 && ad > 2 && same) c += (LINE.arp + (a1 + ad > 8 ? LINE.arpWide : 0)) * w;
      else if (a1 <= 2 && ad <= 2 && same) c -= LINE.step;
      // avanti e indietro tra due note (Sol–Si–Sol–Si)
      // (di terza o più: tra due note vicine è un ricamo, e segue gli accordi che si alternano)
      if (ad > 2 && d === -m1 && m2 === d) c += LINE.abab * w;
    }
    return c;
  }
  function lineHist(H, P, C, prevSlot, slot, afterRest) {
    const N = new Int8Array(8);
    if (!H || afterRest || prevSlot.sec !== slot.sec || prevSlot.cad) return N;
    for (let i = 0; i < 4; i++) {
      if (P[i] == null || C[i] == null) continue;
      const d = C[i] - P[i];
      if (d) { N[i] = Math.max(-127, Math.min(127, d)); N[4 + i] = H[i]; } else { N[i] = H[i]; N[4 + i] = H[4 + i]; }
    }
    return N;
  }

  // c'è una voce (non la melodia) che passa da P a C per il semitono cromatico? pv(j): l'ultima nota di j prima di C
  function chromOk(ctx, P, C, mvA, mvB, pv) {
    for (let i = 0; i < 4; i++) {
      if (i === mvA || i === mvB || P[i] == null || C[i] == null || Math.abs(C[i] - P[i]) !== 2) continue;
      const z = (P[i] + C[i]) / 2;
      if (ctx.scale.has(mod(z, 12))) continue;
      let ok = true;
      for (let j = 0; j < 4 && ok; j++) {
        if (j === i) continue;
        const a = pv(j), b = C[j];
        if (a == null) continue;
        const iv = mod(a - z, 12);
        if (iv === 1 || iv === 11 || (j === mvA && iv === 0)) ok = false;
        if ((j < i && a <= z) || (j > i && a >= z)) ok = false;
        if (b != null && a !== b) { const i1 = Math.abs(z - a), i2 = Math.abs(C[i] - b); if (perfect(i1) && perfect(i2) && i1 % 12 === i2 % 12 && Math.sign(C[i] - z) === Math.sign(b - a)) ok = false; }
      }
      if (ok) return true;
    }
    return false;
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
    // il moto verso una nota la cui colpa è dell'abbellimento: non la prima nota del momento se è quella
    // dell'accordo (la sceglie la disposizione), ma l'uscita dall'ultima nota verso il momento dopo
    for (const s of slots) if (s.orn) for (const v in s.orn) if (!(+v === s.ornPop && (s.pop >= 2 || s.orn[v] === s.ornHold)) && !(+v === s.ornDbl)) {
      const ps = s.orn[v], own = s.voicing ? s.voicing[v] : null;
      ps.forEach((p, k) => { if (!(k === 0 && p.t === s.start && p.midi === own)) ornAt.set(p.t + ':' + v, { s, v }); });
      if (ps.length > 1 || ps[0].midi !== own) ornAt.set(s.end + ':' + v, ornAt.get(s.end + ':' + v) || { s, v });
    }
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

  // ---------- carattere popolare: la seconda voce segue la melodia nota per nota ----------
  // Dentro un momento la melodia può avere più note (melisma, o le voci tenute dello stile «Tenuti»): la seconda
  // voce le segue a terze (o seste) diatoniche, con le sillabe della melodia quando le altre voci tengono
  // l'accordo. Se una nota uscirebbe dall'estensione o incrocerebbe la voce accanto, resta com'era.
  function popThirds(song, ctx, chain) {
    const fifths = song.key.fifths, bset = new Set(allBars(song));
    for (const node of chain) {
      const s = node.slot;
      if (!s.pop || !s.voicing) continue;
      const j = secondOf(s);
      // (una linea in un'altra voce, per esempio il basso walking, non toglie le terze)
      if (j == null || j === 3 || s.voicing[j] == null || (s.orn && s.orn[j]) || (s.line && s.line.voice === j)) continue;
      const mel = song.melody.filter(n => n.start < s.end && n.start + n.dur > s.start);
      const pad = s.mode === 'pad';
      if (!mel.length || (!pad && mel.length < 2)) continue;
      const below = secondBelow(s, j), x = s.voicing[j], r = ctx.ranges[j];
      // la voce accanto, dall'altra parte: la seconda voce non la incrocia
      const ord = s.order || [0, 1, 2, 3], q = ord.indexOf(j), nb = below ? ord[q + 1] : ord[q - 1];
      const lim = nb != null && s.voicing[nb] != null ? s.voicing[nb] : null;
      const pcs = T.chordPcs(s.ch, true), sc = popScale(ctx, s);
      // terza o sesta: quella che la disposizione ha scelto (nelle voci tenute la terza, se ci sta)
      const d0 = Math.abs(s.ref - x);
      const kinds = !pad ? ([3, 4].includes(d0) ? ['third'] : [8, 9].includes(d0) ? ['sixth'] : []) : ['third', 'sixth'];
      const alts = [];
      // dove la seconda voce deve stare nell'accordo: note lunghe, prima nota della strofa, ultima nota, e nelle
      // voci tenute l'attacco dell'accordo su una nota dell'accordo
      // nel colore Semplice anche dove la melodia è una nota dell'accordo (niente settime e seste aggiunte)
      const must = n => n.dur >= 8 || (s.last && n === mel[mel.length - 1]) || (s.first && n === mel[0]) ||
        (pad && n.start <= s.start && pcs.includes(mod(n.midi, 12))) || (!s.colore && pcs.includes(mod(n.midi, 12)));
      // prima si cerca un tipo (terze o seste) che lo rispetti da solo; poi si mescola
      for (const strict of [true, false]) for (const kind of alts.length ? [] : kinds) {
        const out = [];
        let ok = true, prevP = x, fb = 0;
        const maxFb = Math.max(1, Math.floor(mel.length / 4));
        for (const n of mel) {
          let opts = diaThirds(ctx, n.midi, below, kind === 'sixth' ? undefined : false, sc).filter(p => kind === 'third' ? Math.abs(n.midi - p) <= 4 : Math.abs(n.midi - p) >= 8);
          const t = Math.max(n.start, s.start);
          if (!opts.length) { if (n === mel[0]) { ok = false; break; } out.push({ t, midi: prevP, n }); continue; }
          opts.sort((a, b) => (pcs.includes(mod(b, 12)) - pcs.includes(mod(a, 12))) || Math.abs(a - prevP) - Math.abs(b - prevP));
          let p = opts[0];
          // sulle note lunghe e sull'ultima nota della strofa la seconda voce sta nell'accordo: la sesta (o la
          // terza) se è dell'accordo, altrimenti la nota scelta per l'accordo
          // (in ogni colore, sulla nota dell'accordo della melodia, niente nota mezzo tono sopra l'accordo o il basso)
          const bassAt = t => { const L = s.orn && s.orn[3]; if (!L) return s.voicing[3]; let m = s.voicing[3]; for (const pc of L) if (pc.t <= t) m = pc.midi; return m; };
          const b9 = y => pcs.some(q => mod(y - q, 12) === 1) || (bassAt(t) != null && mod(y - bassAt(t), 12) === 1);
          const b9b = y => bassAt(t) != null && mod(y - bassAt(t), 12) === 1;
          // e prima del colore Ricco niente sesta aggiunta (il La su un accordo di Do) dove la melodia è nell'accordo
          // e si sente come accordo: in battere e sulle note da un quarto in su (sulle crome a terze resta una nota
          // di passaggio, come nel canto a terze)
          const six = y => s.colore < 2 && mod(y - s.ch.root, 12) === 9 && (n.dur >= 4 || bset.has(t));   // 2: Ricco
          if (!pcs.includes(mod(p, 12)) && (must(n) || (pcs.includes(mod(n.midi, 12)) && (b9(p) || six(p))) || b9b(p))) {
            if (strict) { ok = false; break; }
            const fits = y => y >= r[0] && y <= r[1] && !(lim != null && (below ? y <= lim : y >= lim));
            const alt = diaThirds(ctx, n.midi, below, undefined, sc).filter(y => pcs.includes(mod(y, 12)) && fits(y));
            // se né la terza né la sesta dell'accordo ci stanno, la nota dell'accordo più vicina dalla sua parte
            // (la quinta sotto la fondamentale) invece dell'unisono con la melodia
            const near = [];
            if (!alt.length) for (let d = 2; d <= 9; d++) { const y = below ? n.midi - d : n.midi + d; if (pcs.includes(mod(y, 12)) && fits(y) && !b9(y)) near.push(y); }
            p = alt.length ? alt.sort((a, b) => Math.abs(a - prevP) - Math.abs(b - prevP))[0] : near.length ? near.sort((a, b) => Math.abs(a - prevP) - Math.abs(b - prevP))[0] : x;
          }
          if (p < r[0] - 1 || p > r[1] + 1 || (lim != null && (below ? p <= lim : p >= lim))) {
            // la terza non ci sta (la melodia scende troppo, o c'è la voce vicina): su una nota breve la seconda
            // voce tiene la sua nota, su una più lunga canta con la melodia; se succede spesso, niente terze
            const uni = n.midi, okUni = uni >= r[0] && uni <= r[1] && !(lim != null && (below ? uni < lim : uni > lim));
            if (fb < maxFb && n.dur <= 2 && !must(n)) { p = prevP; fb++; }
            else if (fb < maxFb && okUni) { p = uni; fb++; }
            else { ok = false; break; }
          }
          out.push({ t, midi: p, n });
          prevP = p;
        }
        if (ok && out.length) alts.push(out);
      }
      // la prima nota parte con il momento; note uguali di seguito senza sillaba nuova restano una
      const merge = list => {
        list[0].t = s.start;
        const out = [];
        for (const pc of list) {
          const last = out[out.length - 1], ly = pad ? (pc.n.start >= s.start && pc.n.lyric || null) : undefined;
          if (last && last.midi === pc.midi && !(pad && ly)) continue;
          out.push(Object.assign({ t: pc.t, midi: pc.midi, spell: pc.midi === x ? undefined : T.spellInKey(pc.midi, fifths) }, pad ? { lyric: ly } : null));
        }
        return out;
      };
      // nelle voci tenute, se la terza non ci sta (o fa quinte parallele), la seconda voce canta comunque il
      // testo sulla sua nota
      const hold = pad ? merge(mel.map(n => ({ t: Math.max(n.start, s.start), midi: x, n }))) : null;
      // le terze (o le seste) e, se fanno parallele vietate, l'altro tipo e poi la nota tenuta
      // nelle voci tenute anche le stesse terze accorciate dalla fine, che tornano sulla nota tenuta
      if (pad && alts.length) for (const base of alts.slice()) for (let k = base.length - 1; k >= 1; k--)
        alts.push(base.map((pc, i) => i < k ? pc : Object.assign({}, pc, { midi: x })));
      const list = alts.map(merge).filter(m => pad || m.length >= 2).concat(hold ? [hold] : []);
      if (!list.length) continue;
      s.orn = s.orn || {};
      s.orn[j] = list.shift();
      s.ornPop = j;
      s.ornHold = hold;
      s.ornAlts = list;
    }
  }

  // ---------- a orecchio: la voce che raddoppia la melodia la segue nota per nota, all'ottava ----------
  function popDouble(song, ctx, chain) {
    for (const node of chain) {
      const s = node.slot, d = s.dblV;
      if (d == null || !dbl(s, d)) continue;
      const o = s.voicing[d] - s.ref, pad = s.mode === 'pad';
      const mel = song.melody.filter(n => n.start < s.end && n.start + n.dur > s.start);
      if (mel.length < 2 && !pad) continue;
      const out = [];
      for (const n of mel) {
        const t = Math.max(n.start, s.start), ly = pad ? (n.start >= s.start && n.lyric || null) : undefined;
        const last = out[out.length - 1];
        if (last && last.midi === n.midi + o && !(pad && ly)) continue;
        out.push(Object.assign({ t, midi: n.midi + o, spell: n.spell ? Object.assign({}, n.spell, { oct: n.spell.oct + o / 12 }) : undefined }, pad ? { lyric: ly } : null));
      }
      if (!out.length) continue;
      out[0].t = s.start;
      s.orn = s.orn || {};
      s.orn[d] = out;
      s.ornDbl = d;
    }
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
  // la voce i raddoppia all'ottava (la melodia, o il basso con i tenori) in questo momento: niente abbellimenti
  function dbl(s, i) {
    if (!s.voicing) return false;
    if (s.dblV === i && s.voicing[i] != null && Math.abs(s.voicing[i] - s.ref) === 12) return true;
    return !!s.dblB && (i === 2 || i === 3) && s.voicing[2] != null && s.voicing[3] != null && (s.voicing[2] - s.voicing[3] === 12 || s.voicing[2] === s.voicing[3]);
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
      if (node.afterRest || s.red || s.colore < 2 || !s.ch || !ps.ch || s.ch === ps.ch || s.ch.sym === ps.ch.sym || s.line || ps.line) continue;
      const len = s.end - s.start, sp = splitAt(len);
      if (!sp || len < (D === 0 ? 8 : 4)) continue;
      const P = ps.voicing, C = s.voicing, bass = C[3];
      if (bass == null) continue;
      const pcs = new Set(s.ch.tones.map(t => mod(s.ch.root + t.iv, 12)));
      for (let i = 0; i < 3; i++) {
        if (i === s.mv || i === ps.mv || P[i] == null || C[i] == null) continue;
        if (dbl(s, i) || dbl(ps, i)) continue;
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
      if (node.afterRest || ps.colore < 1 || ps.line || s.line) continue;
      // sull'accordo d'arrivo di una frase le voci stanno ferme: nei corali il finale è una triade tenuta, e
      // una nota di passaggio verso la frase dopo ci metterebbe una quarta o una seconda che non risolve
      if (ps.cad || ps.sec !== s.sec) continue;
      const len = ps.end - ps.start, sp = splitAt(len);
      if (!sp || len < (ps.mode === 'homo' && ps.colore < 2 ? 8 : 4)) continue;
      const P = ps.voicing, C = s.voicing, t0 = ps.start + sp;
      const mel = melIn(t0, ps.end), melEnd = melIn(ps.end - 1, ps.end)[0];
      for (let i = 0; i < 4; i++) {
        if (i === s.mv || i === ps.mv || P[i] == null || C[i] == null) continue;
        if (i !== 3 && !ps.red && (ps.colore < 2 || D === 0)) continue;
        if (ps.red && String(ps.order) !== String(s.order)) continue;
        if (i === 3 && (s.bom || ps.bom)) continue;
        if (ps.orn || (s.orn && s.orn[i])) continue;
        if (dbl(s, i) || dbl(ps, i)) continue;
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
        if (ps.red) {
          const ord = ps.order, q = ord.indexOf(i), up = ord[q - 1], dn = ord[q + 1];
          if (dn != null && dn !== ps.mv && P[dn] != null && x <= P[dn]) ok = false;
          if (up != null && up !== ps.mv && P[up] != null && x >= P[up]) ok = false;
          for (const n of mel) if ((up === ps.mv && x >= n.midi) || (dn === ps.mv && x <= n.midi)) ok = false;
        } else {
          // le voci accanto nell'ordine della strofa (con tre voci quella in mezzo può mancare)
          const ord = ps.order || [0, 1, 2, 3], q = ord.indexOf(i), up = ord[q - 1], dn = ord[q + 1];
          if (dn != null && P[dn] != null && x <= P[dn]) ok = false;
          if (up != null && up !== ps.mv && P[up] != null && x >= P[up]) ok = false;
        }
        if (!ok) continue;
        pass.push({ ps, i, x, sp, score: (i === 3 || ps.red ? 3 : 0) + (chroma ? 1 : 0) - k * 0.001 });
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

  // ---------- linee scelte tra le idee: basso walking e passaggi cromatici ----------
  // Il basso che cammina: una nota per tempo, da P (primo tempo) verso C (il tempo dopo l'ultimo, il nuovo
  // accordo). Note dell'accordo, note di passaggio per grado (sui tempi deboli) e, con chrom, almeno una nota
  // cromatica, di solito quella che arriva a C per semitono. Si cerca la linea che costa meno: pochi salti,
  // niente note ripetute, nessuna quinta o ottava parallela, nessun semitono contro la melodia.
  // o: { P, C, n, lo, hi, maxLeap, scale, chrom, chord(j) → Set di classi, strong(j),
  //      prev(j) / at(j) → [{ m, mel }] le altre voci subito prima e al tempo j (j = n: l'arrivo) }
  function walkLine(o) {
    const { P, C, n } = o;
    if (n < 2 || P == null || C == null || P === C) return null;
    const dirC = Math.sign(C - P), w = [P];
    const isCT = (j, m) => o.chord(j).has(mod(m, 12)), isChr = m => !o.scale.has(mod(m, 12));
    const resolves = (x, y) => { const d = Math.abs(y - x); return d >= 1 && d <= (isChr(x) ? 1 : 2); };
    const parallel = (j, a, b) => {
      const A = o.prev(j), B = o.at(j);
      for (let k = 0; k < B.length; k++) {
        const x = A[k] && A[k].m, y = B[k] && B[k].m;
        if (x == null || y == null || a === b || x === y) continue;
        const i1 = Math.abs(a - x), i2 = Math.abs(b - y);
        if (perfect(i1) && perfect(i2) && i1 % 12 === i2 % 12 && Math.sign(b - a) === Math.sign(y - x)) return true;
      }
      return false;
    };
    const cand = [];
    for (let m = Math.max(o.lo, Math.min(P, C) - 7); m <= Math.min(o.hi, Math.max(P, C) + 7); m++) cand.push(m);
    let best = null;
    (function rec(j, cost, nChr) {
      if (best && cost >= best.cost) return;
      if (j === n) {
        const last = w[n - 1], d = Math.abs(C - last);
        if (d < 1 || d > 2 || (!isCT(n - 1, last) && !resolves(last, C))) return;
        if (o.chrom ? !nChr : nChr) return;
        if (parallel(n, last, C)) return;
        const c = cost + (o.chrom && isChr(last) ? -2.5 : 0) + (d === 1 ? -0.3 : 0);
        if (!best || c < best.cost) best = { notes: w.slice(), cost: c };
        return;
      }
      const prev = w[j - 1], at = o.at(j);
      const low = Math.min(...at.filter(x => x.m != null).map(x => x.m), Infinity);
      for (const m of cand) {
        const d = Math.abs(m - prev);
        if (d > o.maxLeap || m >= low) continue;
        if (j >= 2 && !isCT(j - 1, prev) && !resolves(prev, m)) continue;
        const ct = isCT(j, m), chr = isChr(m);
        if (chr && !o.chrom) continue;
        if (!ct && d > (chr ? 3 : 2)) continue;
        if (parallel(j, prev, m)) continue;
        let c = d === 0 ? 8 : d <= 2 ? 0 : d <= 4 ? 1.2 : d <= 5 ? 2.5 : 4;
        if (!ct) c += (chr ? 0.6 : 0.8) + (o.strong(j) ? 5 : 0);
        for (const x of at) {
          if (x.m == null) continue;
          const iv = mod(x.m - m, 12);
          if (iv === 1 || iv === 11) c += x.mel ? (ct ? 2 : 7) : (ct ? 0 : chr ? 1.5 : 2);
          // una voce un semitono (una nona minore) sopra il basso stride anche se il basso è nell'accordo
          if (iv === 1 && !x.mel) c += 6;
        }
        if (dirC && Math.sign(m - prev) === dirC) c -= 0.3;
        if ((dirC > 0 && m > C + 2) || (dirC < 0 && m < C - 2)) c += 1.5;
        w[j] = m;
        rec(j + 1, cost + c, nChr + (chr ? 1 : 0));
      }
      w.length = j;
    })(1, 0, 0);
    return best;
  }
  // nome di una nota della linea: le cromatiche si scrivono verso dove vanno (Do♯ sale a Re, Mi♭ scende a Re),
  // ma senza Mi♯, Si♯, Fa♭, Do♭ (Fa – Fa♯ – Sol, non Mi♯ – Fa♯)
  const AVOID = new Set(['E1', 'B1', 'F-1', 'C-1']);
  function lineSpell(m, next, ch, ctx, fifths, nextSp) {
    if (!ctx.scale.has(mod(m, 12)) && next != null && next !== m) {
      const nl = (nextSp || T.spellInKey(next, fifths)).step, i = T.LETTERS.indexOf(nl);
      for (const L of [T.LETTERS[(i + (next > m ? 6 : 1)) % 7], nl]) {
        const sp = T.spellWithLetter(m, L);
        if (sp && Math.abs(sp.alter) <= 1 && !AVOID.has(sp.step + sp.alter)) return sp;
      }
    }
    return T.spellInChord(m, ch, fifths);
  }
  const spName = sp => sp.step + (sp.alter > 0 ? '#'.repeat(sp.alter) : 'b'.repeat(-sp.alter));
  function applyLines(song, ctx, chain) {
    const L = song.lines;
    if (!L || !L.length || !chain.length) return [];
    const beat = beatLen(song), bars = allBars(song), bl = barLen(song), bpb = Math.round(bl / beat), fifths = song.key.fifths;
    const barStart = t => { let b = bars[0]; for (const x of bars) if (x <= t) b = x; else break; return b; };
    const melMidi = t => { const n = melAt(song, t); return n ? n.midi : null; };
    const pcsOf = ch => { const p = new Set(T.chordPcs(ch, true)); if (ch.bass != null) p.add(ch.bass); return p; };
    const reps = [];
    for (const ln of L) {
      const rep = { key: ln.key, type: ln.type, ok: false };
      reps.push(rep);
      const e = ln.e, fi = chain.findIndex(nd => nd.slot.start === e);
      if (fi < 1 || chain[fi].afterRest) continue;
      const fs = chain[fi].slot;
      // nelle strofe con meno voci per l'accompagnamento niente linee (sono scritte per il coro)
      if (fs.red || chain[fi - 1].slot.red) continue;
      if (ln.type === 'chr') {
        // passaggio cromatico: una voce che va di un tono all'accordo nuovo passa per il semitono in mezzo
        const lsn = chain[fi - 1], ls = lsn.slot;
        if (ls.end !== e || ls.mv !== fs.mv) continue;
        const mv = ls.mv, len = ls.end - ls.start, sp = splitAt(len);
        const before = chain[fi - 2];
        let best = null;
        for (let i = 0; i < 4; i++) {
          if (i === mv) continue;
          const p = ls.voicing[i], q = fs.voicing[i];
          if (p == null || q == null || Math.abs(q - p) !== 2) continue;
          const z = (p + q) / 2;
          if (ctx.scale.has(mod(z, 12))) continue;
          // dove: nella seconda parte dell'ultimo momento o, se è breve, al posto suo (la voce ci arriva per grado)
          let tc = null, p0 = p;
          const cut = len >= 4 ? (sp || len - Math.max(2, Math.min(4, Math.floor(len / 2)))) : null;
          if (cut) tc = ls.start + cut;
          else if (len < 4 && before && !lsn.afterRest && before.slot.end === ls.start && before.slot.voicing[i] != null && Math.abs(before.slot.voicing[i] - z) <= 2 && before.slot.voicing[i] !== z) { tc = ls.start; p0 = before.slot.voicing[i]; }
          if (tc == null) continue;
          const noteAt = (j, t) => j === mv ? melMidi(t) : (t >= e ? fs : t >= ls.start || !before ? ls : before.slot).voicing[j];
          let ok = true;
          for (const n of song.melody) if (n.start < e && n.start + n.dur > tc) { const iv = mod(n.midi - z, 12); if (iv === 0 || iv === 1 || iv === 11) ok = false; }
          for (let j = 0; j < 4 && ok; j++) {
            if (j === i) continue;
            const a = noteAt(j, tc), b = noteAt(j, e), a0 = noteAt(j, tc - 1e-3);
            if (a == null) continue;
            const iv = mod(a - z, 12);
            if (j !== mv && (iv === 1 || iv === 11)) ok = false;
            if ((j < i && a <= z) || (j > i && a >= z)) ok = false;
            if (b != null && a !== b) { const i1 = Math.abs(z - a), i2 = Math.abs(q - b); if (perfect(i1) && perfect(i2) && i1 % 12 === i2 % 12 && Math.sign(q - z) === Math.sign(b - a)) ok = false; }
            if (a0 != null && a0 !== a) { const i1 = Math.abs(p0 - a0), i2 = Math.abs(z - a); if (perfect(i1) && perfect(i2) && i1 % 12 === i2 % 12 && Math.sign(z - p0) === Math.sign(a - a0)) ok = false; }
          }
          if (!ok) continue;
          const score = (i === 1 || i === 2 ? 2 : i === 3 ? 1 : 0.5) + (p0 === p ? 0.5 : 0);
          if (!best || score > best.score) best = { i, p: p0, q, z, tc, score };
        }
        if (!best) continue;
        const { i, p, q, z, tc } = best, qs = T.spellInChord(q, fs.ch, fifths), zs = lineSpell(z, q, ls.ch, ctx, fifths, qs);
        ls.orn = ls.orn || {};
        ls.orn[i] = tc === ls.start ? [{ t: tc, midi: z, spell: zs }] : [{ t: ls.start, midi: p }, { t: tc, midi: z, spell: zs }];
        ls.line = rep;
        Object.assign(rep, { ok: true, voice: i, slots: [ls], names: [T.spellInChord(p, ls.ch, fifths), zs, qs].map(spName) });
        continue;
      }
      // basso walking (semplice o cromatico)
      const ws = ln.s, n = Math.round((e - ws) / beat);
      if (n < 2 || Math.abs(ws + n * beat - e) > 1e-6) continue;
      const nodes = chain.filter(nd => nd.slot.end > ws && nd.slot.start < e);
      if (!nodes.length || nodes[0].slot.start > ws || nodes[nodes.length - 1].slot.end !== e) continue;
      let ok = nodes.every((nd, k) => k === 0 || (!nd.afterRest && nodes[k - 1].slot.end === nd.slot.start));
      const mv = fs.mv;
      ok = ok && mv !== 3 && nodes.every(nd => nd.slot.mv === mv && !nd.slot.red && nd.slot.voicing[3] != null && !nd.slot.bom) && fs.voicing[3] != null && !fs.bom;
      if (!ok) continue;
      const times = Array.from({ length: n }, (_, j) => ws + j * beat);
      const ndAt = t => t >= e ? fs : (nodes.find(nd => nd.slot.start <= t && t < nd.slot.end) || nodes[0]).slot;
      const voicesAt = t => { const sl = ndAt(t); return [0, 1, 2].map(v => ({ m: v === mv ? melMidi(t) : sl.voicing[v], mel: v === mv })); };
      const tAt = j => j >= n ? e : times[j];
      const res = walkLine({
        P: ndAt(ws).voicing[3], C: fs.voicing[3], n, lo: ctx.ranges[3][0], hi: ctx.ranges[3][1], maxLeap: ctx.diff === 0 ? 5 : 7,
        scale: ctx.scale, chrom: ln.type === 'walkc',
        chord: j => pcsOf(ndAt(times[j]).ch),
        strong: j => { const k = Math.round((times[j] - barStart(times[j])) / beat); return k === 0 || (bpb === 4 && k === 2); },
        prev: j => voicesAt(tAt(j) - 1e-3), at: j => voicesAt(tAt(j)),
      });
      if (!res) continue;
      const notes = res.notes, C = fs.voicing[3], cs = T.spellInChord(C, fs.ch, fifths), spells = [];
      for (let j = n - 1; j >= 0; j--) spells[j] = lineSpell(notes[j], j + 1 < n ? notes[j + 1] : C, ndAt(times[j]).ch, ctx, fifths, j + 1 < n ? spells[j + 1] : cs);
      for (const nd of nodes) {
        const sl = nd.slot, idx = t => Math.min(n - 1, Math.floor((t - ws) / beat + 1e-6));
        const at = t => t < ws ? { midi: sl.voicing[3] } : { midi: notes[idx(t)], spell: spells[idx(t)] };
        const pieces = [Object.assign({ t: sl.start }, at(sl.start))];
        for (const t of times) if (t > sl.start && t < sl.end && notes[idx(t)] !== pieces[pieces.length - 1].midi) pieces.push(Object.assign({ t }, at(t)));
        sl.orn = sl.orn || {};
        sl.orn[3] = pieces;
        sl.line = rep;
      }
      Object.assign(rep, { ok: true, voice: 3, slots: nodes.map(nd => nd.slot), notes: notes.concat([C]), names: spells.concat([cs]).map(spName) });
    }
    return reps;
  }
  // una linea che dopo tutto fa quinte o ottave parallele si toglie per intero
  function dropLine(rep) {
    for (const sl of rep.slots || []) { if (sl.orn) delete sl.orn[rep.voice]; sl.line = null; }
    rep.ok = false; rep.why = 'parallele';
  }

  // Inno: la I (accordo perfetto, senza basso scritto) seguita dalla V (o V7) che va alla I in battere: dal suo
  // tempo forte (il battere o la metà della battuta) e per al più mezza battuta (o due tempi) negli inni è in
  // quarta e sesta due volte su tre. Se la I comincia prima, in un tempo debole, la quarta e sesta arriva sul
  // tempo forte
  function innoCad(song, ctx, slots) {
    const bl = barLen(song), beat = beatLen(song), bars = new Set(allBars(song));
    const strong = t => { if (bars.has(t)) return true; const b0 = [...bars].filter(b => b <= t).pop(); return [12, 16, 24, 32].includes(bl) && (t - b0) * 2 === bl; };
    const segs = [];
    for (const sl of slots) {
      if (sl.rest) { segs.push(null); continue; }
      const g = segs[segs.length - 1];
      if (g && !sl.chg && g.end === sl.start) { g.slots.push(sl); g.end = sl.end; }
      else segs.push({ ch: sl.ch, sec: sl.sec, start: sl.start, end: sl.end, slots: [sl] });
    }
    const tonic = ctx.tonic;
    const plainTriad = ch => ch && !ch.nc && ch.bass == null && ch.tones.some(t => t.role === 'third') && !ch.tones.some(t => ['sev', 'sixth', 'ext', 'sus'].includes(t.role) || (t.role === 'fifth' && t.altered));
    for (let k = 0; k + 2 < segs.length; k++) {
      const g = segs[k], h = segs[k + 1], n = segs[k + 2];
      if (!g || !h || !n || !g.slots[0].inno || g.sec !== h.sec || h.sec !== n.sec || h.start !== g.end || n.start !== h.end) continue;
      if (!plainTriad(g.ch) || g.ch.root !== tonic) continue;
      const lim = Math.max(2 * beat, bl / 2), from = g.slots.find(sl => strong(sl.start) && g.end - sl.start <= lim);
      if (!from) continue;
      const hq = h.ch && !h.ch.nc && h.ch.bass == null && mod(h.ch.root - tonic, 12) === 7 && h.ch.tones.some(t => t.role === 'third' && t.iv === 4);
      if (!hq || !n.ch || n.ch.nc || n.ch.root !== tonic || !bars.has(n.start)) continue;
      for (const sl of g.slots) if (sl.start >= from.start) sl.c64 = true;
    }
  }

  // ---------- cadenze ----------
  // Dove finisce una frase: l'ultimo accordo della strofa, una nota seguita da una pausa, la sillaba con un
  // segno di punteggiatura, una nota lunga (almeno tre quarti di battuta e più lunga delle vicine). Lì il
  // basso sta sulla fondamentale (slot.cad), e così l'accordo che ci arriva dalla quinta sopra o che precede
  // l'ultimo (slot.preCad): la cadenza V–I in stato fondamentale. Con un basso scritto nella sigla (Do/Mi) vale
  // quello.
  function markCadences(song, ctx, slots) {
    const bl = barLen(song), beat = beatLen(song), mel = song.melody;
    const ends = new Set();
    for (let i = 0; i < mel.length; i++) {
      const n = mel[i], p = mel[i - 1], q = mel[i + 1], e = n.start + n.dur;
      const txt = n.lyric && n.lyric.text ? String(n.lyric.text) : '';
      const dur = n.dur, long = dur >= Math.max(2 * beat, bl * 0.75) && (!p || dur > p.dur) && (!q || dur > q.dur);
      // (il momento che suona quando la nota finisce: se l'accordo cambia sotto una nota lunga, è quello nuovo)
      if (!q || q.start > e || /[,.;:!?]$/.test(txt) || long) ends.add(e - 1);
    }
    const pl = slots.filter(sl => !sl.rest);
    pl.forEach((sl, k) => {
      const nx = pl[k + 1];
      if (sl.last || (nx && nx.start > sl.end)) sl.cad = true;
      else for (const t of ends) if (t >= sl.start && t < sl.end) { sl.cad = true; break; }
    });
    // l'accordo prima della cadenza: l'ultimo momento dell'accordo che precede quello della fine di frase
    for (let k = 0; k < pl.length; k++) {
      if (!pl[k].cad) continue;
      let j = k;
      while (j > 0 && !pl[j].chg && pl[j - 1].end === pl[j].start && pl[j - 1].sec === pl[j].sec) j--;
      const pr = pl[j - 1], c = pl[k];
      if (!pr || pr.end !== pl[j].start || pr.sec !== c.sec || pr.cad || !pr.ch || !c.ch) continue;
      if (pl[k].last || mod(pr.ch.root - c.ch.root, 12) === 7) pr.preCad = true;
    }
  }

  function harmonize(song, opts) {
    opts = Object.assign({ mode: 'homo', melVoice: 0, preset: 'amatoriale', inv: true, ext: false, seed: 0, padSyl: 'Uh', diff: 1, colore: 0 }, opts || {});
    const vs = voiceSetup(opts.preset, opts.voci), preset = vs.preset;
    const secs = makeSections(song, opts);
    const ctx = { ranges: vs.ranges, centers: vs.centers, red: secs.some(sc => sc.red), inv: opts.inv, seed: opts.seed, tonic: T.keyTonic(song.key), diff: Math.max(0, Math.min(2, opts.diff | 0)), scale: keyScale(song), minor: song.key.mode === 'minor', fifths: song.key.fifths, line: opts.line !== false, cad: opts.cad !== false };
    const slots = buildSlots(song, opts, secs);
    for (const ln of song.lines || []) if (ln.type === 'chr') { const sl = slots.find(x => x.start === ln.e); if (sl) sl.chrIn = true; }
    secs.forEach((sc, k) => { const own = slots.filter(x => x.sec === k && !x.rest); if (own.length) { own[own.length - 1].last = true; own[0].first = true; } });
    // dove l'accordo cambia (o riprende dopo una pausa) e dove comincia la battuta; il basso di passaggio del
    // carattere popolare solo sullo stesso accordo, a metà battuta, dal colore Leggero e con le voci insieme
    {
      const bs = new Set(allBars(song));
      let pr = null;
      for (const sl of slots) {
        if (sl.rest) { pr = null; continue; }
        sl.chg = !pr || !pr.ch || pr.ch.sym !== sl.ch.sym || pr.sec !== sl.sec;
        sl.down = bs.has(sl.start);
        sl.passOk = !!sl.pop && sl.colore >= 1 && !sl.red && sl.mode === 'homo' && !sl.chg && !sl.down && !sl.last && sl.mv !== 3 && !(sl.ch.bass != null);
        // raddoppi all'ottava, come negli arrangiamenti presi a modello: in Popolare, con la melodia ai soprani, i
        // tenori cantano la linea del basso un'ottava sopra (dove l'accordo è completo anche senza di loro); a
        // orecchio una voce canta la melodia all'ottava (i tenori sotto i soprani, i bassi sotto i tenori)
        // (solo con il coro intero: con tre voci il raddoppio toglierebbe una nota all'accordo)
        sl.dblB = sl.pop === 2 && !sl.red && !sl.part && sl.mv === 0 && !sl.bom;
        sl.dblV = sl.pop === 3 && !sl.red && !sl.part ? ({ 0: 2, 2: 3, 3: 2 })[sl.mv] : undefined;
        // con il bom bom i bassi battono i tempi: niente note di passaggio né melodia raddoppiata nel basso
        if (sl.bom) { sl.passOk = false; if (sl.dblV === 3) sl.dblV = undefined; }
        if (sl.noMel) { sl.passOk = false; sl.dblB = false; sl.dblV = undefined; }
        pr = sl;
      }
    }
    innoCad(song, ctx, slots);
    if (ctx.cad) markCadences(song, ctx, slots);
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
      const cost = new Float64Array(scored.length), back = new Int32Array(scored.length).fill(-1), hist = new Array(scored.length);
      for (let c = 0; c < scored.length; c++) {
        let best = 0, bi = -1;
        if (prev) {
          best = Infinity;
          for (let p = 0; p < prev.scored.length; p++) {
            let x = prev.cost[p] + transCost(ctx, prev.scored[p].v, scored[c].v, prevSlot, slot, gap);
            if (!gap && ctx.line) x += lineCost(ctx, prev.hist[p], prev.scored[p].v, scored[c].v, prevSlot, slot);
            if (x < best) { best = x; bi = p; }
          }
        }
        cost[c] = best + scored[c].s; back[c] = bi;
        hist[c] = prev && bi >= 0 ? lineHist(prev.hist[bi], prev.scored[bi].v, scored[c].v, prevSlot, slot, gap) : new Int8Array(8);
      }
      const node = { slot, scored, cost, back, hist, afterRest: gap };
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
    // le linee (basso walking, passaggi cromatici) sono per il coro a quattro voci
    // (con meno voci per l'accompagnamento no: le linee di quelle strofe non si scrivono)
    const lines = applyLines(song, ctx, chain);
    popThirds(song, ctx, chain);
    popDouble(song, ctx, chain);
    if (opts.ornaments !== false) ornament(song, ctx, chain);
    analyse(song, ctx, chain, warnings, secs);
    let voices = buildVoices(song, slots, opts, secs, ctx.ranges);
    for (let round = 0; round < 60; round++) {
      const bad = ornParallels(voices, slots);
      if (!bad) break;
      const ln = bad.s.line;
      if (ln && ln.voice === +bad.v) dropLine(ln);
      else if (+bad.v === bad.s.ornPop && bad.s.ornAlts && bad.s.ornAlts.length) bad.s.orn[bad.v] = bad.s.ornAlts.shift();
      else delete bad.s.orn[bad.v];
      voices = buildVoices(song, slots, opts, secs, ctx.ranges);
    }
    for (const r of lines) delete r.slots;
    // le voci che cantano in almeno una strofa (le altre restano mute e non si mostrano)
    const sing = [0, 1, 2, 3].map(i => secs.some(sc => sc.order.includes(i)));
    return { voices, slots, warnings, ranges: vs.ranges, preset, melVoice: secs[0].mv, sections: secs, opts, lines, sing, red: ctx.red };
  }

  function analyse(song, ctx, chain, warnings, secs) {
    const pairName = (i, j) => VOICE_NAMES[i] + '–' + VOICE_NAMES[j];
    for (let k = 0; k < chain.length; k++) {
      const s = chain[k].slot, v = s.voicing, ch = s.ch;
      const pcs = v.filter(x => x != null).map(x => mod(x, 12));
      const third = ch.tones.find(t => t.role === 'third' || t.role === 'sus');
      if (third && !pcs.includes(mod(ch.root + third.iv, 12))) {
        // con meno voci la terza può mancare: con una voce sola sulla melodia, se canta la settima o la nota di
        // colore è una scelta (l'accompagnamento completa l'accordo); altrimenti è solo un'informazione
        const hv = s.red ? s.order.filter(i => i !== s.mv && v[i] != null) : [];
        const tone = p => (ch.tones.find(t => mod(ch.root + t.iv, 12) === mod(p, 12)) || {}).role;
        // nel carattere popolare, su una nota di passaggio della melodia (con la seconda voce a terze, e a orecchio
        // la melodia raddoppiata) l'accordo resta senza terza per un momento: si sente così anche nei cori popolari
        // (o su una croma in levare dove è la seconda voce a passare, a terze con la melodia)
        const j2 = secondOf(s);
        const passing = s.pop && s.ref != null && (!T.chordPcs(ch, true).includes(mod(s.ref, 12)) ||
          (!s.down && !s.refLong && j2 != null && v[j2] != null && !T.chordPcs(ch, true).includes(mod(v[j2], 12))));
        // e (Popolare, a orecchio) con la melodia sulla settima o sulla nona la seconda voce a terze prende la quinta
        // o la settima: l'accordo senza terza è voluto, come negli arrangiamenti presi a modello
        // e lo stesso fuori dal battere, quando è la seconda voce a terze (o seste) con la melodia a uscire dall'accordo
        const color = s.pop >= 2 && s.ref != null && (['sev', 'sixth', 'ext'].includes(tone(s.ref)) ||
          (!s.down && j2 != null && v[j2] != null && !T.chordPcs(ch, true).includes(mod(v[j2], 12)) && [3, 4, 8, 9].includes(Math.abs(s.ref - v[j2]) % 12)));
        if (!s.red) { if (color) warnings.push({ kind: 'info', t: s.start, msg: 'Accordo «' + ch.sym + '» senza terza (voluto: carattere popolare)' }); else if (!passing) warnings.push({ kind: 'warn', t: s.start, msg: 'Accordo «' + ch.sym + '» senza terza' }); }
        else if (s.relax < 2 && !(hv.length === 1 && ['sev', 'sixth', 'ext'].includes(tone(v[hv[0]])))) warnings.push({ kind: 'info', t: s.start, msg: 'Accordo «' + ch.sym + '» senza terza: la suona l\'accompagnamento' });
      }
      if (s.red ? s.relax >= 2 : s.relax >= 1) warnings.push({ kind: 'info', t: s.start, msg: s.red ? (s.relax >= 3 ? 'La voce incrocia la melodia: l\'estensione non basta' : 'Unisono con la melodia: l\'estensione non basta') : s.relax >= 2 ? 'Note al limite dell\'estensione' : 'Spaziatura larga tra le voci' });
      if (k === 0 || chain[k].afterRest) continue;
      // nelle voci tenute la melodia si muove dentro il momento: al cambio d'accordo conta la nota che suona
      // davvero (l'ultima del momento prima, quella all'attacco di questo), non la nota di riferimento
      const ps = chain[k - 1].slot, P = ps.voicing.slice(), C = v.slice();
      if (ps.mode === 'pad' && ps.lastMel != null && P[ps.mv] != null) P[ps.mv] = ps.lastMel;
      if (s.mode === 'pad' && C[s.mv] != null) { const n = melAt(song, s.start); if (n) C[s.mv] = n.midi; }
      // i raddoppi all'ottava voluti (a orecchio la melodia, in Popolare i tenori col basso) non si segnalano:
      // sono il carattere stesso
      const twin = (i, j) => [ps, s].every(x => (x.dblV != null && [i, j].includes(x.mv) && [i, j].includes(x.dblV) && dbl(x, x.dblV)) || (i === 2 && j === 3 && dbl(x, 2)));
      for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) {
        if (P[i] == null || P[j] == null || C[i] == null || C[j] == null) continue;
        if (P[i] === C[i] && P[j] === C[j]) continue;
        const a = Math.abs(P[i] - P[j]), b = Math.abs(C[i] - C[j]);
        if (a % 12 === 0 && b % 12 === 0 && twin(i, j)) continue;
        const di = Math.sign(C[i] - P[i]), dj = Math.sign(C[j] - P[j]);
        if (perfect(a) && a % 12 === b % 12 && di !== 0 && di === dj)
          warnings.push(s.pop >= 2 ? { kind: 'info', t: s.start, msg: (a % 12 === 7 ? 'Quinte' : 'Ottave') + ' parallele ' + pairName(i, j) + ' (volute: carattere popolare)' }
            : { kind: 'warn', t: s.start, msg: (a % 12 === 7 ? 'Quinte' : 'Ottave') + ' parallele ' + pairName(i, j) });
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

  function buildVoices(song, slots, opts, secs, ranges) {
    const fifths = song.key.fifths;
    const voices = [[], [], [], []];
    for (let i = 0; i < 4; i++) {
      const out = voices[i];
      const rest = (s, d) => { const prev = out[out.length - 1]; if (prev && prev.midi == null && prev.start + prev.dur === s) prev.dur += d; else out.push({ start: s, dur: d, midi: null }); };
      for (const sc of secs) {
        if (i === 3 && bomOf(sc)) { bomBass(song, slots, sc, voices, rest, ranges); continue; }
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
          const pad = s.mode === 'pad' || s.noMel;
          let lyric = pad ? null : s.lyric;
          const pieces = s.orn && s.orn[i] ? s.orn[i] : [{ t: s.start, midi: p }];
          pieces.forEach((pc, k) => {
            const st0 = pc.t, en = k + 1 < pieces.length ? pieces[k + 1].t : s.end;
            const prev = out[out.length - 1];
            const own = pc.lyric !== undefined;   // il pezzo ha la sua sillaba (o nessuna): canta il testo
            if (k === 0) {
              const hold = !own && prev && prev.midi === pc.midi && prev.start + prev.dur === st0 && (pad || !lyric);
              if (hold) { prev.dur += en - st0; return; }
              const ly = own ? pc.lyric : pad ? (opts.padSyl ? { text: opts.padSyl, syl: 'single' } : null) : lyric;
              out.push({ start: st0, dur: en - st0, midi: pc.midi, spell: pc.spell || T.spellInChord(pc.midi, s.ch, fifths), lyric: ly });
            } else if (own) {
              out.push({ start: st0, dur: en - st0, midi: pc.midi, spell: pc.spell || T.spellInChord(pc.midi, s.ch, fifths), lyric: pc.lyric, melisma: !pc.lyric, orn: true });
            } else {
              out.push({ start: st0, dur: en - st0, midi: pc.midi, spell: pc.spell || T.spellInChord(pc.midi, s.ch, fifths), lyric: null, melisma: !pad && !!lyric, orn: true });
            }
          });
        }
      }
    }
    return voices;
  }

  // ---------- bom bom: i bassi battono i tempi su «bom» ----------
  // un «bom» per tempo (in 6/8 per tempo puntato, in 2/2 per minima; nei tempi in ottavi uno per battuta), e uno
  // dove cambia l'accordo: la fondamentale in battere e al cambio d'accordo, in mezzo la quinta (sotto se ci sta,
  // se no sopra, se no l'ottava) alternata con la fondamentale, come l'«um-pa» dei cori popolari. La quinta si
  // lascia (resta la fondamentale) se farebbe quinte o ottave parallele con un'altra voce o la incrocerebbe
  function bomBass(song, slots, sc, voices, rest, ranges) {
    const out = voices[3], fifths = song.key.fifths, beat = beatLen(song), bl = barLen(song);
    const pulse = beat >= 4 ? beat : bl, bars = allBars(song), bset = new Set(bars), r = ranges ? ranges[3] : [36, 64];
    // la griglia dei tempi riparte da ogni stanghetta (battute irregolari e levare)
    const pts = new Set();
    bars.forEach((b0, k) => { const b1 = k + 1 < bars.length ? bars[k + 1] : Math.max(song.end, b0 + bl); for (let t = b0; t < b1 - 1e-6; t += pulse) pts.add(t); });
    const up = t => [0, 1, 2].map(v => { const e = voices[v].find(x => x.start <= t && t < x.start + x.dur); return e && e.midi != null ? e.midi : null; });
    const own = slots.filter(s => s.start >= sc.start && s.start < sc.end);
    // gli attacchi: dove cambia l'accordo, dopo una pausa, e su ogni tempo
    const atk = [];
    let prevS = null;
    for (const s of own) {
      if (s.rest || !s.voicing || s.voicing[3] == null) { atk.push({ t: s.start, s, rest: true }); prevS = null; continue; }
      const fresh = !prevS || s.chg || prevS.ch.sym !== s.ch.sym;
      if (fresh || pts.has(s.start)) atk.push({ t: s.start, s, fresh: fresh || bset.has(s.start) });
      // sull'ultimo accordo della strofa un «bom» lungo
      if (!s.last) for (const t of pts) if (t > s.start && t < s.end) atk.push({ t, s, fresh: bset.has(t) });
      prevS = s;
    }
    atk.sort((a, b) => a.t - b.t);
    const uniq = atk.filter((a, k) => k === 0 || a.t !== atk[k - 1].t);
    // le note: fondamentale sugli attacchi «nuovi», poi quinta e fondamentale alternate
    let k = 0, last = null;
    const parallel = (b0, b1, t) => {
      if (b0 == null) return false;
      const P = up(t - 1e-3), C = up(t);
      return P.some((p, v) => { const c = C[v]; if (p == null || c == null || p === c || b0 === b1) return false; const a = Math.abs(p - b0) % 12, b = Math.abs(c - b1) % 12; return (a === 0 || a === 7) && a === b && Math.sign(c - p) === Math.sign(b1 - b0); });
    };
    const notes = uniq.map((a, j) => {
      if (a.rest) { last = null; k = 0; return null; }
      const root = a.s.voicing[3];
      if (a.fresh) k = 0; else k++;
      let m = root;
      if (k % 2 === 1) {
        const fi = a.s.ch.tones.find(t => t.role === 'fifth'), fpc = mod(a.s.ch.root + (fi ? fi.iv : 7), 12);
        const cand = [];
        for (let p = root - 1; p >= root - 9; p--) if (mod(p, 12) === fpc) { cand.push(p); break; }
        for (let p = root + 1; p <= root + 9; p++) if (mod(p, 12) === fpc) { cand.push(p); break; }
        cand.push(root - 12, root + 12);
        // la voce più grave sopra i bassi (i tenori, o con tre voci i contralti): la quinta non la incrocia
        const ups = up(a.t).filter(x => x != null), ten = ups.length ? Math.min(...ups) : null;
        const nxt = uniq[j + 1];
        m = cand.find(p => p >= r[0] && p <= r[1] && (ten == null || p < ten) && !parallel(last, p, a.t) &&
          !(nxt && !nxt.rest && parallel(p, nxt.s.voicing[3], nxt.t))) || root;   // dopo la quinta torna la fondamentale
      }
      last = m;
      return m;
    });
    uniq.forEach((a, j) => {
      const end = j + 1 < uniq.length ? uniq[j + 1].t : sc.end;
      if (a.rest) { rest(a.t, end - a.t); return; }
      out.push({ start: a.t, dur: end - a.t, midi: notes[j], spell: T.spellInChord(notes[j], a.s.ch, fifths), lyric: { text: 'bom', syl: 'single' }, bom: true });
    });
    if (!uniq.length) rest(sc.start, sc.end - sc.start);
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

  S.engine = { harmonize, walkLine, buildSlots, makeSections, voiceSetup, voiceOrder, secVoices, coroOf, keyScale, transposeSong, suggestTranspose, PRESETS, INNO, LINE, CAD, STILL, VOICE_NAMES, barLen, beatLen, allBars, hasPickup, posLabel, chordAt };
})(globalThis.SATB = globalThis.SATB || {});
