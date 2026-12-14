/* Editor a tocco della melodia: si tocca (o si trascina) il rigo all'altezza della nota e la si sente,
   poi si sceglie la durata, che la inserisce. Le stanghette si mettono da sole, si corregge dopo.
   Accordi dalla tavolozza della tonalità, anche più di uno per battuta (a crome), testo a righe, ascolto con gli accordi.
   Foglio nuovo con chiave, tonalità e tempo (anche irregolari: 7/8, 5/8, 9/8, 11/8...). */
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
    els: [], saved: null, inited: false, playRaf: 0, viewW: 0, chT: 0, chAdv: 'bar', newSt: null,
    multi: null, mAnchor: -1, mFocus: -1, mHints: 0, skipClick: false,
  };
  let synth = null;
  const snd = () => { if (!synth) { synth = new S.Synth(); synth.vol = [0.95, 0.3, 0.3, 0.42]; synth.onPause = () => stopPlay(); } return synth; };

  // ---------- stato salvato ----------
  let saveT = 0;
  function persist(now) {
    clearTimeout(saveT);
    const w = () => { try { localStorage.setItem(LS, JSON.stringify({ doc: ed.doc, sel: ed.sel, cur: ed.cur, fast: ed.fast, center: ed.center, from: ed.from, dirty: ed.dirty, chAdv: ed.chAdv, sin: ed.sin })); } catch (e) { /* niente spazio */ } };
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
  function restore(s) { const o = JSON.parse(s); ed.doc = o.doc; ed.sel = o.sel; ed.pending = null; dropMulti(); }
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
    if (ed.multi) { replaceMulti(); return; }
    if (!ed.pending) return;
    const d = base === 1 ? 1 : base * (ed.dotNext ? 1.5 : 1);
    const sp = spOf(ed.pending);
    ed.lastD = ed.pending.d;
    ed.pending = null; ed.dotNext = false; ed.cur = base;
    insert({ p: K.midiOf(sp), sp, d });
  }
  function durTap(base) {
    if (ed.multi) { durMulti(base); return; }
    if (ed.pending) { commit(base); return; }
    const n = selNote();
    if (n) {
      const d = base === 1 ? 1 : base * (ed.dotNext ? 1.5 : 1);
      ed.dotNext = false; ed.cur = base;
      if (n.d !== d) edit(() => { n.d = d; K.fixMid(ed.doc, ed.sel); }); else renderUi();
      return;
    }
    ed.cur = base; renderUi();
  }
  function dotTap() {
    if (ed.multi) { dotMulti(); return; }
    const n = selNote();
    if (!ed.pending && n) {
      if (DOTTED.has(n.d)) edit(() => { n.d = n.d / 1.5; K.fixMid(ed.doc, ed.sel); });
      else if (n.d > 1 && Number.isInteger(n.d * 1.5)) edit(() => { n.d = n.d * 1.5; });
      return;
    }
    ed.dotNext = !ed.dotNext; renderUi();
  }
  function restTap() {
    if (ed.multi) { restMulti(); return; }
    const base = ed.cur, d = base === 1 ? 1 : base * (ed.dotNext ? 1.5 : 1);
    ed.pending = null; ed.dotNext = false;
    insert({ p: null, d });
  }
  function replaceTap() {
    if (ed.multi) { replaceMulti(); return; }
    const n = selNote();
    if (!ed.pending || !n) return;
    const sp = spOf(ed.pending);
    ed.lastD = ed.pending.d; ed.pending = null;
    edit(() => { n.p = K.midiOf(sp); n.sp = sp; fixTies([ed.sel]); });
  }
  function accTap(alter) {
    if (ed.pending) { setPending(ed.pending.d, alter); return; }
    if (ed.multi) { pitchMulti(n => Object.assign({}, n.sp, { alter })); return; }
    const n = selNote();
    if (n && n.p != null) {
      const sp = Object.assign({}, n.sp, { alter });
      edit(() => { n.sp = sp; n.p = K.midiOf(sp); });
      blipMidi(n.p);
    }
  }
  function stepTap(dir) {
    if (ed.pending) { setPending(ed.pending.d + dir); return; }
    if (ed.multi) { if (!pitchMulti(n => { const d = K.dia(n.sp) + dir; return K.spOfDia(d, keyAlt(d)); })) setPending(ed.lastD); return; }
    const n = selNote();
    if (n && n.p != null) {
      const d = K.dia(n.sp) + dir, sp = K.spOfDia(d, keyAlt(d));
      edit(() => { n.sp = sp; n.p = K.midiOf(sp); });
      ed.lastD = d; keepInView(d); blipMidi(n.p);
      return;
    }
    setPending(ed.lastD);
  }
  // un'ottava sopra o sotto: la nota scelta, le note scelte insieme o la nota ancora da inserire
  function octTap(dir) {
    const shift = sp => Object.assign({}, sp, { oct: sp.oct + dir });
    if (ed.pending) { setPending(ed.pending.d + 7 * dir); return; }
    if (ed.multi) {
      if (!pitchMulti(n => shift(n.sp))) toast('Tocca prima nella partitura le note da spostare.');
      else toast((ed.multi.length === 1 ? 'Nota spostata' : ed.multi.length + ' note spostate') + ' un\'ottava ' + (dir > 0 ? 'sopra' : 'sotto') + '.');
      return;
    }
    const n = selNote();
    if (n && n.p != null) {
      const sp = shift(n.sp);
      edit(() => { n.sp = sp; n.p = K.midiOf(sp); });
      ed.lastD = K.dia(sp); keepInView(ed.lastD); blipMidi(n.p);
      return;
    }
    toast('Scegli una nota (o più note con «Seleziona») da spostare di un\'ottava.');
  }
  function delTap() {
    if (ed.pending) { ed.pending = null; renderPad(); renderUi(); return; }
    if (ed.multi) { delMulti(); return; }
    if (ed.sel < 0) return;
    edit(() => {
      // l'accordo della nota cancellata passa alla nota dopo, se non ne ha uno
      const n = ed.doc.notes[ed.sel], nx = ed.doc.notes[ed.sel + 1];
      if (n.ch && nx && !nx.ch) nx.ch = n.ch;
      ed.doc.notes.splice(ed.sel, 1); ed.sel = Math.min(ed.sel, ed.doc.notes.length) - 1;
    });
  }
  function move(dir) {
    // con più note scelte: si esce dalla selezione, il cursore va prima della prima o sull'ultima
    if (ed.multi) { const a = ed.multi; dropMulti(); if (a.length) ed.sel = dir < 0 ? a[0] - 1 : a[a.length - 1]; renderAll(true); return; }
    const n = notes().length;
    const s = Math.max(-1, Math.min(n - 1, ed.sel + dir));
    if (s === ed.sel) return;
    ed.sel = s;
    const x = selNote();
    if (x && x.p != null) { blipMidi(x.p); ed.lastD = K.dia(x.sp); }
    if (ed.sheet === 'edChords' && s >= 0) ed.chT = K.starts(ed.doc)[s];
    renderAll(true);
  }
  function select(i) {
    if (ed.multi) { if (i >= 0) toggleMulti(i); return; }
    ed.sel = i;
    if (ed.sheet === 'edChords' && i >= 0) ed.chT = K.starts(ed.doc)[i];
    const x = selNote();
    if (x && x.p != null) { blipMidi(x.p); ed.lastD = K.dia(x.sp); keepInView(ed.lastD); }
    renderAll(true);
  }
  // Legatura: lega la nota a quella dopo se è uguale, o toglie la legatura. Una nota sola disegnata in due pezzi
  // legati (passa la stanghetta) si divide in due note uguali, che poi si cambiano una per volta.
  // Il testo segue: la nota che comincia o smette di ricevere una sillaba prende o lascia un _
  function tieTap() {
    if (ed.multi) return;
    const n = selNote(), nx = notes()[ed.sel + 1];
    if (!n || n.p == null) { toast('Scegli prima una nota.'); return; }
    if (!n.tie && K.splitAt(ed.doc, ed.sel) != null) {
      edit(() => { K.splitNote(ed.doc, ed.sel); });
      toast('Legatura tolta: ora sono due note, puoi cambiarne una sola.');
      return;
    }
    if (!n.tie && (!nx || nx.p !== n.p)) { toast('La legatura unisce due note uguali: quella dopo è diversa.'); return; }
    edit(() => {
      const i = ed.sel, k = K.bearers(ed.doc).indexOf(i + 1);
      n.tie = !n.tie;
      if (n.tie) { if (k >= 0) K.lyrDropHold(ed.doc, k); }
      else { const k2 = K.bearers(ed.doc).indexOf(i + 1); if (k2 >= 0) K.lyrInsertHold(ed.doc, k2); }
    });
  }
  // la legatura unisce due note uguali: dopo un cambio di altezza, quelle che non lo sono più si tolgono
  function fixTies(idx) {
    const ns = notes();
    for (const i of idx) for (const j of [i - 1, i]) {
      const n = ns[j];
      if (n && n.tie && (n.p == null || !ns[j + 1] || ns[j + 1].p !== n.p)) delete n.tie;
    }
  }

  // ---------- più note scelte insieme ----------
  // Si entra tenendo premuta una nota della partitura (trascinando si prende un tratto) o con "Seleziona";
  // poi ogni tocco su una nota la aggiunge o la toglie (al computer anche Maiusc+clic per un tratto e
  // Ctrl/Cmd+clic, Maiusc+frecce). Il rigo dà la nuova altezza e ✓ (o "Sostituisci") la mette a tutte le
  // note scelte, ognuna con la sua durata; ▲▼ e le alterazioni le spostano tutte, le durate le cambiano tutte.
  const range = (a, b) => { const o = []; for (let i = Math.min(a, b); i <= Math.max(a, b); i++) o.push(i); return o; };
  const uniq = a => [...new Set(a)].filter(i => i >= 0 && i < notes().length).sort((x, y) => x - y);
  const plural = (n, one, many) => n + ' ' + (n === 1 ? one : many);
  function enterMulti(list, why) {
    const was = !!ed.multi;
    ed.multi = uniq(list);
    if (!ed.cwMulti) ed.cwMulti = closer(() => { ed.cwMulti = null; if (ed.multi) exitMulti(); });
    $('ed').classList.add('multi');
    if (!was && ed.mHints < 2 && why !== 'kbd') {
      ed.mHints++;
      toast(why === 'press' ? 'Trascina per prendere un tratto; poi tocca le note da aggiungere o togliere.'
        : 'Tocca le note da cambiare (tieni premuto e trascina per un tratto), poi il rigo con la nuova altezza e ✓.');
    }
    renderAll(true);
  }
  // senza ridisegnare: per chi poi ridisegna comunque
  function dropMulti() {
    ed.multi = null; ed.mAnchor = -1; ed.mFocus = -1;
    unwatch('cwMulti');
    const el = $('ed'); if (el) el.classList.remove('multi');
  }
  function exitMulti() {
    if (!ed.multi) return;
    const a = ed.multi;
    dropMulti();
    if (a.length) ed.sel = a[a.length - 1];
    renderAll(true);
  }
  function toggleMulti(i) {
    const a = ed.multi.slice(), k = a.indexOf(i);
    if (k >= 0) a.splice(k, 1); else a.push(i);
    ed.multi = uniq(a); ed.mAnchor = i; ed.mFocus = i;
    const n = notes()[i];
    if (k < 0 && n && n.p != null) blipMidi(n.p);
    renderAll(true);
  }
  function selTap() {
    if (ed.multi) exitMulti();
    else { ed.mAnchor = ed.mFocus = ed.sel; enterMulti(ed.sel >= 0 ? [ed.sel] : [], 'btn'); }
  }
  // la nuova altezza a tutte le note scelte, con le loro durate; le pause restano pause
  // (se si sono scelte solo pause, diventano note)
  function replaceMulti() {
    if (!ed.multi.length) { toast('Tocca prima nella partitura le note da cambiare.'); return; }
    if (!ed.pending) { toast('Tocca il rigo all\'altezza della nuova nota, poi ✓.'); return; }
    const sp = spOf(ed.pending), p = K.midiOf(sp), ns = notes();
    const sounding = ed.multi.filter(i => ns[i].p != null);
    const list = sounding.length ? sounding : ed.multi.slice();
    const rests = ed.multi.length - list.length, last = ed.multi[ed.multi.length - 1];
    ed.lastD = ed.pending.d; ed.pending = null;
    dropMulti();
    edit(() => {
      for (const i of list) { ns[i].p = p; ns[i].sp = Object.assign({}, sp); }
      fixTies(list);
      ed.sel = last;
    });
    toast(plural(list.length, 'nota sostituita', 'note sostituite') + ' con ' + K.nameOf(sp) + ', durate invariate' + (rests ? '; ' + plural(rests, 'pausa resta', 'pause restano') + ' com\'era' : '') + '.');
  }
  // ▲▼ e alterazioni: ogni nota scelta si sposta (le pause no); false se non c'è nessuna nota da spostare
  function pitchMulti(fn) {
    const ns = notes(), idx = ed.multi.filter(i => ns[i].p != null);
    if (!idx.length) return false;
    edit(() => {
      for (const i of idx) { const sp = fn(ns[i]); ns[i].sp = sp; ns[i].p = K.midiOf(sp); }
      fixTies(idx);
    });
    const d = K.dia(ns[idx[0]].sp);
    ed.lastD = d; keepInView(d); renderPad();
    blipMidi(ns[idx[0]].p);
    return true;
  }
  function durMulti(base) {
    const d = base === 1 ? 1 : base * (ed.dotNext ? 1.5 : 1);
    ed.dotNext = false; ed.cur = base;
    if (!ed.multi.length) { renderUi(); return; }
    edit(() => { for (const i of ed.multi) { notes()[i].d = d; K.fixMid(ed.doc, i); } });
  }
  function dotMulti() {
    const ns = ed.multi.map(i => notes()[i]);
    if (!ns.length) { ed.dotNext = !ed.dotNext; renderUi(); return; }
    const off = ns.every(n => DOTTED.has(n.d));
    edit(() => ed.multi.forEach((i, k) => {
      const n = ns[k];
      if (off) n.d = n.d / 1.5; else if (!DOTTED.has(n.d) && n.d > 1 && Number.isInteger(n.d * 1.5)) n.d *= 1.5;
      K.fixMid(ed.doc, i);
    }));
  }
  function restMulti() {
    if (!ed.multi.length) return;
    const a = ed.multi;
    dropMulti();
    edit(() => {
      for (const i of a) { const n = notes()[i]; n.p = null; delete n.sp; delete n.tie; }
      fixTies(a);
      ed.sel = a[a.length - 1];
    });
  }
  function delMulti() {
    if (!ed.multi.length) return;
    const a = ed.multi;
    dropMulti();
    edit(() => {
      // l'accordo di una nota cancellata passa alla nota dopo che resta, se non ne ha uno
      for (let k = a.length - 1; k >= 0; k--) {
        const i = a[k], n = ed.doc.notes[i], nx = ed.doc.notes[i + 1];
        if (n.ch && nx && !nx.ch) nx.ch = n.ch;
        ed.doc.notes.splice(i, 1);
      }
      ed.sel = Math.min(a[0], ed.doc.notes.length) - 1;
    });
    toast(plural(a.length, 'nota cancellata', 'note cancellate') + '.');
  }
  // tieni premuto su una nota: si entra nella selezione; trascinando, il tratto fino al dito
  let lp = null;
  function viewDown(e) {
    ed.skipClick = false;
    if (lp || ed.sheet || e.target.closest('button') || (e.pointerType === 'mouse' && e.button !== 0)) return;
    const hit = noteAtPoint(e.clientX, e.clientY);
    if (!hit) return;
    lp = { id: e.pointerId, x: e.clientX, y: e.clientY, cx: e.clientX, cy: e.clientY, idx: hit.x.idx, cur: hit.x.idx, line: hit.x.line, active: false, base: ed.multi ? ed.multi.slice() : [] };
    lp.timer = setTimeout(pressed, 450);
  }
  function pressed() {
    if (!lp) return;
    lp.active = true; ed.skipClick = true;
    try { if (navigator.vibrate) navigator.vibrate(12); } catch (x) { /* niente vibrazione */ }
    ed.mAnchor = lp.idx; ed.mFocus = lp.idx;
    const n = notes()[lp.idx];
    if (n && n.p != null) blipMidi(n.p);
    enterMulti(lp.base.concat([lp.idx]), 'press');
    lp.raf = requestAnimationFrame(edgeScroll);
  }
  function dragTo(x, y) {
    const hit = noteAtPoint(x, y, lp.line);
    if (hit) lp.line = hit.x.line;
    if (!hit || hit.x.idx === lp.cur) return;
    lp.cur = hit.x.idx; ed.mFocus = lp.cur;
    ed.multi = uniq(lp.base.concat(range(lp.idx, lp.cur)));
    renderAll(true);
  }
  // col dito vicino al bordo della partitura, la partitura scorre
  function edgeScroll() {
    if (!lp || !lp.active) return;
    const v = $('edView'), r = v.getBoundingClientRect(), m = 36;
    const dy = lp.cy < r.top + m ? -Math.ceil((r.top + m - lp.cy) / 3) : lp.cy > r.bottom - m ? Math.ceil((lp.cy - r.bottom + m) / 3) : 0;
    if (dy) { const t0 = v.scrollTop; v.scrollTop += dy; if (v.scrollTop !== t0) dragTo(lp.cx, lp.cy); }
    lp.raf = requestAnimationFrame(edgeScroll);
  }
  function viewMove(e) {
    if (!lp || e.pointerId !== lp.id) return;
    lp.cx = e.clientX; lp.cy = e.clientY;
    if (!lp.active) { if (Math.hypot(e.clientX - lp.x, e.clientY - lp.y) > 10) endPress(); return; }
    dragTo(e.clientX, e.clientY);
  }
  function endPress(e) {
    if (!lp || (e && e.pointerId !== lp.id)) return;
    clearTimeout(lp.timer); cancelAnimationFrame(lp.raf);
    lp = null;
  }

  // pentagramma del tocco: il finestrino di altezze segue la nota quando esce dal bordo
  function keepInView(d) {
    const g = padGeom();
    if (!g) return;
    if (d > g.hi - 1) ed.center += d - (g.hi - 1);
    else if (d < g.lo + 1) ed.center -= (g.lo + 1) - d;
  }
  // centro del pentagramma della chiave (Si4 in chiave di violino, Si3 ottava sotto, Re3 in chiave di basso)
  const midLine = () => K.clefLine(ed.doc) + 4;
  function autoCenter() {
    const ds = notes().filter(n => n.p != null).map(n => K.dia(n.sp)).sort((a, b) => a - b);
    ed.center = ds.length ? Math.round((ds[0] + ds[ds.length - 1]) / 2) : midLine();
    const n = notes()[Math.max(0, Math.min(ed.sel, notes().length - 1))];
    ed.lastD = n && n.sp ? K.dia(n.sp) : midLine();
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
    const { abc, pieces, times } = K.toABC(ed.doc, { forView: true, barNumbers: true, lineBars: lineBars(sw) });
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
        ed.els.push({ idx: pieces[k] != null ? pieces[k] : -1, t: times[k] != null ? times[k] : 0, els: (el.abselem && el.abselem.elemset) || [], line: li });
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
    markMulti();
    if (ed.multi) {
      const on = new Set(ed.multi);
      for (const x of ed.els) if (on.has(x.idx)) for (const e of x.els) e.classList.add('ed-sel');
      $('edCaret').hidden = true;
      return;
    }
    if (ed.sheet === 'edBars') { $('edCaret').hidden = true; return; }
    const mine = ed.els.filter(x => x.idx === ed.sel && ed.sel >= 0);
    for (const x of mine) for (const e of x.els) e.classList.add('ed-sel');
    placeCaret(mine);
  }
  // le note scelte: una fascia dietro ogni tratto di note vicine sulla stessa riga
  function markMulti() {
    const box = $('edMarks');
    box.innerHTML = '';
    if (ed.sheet === 'edBars') { markBars(); return; }
    if (!ed.multi || !ed.multi.length) return;
    const view = $('edView'), vr = view.getBoundingClientRect(), on = new Set(ed.multi);
    const bands = [];
    for (const x of ed.els) {
      if (!on.has(x.idx)) continue;
      // solo il disegno della nota (testa, gambo, tagli), senza sigla e sillabe
      const r = rectOf(x.els.flatMap(g => g.querySelectorAll ? [...g.querySelectorAll('path')] : [])) || rectOf(x.els);
      if (!r) continue;
      const b = bands[bands.length - 1];
      if (b && b.line === x.line && b.last >= x.idx - 1 && r.left - b.right < 46) { b.right = Math.max(b.right, r.right); b.last = x.idx; continue; }
      bands.push({ line: x.line, left: r.left, right: r.right, last: x.idx, top: r.top, bottom: r.bottom });
    }
    for (const b of bands) {
      const sr = staffRect(b.line);
      const top = Math.min(b.top, sr ? sr.top : b.top) - 5, bot = Math.max(b.bottom, sr ? sr.bottom : b.bottom) + 5;
      const d = document.createElement('div');
      d.className = 'edmark';
      d.style.left = (b.left - vr.left + view.scrollLeft - 5) + 'px';
      d.style.width = (b.right - b.left + 10) + 'px';
      d.style.top = (top - vr.top + view.scrollTop) + 'px';
      d.style.height = (bot - top) + 'px';
      box.appendChild(d);
    }
  }
  // nel foglio degli accordi il cursore segna il punto dell'accordo (anche a metà di una nota)
  function chordX() {
    const ps = ed.els.filter(e => e.idx >= 0).map(e => ({ e, r: rectOf(e.els) })).filter(p => p.r);
    let k = -1;
    for (let i = 0; i < ps.length; i++) if (ps[i].e.t <= ed.chT) k = i;
    if (k < 0) return null;
    const a = ps[k], b = ps[k + 1];
    if (a.e.t === ed.chT) return { x: a.r.left - 4, line: a.e.line };
    const end = b && b.e.line === a.e.line ? b.r.left : a.r.right + 22;
    const tEnd = b ? b.e.t : K.total(ed.doc);
    const f = tEnd > a.e.t ? (ed.chT - a.e.t) / (tEnd - a.e.t) : 0;
    return { x: a.r.left + (end - a.r.left) * f - 2, line: a.e.line };
  }
  function placeCaret(mine) {
    const view = $('edView'), caret = $('edCaret');
    const vr = view.getBoundingClientRect();
    let x, line;
    caret.classList.toggle('ch', ed.sheet === 'edChords');
    const cx = ed.sheet === 'edChords' ? chordX() : null;
    if (cx) { x = cx.x; line = cx.line; }
    else if (mine.length) {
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
    // il cursore resta in vista (non mentre si scrive il testo: lì si guarda la partitura dall'inizio)
    const ct = top - vr.top, cb = bot - vr.top;
    if (ed.sheet !== 'edLyr' && (ct < 0 || cb > view.clientHeight)) view.scrollTop += (ct < 0 ? ct - 16 : cb - view.clientHeight + 16);
  }
  // la nota più vicina al punto toccato (la riga conta più della distanza in orizzontale)
  // il blocco di ogni riga della partitura (sigle sopra, pentagramma, sillabe sotto), in coordinate dello schermo
  function lineBoxes() {
    const box = $('edScore'), out = [];
    for (let l = 0; l < 400; l++) {
      const els = box.querySelectorAll('.abcjs-l' + l);
      if (!els.length) break;
      const r = rectOf(els), sr = staffRect(l);
      if (r) out.push({ line: l, top: r.top, bottom: r.bottom, st: sr ? sr.top : r.top, sb: sr ? sr.bottom : r.bottom });
    }
    return out;
  }
  // la riga del punto: quella il cui blocco lo contiene, se no la più vicina; se due blocchi si toccano (le sillabe
  // di una riga e le sigle della seguente), quella con il pentagramma più vicino. Con pref (la riga del trascinamento
  // in corso) le altre righe devono essere più vicine di 16 px: il dito che scivola un poco non salta alla riga accanto
  function lineAt(Y, pref) {
    let best = null, bd = Infinity;
    for (const b of lineBoxes()) {
      const out = Y < b.top ? b.top - Y : Y > b.bottom ? Y - b.bottom : 0;
      const staff = Y < b.st ? b.st - Y : Y > b.sb ? Y - b.sb : 0;
      const d = (out + (pref != null && b.line !== pref ? 16 : 0)) * 1000 + staff;
      if (d < bd) { bd = d; best = b.line; }
    }
    return best;
  }
  // la nota toccata: prima la riga (come la vede l'occhio: una sillaba o una sigla appartengono alla loro nota), poi
  // la nota più vicina in orizzontale su quella riga
  function noteAtPoint(X, Y, pref) {
    const pts = ed.els.filter(x => x.idx >= 0).map(x => ({ x, r: rectOf(x.els) })).filter(p => p.r);
    const line = lineAt(Y, pref);
    if (line != null && pts.some(p => p.x.line === line)) {
      let best = null, bd = Infinity;
      for (const p of pts) {
        if (p.x.line !== line) continue;
        const dd = Math.abs(X - (p.r.left + p.r.right) / 2);
        if (dd < bd) { bd = dd; best = p; }
      }
      return best;
    }
    let best = null, bd = Infinity;
    for (const p of pts) {
      const cx = (p.r.left + p.r.right) / 2, cy = (p.r.top + p.r.bottom) / 2;
      const sr = staffRect(p.x.line);
      const dy = sr ? Math.max(0, sr.top - 40 - Y, Y - sr.bottom - 50) : Math.abs(Y - cy);
      const dd = Math.abs(X - cx) + dy * 4;
      if (dd < bd) { bd = dd; best = p; }
    }
    return best;
  }
  function tapScore(e) {
    if (e.target.closest('button')) return;
    if (ed.skipClick) { ed.skipClick = false; return; }
    const best = noteAtPoint(e.clientX, e.clientY);
    if (!best) return;
    const i = best.x.idx;
    if (ed.sheet === 'edBars') { barsTap(best.x.t); return; }
    // al computer: Maiusc+clic prende il tratto, Ctrl/Cmd+clic aggiunge o toglie una nota
    if (e.shiftKey && !ed.sheet) {
      const a = ed.multi ? ed.mAnchor : ed.sel >= 0 ? ed.sel : i;
      ed.mAnchor = a; ed.mFocus = i;
      enterMulti(range(a, i), 'kbd');
      return;
    }
    if ((e.ctrlKey || e.metaKey) && !ed.sheet) {
      if (!ed.multi) { ed.mAnchor = ed.sel; enterMulti(ed.sel >= 0 ? [ed.sel] : [], 'kbd'); }
      toggleMulti(i);
      return;
    }
    // a sinistra della prima nota: il cursore va all'inizio
    if (!ed.multi && i === 0 && e.clientX < best.r.left - 4) { select(-1); return; }
    select(i);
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
    ed.center = Math.max(8, Math.min(50, ed.center));
    const lo = Math.round(ed.center - (n - 1) / 2), hi = lo + n - 1;
    const sh = (H - 2 * m) / (n - 1);
    return { W, H, m, n, lo, hi, sh, y: d => m + (hi - d) * sh, gx: Math.round(Math.min(W - 70, Math.max(150, W * 0.6))) };
  }
  function headSvg(g, x, d, alter, cls, scale) {
    let o = '';
    const y = g.y(d), ry = Math.min(g.sh * 0.88, 14) * (scale || 1), rx = ry * 1.34;
    const led = (l) => { o += '<line class="led ' + cls + '" x1="' + (x - rx - 6) + '" x2="' + (x + rx + 6) + '" y1="' + g.y(l) + '" y2="' + g.y(l) + '"/>'; };
    const L = K.clefLine(ed.doc);
    if (d < L) for (let l = L - 2; l >= d; l -= 2) { if (l <= g.hi) led(l); }
    if (d > L + 8) for (let l = L + 10; l <= d; l += 2) { if (l >= g.lo) led(l); }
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
    const L = K.clefLine(ed.doc);
    for (let d = g.lo; d <= g.hi; d++) {
      const y = g.y(d).toFixed(1);
      if (T.mod(d - L, 2) === 0) s += '<line class="' + (d >= L && d <= L + 8 ? 'sl' : 'll') + '" x1="40" x2="' + g.W + '" y1="' + y + '" y2="' + y + '"/>';
      const step = LET[T.mod(d, 7)], a = keyAlt(d);
      s += '<text class="nm' + (step === 'C' ? ' c' : '') + '" x="5" y="' + (g.y(d) + 4).toFixed(1) + '">' + T.NAMES_IT[step] + (a ? ACC[a] : '') + '</text>';
    }
    // le note prima del cursore (grigie) e quella dopo (chiara): si vede il salto che si sta scrivendo
    const ns = notes();
    let x = g.gx - 58;
    // con più note scelte: si vedono le ultime scelte, quelle che cambieranno altezza
    const back = ed.multi ? ed.multi.filter(i => ns[i].p != null).reverse() : null;
    for (let i = back ? back[0] : ed.sel, k = 0; i != null && i >= 0 && k < 4 && x > 56; i = back ? back[k + 1] : i - 1, k++) {
      const n = ns[i];
      if (n.p == null) s += '<rect class="rest" x="' + (x - 7) + '" y="' + (g.y(L + 4) - 5) + '" width="14" height="10" rx="2"/>';
      else { const d = K.dia(n.sp); if (d >= g.lo - 1 && d <= g.hi + 1) s += headSvg(g, x, Math.max(g.lo, Math.min(g.hi, d)), n.sp.alter, k === 0 ? 'prev0' : 'prev', 0.82); }
      x -= 48;
    }
    const nx = ed.multi ? null : ns[ed.sel + 1];
    if (nx && nx.p != null && g.gx + 64 < g.W - 20) { const d = K.dia(nx.sp); if (d >= g.lo && d <= g.hi) s += headSvg(g, g.gx + 64, d, nx.sp.alter, 'next', 0.82); }
    if (ed.pending) s += headSvg(g, g.gx, Math.max(g.lo, Math.min(g.hi, ed.pending.d)), ed.pending.alter, 'ghost', 1);
    svg.setAttribute('viewBox', '0 0 ' + g.W + ' ' + g.H);
    svg.innerHTML = s;
    const now = $('edNow');
    if (ed.pending) now.innerHTML = '<b>' + K.nameOf(spOf(ed.pending)) + '</b>';
    else if (ed.multi) now.innerHTML = '<span>' + (ed.multi.length ? 'Tocca il rigo: la nuova altezza per ' + plural(ed.multi.length, 'nota', 'note') : 'Tocca nella partitura le note da cambiare') + '</span>';
    else now.innerHTML = '<span>' + (ns.length ? 'Tocca il rigo per la nota seguente' : 'Tocca il rigo all\'altezza della prima nota') + '</span>';
    const st = K.starts(ed.doc);
    $('edWhere').textContent = ed.multi ? (ed.multi.length ? 'cambiano: ' + multiWhere() : '') : 'nuova nota: ' + K.posLabel(ed.doc, st[ed.sel + 1]);
  }
  // dove sono le note scelte: "batt. 12" o "batt. 12–14"
  function multiWhere() {
    const st = K.starts(ed.doc), bar = i => K.posLabel(ed.doc, st[i]).split(',')[0];
    const a = bar(ed.multi[0]), b = bar(ed.multi[ed.multi.length - 1]);
    return a === b ? a : a + '–' + b.replace(/^batt\.\s*/, '');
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
  // pallino «nuovo» su Seleziona (e poi su Battute…) finché il pannello delle battute non si è aperto una volta
  const SEENKEY = 'satb-battute-viste';
  function barsSeen() { try { return localStorage.getItem(SEENKEY) === '1'; } catch (x) { return true; } }
  function renderUi() {
    $('edBarsBtn').hidden = true;
    $('edBarsBtn').classList.toggle('nuovo', !barsSeen());
    $('edSel').classList.toggle('nuovo', !ed.multi && !barsSeen());
    if (ed.multi) { renderUiMulti(); return; }
    $('edSel').hidden = !notes().length;
    $('edSel').setAttribute('aria-pressed', 'false'); $('edSel').textContent = 'Seleziona';
    $('edOk').setAttribute('aria-label', 'Inserisci la nota');
    const n = selNote(), ns = notes();
    const shownD = ed.pending || !n ? ed.cur * (ed.dotNext && ed.cur > 1 ? 1.5 : 1) : n.d;
    const base = DOTTED.has(shownD) ? shownD / 1.5 : shownD;
    for (const b of document.querySelectorAll('#edDurs [data-d]')) b.setAttribute('aria-pressed', String(+b.dataset.d === base));
    $('edDot').setAttribute('aria-pressed', String(ed.pending || !n ? ed.dotNext : DOTTED.has(n.d)));
    $('edOk').disabled = !ed.pending;
    $('edRepl').hidden = !(ed.pending && n);
    if (ed.pending && n) $('edRepl').textContent = 'Sostituisci con ' + K.nameOf(spOf(ed.pending));
    $('edOct').hidden = !!ed.pending || !(n && n.p != null);
    $('edDel').disabled = !ed.pending && ed.sel < 0;
    $('edPrev').disabled = ed.sel < 0;
    $('edNext').disabled = ed.sel >= ns.length - 1;
    const alt = ed.pending ? ed.pending.alter : (n && n.p != null ? n.sp.alter : null);
    $('edFlat').setAttribute('aria-pressed', String(alt === -1));
    $('edNat').setAttribute('aria-pressed', String(alt === 0 && (ed.pending ? keyAlt(ed.pending.d) !== 0 : n && keyAlt(K.dia(n.sp)) !== 0)));
    $('edSharp').setAttribute('aria-pressed', String(alt === 1));
    $('edUndo').disabled = !ed.hist.length;
    $('edRedo').disabled = !ed.fut.length;
    // premuto anche per una nota sola disegnata in due pezzi legati: un tocco la divide
    $('edTie').setAttribute('aria-pressed', String(!!(n && (n.tie || (n.p != null && K.splitAt(ed.doc, ed.sel) != null)))));
    $('edTie').disabled = !(n && n.p != null);
    $('edChordBtn').disabled = !ns.length;
    $('edTitleTxt').textContent = ed.doc.title || 'Senza titolo';
    $('edMeta').textContent = T.keyName(ed.doc.key) + ' · ' + T.meterLabel(ed.doc.meter) + (ed.doc.pickup ? ' · levare ' + fmtLen(ed.doc.pickup) : '');
    const s = $('edStatus');
    if (n) s.textContent = K.posLabel(ed.doc, K.starts(ed.doc)[ed.sel]) + ' · ' + (n.p == null ? 'pausa' : K.nameOf(n.sp)) + ' ' + (DUR_NAME[n.d] || fmtLen(n.d)) + (n.ch ? ' · ' + n.ch : '');
    else s.textContent = ns.length ? 'Cursore all\'inizio' : 'Melodia vuota';
    $('edApply').disabled = !ns.some(x => x.p != null);
  }
  function renderUiMulti() {
    const ns = notes(), sel = ed.multi.map(i => ns[i]), N = sel.length, pend = ed.pending ? K.nameOf(spOf(ed.pending)) : null;
    const same = f => N && sel.every(x => f(x) === f(sel[0])) ? f(sel[0]) : undefined;
    const d = same(x => x.d), base = d == null ? null : DOTTED.has(d) ? d / 1.5 : d;
    for (const b of document.querySelectorAll('#edDurs [data-d]')) b.setAttribute('aria-pressed', String(+b.dataset.d === base));
    $('edDot').setAttribute('aria-pressed', String(N ? sel.every(x => DOTTED.has(x.d)) : ed.dotNext));
    $('edOk').disabled = !(pend && N);
    $('edOk').setAttribute('aria-label', 'Sostituisci le note scelte');
    $('edRepl').hidden = !(pend && N);
    if (pend && N) $('edRepl').textContent = 'Sostituisci ' + (N === 1 ? '' : N + ' note ') + 'con ' + pend;
    $('edOct').hidden = !!pend || !sel.some(x => x.p != null);
    $('edSel').hidden = false; $('edSel').setAttribute('aria-pressed', 'true'); $('edSel').textContent = 'Fine';
    $('edBarsBtn').hidden = !!pend;
    $('edDel').disabled = !ed.pending && !N;
    $('edPrev').disabled = false; $('edNext').disabled = false;
    const alt = ed.pending ? ed.pending.alter : same(x => x.p == null ? 'r' : x.sp.alter);
    $('edFlat').setAttribute('aria-pressed', String(alt === -1));
    $('edNat').setAttribute('aria-pressed', 'false');
    $('edSharp').setAttribute('aria-pressed', String(alt === 1));
    $('edUndo').disabled = !ed.hist.length;
    $('edRedo').disabled = !ed.fut.length;
    $('edTie').setAttribute('aria-pressed', 'false'); $('edTie').disabled = true;
    $('edChordBtn').disabled = !ns.length;
    $('edStatus').textContent = !N ? 'Tocca le note da cambiare, oppure:'
      : (N === 1 ? '1 nota scelta' : N + ' note scelte') + (pend ? ' → ' + pend : ' · ' + multiWhere());
    $('edApply').disabled = !ns.some(x => x.p != null);
  }
  function renderAll(selOnly) {
    if (!ed.open) return;
    if (selOnly) markSel(); else renderScore();
    renderPad(); renderUi();
    if (ed.sheet === 'edChords') chordUi();
    if (ed.sheet === 'edBars') barsUi();
    persist();
  }

  // ---------- accordi ----------
  // il punto dell'accordo (ed.chT, in sedicesimi) si sceglie a crome nella striscia della battuta,
  // oppure toccando una nota della partitura; la nota che suona in quel punto resta quella scelta
  function chSync() {
    const at = K.noteAt(ed.doc, ed.chT);
    if (at) ed.sel = at.i;
  }
  function chordUi() {
    const doc = ed.doc, b = K.barOf(doc, ed.chT), slots = K.chordSlots(doc, b);
    const at = K.noteAt(doc, ed.chT), n = at ? notes()[at.i] : null;
    $('edChWhere').textContent = K.posLabel(doc, ed.chT) + (n ? ' · ' + (n.p == null ? 'pausa' : K.nameOf(n.sp)) : '');
    chPlayLabel();
    const strip = $('edChStrip');
    strip.innerHTML = '';
    for (const sl of slots) {
      const bt = document.createElement('button');
      bt.type = 'button'; bt.className = 'chs' + (sl.group ? ' gs' : '');
      bt.disabled = !sl.ok;
      bt.setAttribute('aria-pressed', String(sl.t === ed.chT));
      const nn = sl.note >= 0 ? notes()[sl.note] : null;
      const mark = !nn ? '' : sl.onset ? (nn.p == null ? 'pausa' : K.nameOf(nn.sp)) : '·';
      bt.innerHTML = '<i></i><b></b><small></small>';
      bt.querySelector('i').textContent = sl.group ? sl.beat : '';
      bt.querySelector('b').textContent = sl.sym || '';
      bt.querySelector('small').textContent = mark;
      bt.setAttribute('aria-label', K.posLabel(doc, sl.t) + (sl.sym ? ', accordo ' + sl.sym : '') + (mark && mark !== '·' ? ', nota ' + mark : ''));
      bt.addEventListener('click', () => { ed.chT = sl.t; chSync(); renderAll(true); });
      strip.appendChild(bt);
    }
    const cur = K.chordAt(doc, ed.chT) || '', sounding = K.soundingAt(doc, ed.chT);
    for (const bb of $('edChGrid').querySelectorAll('button')) bb.setAttribute('aria-pressed', String(bb.dataset.sym === cur));
    $('edChNow').textContent = cur ? 'Accordo qui: ' + cur : sounding ? 'Qui continua ' + sounding + ': tocca un accordo per cambiarlo da questo punto' : 'Nessun accordo: toccane uno per metterlo qui';
    $('edChDel').disabled = !cur;
    $('edChPrev').disabled = b <= (doc.pickup > 0 ? 0 : 1);
    $('edChNext').disabled = b >= K.lastBar(doc);
    for (const bb of $('edChAdv').querySelectorAll('button')) bb.setAttribute('aria-pressed', String(bb.dataset.adv === ed.chAdv));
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
  function chBar(dir) {
    const doc = ed.doc, b = K.barOf(doc, ed.chT) + dir;
    if (b < (doc.pickup > 0 ? 0 : 1) || b > K.lastBar(doc)) return;
    ed.chT = K.barSpan(doc, b).s;
    chSync(); renderAll(true);
  }
  function setChord(sym) {
    const doc = ed.doc;
    if (ed.chT >= K.total(doc)) { toast('Prima scrivi la melodia fin qui.'); return; }
    if (sym) {
      const ch = T.parseChord(sym);
      if (!ch || ch.unknown) { toast('Non riconosco la sigla «' + sym + '».'); return; }
      const at = K.noteAt(doc, ed.chT), n = notes()[at.i];
      const v = voicing(sym), tones = [];
      if (n.p != null) tones.push([0, n.p]);
      if (v) tones.push([1, v.up[0]], [2, v.up[1]], [3, v.bass]);
      snd().blip(tones, 0.9);
    }
    edit(() => { K.setChordAt(doc, ed.chT, sym); });
    if (!sym || ed.chAdv === 'stay') return;
    // avanti: alla battuta dopo (un accordo per battuta) o al movimento dopo (più accordi nella battuta)
    let t = null;
    if (ed.chAdv === 'bar') t = K.barSpan(doc, K.barOf(doc, ed.chT) + 1).s;
    else {
      const b = K.barOf(doc, ed.chT), next = K.chordSlots(doc, b).find(x => x.t > ed.chT && x.group);
      t = next ? next.t : K.barSpan(doc, b + 1).s;
    }
    if (t != null && t < K.total(doc)) { ed.chT = t; chSync(); renderAll(true); }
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
      ta.addEventListener('focus', () => { ed.lyrK = k; });
      const info = () => {
        const sl = K.lyricSlots(ta.value), n = sl.length;
        let tx = n + (n === 1 ? ' sillaba' : ' sillabe') + ' per ' + nb + ' note';
        if (n && n === nb) tx += ': una per nota';
        else if (n && n < nb) tx += ': ' + (nb - n === 1 ? 'manca 1 sillaba' : 'mancano ' + (nb - n) + ' sillabe');
        else if (n > nb) { const x = sl.slice(nb).find(s => s.t); tx += ': ' + (n - nb === 1 ? 'avanza 1 sillaba' : 'avanzano ' + (n - nb) + ' sillabe') + (x ? ', da «' + x.t.replace(/\\-/g, '-') + '»' : ''); }
        head.innerHTML = '';
        const b = document.createElement('b'); b.textContent = 'Strofa ' + (k + 1);
        const sp = document.createElement('span'); sp.textContent = tx;
        head.append(b, ' ', sp);
      };
      info();
      let t = 0;
      ta.addEventListener('input', () => { ed.doc.lyrics[k] = ta.value; ed.dirty = true; info(); clearTimeout(t); t = setTimeout(() => { renderScore(); persist(); }, 350); });
      lab.append(head, ta);
      box.appendChild(lab);
    });
  }

  // «Dividi in sillabe»: le parole scritte normalmente (senza trattini) diventano A-mo-re; con la sinalefe la vocale
  // in fondo a una parola e quella all'inizio della seguente vanno sulla stessa nota (che_il). Si annulla con Annulla;
  // cambiando la casella della sinalefe subito dopo, la divisione si rifà nell'altro modo.
  function sylTap() {
    const before = ed.doc.lyrics.slice();
    const after = before.map(t => S.sillabe.testo(t, { sinalefe: $('edSylSin').checked }));
    if (after.every((t, k) => t === before[k])) {
      toast(before.some(t => t.trim()) ? 'Niente da dividere: le parole hanno già i trattini.' : 'Prima scrivi o incolla il testo, poi lo divido in sillabe.');
      return;
    }
    ed.hist.push(snap()); ed.fut = [];
    ed.doc.lyrics = after; ed.dirty = true;
    ed.lastDiv = { before, after: after.slice() };
    lyrUi(); renderScore(); renderUi(); persist();
    toast('Diviso in sillabe: controlla le parole dubbie (mi-o o mio) e il conto delle note.');
  }
  function sylSin() {
    ed.sin = $('edSylSin').checked; persist();
    const d = ed.lastDiv;
    if (!d || d.after.length !== ed.doc.lyrics.length || d.after.some((t, k) => t !== ed.doc.lyrics[k])) return;
    ed.doc.lyrics = d.before.map(t => S.sillabe.testo(t, { sinalefe: ed.sin }));
    d.after = ed.doc.lyrics.slice();
    lyrUi(); renderScore(); persist();
  }
  // i tasti - e _ sopra il testo (sul telefono sono scomodi da trovare): il segno entra dove c'è il cursore
  function lyrKey(ch) {
    const tas = $('edLyrList').querySelectorAll('textarea');
    const ta = tas[ed.lyrK] || tas[0];
    if (!ta) return;
    const a = ta.selectionStart, b = ta.selectionEnd;
    if (document.activeElement !== ta) ta.focus({ preventScroll: true });
    ta.setRangeText(ch, a, b, 'end');
    ta.dispatchEvent(new Event('input'));
  }

  // ---------- impostazioni ----------
  // tempi: valore "num/den" o "num/den:gruppi"; prima i più usati, poi gli irregolari della musica popolare dell'Est
  const METERS = [
    ['Più usati', ['4/4', '3/4', '7/8:2+2+3', '7/8:3+2+2', '5/4', '2/4', '6/8']],
    ['Irregolari (Balcani, Est Europa)', ['5/8:2+3', '5/8:3+2', '7/8:2+3+2', '8/8:3+3+2', '8/8:3+2+3', '9/8:2+2+2+3', '9/8:2+2+3+2', '9/8:3+2+2+2', '10/8:3+3+2+2', '10/8:2+2+3+3', '11/8:2+2+3+2+2', '11/8:3+2+2+2+2', '13/8:2+2+3+2+2+2']],
    ['Altri', ['9/8', '12/8', '3/8', '2/2', '3/2', '6/4', '7/4']],
  ];
  const meterVal = m => m.num + '/' + m.den + (m.groups && m.groups.length > 1 ? ':' + m.groups.join('+') : '');
  function meterOf(v) {
    const [nd, g] = v.split(':'), [num, den] = nd.split('/').map(Number);
    const m = { num, den };
    if (g) m.groups = g.split('+').map(Number);
    return m;
  }
  const meterName = v => { const m = meterOf(v); return T.meterLabel(m) + (m.num === 9 && m.den === 8 && !m.groups ? ' (3+3+3)' : ''); };
  function fillMeters(sel, cur) {
    sel.innerHTML = '';
    for (const [lab, list] of METERS) {
      const og = document.createElement('optgroup'); og.label = lab;
      for (const v of list) { const o = document.createElement('option'); o.value = v; o.textContent = meterName(v); og.appendChild(o); }
      sel.appendChild(og);
    }
    if (![...sel.options].some(o => o.value === cur)) { const o = document.createElement('option'); o.value = cur; o.textContent = meterName(cur); sel.appendChild(o); }
    sel.value = cur;
  }
  function fillKeys(sel, cur) {
    sel.innerHTML = '';
    const add = (key, label) => { const o = document.createElement('option'); o.value = JSON.stringify(key); o.textContent = label || T.keyName(key); sel.appendChild(o); };
    for (const mode of ['major', 'minor']) for (let f = -6; f <= 6; f++) add({ fifths: f, mode });
    if (cur.tonicPc != null) { add(cur, T.keyName(cur) + ' (modale, dal brano)'); sel.value = JSON.stringify(cur); } else sel.value = JSON.stringify({ fifths: cur.fifths, mode: cur.mode });
  }
  function fillClefs(sel, cur) {
    sel.innerHTML = '';
    for (const [v, c] of Object.entries(K.CLEFS)) { const o = document.createElement('option'); o.value = v; o.textContent = c.name; sel.appendChild(o); }
    sel.value = K.CLEFS[cur] ? cur : 'treble';
  }
  function fillPickup(sel, meter, cur) {
    const bl = meter.num * 16 / meter.den;
    sel.innerHTML = '';
    const add = (v, l) => { const o = document.createElement('option'); o.value = v; o.textContent = l; sel.appendChild(o); };
    add(0, 'Nessuna');
    const u = 16 / meter.den;
    for (let v = 2; v < bl; v += 2) add(v, Number.isInteger(v / u) ? (v / u) + '/' + meter.den : (v / 2) + '/8');
    if (cur && cur % 2) add(cur, cur + '/16');
    sel.value = String(cur || 0);
  }
  function keyOptions() { fillKeys($('edSetKey'), ed.doc.key); }
  function pickOptions() { fillPickup($('edSetPick'), ed.doc.meter, ed.doc.pickup); }
  function setUi() {
    $('edSetTitle').value = ed.doc.title || '';
    fillClefs($('edSetClef'), ed.doc.clef);
    keyOptions();
    fillMeters($('edSetMeter'), meterVal(ed.doc.meter));
    pickOptions();
    $('edSetTempo').value = ed.doc.tempo || 90;
    $('edSetFast').checked = ed.fast;
    $('edSetBar1').disabled = ed.sel < 0;
  }

  // ---------- foglio nuovo ----------
  function newUi() {
    const n = ed.newSt || (ed.newSt = { clef: 'treble', meter: '4/4', key: { fifths: 0, mode: 'major' }, pickup: 0 });
    for (const b of $('edNewClef').querySelectorAll('button')) b.setAttribute('aria-pressed', String(b.dataset.clef === n.clef));
    // la scorciatoia 7/8 resta accesa anche con un altro raggruppamento scelto dall'elenco
    for (const b of $('edNewMeter').querySelectorAll('button')) b.setAttribute('aria-pressed', String(b.dataset.m.split(':')[0] === n.meter.split(':')[0]));
    fillMeters($('edNewMeterAll'), n.meter);
    fillKeys($('edNewKey'), n.key);
    fillPickup($('edNewPick'), meterOf(n.meter), n.pickup);
  }
  function openNew() {
    ed.newSt = null;
    $('edNewTitle').value = '';
    $('edNewTempo').value = 90;
    openSheet('edNew');
  }
  function startNew() {
    const n = ed.newSt, d = K.emptyDoc();
    d.title = $('edNewTitle').value.trim() || 'Nuova melodia';
    d.clef = n.clef; d.key = n.key; d.meter = meterOf(n.meter);
    d.pickup = +$('edNewPick').value || 0;
    d.tempo = Math.max(30, Math.min(240, +$('edNewTempo').value || 90));
    const had = notes().length;
    ed.newSheet = true;
    edit(() => { ed.doc = d; ed.sel = -1; ed.pending = null; });
    ed.center = midLine(); ed.lastD = midLine(); ed.chT = 0;
    closeSheet();
    renderAll();
    if (had) toast('Foglio nuovo. «Annulla» riporta la melodia di prima.');
  }

  // tasto Indietro di Android: chiude prima il foglio aperto, poi l'editor, invece di lasciare la pagina
  function closer(fn) {
    if (typeof CloseWatcher !== 'function') return null;
    try { const w = new CloseWatcher(); w.onclose = fn; return w; } catch (e) { return null; }
  }
  function unwatch(k) { const w = ed[k]; ed[k] = null; if (w) w.destroy(); }

  // ---------- fogli (accordi, testo, impostazioni, foglio nuovo) ----------
  const SHEETS = ['edChords', 'edLyr', 'edSet', 'edNew', 'edBars'];
  function openSheet(id) {
    if (ed.multi) { const a = ed.multi; dropMulti(); if (a.length) ed.sel = a[0]; }
    for (const s of SHEETS) $(s).hidden = s !== id;
    if (!ed.cwSheet) ed.cwSheet = closer(() => { ed.cwSheet = null; if (ed.sheet) closeSheet(); });
    ed.sheet = id;
    $('ed').classList.add('sheet-open');
    if (id === 'edChords') {
      // senza accordi (melodia appena scritta) si comincia dalla prima battuta, altrimenti dalla nota scelta
      if (!K.chordList(ed.doc).length || ed.sel < 0) ed.sel = notes().length ? 0 : -1;
      ed.chT = ed.sel >= 0 ? K.starts(ed.doc)[ed.sel] : 0;
      buildPalette(); chordUi(); renderAll(true);
    }
    if (id === 'edNew') newUi();
    if (id === 'edLyr') { ed.hist.push(snap()); ed.fut = []; if (!ed.doc.lyrics.length) ed.doc.lyrics = ['']; ed.lyrK = 0; $('edSylSin').checked = ed.sin !== false; lyrUi(); renderUi(); $('edView').scrollTop = 0; }
    if (id === 'edSet') setUi();
    if (id === 'edBars') { barsUi(); renderAll(true); }
  }
  function closeSheet() {
    if (ed.sheet === 'edLyr') {
      while (ed.doc.lyrics.length > 1 && !ed.doc.lyrics[ed.doc.lyrics.length - 1].trim()) ed.doc.lyrics.pop();
      renderScore(); persist();
    }
    for (const s of SHEETS) $(s).hidden = true;
    ed.sheet = null;
    unwatch('cwSheet');
    $('ed').classList.remove('sheet-open');
    renderPad(); markSel();
  }

  // ---------- battute: per numero, copia, taglia, incolla ----------
  // Un tratto di battute si sceglie per numero (o toccando la partitura: la prima battuta, poi l'ultima), che è più
  // preciso del dito. Gli appunti restano salvati anche chiudendo l'editor: si incollano anche in un altro brano.
  // Incollare scrive sopra, dall'inizio della battuta scelta: se lì ci sono note, prima lo si dice.
  const CLIPKEY = 'satb-editor-appunti';
  function clipGet() {
    if (ed.clip === undefined) { try { ed.clip = JSON.parse(localStorage.getItem(CLIPKEY)) || null; } catch (e) { ed.clip = null; } }
    return ed.clip;
  }
  function clipSet(c) { ed.clip = c; try { localStorage.setItem(CLIPKEY, JSON.stringify(c)); } catch (e) { /* solo in memoria */ } }
  const firstBar = () => (ed.doc.pickup > 0 ? 0 : 1);
  const barsTxt = (a, b) => a === b ? 'battuta ' + a : 'battute ' + a + '–' + b;
  const notesTxt = n => n === 1 ? '1 nota' : n + ' note';
  // battute dove suona almeno una nota
  function fullBars() {
    const d = ed.doc, st = K.starts(d), out = new Set();
    d.notes.forEach((n, i) => { if (n.p != null) for (let b = K.barOf(d, st[i]); b <= K.barOf(d, st[i] + n.d - 1); b++) out.add(b); });
    return out;
  }
  function barsOpen(a, b, focus) {
    const last = K.lastBar(ed.doc), f = firstBar();
    if (a == null) { const t = ed.sel >= 0 ? K.starts(ed.doc)[ed.sel] : 0; a = b = K.barOf(ed.doc, t); }
    a = Math.max(f, Math.min(last, a)); b = Math.max(a, Math.min(last, b == null ? a : b));
    ed.bars = { a, b, to: null, focus: focus || 'a', ch: null, ly: false, scroll: true };
    try { localStorage.setItem(SEENKEY, '1'); } catch (x) { /* niente pallino da togliere */ }
    $('edSel').classList.remove('nuovo'); $('edBarsBtn').classList.remove('nuovo');
    $('edToast').classList.remove('show');
    openSheet('edBars');
  }
  // dove incollare se non lo si è scelto: le prime battute vuote dove gli appunti stanno interi, se no dopo il tratto
  function barsDefaultTo(c) {
    const full = fullBars(), last = K.lastBar(ed.doc), B = ed.bars, n = Math.max(1, c.b2 - c.b1 + 1);
    for (let b = firstBar(); b <= last; b++) {
      let ok = true;
      for (let k = 0; k < n && ok; k++) if (full.has(b + k) || (b + k >= B.a && b + k <= B.b)) ok = false;
      if (ok) return b;
    }
    return Math.min(last + 1, B.b + 1);
  }
  function fillBars(sel, lo, hi, val, full) {
    const last = K.lastBar(ed.doc);
    sel.innerHTML = '';
    for (let b = lo; b <= hi; b++) {
      const o = document.createElement('option');
      o.value = String(b);
      o.textContent = (b === 0 ? '0 (levare)' : String(b)) + (b > last ? ' · dopo la fine' : full.has(b) ? '' : ' · vuota');
      sel.appendChild(o);
    }
    sel.value = String(val);
  }
  function barsUi() {
    const B = ed.bars, d = ed.doc;
    if (!B) return;
    const last = K.lastBar(d), f = firstBar(), full = fullBars();
    B.a = Math.max(f, Math.min(last, B.a)); B.b = Math.max(B.a, Math.min(last, B.b));
    fillBars($('edBarsA'), f, last, B.a, full);
    fillBars($('edBarsB'), f, last, B.b, full);
    const sp = K.barsSpan(d, B.a, B.b), st = K.starts(d), end = K.total(d);
    // note che suonano nel tratto (anche il pezzo di una nota legata da prima): quelle che si copiano
    const nn = d.notes.filter((n, i) => n.p != null && st[i] < sp.e && st[i] + n.d > sp.a).length;
    $('edBarsWhat').textContent = (B.a === B.b ? 'Batt. ' + B.a : 'Batt. ' + B.a + '–' + B.b + ' (' + (B.b - B.a + 1) + ' battute)') + ': ' + (nn ? notesTxt(nn) : 'solo pause') + '.';
    $('edBarsHint').textContent = B.focus === 'to' ? 'Tocca nella partitura la battuta da cui incollare.'
      : B.focus === 'b' ? 'Tocca nella partitura l\'ultima battuta.' : 'Tocca nella partitura la prima battuta, poi l\'ultima.';
    $('edBarsCopy').disabled = $('edBarsCut').disabled = sp.a >= end;
    $('edBarsCut').disabled = sp.a >= end || !nn;
    $('edBarsDel').disabled = sp.a >= end;
    $('edBarsPick').disabled = !d.notes.some((n, i) => st[i] >= sp.a && st[i] < sp.e);
    const c = clipGet();
    $('edBarsPasteBox').hidden = !c;
    for (const [id, k] of [['edBarsA', 'a'], ['edBarsB', 'b'], ['edBarsTo', 'to']]) $(id).classList.toggle('on', B.focus === k);
    if (!c) { $('edBarsClipTxt').textContent = 'Gli appunti sono vuoti: copia o taglia delle battute, poi scegli dove incollarle.'; return; }
    const hasLy = (c.lyr || []).some(v => v.some(x => x !== '*' && x !== '_'));
    $('edBarsClipTxt').textContent = 'Negli appunti: ' + barsTxt(c.b1, c.b2) + (c.title && c.title !== d.title ? ' di «' + c.title + '»' : '') + ' · '
      + (c.count ? notesTxt(c.count) : 'solo pause') + (c.chords.length ? ', accordi' : '') + (hasLy ? (c.chords.length ? ' e testo' : ', testo') : '') + '.';
    if (B.to == null) B.to = barsDefaultTo(c);
    B.to = Math.max(f, Math.min(last + 1, B.to));
    fillBars($('edBarsTo'), f, last + 1, B.to, full);
    const info = K.pasteInfo(d, c, B.to);
    const ch = B.ch == null ? c.chords.length > 0 && info.chords === 0 : B.ch && c.chords.length > 0;
    const ly = B.ly && hasLy;
    $('edBarsCh').checked = ch; $('edBarsCh').disabled = !c.chords.length;
    $('edBarsLy').checked = ly; $('edBarsLy').disabled = !hasLy;
    const where = 'Nell' + (info.last > B.to ? 'e battute ' + B.to + '–' + info.last : 'a battuta ' + B.to);
    const msg = [];
    if (info.notes) {
      msg.push('⚠ ' + where + ' ci ' + (info.notes === 1 ? 'è già una nota' : 'sono già ' + info.notes + ' note') + (info.notes === 1 ? ': incollando la sostituisci' : ': incollando le sostituisci')
        + (ch && info.chords ? ', con ' + (info.chords === 1 ? 'il suo accordo' : 'i loro accordi') : '') + (ly && info.syl ? ' e ' + (info.syl === 1 ? 'la sillaba' : 'le ' + info.syl + ' sillabe') + ' del testo' : '') + '. Annulla le rimette.');
    } else if (ch && info.chords) msg.push(where + (info.chords === 1 ? ' l\'accordo che c\'è sarà sostituito' : ' gli accordi che ci sono saranno sostituiti') + ' da quelli copiati.');
    else if (ly && info.syl) msg.push(where + ' le sillabe che ci sono saranno sostituite da quelle copiate.');
    if (info.ext) msg.push('La melodia si allunga fino alla battuta ' + info.last + '.');
    const w = $('edBarsWarn');
    w.hidden = !msg.length; w.textContent = msg.join(' ');
    w.classList.toggle('soft', !info.notes);
    const pb = $('edBarsPaste');
    pb.textContent = info.notes ? 'Sostituisci e incolla' : 'Incolla';
    pb.classList.toggle('danger', !!info.notes);
    pb.classList.toggle('primary', !info.notes);
  }
  // le battute scelte (blu) e dove si incollerebbe (arancio): una fascia per riga, da stanghetta a stanghetta
  function markBars() {
    const B = ed.bars;
    if (!B) return;
    const box = $('edMarks'), view = $('edView'), vr = view.getBoundingClientRect();
    const band = (a, e, cls) => {
      const per = new Map();
      for (const x of ed.els) {
        if (x.idx < 0 || x.t < a || x.t >= e) continue;
        const r = rectOf(x.els.flatMap(g => g.querySelectorAll ? [...g.querySelectorAll('path')] : [])) || rectOf(x.els);
        if (!r) continue;
        const o = per.get(x.line);
        per.set(x.line, o ? { left: Math.min(o.left, r.left), right: Math.max(o.right, r.right) } : { left: r.left, right: r.right });
      }
      let first = null;
      for (const [line, o] of per) {
        const sr = staffRect(line);
        if (!sr) continue;
        // fino alle stanghette accanto
        const bars = [...$('edScore').querySelectorAll('.abcjs-bar.abcjs-l' + line)].map(el => el.getBoundingClientRect()).filter(q => q.width || q.height);
        const lb = bars.filter(q => q.right <= o.left + 1).map(q => q.right), rb = bars.filter(q => q.left >= o.right - 1).map(q => q.left);
        const left = lb.length ? Math.max(...lb) + 2 : o.left - 6, right = rb.length ? Math.min(...rb) - 2 : o.right + 6;
        const dv = document.createElement('div');
        dv.className = 'edmark' + (cls ? ' ' + cls : '');
        dv.style.left = (left - vr.left + view.scrollLeft) + 'px';
        dv.style.width = Math.max(10, right - left) + 'px';
        dv.style.top = (sr.top - 8 - vr.top + view.scrollTop) + 'px';
        dv.style.height = (sr.bottom - sr.top + 16) + 'px';
        box.appendChild(dv);
        if (!first) first = dv;
      }
      return first;
    };
    const sp = K.barsSpan(ed.doc, B.a, B.b);
    const src = band(sp.a, sp.e, '');
    const c = clipGet();
    let dst = null;
    if (c && B.to == null) B.to = barsDefaultTo(c);
    if (c && B.to != null) { const a = K.barSpan(ed.doc, B.to).s; dst = band(a, a + c.len, 'dest'); }
    // la fascia del campo che si sta scegliendo resta in vista
    if (B.scroll) {
      B.scroll = false;
      const el = B.focus === 'to' ? dst : src;
      if (el) { const top = parseFloat(el.style.top), h = parseFloat(el.style.height); if (top < view.scrollTop + 4 || top + h > view.scrollTop + view.clientHeight - 4) view.scrollTop = Math.max(0, top - 30); }
    }
  }
  function barsTap(t) {
    const B = ed.bars, b = K.barOf(ed.doc, t);
    if (!B) return;
    if (B.focus === 'to') B.to = b;
    else if (B.focus === 'a') { B.a = b; B.b = b; B.focus = 'b'; }
    else { if (b < B.a) { B.b = B.a; B.a = b; } else B.b = b; B.focus = 'a'; }
    barsUi(); markSel();
  }
  function barsCopy(cut) {
    const B = ed.bars, c = K.copyBars(ed.doc, B.a, B.b);
    if (!c) { toast('Queste battute sono dopo la fine della melodia.'); return; }
    clipSet(c);
    B.to = null; B.ch = null; B.focus = 'to'; B.scroll = true;
    const what = barsTxt(B.a, B.b) + ' (' + (c.count ? notesTxt(c.count) : 'solo pause') + ')';
    if (cut) { edit(() => { const e = K.barsSpan(ed.doc, B.a, B.b).e; K.clearBars(ed.doc, B.a, B.b); barsCursor(e); }); toast('Tagliate le ' + what.replace(/^battuta /, 'battuta ') + ': al loro posto ci sono pause. Ora scegli dove incollarle.'); }
    else { renderAll(true); toast('Copiate le ' + what + '. Ora scegli la battuta da cui incollarle.'); }
    pasteInView();
  }
  // dopo un cambio per battute le note non sono più quelle di prima: il cursore va sull'ultima nota che comincia prima
  // del punto t e le note scelte (in Seleziona) si lasciano
  function barsCursor(t) {
    const st = K.starts(ed.doc);
    let i = -1;
    for (let k = 0; k < st.length && st[k] < t; k++) i = k;
    ed.sel = i;
    if (ed.multi) { ed.multi = []; ed.mAnchor = ed.mFocus = Math.max(0, i); }
  }
  // sugli schermi bassi il pulsante per incollare (e l'avviso sopra) entra in vista nel pannello
  function pasteInView() {
    const b = $('edBarsPaste');
    if (b && !$('edBarsPasteBox').hidden && b.scrollIntoView) b.scrollIntoView({ block: 'nearest' });
  }
  function barsPaste() {
    const B = ed.bars, c = clipGet();
    if (!B || !c || B.to == null) return;
    const ch = $('edBarsCh').checked, ly = $('edBarsLy').checked, to = B.to;
    let r = null;
    edit(() => { r = K.pasteBars(ed.doc, c, to, { chords: ch, lyrics: ly }); barsCursor(r.e); });
    const lastB = K.barOf(ed.doc, r.e - 1);
    B.a = to; B.b = Math.max(to, Math.min(lastB, K.lastBar(ed.doc))); B.focus = 'a'; B.to = null; B.scroll = true;
    renderAll(true);
    toast('Incollate nelle ' + barsTxt(to, lastB) + (r.lost ? '; ' + r.lost + (r.lost === 1 ? ' sillaba non stava' : ' sillabe non stavano') + ' più sulle note ed è stata tolta' : '') + '. Annulla le toglie.');
  }
  // elimina le battute scelte: la musica dopo torna indietro (Annulla le rimette)
  function barsDelete() {
    const B = ed.bars;
    if (!B) return;
    const a = B.a, b = B.b;
    if (K.barsSpan(ed.doc, a, b).a >= K.total(ed.doc)) { toast('Queste battute sono dopo la fine della melodia.'); return; }
    let r = null;
    edit(() => { r = K.deleteBars(ed.doc, a, b); barsCursor(r.a); });
    const f = firstBar(), last = K.lastBar(ed.doc);
    B.a = B.b = Math.max(f, Math.min(a, last)); B.focus = 'a'; B.to = null; B.scroll = true;
    renderAll(true);
    const lost = [r.notes ? notesTxt(r.notes) : 'solo pause'];
    if (r.chords) lost.push(r.chords === 1 ? '1 accordo' : r.chords + ' accordi');
    if (r.syl) lost.push(r.syl === 1 ? '1 sillaba' : r.syl + ' sillabe');
    const n = b - a + 1, rest = r.after ? (a === 0 ? ': il brano ora comincia con una battuta intera' : ': la musica dopo è tornata indietro di ' + (n === 1 ? 'una battuta' : n + ' battute')) : '';
    toast((a === b ? 'Eliminata la battuta ' + a : 'Eliminate le battute ' + a + '–' + b) + ' (' + lost.join(', ') + ')' + rest + '. Annulla ' + (a === b ? 'la rimette.' : 'le rimette.'));
  }
  function barsPick() {
    const B = ed.bars, sp = K.barsSpan(ed.doc, B.a, B.b), st = K.starts(ed.doc);
    const list = notes().map((n, i) => i).filter(i => st[i] >= sp.a && st[i] < sp.e);
    if (!list.length) return;
    closeSheet();
    ed.mAnchor = list[0]; ed.mFocus = list[list.length - 1];
    enterMulti(list, 'kbd');
    toast(notesTxt(list.length).replace('nota', 'nota scelta').replace('note', 'note scelte') + ' (' + barsTxt(B.a, B.b) + '): ora puoi cambiarle tutte insieme.');
  }
  // dalle note scelte (o dalla nota scelta): le battute che le contengono
  function barsFromSel() {
    const st = K.starts(ed.doc), list = ed.multi && ed.multi.length ? ed.multi : ed.sel >= 0 ? [ed.sel] : [];
    if (!list.length) return [null, null];
    const i = list[0], j = list[list.length - 1];
    return [K.barOf(ed.doc, st[i]), K.barOf(ed.doc, st[j] + Math.max(1, notes()[j].d) - 1)];
  }

  // ---------- ascolto ----------
  function stopPlay() {
    if (synth) synth.stop();
    cancelAnimationFrame(ed.playRaf);
    for (const e of $('edScore').querySelectorAll('.ed-play')) e.classList.remove('ed-play');
    playBtn(false);
  }
  const PLAY_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4.5v15l12-7.5z" fill="currentColor"/></svg>';
  const PAUSE_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6.5 4.5h4v15h-4zM13.5 4.5h4v15h-4z" fill="currentColor"/></svg>';
  function playBtn(on) {
    $('edPlay').setAttribute('aria-pressed', String(on));
    $('edPlayTxt').textContent = on ? 'Ferma' : 'Ascolta';
    const b = $('edChPlay');
    b.setAttribute('aria-pressed', String(on));
    b.innerHTML = (on ? PAUSE_SVG : PLAY_SVG) + '<span>' + (on ? 'Pausa' : 'Ascolta') + '</span>';
    chPlayLabel();
  }
  function chPlayLabel() {
    const b = $('edChPlay');
    if (b.getAttribute('aria-pressed') === 'true') { b.setAttribute('aria-label', 'Pausa'); b.title = 'Pausa'; return; }
    if (!ed.doc) return;
    const t = 'Ascolta melodia e accordi dalla battuta ' + K.barOf(ed.doc, ed.chT || 0);
    b.setAttribute('aria-label', t); b.title = t;
  }
  // foglio degli accordi: ascolto dalla battuta scelta; in pausa il foglio va alla battuta in cui ci si è fermati,
  // così si corregge l'accordo e si riascolta da lì
  function chPlay() {
    const s = snd();
    s.unlock();
    if (s.playing) {
      const p = s.position(), end = K.total(ed.doc);
      stopPlay();
      if (p != null && ed.sheet === 'edChords' && end > 0) {
        ed.chT = K.barSpan(ed.doc, K.barOf(ed.doc, Math.min(Math.max(0, p), end - 0.01))).s;
        chSync(); chordUi(); renderAll(true);
      }
      return;
    }
    play(K.barSpan(ed.doc, K.barOf(ed.doc, ed.chT)).s);
  }
  function play(fromT) {
    const s = snd();
    if (s.playing) { stopPlay(); return; }
    const ns = notes();
    if (!ns.some(n => n.p != null)) return;
    const st = K.starts(ed.doc);
    const from = fromT != null ? fromT : ed.multi && ed.multi.length ? st[ed.multi[0]] : ed.sel >= 0 && ed.sel < ns.length - 1 ? st[ed.sel] : 0;
    const mel = [], acc = [[], [], []];
    ns.forEach((n, i) => {
      if (n.p == null) return;
      const prev = mel[mel.length - 1], pn = ns[i - 1];
      if (prev && pn && pn.tie && pn.p === n.p && prev.start + prev.dur === st[i]) { prev.dur += n.d; return; }
      mel.push({ start: st[i], dur: n.d, midi: n.p });
    });
    const end = K.total(ed.doc);
    const chs = K.chordList(ed.doc);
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
    if (!ed.doc.clef) ed.doc.clef = 'treble';
    ed.pending = null;
  }
  function open(o) {
    init();
    ed.opts = o || {};
    ed.newSheet = false; // foglio nuovo o melodia ripresa: un brano diverso da quello della pagina
    const saved = load();
    if (saved) { ed.cur = saved.cur || 4; ed.fast = !!saved.fast; ed.chAdv = saved.chAdv || (saved.chAuto === false ? 'stay' : 'bar'); ed.sin = saved.sin !== false; }
    $('edResume').hidden = true;
    ed.saved = null;
    // un foglio salvato vuoto non copre la melodia della pagina: succede quando la pagina non si leggeva
    // (per esempio un ABC a più voci prima della correzione del lettore) e l'editor aveva salvato un foglio vuoto
    const stale = saved && saved.doc && !(saved.doc.notes && saved.doc.notes.some(x => x.p != null)) && ed.opts.doc && ed.opts.doc.notes.some(x => x.p != null);
    if (saved && saved.doc && saved.from === ed.opts.from && !stale) {
      adopt(saved); ed.from = saved.from; ed.dirty = !!saved.dirty; ed.center = saved.center || midLine();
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
    dropMulti();
    ed.open = true;
    if (!ed.cw) ed.cw = closer(() => { ed.cw = null; if (ed.open) close(); });
    $('ed').hidden = false;
    document.documentElement.classList.add('edopen');
    fitViewport();
    // sheet: si apre subito su un foglio (il testo, dal pulsante «Testo» della pagina)
    requestAnimationFrame(() => {
      renderAll();
      if (ed.opts.fresh) openNew();
      else if (ed.opts.select && ed.opts.select.length) preselect(ed.opts.select, ed.opts.hint);
      else if (ed.opts.sheet && SHEETS.includes(ed.opts.sheet) && notes().length) {
        openSheet(ed.opts.sheet);
        const ta = $('edLyrList').querySelector('textarea');
        if (ta && ed.opts.sheet === 'edLyr' && !matchMedia('(pointer: coarse)').matches) ta.focus();
      }
    });
  }
  // apertura con alcune note già scelte (per esempio quelle forse scritte nell'ottava sbagliata):
  // spans [[inizio, fine], ...] in sedicesimi dall'inizio del brano
  function preselect(spans, hint) {
    const st0 = K.starts(ed.doc), ns = notes();
    const list = ns.map((n, i) => i).filter(i => ns[i].p != null && spans.some(([a, b]) => st0[i] >= a && st0[i] < b));
    if (!list.length) return;
    ed.mAnchor = list[0]; ed.mFocus = list[list.length - 1];
    enterMulti(list, 'kbd');
    const el = $('edView').querySelector('.ed-sel');
    if (el && el.scrollIntoView) el.scrollIntoView({ block: 'nearest' });
    if (hint) toast(hint);
  }
  function close() {
    stopPlay();
    if (ed.sheet) closeSheet();
    dropMulti();
    unwatch('cw');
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
    const from = ed.opts && ed.opts.onApply ? ed.opts.onApply(abc, ed.doc, { nuovo: ed.newSheet }) : null;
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
    // dal foglio del testo si torna subito alla pagina con il testo nuovo
    on('edLyrGo', () => { closeSheet(); apply(); });
    on('edTitle', () => openSheet('edSet'));
    on('edPlay', () => { snd().unlock(); play(); });
    on('edChPlay', chPlay);
    on('edChordBtn', () => openSheet('edChords'));
    on('edLyrBtn', () => openSheet('edLyr'));
    on('edSyl', sylTap);
    $('edSylSin').addEventListener('change', sylSin);
    for (const [id, ch] of [['edKeyHy', '-'], ['edKeyUs', '_']]) {
      const b = $(id);
      // il tocco non toglie il cursore (né la tastiera) dalla casella del testo
      b.addEventListener('pointerdown', e => e.preventDefault());
      b.addEventListener('mousedown', e => e.preventDefault());
      b.addEventListener('click', () => lyrKey(ch));
    }
    on('edTie', tieTap);
    on('edUndo', undo); on('edRedo', redo);
    on('edPrev', () => move(-1)); on('edNext', () => move(1));
    on('edUp', () => stepTap(1)); on('edDown', () => stepTap(-1));
    on('edOctUp', () => octTap(1)); on('edOctDn', () => octTap(-1));
    on('edBarsBtn', () => { const [a, b] = barsFromSel(); barsOpen(a, b); });
    on('edBarsClose', closeSheet);
    on('edBarsCopy', () => barsCopy(false)); on('edBarsCut', () => barsCopy(true));
    on('edBarsPick', barsPick); on('edBarsPaste', barsPaste); on('edBarsDel', barsDelete);
    // scegliere un numero: quel campo diventa quello che si sceglie anche toccando la partitura
    const barsFocus = k => { if (!ed.bars) return; ed.bars.focus = k; for (const [id, x] of [['edBarsA', 'a'], ['edBarsB', 'b'], ['edBarsTo', 'to']]) $(id).classList.toggle('on', x === k); };
    for (const [id, k] of [['edBarsA', 'a'], ['edBarsB', 'b'], ['edBarsTo', 'to']]) {
      $(id).addEventListener('focus', () => barsFocus(k));
      $(id).addEventListener('change', () => {
        const B = ed.bars, v = +$(id).value;
        if (!B) return;
        if (k === 'a') { B.a = v; if (B.b < v) B.b = v; B.focus = 'b'; }
        else if (k === 'b') { B.b = v; if (B.a > v) B.a = v; }
        else B.to = v;
        if (k !== 'a') B.focus = k;
        B.scroll = true; barsUi(); markSel();
        if (k === 'to') pasteInView();
      });
    }
    $('edBarsCh').addEventListener('change', () => { if (ed.bars) { ed.bars.ch = $('edBarsCh').checked; barsUi(); } });
    $('edBarsLy').addEventListener('change', () => { if (ed.bars) { ed.bars.ly = $('edBarsLy').checked; barsUi(); } });
    on('edFlat', () => accTap(-1)); on('edNat', () => accTap(0)); on('edSharp', () => accTap(1));
    on('edDel', delTap);
    on('edDot', dotTap); on('edRest', restTap); on('edOk', () => commit(ed.cur));
    on('edRepl', replaceTap);
    on('edSel', selTap);
    on('edHi', () => { ed.center += 3; renderPad(); });
    on('edLo', () => { ed.center -= 3; renderPad(); });
    for (const b of document.querySelectorAll('#edDurs [data-d]')) b.addEventListener('click', () => { snd().unlock(); durTap(+b.dataset.d); });
    on('edTailLong', () => tailFix('long')); on('edTailRest', () => tailFix('rest'));
    on('edResumeYes', () => { if (!ed.saved) return; ed.newSheet = true; edit(() => { adopt(ed.saved); }); autoCenter(); $('edResume').hidden = true; renderAll(); });
    on('edResumeNo', () => { $('edResume').hidden = true; });
    // fogli
    for (const id of ['edChClose', 'edLyrClose', 'edSetClose', 'edNewCancel']) on(id, closeSheet);
    on('edChPrev', () => chBar(-1));
    on('edChNext', () => chBar(1));
    on('edChDel', () => setChord(null));
    const useTxt = () => { const v = $('edChTxt').value.trim(); if (v) { setChord(v); $('edChTxt').value = ''; } };
    on('edChUse', useTxt);
    $('edChTxt').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); useTxt(); } });
    for (const b of $('edChAdv').querySelectorAll('button')) b.addEventListener('click', () => { ed.chAdv = b.dataset.adv; chordUi(); persist(); });
    on('edLyrAdd', () => { ed.doc.lyrics.push(''); lyrUi(); const tas = $('edLyrList').querySelectorAll('textarea'); tas[tas.length - 1].focus(); });
    // impostazioni
    $('edSetTitle').addEventListener('change', e => edit(() => { ed.doc.title = e.target.value.trim() || 'Senza titolo'; }));
    $('edSetKey').addEventListener('change', e => { const k = JSON.parse(e.target.value); edit(() => K.setKey(ed.doc, k)); buildPalette(); });
    $('edSetClef').addEventListener('change', e => { edit(() => { ed.doc.clef = e.target.value; }); autoCenter(); renderPad(); });
    $('edSetMeter').addEventListener('change', e => {
      const m = meterOf(e.target.value);
      edit(() => { ed.doc.meter = m; if (ed.doc.pickup >= K.barLen(ed.doc)) ed.doc.pickup = 0; });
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
    on('edSetNew', openNew);
    // foglio nuovo: chiave, tempo (scorciatoie e elenco completo), tonalità, levare
    for (const b of $('edNewClef').querySelectorAll('button')) b.addEventListener('click', () => { ed.newSt.clef = b.dataset.clef; newUi(); });
    const newMeter = v => { ed.newSt.meter = v; if (ed.newSt.pickup >= K.barLen({ meter: meterOf(v) })) ed.newSt.pickup = 0; newUi(); };
    for (const b of $('edNewMeter').querySelectorAll('button')) b.addEventListener('click', () => { if (b.dataset.m.split(':')[0] !== ed.newSt.meter.split(':')[0]) newMeter(b.dataset.m); });
    $('edNewMeterAll').addEventListener('change', e => newMeter(e.target.value));
    $('edNewKey').addEventListener('change', e => { ed.newSt.key = JSON.parse(e.target.value); });
    $('edNewPick').addEventListener('change', e => { ed.newSt.pickup = +e.target.value; });
    on('edNewGo', startNew);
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
    // tenere premuta una nota: selezione di più note (niente menu del sistema, niente scorrimento mentre si trascina)
    const view = $('edView');
    view.addEventListener('pointerdown', viewDown);
    view.addEventListener('pointermove', viewMove);
    view.addEventListener('pointerup', endPress);
    view.addEventListener('pointercancel', endPress);
    view.addEventListener('contextmenu', e => { if (lp || ed.skipClick) e.preventDefault(); });
    view.addEventListener('touchmove', e => { if (lp && lp.active) e.preventDefault(); }, { passive: false });
    // tastiera del computer
    document.addEventListener('keydown', e => {
      if (!ed.open) return;
      if (e.key === 'Escape') { e.preventDefault(); if (ed.sheet) closeSheet(); else if (ed.pending) delTap(); else if (ed.multi) exitMulti(); return; }
      const k = e.key;
      // Canc o Backspace con il pannello delle battute aperto: elimina le battute scelte (anche dagli elenchi)
      if (ed.sheet === 'edBars' && (k === 'Delete' || k === 'Backspace') && !e.ctrlKey && !e.metaKey && !e.altKey
        && !(e.target.closest && e.target.closest('input,textarea'))) { e.preventDefault(); barsDelete(); return; }
      if (e.target.closest && e.target.closest('input,textarea,select')) return;
      if ((e.ctrlKey || e.metaKey) && k.toLowerCase() === 'z') { e.preventDefault(); if (e.shiftKey) redo(); else undo(); return; }
      // Ctrl/Cmd + C, X, V: battute intere (quelle delle note scelte); incollare apre il pannello, che avvisa prima
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && /^[cxv]$/i.test(k)) {
        const kk = k.toLowerCase();
        if (ed.sheet === 'edBars') { e.preventDefault(); if (kk === 'v') barsPaste(); else barsCopy(kk === 'x'); return; }
        if (!ed.sheet && ((ed.multi && ed.multi.length) || ed.sel >= 0)) {
          e.preventDefault();
          const [a, b] = barsFromSel();
          if (kk === 'v') { barsOpen(a, b, 'to'); if (clipGet()) { ed.bars.to = a; ed.bars.scroll = true; barsUi(); markSel(); } }
          else { barsOpen(a, b); barsCopy(kk === 'x'); }
          return;
        }
      }
      // Ctrl/Cmd + frecce su e giù: un'ottava
      if ((e.ctrlKey || e.metaKey) && !ed.sheet && (k === 'ArrowUp' || k === 'ArrowDown')) { e.preventDefault(); octTap(k === 'ArrowUp' ? 1 : -1); return; }
      if (e.ctrlKey || e.metaKey || e.altKey || ed.sheet) return;
      const DK = { 3: 1, 4: 2, 5: 4, 6: 8, 7: 16 };
      let done = true;
      if (e.shiftKey && (k === 'ArrowLeft' || k === 'ArrowRight')) {
        // Maiusc+frecce: il tratto scelto si allunga o si accorcia
        const n = notes().length;
        if (!n) return;
        e.preventDefault();
        if (!ed.multi) {
          // dal cursore: a destra la nota dopo, a sinistra quella prima
          const a = k === 'ArrowRight' ? Math.min(n - 1, ed.sel + 1) : Math.max(0, ed.sel);
          ed.mAnchor = ed.mFocus = a;
          enterMulti([a], 'kbd');
          return;
        }
        ed.mFocus = Math.max(0, Math.min(n - 1, ed.mFocus + (k === 'ArrowLeft' ? -1 : 1)));
        ed.multi = uniq(range(ed.mAnchor, ed.mFocus));
        renderAll(true);
        return;
      }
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
