/* Teoria di base: altezze, grafia delle note, tonalità, sigle degli accordi. */
(function (S) {
  'use strict';
  const STEP_PC = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  const LETTERS = 'CDEFGAB';
  const NAMES_IT = { C: 'Do', D: 'Re', E: 'Mi', F: 'Fa', G: 'Sol', A: 'La', B: 'Si' };
  const mod = (n, m) => ((n % m) + m) % m;

  function midiOf(step, alter, oct) { return 12 * (oct + 1) + STEP_PC[step] + alter; }

  // Grafia di una nota MIDI con una lettera data (null se servirebbero più di due alterazioni)
  function spellWithLetter(midi, letter) {
    const alter = mod(midi - STEP_PC[letter] + 6, 12) - 6;
    if (Math.abs(alter) > 2) return null;
    return { step: letter, alter, oct: Math.floor((midi - alter) / 12) - 1 };
  }

  function keySig(fifths) {
    const sig = { C: 0, D: 0, E: 0, F: 0, G: 0, A: 0, B: 0 };
    for (let i = 0; i < fifths && i < 7; i++) sig['FCGDAEB'[i]] = 1;
    for (let i = 0; i < -fifths && i < 7; i++) sig['BEADGCF'[i]] = -1;
    return sig;
  }

  // Grafia secondo l'armatura: diatoniche dall'armatura, cromatiche con diesis o bemolle
  function spellInKey(midi, fifths) {
    const sig = keySig(fifths);
    let best = null, bestScore = 1e9;
    for (const L of LETTERS) {
      const sp = spellWithLetter(midi, L);
      if (!sp) continue;
      let score = Math.abs(sp.alter - sig[L]) * 10 + Math.abs(sp.alter);
      if (sp.alter !== sig[L]) score += (fifths >= 0 ? (sp.alter < sig[L] ? 3 : 0) : (sp.alter > sig[L] ? 3 : 0));
      // Mi#, Si#, Fab, Dob solo se l'armatura li vuole
      if (sp.alter !== sig[L] && ((sp.alter === 1 && (L === 'E' || L === 'B')) || (sp.alter === -1 && (L === 'F' || L === 'C')))) score += 15;
      if (score < bestScore) { bestScore = score; best = sp; }
    }
    return best;
  }

  const MAJOR_FIFTHS_BY_PC = { 0: 0, 7: 1, 2: 2, 9: 3, 4: 4, 11: 5, 6: 6, 1: -5, 8: -4, 3: -3, 10: -2, 5: -1 };
  function keyTonic(key) { if (key.tonicPc != null) return key.tonicPc; return mod(key.fifths * 7 + (key.mode === 'minor' ? 9 : 0), 12); }
  function keyFromTonic(pc, mode) {
    const majPc = mode === 'minor' ? mod(pc + 3, 12) : pc;
    return { fifths: MAJOR_FIFTHS_BY_PC[majPc], mode };
  }
  function keyName(key) {
    const t = spellInKey(60 + keyTonic(key), key.fifths);
    const acc = t.alter > 0 ? '♯' : t.alter < 0 ? '♭' : '';
    return NAMES_IT[t.step] + acc + (key.mode === 'minor' ? ' minore' : ' maggiore');
  }
  function noteName(midi, sp) {
    sp = sp || spellInKey(midi, 0);
    const acc = sp.alter === 1 ? '♯' : sp.alter === -1 ? '♭' : sp.alter === 2 ? '𝄪' : sp.alter === -2 ? '𝄫' : '';
    return NAMES_IT[sp.step] + acc + sp.oct;
  }

  // ---- Sigle degli accordi ----
  const DEG_OFFSET = { 1: 0, 2: 1, 3: 2, 4: 3, 5: 4, 6: 5, 7: 6, 9: 1, 11: 3, 13: 5 };
  function parseChord(txt) {
    let t = String(txt || '').trim();
    if (!t) return null;
    if (/^(N\.?\s?C\.?|NC|x|%)$/i.test(t)) return { nc: true, sym: 'N.C.' };
    t = t.replace(/♯/g, '#').replace(/♭/g, 'b').replace(/Δ/g, 'maj').replace(/[°º]/g, 'dim').replace(/ø/g, 'm7b5');
    const m = /^([A-Ga-g])([#b]?)(.*)$/.exec(t);
    if (!m) return null;
    const rootStep = m[1].toUpperCase(), rootAlter = m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0;
    let q = m[3], bassStep = null, bassAlter = 0;
    const bm = /^(.*)\/([A-Ga-g])([#b]?)$/.exec(q);
    if (bm) { q = bm[1]; bassStep = bm[2].toUpperCase(); bassAlter = bm[3] === '#' ? 1 : bm[3] === 'b' ? -1 : 0; }
    q = q.replace(/^\s+/, '');
    let third = 4, fifth = 7, sev = null, sixth = false, sus = null, power = false, majSev = false, unknown = '';
    const ext = {};
    if (/^(maj|Maj|MAJ|M(?![a-z]))/.test(q)) { majSev = true; q = q.replace(/^(maj|Maj|MAJ|M)/, ''); if (q === '') majSev = false; }
    else if (/^(min|mi|m|-)/.test(q)) { third = 3; q = q.replace(/^(min|mi|m|-)/, ''); }
    else if (/^dim/.test(q)) { third = 3; fifth = 6; q = q.slice(3); if (/^7/.test(q)) { sev = 9; q = q.slice(1); } }
    else if (/^(aug|\+)/.test(q)) { fifth = 8; q = q.replace(/^(aug|\+)/, ''); }
    const n = /^(13|11|9|7|69|6\/9|6|5|2|4)/.exec(q);
    const seventh = () => { if (sev == null) sev = majSev ? 11 : 10; };
    if (n) {
      q = q.slice(n[0].length);
      switch (n[0]) {
        case '7': seventh(); break;
        case '9': seventh(); ext[2] = 9; break;
        case '11': seventh(); ext[2] = 9; ext[5] = 11; break;
        case '13': seventh(); ext[2] = 9; ext[9] = 13; break;
        case '6': sixth = true; break;
        case '69': case '6/9': sixth = true; ext[2] = 9; break;
        case '5': power = true; break;
        case '2': ext[2] = 9; break;
        case '4': sus = 5; break;
      }
    } else if (majSev) seventh();
    let guard = 0;
    while (q.length && guard++ < 20) {
      let mm;
      if ((mm = /^\(?(sus4|sus2|sus)\)?/.exec(q))) sus = mm[1] === 'sus2' ? 2 : 5;
      else if ((mm = /^\(?(?:add|ad)(9|2|11|4|13|6)\)?/.exec(q))) {
        const v = mm[1];
        if (v === '9' || v === '2') ext[2] = 9; else if (v === '11' || v === '4') ext[5] = 11; else if (v === '13' || v === '6') ext[9] = 13;
      } else if ((mm = /^\(?([b#+-])(5|9|11|13)\)?/.exec(q))) {
        const up = mm[1] === '#' || mm[1] === '+';
        if (mm[2] === '5') fifth = up ? 8 : 6;
        else if (mm[2] === '9') { seventh(); delete ext[2]; ext[up ? 3 : 1] = 9; }
        else if (mm[2] === '11') { ext[up ? 6 : 4] = 11; }
        else if (mm[2] === '13') { ext[up ? 10 : 8] = 13; }
      } else if ((mm = /^\(?(maj7|Maj7|M7|ma7)\)?/.exec(q))) sev = 11;
      else if ((mm = /^\(?(7)\)?/.exec(q))) seventh();
      else if ((mm = /^\(?(9)\)?/.exec(q))) { seventh(); ext[2] = 9; }
      else if ((mm = /^\(?(no3|omit3)\)?/.exec(q))) power = true;
      else if ((mm = /^[\s,()]/.exec(q))) { /* separatori */ }
      else { unknown = q; break; }
      q = q.slice(mm[0].length);
    }
    const tones = [{ iv: 0, deg: 1, role: 'root' }];
    if (sus) tones.push({ iv: sus, deg: sus === 2 ? 2 : 4, role: 'sus' });
    else if (!power) tones.push({ iv: third, deg: 3, role: 'third' });
    tones.push({ iv: fifth, deg: 5, role: 'fifth', altered: fifth !== 7 });
    if (sev != null) tones.push({ iv: sev, deg: 7, role: 'sev' });
    if (sixth) tones.push({ iv: 9, deg: 6, role: 'sixth' });
    for (const k of Object.keys(ext)) tones.push({ iv: +k, deg: ext[k], role: 'ext' });
    const seen = new Set(), uniq = [];
    for (const x of tones) if (!seen.has(x.iv)) { seen.add(x.iv); uniq.push(x); }
    const root = mod(STEP_PC[rootStep] + rootAlter, 12);
    let bass = null;
    if (bassStep) {
      bass = mod(STEP_PC[bassStep] + bassAlter, 12);
      const iv = mod(bass - root, 12);
      if (!uniq.some(x => x.iv === iv)) {
        const deg = mod(LETTERS.indexOf(bassStep) - LETTERS.indexOf(rootStep), 7) + 1;
        uniq.push({ iv, deg, role: 'bass' });
      }
      if (bass === root) bass = null;
    }
    return { sym: String(txt).trim(), rootStep, rootAlter, root, tones: uniq, bass, bassStep, bassAlter, unknown };
  }

  function chordPcs(ch, withExt) {
    return ch.tones.filter(t => withExt || t.role !== 'ext').map(t => mod(ch.root + t.iv, 12));
  }
  function toneOfPc(ch, pc) { return ch.tones.find(t => mod(ch.root + t.iv, 12) === pc) || null; }

  // Grafia di una nota rispetto all'accordo (G7 -> Si naturale, E7 -> Sol diesis)
  function spellInChord(midi, ch, fifths) {
    if (ch && !ch.nc) {
      const t = toneOfPc(ch, mod(midi, 12));
      if (t) {
        const L = LETTERS[(LETTERS.indexOf(ch.rootStep) + DEG_OFFSET[t.deg]) % 7];
        const sp = spellWithLetter(midi, L);
        if (sp) return sp;
      }
    }
    return spellInKey(midi, fifths);
  }

  function transposeChord(ch, k, fifths) {
    if (!ch || ch.nc || !k) return ch;
    const rsp = spellInKey(60 + mod(ch.root + k, 12), fifths);
    const sym = (rsp.step + (rsp.alter > 0 ? '#' : rsp.alter < 0 ? 'b' : '')) + symSuffix(ch);
    let full = sym;
    if (ch.bass != null || ch.bassStep) {
      const bpc = ch.bass != null ? ch.bass : ch.root;
      const bsp = spellInKey(60 + mod(bpc + k, 12), fifths);
      full += '/' + bsp.step + (bsp.alter > 0 ? '#' : bsp.alter < 0 ? 'b' : '');
    }
    return parseChord(full);
  }
  function symSuffix(ch) {
    const m = /^[A-Ga-g][#b♯♭]?(.*?)(\/[A-Ga-g][#b♯♭]?)?$/.exec(ch.sym);
    return m ? m[1] : '';
  }

  // ---------- tempi ----------
  // gruppi di crome dei tempi irregolari (musica popolare balcanica e dell'Est): la prima è quella proposta
  const GROUPINGS = {
    5: [[2, 3], [3, 2]],
    7: [[2, 2, 3], [3, 2, 2], [2, 3, 2]],
    8: [[3, 3, 2], [3, 2, 3], [2, 3, 3]],
    9: [[3, 3, 3], [2, 2, 2, 3], [2, 2, 3, 2], [3, 2, 2, 2]],
    10: [[3, 3, 2, 2], [2, 2, 3, 3], [3, 2, 2, 3]],
    11: [[2, 2, 3, 2, 2], [3, 2, 2, 2, 2], [2, 2, 2, 2, 3]],
    13: [[2, 2, 3, 2, 2, 2], [3, 2, 2, 2, 2, 2], [2, 2, 2, 2, 2, 3]],
  };
  const sum = a => a.reduce((x, y) => x + y, 0);
  // movimenti della battuta in sedicesimi: semiminime nei tempi semplici, semiminime puntate nei composti,
  // gruppi di 2 e 3 crome negli irregolari
  function meterGroups(m) {
    const u = 16 / m.den;
    if (m.groups && m.groups.length > 1 && sum(m.groups) === m.num) return m.groups.map(g => g * u);
    if (m.den >= 8) {
      if (m.num % 3 === 0) return Array(m.num / 3).fill(3 * u);
      const g = GROUPINGS[m.num] ? GROUPINGS[m.num][0] : null;
      if (g) return g.map(x => x * u);
      const out = Array(Math.floor(m.num / 2)).fill(2 * u);
      if (m.num % 2) out[out.length - 1] += u;
      return out;
    }
    return Array(m.num).fill(u);
  }
  // inizio di ogni movimento nella battuta (lo 0 compreso)
  function groupStarts(m) { const out = [0]; let a = 0; for (const g of meterGroups(m)) { a += g; out.push(a); } out.pop(); return out; }
  function groupIndex(m, pos) { const st = groupStarts(m); let k = 0; while (k + 1 < st.length && st[k + 1] <= pos) k++; return k; }
  // posizione per allineare i valori: dall'inizio del gruppo nei tempi in ottavi, dall'inizio della battuta negli altri
  function alignPos(m, pos) { return m.den >= 8 ? pos - groupStarts(m)[groupIndex(m, pos)] : pos; }
  // tempi in ottavi (composti e irregolari): una nota non scavalca un movimento, a meno di cominciare
  // all'inizio di un movimento e di finire alla fine di un altro. Restituisce quanto può durare il pezzo da pos.
  function groupLimit(m, pos, len) {
    if (m.den < 8) return len;
    const ends = []; let a = 0;
    for (const g of meterGroups(m)) { a += g; ends.push(a); }
    const next = ends.find(b => b > pos);
    if (next == null || pos + len <= next) return len;
    const atStart = pos === 0 || ends.includes(pos);
    if (!atStart) return next - pos;
    // fino alla fine di un movimento, con un valore che si scrive con una nota sola (o puntata)
    const ONE = [1, 2, 3, 4, 6, 8, 12, 16, 24];
    let best = next;
    for (const e of ends) if (e <= pos + len && ONE.includes(e - pos)) best = e;
    return best - pos;
  }
  const explicitGroups = m => !!(m.groups && m.groups.length > 1 && sum(m.groups) === m.num);
  // "7/8 (2+2+3)" per le persone, "2+2+3/8" per l'ABC, "2+2+3" per MusicXML
  function meterLabel(m) { return m.num + '/' + m.den + (explicitGroups(m) ? ' (' + m.groups.join('+') + ')' : ''); }
  function meterAbc(m) { return (explicitGroups(m) ? m.groups.join('+') : m.num) + '/' + m.den; }
  // "3+2+2" o "7" con il denominatore: { num, den, groups? }
  function parseMeter(beats, den) {
    const parts = String(beats).split('+').map(x => parseInt(x, 10)).filter(x => x > 0);
    if (!parts.length || !(den > 0)) return null;
    const m = { num: sum(parts), den: +den };
    if (parts.length > 1) m.groups = parts;
    return m;
  }

  S.theory = { GROUPINGS, meterGroups, groupStarts, groupIndex, alignPos, groupLimit, meterLabel, meterAbc, parseMeter, STEP_PC, LETTERS, NAMES_IT, mod, midiOf, spellWithLetter, spellInKey, keySig, keyTonic, keyFromTonic, keyName, noteName, parseChord, chordPcs, toneOfPc, spellInChord, transposeChord, MAJOR_FIFTHS_BY_PC };
})(globalThis.SATB = globalThis.SATB || {});
