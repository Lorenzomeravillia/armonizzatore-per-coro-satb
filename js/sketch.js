/* Modello dell'editor a tocco: la melodia è una fila di note (altezza o pausa, durata, accordo),
   le stanghette si calcolano da sole dal tempo e dalla levare, quindi le battute non devono mai "tornare".
   Conversione in ABC (per la pagina e per il disegno) e dal brano letto da ABC, MIDI o MusicXML.
   Tempi in sedicesimi (1 = semicroma), come nel resto della pagina. */
(function (S) {
  'use strict';
  const T = S.theory;
  const LET = 'CDEFGAB';

  function emptyDoc() {
    return { title: 'Nuova melodia', key: { fifths: 0, mode: 'major' }, meter: { num: 4, den: 4 }, pickup: 0, tempo: 90, notes: [], lyrics: [''] };
  }
  const barLen = doc => doc.meter.num * 16 / doc.meter.den;
  // raggruppamento delle crome: a gruppi di tre nei tempi composti, per semiminima negli altri
  const beamLen = doc => (doc.meter.den === 8 && doc.meter.num % 3 === 0) ? 6 : doc.meter.den === 2 ? 8 : 4;
  const beatLen = doc => (doc.meter.den === 8 && doc.meter.num % 3 === 0 && doc.meter.num > 3) ? 6 : 16 / doc.meter.den;

  // ---------- altezze ----------
  const dia = sp => sp.oct * 7 + LET.indexOf(sp.step);
  function spOfDia(d, alter) { return { step: LET[((d % 7) + 7) % 7], alter: alter || 0, oct: Math.floor(d / 7) }; }
  const midiOf = sp => T.midiOf(sp.step, sp.alter, sp.oct);
  const keyAlter = (key, step) => T.keySig(key.fifths)[step];
  function nameOf(sp) {
    const acc = { '-2': '𝄫', '-1': '♭', '0': '', '1': '♯', '2': '𝄪' }[sp.alter];
    return T.NAMES_IT[sp.step] + acc;
  }

  // ---------- tempi e battute ----------
  function starts(doc) {
    const out = [];
    let t = 0;
    for (const n of doc.notes) { out.push(t); t += n.d; }
    out.push(t);
    return out;
  }
  const total = doc => doc.notes.reduce((a, n) => a + n.d, 0);
  // numero di battuta come nella pagina: la levare è la battuta 0
  function barOf(doc, t) {
    const bl = barLen(doc), p = doc.pickup || 0;
    if (p > 0) return t < p ? 0 : 1 + Math.floor((t - p) / bl);
    return 1 + Math.floor(t / bl);
  }
  function barStartOf(doc, t) {
    const bl = barLen(doc), p = doc.pickup || 0;
    if (p > 0 && t < p) return 0;
    return p + Math.floor((t - p) / bl) * bl;
  }
  function posLabel(doc, t) {
    const b = barOf(doc, t), bs = barStartOf(doc, t), bl = barLen(doc);
    const inBar = (doc.pickup > 0 && b === 0) ? t - bs + (bl - doc.pickup) : t - bs;
    const beat = Math.floor(inBar / beatLen(doc)) + 1;
    return 'batt. ' + b + (beat > 1 ? ', ' + beat + '° tempo' : '');
  }
  // stanghette fino alla fine (posizioni in sedicesimi, senza lo 0)
  function barLines(doc, end) {
    const bl = barLen(doc), out = [];
    let b = doc.pickup > 0 ? doc.pickup : bl;
    while (b < end) { out.push(b); b += bl; }
    return out;
  }
  // l'ultima battuta, insieme alla levare, fa una battuta intera? Se no, quanto manca
  function tailInfo(doc) {
    const end = total(doc), bl = barLen(doc), p = doc.pickup || 0;
    if (!end) return null;
    const lines = barLines(doc, end);
    if (!lines.length && p > 0) return null;
    const len = end - (lines.length ? lines[lines.length - 1] : 0);
    const targets = (p > 0 ? [bl - p] : []).concat([bl]);
    if (targets.includes(len)) return null;
    const want = targets.find(x => x > len) || bl;
    return { len, want, missing: want - len };
  }

  // ---------- testo ----------
  // divide il testo di una strofa nelle sillabe da mettere sotto le note, con le stesse regole delle righe w: dell'ABC
  function lyricSlots(text) {
    const out = [];
    let cur = '', prevHyph = false;
    const emit = h => { if (cur === '') return; out.push({ t: cur, h }); prevHyph = h; cur = ''; };
    text = String(text || '');
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (c === '\\' && text[i + 1] === '-') { cur += '\\-'; i++; }
      else if (/\s/.test(c)) emit(false);
      else if (c === '-') { if (cur === '') { if (prevHyph) out.push({ skip: true }); } else emit(true); }
      else if (c === '_') { emit(false); out.push({ hold: true }); prevHyph = false; }
      else if (c === '*') { emit(false); out.push({ skip: true }); prevHyph = false; }
      else if (c === '|') emit(false);
      else cur += c;
    }
    emit(false);
    return out;
  }
  const slotTok = s => s.hold ? '_' : s.skip ? '*' : s.t.replace(/[|]/g, '') + (s.h ? '-' : '');
  // note che ricevono una sillaba: non le pause, non la seconda di due note uguali legate
  function bearers(doc) {
    const out = [];
    doc.notes.forEach((n, i) => {
      if (n.p == null) return;
      const prev = doc.notes[i - 1];
      if (prev && prev.tie && prev.p === n.p) return;
      out.push(i);
    });
    return out;
  }

  // ---------- ABC ----------
  function abcPitch(sp, state) {
    const k = sp.step + sp.oct;
    const cur = state.acc[k] != null ? state.acc[k] : state.sig[sp.step];
    let acc = '';
    if (sp.alter !== cur) { acc = { '-2': '__', '-1': '_', '0': '=', '1': '^', '2': '^^' }[sp.alter]; state.acc[k] = sp.alter; }
    let L = sp.oct >= 5 ? sp.step.toLowerCase() : sp.step;
    if (sp.oct > 5) L += "'".repeat(sp.oct - 5);
    if (sp.oct < 4) L += ','.repeat(4 - sp.oct);
    return acc + L;
  }
  const MODES = { 0: '', 2: 'Dor', 4: 'Phr', 5: 'Lyd', 7: 'Mix', 9: 'm', 11: 'Loc' };
  function abcKey(key) {
    const t = T.keyTonic(key);
    const sp = T.spellInKey(60 + t, key.fifths);
    const majPc = T.mod(key.fifths * 7, 12);
    const mode = key.tonicPc != null ? MODES[T.mod(t - majPc, 12)] : (key.mode === 'minor' ? 'm' : '');
    return sp.step + (sp.alter > 0 ? '#' : sp.alter < 0 ? 'b' : '') + (mode == null ? '' : mode);
  }
  const ALIGN = { 1: 1, 2: 1, 3: 1, 4: 2, 6: 2, 8: 4, 12: 4, 16: 8, 24: 8 };
  function pickLen(pos, len, bl) {
    for (const L of [24, 16, 12, 8, 6, 4, 3, 2, 1]) {
      if (L > len || L > bl) continue;
      if (pos % ALIGN[L] !== 0) continue;
      return L;
    }
    return 1;
  }
  // durata in unità L:1/8
  const abcDur = d => d % 2 === 0 ? (d === 2 ? '' : String(d / 2)) : (d === 1 ? '/' : d + '/2');
  const esc = s => String(s).replace(/"/g, "'");

  // forView: per il disegno con abcjs, che dà una sillaba anche alle note legate (qui ricevono "*").
  // Restituisce l'ABC e, per ogni nota o pausa disegnata, l'indice della nota del modello.
  function toABC(doc, o) {
    o = Object.assign({ forView: false, barsPerLine: 4, barNumbers: false }, o || {});
    const bl = barLen(doc), beam = beamLen(doc), compound = doc.meter.den === 8 && doc.meter.num % 3 === 0;
    // nel disegno dell'editor niente titolo né metronomo: stanno nella barra in alto
    let h = 'X:1\n' + (o.forView ? '' : 'T:' + (doc.title || 'Senza titolo').replace(/\n/g, ' ') + '\n');
    h += 'M:' + doc.meter.num + '/' + doc.meter.den + '\nL:1/8\n';
    if (doc.tempo && !o.forView) h += 'Q:1/4=' + Math.round(doc.tempo) + '\n';
    if (o.barNumbers) h += '%%barnumbers 1\n';
    h += 'K:' + abcKey(doc.key) + '\n';
    const pieces = [];
    const end = total(doc);
    if (!doc.notes.length) {
      if (o.forView) { h += 'x' + abcDur(doc.pickup || bl) + ' |\n'; pieces.push(-1); }
      return { abc: h, pieces };
    }
    const lines = barLines(doc, end);
    const bounds = [0].concat(lines, [end]);
    const verses = (doc.lyrics || []).map(lyricSlots).filter(v => v.length);
    const vptr = verses.map(() => 0);
    const bear = new Set(bearers(doc));
    const st = starts(doc);
    // pezzi scrivibili di ogni nota, battuta per battuta
    const bars = [];
    for (let b = 0; b + 1 < bounds.length; b++) bars.push({ s: bounds[b], e: bounds[b + 1], items: [] });
    let b = 0;
    doc.notes.forEach((n, i) => {
      const s0 = st[i], e0 = s0 + n.d;
      let s = s0;
      while (s < e0) {
        while (b + 1 < bars.length && bars[b].e <= s) b++;
        const bar = bars[b];
        const segEnd = Math.min(e0, bar.e);
        const pickupBar = b === 0 && doc.pickup > 0;
        while (s < segEnd) {
          const pos = pickupBar ? s + (bl - doc.pickup) : s - bar.s;
          // tempi composti: si vede sempre il movimento puntato (niente note a cavallo dei movimenti)
          let lim = segEnd;
          if (compound) lim = pos % 6 ? Math.min(lim, s + 6 - pos % 6) : (lim - s > 6 && (lim - s) % 6 ? s + 6 * Math.floor((lim - s) / 6) : lim);
          const L = pickLen(pos, lim - s, bl);
          bar.items.push({ i, s, L, first: s === s0, last: s + L === e0 });
          s += L;
        }
      }
    });
    let body = '';
    const sig = T.keySig(doc.key.fifths);
    for (let b0 = 0, li = 0, b1; b0 < bars.length; b0 = b1, li++) {
      b1 = Math.min(bars.length, b0 + Math.max(1, (o.lineBars && o.lineBars[li]) || o.barsPerLine));
      let line = '';
      const toks = verses.map(() => []);
      for (let bi = b0; bi < b1; bi++) {
        const bar = bars[bi], state = { sig, acc: {} };
        bar.items.forEach((it, k) => {
          const n = doc.notes[it.i];
          const pos = (bi === 0 && doc.pickup > 0) ? it.s + (bl - doc.pickup) : it.s - bar.s;
          if (k > 0 && pos % beam === 0) line += ' ';
          if (it.first && n.ch) line += '"' + esc(n.ch) + '"';
          pieces.push(it.i);
          if (n.p == null) { line += 'z' + abcDur(it.L); return; }
          const next = doc.notes[it.i + 1];
          const tie = !it.last || (n.tie && next && next.p === n.p);
          line += abcPitch(n.sp, state) + abcDur(it.L) + (tie ? '-' : '');
          // sillabe: solo il primo pezzo di una nota che la riceve
          const takes = it.first && bear.has(it.i);
          verses.forEach((v, vi) => {
            if (takes) { const sl = v[vptr[vi]++]; toks[vi].push(sl ? slotTok(sl) : '*'); }
            else if (o.forView) toks[vi].push('*');
          });
        });
        line += bi === bars.length - 1 ? ' |]' : ' |';
        if (bi < b1 - 1) line += ' ';
      }
      body += line + '\n';
      toks.forEach(tk => {
        while (tk.length && (tk[tk.length - 1] === '*' || tk[tk.length - 1] === '_')) tk.pop();
        if (tk.some(x => x !== '*' && x !== '_')) body += 'w: ' + tk.map((x, i) => x + (i < tk.length - 1 && !/[^\\]-$/.test(x) ? ' ' : '')).join('') + '\n';
      });
    }
    return { abc: h + body, pieces };
  }

  // ---------- dal brano (letto da ABC, MIDI o MusicXML) all'editor ----------
  function fromSong(song, chords) {
    const doc = emptyDoc();
    doc.title = song.title && song.title !== 'Senza titolo' ? song.title : 'Melodia';
    doc.key = Object.assign({}, song.key);
    doc.meter = Object.assign({}, song.meter);
    doc.tempo = song.tempo || 90;
    const bl = barLen(doc);
    const bars = song.bars || [0];
    doc.pickup = bars.length > 1 && bars[0] === 0 && bars[1] < bl ? bars[1] : 0;
    const notes = [];
    let t = 0;
    for (const n of song.melody) {
      if (n.start > t) notes.push({ p: null, d: n.start - t });
      if (n.start < t) continue;
      const sp = n.spell || T.spellInKey(n.midi, song.key.fifths);
      notes.push({ p: n.midi, sp: { step: sp.step, alter: sp.alter, oct: sp.oct }, d: n.dur, ly: n.lyrics || (n.lyric ? [n.lyric] : null) });
      t = n.start + n.dur;
    }
    if ((song.end || 0) > t) notes.push({ p: null, d: song.end - t });
    // accordi: sulla nota che comincia in quel punto; se cade dentro una nota, la nota si divide (legata)
    for (const c of (chords || song.chords || [])) {
      const sym = c.sym || (c.ch && c.ch.sym);
      if (!sym || (c.ch && c.ch.nc && !sym)) continue;
      let s = 0, i = 0;
      while (i < notes.length && s + notes[i].d <= c.start) { s += notes[i].d; i++; }
      if (i >= notes.length) continue;
      if (s === c.start) { notes[i].ch = sym; continue; }
      const a = notes[i], cut = c.start - s;
      const bnote = Object.assign({}, a, { d: a.d - cut, ch: sym, ly: null });
      a.d = cut;
      if (a.p != null) a.tie = true;
      notes.splice(i + 1, 0, bnote);
    }
    doc.notes = notes;
    // testo: una riga per strofa
    const nv = song.verses || (notes.some(n => n.ly) ? 1 : 0);
    const bear = bearers(doc);
    doc.lyrics = [];
    for (let k = 0; k < nv; k++) {
      const toks = [];
      for (const i of bear) {
        const ly = notes[i].ly && notes[i].ly[k];
        if (ly && ly.text) toks.push(ly.text.replace(/\s+/g, '~').replace(/-/g, '\\-') + (ly.syl === 'begin' || ly.syl === 'middle' ? '-' : ''));
        else toks.push(toks.length ? '_' : '*');
      }
      while (toks.length && (toks[toks.length - 1] === '_' || toks[toks.length - 1] === '*')) toks.pop();
      doc.lyrics.push(toks.map((x, i) => x + (i < toks.length - 1 && !/[^\\]-$/.test(x) ? ' ' : '')).join('').replace(/ _/g, '_'));
    }
    if (!doc.lyrics.length) doc.lyrics = [''];
    for (const n of notes) delete n.ly;
    return doc;
  }

  // ---------- modifiche ----------
  function clone(doc) { return JSON.parse(JSON.stringify(doc)); }
  // cambia armatura tenendo le stesse altezze (solo la grafia cambia)
  function setKey(doc, key) {
    doc.key = key;
    for (const n of doc.notes) if (n.p != null) { const sp = T.spellInKey(n.p, key.fifths); n.sp = { step: sp.step, alter: sp.alter, oct: sp.oct }; }
  }
  function transpose(doc, k) {
    const tk = T.keyFromTonic(T.mod(T.keyTonic(doc.key) + k, 12), doc.key.mode);
    doc.key = Object.assign({}, doc.key, tk);
    if (doc.key.tonicPc != null) doc.key.tonicPc = T.mod(doc.key.tonicPc + k, 12);
    for (const n of doc.notes) if (n.p != null) { n.p += k; const sp = T.spellInKey(n.p, doc.key.fifths); n.sp = { step: sp.step, alter: sp.alter, oct: sp.oct }; }
    for (const n of doc.notes) if (n.ch) { const ch = T.parseChord(n.ch); if (ch && !ch.nc) n.ch = T.transposeChord(ch, k, doc.key.fifths).sym; }
  }
  // accordi più usati nella tonalità, scritti con la grafia giusta
  function palette(key) {
    const t = T.keyTonic(key), f = key.fifths;
    const nm = pc => { const sp = T.spellInKey(60 + T.mod(t + pc, 12), f); return sp.step + (sp.alter > 0 ? '#' : sp.alter < 0 ? 'b' : ''); };
    if (key.mode === 'minor') {
      return [
        [nm(0) + 'm', 'i'], [nm(5) + 'm', 'iv'], [nm(7), 'V'], [nm(7) + '7', 'V7'], [nm(8), 'VI'], [nm(3), 'III'], [nm(10), 'VII'], [nm(2) + 'm7b5', 'iiø'],
        [nm(10) + '7', 'V/III'], [nm(0) + '7', 'V/iv'], [nm(5), 'IV'], [nm(0), 'I'],
      ];
    }
    return [
      [nm(0), 'I'], [nm(2) + 'm', 'ii'], [nm(4) + 'm', 'iii'], [nm(5), 'IV'], [nm(7), 'V'], [nm(7) + '7', 'V7'], [nm(9) + 'm', 'vi'], [nm(11) + 'dim', 'vii°'],
      [nm(2) + '7', 'V/V'], [nm(4) + '7', 'V/vi'], [nm(9) + '7', 'V/ii'], [nm(0) + '7', 'V/IV'], [nm(5) + 'm', 'iv'],
    ];
  }

  // larghezza stimata di ogni battuta, per decidere quante battute stanno in una riga del disegno
  function barWidths(doc) {
    const end = total(doc);
    const bounds = [0].concat(barLines(doc, end), [end]);
    const st = starts(doc), out = [];
    for (let b = 0; b + 1 < bounds.length; b++) {
      let w = 22;
      doc.notes.forEach((n, i) => {
        if (st[i] < bounds[b] || st[i] >= bounds[b + 1]) return;
        w += n.d >= 8 ? 34 : n.d >= 4 ? 30 : n.d >= 2 ? 24 : 21;
        if (n.ch) w += 6;
      });
      out.push(w);
    }
    return out;
  }
  S.sketch = { barWidths, emptyDoc, barLen, beatLen, dia, spOfDia, midiOf, keyAlter, nameOf, starts, total, barOf, barStartOf, posLabel, barLines, tailInfo, lyricSlots, bearers, toABC, abcKey, fromSong, clone, setKey, transpose, palette };
})(globalThis.SATB = globalThis.SATB || {});
