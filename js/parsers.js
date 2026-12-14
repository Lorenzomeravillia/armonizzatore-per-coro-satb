/* Lettura dell'input: ABC, MIDI, MusicXML / MXL e riga degli accordi.
   Tutto viene convertito in un "brano": melodia + accordi + tonalità + tempo, in sedicesimi (1 = semicroma). */
(function (S) {
  'use strict';
  const T = S.theory, mod = T.mod;
  const LETTER_FIFTHS = { C: 0, G: 1, D: 2, A: 3, E: 4, B: 5, F: -1 };

  function emptySong(source) {
    return { title: '', key: { fifths: 0, mode: 'major' }, meter: { num: 4, den: 4 }, tempo: 90, bars: [0], melody: [], chords: [], end: 0, warnings: [], source };
  }

  // Arrotonda tutto alla semicroma, elimina sovrapposizioni, converte le sigle
  function finish(song, rawChords) {
    let rounded = 0;
    const mel = [];
    for (const n of song.melody.sort((a, b) => a.start - b.start)) {
      const s = Math.round(n.start), e = Math.round(n.start + n.dur);
      if (Math.abs(s - n.start) > 0.2) rounded++;
      const x = Object.assign({}, n, { start: s, dur: Math.max(1, e - s) });
      const prev = mel[mel.length - 1];
      if (prev && prev.start === x.start) { if (x.midi > prev.midi) mel[mel.length - 1] = x; continue; }
      if (prev && prev.start + prev.dur > x.start) prev.dur = x.start - prev.start;
      mel.push(x);
    }
    song.melody = mel;
    if (rounded) song.warnings.push(song.source === 'midi' ? rounded + ' note spostate sulla griglia delle semicrome.' : 'Terzine e valori più brevi della semicroma sono stati arrotondati alla semicroma.');
    song.bars = [...new Set(song.bars.map(b => Math.round(b)))].sort((a, b) => a - b);
    const lastNoteEnd = mel.length ? mel[mel.length - 1].start + mel[mel.length - 1].dur : 0;
    song.end = Math.max(Math.round(song.end || 0), lastNoteEnd);
    song.bars = song.bars.filter(b => b < song.end || song.end === 0);
    if (rawChords) {
      const bad = new Set();
      song.chords = [];
      for (const c of rawChords.sort((a, b) => a.start - b.start)) {
        const ch = T.parseChord(c.sym);
        if (!ch || ch.unknown) { bad.add(c.sym); if (!ch) continue; }
        const start = Math.round(c.start);
        const prev = song.chords[song.chords.length - 1];
        if (prev && prev.start === start) song.chords[song.chords.length - 1] = { start, ch };
        else song.chords.push({ start, ch });
      }
      if (bad.size) song.warnings.push('Sigle non riconosciute del tutto: ' + [...bad].join(', '));
    }
    return song;
  }

  // ---------------- ABC ----------------
  function parseKeyField(v) {
    v = (v || '').trim();
    const m = /^([A-G])([#b]?)\s*([A-Za-z]*)/.exec(v);
    if (!m) return { fifths: 0, mode: 'major' };
    const alter = m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0;
    const mw = m[3].toLowerCase().slice(0, 3);
    const off = { '': 0, maj: 0, ion: 0, m: -3, min: -3, aeo: -3, mix: -1, dor: -2, phr: -4, lyd: 1, loc: -5 };
    let o = off[mw];
    if (o == null) o = mw.startsWith('m') ? -3 : 0;
    const fifths = LETTER_FIFTHS[m[1]] + 7 * alter + o;
    const tonicPc = mod(T.STEP_PC[m[1]] + alter, 12);
    const minorLike = ['m', 'min', 'aeo', 'dor', 'phr', 'loc'].includes(mw);
    const key = { fifths: Math.max(-7, Math.min(7, fifths)), mode: minorLike ? 'minor' : 'major' };
    if (!['', 'maj', 'ion', 'm', 'min', 'aeo'].includes(mw)) key.tonicPc = tonicPc;
    return key;
  }

  // opts.tieSlots: una nota legata alla precedente occupa un posto nelle sillabe (come nello standard ABC e in abcjs);
  // senza, l'app conta le note legate come una nota sola
  function parseABC(text, opts) {
    const tieSlots = !!(opts && opts.tieSlots);
    const song = emptySong('abc');
    const raw = [];
    let unit = null, t = 0, sig = T.keySig(0), barAcc = {};
    let lastEv = null, tiePending = false, chordPending = null, broken = 0, tuplet = null;
    // sovrapposizione di voce (&): se ne prendono solo le sigle, nel loro punto della battuta; le note no
    let ovl = null;
    let voiceId = null, skipVoice = false, inBody = false;
    let blockStart = 0, lastWasLyric = true, lyricsDone = false;
    const notes = song.melody, slots = [];
    const unitLen = () => {
      if (!unit) unit = (song.meter.num / song.meter.den) < 0.75 ? [1, 16] : [1, 8];
      return 16 * unit[0] / unit[1];
    };
    function field(name, val) {
      val = val.trim();
      if (name === 'T' && !song.title) song.title = val;
      else if (name === 'M') {
        if (val === 'C') song.meter = { num: 4, den: 4 };
        else if (val === 'C|') song.meter = { num: 2, den: 2 };
        else {
          // anche i tempi irregolari scritti per gruppi: M:2+2+3/8 o M:(2+2+3)/8
          const m = /^\(?\s*(\d+(?:\s*\+\s*\d+)*)\s*\)?\s*\/\s*(\d+)/.exec(val);
          const mm = m && T.parseMeter(m[1].replace(/\s+/g, ''), +m[2]);
          if (mm) song.meter = mm;
        }
      } else if (name === 'L') { const m = /(\d+)\s*\/\s*(\d+)/.exec(val); if (m) unit = [+m[1], +m[2]]; }
      else if (name === 'Q') {
        let m = /(\d+)\s*\/\s*(\d+)\s*=\s*(\d+)/.exec(val);
        if (m) song.tempo = Math.round(+m[3] * (+m[1] / +m[2]) * 4);
        else if ((m = /^\s*(\d+)\s*$/.exec(val))) song.tempo = +m[1];
      } else if (name === 'K') {
        song.key = parseKeyField(val); sig = T.keySig(song.key.fifths); inBody = true;
        if (!skipVoice) setClef(clefOf(val.split(/\s+/).slice(1)));
      }
      else if (name === 'V') {
        const toks = val.split(/\s+/), id = toks[0];
        if (voiceId == null) voiceId = id;
        skipVoice = id !== voiceId;
        if (!skipVoice) setClef(clefOf(toks.slice(1)));
        const wv = 'Il file ABC ha più voci: uso solo la prima (' + voiceId + ').';
        if (skipVoice && !song.warnings.includes(wv)) song.warnings.push(wv);
      } else if (name === 'w' && !skipVoice) lyrics(val);
    }
    // chiave: con quella di violino ottava sotto (tenori) le note si scrivono un'ottava sopra il suono, come le disegna abcjs
    let clefOct = 0;
    function clefOf(toks) {
      for (const t of toks) {
        const m = /^(?:clef=)?(treble-8|treble|bass|alto|tenor|perc|none)$/.exec(t);
        if (m) return m[1];
      }
      return null;
    }
    function setClef(c) {
      if (!c) return;
      song.clef = c === 'treble-8' || c === 'bass' ? c : 'treble';
      clefOct = c === 'treble-8' ? -1 : 0;
    }
    // più righe w: dopo la stessa riga di musica: strofa 1, strofa 2, ...
    let verseNo = 0;
    const verseHyph = []; // trattino in fondo alla riga: la parola continua nella riga seguente della stessa strofa
    function lyrics(val) {
      if (lyricsDone) return;
      if (!lastWasLyric) verseNo = 0;
      lastWasLyric = true;
      const vn = verseNo++;
      song.verses = Math.max(song.verses || 1, vn + 1);
      let ptr = blockStart, cur = '', prevHyph = !!verseHyph[vn];
      const emit = (hyphAfter) => {
        cur = cur.replace(/^‿+|‿+$/g, '');
        if (cur === '') return;
        const n = slots[ptr++];
        if (n) {
          const ly = { text: cur, syl: prevHyph ? (hyphAfter ? 'middle' : 'end') : (hyphAfter ? 'begin' : 'single') };
          if (vn === 0) n.lyric = ly;
          (n.lyrics = n.lyrics || [])[vn] = ly;
        }
        prevHyph = hyphAfter; cur = '';
      };
      for (let i = 0; i < val.length; i++) {
        const c = val[i];
        if (c === '\\' && val[i + 1] === '-') { cur += '-'; i++; }
        else if (c === ' ' || c === '\t') emit(false);
        else if (c === '-') { if (cur === '') { if (prevHyph) ptr++; } else emit(true); }
        // _ tra due sillabe (che_il) o ~: sulla stessa nota, scritte che‿il; _ staccato: la sillaba continua sulla nota dopo
        else if (c === '_' && cur !== '' && val[i + 1] && !/[\s\-_*|~\\]/.test(val[i + 1])) cur += '‿';
        else if (c === '~' || c === '‿') { if (cur !== '') cur += '‿'; }
        else if (c === '_') { emit(false); ptr++; }
        else if (c === '*') { emit(false); ptr++; }
        else if (c === '|') emit(false);
        else cur += c;
      }
      emit(false);
      verseHyph[vn] = prevHyph;
    }
    function addEvent(midi, spell, len) {
      if (tuplet) { len *= tuplet.q / tuplet.p; if (--tuplet.left <= 0) tuplet = null; }
      if (broken) { len *= broken; broken = 0; }
      if (chordPending) { raw.push({ start: t, sym: chordPending }); chordPending = null; }
      if (ovl) { t += len; return; }
      if (midi == null) { lastEv = { rest: true, dur: len }; t += len; tiePending = false; return; }
      if (tiePending && lastEv && !lastEv.rest && lastEv.midi === midi && Math.abs(lastEv.start + lastEv.dur - t) < 1e-6) {
        lastEv.dur += len; t += len; tiePending = false; if (tieSlots) slots.push(null); return;
      }
      tiePending = false;
      const n = { start: t, dur: len, midi, spell, lyric: null };
      notes.push(n); slots.push(n); lastEv = n; t += len;
    }
    function endOverlay() {
      if (!ovl) return;
      t = ovl.t; lastEv = ovl.lastEv; tiePending = ovl.tiePending; ovl = null;
    }
    function bar() {
      endOverlay();
      if (t > song.bars[song.bars.length - 1] + 1e-6) song.bars.push(t);
      barAcc = {};
    }
    const NOTE_RE = /^(\^\^|\^|__|_|=)?([A-Ga-g])([,']*)(\d*)(\/*)(\d*)/;
    function lenOf(d1, sl, d2) {
      let num = d1 ? +d1 : 1, den = 1;
      if (sl) den = d2 ? +d2 : Math.pow(2, sl.length);
      return unitLen() * num / den;
    }
    function pitchOf(acc, letter, octs) {
      const step = letter.toUpperCase();
      let oct = (letter === step ? 4 : 5) + clefOct;
      for (const c of octs) oct += c === "'" ? 1 : -1;
      const k = step + oct;
      let alter;
      if (acc) { alter = { '^': 1, '^^': 2, '_': -1, '__': -2, '=': 0 }[acc]; barAcc[k] = alter; }
      else alter = barAcc[k] != null ? barAcc[k] : sig[step];
      return { midi: T.midiOf(step, alter, oct), spell: { step, alter, oct } };
    }
    const lines = text.replace(/\r/g, '').split('\n');
    for (const line0 of lines) {
      let line = line0.replace(/^\s+/, '');
      if (!line || line.startsWith('%')) continue;
      const fm = /^([A-Za-z]):(.*)$/.exec(line);
      if (fm) { field(fm[1], fm[2].replace(/%.*$/, '')); continue; }
      // una riga che comincia con [V:id] cambia voce prima di decidere se saltarla
      const iv = inBody && /^\[V:([^\]]*)\]/.exec(line);
      if (iv) { field('V', iv[1]); line = line.slice(iv[0].length); }
      if (!inBody || skipVoice) continue;
      if (lastWasLyric) { blockStart = slots.length; lastWasLyric = false; }
      let s = line, guard = 0;
      while (s.length && guard++ < 100000) {
        let m;
        const c = s[0];
        if (c === '%') break;
        if (c === '"') {
          const e = s.indexOf('"', 1);
          const body = e < 0 ? s.slice(1) : s.slice(1, e);
          if (!/^[\^_<>@]/.test(body) && !chordPending) chordPending = body.split(/[;\n]/)[0].trim();
          s = e < 0 ? '' : s.slice(e + 1); continue;
        }
        if (c === '!' || (c === '+' && s.indexOf('+', 1) > 0)) { const e = s.indexOf(c, 1); s = e < 0 ? '' : s.slice(e + 1); continue; }
        if (c === '{') { const e = s.indexOf('}'); s = e < 0 ? '' : s.slice(e + 1); continue; }
        if ((m = /^\[([A-Za-z]):([^\]]*)\]/.exec(s))) { field(m[1], m[2]); s = s.slice(m[0].length); continue; }
        if ((m = /^\[\d+(,\d+)*/.exec(s))) { s = s.slice(m[0].length); continue; }
        if ((m = /^(\[\||\|\]|\|\||:\|\||\|:|:\|:|:\||::|\|)\d*/.exec(s))) { bar(); s = s.slice(m[0].length); continue; }
        if (c === '[') {
          const e = s.indexOf(']');
          if (e < 0) { s = s.slice(1); continue; }
          const inner = s.slice(1, e);
          let rest = s.slice(e + 1);
          const lm = /^(\d*)(\/*)(\d*)/.exec(rest);
          rest = rest.slice(lm[0].length);
          let best = null, innerLen = null;
          let q = inner;
          while (q.length) {
            const nm = NOTE_RE.exec(q);
            if (!nm) { q = q.slice(1); continue; }
            const p = pitchOf(nm[1], nm[2], nm[3]);
            if (innerLen == null) innerLen = lenOf(nm[4], nm[5], nm[6]);
            if (!best || p.midi > best.midi) best = p;
            q = q.slice(nm[0].length);
          }
          if (best) {
            const outer = lenOf(lm[1], lm[2], lm[3]) / unitLen();
            addEvent(best.midi, best.spell, (innerLen || unitLen()) * outer);
          }
          s = rest; continue;
        }
        if ((m = /^\((\d)(?::(\d*))?(?::(\d*))?/.exec(s))) {
          const p = +m[1];
          const q = m[2] ? +m[2] : ([3, 6].includes(p) ? 2 : [2, 4, 8].includes(p) ? 3 : 2);
          tuplet = { p, q, left: m[3] ? +m[3] : p };
          s = s.slice(m[0].length); continue;
        }
        if ((m = NOTE_RE.exec(s))) {
          const p = pitchOf(m[1], m[2], m[3]);
          addEvent(p.midi, p.spell, lenOf(m[4], m[5], m[6]));
          s = s.slice(m[0].length); continue;
        }
        if ((m = /^[zx](\d*)(\/*)(\d*)/.exec(s))) { addEvent(null, null, lenOf(m[1], m[2], m[3])); s = s.slice(m[0].length); continue; }
        if ((m = /^[ZX](\d*)/.exec(s))) {
          const nb = m[1] ? +m[1] : 1;
          for (let i = 0; i < nb; i++) { addEvent(null, null, song.meter.num * 16 / song.meter.den); if (i < nb - 1) bar(); }
          s = s.slice(m[0].length); continue;
        }
        if ((m = /^(>+|<+)/.exec(s))) {
          const k = m[0].length, f = 1 - Math.pow(0.5, k);
          if (lastEv) {
            const add = lastEv.dur * f * (m[0][0] === '>' ? 1 : -1);
            lastEv.dur += add; t += add;
          }
          broken = m[0][0] === '>' ? Math.pow(0.5, k) : 1 + f;
          s = s.slice(k); continue;
        }
        if (c === '-') { if (!ovl) tiePending = true; s = s.slice(1); continue; }
        if (c === '&' && !ovl) {
          ovl = { t, lastEv, tiePending };
          t = song.bars[song.bars.length - 1]; lastEv = null; tiePending = false; chordPending = null;
          s = s.slice(1); continue;
        }
        s = s.slice(1);
      }
    }
    endOverlay();
    if (!inBody) song.warnings.push('Manca la riga K: (tonalità) nell\'ABC.');
    song.end = t;
    if (!song.title) song.title = 'Senza titolo';
    return finish(song, raw);
  }

  // ---------------- MIDI ----------------
  function readMIDI(buf) {
    const d = new DataView(buf);
    let p = 0;
    const str = n => { let s = ''; for (let i = 0; i < n; i++) s += String.fromCharCode(d.getUint8(p + i)); p += n; return s; };
    const u32 = () => { const v = d.getUint32(p); p += 4; return v; };
    const u16 = () => { const v = d.getUint16(p); p += 2; return v; };
    const vlq = () => { let v = 0, b; do { b = d.getUint8(p++); v = (v << 7) | (b & 0x7f); } while (b & 0x80); return v; };
    if (str(4) !== 'MThd') throw new Error('Non è un file MIDI valido');
    const hl = u32(); u16(); const ntrk = u16(); let division = u16(); p += hl - 6;
    if (division & 0x8000) division = 480;
    const dec = new TextDecoder('utf-8');
    const out = { division, tracks: [], tempo: null, timeSig: null, keySig: null };
    for (let k = 0; k < ntrk && p < d.byteLength - 8; k++) {
      const id = str(4), len = u32(), end = p + len;
      if (id !== 'MTrk') { p = end; continue; }
      const tr = { name: '', notes: [], texts: [] };
      const open = {};
      let tick = 0, rs = 0;
      while (p < end) {
        tick += vlq();
        let st = d.getUint8(p);
        if (st & 0x80) p++; else st = rs;
        if (st === 0xff) {
          const type = d.getUint8(p++), l = vlq();
          const bytes = new Uint8Array(buf, p, l);
          if (type === 0x51 && out.tempo == null) out.tempo = Math.round(60000000 / ((bytes[0] << 16) | (bytes[1] << 8) | bytes[2]));
          else if (type === 0x58 && !out.timeSig) out.timeSig = { num: bytes[0], den: Math.pow(2, bytes[1]) };
          else if (type === 0x59 && !out.keySig) out.keySig = { fifths: (bytes[0] << 24) >> 24, mode: bytes[1] ? 'minor' : 'major' };
          else if (type === 0x03 && !tr.name) tr.name = dec.decode(bytes);
          else if (type >= 0x01 && type <= 0x07) tr.texts.push({ tick, type, text: dec.decode(bytes) });
          p += l;
        } else if (st === 0xf0 || st === 0xf7) { p += vlq(); }
        else {
          rs = st;
          const hi = st & 0xf0, ch = st & 0x0f;
          const a = d.getUint8(p++), b = (hi === 0xc0 || hi === 0xd0) ? 0 : d.getUint8(p++);
          const key = ch * 128 + a;
          if (hi === 0x90 && b > 0) { (open[key] = open[key] || []).push(tick); }
          else if (hi === 0x80 || (hi === 0x90 && b === 0)) {
            const q = open[key];
            if (q && q.length) { const s = q.shift(); tr.notes.push({ tick: s, dur: Math.max(1, tick - s), midi: a, ch }); }
          }
        }
      }
      p = end;
      tr.notes.sort((x, y) => x.tick - y.tick || y.midi - x.midi);
      out.tracks.push(tr);
    }
    out.tracks.forEach((tr, i) => {
      tr.index = i;
      const n = tr.notes.length;
      tr.mean = n ? tr.notes.reduce((a, x) => a + x.midi, 0) / n : 0;
      let over = 0;
      for (let j = 1; j < n; j++) if (tr.notes[j].tick < tr.notes[j - 1].tick + tr.notes[j - 1].dur - out.division / 8) over++;
      tr.poly = n ? over / n : 0;
      tr.drums = n && tr.notes.every(x => x.ch === 9);
    });
    return out;
  }

  function guessTracks(mid) {
    const cand = mid.tracks.filter(t => t.notes.length >= 4 && !t.drums);
    const mono = cand.filter(t => t.poly < 0.2).sort((a, b) => b.mean - a.mean);
    const melody = (mono[0] || cand.sort((a, b) => b.mean - a.mean)[0] || {}).index;
    const poly = cand.filter(t => t.index !== melody && t.poly >= 0.2).sort((a, b) => b.notes.length - a.notes.length);
    return { melody: melody == null ? -1 : melody, chords: poly[0] ? poly[0].index : -1 };
  }

  const TEMPLATES = [['', [0, 4, 7]], ['m', [0, 3, 7]], ['7', [0, 4, 7, 10]], ['maj7', [0, 4, 7, 11]], ['m7', [0, 3, 7, 10]], ['dim', [0, 3, 6]], ['m7b5', [0, 3, 6, 10]], ['dim7', [0, 3, 6, 9]], ['+', [0, 4, 8]], ['sus4', [0, 5, 7]], ['sus2', [0, 2, 7]], ['6', [0, 4, 7, 9]], ['m6', [0, 3, 7, 9]], ['add9', [0, 2, 4, 7]], ['5', [0, 7]]];
  const SHARP_NAMES = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
  function pcName(pc, fifths) {
    const sp = T.spellInKey(60 + pc, fifths);
    return sp ? sp.step + (sp.alter > 0 ? '#'.repeat(sp.alter) : 'b'.repeat(-sp.alter)) : SHARP_NAMES[pc];
  }
  // Riconosce gli accordi da una traccia polifonica, un accordo per tempo
  function detectChords(notes, beat, end, fifths) {
    const out = [];
    let prevSet = null;
    for (let s = 0; s < end; s += beat) {
      const e = s + beat, w = new Array(12).fill(0);
      let bass = null;
      for (const n of notes) {
        const ov = Math.min(e, n.start + n.dur) - Math.max(s, n.start);
        if (ov <= 0) continue;
        w[mod(n.midi, 12)] += ov;
        if (bass == null || n.midi < bass) bass = n.midi;
      }
      const present = w.map((x, i) => x > 0 ? i : -1).filter(i => i >= 0);
      if (!present.length) continue;
      if (prevSet && present.length <= 2 && present.every(pc => prevSet.includes(pc))) continue;
      const maxW = Math.max(...w);
      let best = null, bs = -Infinity;
      TEMPLATES.forEach(([suf, ivs], ti) => {
        for (let r = 0; r < 12; r++) {
          const tp = ivs.map(x => mod(r + x, 12));
          let sc = 0;
          for (let pc = 0; pc < 12; pc++) if (w[pc] > 0) sc += tp.includes(pc) ? w[pc] : -0.6 * w[pc];
          for (const pc of tp) if (!w[pc]) sc -= 0.4 * maxW;
          if (bass != null && mod(bass, 12) === r) sc += 0.3 * maxW;
          sc -= 0.02 * ti * maxW;
          if (sc > bs) { bs = sc; best = { r, suf, tp }; }
        }
      });
      let sym = pcName(best.r, fifths) + best.suf;
      if (bass != null && mod(bass, 12) !== best.r && best.tp.includes(mod(bass, 12))) sym += '/' + pcName(mod(bass, 12), fifths);
      prevSet = best.tp;
      const last = out[out.length - 1];
      if (last && last.sym === sym) continue;
      out.push({ start: s, sym });
    }
    return out;
  }

  const STRICT_CHORD = /^[A-G][#b]?(m|min|maj|M|dim|aug|sus|add|\+|°|ø|\d|\(|\/|b|#|-)*[0-9a-z#b+()\/-]*$/;
  function midiToSong(mid, sel) {
    const song = emptySong('midi');
    const unit = mid.division / 4;
    if (mid.timeSig) song.meter = mid.timeSig;
    if (mid.tempo) song.tempo = mid.tempo;
    if (mid.keySig) song.key = mid.keySig;
    const mt = mid.tracks[sel.melody];
    if (!mt) throw new Error('Scegli la traccia della melodia');
    song.title = mt.name || 'Brano MIDI';
    const q = x => x / unit;
    song.melody = mt.notes.map(n => ({ start: q(n.tick), dur: q(n.dur), midi: n.midi, spell: null, lyric: null }));
    let end = 0;
    for (const tr of mid.tracks) for (const n of tr.notes) end = Math.max(end, q(n.tick + n.dur));
    song.end = end;
    const bl = song.meter.num * 16 / song.meter.den;
    song.bars = [];
    for (let b = 0; b < end; b += bl) song.bars.push(b);
    finish(song, null);
    // testo cantato
    for (const tx of mt.texts.filter(x => x.type === 0x05)) {
      const at = Math.round(q(tx.tick));
      const n = song.melody.find(x => Math.abs(x.start - at) <= 1);
      if (n && tx.text.trim()) {
        const raw = tx.text.trim();
        const hy = raw.endsWith('-');
        n.lyric = { text: raw.replace(/-$/, ''), syl: hy ? 'begin' : 'single' };
      }
    }
    for (let i = 1; i < song.melody.length; i++) {
      const a = song.melody[i - 1].lyric, b = song.melody[i].lyric;
      if (a && b && (a.syl === 'begin' || a.syl === 'middle')) b.syl = b.syl === 'begin' ? 'middle' : 'end';
    }
    // accordi: sigle scritte negli eventi di testo, oppure una traccia di accordi
    let raw = [];
    for (const tr of mid.tracks) for (const tx of tr.texts) {
      const t = tx.text.trim();
      if ((tx.type === 0x01 || tx.type === 0x06 || tx.type === 0x07) && STRICT_CHORD.test(t) && T.parseChord(t) && !T.parseChord(t).unknown) raw.push({ start: q(tx.tick), sym: t });
    }
    // la tonalità dichiarata nel file si controlla sulle note: molti programmi scrivono Do maggiore per
    // abitudine o non dicono se è minore
    song.key = mid.keySig ? checkKey(mid.keySig, song.melody, raw, true) : estimateKey(song.melody, raw);
    if (!raw.length && sel.chords >= 0 && mid.tracks[sel.chords]) {
      const cn = mid.tracks[sel.chords].notes.map(n => ({ start: Math.round(q(n.tick)), dur: Math.max(1, Math.round(q(n.dur))), midi: n.midi }));
      song.key = mid.keySig ? checkKey(mid.keySig, song.melody.concat(cn), [], true) : estimateKey(song.melody.concat(cn), []);
      raw = detectChords(cn, S.engine.beatLen(song), song.end, song.key.fifths);
    }
    for (const n of song.melody) n.spell = T.spellInKey(n.midi, song.key.fifths);
    song.chords = [];
    finish(song, raw);
    return song;
  }

  // Tonalità stimata (profili di Krumhansl) se il file non la dichiara
  const PROF = {
    major: [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88],
    minor: [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17],
  };
  function pcHist(notes, chords) {
    const h = new Array(12).fill(0);
    for (const n of notes) h[mod(n.midi, 12)] += n.dur || 1;
    for (const c of chords) { const ch = T.parseChord(c.sym); if (ch && !ch.nc) for (const pc of T.chordPcs(ch)) h[pc] += 2; }
    return h;
  }
  function keyScore(h, notes, r, mode) {
    let s = 0;
    for (let i = 0; i < 12; i++) s += PROF[mode][i] * h[mod(r + i, 12)];
    // la nota finale della melodia è quasi sempre la tonica
    if (notes.length) { const last = notes.reduce((a, n) => n.start >= a.start ? n : a, notes[0]); if (mod(last.midi, 12) === r) s *= 1.05; }
    return s;
  }
  function estimateKey(notes, chords) {
    const h = pcHist(notes, chords);
    let best = { pc: 0, mode: 'major' }, bs = -Infinity;
    for (let r = 0; r < 12; r++) for (const mode of ['major', 'minor']) {
      const s = keyScore(h, notes, r, mode);
      if (s > bs) { bs = s; best = { pc: r, mode }; }
    }
    return T.keyFromTonic(best.pc, best.mode);
  }
  // parte delle note (pesata per durata) fuori dalla scala dell'armatura
  function outOfKey(notes, fifths) {
    const tonic = mod(fifths * 7, 12), scale = [0, 2, 4, 5, 7, 9, 11].map(i => mod(tonic + i, 12));
    let out = 0, tot = 0;
    for (const n of notes) { const d = n.dur || 1; tot += d; if (!scale.includes(mod(n.midi, 12))) out += d; }
    return tot ? out / tot : 0;
  }
  // Tonalità dichiarata da un file, controllata sulle note:
  // - un'armatura che non va d'accordo con le note (Do maggiore scritto per abitudine) lascia il posto alla stima;
  // - con la stessa armatura, maggiore o relativa minore secondo le note (il modo spesso non è scritto)
  function checkKey(declared, notes, chords, sigMayBeWrong) {
    if (!notes.length) return declared;
    if (sigMayBeWrong) {
      const est = estimateKey(notes, chords), o = outOfKey(notes, declared.fifths);
      if (o > 0.15 && outOfKey(notes, est.fifths) < o / 2) return est;
    }
    const h = pcHist(notes, chords), majT = mod(declared.fifths * 7, 12), minT = mod(majT + 9, 12);
    const sMaj = keyScore(h, notes, majT, 'major'), sMin = keyScore(h, notes, minT, 'minor');
    return { fifths: declared.fifths, mode: sMin > sMaj ? 'minor' : 'major' };
  }

  // ---------------- MusicXML ----------------
  const KIND_SUFFIX = { major: '', minor: 'm', augmented: '+', diminished: 'dim', dominant: '7', 'major-seventh': 'maj7', 'minor-seventh': 'm7', 'diminished-seventh': 'dim7', 'augmented-seventh': '+7', 'half-diminished': 'm7b5', 'major-minor': 'm(maj7)', 'major-sixth': '6', 'minor-sixth': 'm6', 'dominant-ninth': '9', 'major-ninth': 'maj9', 'minor-ninth': 'm9', 'dominant-11th': '11', 'major-11th': 'maj11', 'minor-11th': 'm11', 'dominant-13th': '13', 'major-13th': 'maj13', 'minor-13th': 'm13', 'suspended-second': 'sus2', 'suspended-fourth': 'sus4', power: '5', 'augmented-ninth': '9#5' };
  function musicXMLParts(xml) {
    const doc = new DOMParser().parseFromString(xml, 'application/xml');
    if (doc.querySelector('parsererror')) throw new Error('MusicXML non leggibile');
    const names = {};
    doc.querySelectorAll('part-list > score-part').forEach(sp => { names[sp.getAttribute('id')] = (sp.querySelector('part-name') || {}).textContent || sp.getAttribute('id'); });
    return { doc, parts: [...doc.querySelectorAll('score-partwise > part')].map(p => ({ id: p.getAttribute('id'), name: names[p.getAttribute('id')] || p.getAttribute('id') })) };
  }
  function musicXMLToSong(xml, partId) {
    const { doc, parts } = musicXMLParts(xml);
    if (!parts.length) throw new Error('Il file non contiene parti (serve un MusicXML "partwise")');
    const part = doc.querySelector('score-partwise > part[id="' + (partId || parts[0].id) + '"]') || doc.querySelector('score-partwise > part');
    const song = emptySong('musicxml');
    const tt = doc.querySelector('work > work-title') || doc.querySelector('movement-title');
    song.title = tt ? tt.textContent.trim() : (parts[0].name || 'Brano');
    song.bars = [];
    const raw = [];
    let div = 1, cur = 0, voice = null, keySet = false, modeSet = false, timeSet = false, tempoSet = false, clefSet = false;
    const q = x => x * 4 / div;
    let lastNote = null;
    const txt = (el, sel) => { const x = el.querySelector(sel); return x ? x.textContent.trim() : null; };
    for (const meas of part.querySelectorAll(':scope > measure')) {
      song.bars.push(q(cur));
      let measStart = cur, measMax = cur;
      for (const el of meas.children) {
        const tag = el.tagName;
        if (tag === 'attributes') {
          const dv = txt(el, 'divisions'); if (dv) { measStart = measStart * (+dv) / div; cur = cur * (+dv) / div; measMax = measMax * (+dv) / div; div = +dv; }
          const f = txt(el, 'key > fifths');
          if (f != null && !keySet) {
            const md = txt(el, 'key > mode');
            song.key = { fifths: +f, mode: md === 'minor' ? 'minor' : 'major' }; keySet = true; modeSet = md === 'minor' || md === 'major';
          }
          const b = txt(el, 'time > beats'), bt = txt(el, 'time > beat-type');
          if (b && bt && !timeSet) { const mm = T.parseMeter(b.replace(/\s+/g, ''), +bt); if (mm) { song.meter = mm; timeSet = true; } }
          const cl = el.querySelector('clef');
          if (cl && !clefSet && (!cl.getAttribute('number') || cl.getAttribute('number') === '1')) {
            const sign = txt(cl, 'sign'), oc = +(txt(cl, 'clef-octave-change') || 0);
            song.clef = sign === 'F' ? 'bass' : sign === 'G' && oc === -1 ? 'treble-8' : 'treble';
            clefSet = true;
          }
        } else if (tag === 'direction' || tag === 'sound') {
          const snd = tag === 'sound' ? el : el.querySelector('sound');
          if (snd && snd.getAttribute('tempo') && !tempoSet) { song.tempo = Math.round(+snd.getAttribute('tempo')); tempoSet = true; }
        } else if (tag === 'harmony') {
          const off = +(txt(el, 'offset') || 0);
          const kindEl = el.querySelector('kind');
          const kind = kindEl ? kindEl.textContent.trim() : 'major';
          if (kind === 'none') { raw.push({ start: q(cur + off), sym: 'N.C.' }); continue; }
          const rs = txt(el, 'root > root-step');
          if (!rs) continue;
          const ra = +(txt(el, 'root > root-alter') || 0);
          let sym = rs + (ra > 0 ? '#' : ra < 0 ? 'b' : '') + (KIND_SUFFIX[kind] != null ? KIND_SUFFIX[kind] : (kindEl && kindEl.getAttribute('text')) || '');
          for (const dg of el.querySelectorAll('degree')) {
            const v = txt(dg, 'degree-value'), a = +(txt(dg, 'degree-alter') || 0), ty = txt(dg, 'degree-type');
            if (ty === 'add') sym += 'add' + (a > 0 ? '#' : a < 0 ? 'b' : '') + v;
            else if (ty === 'alter') sym += (a > 0 ? '#' : 'b') + v;
          }
          const bs = txt(el, 'bass > bass-step');
          if (bs) { const ba = +(txt(el, 'bass > bass-alter') || 0); sym += '/' + bs + (ba > 0 ? '#' : ba < 0 ? 'b' : ''); }
          raw.push({ start: q(cur + off), sym });
        } else if (tag === 'backup') { cur -= +(txt(el, 'duration') || 0); }
        else if (tag === 'forward') { cur += +(txt(el, 'duration') || 0); measMax = Math.max(measMax, cur); }
        else if (tag === 'note') {
          if (el.querySelector('grace') || el.querySelector('cue')) continue;
          const isChord = !!el.querySelector('chord');
          const dur = +(txt(el, 'duration') || 0);
          const v = txt(el, 'voice') || '1', staff = txt(el, 'staff') || '1';
          if (voice == null && !el.querySelector('rest')) voice = v;
          const mine = (voice == null || v === voice) && staff === '1';
          if (isChord) {
            if (mine && lastNote && el.querySelector('pitch')) {
              const st = txt(el, 'pitch > step'), al = +(txt(el, 'pitch > alter') || 0), oc = +txt(el, 'pitch > octave');
              const midi = T.midiOf(st, al, oc);
              if (midi > lastNote.midi) { lastNote.midi = midi; lastNote.spell = { step: st, alter: al, oct: oc }; }
            }
            continue;
          }
          if (mine && el.querySelector('pitch')) {
            const st = txt(el, 'pitch > step'), al = +(txt(el, 'pitch > alter') || 0), oc = +txt(el, 'pitch > octave');
            const midi = T.midiOf(st, al, oc);
            const ties = [...el.querySelectorAll(':scope > tie')].map(x => x.getAttribute('type'));
            if (ties.includes('stop') && lastNote && lastNote.midi === midi && Math.abs(lastNote.start + lastNote.dur - q(cur)) < 1e-6) {
              lastNote.dur += q(dur);
            } else {
              const n = { start: q(cur), dur: q(dur), midi, spell: { step: st, alter: al, oct: oc }, lyric: null };
              for (const ly of el.querySelectorAll('lyric')) {
                if (!ly.querySelector('text')) continue;
                const num = Math.max(1, Math.min(12, parseInt(ly.getAttribute('number'), 10) || 1));
                // più sillabe sulla stessa nota (<elision>) o parole separate da spazi: una sillaba sola, unita da ‿
                const tx = [...ly.querySelectorAll('text')].map(x => x.textContent.trim()).filter(Boolean).join('‿').replace(/\s+/g, '‿');
                (n.lyrics = n.lyrics || [])[num - 1] = { text: tx, syl: txt(ly, 'syllabic') || 'single' };
                song.verses = Math.max(song.verses || 1, num);
              }
              if (n.lyrics) n.lyric = n.lyrics[0] || null;
              song.melody.push(n); lastNote = n;
            }
          }
          cur += dur; measMax = Math.max(measMax, cur);
        }
      }
      cur = Math.max(cur, measMax);
    }
    song.end = q(cur);
    if (voice == null) song.warnings.push('Nessuna nota trovata nella parte scelta.');
    // senza tonalità si stima dalle note; senza modo (MuseScore non lo scrive) maggiore o relativa minore secondo le note
    if (!keySet) song.key = estimateKey(song.melody, raw);
    else if (!modeSet) song.key = checkKey(song.key, song.melody, raw, false);
    return finish(song, raw);
  }

  // Estrae il MusicXML da un .mxl (zip)
  async function unzipMXL(buf) {
    const d = new DataView(buf), u8 = new Uint8Array(buf);
    let eocd = -1;
    for (let i = u8.length - 22; i >= Math.max(0, u8.length - 70000); i--) if (d.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    if (eocd < 0) throw new Error('File .mxl non valido');
    const n = d.getUint16(eocd + 10, true);
    let p = d.getUint32(eocd + 16, true);
    const entries = {};
    const dec = new TextDecoder();
    for (let k = 0; k < n; k++) {
      if (d.getUint32(p, true) !== 0x02014b50) break;
      const method = d.getUint16(p + 10, true), csize = d.getUint32(p + 20, true);
      const nl = d.getUint16(p + 28, true), el = d.getUint16(p + 30, true), cl = d.getUint16(p + 32, true);
      const off = d.getUint32(p + 42, true);
      const name = dec.decode(u8.subarray(p + 46, p + 46 + nl));
      entries[name] = { method, csize, off };
      p += 46 + nl + el + cl;
    }
    async function read(name) {
      const e = entries[name];
      const lnl = d.getUint16(e.off + 26, true), lel = d.getUint16(e.off + 28, true);
      const data = u8.subarray(e.off + 30 + lnl + lel, e.off + 30 + lnl + lel + e.csize);
      if (e.method === 0) return dec.decode(data);
      if (typeof DecompressionStream === 'undefined') throw new Error('Il browser non sa aprire i .mxl: esporta come .musicxml non compresso');
      const ds = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
      return await new Response(ds).text();
    }
    let root = null;
    if (entries['META-INF/container.xml']) {
      const c = await read('META-INF/container.xml');
      const m = /full-path="([^"]+)"/.exec(c);
      if (m && entries[m[1]]) root = m[1];
    }
    if (!root) root = Object.keys(entries).find(k => !k.startsWith('META-INF') && /\.(xml|musicxml)$/i.test(k));
    if (!root) throw new Error('Nel .mxl non c\'è un file MusicXML');
    return await read(root);
  }

  // ---------------- riga degli accordi ----------------
  function parseChordLine(text, song) {
    const errors = [];
    const bars = S.engine.allBars(song), beat = S.engine.beatLen(song);
    let segs;
    if (text.indexOf('|') >= 0) {
      segs = [];
      for (let ln of text.split('\n')) {
        ln = ln.trim();
        if (!ln) continue;
        if (ln.startsWith('|')) ln = ln.slice(1);
        if (ln.endsWith('|')) ln = ln.slice(0, -1);
        segs.push(...ln.split('|'));
      }
    } else segs = text.split(/\s+/).filter(Boolean);
    const out = [];
    segs.forEach((seg, b) => {
      if (b >= bars.length) { if (seg.trim()) errors.push('Più battute di accordi che di melodia: le ultime sono ignorate'); return; }
      const start = bars[b], len = (bars[b + 1] != null ? bars[b + 1] : Math.max(song.end, start + S.engine.barLen(song))) - start;
      const toks = seg.trim().split(/\s+/).filter(Boolean);
      if (!toks.length) return;
      // con i punti: una casella per movimento; se le caselle sono più dei movimenti, una per croma (o per semicroma)
      const dotted = toks.includes('.');
      const unit = !dotted ? 0 : toks.length <= Math.round(len / beat) ? beat : toks.length <= Math.ceil(len / 2) ? 2 : 1;
      const spots = dotted ? null : spread(toks.length, len, b === 0 && bars.length > 1 && len < S.engine.barLen(song) ? S.engine.barLen(song) - len : 0, song.meter);
      toks.forEach((tk, i) => {
        if (tk === '.') return;
        const ch = T.parseChord(tk);
        if (!ch) { errors.push('«' + tk + '» non è una sigla valida'); return; }
        if (ch.unknown) errors.push('In «' + tk + '» non capisco «' + ch.unknown + '»');
        const at = start + (dotted ? i * unit : spots[i]);
        if (at < start + len) out.push({ start: at, ch });
      });
    });
    out.sort((a, b) => a.start - b.start);
    return { chords: out, errors: [...new Set(errors)] };
  }

  // accordi senza punti: ognuno comincia su un movimento (nei tempi irregolari su un gruppo) e i primi
  // durano di più, come si legge di solito (Do Fa Sol in 4/4 = 2 + 1 + 1). Se gli accordi sono più dei
  // movimenti, sulle crome; solo se sono più delle crome, sulle semicrome. off: battuta in levare (quanto manca)
  function spread(n, len, off, meter) {
    const inBar = pts => pts.filter(x => x >= off && x - off < len).map(x => x - off);
    let pts = inBar(T.groupStarts(meter));
    if (pts[0] !== 0) pts.unshift(0);
    if (n > pts.length) {
      pts = [];
      for (let x = off % 2 ? 1 : 0; x < len; x += 2) pts.push(x);
      if (pts[0] !== 0) pts.unshift(0);
    }
    if (n > pts.length) return Array.from({ length: n }, (_, i) => Math.round(i * len / n));
    const base = Math.floor(pts.length / n), extra = pts.length % n, out = [];
    for (let i = 0, k = 0; i < n; k += base + (i < extra ? 1 : 0), i++) out.push(pts[k]);
    return out;
  }

  function formatChordLine(song) {
    const bars = S.engine.allBars(song), beat = S.engine.beatLen(song);
    const parts = bars.map((st, b) => {
      const en = bars[b + 1] != null ? bars[b + 1] : song.end;
      const inBar = song.chords.filter(c => c.start >= st && c.start < en);
      if (!inBar.length) return '';
      if (inBar.length === 1 && inBar[0].start === st) return inBar[0].ch.sym;
      // accordi fuori dai movimenti: una casella per croma (tutte, così si capisce che sono crome)
      const unit = inBar.every(c => (c.start - st) % beat === 0) ? beat : inBar.every(c => (c.start - st) % 2 === 0) ? 2 : 1;
      const n = Math.max(1, Math.ceil((en - st) / unit));
      const slots = new Array(n).fill('.');
      for (const c of inBar) slots[Math.min(n - 1, Math.round((c.start - st) / unit))] = c.ch.sym;
      if (unit === beat) while (slots.length > 1 && slots[slots.length - 1] === '.') slots.pop();
      return slots.join(' ');
    });
    let s = '';
    parts.forEach((p, i) => { s += (i % 4 === 0 ? (i ? '\n' : '') + '| ' : ' ') + (p || ' ') + ' |'; });
    return s;
  }

  S.parsers = { parseABC, readMIDI, guessTracks, midiToSong, musicXMLParts, musicXMLToSong, unzipMXL, parseChordLine, formatChordLine, estimateKey, detectChords };
})(globalThis.SATB = globalThis.SATB || {});
