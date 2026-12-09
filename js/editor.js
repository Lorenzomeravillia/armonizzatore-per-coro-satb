/* Editor a tocco della melodia: si tocca (o si trascina) il rigo all'altezza della nota e la si sente,
   poi si sceglie la durata, che la inserisce. Le stanghette si mettono da sole, si corregge dopo.
   Accordi dalla tavolozza della tonalità, testo a righe, ascolto con gli accordi. */
(function (S) {
  'use strict';
  const T = S.theory, K = S.sketch;
  const $ = id => document.getElementById(id);
  const LS = 'satb-editor-v1';
  const LET = 'CDEFGAB';
  const DUR_NAME = { 1: 'semicroma', 2: 'croma', 3: 'croma puntata', 4: 'semiminima', 6: 'semiminima puntata', 8: 'minima', 12: 'minima puntata', 16: 'semibreve', 24: 'semibreve puntata' };
  const DOTTED = new Set([3, 6, 12, 24]);
  const ACC = { '-1': '♭', '0': '♮', '1': '♯', '-2': '𝄫', '2': '𝄪' };
  const ed = {
    doc: null, sel: -1, pending: null, cur: 4, dotNext: false, fast: false, center: 34, lastD: 34,
    hist: [], fut: [], open: false, from: null, dirty: false, opts: null, sheet: null,
    els: [], saved: null, inited: false, playRaf: 0, viewW: 0, chAuto: true,
  };
  let synth = null;
  const snd = () => { if (!synth) { synth = new S.Synth(); synth.vol = [0.95, 0.3, 0.3, 0.42]; } return synth; };

  // ---------- stato salvato ----------
  let saveT = 0;
  function persist(now) {
    clearTimeout(saveT);
    const w = () => { try { localStorage.setItem(LS, JSON.stringify({ doc: ed.doc, sel: ed.sel, cur: ed.cur, fast: ed.fast, center: ed.center, from: ed.from, dirty: ed.dirty, chAuto: ed.chAuto })); } catch (e) { /* niente spazio */ } };
    if (now) w(); else saveT = setTimeout(w, 300);
  }
  function load() { try { return JSON.parse(localStorage.getItem(LS) || 'null'); } catch (e) { return null; } }

  // ---------- modifiche con annulla ----------
  const snap = () => JSON.stringify({ doc: ed.doc, sel: ed.sel });
  function edit(fn) {
    ed.hist.push(snap()); if (ed.hist.length > 300) ed.hist.shift();
    ed.fut = [];
    fn();
    ed.dirty = true;
    renderAll();
  }
  function restore(s) { const o = JSON.parse(s); ed.doc = o.doc; ed.sel = o.sel; ed.pending = null; }
  function undo() { if (!ed.hist.length) return; ed.fut.push(snap()); restore(ed.hist.pop()); ed.dirty = true; renderAll(); }
  function redo() { if (!ed.fut.length) return; ed.hist.push(snap()); restore(ed.fut.pop()); ed.dirty = true; renderAll(); }

  // ---------- suoni ----------
  function blipMidi(m) { if (m != null) snd().blip([[0, m]], 0.55); }
  function voicing(sym) {
    const ch = T.parseChord(sym);
    if (!ch || ch.nc) return null;
    const pc = role => { const t = ch.tones.find(x => x.role === role); return t ? T.mod(ch.root + t.iv, 12) : null; };
    const third = pc('third') != null ? pc('third') : pc('sus'), fifth = pc('fifth'), sev = pc('sev') != null ? pc('sev') : pc('sixth');
    const up = [third != null ? third : fifth, sev != null ? sev : fifth].map(p => 55 + T.mod(p - 55, 12));
    const bass = 40 + T.mod((ch.bass != null ? ch.bass : ch.root) - 40, 12);
    return { up, bass };
  }

  // ---------- note ----------
  const notes = () => ed.doc.notes;
  const selNote = () => (ed.sel >= 0 ? ed.doc.notes[ed.sel] : null);
  function spOf(p) { return K.spOfDia(p.d, p.alter); }
  function keyAlt(d) { return K.keyAlter(ed.doc.key, LET[((d % 7) + 7) % 7]); }
  function setPending(d, alter) {
    ed.pending = { d, alter: alter == null ? keyAlt(d) : alter };
    blipMidi(K.midiOf(spOf(ed.pending)));
    keepInView(d);
    renderPad(); renderUi();
  }
  function insert(n) {
    edit(() => { ed.doc.notes.splice(ed.sel + 1, 0, n); ed.sel++; });
  }
  function commit(base) {
    if (!ed.pending) return;
    const d = base === 1 ? 1 : base * (ed.dotNext ? 1.5 : 1);
    const sp = spOf(ed.pending);
    ed.lastD = ed.pending.d;
    ed.pending = null; ed.dotNext = false; ed.cur = base;
    insert({ p: K.midiOf(sp), sp, d });
  }
  function durTap(base) {
    if (ed.pending) { commit(base); return; }
    const n = selNote();
    if (n) {
      const d = base === 1 ? 1 : base * (ed.dotNext ? 1.5 : 1);
      ed.dotNext = false; ed.cur = base;
      if (n.d !== d) edit(() => { n.d = d; }); else renderUi();
      return;
    }
    ed.cur = base; renderUi();
  }
  function dotTap() {
    const n = selNote();
    if (!ed.pending && n) {
      if (DOTTED.has(n.d)) edit(() => { n.d = n.d / 1.5; });
      else if (n.d > 1 && Number.isInteger(n.d * 1.5)) edit(() => { n.d = n.d * 1.5; });
      return;
    }
    ed.dotNext = !ed.dotNext; renderUi();
  }
  function restTap() {
    const base = ed.cur, d = base === 1 ? 1 : base * (ed.dotNext ? 1.5 : 1);
    ed.pending = null; ed.dotNext = false;
    insert({ p: null, d });
  }
  function replaceTap() {
    const n = selNote();
    if (!ed.pending || !n) return;
    const sp = spOf(ed.pending);
    ed.lastD = ed.pending.d; ed.pending = null;
    edit(() => { n.p = K.midiOf(sp); n.sp = sp; });
  }
  function accTap(alter) {
    if (ed.pending) { setPending(ed.pending.d, alter); return; }
    const n = selNote();
    if (n && n.p != null) {
      const sp = Object.assign({}, n.sp, { alter });
      edit(() => { n.sp = sp; n.p = K.midiOf(sp); });
      blipMidi(n.p);
    }
  }
  function stepTap(dir) {
    if (ed.pending) { setPending(ed.pending.d + dir); return; }
    const n = selNote();
    if (n && n.p != null) {
      const d = K.dia(n.sp) + dir, sp = K.spOfDia(d, keyAlt(d));
      edit(() => { n.sp = sp; n.p = K.midiOf(sp); });
      ed.lastD = d; keepInView(d); blipMidi(n.p);
      return;
    }
    setPending(ed.lastD);
  }
  function delTap() {
    if (ed.pending) { ed.pending = null; renderPad(); renderUi(); return; }
    if (ed.sel < 0) return;
    edit(() => { ed.doc.notes.splice(ed.sel, 1); ed.sel = Math.min(ed.sel, ed.doc.notes.length) - 1; });
  }
  function move(dir) {
    const n = notes().length;
    const s = Math.max(-1, Math.min(n - 1, ed.sel + dir));
    if (s === ed.sel) return;
    ed.sel = s;
    const x = selNote();
    if (x && x.p != null) { blipMidi(x.p); ed.lastD = K.dia(x.sp); }
    renderAll(true);
  }
  function select(i) {
    ed.sel = i;
    const x = selNote();
    if (x && x.p != null) { blipMidi(x.p); ed.lastD = K.dia(x.sp); keepInView(ed.lastD); }
    renderAll(true);
  }
  function tieTap() {
    const n = selNote(), nx = notes()[ed.sel + 1];
    if (!n || n.p == null) { toast('Scegli prima una nota.'); return; }
    if (!n.tie && (!nx || nx.p !== n.p)) { toast('La legatura unisce due note uguali: quella dopo è diversa.'); return; }
    edit(() => { n.tie = !n.tie; });
  }
  // pentagramma del tocco: il finestrino di altezze segue la nota quando esce dal bordo
  function keepInView(d) {
    const g = padGeom();
    if (!g) return;
    if (d > g.hi - 1) ed.center += d - (g.hi - 1);
    else if (d < g.lo + 1) ed.center -= (g.lo + 1) - d;
  }
  function autoCenter() {
    const ds = notes().filter(n => n.p != null).map(n => K.dia(n.sp)).sort((a, b) => a - b);
    ed.center = ds.length ? Math.round((ds[0] + ds[ds.length - 1]) / 2) : 34;
    if (ds.length) ed.lastD = K.dia(notes()[Math.max(0, Math.min(ed.sel, notes().length - 1))].sp || { step: 'B', oct: 4 });
  }

  // ---------- disegno della melodia ----------
  function lineBars(width) {
    const ws = K.barWidths(ed.doc), out = [];
    const avail = width - 70 - Math.abs(ed.doc.key.fifths) * 9;
    let cur = 0, n = 0;
    for (const w of ws) {
      if (n && cur + w > avail) { out.push(n); cur = 0; n = 0; }
      cur += w; n++;
    }
    if (n) out.push(n);
    return out;
  }
  function renderScore() {
    const view = $('edView'), box = $('edScore');
    const W = Math.max(240, view.clientWidth - 12);
    const z = W < 600 ? 0.84 : W < 1000 ? 1.1 : 1.3;
    const sw = Math.round(W / z);
    ed.viewW = view.clientWidth;
    const { abc, pieces } = K.toABC(ed.doc, { forView: true, barNumbers: true, lineBars: lineBars(sw) });
    let vis;
    try {
      vis = ABCJS.renderAbc(box, abc, { add_classes: true, responsive: 'resize', staffwidth: sw, paddingleft: 2, paddingright: 6, paddingtop: 2, paddingbottom: 6, selectTypes: false, format: { gchordfont: 'Inter 13 bold', vocalfont: 'Inter 12', measurefont: 'Inter 8' } })[0];
    } catch (e) { box.textContent = 'Errore nel disegno: ' + e.message; return; }
    if (ed.doc.pickup > 0) for (const t of box.querySelectorAll('text.abcjs-bar-number')) { const n = parseInt(t.textContent, 10); if (n > 0) t.textContent = String(n - 1); }
    ed.els = [];
    let k = 0;
    (vis.lines || []).forEach((line, li) => {
      if (!line.staff || !line.staff[0]) return;
      for (const el of (line.staff[0].voices[0] || [])) {
        if (el.el_type !== 'note') continue;
        ed.els.push({ idx: pieces[k] != null ? pieces[k] : -1, els: (el.abselem && el.abselem.elemset) || [], line: li });
        k++;
      }
    });
    markSel();
    tailHint();
  }
  function rectOf(list) {
    let r = null;
    for (const e of list) {
      const b = e.getBoundingClientRect();
      if (!b.width && !b.height) continue;
      r = r ? { left: Math.min(r.left, b.left), right: Math.max(r.right, b.right), top: Math.min(r.top, b.top), bottom: Math.max(r.bottom, b.bottom) } : { left: b.left, right: b.right, top: b.top, bottom: b.bottom };
    }
    return r;
  }
  function staffRect(line) {
    return rectOf($('edScore').querySelectorAll('.abcjs-staff.abcjs-l' + line + ', .abcjs-l' + line + '.abcjs-staff'));
  }
  function markSel() {
    const box = $('edScore');
    for (const e of box.querySelectorAll('.ed-sel')) e.classList.remove('ed-sel');
    const mine = ed.els.filter(x => x.idx === ed.sel && ed.sel >= 0);
    for (const x of mine) for (const e of x.els) e.classList.add('ed-sel');
    placeCaret(mine);
  }
  function placeCaret(mine) {
    const view = $('edView'), caret = $('edCaret');
    const vr = view.getBoundingClientRect();
    let x, line;
    if (mine.length) {
      const last = mine[mine.length - 1];
      const r = rectOf(last.els);
      if (!r) { caret.hidden = true; return; }
      x = r.right + 4; line = last.line;
      // la nota dopo, se è sulla stessa riga: il cursore sta in mezzo
      const nx = ed.els.find(e => e.idx === ed.sel + 1);
      if (nx && nx.line === line) { const r2 = rectOf(nx.els); if (r2 && r2.left > r.right) x = (r.right + r2.left) / 2; }
    } else {
      const first = ed.els.find(e => e.idx >= 0);
      if (first) { const r = rectOf(first.els); if (!r) { caret.hidden = true; return; } x = r.left - 6; line = first.line; }
      else { const sr = staffRect(0); if (!sr) { caret.hidden = true; return; } x = sr.left + 78; line = 0; }
    }
    const sr = staffRect(line);
    const top = sr ? sr.top - 10 : 0, bot = sr ? sr.bottom + 10 : 60;
    caret.hidden = false;
    caret.style.left = (x - vr.left + view.scrollLeft - 1.5) + 'px';
    caret.style.top = (top - vr.top + view.scrollTop) + 'px';
    caret.style.height = (bot - top) + 'px';
    // il cursore resta in vista
    const ct = top - vr.top, cb = bot - vr.top;
    if (ct < 0 || cb > view.clientHeight) view.scrollTop += (ct < 0 ? ct - 16 : cb - view.clientHeight + 16);
  }
  function tapScore(e) {
    if (e.target.closest('button')) return;
    const pts = ed.els.filter(x => x.idx >= 0).map(x => ({ x, r: rectOf(x.els) })).filter(p => p.r);
    if (!pts.length) return;
    let best = null, bd = Infinity;
    for (const p of pts) {
      const cx = (p.r.left + p.r.right) / 2, cy = (p.r.top + p.r.bottom) / 2;
      const sr = staffRect(p.x.line);
      const dy = sr ? Math.max(0, sr.top - 40 - e.clientY, e.clientY - sr.bottom - 50) : Math.abs(e.clientY - cy);
      const dd = Math.abs(e.clientX - cx) + dy * 4;
      if (dd < bd) { bd = dd; best = p; }
    }
    if (!best) return;
    // a sinistra della prima nota: il cursore va all'inizio
    if (best.x.idx === 0 && e.clientX < best.r.left - 4) { select(-1); return; }
    select(best.x.idx);
  }
  function tailHint() {
    const el = $('edTail');
    const t = notes().length > 3 ? K.tailInfo(ed.doc) : null;
    if (!t) { el.hidden = true; return; }
    el.hidden = false;
    $('edTailTxt').textContent = 'Ultima battuta: mancano ' + fmtLen(t.missing) + '.';
  }
  function fmtLen(d) {
    const u = 16 / ed.doc.meter.den;
    return Number.isInteger(d / u) ? (d / u) + '/' + ed.doc.meter.den : (Number.isInteger(d / 2) ? (d / 2) + '/8' : d + '/16');
  }
  function tailFix(kind) {
    const t = K.tailInfo(ed.doc);
    if (!t) return;
    edit(() => {
      if (kind === 'long') {
        let i = notes().length - 1;
        notes()[i].d += t.missing;
      } else notes().push({ p: null, d: t.missing });
      ed.sel = notes().length - 1;
    });
  }

  // ---------- pentagramma del tocco ----------
  function padGeom() {
    const pad = $('edPad');
    const W = pad.clientWidth, H = pad.clientHeight;
    if (!W || !H) return null;
    const m = 18;
    const n = Math.max(9, Math.min(25, Math.floor((H - 2 * m) / 17) + 1));
    ed.center = Math.max(18, Math.min(50, ed.center));
    const lo = Math.round(ed.center - (n - 1) / 2), hi = lo + n - 1;
    const sh = (H - 2 * m) / (n - 1);
    return { W, H, m, n, lo, hi, sh, y: d => m + (hi - d) * sh, gx: Math.round(Math.min(W - 70, Math.max(150, W * 0.6))) };
  }
  function headSvg(g, x, d, alter, cls, scale) {
    let o = '';
    const y = g.y(d), ry = Math.min(g.sh * 0.88, 14) * (scale || 1), rx = ry * 1.34;
    const led = (l) => { o += '<line class="led ' + cls + '" x1="' + (x - rx - 6) + '" x2="' + (x + rx + 6) + '" y1="' + g.y(l) + '" y2="' + g.y(l) + '"/>'; };
    if (d < 30) for (let l = 28; l >= d; l -= 2) { if (l <= g.hi) led(l); }
    if (d > 38) for (let l = 40; l <= d; l += 2) { if (l >= g.lo) led(l); }
    o += '<ellipse class="hd ' + cls + '" cx="' + x + '" cy="' + y + '" rx="' + rx.toFixed(1) + '" ry="' + ry.toFixed(1) + '" transform="rotate(-18 ' + x + ' ' + y.toFixed(1) + ')"/>';
    if (alter !== keyAlt(d)) o += '<text class="acc ' + cls + '" x="' + (x - rx - 3) + '" y="' + (y + ry * 0.55).toFixed(1) + '" text-anchor="end" font-size="' + Math.round(ry * 1.9) + '">' + ACC[alter] + '</text>';
    return o;
  }
  function renderPad() {
    const g = padGeom();
    const svg = $('edPadSvg');
    if (!g) return;
    let s = '';
    if (ed.pending && ed.pending.d >= g.lo && ed.pending.d <= g.hi) s += '<rect class="band" x="0" y="' + (g.y(ed.pending.d) - g.sh / 2).toFixed(1) + '" width="' + g.W + '" height="' + g.sh.toFixed(1) + '"/>';
    for (let d = g.lo; d <= g.hi; d++) {
      const y = g.y(d).toFixed(1);
      if (T.mod(d - 30, 2) === 0) s += '<line class="' + (d >= 30 && d <= 38 ? 'sl' : 'll') + '" x1="40" x2="' + g.W + '" y1="' + y + '" y2="' + y + '"/>';
      const step = LET[T.mod(d, 7)], a = keyAlt(d);
      s += '<text class="nm' + (step === 'C' ? ' c' : '') + '" x="5" y="' + (g.y(d) + 4).toFixed(1) + '">' + T.NAMES_IT[step] + (a ? ACC[a] : '') + '</text>';
    }
    // le note prima del cursore (grigie) e quella dopo (chiara): si vede il salto che si sta scrivendo
    const ns = notes();
    let x = g.gx - 58;
    for (let i = ed.sel, k = 0; i >= 0 && k < 4 && x > 56; i--, k++) {
      const n = ns[i];
      if (n.p == null) s += '<rect class="rest" x="' + (x - 7) + '" y="' + (g.y(34) - 5) + '" width="14" height="10" rx="2"/>';
      else { const d = K.dia(n.sp); if (d >= g.lo - 1 && d <= g.hi + 1) s += headSvg(g, x, Math.max(g.lo, Math.min(g.hi, d)), n.sp.alter, k === 0 ? 'prev0' : 'prev', 0.82); }
      x -= 48;
    }
    const nx = ns[ed.sel + 1];
    if (nx && nx.p != null && g.gx + 64 < g.W - 20) { const d = K.dia(nx.sp); if (d >= g.lo && d <= g.hi) s += headSvg(g, g.gx + 64, d, nx.sp.alter, 'next', 0.82); }
    if (ed.pending) s += headSvg(g, g.gx, Math.max(g.lo, Math.min(g.hi, ed.pending.d)), ed.pending.alter, 'ghost', 1);
    svg.setAttribute('viewBox', '0 0 ' + g.W + ' ' + g.H);
    svg.innerHTML = s;
    const now = $('edNow');
    if (ed.pending) now.innerHTML = '<b>' + K.nameOf(spOf(ed.pending)) + '</b>';
    else now.innerHTML = '<span>' + (ns.length ? 'Tocca il rigo per la nota seguente' : 'Tocca il rigo all\'altezza della prima nota') + '</span>';
    const st = K.starts(ed.doc);
    $('edWhere').textContent = 'nuova nota: ' + K.posLabel(ed.doc, st[ed.sel + 1]);
  }
  let dragging = false, dragId = null;
  function padY(e) {
    const g = padGeom(), r = $('edPad').getBoundingClientRect();
    const d = Math.round(g.hi - (e.clientY - r.top - g.m) / g.sh);
    return Math.max(g.lo, Math.min(g.hi, d));
  }
  function padDown(e) {
    if (e.target.closest('button')) return;
    e.preventDefault();
    snd().unlock();
    dragging = true; dragId = e.pointerId;
    try { $('edPad').setPointerCapture(e.pointerId); } catch (x) { /* non serve */ }
    const d = padY(e);
    if (!ed.pending || ed.pending.d !== d) setPending(d); else blipMidi(K.midiOf(spOf(ed.pending)));
  }
  function padMove(e) {
    if (!dragging || e.pointerId !== dragId) return;
    const d = padY(e);
    if (ed.pending && ed.pending.d !== d) setPending(d);
  }
  function padUp(e) {
    if (!dragging || e.pointerId !== dragId) return;
    dragging = false;
    snd().unlock();
    if (ed.fast && ed.pending) commit(ed.cur);
  }

  // ---------- pulsanti ----------
  function renderUi() {
    const n = selNote(), ns = notes();
    const shownD = ed.pending || !n ? ed.cur * (ed.dotNext && ed.cur > 1 ? 1.5 : 1) : n.d;
    const base = DOTTED.has(shownD) ? shownD / 1.5 : shownD;
    for (const b of document.querySelectorAll('#edDurs [data-d]')) b.setAttribute('aria-pressed', String(+b.dataset.d === base));
    $('edDot').setAttribute('aria-pressed', String(ed.pending || !n ? ed.dotNext : DOTTED.has(n.d)));
    $('edOk').disabled = !ed.pending;
    $('edRepl').hidden = !(ed.pending && n);
    if (ed.pending && n) $('edRepl').textContent = 'Sostituisci con ' + K.nameOf(spOf(ed.pending));
    $('edDel').disabled = !ed.pending && ed.sel < 0;
    $('edPrev').disabled = ed.sel < 0;
    $('edNext').disabled = ed.sel >= ns.length - 1;
    const alt = ed.pending ? ed.pending.alter : (n && n.p != null ? n.sp.alter : null);
    $('edFlat').setAttribute('aria-pressed', String(alt === -1));
    $('edNat').setAttribute('aria-pressed', String(alt === 0 && (ed.pending ? keyAlt(ed.pending.d) !== 0 : n && keyAlt(K.dia(n.sp)) !== 0)));
    $('edSharp').setAttribute('aria-pressed', String(alt === 1));
    $('edUndo').disabled = !ed.hist.length;
    $('edRedo').disabled = !ed.fut.length;
    $('edTie').setAttribute('aria-pressed', String(!!(n && n.tie)));
    $('edTie').disabled = !(n && n.p != null);
    $('edChordBtn').disabled = !ns.length;
    $('edTitleTxt').textContent = ed.doc.title || 'Senza titolo';
    $('edMeta').textContent = T.keyName(ed.doc.key) + ' · ' + ed.doc.meter.num + '/' + ed.doc.meter.den + (ed.doc.pickup ? ' · levare ' + fmtLen(ed.doc.pickup) : '');
    const s = $('edStatus');
    if (n) s.textContent = K.posLabel(ed.doc, K.starts(ed.doc)[ed.sel]) + ' · ' + (n.p == null ? 'pausa' : K.nameOf(n.sp)) + ' ' + (DUR_NAME[n.d] || fmtLen(n.d)) + (n.ch ? ' · ' + n.ch : '');
    else s.textContent = ns.length ? 'Cursore all\'inizio' : 'Melodia vuota';
    $('edApply').disabled = !ns.some(x => x.p != null);
  }
  function renderAll(selOnly) {
    if (!ed.open) return;
    if (selOnly) markSel(); else renderScore();
    renderPad(); renderUi();
    if (ed.sheet === 'edChords') chordUi();
    persist();
  }

  // ---------- accordi ----------
  function chordUi() {
    const n = selNote();
    const st = K.starts(ed.doc);
    $('edChWhere').textContent = n ? K.posLabel(ed.doc, st[ed.sel]) + ' · ' + (n.p == null ? 'pausa' : K.nameOf(n.sp)) : 'Scegli una nota';
    const cur = n ? n.ch || '' : '';
    // l'accordo che suona in quel punto, anche se è scritto su una nota prima
    let sounding = '';
    for (let i = ed.sel; i >= 0; i--) if (notes()[i].ch) { sounding = notes()[i].ch; break; }
    for (const b of $('edChGrid').querySelectorAll('button')) b.setAttribute('aria-pressed', String(b.dataset.sym === cur));
    $('edChNow').textContent = cur ? 'Accordo: ' + cur : sounding ? 'Continua ' + sounding : 'Nessun accordo';
    $('edChDel').disabled = !cur;
  }
  function buildPalette() {
    const grid = $('edChGrid');
    grid.innerHTML = '';
    for (const [sym, deg] of K.palette(ed.doc.key)) {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'chb'; b.dataset.sym = sym;
      b.innerHTML = '<b></b><span></span>';
      b.querySelector('b').textContent = sym; b.querySelector('span').textContent = deg;
      b.addEventListener('click', () => setChord(sym));
      grid.appendChild(b);
    }
  }
  function setChord(sym) {
    const n = selNote();
    if (!n) return;
    if (sym) {
      const ch = T.parseChord(sym);
      if (!ch || ch.unknown) { toast('Non riconosco la sigla «' + sym + '».'); return; }
      const v = voicing(sym), tones = [];
      if (n.p != null) tones.push([0, n.p]);
      if (v) tones.push([1, v.up[0]], [2, v.up[1]], [3, v.bass]);
      snd().blip(tones, 0.9);
    }
    edit(() => { if (sym) n.ch = sym; else delete n.ch; });
    // avanti alla prima nota della battuta seguente: gli accordi di un brano si scrivono di fila
    if (sym && ed.chAuto) {
      const st = K.starts(ed.doc), b = K.barOf(ed.doc, st[ed.sel]);
      const j = notes().findIndex((x, i) => i > ed.sel && K.barOf(ed.doc, st[i]) > b);
      if (j > 0) { ed.sel = j; renderAll(true); }
    }
  }

  // ---------- testo ----------
  function lyrUi() {
    const box = $('edLyrList');
    box.innerHTML = '';
    const nb = K.bearers(ed.doc).length;
    ed.doc.lyrics.forEach((txt, k) => {
      const lab = document.createElement('label');
      lab.className = 'f';
      const head = document.createElement('span');
      head.className = 'lh';
      const ta = document.createElement('textarea');
      ta.rows = 3; ta.value = txt; ta.spellcheck = false; ta.setAttribute('autocapitalize', 'off');
      const info = () => { const n = K.lyricSlots(ta.value).length; head.innerHTML = '<b>Strofa ' + (k + 1) + '</b> <span>' + n + ' sillabe per ' + nb + ' note</span>'; };
      info();
      let t = 0;
      ta.addEventListener('input', () => { ed.doc.lyrics[k] = ta.value; ed.dirty = true; info(); clearTimeout(t); t = setTimeout(() => { renderScore(); persist(); }, 350); });
      lab.append(head, ta);
      box.appendChild(lab);
    });
  }

  // ---------- impostazioni ----------
  const METERS = ['2/4', '3/4', '4/4', '2/2', '3/8', '6/8', '9/8', '12/8', '5/4', '6/4'];
  function keyOptions() {
    const sel = $('edSetKey');
    sel.innerHTML = '';
    const add = (key, label) => { const o = document.createElement('option'); o.value = JSON.stringify(key); o.textContent = label || T.keyName(key); sel.appendChild(o); };
    for (const mode of ['major', 'minor']) for (let f = -6; f <= 6; f++) add({ fifths: f, mode });
    const cur = ed.doc.key;
    const val = JSON.stringify({ fifths: cur.fifths, mode: cur.mode });
    if (cur.tonicPc != null) { add(cur, T.keyName(cur) + ' (modale, dal brano)'); sel.value = JSON.stringify(cur); } else sel.value = val;
  }
  function pickOptions() {
    const sel = $('edSetPick'), bl = K.barLen(ed.doc);
    sel.innerHTML = '';
    const add = (v, l) => { const o = document.createElement('option'); o.value = v; o.textContent = l; sel.appendChild(o); };
    add(0, 'Nessuna');
    for (let v = 2; v < bl; v += 2) add(v, fmtLen(v));
    if (ed.doc.pickup && ed.doc.pickup % 2) add(ed.doc.pickup, fmtLen(ed.doc.pickup));
    sel.value = String(ed.doc.pickup || 0);
  }
  function setUi() {
    $('edSetTitle').value = ed.doc.title || '';
    keyOptions();
    const ms = $('edSetMeter');
    if (!ms.options.length) for (const m of METERS) { const o = document.createElement('option'); o.value = m; o.textContent = m; ms.appendChild(o); }
    const mv = ed.doc.meter.num + '/' + ed.doc.meter.den;
    if (!METERS.includes(mv) && ![...ms.options].some(o => o.value === mv)) { const o = document.createElement('option'); o.value = mv; o.textContent = mv; ms.appendChild(o); }
    ms.value = mv;
    pickOptions();
    $('edSetTempo').value = ed.doc.tempo || 90;
    $('edSetFast').checked = ed.fast;
    $('edSetBar1').disabled = ed.sel < 0;
  }

  // ---------- fogli (accordi, testo, impostazioni) ----------
  function openSheet(id) {
    for (const s of ['edChords', 'edLyr', 'edSet']) $(s).hidden = s !== id;
    ed.sheet = id;
    $('ed').classList.add('sheet-open');
    if (id === 'edChords') {
      if (ed.sel < 0 && notes().length) ed.sel = 0;
      buildPalette(); chordUi(); renderAll(true);
    }
    if (id === 'edLyr') { ed.hist.push(snap()); ed.fut = []; if (!ed.doc.lyrics.length) ed.doc.lyrics = ['']; lyrUi(); renderUi(); }
    if (id === 'edSet') setUi();
  }
  function closeSheet() {
    if (ed.sheet === 'edLyr') {
      while (ed.doc.lyrics.length > 1 && !ed.doc.lyrics[ed.doc.lyrics.length - 1].trim()) ed.doc.lyrics.pop();
      renderScore(); persist();
    }
    for (const s of ['edChords', 'edLyr', 'edSet']) $(s).hidden = true;
    ed.sheet = null;
    $('ed').classList.remove('sheet-open');
    renderPad();
  }

  // ---------- ascolto ----------
  function stopPlay() {
    if (synth) synth.stop();
    cancelAnimationFrame(ed.playRaf);
    for (const e of $('edScore').querySelectorAll('.ed-play')) e.classList.remove('ed-play');
    playBtn(false);
  }
  function playBtn(on) {
    $('edPlay').setAttribute('aria-pressed', String(on));
    $('edPlayTxt').textContent = on ? 'Ferma' : 'Ascolta';
  }
  function play() {
    const s = snd();
    if (s.playing) { stopPlay(); return; }
    const ns = notes();
    if (!ns.some(n => n.p != null)) return;
    const st = K.starts(ed.doc);
    const from = ed.sel >= 0 && ed.sel < ns.length - 1 ? st[ed.sel] : 0;
    const mel = [], acc = [[], [], []];
    ns.forEach((n, i) => {
      if (n.p == null) return;
      const prev = mel[mel.length - 1], pn = ns[i - 1];
      if (prev && pn && pn.tie && pn.p === n.p && prev.start + prev.dur === st[i]) { prev.dur += n.d; return; }
      mel.push({ start: st[i], dur: n.d, midi: n.p });
    });
    const end = K.total(ed.doc);
    const chs = ns.map((n, i) => ({ t: st[i], sym: n.ch })).filter(c => c.sym);
    chs.forEach((c, k) => {
      const v = voicing(c.sym);
      if (!v) return;
      const e = k + 1 < chs.length ? chs[k + 1].t : end;
      acc[0].push({ start: c.t, dur: e - c.t, midi: v.up[0] });
      acc[1].push({ start: c.t, dur: e - c.t, midi: v.up[1] });
      acc[2].push({ start: c.t, dur: e - c.t, midi: v.bass });
    });
    s.play([mel].concat(acc), ed.doc.tempo || 90, from, () => stopPlay());
    playBtn(true);
    let lastIdx = -2;
    const tick = () => {
      if (!s.playing) return;
      const t = s.position();
      let idx = -1;
      for (let i = 0; i < ns.length; i++) if (st[i] <= t && t < st[i] + ns[i].d) { idx = i; break; }
      if (idx !== lastIdx) {
        lastIdx = idx;
        for (const e of $('edScore').querySelectorAll('.ed-play')) e.classList.remove('ed-play');
        const mine = ed.els.filter(x => x.idx === idx);
        for (const x of mine) for (const e of x.els) e.classList.add('ed-play');
        if (mine.length) {
          const r = rectOf(mine[0].els), view = $('edView'), vr = view.getBoundingClientRect();
          if (r && (r.bottom > vr.bottom - 10 || r.top < vr.top)) view.scrollTop += r.top - vr.top - 40;
        }
      }
      ed.playRaf = requestAnimationFrame(tick);
    };
    ed.playRaf = requestAnimationFrame(tick);
  }

  // ---------- messaggi ----------
  let toastT = 0;
  function toast(s) { const el = $('edToast'); el.textContent = s; el.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove('show'), 2600); }

  // ---------- apertura e chiusura ----------
  function adopt(o) {
    ed.doc = o.doc; ed.sel = Math.max(-1, Math.min(o.sel != null ? o.sel : o.doc.notes.length - 1, o.doc.notes.length - 1));
    if (!ed.doc.lyrics) ed.doc.lyrics = [''];
    ed.pending = null;
  }
  function open(o) {
    init();
    ed.opts = o || {};
    const saved = load();
    if (saved) { ed.cur = saved.cur || 4; ed.fast = !!saved.fast; ed.chAuto = saved.chAuto !== false; }
    $('edResume').hidden = true;
    ed.saved = null;
    if (saved && saved.doc && saved.from === ed.opts.from) {
      adopt(saved); ed.from = saved.from; ed.dirty = !!saved.dirty; ed.center = saved.center || 34;
    } else {
      adopt({ doc: ed.opts.doc ? K.clone(ed.opts.doc) : K.emptyDoc() });
      ed.from = ed.opts.from; ed.dirty = false;
      autoCenter();
      // una melodia scritta qui e non ancora usata: si può riprendere
      if (saved && saved.dirty && saved.doc && saved.doc.notes && saved.doc.notes.length) {
        ed.saved = saved;
        $('edResumeTxt').textContent = 'C\'è una melodia non ancora usata: «' + (saved.doc.title || 'Senza titolo') + '», ' + saved.doc.notes.length + ' note.';
        $('edResume').hidden = false;
      }
    }
    ed.hist = []; ed.fut = []; ed.dotNext = false;
    ed.open = true;
    $('ed').hidden = false;
    document.documentElement.classList.add('edopen');
    fitViewport();
    requestAnimationFrame(() => { renderAll(); });
  }
  function close() {
    stopPlay();
    if (ed.sheet) closeSheet();
    ed.open = false;
    persist(true);
    $('ed').hidden = true;
    document.documentElement.classList.remove('edopen');
    if (ed.opts && ed.opts.onClose) ed.opts.onClose();
  }
  function apply() {
    if (!notes().some(n => n.p != null)) { toast('Scrivi almeno una nota.'); return; }
    stopPlay();
    const abc = K.toABC(ed.doc).abc;
    const from = ed.opts && ed.opts.onApply ? ed.opts.onApply(abc, ed.doc) : null;
    ed.from = from; ed.dirty = false;
    close();
  }
  // con la tastiera del telefono aperta lo spazio visibile si accorcia: l'editor lo segue
  function fitViewport() {
    const vv = window.visualViewport, el = $('ed');
    if (!vv || !ed.open) return;
    el.style.height = vv.height + 'px';
    el.style.top = vv.offsetTop + 'px';
    el.classList.toggle('kbd', vv.height < window.innerHeight * 0.72);
  }

  // ---------- collegamenti (una volta sola) ----------
  function init() {
    if (ed.inited) return;
    ed.inited = true;
    const on = (id, f) => $(id).addEventListener('click', f);
    on('edClose', close);
    on('edApply', apply);
    on('edTitle', () => openSheet('edSet'));
    on('edPlay', () => { snd().unlock(); play(); });
    on('edChordBtn', () => openSheet('edChords'));
    on('edLyrBtn', () => openSheet('edLyr'));
    on('edTie', tieTap);
    on('edUndo', undo); on('edRedo', redo);
    on('edPrev', () => move(-1)); on('edNext', () => move(1));
    on('edUp', () => stepTap(1)); on('edDown', () => stepTap(-1));
    on('edFlat', () => accTap(-1)); on('edNat', () => accTap(0)); on('edSharp', () => accTap(1));
    on('edDel', delTap);
    on('edDot', dotTap); on('edRest', restTap); on('edOk', () => commit(ed.cur));
    on('edRepl', replaceTap);
    on('edHi', () => { ed.center += 3; renderPad(); });
    on('edLo', () => { ed.center -= 3; renderPad(); });
    for (const b of document.querySelectorAll('#edDurs [data-d]')) b.addEventListener('click', () => { snd().unlock(); durTap(+b.dataset.d); });
    on('edTailLong', () => tailFix('long')); on('edTailRest', () => tailFix('rest'));
    on('edResumeYes', () => { if (!ed.saved) return; edit(() => { adopt(ed.saved); }); autoCenter(); $('edResume').hidden = true; renderAll(); });
    on('edResumeNo', () => { $('edResume').hidden = true; });
    // fogli
    for (const id of ['edChClose', 'edLyrClose', 'edSetClose']) on(id, closeSheet);
    on('edChPrev', () => { move(-1); chordUi(); });
    on('edChNext', () => { move(1); chordUi(); });
    on('edChDel', () => setChord(null));
    const useTxt = () => { const v = $('edChTxt').value.trim(); if (v) { setChord(v); $('edChTxt').value = ''; } };
    on('edChUse', useTxt);
    $('edChTxt').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); useTxt(); } });
    $('edChAuto').addEventListener('change', e => { ed.chAuto = e.target.checked; persist(); });
    on('edLyrAdd', () => { ed.doc.lyrics.push(''); lyrUi(); const tas = $('edLyrList').querySelectorAll('textarea'); tas[tas.length - 1].focus(); });
    // impostazioni
    $('edSetTitle').addEventListener('change', e => edit(() => { ed.doc.title = e.target.value.trim() || 'Senza titolo'; }));
    $('edSetKey').addEventListener('change', e => { const k = JSON.parse(e.target.value); edit(() => K.setKey(ed.doc, k)); buildPalette(); });
    $('edSetMeter').addEventListener('change', e => {
      const [num, den] = e.target.value.split('/').map(Number);
      edit(() => { ed.doc.meter = { num, den }; if (ed.doc.pickup >= K.barLen(ed.doc)) ed.doc.pickup = 0; });
      pickOptions();
    });
    $('edSetPick').addEventListener('change', e => edit(() => { ed.doc.pickup = +e.target.value; }));
    $('edSetTempo').addEventListener('change', e => edit(() => { ed.doc.tempo = Math.max(30, Math.min(240, +e.target.value || 90)); }));
    $('edSetFast').addEventListener('change', e => { ed.fast = e.target.checked; persist(); });
    on('edSetBar1', () => {
      if (ed.sel < 0) return;
      const t = K.starts(ed.doc)[ed.sel], bl = K.barLen(ed.doc);
      edit(() => { ed.doc.pickup = t % bl; });
      pickOptions();
      toast('La battuta 1 comincia dalla nota scelta.');
    });
    on('edSetUp', () => { edit(() => K.transpose(ed.doc, 1)); keyOptions(); buildPalette(); });
    on('edSetDown', () => { edit(() => K.transpose(ed.doc, -1)); keyOptions(); buildPalette(); });
    on('edSetNew', () => {
      const old = ed.doc;
      edit(() => { const d = K.emptyDoc(); d.key = old.key; d.meter = old.meter; d.tempo = old.tempo; ed.doc = d; ed.sel = -1; });
      setUi(); toast('Melodia nuova. «Annulla» riporta quella di prima.');
    });
    on('edSetPage', () => {
      if (!ed.opts.doc) { toast('Nella pagina non c\'è una melodia da riprendere.'); return; }
      edit(() => { adopt({ doc: K.clone(ed.opts.doc) }); });
      autoCenter(); setUi(); renderAll();
    });
    // pentagramma del tocco
    const pad = $('edPad');
    pad.addEventListener('pointerdown', padDown);
    pad.addEventListener('pointermove', padMove);
    pad.addEventListener('pointerup', padUp);
    pad.addEventListener('pointercancel', padUp);
    $('edView').addEventListener('click', tapScore);
    // tastiera del computer
    document.addEventListener('keydown', e => {
      if (!ed.open) return;
      if (e.key === 'Escape') { e.preventDefault(); if (ed.sheet) closeSheet(); else if (ed.pending) delTap(); return; }
      if (e.target.closest && e.target.closest('input,textarea,select')) return;
      const k = e.key;
      if ((e.ctrlKey || e.metaKey) && k.toLowerCase() === 'z') { e.preventDefault(); if (e.shiftKey) redo(); else undo(); return; }
      if (e.ctrlKey || e.metaKey || e.altKey || ed.sheet) return;
      const DK = { 3: 1, 4: 2, 5: 4, 6: 8, 7: 16 };
      let done = true;
      if (k === 'ArrowUp') stepTap(1);
      else if (k === 'ArrowDown') stepTap(-1);
      else if (k === 'ArrowLeft') move(-1);
      else if (k === 'ArrowRight') move(1);
      else if (k === 'Enter') commit(ed.cur);
      else if (k === 'Backspace' || k === 'Delete') delTap();
      else if (k === '.') dotTap();
      else if (k === '0') restTap();
      else if (DK[k]) durTap(DK[k]);
      else if (k === ' ') { snd().unlock(); play(); }
      else if (/^[a-gA-G]$/.test(k)) {
        const L = LET.indexOf(k.toUpperCase()), base = ed.pending ? ed.pending.d : ed.lastD;
        const d = base + ((L - T.mod(base, 7) + 10) % 7) - 3;
        snd().unlock(); setPending(d);
      }
      else if (k === '+' || k === '#') accTap(1);
      else if (k === '-') accTap(-1);
      else if (k === '=') accTap(0);
      else done = false;
      if (done) e.preventDefault();
    });
    // dimensioni
    if (window.visualViewport) { visualViewport.addEventListener('resize', fitViewport); visualViewport.addEventListener('scroll', fitViewport); }
    if (window.ResizeObserver) {
      new ResizeObserver(() => { if (!ed.open) return; if ($('edView').clientWidth !== ed.viewW) renderScore(); else markSel(); }).observe($('edView'));
      new ResizeObserver(() => { if (ed.open) renderPad(); }).observe($('edPad'));
    }
  }

  S.editor = {
    open, close, isOpen: () => ed.open,
    unlock: () => snd().unlock(),
    // per le prove
    _state: ed,
  };
})(globalThis.SATB = globalThis.SATB || {});
