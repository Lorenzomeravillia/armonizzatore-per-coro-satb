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
    baseTempoFor: null, song: null, res: null, seed: 0, map: [], visual: null,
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
    return { tab: st.tab, abc: $('abc').value, chords: $('chords').value, opts: st.opts, tempo: +$('tempo').value, fileSong: st.tab === 'file' ? st.fileSong : null, fileName: st.fileName, seed: st.seed };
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
    render();
    save();
  }
  let runT = 0;
  const runSoon = (ms) => { clearTimeout(runT); runT = setTimeout(run, ms == null ? 650 : ms); };

  // ---------- partitura ----------
  function showEmpty(t) {
    $('score').innerHTML = '';
    const d = document.createElement('div'); d.className = 'empty'; d.textContent = t;
    $('score').appendChild(d);
    $('checks').innerHTML = ''; $('ladder').innerHTML = ''; $('facts').textContent = ''; $('abcOut').textContent = '';
    st.res = null; st.map = [];
  }
  function barsPerLine() { const w = $('score').clientWidth; return w < 520 ? 2 : w < 860 ? 3 : 4; }
  function render() {
    stop();
    const song = st.song, res = st.res;
    const abc = X.toABC(song, res, { barsPerLine: barsPerLine() });
    $('abcOut').textContent = abc;
    const el = $('score');
    el.innerHTML = '';
    const w = Math.max(300, Math.min(1100, el.clientWidth - 24));
    let vis;
    try {
      vis = ABCJS.renderAbc(el, abc, { add_classes: true, responsive: 'resize', staffwidth: w, paddingleft: 4, paddingright: 4, paddingtop: 4, clickListener: onNoteClick, format: { gchordfont: 'Inter 13 bold', vocalfont: 'Inter 12', annotationfont: 'Inter 12', partsfont: 'Inter 12', voicefont: 'Inter 12' } })[0];
    } catch (e) { showEmpty('Errore nel disegno della partitura: ' + e.message); return; }
    st.visual = vis;
    mapScore(vis);
    facts(); checks(); ladder();
  }
  function mapScore(vis) {
    st.map = [];
    const tpos = [0, 0, 0, 0];
    for (const line of vis.lines || []) {
      if (!line.staff) continue;
      line.staff.forEach((staff, s) => {
        if (s > 3 || !staff.voices || !staff.voices[0]) return;
        for (const el of staff.voices[0]) {
          if (el.el_type !== 'note') continue;
          const d = Math.round((el.duration || 0) * 16);
          const els = el.abselem && el.abselem.elemset ? el.abselem.elemset : [];
          if (!el.rest || el.rest.type !== 'spacer') {
            st.map.push({ t: tpos[s], dur: d, v: s, el, els });
            if (!el.rest) for (const e of els) colorize(e, s);
          }
          tpos[s] += d;
        }
      });
    }
  }
  function colorize(node, v) {
    if (!node || !node.querySelectorAll) return;
    const paint = n => { if (n.tagName !== 'text' && n.tagName !== 'tspan') n.style.fill = 'var(--p' + v + ')'; };
    if (node.tagName === 'path') paint(node);
    node.querySelectorAll('path').forEach(paint);
  }
  function onNoteClick(abcElem) {
    const it = st.map.find(m => m.el === abcElem);
    if (it) play(it.t);
  }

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
  const STOP_ICON = '<svg viewBox="0 0 20 20" fill="currentColor" aria-hidden="true"><rect x="4" y="4" width="12" height="12" rx="1.5"/></svg>';
  $('play').innerHTML = PLAY_ICON;
  let raf = 0, lit = [];
  function play(from) {
    if (!st.res) return;
    try {
      synth.play(st.res.voices, st.song.tempo, from || 0, stop);
    } catch (e) { toast('L\'audio non è disponibile in questa finestra'); return; }
    $('play').innerHTML = STOP_ICON; $('play').setAttribute('aria-label', 'Ferma');
    cancelAnimationFrame(raf);
    let lastTop = null;
    const tick = () => {
      const pos = synth.position();
      if (pos == null) return;
      for (const e of lit) e.classList.remove('on');
      lit = [];
      let first = null;
      for (const m of st.map) {
        if (m.t <= pos && pos < m.t + m.dur && !m.el.rest) { for (const e of m.els) { e.classList.add('on'); lit.push(e); } if (!first) first = m; }
      }
      if (first && first.els[0]) {
        const r = first.els[0].getBoundingClientRect();
        const top = Math.round(r.top + window.scrollY);
        if (lastTop == null || Math.abs(top - lastTop) > 60) {
          lastTop = top;
          if (r.top < 90 || r.bottom > window.innerHeight - 40) window.scrollTo({ top: top - 140, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
        }
      }
      $('pos').textContent = E.posLabel(st.song, Math.floor(pos));
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
  }
  function stop() {
    synth.stop(); cancelAnimationFrame(raf);
    for (const e of lit) e.classList.remove('on');
    lit = [];
    $('play').innerHTML = PLAY_ICON; $('play').setAttribute('aria-label', 'Ascolta');
    $('pos').textContent = 'Clic su una nota per partire da lì';
  }
  function buildMixer() {
    const box = $('mix'); box.innerHTML = '';
    VN.forEach((n, i) => {
      const w = document.createElement('div'); w.className = 'vc'; w.id = 'vc' + i;
      const a = document.createElement('button'); a.type = 'button'; a.className = 'nm'; a.setAttribute('aria-pressed', 'true');
      a.title = 'Accendi o spegni i ' + n.toLowerCase();
      const dot = document.createElement('i'); dot.style.background = 'var(--p' + i + ')';
      a.append(dot, document.createTextNode(n));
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
  $('play').addEventListener('click', () => { if (synth.playing) stop(); else play(0); });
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
  const ro = new ResizeObserver(() => { const w = $('score').clientWidth; if (Math.abs(w - lastW) < 40) return; lastW = w; clearTimeout(rw); rw = setTimeout(() => { if (st.res) render(); }, 250); });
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
