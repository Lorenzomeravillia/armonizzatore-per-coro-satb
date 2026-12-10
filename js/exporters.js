/* Esportazione: ABC (anche per la partitura a schermo), MusicXML, MIDI, ZIP. */
(function (S) {
  'use strict';
  const T = S.theory, E = S.engine;
  const PART = [
    { id: 'S', name: 'Soprano', abbr: 'S.', clef: 'treble' },
    { id: 'A', name: 'Contralto', abbr: 'C.', clef: 'treble' },
    { id: 'T', name: 'Tenore', abbr: 'T.', clef: 'treble-8' },
    { id: 'B', name: 'Basso', abbr: 'B.', clef: 'bass' },
  ];

  // Divide gli eventi di una voce in battute e in valori scrivibili, con legature
  function measures(song, events) {
    const bars = E.allBars(song).filter(b => b < song.end);
    const bounds = bars.concat([song.end]);
    const out = bars.map(() => []);
    const barLen = E.barLen(song);
    const cutSet = bounds;
    for (const ev of events) {
      const pts = [ev.start].concat(cutSet.filter(x => x > ev.start && x < ev.start + ev.dur)).concat([ev.start + ev.dur]);
      for (let k = 0; k + 1 < pts.length; k++) {
        let s = pts[k];
        const e = pts[k + 1];
        let b = 0;
        while (b + 1 < bars.length && bars[b + 1] <= s) b++;
        const lenAll = bounds[b + 1] - bars[b];
        const pickup = b === 0 && lenAll < barLen;
        while (s < e) {
          const posInBar = pickup ? s - bars[b] + (barLen - lenAll) : s - bars[b];
          const L = pickLen(T.alignPos(song.meter, posInBar), T.groupLimit(song.meter, posInBar, e - s), barLen);
          out[b].push({ start: s, dur: L, midi: ev.midi, spell: ev.spell, lyric: (s === ev.start ? ev.lyric : null), cont: s !== ev.start, tieNext: ev.midi != null && s + L < ev.start + ev.dur, mel: !!ev.mel, melisma: !!ev.melisma && s === ev.start });
          s += L;
        }
      }
    }
    return { bars, bounds, out };
  }
  const ALIGN = { 1: 1, 2: 1, 3: 1, 4: 2, 6: 2, 8: 4, 12: 4, 16: 8, 24: 8 };
  function pickLen(pos, len, barLen) {
    for (const L of [24, 16, 12, 8, 6, 4, 3, 2, 1]) {
      if (L > len || L > barLen) continue;
      if (pos % ALIGN[L] !== 0) continue;
      return L;
    }
    return 1;
  }

  // ---------------- ABC ----------------
  function abcPitch(sp, state, sig) {
    const k = sp.step + sp.oct;
    const curAlter = state[k] != null ? state[k] : sig[sp.step];
    let acc = '';
    if (sp.alter !== curAlter) { acc = { '-2': '__', '-1': '_', '0': '=', '1': '^', '2': '^^' }[sp.alter]; state[k] = sp.alter; }
    let L = sp.oct >= 5 ? sp.step.toLowerCase() : sp.step;
    if (sp.oct > 5) L += "'".repeat(sp.oct - 5);
    if (sp.oct < 4) L += ','.repeat(4 - sp.oct);
    return acc + L;
  }
  function abcKey(key) {
    const t = key.tonicPc != null ? key.tonicPc : T.keyTonic(key);
    const sp = T.spellInKey(60 + t, key.fifths);
    return sp.step + (sp.alter > 0 ? '#' : sp.alter < 0 ? 'b' : '') + (key.mode === 'minor' ? 'm' : '');
  }
  const esc = s => String(s).replace(/"/g, "'");
  function lyricToken(ly) {
    if (!ly) return '*';
    const t = String(ly.text).replace(/\s+/g, '~').replace(/-/g, '\\-').replace(/[_*|]/g, '') || '*';
    return t + (ly.syl === 'begin' || ly.syl === 'middle' ? '-' : '');
  }

  // sigle che non cadono all'inizio di una nota del primo rigo: "& x4 \"Mim\"x2 ..." (pause invisibili lunghe
  // quanto la battuta). Le sigle all'inizio di una nota restano sulla nota.
  function chordOverlay(song, pieces, s0, e0, off, barLen) {
    const starts = new Set(pieces.map(p => p.start));
    const mid = song.chords.filter(c => c.start > s0 && c.start < e0 && !starts.has(c.start));
    if (!mid.length) return '';
    const pts = [s0].concat(mid.map(c => c.start), [e0]);
    let out = ' &';
    for (let k = 0; k + 1 < pts.length; k++) {
      let s = pts[k];
      if (k > 0) out += ' "' + esc(mid[k - 1].ch.sym) + '"'; else out += ' ';
      while (s < pts[k + 1]) {
        const pos = s - s0 + off;
        const L = pickLen(T.alignPos(song.meter, pos), T.groupLimit(song.meter, pos, pts[k + 1] - s), barLen);
        out += 'x' + (L === 1 ? '' : L);
        s += L;
      }
    }
    return out;
  }

  // le voci che cantano (con meno voci alcune tacciono in tutto il brano) e come stanno sui righi:
  // un rigo per voce, o a coppie nella partitura ridotta (S+C, T+B); i righi senza voci non si scrivono
  function sings(res) { return [0, 1, 2, 3].map(v => !res.sing || res.sing[v] !== false); }
  function staffLayout(res, staves) {
    const on = sings(res);
    return (staves === 2 ? [[0, 1], [2, 3]] : [[0], [1], [2], [3]]).map(g => g.filter(v => on[v])).filter(g => g.length);
  }
  function toABC(song, res, o) {
    // staves: 4 (un rigo per voce) o 2 (partitura ridotta: S+C in chiave di violino, T+B in chiave di basso)
    // lyricsFor: null = testo sotto ogni voce, numero = solo sotto quella voce, 'mel' = solo sotto la voce che ha la melodia
    // lineBars: quante battute per ogni sistema (se manca, barsPerLine per tutti)
    // barNumbers: numero su ogni battuta (abcjs conta la battuta in levare come 1: la pagina corregge)
    o = Object.assign({ barsPerLine: 4, chords: true, showLyrics: true, staves: 4, lyricsFor: null }, o || {});
    const short = o.staves === 2;
    const lay = staffLayout(res, o.staves), first = lay[0][0], nv = lay.flat().length;
    const sig = T.keySig(song.key.fifths);
    // la melodia non si divide mai per una sigla: un accordo che cambia a metà di una nota (o di una pausa)
    // va su una voce sovrapposta di pause invisibili, nel suo punto della battuta
    const M = res.voices.map(ev => measures(song, ev));
    const barLen = E.barLen(song), gStarts = new Set(T.groupStarts(song.meter));
    const chordAtStart = {};
    for (const c of song.chords) chordAtStart[c.start] = c.ch.sym;
    let h = 'X:1\nT:' + (song.title || 'Armonizzazione') + '\n';
    h += 'C:Armonizzazione a ' + (nv === 4 ? '4 voci miste' : nv + (nv === 1 ? ' voce' : ' voci')) + '\n';
    h += 'M:' + T.meterAbc(song.meter) + '\nL:1/16\nQ:1/4=' + Math.round(song.tempo) + '\n';
    if (o.barNumbers) h += '%%barnumbers 1\n';
    if (short) {
      h += '%%score [' + lay.map(g => g.length > 1 ? '(' + g.map(v => PART[v].id).join(' ') + ')' : PART[g[0]].id).join(' ') + ']\n';
      for (const g of lay) {
        const clef = g[0] < 2 ? 'treble' : 'bass', nm = g.map(v => PART[v].abbr).join(' ');
        g.forEach((v, k) => { h += 'V:' + PART[v].id + ' clef=' + clef + (k ? '' : ' name="' + nm + '" snm="' + nm + '"') + (g.length > 1 ? (k ? ' stem=down' : ' stem=up') : '') + '\n'; });
      }
    } else {
      h += '%%score [' + lay.map(g => PART[g[0]].id).join(' ') + ']\n';
      for (const [v] of lay) { const p = PART[v]; h += 'V:' + p.id + ' clef=' + p.clef + ' name="' + p.name + '" snm="' + p.abbr + '"\n'; }
    }
    h += 'K:' + abcKey(song.key) + '\n';
    const nb = M[0].bars.length;
    for (let b0 = 0, li = 0, b1; b0 < nb; b0 = b1, li++) {
      b1 = Math.min(nb, b0 + Math.max(1, (o.lineBars && o.lineBars[li]) || o.barsPerLine));
      for (const v of lay.flat()) {
        const mate = (lay.find(g => g.includes(v)) || []).find(w => w !== v);
        let line = '[V:' + PART[v].id + '] ', ly = [];
        for (let b = b0; b < b1; b++) {
          const state = {};
          const pieces = M[v].out[b];
          const barStart = M[v].bars[b];
          // posizione nella battuta intera (anche in levare): le crome si uniscono per movimento
          const off = b === 0 && E.hasPickup(song) ? barLen - (M[v].bounds[1] - barStart) : 0;
          // chiave di violino ottava sotto: le note si scrivono un'ottava sopra il suono
          const up = !short && PART[v].clef === 'treble-8';
          pieces.forEach((p, k) => {
            const pos = p.start - barStart + off;
            if (k > 0 && gStarts.has(pos)) line += ' ';
            if (v === first && o.chords && chordAtStart[p.start] != null) line += '"' + esc(chordAtStart[p.start]) + '"';
            const d = p.dur === 1 ? '' : String(p.dur);
            if (p.midi == null) {
              // partitura ridotta: due voci sullo stesso rigo. Se l'altra voce canta, la pausa non si disegna;
              // se tacciono entrambe, la pausa si disegna una volta sola (nella voce di sopra)
              let r = 'z';
              if (short && mate != null) {
                const busy = res.voices[mate].some(e => e.midi != null && e.start <= p.start && p.start < e.start + e.dur);
                if (busy || v > mate) r = 'x';
              }
              line += r + d;
            }
            else {
              line += abcPitch(up ? Object.assign({}, p.spell, { oct: p.spell.oct + 1 }) : p.spell, state, sig) + d + (p.tieNext ? '-' : '');
              // nota in più sulla stessa sillaba: linea di prolungamento (o niente dopo un trattino)
              let tok = p.cont ? '*' : p.melisma ? (ly.length && /[^\\]-$/.test(ly[ly.length - 1]) ? '*' : '_') : lyricToken(p.lyric);
              if (o.lyricsFor === 'mel' && !p.mel) tok = '*';
              ly.push(tok);
            }
          });
          if (v === first && o.chords) line += chordOverlay(song, pieces, barStart, M[v].bounds[b + 1], off, barLen);
          line += b === nb - 1 ? ' |]' : ' |';
          if (b === b1 - 1) line += '\n'; else line += ' ';
        }
        h += line;
        if (o.showLyrics && (o.lyricsFor == null || o.lyricsFor === 'mel' || o.lyricsFor === v) && ly.some(x => x !== '*' && x !== '_')) h += 'w: ' + ly.map((x, i) => x + (i < ly.length - 1 && !/[^\\]-$/.test(x) ? ' ' : '')).join('') + '\n';
      }
    }
    return h;
  }

  // ---------------- MusicXML ----------------
  const xesc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const TYPES = { 1: ['16th', 0], 2: ['eighth', 0], 3: ['eighth', 1], 4: ['quarter', 0], 6: ['quarter', 1], 8: ['half', 0], 12: ['half', 1], 16: ['whole', 0], 24: ['whole', 1] };
  function kindOf(ch) {
    const has = (role, iv) => ch.tones.some(t => t.role === role && (iv == null || t.iv === iv));
    const third = has('third', 4) ? 'M' : has('third', 3) ? 'm' : '';
    const sev = (ch.tones.find(t => t.role === 'sev') || {}).iv;
    const fifth = (ch.tones.find(t => t.role === 'fifth') || {}).iv;
    if (has('sus', 5)) return 'suspended-fourth';
    if (has('sus', 2)) return 'suspended-second';
    if (!third) return 'power';
    if (third === 'm' && fifth === 6) return sev === 9 ? 'diminished-seventh' : sev === 10 ? 'half-diminished' : 'diminished';
    if (third === 'M' && fifth === 8) return sev === 10 ? 'augmented-seventh' : 'augmented';
    if (has('sixth')) return third === 'M' ? 'major-sixth' : 'minor-sixth';
    if (sev === 10) return third === 'M' ? 'dominant' : 'minor-seventh';
    if (sev === 11) return third === 'M' ? 'major-seventh' : 'major-minor';
    return third === 'M' ? 'major' : 'minor';
  }
  function harmonyXML(ch, offset) {
    // offset: l'accordo cambia a metà della nota che segue (in sedicesimi, come le durate)
    const o = offset ? '<offset>' + offset + '</offset>' : '';
    if (ch.nc) return '<harmony><root><root-step>C</root-step></root><kind text="N.C.">none</kind>' + o + '</harmony>';
    const m = /^[A-Ga-g][#b♯♭]?(.*?)(\/[A-Ga-g][#b♯♭]?)?$/.exec(ch.sym);
    const suf = m ? m[1] : '';
    let x = '<harmony><root><root-step>' + ch.rootStep + '</root-step>' + (ch.rootAlter ? '<root-alter>' + ch.rootAlter + '</root-alter>' : '') + '</root>';
    x += '<kind text="' + xesc(suf) + '">' + kindOf(ch) + '</kind>';
    if (ch.bassStep) x += '<bass><bass-step>' + ch.bassStep + '</bass-step>' + (ch.bassAlter ? '<bass-alter>' + ch.bassAlter + '</bass-alter>' : '') + '</bass>';
    return x + o + '</harmony>';
  }
  function toMusicXML(song, res) {
    const barLen = E.barLen(song);
    let x = '<?xml version="1.0" encoding="UTF-8" standalone="no"?>\n<!DOCTYPE score-partwise PUBLIC "-//Recordare//DTD MusicXML 4.0 Partwise//EN" "http://www.musicxml.org/dtds/partwise.dtd">\n';
    x += '<score-partwise version="4.0"><work><work-title>' + xesc(song.title || 'Armonizzazione') + '</work-title></work>';
    x += '<identification><encoding><software>Armonizzatore SATB</software></encoding></identification><part-list>';
    const on = sings(res), first = on.indexOf(true);
    PART.forEach((p, i) => { if (on[i]) x += '<score-part id="P' + (i + 1) + '"><part-name>' + p.name + '</part-name><part-abbreviation>' + p.abbr + '</part-abbreviation><score-instrument id="P' + (i + 1) + '-I1"><instrument-name>' + p.name + '</instrument-name></score-instrument><midi-instrument id="P' + (i + 1) + '-I1"><midi-channel>' + (i + 1) + '</midi-channel><midi-program>53</midi-program></midi-instrument></score-part>'; });
    x += '</part-list>';
    res.voices.forEach((ev, v) => {
      if (!on[v]) return;
      // la melodia non si divide per le sigle: un accordo a metà di una nota si scrive con <offset>
      const M = measures(song, ev);
      x += '<part id="P' + (v + 1) + '">';
      M.bars.forEach((bs, b) => {
        const len = M.bounds[b + 1] - bs;
        const pickup = b === 0 && len < barLen;
        x += '<measure number="' + (pickup ? 0 : (E.hasPickup(song) ? b : b + 1)) + '"' + (pickup ? ' implicit="yes"' : '') + '>';
        if (b === 0) {
          x += '<attributes><divisions>4</divisions><key><fifths>' + song.key.fifths + '</fifths><mode>' + song.key.mode + '</mode></key><time><beats>' + T.meterAbc(song.meter).split('/')[0] + '</beats><beat-type>' + song.meter.den + '</beat-type></time>';
          const cl = PART[v].clef;
          x += cl === 'bass' ? '<clef><sign>F</sign><line>4</line></clef>' : '<clef><sign>G</sign><line>2</line>' + (cl === 'treble-8' ? '<clef-octave-change>-1</clef-octave-change>' : '') + '</clef>';
          x += '</attributes>';
          if (v === first) x += '<direction placement="above"><direction-type><metronome><beat-unit>quarter</beat-unit><per-minute>' + Math.round(song.tempo) + '</per-minute></metronome></direction-type><sound tempo="' + Math.round(song.tempo) + '"/></direction>';
        }
        const pieces = M.out[b];
        const fullRest = pieces.length === 1 && pieces[0].midi == null && !pickup;
        pieces.forEach(p => {
          if (v === first) for (const c of song.chords) if (c.start >= p.start && c.start < p.start + p.dur) x += harmonyXML(c.ch, c.start - p.start);
          x += '<note>';
          if (p.midi == null) x += fullRest ? '<rest measure="yes"/>' : '<rest/>';
          else x += '<pitch><step>' + p.spell.step + '</step>' + (p.spell.alter ? '<alter>' + p.spell.alter + '</alter>' : '') + '<octave>' + p.spell.oct + '</octave></pitch>';
          x += '<duration>' + p.dur + '</duration>';
          if (p.midi != null && p.cont) x += '<tie type="stop"/>';
          if (p.tieNext) x += '<tie type="start"/>';
          x += '<voice>1</voice>';
          if (!fullRest && TYPES[p.dur]) x += '<type>' + TYPES[p.dur][0] + '</type>' + (TYPES[p.dur][1] ? '<dot/>' : '');
          if (p.midi != null && (p.cont || p.tieNext)) x += '<notations>' + (p.cont ? '<tied type="stop"/>' : '') + (p.tieNext ? '<tied type="start"/>' : '') + '</notations>';
          if (p.lyric && p.midi != null && !p.cont) x += '<lyric number="1"><syllabic>' + (p.lyric.syl || 'single') + '</syllabic><text>' + xesc(p.lyric.text) + '</text></lyric>';
          x += '</note>';
        });
        if (b === M.bars.length - 1) x += '<barline location="right"><bar-style>light-heavy</bar-style></barline>';
        x += '</measure>';
      });
      x += '</part>';
    });
    return x + '</score-partwise>\n';
  }

  // ---------------- MIDI ----------------
  function toMIDI(song, res) {
    const TPQ = 480, U = TPQ / 4;
    const vlq = n => { const b = [n & 0x7f]; while ((n >>= 7)) b.unshift((n & 0x7f) | 0x80); return b; };
    const txt = s => [...new TextEncoder().encode(s)];
    const track = evs => {
      evs.sort((a, b) => a.t - b.t || a.o - b.o);
      let last = 0;
      const bytes = [];
      for (const e of evs) { bytes.push(...vlq(e.t - last), ...e.d); last = e.t; }
      bytes.push(0, 0xff, 0x2f, 0);
      return [0x4d, 0x54, 0x72, 0x6b, (bytes.length >>> 24) & 255, (bytes.length >>> 16) & 255, (bytes.length >>> 8) & 255, bytes.length & 255, ...bytes];
    };
    const mpq = Math.round(60000000 / song.tempo);
    const tr0 = [
      { t: 0, o: 0, d: [0xff, 0x03, ...vlq(txt(song.title || 'SATB').length), ...txt(song.title || 'SATB')] },
      { t: 0, o: 0, d: [0xff, 0x51, 3, (mpq >> 16) & 255, (mpq >> 8) & 255, mpq & 255] },
      { t: 0, o: 0, d: [0xff, 0x58, 4, song.meter.num, Math.log2(song.meter.den), 24, 8] },
      { t: 0, o: 0, d: [0xff, 0x59, 2, song.key.fifths & 255, song.key.mode === 'minor' ? 1 : 0] },
    ];
    const tracks = [track(tr0)];
    const on = sings(res);
    res.voices.forEach((ev, v) => {
      if (!on[v]) return;
      const name = txt(PART[v].name);
      const evs = [{ t: 0, o: 0, d: [0xff, 0x03, ...vlq(name.length), ...name] }, { t: 0, o: 1, d: [0xc0 | v, 52] }];
      for (const n of ev) {
        if (n.midi == null) continue;
        const t0 = n.start * U, t1 = (n.start + n.dur) * U - 4;
        if (n.lyric) { const l = txt(n.lyric.text + (n.lyric.syl === 'begin' || n.lyric.syl === 'middle' ? '-' : '')); evs.push({ t: t0, o: 2, d: [0xff, 0x05, ...vlq(l.length), ...l] }); }
        evs.push({ t: t0, o: 3, d: [0x90 | v, n.midi, 84] }, { t: t1, o: 1, d: [0x80 | v, n.midi, 0] });
      }
      tracks.push(track(evs));
    });
    const head = [0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 1, 0, tracks.length, TPQ >> 8, TPQ & 255];
    return new Uint8Array(head.concat(...tracks));
  }

  // ---------------- ZIP (senza compressione) ----------------
  let CRC;
  function crc32(u8) {
    if (!CRC) { CRC = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; CRC[n] = c >>> 0; } }
    let c = 0xffffffff;
    for (let i = 0; i < u8.length; i++) c = CRC[(c ^ u8[i]) & 255] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  }
  function makeZip(files) {
    const enc = new TextEncoder(), parts = [], central = [];
    let off = 0;
    const d = new Date();
    const time = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1);
    const date = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
    for (const f of files) {
      const name = enc.encode(f.name), data = typeof f.data === 'string' ? enc.encode(f.data) : f.data;
      const crc = crc32(data);
      const lh = new DataView(new ArrayBuffer(30));
      lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0x0800, true); lh.setUint16(8, 0, true);
      lh.setUint16(10, time, true); lh.setUint16(12, date, true); lh.setUint32(14, crc, true);
      lh.setUint32(18, data.length, true); lh.setUint32(22, data.length, true); lh.setUint16(26, name.length, true); lh.setUint16(28, 0, true);
      parts.push(new Uint8Array(lh.buffer), name, data);
      const ch = new DataView(new ArrayBuffer(46));
      ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true); ch.setUint16(8, 0x0800, true); ch.setUint16(10, 0, true);
      ch.setUint16(12, time, true); ch.setUint16(14, date, true); ch.setUint32(16, crc, true); ch.setUint32(20, data.length, true); ch.setUint32(24, data.length, true);
      ch.setUint16(28, name.length, true); ch.setUint32(42, off, true);
      central.push(new Uint8Array(ch.buffer), name);
      off += 30 + name.length + data.length;
    }
    const csize = central.reduce((a, b) => a + b.length, 0);
    const end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true);
    end.setUint32(12, csize, true); end.setUint32(16, off, true);
    const all = parts.concat(central, [new Uint8Array(end.buffer)]);
    const out = new Uint8Array(all.reduce((a, b) => a + b.length, 0));
    let p = 0;
    for (const a of all) { out.set(a, p); p += a.length; }
    return out;
  }

  S.exporters = { toABC, toMusicXML, toMIDI, makeZip, measures, PART, sings, staffLayout };
})(globalThis.SATB = globalThis.SATB || {});
