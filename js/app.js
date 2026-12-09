/* Interfaccia: collega input, motore, partitura, ascolto ed esportazione. */
{
  const S = globalThis.SATB, T = S.theory, E = S.engine, P = S.parsers, X = S.exporters;
  const $ = id => document.getElementById(id);
  const VN = ['Soprani', 'Contralti', 'Tenori', 'Bassi'];
  const EXAMPLE = `X:1
T:Amazing Grace
C:Melodia tradizionale (New Britain), testo di J. Newton
M:3/4
L:1/4
Q:1/4=80
K:G
D | "G"G2 B/G/ | "G7"B2 A | "C"G2 E | "G"D2 D | "G"G2 B/G/ | "Em"B2 A | "D"d3- | "D7"d2 B |
w: A-ma-zing_ grace how sweet the sound that saved a_ wretch like me I
"G"d2 B/G/ | "G7"B2 A | "C"G2 E | "G"D2 D | "G"G2 "Em"B/G/ | "D7"B2 A | "G"G3 |]
w: once was_ lost but now am found was blind but_ now I see`;
  const LS = 'satb-armonizzatore-v1';
  const st = {
    tab: 'abc', abcFor: null, abcSong: null, abcChordSig: null, fileSong: null, fileName: '', mid: null, xml: null,
    baseTempoFor: null, song: null, res: null, seed: 0, map: [], systems: [], visual: null, at: 0,
    view: { layout: 'full', zoom: 1, follow: true },
    opts: { mode: 'homo', melVoice: 0, preset: 'amatoriale', inv: true, ext: false, transpose: 0, padSyl: 'Uh' },
  };
  const synth = new S.Synth();
  let downloads; // undefined: non ancora chiesto
  const inClaudeNow = () => !!(window.claude && window.claude.use);
  async function getDownloads() {
    if (downloads !== undefined) return downloads;
    if (!inClaudeNow()) return null;
    try { downloads = await window.claude.use('downloads'); } catch (e) { downloads = null; }
    return downloads;
  }

  const toastEl = $('toast');
  let toastT = 0;
  function toast(s) { toastEl.textContent = s; toastEl.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => toastEl.classList.remove('show'), 2600); }

  // ---------- stato salvato ----------
  function snapshot() {
    return { tab: st.tab, abc: $('abc').value, chords: $('chords').value, opts: st.opts, view: st.view, tempo: +$('tempo').value, fileSong: st.tab === 'file' ? st.fileSong : null, fileName: st.fileName, seed: st.seed };
  }
  let saveT = 0;
  function save() { clearTimeout(saveT); saveT = setTimeout(() => { try { localStorage.setItem(LS, JSON.stringify(snapshot())); } catch (e) { /* niente spazio */ } }, 400); }

  // ---------- controlli ----------
  function pressed(a, b, on) { $(a).setAttribute('aria-pressed', on); $(b).setAttribute('aria-pressed', !on); }
  function setTab(t) {
    st.tab = t; pressed('tabAbc', 'tabFile', t === 'abc');
    $('paneAbc').hidden = t !== 'abc'; $('paneFile').hidden = t !== 'file';
  }
  function setMode(m) {
    st.opts.mode = m; pressed('modeHomo', 'modePad', m === 'homo');
    $('padSylWrap').hidden = m !== 'pad';
    $('modeHint').textContent = m === 'homo' ? 'Tutte le voci cantano il testo insieme alla melodia, come in un corale.' : 'Contralti, tenori e bassi tengono l\'accordo su una vocale finché cambia.';
  }
  function fillTranspose(song) {
    const sel = $('transpose'), cur = st.opts.transpose;
    sel.innerHTML = '';
    for (let k = -6; k <= 6; k++) {
      const o = document.createElement('option');
      o.value = k;
      const key = song ? T.keyFromTonic(T.mod(T.keyTonic(song.key) + k, 12), song.key.mode) : null;
      o.textContent = (k > 0 ? '+' + k : k === 0 ? '0' : String(k)) + (key ? ' · ' + T.keyName(key).replace(' maggiore', ' magg.').replace(' minore', ' min.') : '') + (k === 0 ? ' (originale)' : '');
      sel.appendChild(o);
    }
    sel.value = String(cur);
  }

  // ---------- costruzione del brano ----------
  function baseSong() {
    if (st.tab === 'abc') {
      const txt = $('abc').value;
      if (txt !== st.abcFor) {
        st.abcSong = P.parseABC(txt); st.abcFor = txt;
        const sig = st.abcSong.chords.length ? P.formatChordLine(st.abcSong) : null;
        if (sig && sig !== st.abcChordSig) $('chords').value = sig;
        st.abcChordSig = sig;
      }
      return st.abcSong;
    }
    return st.fileSong;
  }

  let lastKeyFor = null;
  function run() {
    const resume = synth.playing ? synth.position() : null;
    const msg = $('chordMsg');
    msg.textContent = ''; msg.className = 'msg';
    let base;
    try { base = baseSong(); } catch (e) { showEmpty('Non riesco a leggere la melodia: ' + e.message); return; }
    if (!base || !base.melody.length) { showEmpty(st.tab === 'file' ? 'Carica un file con la melodia.' : 'Scrivi la melodia in ABC.'); return; }
    const sig = base.title + '|' + base.key.fifths + base.key.mode;
    if (sig !== lastKeyFor) { lastKeyFor = sig; fillTranspose(base); }
    if (st.baseTempoFor !== base) { st.baseTempoFor = base; if (base.tempo) $('tempo').value = base.tempo; }
    const cl = P.parseChordLine($('chords').value, base);
    const notes = base.warnings.concat(cl.errors);
    if (notes.length) msg.textContent = notes.join(' · ');
    if (!cl.chords.length) { msg.className = 'msg info'; msg.textContent = (notes.length ? notes.join(' · ') + ' · ' : '') + 'Scrivi gli accordi qui sopra: senza accordi canta solo la melodia.'; }
    const tempo = Math.max(30, Math.min(240, +$('tempo').value || base.tempo || 90));
    let song = Object.assign({}, base, { chords: cl.chords, tempo });
    song = E.transposeSong(song, st.opts.transpose);
    st.song = song;
    st.res = E.harmonize(song, Object.assign({}, st.opts, { seed: st.seed }));
    if (st.at >= song.end) st.at = 0;
    render();
    if (resume != null && resume < song.end) play(onsetAt(resume));
    save();
  }
  let runT = 0;
  const runSoon = (ms) => { clearTimeout(runT); runT = setTimeout(run, ms == null ? 650 : ms); };

  // ---------- partitura ----------
  function showEmpty(t) {
    halt();
    $('score').innerHTML = '';
    const d = document.createElement('div'); d.className = 'empty'; d.textContent = t;
    $('score').appendChild(d);
    $('checks').innerHTML = ''; $('ladder').innerHTML = ''; $('facts').textContent = ''; $('abcOut').textContent = '';
    st.res = null; st.map = []; st.systems = []; sysBoxes = null;
  }
  const ZOOMS = [0.6, 0.7, 0.8, 0.9, 1, 1.15, 1.3, 1.5];
  // larghezza "di disegno": più piccolo lo zoom, più largo il disegno, che poi viene rimpicciolito per stare nello schermo
  function staffWidth() {
    const el = $('score'), cs = getComputedStyle(el);
    const inner = el.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight) - 10;
    return Math.round(Math.max(200, Math.min(1100, inner) / st.view.zoom));
  }
  const barsPerLine = w => w < 280 ? 1 : w < 520 ? 2 : w < 860 ? 3 : w < 1250 ? 4 : w < 1600 ? 5 : 6;
  function viewOpts() {
    const L = st.view.layout;
    return { staves: L === 'short' ? 2 : 4, lyricsFor: L === 'full' ? null : st.opts.melVoice };
  }
  function render() {
    if (!st.song || !st.res) return;
    $('abcOut').textContent = X.toABC(st.song, st.res, { barsPerLine: 4 });
    drawScore();
    facts(); checks(); ladder();
  }
  // ridisegna solo la partitura (cambio di larghezza, zoom o vista): l'ascolto continua
  function drawScore() {
    if (!st.song || !st.res) return;
    const w = staffWidth();
    const abc = X.toABC(st.song, st.res, Object.assign({ barsPerLine: barsPerLine(w) }, viewOpts()));
    const el = $('score');
    paint([], 'on');
    el.innerHTML = '';
    let vis;
    try {
      vis = ABCJS.renderAbc(el, abc, { add_classes: true, responsive: 'resize', staffwidth: w, paddingleft: 4, paddingright: 4, paddingtop: 4, selectTypes: false, format: { gchordfont: 'Inter 13 bold', vocalfont: 'Inter 12', annotationfont: 'Inter 12', partsfont: 'Inter 12', voicefont: 'Inter 12' } })[0];
    } catch (e) { showEmpty('Errore nel disegno della partitura: ' + e.message); return; }
    st.visual = vis;
    mapScore(vis);
    sysBoxes = null; fol.sys = -1;
    if (!synth.playing) showCue();
  }
  // collega ogni nota disegnata al suo tempo, alla voce e al sistema (riga di righi) in cui si trova
  let elItem = new WeakMap();
  function mapScore(vis) {
    st.map = []; st.systems = []; elItem = new WeakMap();
    const short = viewOpts().staves === 2;
    const tpos = [0, 0, 0, 0];
    (vis.lines || []).forEach((line, li) => {
      if (!line.staff) return;
      const sys = { line: li, t0: Infinity, t1: 0, items: [] };
      line.staff.forEach((staff, s) => {
        (staff.voices || []).forEach((voice, vi) => {
          const v = short ? s * 2 + vi : (vi === 0 ? s : -1);
          if (v < 0 || v > 3) return;
          for (const el of voice) {
            if (el.el_type !== 'note') continue;
            const d = Math.round((el.duration || 0) * 16);
            const els = el.abselem && el.abselem.elemset ? el.abselem.elemset : [];
            if (!el.rest || el.rest.type !== 'spacer') {
              const it = { t: tpos[v], dur: d, v, els, sys: st.systems.length, rest: !!el.rest };
              st.map.push(it); sys.items.push(it);
              for (const e of els) elItem.set(e, it);
              if (!el.rest) for (const e of els) colorize(e, v);
              sys.t0 = Math.min(sys.t0, it.t); sys.t1 = Math.max(sys.t1, it.t + d);
            }
            tpos[v] += d;
          }
        });
      });
      if (sys.items.length) st.systems.push(sys);
    });
  }
  function colorize(node, v) {
    if (!node || !node.querySelectorAll) return;
    const paint = n => { if (n.tagName !== 'text' && n.tagName !== 'tspan') n.style.fill = 'var(--p' + v + ')'; };
    if (node.tagName === 'path') paint(node);
    node.querySelectorAll('path').forEach(paint);
  }
  // l'ultimo attacco di nota (in qualsiasi voce) non oltre t: da lì si riprende
  function onsetAt(t) {
    let best = 0;
    for (const m of st.map) if (!m.rest && m.t <= t + 0.01 && m.t > best) best = m.t;
    return best;
  }
  function sysAt(t) {
    let k = 0;
    for (let i = 0; i < st.systems.length; i++) if (st.systems[i].t0 <= t) k = i;
    return k;
  }

  // ---------- tocco su una nota: parte da lì, ma solo se è un tocco e non uno scorrimento ----------
  let tap = null;
  function itemAt(x, y, target) {
    for (let n = target; n && n !== $('score'); n = n.parentNode) if (elItem.has(n)) return elItem.get(n);
    // tocco vicino a una nota: prende la più vicina entro 24 px
    let best = null, bd = 24;
    for (const m of st.map) {
      const e = m.els[0]; if (!e) continue;
      const r = e.getBoundingClientRect();
      const dx = Math.max(r.left - x, 0, x - r.right), dy = Math.max(r.top - y, 0, y - r.bottom);
      const d = Math.hypot(dx * 1.3, dy);
      if (d < bd) { bd = d; best = m; }
    }
    return best;
  }
  const scoreEl = $('score');
  scoreEl.addEventListener('pointerdown', e => {
    tap = null;
    if (!e.isPrimary || (e.pointerType === 'mouse' && e.button !== 0)) return;
    const now = performance.now();
    // un tocco che ferma uno scorrimento in corso non è una scelta di posizione
    if (e.pointerType !== 'mouse' && now - fol.lastUserScroll < 160) return;
    tap = { id: e.pointerId, x: e.clientX, y: e.clientY, t: now, sy: window.scrollY };
  });
  scoreEl.addEventListener('pointermove', e => { if (tap && e.pointerId === tap.id && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) > 10) tap = null; });
  scoreEl.addEventListener('pointercancel', () => { tap = null; });
  scoreEl.addEventListener('pointerup', e => {
    const tp = tap; tap = null;
    if (!tp || e.pointerId !== tp.id || !st.res) return;
    if (performance.now() - tp.t > 700 || Math.abs(window.scrollY - tp.sy) > 3 || Math.hypot(e.clientX - tp.x, e.clientY - tp.y) > 10) return;
    const it = itemAt(e.clientX, e.clientY, e.target);
    if (it) play(it.t);
  });

  // ---------- riepilogo, controlli, tessiture ----------
  function facts() {
    const s = st.song, bars = E.allBars(s).filter(b => b < s.end).length;
    const f = $('facts');
    f.innerHTML = '';
    const parts = [['', s.title || 'Senza titolo'], ['', T.keyName(s.key)], ['', s.meter.num + '/' + s.meter.den], ['', bars + ' battute'], ['melodia ai ', VN[st.opts.melVoice].toLowerCase()]];
    parts.forEach(([pre, val], i) => {
      if (i) f.appendChild(document.createTextNode(' · '));
      if (pre) f.appendChild(document.createTextNode(pre));
      const b = document.createElement('b'); b.textContent = val; f.appendChild(b);
    });
    $('first').hidden = !st.seed;
    $('variant').textContent = st.seed ? 'Un\'altra soluzione (' + (st.seed + 1) + ')' : 'Un\'altra soluzione';
  }
  function checks() {
    const ul = $('checks'); ul.innerHTML = '';
    const ws = st.res.warnings;
    const add = (kind, pos, text) => {
      const li = document.createElement('li'); li.className = kind;
      const d = document.createElement('span'); d.className = 'd';
      const p = document.createElement('span'); p.className = 'p'; p.textContent = pos;
      const t = document.createElement('span'); t.textContent = text;
      li.append(d, p, t); ul.appendChild(li);
    };
    if (!st.song.chords.length) add('info', '', 'Nessun accordo: scrivili nella casella Accordi.');
    if (!ws.length && st.song.chords.length) {
      add('ok', '', 'Nessuna quinta o ottava parallela, tutte le voci nella loro estensione.');
      return;
    }
    const seen = new Set();
    for (const w of ws.slice(0, 40)) {
      const k = w.pos + w.msg; if (seen.has(k)) continue; seen.add(k);
      add(w.kind, w.pos, w.msg);
    }
    if (ws.length > 40) add('info', '', 'e altre ' + (ws.length - 40) + ' segnalazioni');
  }
  function ladder() {
    const box = $('ladder'); box.innerHTML = '';
    const LO = 36, HI = 84, pct = m => ((m - LO) / (HI - LO) * 100).toFixed(2) + '%';
    st.res.voices.forEach((evs, v) => {
      const ps = evs.filter(e => e.midi != null);
      const row = document.createElement('div'); row.className = 'lrow';
      const nm = document.createElement('span'); nm.textContent = VN[v]; nm.style.fontWeight = 600; nm.style.color = 'var(--v' + v + ')';
      const tr = document.createElement('div'); tr.className = 'track';
      const r = st.res.ranges[v];
      const band = document.createElement('div'); band.className = 'r'; band.style.left = pct(r[0]); band.style.width = 'calc(' + pct(r[1]) + ' - ' + pct(r[0]) + ')'; band.style.background = 'var(--v' + v + ')';
      tr.appendChild(band);
      if (ps.length) {
        const lo = Math.min(...ps.map(e => e.midi)), hi = Math.max(...ps.map(e => e.midi));
        const u = document.createElement('div'); u.className = 'u'; u.style.left = pct(lo); u.style.width = 'calc(' + pct(hi) + ' - ' + pct(lo) + ' + 4px)'; u.style.background = 'var(--v' + v + ')';
        tr.appendChild(u);
        const spl = ps.find(e => e.midi === lo).spell, sph = ps.find(e => e.midi === hi).spell;
        const a = document.createElement('span'); a.className = 't'; a.style.left = pct(lo); a.textContent = T.noteName(lo, spl);
        tr.appendChild(a);
        if (hi - lo >= 5) { const b = document.createElement('span'); b.className = 't'; b.style.left = pct(hi); b.textContent = T.noteName(hi, sph); tr.appendChild(b); }
        const out = ps.filter(e => e.midi < r[0] || e.midi > r[1]).length;
        if (out) nm.textContent += ' ⚠';
      }
      row.append(nm, tr); box.appendChild(row);
    });
    const sc = document.createElement('div'); sc.className = 'scale';
    const pad = document.createElement('div'); const line = document.createElement('div');
    for (const m of [36, 48, 60, 72, 84]) { const s = document.createElement('span'); s.style.left = pct(m); s.textContent = 'Do' + (m / 12 - 1); line.appendChild(s); }
    sc.append(pad, line); box.appendChild(sc);
  }

  // ---------- ascolto ----------
  const PLAY_ICON = '<svg viewBox="0 0 20 20" fill="currentColor" aria-hidden="true"><path d="M5 3l12 7-12 7z"/></svg>';
  const PAUSE_ICON = '<svg viewBox="0 0 20 20" fill="currentColor" aria-hidden="true"><rect x="4" y="3.5" width="4.2" height="13" rx="1"/><rect x="11.8" y="3.5" width="4.2" height="13" rx="1"/></svg>';
  $('play').innerHTML = PLAY_ICON;
  $('rew').innerHTML = '<svg viewBox="0 0 20 20" fill="currentColor" aria-hidden="true"><rect x="3.5" y="4" width="2.4" height="12" rx=".8"/><path d="M16.5 4v12L7 10z"/></svg>';
  const audible = v => synth.solo >= 0 ? synth.solo === v : !synth.mute[v];
  const coarse = matchMedia('(pointer: coarse)');
  const idleHint = () => (coarse.matches ? 'Tocca' : 'Clicca') + ' una nota per ascoltare da lì';
  // note accese: solo quelle delle voci che si sentono davvero
  let litItems = [], litCls = 'on';
  function paint(items, cls) {
    if (cls === litCls && items.length === litItems.length && items.every((m, i) => m === litItems[i])) return;
    for (const m of litItems) for (const e of m.els) e.classList.remove(litCls);
    litItems = items; litCls = cls;
    for (const m of items) for (const e of m.els) e.classList.add(cls);
  }
  function soundingAt(t, onlyAudible) {
    const s = st.systems[sysAt(t)], out = [];
    if (s) for (const m of s.items) if (!m.rest && m.t <= t && t < m.t + m.dur && (!onlyAudible || audible(m.v))) out.push(m);
    return out;
  }
  // a riproduzione ferma: segna da dove ripartirà
  function showCue() {
    if (st.at > 0 && st.song) {
      paint(soundingAt(st.at, true), 'cue');
      $('pos').textContent = 'Riparte da ' + E.posLabel(st.song, st.at);
    } else { paint([], 'on'); $('pos').textContent = idleHint(); }
  }
  function setPlaying(on) {
    $('play').innerHTML = on ? PAUSE_ICON : PLAY_ICON;
    $('play').setAttribute('aria-label', on ? 'Pausa' : 'Ascolta');
  }
  let raf = 0;
  function play(from) {
    if (!st.res) return;
    if (from == null) from = st.at || 0;
    if (from >= st.song.end) from = 0;
    try {
      synth.play(st.res.voices, st.song.tempo, from, ended);
    } catch (e) { toast('L\'audio non è disponibile in questa finestra'); return; }
    st.at = from;
    setPlaying(true);
    fol.sys = -1; fol.paused = false;
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(tick);
  }
  function tick() {
    const pos = synth.position();
    if (pos == null) return;
    const k = sysAt(pos);
    paint(soundingAt(pos, true), 'on');
    // si gira la pagina un attimo prima, così lo scorrimento finisce sull'attacco del nuovo sistema
    const lead = reducedMotion.matches ? 0 : Math.min(2, 0.12 / synth.spu);
    const kf = sysAt(pos + lead);
    if (kf !== fol.sys) {
      const first = fol.sys < 0;
      fol.sys = kf;
      if (st.view.follow && !fol.paused) followTo(kf, first ? 'show' : 'turn');
    }
    followState(k);
    const label = E.posLabel(st.song, Math.floor(pos));
    if ($('pos').textContent !== label) $('pos').textContent = label;
    raf = requestAnimationFrame(tick);
  }
  function pause() {
    const pos = synth.position();
    halt();
    if (pos != null) st.at = onsetAt(pos);
    showCue();
  }
  function ended() { halt(); st.at = 0; showCue(); }
  function halt() {
    synth.stop(); cancelAnimationFrame(raf);
    paint([], 'on');
    setPlaying(false);
    $('pill').hidden = true; fol.paused = false;
  }

  // ---------- seguire la musica durante l'ascolto ----------
  // Si scorre per sistemi interi, non nota per nota: il sistema che suona resta sotto la barra
  // e sotto si vedono i successivi. Se chi legge scorre la pagina, si smette di seguire;
  // si riprende da soli quando il sistema che suona torna tutto in vista, oppure col pulsante.
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const fol = { sys: -1, paused: false, lastUser: 0, lastScroll: 0, lastUserScroll: 0, lastProg: 0, pill: '' };
  let sysBoxes = null; // posizione verticale di ogni sistema, rispetto alla partitura
  function sysBox(k) {
    if (!sysBoxes) {
      const base = scoreEl.getBoundingClientRect().top;
      sysBoxes = st.systems.map(s => {
        let top = Infinity, bot = -Infinity;
        for (const e of scoreEl.querySelectorAll('.abcjs-l' + s.line)) {
          const r = e.getBoundingClientRect();
          if (!r.width && !r.height) continue;
          if (r.top < top) top = r.top;
          if (r.bottom > bot) bot = r.bottom;
        }
        return top < bot ? { top: top - base, bottom: bot - base } : null;
      });
    }
    const b = sysBoxes[k];
    if (!b) return null;
    const base = scoreEl.getBoundingClientRect().top;
    return { top: base + b.top, bottom: base + b.bottom, height: b.bottom - b.top };
  }
  function rectOf(items) {
    let top = Infinity, bot = -Infinity;
    for (const m of items) for (const e of m.els) { const r = e.getBoundingClientRect(); if (r.top < top) top = r.top; if (r.bottom > bot) bot = r.bottom; }
    return top < bot ? { top, bottom: bot, height: bot - top } : null;
  }
  // la parte di finestra in cui si vede la partitura: sotto la barra dell'ascolto
  function frame() {
    const bar = $('player').getBoundingClientRect();
    return { top: Math.max(bar.bottom, 0) + 6, bottom: window.innerHeight - 6, stuck: bar.height + 6 };
  }
  // il riquadro da tenere in vista: il sistema; se è più alto dello schermo, le voci che si sentono
  function targetBox(k, f) {
    const r = sysBox(k);
    if (!r || r.height <= f.bottom - f.top) return r;
    return rectOf(st.systems[k].items.filter(m => audible(m.v) && !m.rest)) || r;
  }
  // "in vista": almeno l'85% del sistema (o delle voci che si sentono) è visibile sotto la barra
  function inView(k) {
    const f = frame(), r = targetBox(k, f);
    if (!r) return true;
    const vis = Math.min(r.bottom, f.bottom) - Math.max(r.top, f.top);
    return vis >= Math.min(r.height, f.bottom - f.top) * 0.85;
  }
  // scorrimento animato breve (si interrompe appena il dito tocca lo schermo)
  let anim = 0;
  function stopAnim() { cancelAnimationFrame(anim); anim = 0; }
  function scrollToY(y) {
    const max = document.documentElement.scrollHeight - window.innerHeight;
    y = Math.max(0, Math.min(max, Math.round(y)));
    const y0 = window.scrollY, dy = y - y0;
    stopAnim();
    if (Math.abs(dy) < 4) return;
    fol.lastProg = performance.now();
    if (reducedMotion.matches) { window.scrollTo(0, y); return; }
    const dur = Math.min(450, 220 + Math.abs(dy) * 0.12), t0 = performance.now();
    const step = now => {
      const p = Math.min(1, Math.max(0, (now - t0) / dur)), e = 1 - Math.pow(1 - p, 3);
      window.scrollTo(0, y0 + dy * e);
      fol.lastProg = performance.now();
      anim = p < 1 ? requestAnimationFrame(step) : 0;
    };
    anim = requestAnimationFrame(step);
  }
  // how: 'show' = solo se non si vede; 'turn' = anche quando è l'ultimo sistema intero in vista; 'top' = sempre in alto
  function followTo(k, how) {
    const f = frame(), r = targetBox(k, f);
    if (!r) return;
    const fits = r.height <= f.bottom - f.top;
    let go = how === 'top' || r.top < f.top - 2 || (fits && r.bottom > f.bottom + 2) || (!fits && r.top > f.top + 40);
    if (!go && how === 'turn' && fits) {
      const n = sysBox(k + 1);
      if (n && n.bottom > f.bottom + 2) go = true;
    }
    if (go) scrollToY(window.scrollY + r.top - f.stuck);
  }
  function userScroll() {
    stopAnim();
    fol.lastUser = performance.now();
    if (synth.playing && st.view.follow) fol.paused = true;
  }
  // pulsante per tornare alla musica, e ripresa automatica
  function followState(k) {
    const now = performance.now();
    if (fol.paused && now - fol.lastUser > 1200 && now - fol.lastScroll > 300 && inView(k)) fol.paused = false;
    let txt = '';
    if (fol.paused || !st.view.follow) {
      const f = frame(), r = sysBox(k);
      const away = st.view.follow ? !inView(k) : !!r && (r.bottom < f.top + 30 || r.top > f.bottom - 30);
      if (away && r) txt = (r.top < f.top ? '↑ ' : '↓ ') + (st.view.follow ? 'Segui l\'ascolto' : 'Vai alla musica in ascolto');
    }
    if (txt !== fol.pill) { fol.pill = txt; $('pill').hidden = !txt; $('pill').textContent = txt; }
  }
  // il pulsante si tocca spesso mentre la pagina sta ancora scorrendo per inerzia: lì il browser
  // non manda il click, quindi si risponde già al sollevamento del dito
  let pillAt = 0;
  function backToMusic() {
    if (performance.now() - pillAt < 600) return;
    pillAt = performance.now();
    const pos = synth.position();
    if (pos == null) return;
    fol.paused = false;
    const k = sysAt(pos); fol.sys = k;
    followTo(k, 'top');
    followState(k);
  }
  $('pill').addEventListener('pointerup', e => { if (e.pointerType !== 'mouse') backToMusic(); });
  $('pill').addEventListener('click', backToMusic);
  addEventListener('wheel', userScroll, { passive: true });
  addEventListener('touchmove', userScroll, { passive: true });
  addEventListener('touchstart', stopAnim, { passive: true });
  // un tocco (non uno scorrimento) ha interrotto il giro di pagina: lo si completa
  addEventListener('touchend', () => { if (synth.playing && st.view.follow && !fol.paused && fol.sys >= 0) followTo(fol.sys, 'show'); }, { passive: true });
  addEventListener('scroll', () => {
    const now = performance.now();
    fol.lastScroll = now;
    if (!anim && now - fol.lastProg > 120) fol.lastUserScroll = now;
  }, { passive: true });
  addEventListener('pointerdown', e => { if (e.target === document.documentElement) userScroll(); }); // barra di scorrimento
  const SCROLL_KEYS = new Set(['PageUp', 'PageDown', 'Home', 'End', 'ArrowUp', 'ArrowDown']);
  addEventListener('keydown', e => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const field = e.target.closest && e.target.closest('input,textarea,select,[contenteditable]');
    if (field) return;
    if (e.key === ' ' && (e.target === document.body || e.target === document.documentElement || scoreEl.contains(e.target))) {
      e.preventDefault(); // spazio: ascolta / pausa, come nei programmi di notazione
      if (synth.playing) pause(); else play();
      return;
    }
    if (SCROLL_KEYS.has(e.key)) userScroll();
  });

  // ---------- vista della partitura ----------
  function viewUi() {
    $('view').value = st.view.layout;
    $('zoomVal').textContent = Math.round(st.view.zoom * 100) + '%';
    $('zoomOut').disabled = st.view.zoom <= ZOOMS[0];
    $('zoomIn').disabled = st.view.zoom >= ZOOMS[ZOOMS.length - 1];
    $('follow').checked = st.view.follow;
  }
  function setZoom(dir) {
    let i = ZOOMS.findIndex(z => Math.abs(z - st.view.zoom) < 0.01);
    if (i < 0) i = ZOOMS.indexOf(1);
    i = Math.max(0, Math.min(ZOOMS.length - 1, i + dir));
    if (ZOOMS[i] === st.view.zoom) return;
    st.view.zoom = ZOOMS[i]; viewUi(); save();
    keepPlace(drawScore);
  }
  // ridisegna tenendo in vista lo stesso punto della musica
  function keepPlace(fn) {
    const f = frame();
    let k = -1;
    if (synth.playing) k = sysAt(synth.position());
    else for (let i = 0; i < st.systems.length; i++) { const r = sysBox(i); if (r && r.bottom > f.top) { k = i; break; } }
    const r0 = k >= 0 ? sysBox(k) : null;
    const off = r0 ? r0.top - f.top : 0;
    fn();
    const r1 = k >= 0 ? sysBox(Math.min(k, st.systems.length - 1)) : null;
    if (r0 && r1 && r0.top < f.bottom && r0.bottom > f.top) window.scrollTo({ top: window.scrollY + (r1.top - f.top) - off, behavior: 'auto' });
  }

  function buildMixer() {
    const box = $('mix'); box.innerHTML = '';
    VN.forEach((n, i) => {
      const w = document.createElement('div'); w.className = 'vc'; w.id = 'vc' + i;
      const a = document.createElement('button'); a.type = 'button'; a.className = 'nm'; a.setAttribute('aria-pressed', 'true');
      a.title = 'Accendi o spegni i ' + n.toLowerCase();
      const dot = document.createElement('i'); dot.style.background = 'var(--p' + i + ')';
      const long = document.createElement('span'); long.className = 'long'; long.textContent = n;
      const short = document.createElement('span'); short.className = 'short'; short.textContent = n[0];
      a.setAttribute('aria-label', n);
      a.append(dot, long, short);
      const b = document.createElement('button'); b.type = 'button'; b.className = 'so'; b.textContent = 'Solo'; b.setAttribute('aria-pressed', 'false');
      b.title = 'Ascolta solo i ' + n.toLowerCase();
      a.addEventListener('click', () => { synth.mute[i] = !synth.mute[i]; if (synth.solo === i) synth.solo = -1; mixState(); });
      b.addEventListener('click', () => { synth.solo = synth.solo === i ? -1 : i; mixState(); });
      w.append(a, b); box.appendChild(w);
    });
  }
  function mixState() {
    for (let i = 0; i < 4; i++) {
      const on = synth.solo >= 0 ? synth.solo === i : !synth.mute[i];
      $('vc' + i).classList.toggle('off', !on);
      $('vc' + i).querySelector('.nm').setAttribute('aria-pressed', String(!synth.mute[i]));
      $('vc' + i).querySelector('.so').setAttribute('aria-pressed', String(synth.solo === i));
    }
    synth.applyGains();
    if (synth.playing) { const p = synth.position(); if (p != null) paint(soundingAt(p, true), 'on'); }
    else showCue();
  }

  // ---------- file ----------
  async function loadFile(f) {
    const name = f.name;
    st.fileName = name;
    $('fileName').textContent = 'File: ' + name;
    $('midiSel').hidden = true; $('partSel').hidden = true;
    try {
      if (/\.(mid|midi)$/i.test(name)) {
        st.mid = P.readMIDI(await f.arrayBuffer()); st.xml = null;
        const g = P.guessTracks(st.mid);
        const opt = (t) => (t.name || 'Traccia ' + (t.index + 1)) + ' · ' + t.notes.length + ' note';
        const mel = $('melTrack'), chs = $('chordTrack');
        mel.innerHTML = ''; chs.innerHTML = '';
        const none = document.createElement('option'); none.value = -1; none.textContent = 'nessuna (le scrivo io)'; chs.appendChild(none);
        for (const t of st.mid.tracks) {
          if (!t.notes.length) continue;
          const o = document.createElement('option'); o.value = t.index; o.textContent = opt(t); mel.appendChild(o);
          chs.appendChild(o.cloneNode(true));
        }
        mel.value = String(g.melody); chs.value = String(g.chords);
        $('midiSel').hidden = false;
        fromMidi();
      } else if (/\.(mxl)$/i.test(name)) {
        st.xml = await P.unzipMXL(await f.arrayBuffer()); st.mid = null; fromXml(true);
      } else if (/\.(musicxml|xml)$/i.test(name)) {
        st.xml = await f.text(); st.mid = null; fromXml(true);
      } else {
        $('abc').value = await f.text(); setTab('abc'); st.fileSong = null; runSoon(0); return;
      }
    } catch (e) {
      st.fileSong = null;
      showEmpty('Non riesco a leggere «' + name + '»: ' + e.message);
    }
  }
  function afterFileSong() {
    const s = st.fileSong;
    $('chords').value = s.chords.length ? P.formatChordLine(s) : P.formatChordLine(Object.assign({}, s, { chords: [] }));
    st.seed = 0;
    st.opts.transpose = 0;
    lastKeyFor = null;
    run();
  }
  function fromMidi() {
    st.fileSong = P.midiToSong(st.mid, { melody: +$('melTrack').value, chords: +$('chordTrack').value });
    afterFileSong();
  }
  function fromXml(fillParts) {
    if (fillParts) {
      const { parts } = P.musicXMLParts(st.xml);
      const sel = $('part'); sel.innerHTML = '';
      for (const p of parts) { const o = document.createElement('option'); o.value = p.id; o.textContent = p.name; sel.appendChild(o); }
      $('partSel').hidden = parts.length < 2;
    }
    st.fileSong = P.musicXMLToSong(st.xml, $('part').value);
    afterFileSong();
  }

  // ---------- download ----------
  function slug() { return ((st.song && st.song.title) || 'armonizzazione').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'armonizzazione'; }
  function files() {
    const s = st.song, r = st.res, name = slug() + '-satb';
    return { name, abc: X.toABC(s, r, { barsPerLine: 4 }), xml: X.toMusicXML(s, r), mid: X.toMIDI(s, r) };
  }
  async function saveFile(filename, data) {
    const downloads = await getDownloads();
    if (downloads) {
      try { await downloads.save({ filename, data }); toast('File pronto: ' + filename); }
      catch (e) {
        if (e && e.code === 'declined') toast('Salvataggio annullato');
        else if (e && e.code === 'host_unavailable') toast('Qui non si possono salvare file: apri la pagina dal browser di un computer');
        else if (e && e.code === 'rate_limited') toast('Un salvataggio è già in corso, riprova tra poco');
        else toast('Non è stato possibile salvare il file' + (e && e.message ? ': ' + e.message : ''));
      }
      return;
    }
    if (inClaudeNow()) { toast('Il salvataggio dei file non è disponibile in questa finestra: usa «Copia ABC» o «Copia MusicXML» in fondo alla pagina'); return; }
    const blob = new Blob([data]), url = URL.createObjectURL(blob), a = document.createElement('a');
    a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }
  function dlButtons() {
    const box = $('dlMore'); box.innerHTML = '';
    const mk = (label, fn) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'btn small'; b.textContent = label; b.addEventListener('click', fn); box.appendChild(b); };
    const inClaude = inClaudeNow();
    if (!inClaude) {
      mk('MIDI', () => { if (!st.res) return; const f = files(); saveFile(f.name + '.mid', f.mid); });
      mk('MusicXML', () => { if (!st.res) return; const f = files(); saveFile(f.name + '.musicxml', f.xml); });
    }
    mk('ABC', () => { if (!st.res) return; const f = files(); saveFile(f.name + (inClaude ? '.abc.txt' : '.abc'), f.abc); });
  }
  async function copy(text, what) {
    try { await navigator.clipboard.writeText(text); toast(what + ' copiato'); }
    catch (e) { toast('Copia non riuscita: seleziona il testo qui sotto'); }
  }

  // ---------- eventi ----------
  $('tabAbc').addEventListener('click', () => { setTab('abc'); st.opts.transpose = 0; st.abcFor = null; st.abcChordSig = null; runSoon(0); });
  $('tabFile').addEventListener('click', () => { setTab('file'); if (st.fileSong) { afterFileSong(); } else showEmpty('Carica un file MIDI, MusicXML o ABC con la melodia.'); });
  $('abc').addEventListener('input', () => runSoon());
  $('chords').addEventListener('input', () => runSoon());
  $('example').addEventListener('click', () => { $('abc').value = EXAMPLE; st.abcFor = null; st.abcChordSig = null; st.opts.transpose = 0; st.seed = 0; runSoon(0); });
  $('file').addEventListener('change', e => { if (e.target.files[0]) loadFile(e.target.files[0]); e.target.value = ''; });
  const drop = $('drop');
  drop.addEventListener('dragover', e => { e.preventDefault(); drop.classList.add('over'); });
  drop.addEventListener('dragleave', () => drop.classList.remove('over'));
  drop.addEventListener('drop', e => { e.preventDefault(); drop.classList.remove('over'); const f = e.dataTransfer.files[0]; if (f) loadFile(f); });
  $('melTrack').addEventListener('change', fromMidi);
  $('chordTrack').addEventListener('change', fromMidi);
  $('part').addEventListener('change', () => fromXml(false));
  $('modeHomo').addEventListener('click', () => { setMode('homo'); run(); });
  $('modePad').addEventListener('click', () => { setMode('pad'); run(); });
  $('melVoice').addEventListener('change', e => { st.opts.melVoice = +e.target.value; run(); });
  $('preset').addEventListener('change', e => { st.opts.preset = e.target.value; run(); });
  $('transpose').addEventListener('change', e => { st.opts.transpose = +e.target.value; run(); });
  $('padSyl').addEventListener('change', e => { st.opts.padSyl = e.target.value; run(); });
  $('inv').addEventListener('change', e => { st.opts.inv = e.target.checked; run(); });
  $('ext').addEventListener('change', e => { st.opts.ext = e.target.checked; run(); });
  $('tempo').addEventListener('change', () => run());
  $('go').addEventListener('click', () => { st.abcFor = st.tab === 'abc' ? st.abcFor : null; run(); });
  $('variant').addEventListener('click', () => { st.seed++; run(); });
  $('first').addEventListener('click', () => { st.seed = 0; run(); });
  $('play').addEventListener('click', () => { if (synth.playing) pause(); else play(); });
  $('rew').addEventListener('click', () => { st.at = 0; if (synth.playing) play(0); else { showCue(); followTo(0, 'show'); } });
  $('view').addEventListener('change', e => { st.view.layout = e.target.value; save(); keepPlace(drawScore); });
  $('zoomOut').addEventListener('click', () => setZoom(-1));
  $('zoomIn').addEventListener('click', () => setZoom(1));
  $('follow').addEventListener('change', e => {
    st.view.follow = e.target.checked; fol.paused = false; save();
    if (st.view.follow && synth.playing) { const k = sysAt(synth.position()); fol.sys = k; followTo(k, 'show'); }
  });
  $('dlZip').addEventListener('click', () => {
    if (!st.res) return;
    const f = files();
    const zip = X.makeZip([{ name: f.name + '.mid', data: f.mid }, { name: f.name + '.musicxml', data: f.xml }, { name: f.name + '.abc', data: f.abc }]);
    saveFile(f.name + '.zip', zip);
  });
  $('copyAbc').addEventListener('click', () => { if (st.res) copy(files().abc, 'ABC'); });
  $('copyXml').addEventListener('click', () => { if (st.res) copy(files().xml, 'MusicXML'); });
  document.addEventListener('keydown', e => { if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); run(); } });
  let rw = 0, lastW = 0;
  const ro = new ResizeObserver(() => { sysBoxes = null; const w = $('score').clientWidth; if (Math.abs(w - lastW) < 40) return; lastW = w; clearTimeout(rw); rw = setTimeout(() => { if (st.res) keepPlace(drawScore); }, 250); });
  ro.observe($('score'));
  $('transpose').addEventListener('focus', () => {
    const base = st.tab === 'abc' ? st.abcSong : st.fileSong;
    if (!base) return;
    const k = E.suggestTranspose(base, st.opts.preset, st.opts.melVoice);
    $('transHint').textContent = k ? 'Consigliata per questa melodia: ' + (k > 0 ? '+' : '') + k + ' semitoni.' : 'La melodia sta già bene nell\'estensione scelta.';
  });

  // ---------- avvio ----------
  function start(data) {
    let saved = data && Object.keys(data).length ? data : null;
    if (!saved) { try { saved = JSON.parse(localStorage.getItem(LS) || 'null'); } catch (e) { saved = null; } }
    buildMixer(); mixState(); dlButtons();
    $('abc').value = saved && saved.abc ? saved.abc : EXAMPLE;
    if (saved && saved.opts) Object.assign(st.opts, saved.opts);
    if (saved && saved.view) Object.assign(st.view, saved.view);
    if (!ZOOMS.includes(st.view.zoom)) st.view.zoom = 1;
    viewUi();
    st.seed = saved && saved.seed ? saved.seed : 0;
    $('melVoice').value = String(st.opts.melVoice); $('preset').value = st.opts.preset; $('padSyl').value = st.opts.padSyl;
    $('inv').checked = st.opts.inv; $('ext').checked = st.opts.ext;
    setMode(st.opts.mode);
    fillTranspose(null);
    if (saved && saved.tab === 'file' && saved.fileSong) {
      st.fileSong = saved.fileSong; st.fileName = saved.fileName || '';
      $('fileName').textContent = st.fileName ? 'File: ' + st.fileName + ' (ricaricalo per cambiare traccia)' : '';
      setTab('file');
    } else setTab('abc');
    // la riga degli accordi salvata vince su quella letta dall'ABC
    if (saved && saved.chords != null) {
      if (st.tab === 'abc') { st.abcSong = P.parseABC($('abc').value); st.abcFor = $('abc').value; st.abcChordSig = st.abcSong.chords.length ? P.formatChordLine(st.abcSong) : null; }
      $('chords').value = saved.chords;
    }
    if (saved && saved.tempo) { st.baseTempoFor = st.tab === 'abc' ? st.abcSong : st.fileSong; $('tempo').value = saved.tempo; }
    $('sample').textContent = $('abc').value === EXAMPLE && st.tab === 'abc' ? 'Esempio: Amazing Grace, melodia e testo di pubblico dominio. Sostituiscilo con il tuo brano.' : '';
    $('abc').addEventListener('input', () => { $('sample').textContent = ''; });
    run();
    setTimeout(() => { dlButtons(); getDownloads().then(d => { if (!d && inClaudeNow()) $('dlZip').title = 'Il salvataggio dei file non è disponibile qui: usa Copia ABC / Copia MusicXML'; }); }, 300);
    if (window.claude && window.claude.hot && window.claude.hot.snapshot) window.claude.hot.snapshot(snapshot);
  }
  if (window.claude && window.claude.hot && window.claude.hot.ready) window.claude.hot.ready(start);
  else start((window.claude && window.claude.hot && window.claude.hot.data) || {});
}
