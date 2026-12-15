/* Ritornelli: un testo ABC con |: :| :: e finali [1 [2 diventa lo stesso testo con le ripetizioni scritte per intero.
   Si usa subito dopo il caricamento del file, prima di tutto il resto (Ripassa). Ogni voce si srotola nello stesso modo,
   così le voci restano allineate. Le parole (righe w:) seguono le battute; se sotto un ritornello ci sono più righe w:,
   la seconda volta canta la seconda riga. Un testo senza ritornelli torna indietro così com'è.
   D.C., D.S., Coda e Fine non sono gestiti: si segnalano in warn.
   expand(abc, opts) → { abc, changed, map: per ogni battuta srotolata la battuta scritta (da 0), warn: [] }
   opts.barLen(text) → durata della battuta in sedicesimi (per riconoscere l'anacrusi); opts.full = durata della battuta intera
   opts.soloFinali: si srotola solo se ci sono finali [1 [2 (armonizzatore: i |: :| semplici li fanno già le strofe)
   opts.strofe: ogni riga w: resta una strofa (armonizzatore): le stesse parole a ogni passaggio, una riga w: per strofa */
(function (S) {
  'use strict';

  // ---------- una riga di musica in battute ----------
  // salta (e tiene) i pezzi che non sono stanghette: "accordi", !decorazioni!, {abbellimenti}, [campi], [accordi]
  const BAR_RE = /^(:\|:|:\|\]|:\|\||:\||::|\|:|\[\||\|\]|\|\||\|)(\[?\d+(?:[,-]\d+)*)?|^\[(\d+(?:[,-]\d+)*)/;
  function scanLine(line) {
    // ritorna una lista di pezzi: { t: 'm', s } musica, { t: 'b', bar, ending } stanghetta (con eventuale finale)
    const out = []; let cur = '', i = 0;
    const flush = () => { if (cur) { out.push({ t: 'm', s: cur }); cur = ''; } };
    while (i < line.length) {
      const c = line[i], rest = line.slice(i);
      if (c === '%') break;
      if (c === '"' || c === '!' || c === '{') {
        const e = line.indexOf(c === '{' ? '}' : c, i + 1);
        const j = e < 0 ? line.length : e + 1;
        cur += line.slice(i, j); i = j; continue;
      }
      const f = /^\[[A-Za-z]:[^\]]*\]/.exec(rest);
      if (f) { cur += f[0]; i += f[0].length; continue; }
      const m = BAR_RE.exec(rest);
      if (m) {
        const num = m[2] ? m[2].replace('[', '') : m[3];
        flush();
        out.push({ t: 'b', bar: m[1] || '', ending: num ? endings(num) : null });
        i += m[0].length; continue;
      }
      if (c === '[') { const e = line.indexOf(']', i); const j = e < 0 ? line.length : e + 1; cur += line.slice(i, j); i = j; continue; }
      cur += c; i++;
    }
    flush();
    return out;
  }
  function endings(s) {
    const out = [];
    for (const p of s.split(',')) { const r = /^(\d+)(?:-(\d+))?$/.exec(p.trim()); if (r) for (let k = +r[1]; k <= +(r[2] || r[1]); k++) out.push(k); }
    return out;
  }
  // quante note prendono una sillaba (accordo = una, nota legata = una, pause no), come in Ripassa
  function slotsOf(s) {
    let x = s.replace(/"[^"]*"/g, '').replace(/![^!]*!/g, '').replace(/\{[^}]*\}/g, '').replace(/\[[A-Za-z]:[^\]]*\]/g, '');
    x = x.replace(/\[[^\]|]*\]/g, 'C');
    return (x.match(/[_^=]*[A-Ga-g][,']*/g) || []).length;
  }
  const hasNotes = s => /[A-Ga-gzxZ]/.test(s.replace(/"[^"]*"/g, '').replace(/![^!]*!/g, '').replace(/\[[A-Za-z]:[^\]]*\]/g, ''));
  // le sillabe di una riga w:, una per nota (come in Ripassa: _ e * prendono una nota; trattino dentro la parola)
  function splitLyr(s) {
    const out = []; let cur = '';
    for (let i = 0; i < s.length; i++) {
      const c = s[i];
      if (c === '\\' && s[i + 1] === '-') { cur += '\\-'; i++; }
      else if (c === ' ' || c === '\t') { if (cur) { out.push(cur); cur = ''; } }
      else if (c === '-') { if (cur) { out.push(cur + '-'); cur = ''; } }
      else if (c === '_' || c === '*') { if (cur && c === '_' && s[i + 1] && !/[\s\-_*|]/.test(s[i + 1])) { cur += '_'; continue; } if (cur) { out.push(cur); cur = ''; } out.push(c); }
      else if (c === '|') { if (cur) { out.push(cur); cur = ''; } }
      else cur += c;
    }
    if (cur) out.push(cur);
    return out;
  }
  const joinLyr = t => t.map((x, i) => x + (i < t.length - 1 && !/[^\\]-$/.test(x) ? ' ' : '')).join('');

  // ---------- il testo in intestazione e voci ----------
  function split(abc) {
    const lines = abc.replace(/\r/g, '').split('\n');
    const head = [], voices = new Map(), order = [];
    let body = false, cur = null;
    const voice = id => { if (!voices.has(id)) { voices.set(id, { id, units: [], pre: [] }); order.push(id); } return voices.get(id); };
    for (const line of lines) {
      const t = line.trim();
      if (!body) { head.push(line); if (/^K:/.test(t)) body = true; continue; }
      const vm = /^V:\s*(\S+)/.exec(t);
      if (vm) { cur = voice(vm[1]); if (/\S/.test(t.slice(vm[0].length))) cur.def = line; continue; }
      if (!t || /^%/.test(t)) { if (/^%/.test(t) && !cur) head.push(line); continue; }
      const im = /^\[V:\s*([^\]\s]+)[^\]]*\]\s*(.*)$/.exec(t);
      let music = t;
      if (im) { cur = voice(im[1]); music = im[2]; }
      if (!cur) cur = voice('_');
      if (/^w:/.test(t)) { const u = cur.units[cur.units.length - 1]; if (u) u.w.push(t.slice(2)); continue; }
      if (/^[A-Za-z]:/.test(t)) { cur.pre.push('[' + t.replace(/\s*%.*$/, '') + ']'); continue; }   // campo a metà brano: diventa [M:..] nella battuta dopo
      cur.units.push({ music: (cur.pre.splice(0).join('') + ' ' + music).trim(), w: [] });
    }
    return { head, voices: order.map(id => voices.get(id)) };
  }

  // ---------- le battute di una voce, con ritornelli e finali ----------
  function barsOf(v) {
    const bars = []; let open = null, pendStart = false, pendEnding = null, pre = '';
    const close = () => { if (open) { bars.push(open); open = null; } };
    for (const u of v.units) {
      const parts = scanLine(u.music), wl = u.w.map(splitLyr), wpos = u.w.map(() => 0);
      for (const p of parts) {
        if (p.t === 'm') {
          if (!hasNotes(p.s)) { if (open) open.s += p.s; else pre += p.s; continue; }
          if (!open) { open = { s: pre + p.s, w: [], start: pendStart, ending: pendEnding, end: null }; pre = ''; pendStart = false; pendEnding = null; }
          else open.s += p.s;
          const n = slotsOf(p.s);
          wl.forEach((t, k) => { open.w[k] = (open.w[k] || []).concat(t.slice(wpos[k], wpos[k] + n)); wpos[k] += n; });
          continue;
        }
        // stanghetta: chiude la battuta aperta
        const b = p.bar;
        if (open) { open.end = b; close(); }
        else if (bars.length && b) { const last = bars[bars.length - 1]; if (/:/.test(b) && !/:/.test(last.end || '')) last.end = b; }
        if (/\|:|::|:\|:/.test(b)) pendStart = true;
        if (p.ending) pendEnding = p.ending;
      }
    }
    close();
    return bars;
  }

  // l'ordine in cui si suonano le battute (indici), con il passaggio di ogni battuta
  function order(bars, pickup) {
    const n = bars.length;
    const endRep = b => /^(:\|:|:\|\]|:\|\||:\||::)$/.test(b.end || '');
    const hard = b => /^(\|\||\|\]|\[\|)$/.test(b.end || '');
    // ogni finale va dalla battuta con [n fino al :| (compreso), alla doppia barra o al prossimo ritornello o finale
    const region = new Array(n).fill(null), regEnd = new Array(n).fill(-1);
    for (let i = 0; i < n; i++) {
      if (!bars[i].ending) continue;
      let j = i;
      while (j < n - 1 && !endRep(bars[j]) && !hard(bars[j]) && !bars[j + 1].ending && !bars[j + 1].start) j++;
      for (let k = i; k <= j; k++) { region[k] = bars[i].ending; regEnd[k] = j; }
    }
    const out = [];
    let i = 0, start = pickup ? 1 : 0, pass = 1, guard = 0, doneAt = -1;
    while (i < n && guard++ < 10000) {
      const b = bars[i];
      if (b.start && i !== start) { start = i; pass = 1; }
      if (!region[i] && pass > 1 && i > doneAt && doneAt >= 0) { pass = 1; doneAt = -1; }
      if (region[i] && !region[i].includes(pass)) { i = regEnd[i] + 1; continue; }
      out.push({ i, pass });
      if (endRep(b)) {
        // quante volte: il finale più alto di questo ritornello (almeno due)
        let lim = 2;
        for (let k = start; k < n; k++) { if (k > i && (bars[k].start && !region[k])) break; if (region[k]) lim = Math.max(lim, ...region[k]); if (k > i && !region[k]) break; }
        if (pass < lim) { pass++; i = start; continue; }
        doneAt = i; start = i + 1;
        if (/::|:\|:/.test(b.end)) { pass = 1; doneAt = -1; }
      }
      i++;
    }
    return out;
  }

  const UNSUPPORTED = /!(D\.?C\.?|D\.?S\.?|dacapo|dacoda|coda|segno|fine)!|"[\^_<>@]?\s*(D\.\s?C\.|D\.\s?S\.|Da Capo|Dal Segno|Coda|Fine)\b/i;

  function expand(abc, opts) {
    opts = opts || {};
    const warn = [];
    const body = abc.split(/^K:.*$/m).slice(1).join('');
    if (UNSUPPORTED.test(body)) warn.push('Il file contiene D.C., D.S., Coda o Fine: questi salti non li seguo, il brano suona come è scritto.');
    const music = body.replace(/"[^"]*"/g, '').replace(/^w:.*$/mg, '').replace(/^%.*$/mg, '');
    if (!/\|:|:\||::|\[\d|\|\d/.test(music)) return { abc, changed: false, map: null, warn };
    const { head, voices } = split(abc);
    const all = voices.map(barsOf);
    if (!all.length || !all[0].length) return { abc, changed: false, map: null, warn };
    if (opts.soloFinali && !all.some(bs => bs.some(b => b.ending))) return { abc, changed: false, map: null, warn };
    // l'anacrusi: la prima battuta più corta delle altre (non si ripete quando un :| torna all'inizio)
    let pickup = false;
    if (opts.barLen && opts.full) { try { pickup = opts.barLen(all[0][0].s) < opts.full - 1e-6; } catch (e) { pickup = false; } }
    const seq = order(all[0], pickup);
    // ritornelli solo aperti (|: senza :|): l'ordine resta quello scritto e il testo non si tocca
    if (seq.length === all[0].length && seq.every((x, k) => x.i === k)) return { abc, changed: false, map: null, warn };
    if (all.some(b => b.length !== all[0].length)) warn.push('Le voci non hanno lo stesso numero di battute: i ritornelli potrebbero non allinearsi.');
    const outLines = head.slice();
    voices.forEach((v, vi) => {
      const bars = all[vi];
      if (v.def) outLines.push(v.def); else if (v.id !== '_') outLines.push('V:' + v.id);
      for (let g = 0; g < seq.length; g += 4) {
        const grp = seq.slice(g, g + 4).filter(x => bars[x.i]);
        const music = grp.map((x, k) => bars[x.i].s.trim() + (g + k === seq.length - 1 ? ' |]' : ' |')).join(' ');
        outLines.push(music);
        // una riga w: per gruppo: per ogni battuta la riga del passaggio giusto (o la prima);
        // con opts.strofe una riga per strofa, con le stesse parole a ogni passaggio
        const nv = opts.strofe ? Math.max(1, ...grp.map(x => bars[x.i].w.length)) : 1;
        for (let k = 0; k < nv; k++) {
          const toks = [];
          for (const x of grp) { const w = bars[x.i].w, n = slotsOf(bars[x.i].s), j = opts.strofe ? k : x.pass - 1; const t = (w[j] && w[j].length ? w[j] : opts.strofe ? [] : w[0]) || []; for (let q = 0; q < n; q++) toks.push(t[q] || '*'); }
          while (toks.length && toks[toks.length - 1] === '*') toks.pop();
          if (toks.length || (opts.strofe && nv > 1)) outLines.push('w: ' + joinLyr(toks));
        }
      }
    });
    let out = outLines.join('\n') + '\n';
    // i pezzi segnati sulle battute scritte (% pezzi: Nome = a-b) si ripetono con le battute
    const pm = /^%\s*pezzi:\s*(.*)$/m.exec(out);
    if (pm) {
      const segs = [];
      for (const part of pm[1].split(';')) {
        const m = /^\s*(.+?)\s*=\s*(\d+)\s*-\s*(\d+)\s*$/.exec(part); if (!m) continue;
        const a = +m[2] - 1, b = +m[3] - 1;
        let run = null;
        seq.forEach((x, k) => {
          const inside = x.i >= a && x.i <= b;
          if (inside && run && x.i > seq[k - 1].i) { run[1] = k; return; }
          if (run) { segs.push([m[1], run[0], run[1]]); run = null; }
          if (inside) run = [k, k];
        });
        if (run) segs.push([m[1], run[0], run[1]]);
      }
      segs.sort((p, q) => p[1] - q[1]);
      out = out.replace(pm[0], '% pezzi: ' + segs.map(s => s[0] + ' = ' + (s[1] + 1) + '-' + (s[2] + 1)).join('; '));
    }
    return { abc: out, changed: true, map: seq.map(x => x.i), warn };
  }

  S.ritornelli = { expand, _scan: scanLine, _order: order, _bars: barsOf, _split: split };
})(globalThis.SATB = globalThis.SATB || {});
