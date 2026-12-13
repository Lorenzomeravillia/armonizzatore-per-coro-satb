/* Arrangiamento: strofe, idee armoniche (riarmonizzazione a partire dalle sigle dell'utente),
   scelta delle idee secondo il colore di ogni strofa, stima della difficoltà delle parti. */
(function (S) {
  'use strict';
  const T = S.theory, E = S.engine, mod = T.mod;
  const MAJ = [0, 2, 4, 5, 7, 9, 11], MIN = [0, 2, 3, 5, 7, 8, 10];
  // livelli di colore di una strofa: fino a quale livello di idea (1 colorano, 2 cambiano l'armonia, 3 audaci),
  // quante idee per gruppo ogni `per` battute (t note aggiunte, c cadenze e pedali, h armonia, l linee: basso
  // walking e passaggi cromatici) e il colore delle voci nel motore (0–3: estensioni, terze parallele, note di
  // passaggio, ritardi)
  const LEVELS = ['Semplice', 'Leggero', 'Colorito', 'Ricco', 'Molto ricco', 'Audace'];
  const LV = [
    { max: 0, per: 4, t: 0, c: 0, h: 0, l: 0, voice: 0 },
    { max: 1, per: 8, t: 1, c: 1, h: 0, l: 1, voice: 1 },
    { max: 1, per: 4, t: 1, c: 1, h: 0, l: 1, voice: 1 },
    { max: 2, per: 4, t: 2, c: 1, h: 1, l: 1, voice: 2 },
    { max: 2, per: 4, t: 2, c: 2, h: 2, l: 2, voice: 2 },
    { max: 3, per: 4, t: 2, c: 2, h: 2, l: 2, voice: 3 },
  ];
  const lvOf = c => LV[Math.max(0, Math.min(LV.length - 1, c | 0))];
  // il colore più semplice in cui un'idea di questo livello entra da sola: 1 Leggero, 2 Ricco, 3 Audace
  const needOf = lvl => Math.max(1, LV.findIndex(v => v.max >= lvl));
  // i livelli prima di Leggero e Molto ricco: Semplice, Colorito, Ricco, Audace
  const FROM_OLD = [0, 2, 3, 5];
  // idee che colorano senza cambiare la funzione dell'accordo / idee che cambiano l'armonia
  const COLOR = new Set(['tens', 'sus', 'cad64', 'picardy', 'ped', 'sub2']);
  // idee che non cambiano gli accordi ma una linea: il basso che cammina, una voce che passa per il semitono
  const LINE = new Set(['walk', 'walkc', 'chr']);
  const groupOf = type => type === 'tens' ? 't' : COLOR.has(type) ? 'c' : LINE.has(type) ? 'l' : 'h';
  const TITLES = {
    tens: 'Nota aggiunta', sus: 'Ritardo 4–3 sulla dominante', cad64: 'Quarta e sesta di cadenza', picardy: 'Terza piccarda',
    ped: 'Pedale di tonica', sub2: 'II al posto del IV', sec: 'Dominante secondaria', iiV: 'II–V alla cadenza',
    iv: 'Sottodominante minore (prestito)', bVI: '♭VI–♭VII–I (prestito modale)', bVII: '♭VII–I (cadenza modale)',
    dim: 'Diminuita di passaggio', cliche: 'Linea cromatica sull\'accordo', trit: 'Sostituzione di tritono',
    iiVof: 'Tonicizzazione', dec: 'Cadenza d\'inganno',
    walk: 'Basso walking', walkc: 'Basso walking cromatico', chr: 'Passaggio cromatico',
  };

  function hash(a) { let h = 2166136261; for (const ch of String(a)) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); } return ((h >>> 0) % 10000) / 10000; }

  // ---------- strofe ----------
  // ottava in cui una voce canta la melodia (ai tenori di solito un'ottava sotto)
  function octaveFor(melody, mv, ranges) {
    if (!ranges || !melody.length) return 0;
    const r = ranges[mv], center = (r[0] + r[1]) / 2;
    let best = 0, bc = Infinity;
    for (const k of [0, -12, 12]) {
      let c = Math.abs(k) * 0.02, tot = 0, mean = 0;
      for (const n of melody) { tot += n.dur; mean += (n.midi + k) * n.dur; }
      for (const n of melody) {
        const p = n.midi + k;
        if (p < r[0]) c += (r[0] - p) * n.dur / tot * 10;
        if (p > r[1]) c += (p - r[1]) * n.dur / tot * 10;
      }
      c += Math.abs(mean / tot - center) * 0.05;
      if (c < bc) { bc = c; best = k; }
    }
    return best;
  }
  // ---------- note forse scritte nell'ottava sbagliata ----------
  // Nelle melodie cantate i salti di più di un'ottava sono rarissimi: di solito è una nota (o un tratto) scritta
  // un'ottava sopra o sotto, tipico di un MIDI ricavato da una registrazione. Si cerca, nota per nota, lo
  // spostamento (0, ±1 o ±2 ottave) che toglie i salti di più di un'ottava spostando meno musica possibile,
  // lasciando la linea più cantabile e le note vicine al registro del brano (programmazione dinamica): così torna
  // anche una nota sola un'ottava sotto in una scala che scende, e un tratto un'ottava sopra viene riportato giù
  // tutto insieme. Si segnalano solo i tratti che, con il resto già corretto, lascerebbero un salto di più di
  // un'ottava: le ottave giuste (12 semitoni) non contano. Pesi tarati spostando di un'ottava tratti a caso dei brani
  // di prova: nove volte su dieci torna proprio il tratto spostato, e nei brani giusti non si segnala niente.
  // Restituisce i tratti consecutivi con lo stesso spostamento consigliato: { start, end (sedicesimi), n note,
  // oct (-1: un'ottava sotto, +1 sopra…), from, to (midi del salto più grande che il tratto toglie) }.
  function octaveSuspects(melody) {
    const ns = (melody || []).filter(n => n.midi != null).slice().sort((a, b) => a.start - b.start);
    if (ns.length < 3) return [];
    // un salto di più di un'ottava costa tanto; oltre la quinta un poco, solo per scegliere la linea più cantabile
    const big = d => { d = Math.abs(d); return (d > 12 ? 30 + 4 * (d - 12) : 0) + Math.max(0, d - 7); };
    const huge = (a, b) => Math.abs(a.midi - b.midi) > 12;
    if (!ns.some((n, i) => i && huge(n, ns[i - 1]))) return [];
    const SH = [0, -12, 12, -24, 24];
    // registro: la mediana delle altezze (pesata con le durate); oltre una sesta maggiore di distanza costa
    const srt = ns.map(n => [n.midi, n.dur]).sort((a, b) => a[0] - b[0]), half = srt.reduce((t, x) => t + x[1], 0) / 2;
    let acc = 0, med = srt[0][0];
    for (const [m, d] of srt) { acc += d; if (acc >= half) { med = m; break; } }
    const pen = (n, s) => (0.3 + 0.01 * Math.max(1, n.dur)) * Math.abs(s) / 12 + Math.max(0, Math.abs(n.midi + s - med) - 9);
    let cost = SH.map(s => pen(ns[0], s));
    const back = [];
    for (let i = 1; i < ns.length; i++) {
      const bk = [], nc = SH.map((s, j) => {
        let best = Infinity, arg = 0;
        SH.forEach((r, k) => {
          const c = cost[k] + big(ns[i].midi + s - ns[i - 1].midi - r);
          if (c < best - 1e-9) { best = c; arg = k; }
        });
        bk[j] = arg; return best + pen(ns[i], s);
      });
      back.push(bk); cost = nc;
    }
    let j = cost.indexOf(Math.min(...cost));
    const sh = new Array(ns.length);
    for (let i = ns.length - 1; i >= 0; i--) { sh[i] = SH[j]; if (i) j = back[i - 1][j]; }
    const out = [];
    ns.forEach((n, i) => {
      if (!sh[i]) return;
      const last = out[out.length - 1];
      if (last && last.s === sh[i] && last.b === i - 1) { last.end = n.start + n.dur; last.n++; last.b = i; return; }
      out.push({ start: n.start, end: n.start + n.dur, n: 1, oct: sh[i] / 12, s: sh[i], a: i, b: i });
    });
    // un tratto serve solo se, con il resto già corretto, senza spostarlo resterebbe un salto di più di un'ottava
    const need = (g, i, j) => i >= 0 && j < ns.length && Math.abs(ns[j].midi + (j > g.b ? sh[j] : 0) - ns[i].midi - (i < g.a ? sh[i] : 0)) > 12;
    const keep = out.filter(g => need(g, g.a - 1, g.a) || need(g, g.b, g.b + 1));
    for (const g of keep) {
      // il salto che il tratto toglie: quello d'ingresso se supera l'ottava, se no quello d'uscita
      const pin = g.a > 0 ? [ns[g.a - 1].midi, ns[g.a].midi] : null, pout = g.b + 1 < ns.length ? [ns[g.b].midi, ns[g.b + 1].midi] : null;
      const w = p => p ? Math.abs(p[1] - p[0]) : -1, p = w(pin) > 12 || w(pin) >= w(pout) ? pin : pout;
      g.from = p ? p[0] : null; g.to = p ? p[1] : null;
      delete g.s; delete g.a; delete g.b;
    }
    return keep;
  }
  // ---------- la melodia nell'estensione della sezione che la canta ----------
  // con la trasposizione t (semitoni) e, per ogni strofa, l'ottava che expandVerses sceglierebbe:
  // quante note escono, troppo gravi o troppo acute, e di quanto
  function melodyFit(melody, strofe, ranges, t) {
    const mel = melody.map(n => ({ midi: n.midi + t, dur: n.dur }));
    const verses = (strofe && strofe.length ? strofe : [{ mv: 0 }]).map((x, k) => {
      const mv = x.mv || 0, r = ranges[mv], oct = octaveFor(mel, mv, ranges);
      let low = 0, high = 0, over = 0;
      for (const n of mel) {
        const p = n.midi + oct;
        if (p < r[0]) { low++; over += r[0] - p; } else if (p > r[1]) { high++; over += p - r[1]; }
      }
      return { k, mv, oct, low, high, over };
    });
    return { t, verses, out: verses.reduce((a, v) => a + v.low + v.high, 0), over: verses.reduce((a, v) => a + v.over, 0) };
  }
  // proposta: la trasposizione più piccola (in semitoni) che porta la melodia dentro l'estensione in tutte
  // le strofe; a parità, la tonalità con meno alterazioni (sei diesis o bemolli pesano come un semitono e mezzo
  // in più, cinque come mezzo). Una sola tonalità per tutto il brano; l'ottava di ogni strofa resta automatica.
  // Restituisce la situazione attuale (now), la migliore (best) e se conviene proporla (better).
  function proposeKey(song, strofe, ranges, cur) {
    cur = cur || 0;
    const keyOf = t => t ? E.transposeSong(Object.assign({}, song, { melody: [], chords: [] }), t).key : song.key;
    const cand = [];
    for (let t = -6; t <= 6; t++) {
      const f = melodyFit(song.melody, strofe, ranges, t), key = keyOf(t), ac = Math.abs(key.fifths);
      cand.push(Object.assign(f, { key, cost: Math.abs(t) + (ac >= 6 ? 1.5 : ac === 5 ? 0.5 : 0), ac }));
    }
    const cmp = (a, b) => (a.out - b.out) || (a.out ? a.over - b.over : 0) || (a.cost - b.cost) || (a.ac - b.ac) || (Math.abs(a.t) - Math.abs(b.t)) || (a.t - b.t);
    cand.sort(cmp);
    const best = cand[0], now = cand.find(c => c.t === cur) || melodyFit(song.melody, strofe, ranges, cur);
    return { now, best, better: now.out > 0 && best.out < now.out && best.t !== cur };
  }
  function verseLyric(n, k, nVerses) {
    if (!n.lyrics) return k === 0 || nVerses <= 1 ? n.lyric : null;
    if (k < nVerses) return n.lyrics[k] || null;
    return n.lyrics[0] || null; // strofa senza testo: si ripete quello della prima
  }
  // ripete la melodia per ogni strofa, con il testo della strofa; ogni strofa è una sezione con le sue scelte
  function expandVerses(song, strofe, ranges) {
    strofe = strofe && strofe.length ? strofe : [{ colore: 0, mv: 0, mode: 'homo' }];
    const n = strofe.length, L = song.end, bl = E.barLen(song);
    const nVerses = song.verses || 1;
    const bars0 = (song.bars && song.bars.length ? song.bars : [0]).filter(b => b < L);
    const all = E.allBars(song).filter(b => b < L);
    const pickup = E.hasPickup(song) ? bars0[1] : 0;
    const merge = pickup > 0 && (L - all[all.length - 1]) + pickup === bl; // ultima battuta + anacrusi = una battuta intera
    const out = Object.assign({}, song, { melody: [], chords: [], bars: [], end: L * n });
    const secs = [];
    for (let k = 0; k < n; k++) {
      const off = k * L, cfg = Object.assign({ colore: 0, mv: 0, mode: 'homo' }, strofe[k]);
      const shift = octaveFor(song.melody, cfg.mv, ranges);
      for (const b of all) { if (k > 0 && b === 0 && merge) continue; out.bars.push(b + off); }
      for (const nn of song.melody) {
        const sp = nn.spell ? Object.assign({}, nn.spell, { oct: nn.spell.oct + shift / 12 }) : null;
        const m = Object.assign({}, nn, { start: nn.start + off, midi: nn.midi + shift, spell: sp, lyric: n > 1 || nn.lyrics ? verseLyric(nn, k, nVerses) : nn.lyric });
        delete m.lyrics;
        out.melody.push(m);
      }
      for (const c of song.chords) out.chords.push({ start: c.start + off, ch: c.ch });
      secs.push(Object.assign({ start: off, end: off + L, mv: cfg.mv, mode: cfg.mode, pos: cfg.pos === 'sopra' ? 'sopra' : 'sotto', level: cfg.colore | 0, colore: lvOf(cfg.colore).voice, pop: (cfg.pop | 0) === 4 ? 0 : Math.max(0, Math.min(3, cfg.pop | 0)), inno: (cfg.pop | 0) === 4, bom: !!cfg.bom, shift, idx: k }, Array.isArray(cfg.voci) ? { voci: cfg.voci.slice(0, 4) } : null));
    }
    return { song: out, sections: secs };
  }

  // ---------- teoria per le idee ----------
  function keyInfo(song) {
    const tonic = T.keyTonic(song.key), minor = song.key.mode === 'minor';
    const tl = T.spellInKey(60 + tonic, song.key.fifths).step;
    return { tonic, minor, tl, fifths: song.key.fifths };
  }
  const accTxt = a => a > 0 ? '#'.repeat(a) : 'b'.repeat(-a);
  // nome di un grado della scala con alterazione: (5, -1) in Do maggiore = Ab
  function degName(K, deg, alter) {
    const L = T.LETTERS[(T.LETTERS.indexOf(K.tl) + deg) % 7];
    const pc = mod(K.tonic + (K.minor ? MIN : MAJ)[deg] + (alter || 0), 12);
    const sp = T.spellWithLetter(60 + pc, L) || T.spellInKey(60 + pc, K.fifths);
    return sp.step + accTxt(sp.alter);
  }
  // nota a una certa distanza dalla fondamentale di un accordo, con la lettera giusta (Re + quinta = La)
  function above(ch, steps, semis) {
    const L = T.LETTERS[(T.LETTERS.indexOf(ch.rootStep) + steps + 7) % 7];
    const sp = T.spellWithLetter(60 + mod(ch.root + semis, 12), L);
    return sp ? sp.step + accTxt(sp.alter) : null;
  }
  const rootName = ch => ch.rootStep + accTxt(ch.rootAlter);
  function quality(ch) {
    if (!ch || ch.nc) return null;
    const th = ch.tones.find(t => t.role === 'third'), su = ch.tones.find(t => t.role === 'sus');
    const fi = ch.tones.find(t => t.role === 'fifth'), sv = ch.tones.find(t => t.role === 'sev');
    if (th && th.iv === 3 && fi && fi.iv === 6) return sv && sv.iv === 10 ? 'hdim' : 'dim';
    if (th && th.iv === 4 && fi && fi.iv === 8) return 'aug';
    if (su) return 'sus';
    if (th && th.iv === 4) return sv && sv.iv === 10 ? 'dom' : 'maj';
    if (th && th.iv === 3) return 'min';
    return 'pow';
  }
  const plain = ch => ch.bass == null && !ch.tones.some(t => ['sev', 'sixth', 'ext', 'sus'].includes(t.role));

  // tensioni ammesse in melodia sopra ogni tipo di accordo: [comuni, solo con il colore più forte]
  const TENS = { maj: [[2, 9], [6]], min: [[2, 5, 10, 9], [11]], dom: [[2, 9], [1, 3, 6, 8]], sus: [[2, 9, 10], []], dim: [[2, 5, 8, 11], []], hdim: [[2, 5, 8], []], aug: [[2, 10, 6], []], pow: [[2, 5, 9, 10], []] };
  // quanto la melodia sta bene su un accordo nel tratto [s, e): Infinity se una nota lunga stride
  function fit(song, ch, s, e, lvl, onBeat) {
    if (!ch || ch.nc) return Infinity;
    const q = quality(ch), pcs = new Set(ch.tones.map(t => mod(ch.root + t.iv, 12)));
    if (ch.bass != null) pcs.add(ch.bass);
    const [ok, alt] = TENS[q] || [[], []];
    const mel = song.melody;
    let cost = 0;
    for (let k = 0; k < mel.length; k++) {
      const n = mel[k];
      if (n.start >= e || n.start + n.dur <= s) continue;
      const pc = mod(n.midi, 12);
      if (pcs.has(pc)) continue;
      const ov = Math.min(e, n.start + n.dur) - Math.max(s, n.start);
      const iv = mod(pc - ch.root, 12);
      const held = n.start < s;
      const long = ov >= 4 || (onBeat(n.start) && ov >= 3) || (held && ov >= 2);
      if (ok.includes(iv)) { cost += 0.15 * ov; continue; }
      const pv = mel[k - 1], nx = mel[k + 1];
      const stepIn = pv && Math.abs(pv.midi - n.midi) <= 2 && pv.start + pv.dur === n.start;
      const stepOut = nx && Math.abs(nx.midi - n.midi) <= 2 && n.start + n.dur === nx.start;
      if (!long && !held && (stepIn || stepOut)) { cost += 0.1 * ov; continue; } // nota di passaggio o di volta
      if (alt.includes(iv) && lvl >= 3 && !long) { cost += 0.5 * ov; continue; }
      if (long) return Infinity;
      // nota breve e staccata che sta un semitono sopra una nota dell'accordo: stride
      if (pcs.has(mod(pc - 1, 12))) return Infinity;
      cost += 0.6 * ov;
    }
    return cost;
  }
  function spansOf(song, secs) {
    const out = [];
    const secAt = t => { let k = 0; for (let i = 0; i < secs.length; i++) if (secs[i].start <= t) k = i; return k; };
    song.chords.forEach((c, i) => {
      const end = Math.min(i + 1 < song.chords.length ? song.chords[i + 1].start : song.end, secs[secAt(c.start)].end);
      if (end > c.start) out.push({ start: c.start, end, ch: c.ch, sec: secAt(c.start) });
    });
    return out;
  }

  // ---------- le idee ----------
  function ideas(song, secs, ranges) {
    const K = keyInfo(song), beat = E.beatLen(song), bl = E.barLen(song);
    const scale = E.keyScale(song), bpb = Math.round(bl / beat), R3 = (ranges || E.PRESETS.amatoriale.ranges)[3];
    const bars = E.allBars(song);
    const barStart = t => { let b = bars[0]; for (const x of bars) if (x <= t) b = x; else break; return b; };
    const isBar = t => bars.includes(t);
    const onBeat = t => (t - barStart(t)) % beat === 0;
    const sp = spansOf(song, secs);
    const rel = ch => mod(ch.root - K.tonic, 12);
    const isTon = ch => ch && !ch.nc && rel(ch) === 0 && ['maj', 'min'].includes(quality(ch));
    const isDom = ch => ch && !ch.nc && rel(ch) === 7 && ['maj', 'dom', 'sus'].includes(quality(ch));
    const tonicName = degName(K, 0, 0), tonicSym = tonicName + (K.minor ? 'm' : '');
    const melHas = (pc, s, e) => song.melody.some(n => n.start < e && n.start + n.dur > s && mod(n.midi, 12) === pc && n.dur >= 2);
    // accordi dell'utente nel tratto [s, e): quello che suona in s e quelli che cominciano dopo
    const symsAt = (s, e) => {
      let first = null;
      const out = [];
      for (const c of song.chords) { if (c.start <= s) first = c.ch.sym; else if (c.start < e) out.push(c.ch.sym); }
      return first ? [first].concat(out) : out;
    };
    const out = [];
    const add = (type, lvl, s, e, to, variant, detail, value, dep, grp) => {
      if (e <= s || to.some(x => !x.sym)) return;
      const sec = secs.findIndex(x => x.start <= s && s < x.end);
      if (sec < 0 || secs[sec].end < e) return;
      const chs = to.map(x => ({ start: x.start, sym: x.sym, ch: T.parseChord(x.sym) }));
      if (chs.some(x => !x.ch || x.ch.unknown)) return;
      let f = 0;
      for (let k = 0; k < chs.length; k++) {
        const a = chs[k].start, b = k + 1 < chs.length ? chs[k + 1].start : e;
        const ff = fit(song, chs[k].ch, a, b, lvl, onBeat);
        if (!isFinite(ff)) return;
        f += ff;
      }
      out.push({ key: type + ':' + s + ':' + e + ':' + variant, type, lvl, s, e, to: chs, from: symsAt(s, e), title: TITLES[type], detail: detail || '', value: value - f * 0.3, sec, dep: dep || null, grp: grp || null, variant });
      return out[out.length - 1];
    };
    // c'è una linea di basso che cammina da un accordo all'altro senza stridere con la melodia? (le altre voci
    // il motore le sa solo dopo: qui si guarda la melodia e un basso nel mezzo della sua estensione)
    const near = (pc, ref) => { let m = ref - mod(ref - pc, 12); if (ref - m > 6) m += 12; return m; };
    const melMidi = t => { const n = song.melody.find(x => x.start <= t && t < x.start + x.dur); return n ? n.midi : null; };
    const canWalk = (a, b, ws, chrom) => {
      const n = Math.round((a.end - ws) / beat), pa = a.ch.bass != null ? a.ch.bass : a.ch.root, pb = b.ch.bass != null ? b.ch.bass : b.ch.root;
      const P = Math.max(R3[0] + 2, Math.min(R3[1] - 2, near(pa, Math.round((R3[0] + R3[1]) / 2) - 2))), C = near(pb, P);
      const pcs = new Set(T.chordPcs(a.ch, true)); if (a.ch.bass != null) pcs.add(a.ch.bass);
      const tAt = j => j >= n ? a.end : ws + j * beat, mel = t => [{ m: melMidi(t), mel: true }];
      return E.walkLine({ P, C, n, lo: R3[0], hi: R3[1], maxLeap: 7, scale, chrom, chord: () => pcs,
        strong: j => { const k = Math.round((ws + j * beat - barStart(ws + j * beat)) / beat); return k === 0 || (bpb === 4 && k === 2); },
        prev: j => mel(tAt(j) - 1e-3), at: j => mel(tAt(j)) });
    };
    // un passaggio cromatico tra due accordi: una nota dell'uno va a una nota dell'altro di un tono, e il
    // semitono in mezzo non è nella scala, non sta contro le altre note dell'accordo né contro la melodia
    const chromPass = (a, b) => {
      const ta = T.chordPcs(a.ch, true), tb = T.chordPcs(b.ch, true), t0 = a.end - Math.min(beat, (a.end - a.start) / 2);
      const m0 = melMidi(a.end - 1e-3), m1 = melMidi(a.end), out = [];
      for (const x of ta) for (const d of [2, -2]) {
        const y = mod(x + d, 12), z = mod(x + d / 2, 12);
        if (!tb.includes(y) || scale.has(z) || ta.includes(z)) continue;
        if (ta.some(o => o !== x && (mod(o - z, 12) === 1 || mod(o - z, 12) === 11))) continue;
        if (song.melody.some(n => n.start < a.end && n.start + n.dur > t0 && [0, 1, 11].includes(mod(n.midi - z, 12)))) continue;
        // la melodia fa già quel movimento: un'altra voce con lei farebbe ottave parallele
        if (m0 != null && m1 != null && mod(m0, 12) === x && mod(m1, 12) === y) continue;
        out.push({ x, y, z, d });
      }
      return out;
    };
    for (let j = 0; j < sp.length; j++) {
      const a = sp[j];
      if (!a.ch || a.ch.nc) continue;
      const b = sp[j + 1] && sp[j + 1].sec === a.sec && sp[j + 1].start === a.end ? sp[j + 1] : null;
      const c2 = b && sp[j + 2] && sp[j + 2].sec === a.sec ? sp[j + 2] : null;
      const q = quality(a.ch), r = rel(a.ch), L = a.end - a.start, nb = L / beat;
      const m = nb >= 2 ? a.start + Math.ceil(nb / 2) * beat : null;
      const R = rootName(a.ch);
      const bLast = b && !(sp[j + 2] && sp[j + 2].sec === b.sec);
      const isSecStart = a.start === secs[a.sec].start;
      const finalSec = a.sec === secs.length - 1;
      const bq = b && !b.ch.nc ? quality(b.ch) : null;
      const cad = b && isDom(a.ch) && isTon(b.ch);

      // 1. note aggiunte: sesta, nona, settime. Nei corali a quattro voci (tools/corali/finali.py) la dissonanza
      // sta dove porta da qualche parte, e l'accordo d'arrivo resta una triade:
      // - la sesta aggiunta è quella della sottodominante che va alla dominante (IV con la sesta, poi V: 96
      //   volte su 100); sulla tonica e sugli altri gradi è un colore da jazz, e resta tra le idee audaci;
      // - la settima sta sulla dominante che va alla tonica (prima del finale 6-8 volte su 10) e sugli accordi
      //   minori che vanno una quarta sopra (II7–V);
      // - la settima maggiore è più di casa sul IV che sulla tonica.
      if (plain(a.ch) && nb >= 2) {
        const up4 = b && !b.ch.nc && mod(b.ch.root - a.ch.root, 12) === 5, toDom = b && isDom(b.ch);
        if (q === 'maj' && r !== 7) {
          const pre = r === 5 && toDom;
          for (const [suf, iv, lv, nm, v] of [['6', 9, pre ? 2 : 3, pre ? 'sesta, verso la dominante' : 'sesta', pre ? 4 : 1.5], ['add9', 2, 1, 'nona', 2], ['maj7', 11, 2, 'settima maggiore', r === 5 ? 3 : 2]]) {
            if (iv === 11 && melHas(a.ch.root, a.start, a.end)) continue;
            add('tens', lv, a.start, a.end, [{ start: a.start, sym: R + suf }], suf, nm, v + (melHas(mod(a.ch.root + iv, 12), a.start, a.end) ? 2.5 : 0));
          }
        } else if (q === 'min') {
          const tonicMinor = K.minor && r === 0, ivMinor = K.minor && r === 5;
          if (!tonicMinor) add('tens', 1, a.start, a.end, [{ start: a.start, sym: R + 'm7' }], 'm7', 'settima', (up4 ? 3.5 : 2) + (melHas(mod(a.ch.root + 10, 12), a.start, a.end) ? 2 : 0));
          if (tonicMinor) add('tens', 2, a.start, a.end, [{ start: a.start, sym: R + 'm(add9)' }], 'madd9', 'nona', 2 + (melHas(mod(a.ch.root + 2, 12), a.start, a.end) ? 2.5 : 0));
          if (ivMinor || tonicMinor) add('tens', ivMinor && toDom ? 2 : 3, a.start, a.end, [{ start: a.start, sym: R + 'm6' }], 'm6', ivMinor && toDom ? 'sesta, verso la dominante' : 'sesta', (ivMinor && toDom ? 3.5 : 1.5) + (melHas(mod(a.ch.root + 9, 12), a.start, a.end) ? 2.5 : 0));
        } else if (q === 'maj' && r === 7) {
          add('tens', 1, a.start, a.end, [{ start: a.start, sym: R + '7' }], '7', 'settima di dominante', (cad ? 4.5 : 2.5) + (melHas(mod(a.ch.root + 10, 12), a.start, a.end) ? 2 : 0));
        }
      }
      if (q === 'dom' && a.ch.bass == null && nb >= 2 && !a.ch.tones.some(t => t.role === 'ext' || t.role === 'sus')) {
        add('tens', 2, a.start, a.end, [{ start: a.start, sym: R + '9' }], '9', 'nona di dominante', 2 + (melHas(mod(a.ch.root + 2, 12), a.start, a.end) ? 2.5 : 0));
        if (melHas(mod(a.ch.root + 9, 12), a.start, a.end)) add('tens', 3, a.start, a.end, [{ start: a.start, sym: R + '13' }], '13', 'tredicesima', 3);
      }
      // 2. ritardo 4-3 e quarta e sesta sulla dominante che va alla tonica
      if (cad && m && (q === 'maj' || q === 'dom') && a.ch.bass == null) {
        add('sus', 1, a.start, a.end, [{ start: a.start, sym: R + (q === 'dom' ? '7sus4' : 'sus4') }, { start: m, sym: a.ch.sym }], 'sus', '', 4 + (bLast ? 1 : 0), null, 'k' + b.start);
        if (isBar(b.start)) add('cad64', 1, a.start, a.end, [{ start: a.start, sym: tonicSym + '/' + degName(K, 4, 0) }, { start: m, sym: a.ch.sym }], '64', '', 4.5 + (bLast ? 1 : 0), null, 'k' + b.start);
      }
      if (b && c2 && isDom(a.ch) && isDom(b.ch) && b.ch.root === a.ch.root && isTon(c2.ch) && isBar(a.start) && a.ch.bass == null && L >= 2 * beat) {
        add('cad64', 1, a.start, a.end, [{ start: a.start, sym: tonicSym + '/' + degName(K, 4, 0) }], '64w', '', 5, { t: b.start, bass: b.ch.root }, 'k' + c2.start);
        if (q === 'maj' || q === 'dom') add('sus', 1, a.start, a.end, [{ start: a.start, sym: R + (q === 'dom' ? '7sus4' : 'sus4') }], 'susw', '', 4.5, { t: b.start, bass: b.ch.root }, 'k' + c2.start);
      }
      // 3. finale in maggiore di una strofa in minore
      if (K.minor && !b && isTon(a.ch) && q === 'min') add('picardy', 1, a.start, a.end, [{ start: a.start, sym: R }], 'pic', 'finale in maggiore', finalSec ? 5 : 2.5);
      // 4. pedale di tonica: I – IV (o V) – I con il basso fermo
      if (isTon(a.ch) && b && c2 && isTon(c2.ch) && b.ch.bass == null && !b.ch.nc && b.end - b.start <= 2 * bl) {
        const br = rel(b.ch);
        if (br === 5 || br === 7) add('ped', br === 5 ? 1 : 2, b.start, b.end, [{ start: b.start, sym: b.ch.sym + '/' + tonicName }], 'ped', '', 3.5 + (isSecStart ? 1 : 0) + (secs[a.sec].mode === 'pad' ? 1 : 0));
      }
      // 5. II al posto del IV prima della dominante
      if (!K.minor && r === 5 && q === 'maj' && plain(a.ch) && b && isDom(b.ch)) add('sub2', 1, a.start, a.end, [{ start: a.start, sym: degName(K, 1, 0) + 'm7' }], 'ii7', '', 3);
      // 6. dominante secondaria verso un accordo che non è la tonica
      if (b && bq && b.ch.bass == null) {
        const tr = rel(b.ch);
        const target = K.minor ? ([3, 8, 10].includes(tr) && bq === 'maj') || (tr === 5 && bq === 'min') || (tr === 7 && (bq === 'maj' || bq === 'dom'))
          : ([2, 4, 9].includes(tr) && bq === 'min') || ([5, 7].includes(tr) && (bq === 'maj' || bq === 'dom'));
        const already = (mod(b.ch.root - a.ch.root, 12) === 5 && (q === 'maj' || q === 'dom')) || b.ch.root === a.ch.root;
        if (target && !already) {
          const dn = above(b.ch, 4, 7), lt = mod(b.ch.root - 1, 12), sev = mod(b.ch.root + 5, 12);
          const tname = b.ch.sym.replace(/\/.*$/, '');
          const dep = { t: b.start, bass: b.ch.root };
          if (m) add('sec', 2, m, a.end, [{ start: m, sym: dn + '7' }], 'half', 'verso ' + tname, 4.5 + (melHas(lt, m, a.end) ? 2.5 : 0) + (melHas(sev, m, a.end) ? 1 : 0), dep);
          if (L <= bl && !isSecStart) add('sec', 2, a.start, a.end, [{ start: a.start, sym: dn + '7' }], 'whole', 'verso ' + tname, 3.5 + (melHas(lt, a.start, a.end) ? 2.5 : 0), dep);
          // 7. tonicizzazione: II–V verso l'accordo
          if (m && !isSecStart && L >= 2 * beat) {
            const ii = above(b.ch, 1, 2) + (bq === 'min' ? 'm7b5' : 'm7');
            add('iiVof', 3, a.start, a.end, [{ start: a.start, sym: ii }, { start: m, sym: dn + '7' }], 'iiV', 'II–V verso ' + tname, 3.5, dep);
          }
        }
      }
      // 8. II–V alla cadenza
      if (cad && m && a.ch.bass == null) add('iiV', 2, a.start, a.end, [{ start: a.start, sym: degName(K, 1, 0) + (K.minor ? 'm7b5' : 'm7') }, { start: m, sym: a.ch.sym }], 'iiV', '', 4 + (bLast ? 1 : 0), null, 'k' + b.start);
      // 9. sottodominante minore presa in prestito: IV – iv – I
      if (!K.minor && r === 5 && q === 'maj' && b && isTon(b.ch)) {
        const ivn = degName(K, 3, 0);
        const dep = { t: b.start, bass: b.ch.root }, g = 'k' + b.start;
        if (m) add('iv', 2, m, a.end, [{ start: m, sym: ivn + 'm' }], 'half', '', 5.5 + (bLast ? 1.5 : 0), dep, g);
        if (L <= bl) add('iv', 2, a.start, a.end, [{ start: a.start, sym: ivn + 'm' }], 'whole', '', 4 + (bLast ? 1 : 0), dep, g);
        add('iv', 3, m || a.start, a.end, [{ start: m || a.start, sym: ivn + 'm6' }], 'm6', 'con la sesta', 3.5 + (bLast ? 1 : 0), dep, g);
      }
      // 10. ♭VI–♭VII–I e ♭VII–I prima della tonica finale
      if (!K.minor && b && isTon(b.ch) && bLast && (isDom(a.ch) || r === 5)) {
        if (m) add('bVI', 3, a.start, a.end, [{ start: a.start, sym: degName(K, 5, -1) }, { start: m, sym: degName(K, 6, -1) }], 'bVI', '', b.sec === secs.length - 1 ? 5.5 : 4, { t: b.start, bass: b.ch.root }, 'k' + b.start);
        add('bVII', 3, a.start, a.end, [{ start: a.start, sym: degName(K, 6, -1) }], 'bVII', '', 3, { t: b.start, bass: b.ch.root }, 'k' + b.start);
      }
      // 11. diminuita di passaggio tra due accordi a distanza di tono (I – #I° – II)
      if (b && m && bq && bq !== 'dim' && mod(b.ch.root - a.ch.root, 12) === 2 && q !== 'dom' && q !== 'dim') {
        const dn = above(a.ch, 0, 1);
        add('dim', 2, m, a.end, [{ start: m, sym: dn + 'dim7' }], 'dim', 'verso ' + b.ch.sym.replace(/\/.*$/, ''), 4, { t: b.start, bass: b.ch.root });
      }
      // 12. linea cromatica su un accordo lungo: Lam – Lam(maj7) – Lam7 – Lam6, oppure Do – Do+ – Do6 – Do7 verso il IV
      if (plain(a.ch) && nb >= 3) {
        const parts = nb % 4 === 0 ? 4 : (nb === 3 || nb === 6) ? 3 : 0;
        if (parts && (L / parts) % 1 === 0) {
          const pl = L / parts, at = i => a.start + i * pl;
          if (q === 'min') {
            const syms = [R + 'm', R + 'm(maj7)', R + 'm7', R + 'm6'].slice(0, parts);
            add('cliche', 3, a.start, a.end, syms.map((sym, i) => ({ start: at(i), sym })), 'min', '', 4.5);
          } else if (q === 'maj' && parts === 4 && b && mod(b.ch.root - a.ch.root, 12) === 5) {
            add('cliche', 3, a.start, a.end, [R, R + 'aug', R + '6', R + '7'].map((sym, i) => ({ start: at(i), sym })), 'maj', '', 4, { t: b.start, bass: b.ch.root });
          }
        }
      }
      // 13. sostituzione di tritono della dominante
      if ((q === 'dom' || (q === 'maj' && r === 7)) && b && mod(b.ch.root - a.ch.root, 12) === 5 && a.ch.bass == null) {
        const tn = above(b.ch, 1, 1);
        const shared = melHas(mod(a.ch.root + 4, 12), a.start, a.end) || melHas(mod(a.ch.root + 10, 12), a.start, a.end);
        const dep = { t: b.start, bass: b.ch.root };
        if (m) add('trit', 3, m, a.end, [{ start: m, sym: tn + '7' }], 'half', 'verso ' + b.ch.sym.replace(/\/.*$/, ''), 3 + (shared ? 1 : 0), dep);
        if (L <= bl) add('trit', 3, a.start, a.end, [{ start: a.start, sym: tn + '7' }], 'whole', 'verso ' + b.ch.sym.replace(/\/.*$/, ''), 2.5 + (shared ? 1 : 0), dep);
      }
      // 14. cadenza d'inganno: la dominante va al VI invece che alla tonica (non alla fine della strofa)
      if (cad && !bLast && isBar(b.start)) add('dec', 2, b.start, b.end, [{ start: b.start, sym: K.minor ? degName(K, 5, 0) : degName(K, 5, 0) + 'm' }], 'dec', '', 3);
      // 15. basso walking verso l'accordo dopo: una nota per tempo (nell'ultima battuta dell'accordo);
      //     e la stessa linea con le note cromatiche, che arriva al nuovo accordo per semitono
      //     (non dove i bassi fanno bom bom: lì il basso batte i tempi); la linea cromatica dal colore Ricco
      const bassA = a.ch.bass != null ? a.ch.bass : a.ch.root;
      if (b && bq && secs[a.sec].mv !== 3 && !secs[a.sec].bom && beat >= 4 && L >= 2 * beat && L % beat === 0 && onBeat(a.start) && (b.ch.bass != null ? b.ch.bass : b.ch.root) !== bassA) {
        const ws = Math.max(a.start, a.end - bl), to = [{ start: ws, sym: a.ch.sym }], dep = { t: b.start, bass: b.ch.bass != null ? b.ch.bass : b.ch.root };
        const iv = mod((b.ch.bass != null ? b.ch.bass : b.ch.root) - bassA, 12), tn = b.ch.sym.replace(/\/.*$/, '');
        const v0 = 3.2 + (isBar(b.start) ? 0.5 : 0) + (iv === 5 || iv === 7 ? 0.4 : 0) + (secs[a.sec].mode === 'pad' ? 0.5 : 0);
        for (const chrom of [false, true]) {
          if (!canWalk(a, b, ws, chrom)) continue;
          const x = add(chrom ? 'walkc' : 'walk', chrom ? 2 : 1, ws, a.end, to, chrom ? 'wc' : 'w', 'verso ' + tn, v0 - (chrom ? 0.3 : 0), dep);
          if (x) { x.line = true; x.next = b.ch.sym; }
        }
      }
      // 16. passaggio cromatico in una voce: Do – Do+ (Sol–Sol♯–La) verso Lam, Do – (Mi–Mi♭–Re) Rem… (dal colore
      //     Ricco: nei colori leggeri le linee restano nella scala)
      if (b && bq && L >= 4) {
        const cp = chromPass(a, b);
        if (cp.length) {
          const t0 = a.end - Math.min(beat, L / 2), lead = cp.some(c => c.y === b.ch.root || mod(c.y - b.ch.root, 12) === (bq === 'min' ? 3 : 4));
          const x = add('chr', 2, t0, a.end, [{ start: t0, sym: a.ch.sym }], 'chr', 'verso ' + b.ch.sym.replace(/\/.*$/, ''), 3.2 + (lead ? 0.4 : 0) + (isBar(b.start) ? 0.3 : 0));
          if (x) { x.line = true; x.next = b.ch.sym; x.keep = b.start; }
        }
      }
    }
    return out;
  }

  // ---------- scelta delle idee ----------
  // quante idee e di che livello per ogni colore: vedi LV
  const bassAt = (x, t) => { let c = x.to[0]; for (const y of x.to) if (y.start <= t) c = y; return c.ch.bass != null ? c.ch.bass : c.ch.root; };
  function conflict(x, y) {
    if (x.s < y.e && y.s < x.e) return true;
    // il passaggio cromatico va verso l'accordo dopo: un'idea che lo cambia non sta con lui
    if (x.keep != null && !y.line && y.s <= x.keep && x.keep < y.e) return true;
    if (y.keep != null && !x.line && x.s <= y.keep && y.keep < x.e) return true;
    if (x.grp && x.grp === y.grp) return true;
    if (x.dep && y.s <= x.dep.t && x.dep.t < y.e && bassAt(y, x.dep.t) !== x.dep.bass) return true;
    if (y.dep && x.s <= y.dep.t && y.dep.t < x.e && bassAt(x, y.dep.t) !== y.dep.bass) return true;
    return false;
  }
  // ---------- le frasi della melodia ----------
  // Dove finisce una frase: prima di una pausa, alla fine della strofa e sulle note lunghe che chiudono un
  // giro di battute (di solito 4). Si cercano le note lunghe (almeno due tempi e almeno una volta e
  // mezza la durata tipica del brano); si prendono prima le più lunghe e, a parità, quelle alla fine della
  // quarta battuta della frase; una frase dura almeno tre battute, se non la chiude una pausa.
  // Per ogni frase: { sec, start, end, cad (inizio dell'ultima nota), apex (la nota più alta: inizio e fine) }.
  function phrases(song, secs) {
    const beat = E.beatLen(song), bl = E.barLen(song), bars = E.allBars(song);
    const mel = song.melody.filter(n => n.midi != null).slice().sort((a, b) => a.start - b.start);
    const durs = mel.map(n => n.dur).sort((a, b) => a - b), med = durs.length ? durs[durs.length >> 1] : beat;
    const out = [];
    secs.forEach((sc, k) => {
      const ns = mel.filter(n => n.start >= sc.start && n.start < sc.end);
      if (!ns.length) return;
      // la prima battuta intera della strofa: da lì si contano le battute (l'anacrusi non conta)
      const full = bars.find((b, i) => b >= sc.start && (i + 1 >= bars.length || bars[i + 1] - b === bl)) ?? sc.start;
      const barNo = t => Math.floor((t - full) / bl + 1e-9) + 1;
      const len = i => (i + 1 < ns.length ? ns[i + 1].start : sc.end) - ns[i].start;
      const ends = new Set([ns.length - 1]);
      ns.forEach((n, i) => { if (i + 1 < ns.length && ns[i + 1].start > n.start + n.dur + 1e-6 && len(i) >= beat) ends.add(i); });
      const cand = ns.map((n, i) => i).filter(i => !ends.has(i) && len(i) >= 2 * beat && len(i) >= med);
      // le battute dall'ultima fine di frase prima della nota (o dall'inizio della strofa)
      const since = i => { let p = -1; for (const e of ends) if (e < i && e > p) p = e; return barNo(ns[i].start) - (p < 0 ? 0 : barNo(ns[p + 1].start) - 1); };
      const score = i => { const b = since(i); return len(i) / beat + (b % 4 === 0 ? 1.5 : b % 2 === 0 ? 0.7 : 0); };
      // tra due fini di frase almeno tre battute (due prima di una pausa o della fine, che sono fini sicure)
      const b0 = Math.max(1, barNo(ns[0].start));
      const far = i => barNo(ns[i].start) - b0 >= 2 && [...ends].every(e => Math.abs(barNo(ns[e].start) - barNo(ns[i].start)) >= 3);
      // una nota lunga come le altre chiude la frase solo alla fine della quarta battuta
      const long = i => len(i) >= 1.5 * med || since(i) % 4 === 0;
      while (true) {
        const ok = cand.filter(i => !ends.has(i) && far(i) && long(i));
        if (!ok.length) break;
        ok.sort((a, b) => score(b) - score(a) || a - b);
        ends.add(ok[0]);
      }
      let a = 0;
      for (const e of [...ends].sort((x, y) => x - y)) {
        const ph = ns.slice(a, e + 1), top = Math.max(...ph.map(n => n.midi));
        // l'apice: la nota più alta; se torna più volte, la più lunga (poi la prima)
        const ap = ph.filter(n => n.midi === top).sort((x, y) => y.dur - x.dur || x.start - y.start)[0];
        out.push({ sec: k, start: ns[a].start, end: e + 1 < ns.length ? ns[e + 1].start : sc.end, cad: ns[e].start, apex: { s: ap.start, e: ap.start + ap.dur, midi: top } });
        a = e + 1;
      }
    });
    return out;
  }
  // il posto di un'idea nella frase: 'cad' se tocca la cadenza (dall'accordo prima dell'ultima nota alla fine
  // della frase, al più una battuta prima), 'apice' se tocca la nota più alta, altrimenti null
  function spotOf(x, phs, bl) {
    const ph = phs.find(p => p.start <= x.s && x.s < p.end) || phs.find(p => x.s < p.end && p.start < x.e);
    if (!ph) return { ph: -1, spot: null };
    const i = phs.indexOf(ph);
    // un'idea che arriva fino alla fine della frase (o comincia alla cadenza della seguente) è di cadenza
    const near = phs.filter((p, j) => j === i || (j === i + 1 && x.e > p.start));
    for (const p of near) if (x.e > p.cad - bl && x.s < p.end && x.s >= p.cad - 2 * bl) return { ph: phs.indexOf(p), spot: 'cad', last: p.end >= p.secEnd };
    if (x.s < ph.apex.e && ph.apex.s < x.e) return { ph: i, spot: 'apice' };
    return { ph: i, spot: null };
  }
  function select(list, secs, song, choices, seed) {
    const bars = E.allBars(song), bl = E.barLen(song);
    const barIdx = t => { let b = 0; while (b + 1 < bars.length && bars[b + 1] <= t) b++; return b; };
    const first = secs.map(sc => { let i = 0; while (i < bars.length && bars[i] < sc.start) i++; return i; });
    const win = x => x.sec + ':' + Math.max(0, Math.floor((barIdx(x.s) - first[x.sec]) / lvOf(secs[x.sec].level).per)) + groupOf(x.type);
    const phs = phrases(song, secs);
    for (const p of phs) p.secEnd = secs[p.sec].end;
    const chosen = [], counts = {}, same = {}, spots = {};
    const sameKey = x => x.sec + ':' + x.type + ':' + x.variant;
    // quante idee in ogni punto (cadenza o apice di una frase): in Leggero una, in Colorito un accordo e una
    // linea, da Ricco in su due accordi e una linea; la cadenza di fine strofa, la più forte, un accordo in più
    const spotKey = x => x.ph + ':' + x.spot + ':' + (x.line && secs[x.sec].level >= 2 ? 'l' : 'a');
    const room = x => (spots[spotKey(x)] || 0) < (x.line ? 1 : (secs[x.sec].level >= 3 ? 2 : 1) + (x.spot === 'cad' && x.lastCad ? 1 : 0));
    const take = x => {
      x.on = true; chosen.push(x); counts[win(x)] = (counts[win(x)] || 0) + 1; same[sameKey(x)] = (same[sameKey(x)] || 0) + 1;
      if (x.spot) spots[spotKey(x)] = (spots[spotKey(x)] || 0) + 1;
    };
    for (const x of list) {
      x.on = false; x.forced = choices[x.key] === true; x.refused = choices[x.key] === false;
      const sp = spotOf(x, phs, bl); x.ph = sp.ph; x.spot = sp.spot; x.lastCad = !!sp.last;
    }
    for (const x of list) if (x.forced && !chosen.some(y => conflict(x, y))) take(x);
    // le idee tolte a mano restano nella scelta come segnaposto: occupano il loro posto e poi non si usano,
    // così togliere un'idea non ne fa entrare un'altra al suo posto
    // da sole entrano solo le idee che cadono dove la frase ha bisogno di colore: alla cadenza o sulla nota più
    // alta; le altre restano proposte, da scegliere a mano
    // l'accordo d'arrivo di una frase (quello sull'ultima nota) resta una triade semplice: nei 628 corali
    // misurati il finale è sempre una triade (o una quinta vuota), mai un accordo con la sesta, la nona o la
    // settima. Un'idea che ci mette una nota aggiunta non entra da sola: resta tra le proposte.
    const triad = ch => ['maj', 'min'].includes(quality(ch)) && ch.tones.every(t => ['root', 'third', 'fifth'].includes(t.role));
    const arrival = x => !x.line && phs.some(p => x.s <= p.cad && p.cad < x.e && x.to.some((t, i) => (t.start >= p.cad || i + 1 >= x.to.length || x.to[i + 1].start > p.cad) && !triad(t.ch)));
    for (const x of list) x.arrival = arrival(x);
    let pool = list.filter(x => !x.forced && x.spot && !x.arrival);
    // le cadenze di fine strofa contano di più, e alla cadenza le idee fatte per la cadenza (ritardo, quarta e
    // sesta, II–V, sottodominante minore…) vengono prima; sull'apice va meglio un colore (nota aggiunta, dominante
    // secondaria) che una linea; la variante (seed) rimescola solo tra le idee ben piazzate
    // nel canto popolare il basso prende la fondamentale dove cambia l'accordo: la quarta e sesta (il basso
    // sulla quinta) solo se non c'è di meglio
    for (const x of pool) {
      x.score = x.value - (x.type === 'cad64' && secs[x.sec].pop ? 2 : 0) + (x.spot === 'cad' && x.lastCad ? 1 : 0) + (x.spot === 'cad' && x.grp ? 0.5 : 0) + (x.spot === 'apice' && (x.type === 'tens' || x.type === 'sec') ? 0.5 : 0) + (seed ? hash(seed + '|' + x.key) * 2 : 0);
    }
    // nessuna ripetizione ravvicinata: la stessa idea non torna nella frase dopo (né in quella prima)
    // (il basso walking, diatonico o cromatico, conta come una sola idea)
    const fam = x => x.type === 'walkc' ? 'walk' : x.type;
    const close = x => chosen.some(y => fam(y) === fam(x) && y.ph >= 0 && Math.abs(y.ph - x.ph) <= 1);
    // la migliore rimasta, ogni volta: chi ripete la stessa nota aggiunta nella strofa perde un po'
    while (pool.length) {
      let bi = -1, bs = -Infinity;
      pool.forEach((x, i) => { const sc = x.score - 1.2 * (same[sameKey(x)] || 0); if (sc > bs || (sc === bs && x.s < pool[bi].s)) { bs = sc; bi = i; } });
      const x = pool[bi];
      pool.splice(bi, 1);
      const lim = lvOf(secs[x.sec].level)[groupOf(x.type)];
      if ((counts[win(x)] || 0) >= lim) continue;
      if (!room(x) || close(x)) continue;
      if (chosen.some(y => conflict(x, y))) continue;
      take(x);
      pool = pool.filter(y => !conflict(x, y));
    }
    for (const x of chosen) if (x.refused) x.on = false;
    return chosen.filter(x => x.on).sort((a, b) => a.s - b.s);
  }
  function applyIdeas(chords, chosen, end) {
    let out = chords.slice();
    const active = (list, t) => { let c = null; for (const x of list) if (x.start <= t) c = x.ch; return c; };
    for (const x of chosen) {
      if (x.line) continue;   // le linee (basso walking, passaggi cromatici) non cambiano gli accordi
      const atEnd = active(out, x.e);
      out = out.filter(c => c.start < x.s || c.start >= x.e);
      for (const t of x.to) out.push({ start: t.start, ch: t.ch, idea: x.key });
      if (x.e < end && atEnd && !out.some(c => c.start === x.e)) out.push({ start: x.e, ch: atEnd });
      out.sort((a, b) => a.start - b.start);
    }
    return out;
  }

  // strofe ripetute, idee armoniche scelte e accordi che ne risultano
  function arrange(song, cfg) {
    cfg = cfg || {};
    const ex = expandVerses(song, cfg.strofe, cfg.ranges);
    const s2 = ex.song, secs = ex.sections;
    // solo le idee adatte al colore della strofa: in Semplice nessuna, in Audace tutte
    // con meno voci per l'accompagnamento niente linee (basso walking, passaggi cromatici): sono scritte per il
    // coro (anche a tre voci con i bassi); le voci di ogni strofa, o quelle di tutto il brano (cfg.red)
    // le idee dei colori più ricchi (`more`) si mostrano a parte: entrano solo se le si sceglie a mano
    const ch = cfg.choices || {};
    const redOf = sc => sc.voci ? E.secVoices(sc.mv, sc.pos, sc.voci).red : !!cfg.red;
    const all = s2.chords.length ? ideas(s2, secs, cfg.ranges).filter(x => !(x.line && redOf(secs[x.sec]))) : [];
    for (const x of all) { x.need = needOf(x.lvl); x.extra = x.lvl > lvOf(secs[x.sec].level).max; }
    const list = all.filter(x => !x.extra || ch[x.key] === true), more = all.filter(x => x.extra && ch[x.key] !== true);
    const chosen = select(list, secs, s2, ch, cfg.seed || 0);
    const chords = applyIdeas(s2.chords, chosen, s2.end);
    // le linee scelte vanno al motore, che le scrive nelle voci dopo aver disposto gli accordi
    const lines = chosen.filter(x => x.line).map(x => ({ key: x.key, type: x.type, s: x.s, e: x.e }));
    return { song: Object.assign({}, s2, { chords, lines }), sections: secs, ideas: list, more, chosen };
  }

  // ---------- difficoltà stimata di ogni parte (solo le note di armonia: la melodia è quella che è) ----------
  function difficulty(song, res) {
    const sc = E.keyScale(song);
    return res.voices.map((evs, v) => {
      let leaps = 0, big = 0, chrom = 0, chromLeap = 0, n = 0, lo = Infinity, hi = -Infinity, prev = null;
      evs.forEach((e, k) => {
        if (e.midi == null || e.mel) { prev = null; return; }
        n++; lo = Math.min(lo, e.midi); hi = Math.max(hi, e.midi);
        const nx = evs[k + 1] && evs[k + 1].midi != null && !evs[k + 1].mel ? evs[k + 1] : null;
        if (prev) {
          const d = Math.abs(e.midi - prev.midi);
          if (d > (v === 3 ? 7 : 5)) leaps++;
          if (d > (v === 3 ? 12 : 7)) big++;
        }
        if (!sc.has(mod(e.midi, 12))) {
          chrom++;
          if ((prev && Math.abs(e.midi - prev.midi) > 4) || (nx && Math.abs(nx.midi - e.midi) > 4)) chromLeap++;
        }
        prev = e;
      });
      if (!n) return { v, n: 0, level: -1, mel: true };
      const score = leaps / n * 14 + big * 0.8 + chrom / n * 6 + chromLeap * 1.4 + Math.max(0, hi - lo - 12) * 0.4;
      return { v, n, leaps, big, chrom, chromLeap, span: hi - lo, score, level: score < 1.5 ? 0 : score < 4 ? 1 : 2, mel: evs.some(e => e.mel) };
    });
  }

  S.arrange = { arrange, expandVerses, ideas, select, phrases, applyIdeas, difficulty, fit, quality, LEVELS, LV, FROM_OLD, TITLES, needOf, LINE, octaveFor, melodyFit, proposeKey, octaveSuspects };
})(globalThis.SATB = globalThis.SATB || {});
