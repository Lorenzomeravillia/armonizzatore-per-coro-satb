/* Modello dell'editor a tocco: la melodia è una fila di note (altezza o pausa, durata, accordo),
   le stanghette si calcolano da sole dal tempo e dalla levare, quindi le battute non devono mai "tornare".
   Conversione in ABC (per la pagina e per il disegno) e dal brano letto da ABC, MIDI o MusicXML.
   Tempi in sedicesimi (1 = semicroma), come nel resto della pagina. */
(function (S) {
  'use strict';
  const T = S.theory;
  const LET = 'CDEFGAB';

  function emptyDoc() {
    return { title: 'Nuova melodia', clef: 'treble', key: { fifths: 0, mode: 'major' }, meter: { num: 4, den: 4 }, pickup: 0, tempo: 90, notes: [], lyrics: [''] };
  }
  const barLen = doc => doc.meter.num * 16 / doc.meter.den;
  // movimenti (anche i gruppi dei tempi irregolari, 7/8 = 2+2+3 ...): servono per unire le crome e contare i tempi
  const beatLen = doc => T.meterGroups(doc.meter)[0];
  // chiavi: riga più bassa del pentagramma (in gradi: ottava * 7 + nota). Violino ottava sotto: suona un'ottava sotto
  const CLEFS = { treble: { line: 30, name: 'Violino' }, 'treble-8': { line: 23, name: 'Violino ottava sotto (tenori)' }, bass: { line: 18, name: 'Basso' } };
  const clefLine = doc => (CLEFS[doc.clef] || CLEFS.treble).line;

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
    const beat = T.groupIndex(doc.meter, inBar) + 1;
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
  // divide il testo di una strofa nelle sillabe da mettere sotto le note, con le regole delle righe w: dell'ABC.
  // In più, come in Harmony Assistant: _ tra due sillabe (che_il) le mette sulla stessa nota, scritte che‿il;
  // un _ staccato (grace_ how, oppure _ da solo) tiene la sillaba anche sulla nota seguente. ~ unisce come _.
  const SYLCH = ch => !!ch && !/[\s\-_*|~\\]/.test(ch);
  // a, e: dove comincia e dove finisce la sillaba nel testo (e dopo il trattino che la lega alla seguente)
  function lyricSlots(text) {
    const out = [];
    let cur = '', prevHyph = false, a = 0;
    const emit = (h, e) => { cur = cur.replace(/^‿+|‿+$/g, ''); if (cur === '') { cur = ''; return; } out.push({ t: cur, h, a, e }); prevHyph = h; cur = ''; };
    text = String(text || '');
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (c === '\\' && text[i + 1] === '-') { if (cur === '') a = i; cur += '\\-'; i++; }
      else if (/\s/.test(c)) emit(false, i);
      else if (c === '-') { if (cur === '') { if (prevHyph) out.push({ skip: true, a: i, e: i + 1 }); } else emit(true, i + 1); }
      else if (c === '_' && cur !== '' && SYLCH(text[i + 1])) cur += '‿';
      else if (c === '~' || c === '‿') { if (cur !== '') cur += '‿'; }
      else if (c === '_') { emit(false, i); out.push({ hold: true, a: i, e: i + 1 }); prevHyph = false; }
      else if (c === '*') { emit(false, i); out.push({ skip: true, a: i, e: i + 1 }); prevHyph = false; }
      else if (c === '|') emit(false, i);
      else { if (cur === '') a = i; cur += c; }
    }
    emit(false, text.length);
    return out;
  }
  // una nota in più che riceve una sillaba, al posto k: nel testo entra un _ (la sillaba di prima continua lì),
  // così le sillabe dopo restano sulle loro note
  function lyrInsertHold(doc, k) {
    doc.lyrics = (doc.lyrics || []).map(t => {
      const sl = lyricSlots(t);
      if (sl.length <= k) return t;
      if (k === 0) return '_ ' + t;
      const p = sl[k - 1].e;
      return t.slice(0, p) + '_' + (SYLCH(t[p]) ? ' ' : '') + t.slice(p);
    });
  }
  // la sillaba di un posto come si scrive nella casella del testo (che_il, fon-, _ o *)
  const lyrTok = s => s.hold ? '_' : s.skip ? '*' : s.t.replace(/‿/g, '_') + (s.h ? '-' : '');
  // scrive le sillabe toks (come nella casella) dal posto j in poi, al posto di quelle che c'erano: il resto del
  // testo (a capo, spazi, le altre sillabe) non cambia. Oltre la fine del testo le note in mezzo restano senza (*)
  function lyrSetSlots(text, j, toks) {
    text = String(text || '');
    let sl = lyricSlots(text);
    while (sl.length < j + toks.length) { text = text.replace(/\s+$/, '') + (text.trim() ? ' ' : '') + '*'; sl = lyricSlots(text); }
    for (let q = toks.length - 1; q >= 0; q--) {
      const s = sl[j + q], tk = toks[q];
      let rep = tk;
      if (!/-$/.test(tk) && SYLCH(text[s.e]) || tk === '_' && text[s.e] === '_') rep += ' ';
      if (s.a > 0 && SYLCH(text[s.a - 1])) rep = ' ' + rep;
      text = text.slice(0, s.a) + rep + text.slice(s.e);
    }
    return text;
  }
  // una nota in meno che riceve una sillaba, al posto k: se lì c'era solo un _ o un *, si toglie
  function lyrDropHold(doc, k) {
    doc.lyrics = (doc.lyrics || []).map(t => {
      const s = lyricSlots(t)[k];
      if (!s || !(s.hold || s.skip)) return t;
      let a = s.a, e = s.e;
      if (t[e] === ' ' && (a === 0 || /[\s\-]/.test(t[a - 1]))) e++;
      return t.slice(0, a) + t.slice(e);
    });
  }
  const slotTok = s => s.hold ? '_' : s.skip ? '*' : s.t.replace(/[|]/g, '') + (s.h ? '-' : '');
  // dove una nota lunga si disegna in due pezzi legati: alla prima stanghetta che passa, se no al primo pezzo
  // (gruppi dei tempi in ottavi, durate che non si scrivono con una figura sola); null se è una figura sola
  function splitAt(doc, i) {
    const n = doc.notes[i];
    if (!n || n.p == null) return null;
    const st = starts(doc), s0 = st[i], e0 = s0 + n.d;
    const b = barLines(doc, total(doc)).find(t => t > s0 && t < e0);
    if (b != null) return b;
    const v = toABC(doc, { forView: true });
    for (let j = 0; j < v.pieces.length; j++) if (v.pieces[j] === i && v.times[j] > s0 && v.times[j] < e0) return v.times[j];
    return null;
  }
  // toglie la legatura disegnata dentro una nota: diventano due note uguali, ognuna con la sua durata.
  // Gli accordi dentro la nota vanno al pezzo giusto; nel testo la sillaba continua sulla seconda (_)
  function splitNote(doc, i) {
    const t = splitAt(doc, i);
    if (t == null) return false;
    const n = doc.notes[i], o = t - starts(doc)[i];
    const b = { p: n.p, sp: Object.assign({}, n.sp), d: n.d - o };
    if (n.tie) b.tie = true;
    const mids = n.mid || [];
    const atCut = mids.find(m => m.o === o);
    if (atCut) b.ch = atCut.sym;
    const later = mids.filter(m => m.o > o).map(m => ({ o: m.o - o, sym: m.sym }));
    if (later.length) b.mid = later;
    const before = mids.filter(m => m.o < o);
    if (before.length) n.mid = before; else delete n.mid;
    n.d = o; delete n.tie;
    doc.notes.splice(i + 1, 0, b);
    const k = bearers(doc).indexOf(i + 1);
    if (k >= 0) lyrInsertHold(doc, k);
    return true;
  }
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
    const bl = barLen(doc), gs = new Set(T.groupStarts(doc.meter)), up8 = doc.clef === 'treble-8';
    // nel disegno dell'editor niente titolo né metronomo: stanno nella barra in alto
    let h = 'X:1\n' + (o.forView ? '' : 'T:' + (doc.title || 'Senza titolo').replace(/\n/g, ' ') + '\n');
    h += 'M:' + T.meterAbc(doc.meter) + '\nL:1/8\n';
    if (doc.tempo && !o.forView) h += 'Q:1/4=' + Math.round(doc.tempo) + '\n';
    if (o.barNumbers) h += '%%barnumbers 1\n';
    h += 'K:' + abcKey(doc.key) + (doc.clef && doc.clef !== 'treble' ? ' clef=' + doc.clef : '') + '\n';
    const pieces = [], times = [];
    const end = total(doc);
    if (!doc.notes.length) {
      if (o.forView) { h += 'x' + abcDur(doc.pickup || bl) + ' |\n'; pieces.push(-1); times.push(0); }
      return { abc: h, pieces, times };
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
      // accordi dentro la nota: la nota non si divide. Se un pezzo comincia proprio lì, la sigla va sul pezzo;
      // altrimenti sulla voce sovrapposta di pause invisibili della sua battuta
      const mids = (n.mid || []).filter(m => m.o > 0 && m.o < n.d);
      let s = s0;
      while (s < e0) {
        while (b + 1 < bars.length && bars[b].e <= s) b++;
        const bar = bars[b];
        const segEnd = Math.min(e0, bar.e);
        const pickupBar = b === 0 && doc.pickup > 0;
        while (s < segEnd) {
          const pos = pickupBar ? s + (bl - doc.pickup) : s - bar.s;
          // tempi in ottavi: si vede sempre il movimento (niente note a cavallo dei gruppi)
          const L = pickLen(T.alignPos(doc.meter, pos), T.groupLimit(doc.meter, pos, segEnd - s), bl);
          const m = mids.find(x => s0 + x.o === s);
          bar.items.push({ i, s, L, first: s === s0, last: s + L === e0, ch: s === s0 ? n.ch : m ? m.sym : null });
          s += L;
        }
      }
    });
    for (const bar of bars) {
      const at = new Set(bar.items.map(it => it.s));
      bar.over = [];
      doc.notes.forEach((n, i) => {
        for (const m of n.mid || []) {
          const t = st[i] + m.o;
          if (m.o > 0 && m.o < n.d && t > bar.s && t < bar.e && !at.has(t)) bar.over.push({ t, sym: m.sym });
        }
      });
      bar.over.sort((x, y) => x.t - y.t);
    }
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
          if (k > 0 && gs.has(pos)) line += ' ';
          if (it.ch) line += '"' + esc(it.ch) + '"';
          pieces.push(it.i); times.push(it.s);
          if (n.p == null) { line += 'z' + abcDur(it.L); return; }
          const next = doc.notes[it.i + 1];
          const tie = !it.last || (n.tie && next && next.p === n.p);
          // violino ottava sotto: scritta un'ottava sopra il suono
          line += abcPitch(up8 ? Object.assign({}, n.sp, { oct: n.sp.oct + 1 }) : n.sp, state) + abcDur(it.L) + (tie ? '-' : '');
          // sillabe: solo il primo pezzo di una nota che la riceve
          const takes = it.first && bear.has(it.i);
          verses.forEach((v, vi) => {
            if (takes) { const sl = v[vptr[vi]++]; toks[vi].push(sl ? slotTok(sl) : '*'); }
            else if (o.forView) toks[vi].push('*');
          });
        });
        if (bar.over.length) {
          // "& x2 \"Mim\"x ..." lunga quanto la battuta: le sigle stanno nel loro punto e la nota resta intera
          const pts = [bar.s].concat(bar.over.map(x => x.t), [bar.e]);
          line += ' &';
          for (let k = 0; k + 1 < pts.length; k++) {
            line += k > 0 ? ' "' + esc(bar.over[k - 1].sym) + '"' : ' ';
            for (let s = pts[k]; s < pts[k + 1];) {
              const pos = (bi === 0 && doc.pickup > 0) ? s + (bl - doc.pickup) : s - bar.s;
              const L = pickLen(T.alignPos(doc.meter, pos), T.groupLimit(doc.meter, pos, pts[k + 1] - s), bl);
              line += 'x' + abcDur(L);
              s += L;
            }
          }
        }
        line += bi === bars.length - 1 ? ' |]' : ' |';
        if (bi < b1 - 1) line += ' ';
      }
      body += line + '\n';
      toks.forEach((tk, vi) => {
        while (tk.length && (tk[tk.length - 1] === '*' || tk[tk.length - 1] === '_')) tk.pop();
        // una riga senza sillabe ha comunque la sua riga w: (*) se la strofa continua dopo: altrimenti le sillabe della
        // riga dopo andrebbero sotto le sue note (una riga w: vale per tutte le righe di musica dalla w: precedente)
        const more = verses[vi].slice(vptr[vi]).some(x => !x.hold && !x.skip);
        if (!tk.some(x => x !== '*' && x !== '_')) { if (!more) return; if (!tk.length) tk.push('*'); }
        body += 'w: ' + tk.map((x, i) => x + (i < tk.length - 1 && !/[^\\]-$/.test(x) ? ' ' : '')).join('') + '\n';
      });
    }
    return { abc: h + body, pieces, times };
  }

  // ---------- dal brano (letto da ABC, MIDI o MusicXML) all'editor ----------
  function fromSong(song, chords) {
    const doc = emptyDoc();
    doc.title = song.title && song.title !== 'Senza titolo' ? song.title : 'Melodia';
    doc.clef = CLEFS[song.clef] ? song.clef : 'treble';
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
    doc.notes = notes;
    // accordi: sulla nota che comincia in quel punto, oppure dentro la nota (a metà di una nota lunga)
    for (const c of (chords || song.chords || [])) {
      const sym = c.sym || (c.ch && c.ch.sym);
      if (sym) setChordAt(doc, c.start, sym);
    }
    // testo: una riga per strofa
    const nv = song.verses || (notes.some(n => n.ly) ? 1 : 0);
    const bear = bearers(doc);
    doc.lyrics = [];
    for (let k = 0; k < nv; k++) {
      const toks = [];
      for (const i of bear) {
        const ly = notes[i].ly && notes[i].ly[k];
        const tx = ly && ly.text ? String(ly.text).trim().replace(/[\s~‿]+/g, '_').replace(/^_+|_+$/g, '') : '';
        if (tx) toks.push(tx.replace(/-/g, '\\-') + (ly.syl === 'begin' || ly.syl === 'middle' ? '-' : ''));
        else toks.push(toks.some(x => x !== '*') ? '_' : '*');
      }
      while (toks.length && (toks[toks.length - 1] === '_' || toks[toks.length - 1] === '*')) toks.pop();
      doc.lyrics.push(toks.map((x, i) => x + (i < toks.length - 1 && !/[^\\]-$/.test(x) ? ' ' : '')).join('').replace(/ _/g, '_'));
    }
    if (!doc.lyrics.length) doc.lyrics = [''];
    for (const n of notes) delete n.ly;
    return doc;
  }

  // ---------- accordi ----------
  // un accordo sta sulla nota (n.ch, all'inizio) o dentro la nota (n.mid: [{ o: distanza dall'inizio, sym }])
  function noteAt(doc, t) {
    let s = 0;
    for (let i = 0; i < doc.notes.length; i++) { const d = doc.notes[i].d; if (t >= s && t < s + d) return { i, o: t - s }; s += d; }
    return null;
  }
  function chordList(doc) {
    const out = [];
    let s = 0;
    doc.notes.forEach((n, i) => {
      if (n.ch) out.push({ t: s, sym: n.ch, i, o: 0 });
      for (const m of (n.mid || [])) if (m.o > 0 && m.o < n.d) out.push({ t: s + m.o, sym: m.sym, i, o: m.o });
      s += n.d;
    });
    return out.sort((a, b) => a.t - b.t);
  }
  function chordAt(doc, t) {
    const at = noteAt(doc, t);
    if (!at) return null;
    const n = doc.notes[at.i];
    if (!at.o) return n.ch || null;
    const m = (n.mid || []).find(x => x.o === at.o);
    return m ? m.sym : null;
  }
  // l'accordo che suona in t (anche se comincia prima)
  function soundingAt(doc, t) { let c = null; for (const x of chordList(doc)) { if (x.t <= t) c = x.sym; else break; } return c; }
  // mette (sym) o toglie (null) l'accordo nel punto t; falso se t è oltre la fine della melodia
  function setChordAt(doc, t, sym) {
    const at = noteAt(doc, t);
    if (!at) return false;
    const n = doc.notes[at.i];
    if (!at.o) { if (sym) n.ch = sym; else delete n.ch; return true; }
    const mid = (n.mid || []).filter(x => x.o !== at.o);
    if (sym) mid.push({ o: at.o, sym });
    mid.sort((a, b) => a.o - b.o);
    if (mid.length) n.mid = mid; else delete n.mid;
    return true;
  }
  // dopo aver accorciato la nota i: gli accordi rimasti fuori passano alla nota seguente (se non ne ha), gli altri si perdono
  function fixMid(doc, i) {
    const n = doc.notes[i];
    if (!n || !n.mid) return;
    const out = n.mid.filter(x => x.o >= n.d);
    n.mid = n.mid.filter(x => x.o < n.d);
    if (!n.mid.length) delete n.mid;
    const nx = doc.notes[i + 1];
    if (out.length && nx && !nx.ch) nx.ch = out[out.length - 1].sym;
  }
  // battuta b (la levare è la 0): inizio e fine; inizio della battuta intera (negativo per la levare)
  function barSpan(doc, b) {
    const bl = barLen(doc), p = doc.pickup || 0;
    if (p > 0 && b === 0) return { s: 0, e: p, full: p - bl };
    const s = p > 0 ? p + (b - 1) * bl : (b - 1) * bl;
    return { s, e: s + bl, full: s };
  }
  function lastBar(doc) { const end = total(doc); return end ? barOf(doc, end - 1) : (doc.pickup > 0 ? 0 : 1); }
  // caselle per gli accordi di una battuta: una per croma, più i punti dove c'è già un accordo fuori griglia
  function chordSlots(doc, b) {
    const sp = barSpan(doc, b), end = total(doc), gs = new Set(T.groupStarts(doc.meter));
    const ts = new Set();
    for (let t = sp.full; t < sp.e; t += 2) if (t >= sp.s) ts.add(t);
    for (const c of chordList(doc)) if (c.t >= sp.s && c.t < sp.e) ts.add(c.t);
    return [...ts].sort((a, b) => a - b).map(t => {
      const at = noteAt(doc, t);
      return { t, sym: chordAt(doc, t), group: gs.has(t - sp.full), beat: T.groupIndex(doc.meter, t - sp.full) + 1, note: at ? at.i : -1, onset: !!at && at.o === 0, ok: t < end };
    });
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
    const tr = sym => { const ch = T.parseChord(sym); return ch && !ch.nc && !ch.unknown ? T.transposeChord(ch, k, doc.key.fifths).sym : sym; };
    for (const n of doc.notes) { if (n.ch) n.ch = tr(n.ch); for (const m of (n.mid || [])) m.sym = tr(m.sym); }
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
        if (n.mid) w += 22 * n.mid.length;
      });
      out.push(w);
    }
    return out;
  }
  // ---------- battute: copia, taglia, incolla ----------
  // Le battute si scelgono per numero (la levare è la 0). Gli appunti tengono le note (altezza, durata, legature
  // interne), gli accordi (con il punto nel tratto) e le sillabe di ogni strofa, nota per nota: così si possono
  // incollare anche in un altro brano. Incollare scrive sopra quello che c'è, dall'inizio della battuta scelta, per
  // la lunghezza degli appunti: la musica prima e dopo non si sposta. Tagliare copia e lascia pause (gli accordi
  // restano, perché l'armonia del brano di solito non cambia).
  function barsSpan(doc, b1, b2) { return { a: barSpan(doc, b1).s, e: barSpan(doc, b2).e }; }
  // fa cominciare una nota proprio in t: se t cade dentro una nota la divide in due pezzi legati (si sente uguale,
  // il secondo pezzo non riceve sillabe, gli accordi dentro la nota vanno al pezzo giusto); oltre la fine aggiunge una
  // pausa. Restituisce l'indice della nota che comincia in t (la lunghezza della fila se t è la fine)
  function cutAt(doc, t) {
    const end = total(doc);
    if (t >= end) { if (t > end) doc.notes.push({ p: null, d: t - end }); return doc.notes.length; }
    const at = noteAt(doc, t);
    if (!at.o) return at.i;
    const n = doc.notes[at.i], o = at.o;
    const b = n.p == null ? { p: null, d: n.d - o } : { p: n.p, sp: Object.assign({}, n.sp), d: n.d - o };
    if (n.p != null && n.tie) b.tie = true;
    const mids = n.mid || [];
    const atCut = mids.find(m => m.o === o);
    if (atCut) b.ch = atCut.sym;
    const later = mids.filter(m => m.o > o).map(m => ({ o: m.o - o, sym: m.sym }));
    if (later.length) b.mid = later;
    const before = mids.filter(m => m.o < o);
    if (before.length) n.mid = before; else delete n.mid;
    n.d = o;
    if (n.p != null) n.tie = true;
    doc.notes.splice(at.i + 1, 0, b);
    return at.i + 1;
  }
  const isBearer = (ns, i) => ns[i].p != null && !(i > 0 && ns[i - 1].tie && ns[i - 1].p === ns[i].p);
  const realTok = t => t !== '*' && t !== '_';
  // sillabe (come nella casella del testo) delle note dalla i alla j esclusa, strofa per strofa
  function tokensIn(doc, i, j) {
    const br = bearers(doc), ks = [];
    br.forEach((x, k) => { if (x >= i && x < j) ks.push(k); });
    return (doc.lyrics || []).map(t => { const sl = lyricSlots(t); return ks.map(k => sl[k] ? slotTok(sl[k]) : '*'); });
  }
  function copyBars(doc, b1, b2) {
    const d = clone(doc), sp = barsSpan(d, b1, b2), a = sp.a, e = Math.min(sp.e, total(d));
    if (e <= a) return null;
    const ia = cutAt(d, a), ie = cutAt(d, e);
    const ns = d.notes.slice(ia, ie).map(n => {
      const c = { p: n.p, d: n.d };
      if (n.p != null) { c.sp = Object.assign({}, n.sp); if (n.tie) c.tie = true; }
      return c;
    });
    delete ns[ns.length - 1].tie;
    const chords = chordList(d).filter(c => c.t >= a && c.t < e).map(c => ({ t: c.t - a, sym: c.sym }));
    // una sillaba per ogni nota che la riceve negli appunti; la prima, se continuava una nota legata da prima, non ne ha
    const lyr = (d.lyrics || []).map(t => {
      const sl = lyricSlots(t), br = bearers(d), out = [];
      for (let c = 0; c < ns.length; c++) {
        if (!isBearer(ns, c)) continue;
        const k = br.indexOf(ia + c), s = k >= 0 ? sl[k] : null;
        out.push(s ? slotTok(s) : '*');
      }
      if (out[0] === '_') out[0] = '*';
      return out;
    });
    return { v: 1, notes: ns, chords, lyr, len: e - a, b1, b2, title: doc.title || '', count: ns.filter(n => n.p != null).length };
  }
  // sostituisce nel testo le sillabe dei posti da j a j+m esclusi con toks (come nella casella): il resto del testo
  // (a capo, spazi, le altre sillabe) non cambia; i * in fondo (note senza sillaba) si tolgono
  function lyrSplice(text, j, m, toks) {
    text = String(text || '');
    let sl = lyricSlots(text);
    if (sl.length <= j && !toks.some(realTok)) return text;
    while (sl.length < j) { text = text.replace(/\s+$/, '') + (text.trim() ? ' ' : '') + '*'; sl = lyricSlots(text); }
    const a = j < sl.length ? sl[j].a : text.length, last = Math.min(j + m, sl.length) - 1;
    const e = m > 0 && last >= j ? sl[last].e : a;
    const glue = (x, y) => x && y && /[^\s]$/.test(x) && !/-$/.test(x) && /^[^\s]/.test(y) ? x + ' ' + y : x + y;
    let left = text.slice(0, a);
    const right = text.slice(e);
    // si toglie la fine di una parola (e niente al suo posto): la sillaba prima non ha più il trattino che la univa
    if (!toks.length && m > 0 && /[^\\\s]-$/.test(left) && (!right.trim() || /^\s/.test(right))) left = left.slice(0, -1);
    let out = glue(glue(left, toks.join(' ')), right);
    out = out.replace(/[ \t]{2,}/g, ' ').replace(/(^|[\s])(\*[ \t]*)+$/, '$1').replace(/[ \t]+$/, '');
    return out;
  }
  // cosa c'è nel tratto dove si incollerebbe: note (non pause), accordi, sillabe; e se la melodia si allunga
  function pasteInfo(doc, clip, b) {
    const a = barSpan(doc, b).s, e = a + clip.len, end = total(doc), st = starts(doc);
    let notesIn = 0;
    doc.notes.forEach((n, i) => { if (n.p != null && st[i] < e && st[i] + n.d > a) notesIn++; });
    const chords = chordList(doc).filter(c => c.t >= a && c.t < e).length;
    const d = clone(doc), ia = cutAt(d, Math.min(a, end)), ie = e < end ? cutAt(d, e) : d.notes.length;
    const syl = a < end ? tokensIn(d, ia, ie).reduce((x, ts) => x + ts.filter(realTok).length, 0) : 0;
    return { a, e, notes: notesIn, chords, syl, ext: e > end, last: barOf(doc, e - 1) };
  }
  // incolla gli appunti dalla battuta b. o.chords: anche gli accordi (al posto di quelli che c'erano nel tratto);
  // o.lyrics: anche le sillabe copiate. Senza, restano accordi e sillabe che c'erano (le sillabe in ordine sulle note
  // nuove: quelle in più si perdono). Restituisce quante sillabe si sono perse
  function pasteBars(doc, clip, b, o) {
    o = o || {};
    const a = barSpan(doc, b).s, e = a + clip.len;
    if (!doc.lyrics) doc.lyrics = [''];
    const ia = cutAt(doc, a), ie = e < total(doc) ? cutAt(doc, e) : doc.notes.length;
    const cl = chordList(doc);
    const br0 = bearers(doc), j0 = br0.filter(i => i < ia).length, m = br0.filter(i => i >= ia && i < ie).length;
    const afterWas = ie < doc.notes.length && isBearer(doc.notes, ie);
    const oldToks = tokensIn(doc, ia, ie);
    const add = clip.notes.map(n => { const c = { p: n.p, d: n.d }; if (n.p != null) { c.sp = Object.assign({}, n.sp); if (n.tie) c.tie = true; } return c; });
    if (ia > 0) delete doc.notes[ia - 1].tie;
    doc.notes.splice(ia, ie - ia, ...add);
    // accordi: si tolgono tutti e si rimettono al loro tempo (quelli del tratto dagli appunti, se richiesto)
    for (const n of doc.notes) { delete n.ch; delete n.mid; }
    const keep = o.chords ? cl.filter(c => c.t < a || c.t >= e) : cl;
    for (const c of keep) setChordAt(doc, c.t, c.sym);
    if (o.chords) for (const c of clip.chords) if (c.t < clip.len) setChordAt(doc, a + c.t, c.sym);
    // sillabe
    const nb = bearers(doc).filter(i => i >= ia && i < ia + add.length).length;
    const ai = ia + add.length, afterNow = ai < doc.notes.length && isBearer(doc.notes, ai);
    const extra = afterNow && !afterWas ? ['*'] : [];
    let lost = 0;
    const nv = Math.max(doc.lyrics.length, o.lyrics ? clip.lyr.length : 0);
    for (let v = 0; v < nv; v++) {
      let toks;
      if (o.lyrics) toks = (clip.lyr[v] || []).slice(0, nb);
      else { const old = oldToks[v] || []; toks = old.slice(0, nb); lost += old.slice(nb).filter(realTok).length; }
      while (toks.length < nb) toks.push('*');
      if (v >= doc.lyrics.length) doc.lyrics.push('');
      doc.lyrics[v] = lyrSplice(doc.lyrics[v], j0, m, toks.concat(extra));
    }
    return { lost, a, e };
  }
  // svuota le battute: pause al posto delle note (una per battuta), accordi al loro posto, sillabe tolte
  function clearBars(doc, b1, b2) {
    const sp = barsSpan(doc, b1, b2), e = Math.min(sp.e, total(doc));
    if (e <= sp.a) return false;
    const rests = [];
    for (let b = b1; b <= b2; b++) {
      const x = barSpan(doc, b), s0 = Math.max(x.s, sp.a), s1 = Math.min(x.e, e);
      if (s1 > s0) rests.push({ p: null, d: s1 - s0 });
    }
    pasteBars(doc, { notes: rests, chords: [], lyr: [], len: e - sp.a }, b1, { chords: false, lyrics: true });
    return true;
  }

  // elimina le battute dalla b1 alla b2: la musica dopo torna indietro. Se ne vanno le note, gli accordi e le sillabe
  // di quelle battute; quelli dopo restano sulle loro note. L'accordo che suonava all'inizio della musica che resta
  // continua (si scrive lì se no cambierebbe). Togliendo la levare, il brano comincia con una battuta intera.
  // Restituisce quante note, accordi e sillabe si sono tolti e di quanto si è spostata la musica dopo (null se niente)
  function deleteBars(doc, b1, b2) {
    const sp = barsSpan(doc, b1, b2), end = total(doc), a = sp.a, e = Math.min(sp.e, end);
    if (e <= a) return null;
    if (!doc.lyrics) doc.lyrics = [''];
    const st0 = starts(doc);
    const notesIn = doc.notes.filter((n, i) => n.p != null && st0[i] < e && st0[i] + n.d > a).length;
    const cl = chordList(doc), before = a > 0 ? soundingAt(doc, a - 1) : null, atE = e < end ? soundingAt(doc, e) : null;
    const ia = cutAt(doc, a), ie = e < end ? cutAt(doc, e) : doc.notes.length;
    const br0 = bearers(doc), j0 = br0.filter(i => i < ia).length, m = br0.filter(i => i >= ia && i < ie).length;
    const afterWas = ie < doc.notes.length && isBearer(doc.notes, ie);
    const syl = tokensIn(doc, ia, ie).reduce((x, ts) => x + ts.filter(realTok).length, 0);
    if (ia > 0) delete doc.notes[ia - 1].tie;
    doc.notes.splice(ia, ie - ia);
    const L = e - a;
    for (const n of doc.notes) { delete n.ch; delete n.mid; }
    for (const c of cl) { if (c.t < a) setChordAt(doc, c.t, c.sym); else if (c.t >= e) setChordAt(doc, c.t - L, c.sym); }
    if (atE && atE !== before && !cl.some(c => c.t === e)) setChordAt(doc, a, atE);
    const afterNow = ia < doc.notes.length && isBearer(doc.notes, ia);
    const extra = afterNow && !afterWas ? ['*'] : [];
    for (let v = 0; v < doc.lyrics.length; v++) doc.lyrics[v] = lyrSplice(doc.lyrics[v], j0, m, extra);
    if (b1 === 0 && doc.pickup) doc.pickup = 0;
    return { notes: notesIn, chords: cl.filter(c => c.t >= a && c.t < e).length, syl, a, e, len: L, after: e < end };
  }

  S.sketch = { CLEFS, clefLine, noteAt, chordList, chordAt, soundingAt, setChordAt, fixMid, barSpan, lastBar, chordSlots, barWidths, emptyDoc, barLen, beatLen, dia, spOfDia, midiOf, keyAlter, nameOf, starts, total, barOf, barStartOf, posLabel, barLines, tailInfo, lyricSlots, lyrTok, lyrSetSlots, lyrInsertHold, lyrDropHold, splitAt, splitNote, bearers, barsSpan, cutAt, copyBars, pasteBars, pasteInfo, clearBars, deleteBars, lyrSplice, toABC, abcKey, fromSong, clone, setKey, transpose, palette };
})(globalThis.SATB = globalThis.SATB || {});
