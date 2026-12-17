/* Interfaccia: collega input, motore, partitura, ascolto ed esportazione. */
{
  const S = globalThis.SATB, T = S.theory, E = S.engine, P = S.parsers, X = S.exporters, A = S.arrange;
  const $ = id => document.getElementById(id);
  // telefono e tablet: schede in fondo allo schermo, pannello a scomparsa
  const narrow = () => window.matchMedia('(max-width: 999px)').matches;
  // telefono (anche in orizzontale): barra d'ascolto di una riga, le voci si aprono a richiesta
  const compact = () => window.matchMedia('(max-width: 600px), (max-height: 500px)').matches;
  // tasto Indietro di Android (e Esc): chiude il pannello invece di lasciare la pagina
  function closer(fn) {
    if (typeof CloseWatcher !== 'function') return null;
    try { const w = new CloseWatcher(); w.onclose = fn; return w; } catch (e) { return null; }
  }
  const VN = ['Soprani', 'Contralti', 'Tenori', 'Bassi'];
  const scoreEl = $('score');
  // l'esito della scrittura sta in fondo al riepilogo, che si ricostruisce a ogni cambio: lo si tiene da parte
  const qualEl = $('quality');
  const EXAMPLE = `X:1
T:Amazing Grace
C:Melodia tradizionale (New Britain), testo di J. Newton
M:3/4
L:1/4
Q:1/4=80
K:G
D | "G"G2 B/G/ | "G7"B2 A | "C"G2 E | "G"D2 D | "G"G2 B/G/ | "Em"B2 A | "D"d3- | "D7"d2 B |
w: A-ma-zing_ grace how sweet the sound that saved a_ wretch like me I
w: 'Twas grace_ that taught my heart to fear and grace my_ fears re-lieved how
"G"d2 B/G/ | "G7"B2 A | "C"G2 E | "G"D2 D | "G"G2 "Em"B/G/ | "D7"B2 A | "G"G3 |]
w: once was_ lost but now am found was blind but_ now I see
w: pre-cious_ did that grace ap-pear the hour I_ first be-lieved`;
  const LS = 'satb-armonizzatore-v1';
  const st = {
    tab: 'abc', abcFor: null, abcSong: null, abcChordSig: null, fileSong: null, fileName: '', mid: null, xml: null,
    baseTempoFor: null, song: null, res: null, seed: 0, map: [], systems: [], visual: null, at: 0,
    view: { v: 2, layout: 'full', zoom: 'auto', follow: true, ideasAll: false, ideasMore: false }, fitZoom: 0, zoomNow: 1, arr: null,
    opts: { preset: 'amatoriale', inv: true, transpose: 0, padSyl: 'Uh', diff: 1, strofe: [{ colore: 0, mv: 0, mode: 'homo', voci: [true, true, true, true] }], choices: {}, cv: 2,
      voci: { on: [true, true, true, true], ranges: [null, null, null, null] } }, // estensioni scelte a mano (chi canta: voci di ogni strofa)
    cloud: null, // armonizzazione dell'archivio condiviso a cui va "Salva": { id, titolo, versione, autore, modificato_da, updated_at, sig }
  };
  const OPTS0 = JSON.stringify(st.opts);
  const synth = new S.Synth();
  S._synth = synth; S._st = st;   // per le prove automatiche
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
  function toast(s, ms) { toastEl.classList.remove('act'); toastEl.textContent = s; toastEl.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => toastEl.classList.remove('show', 'act'), ms || 2600); }
  // un avviso con un pulsante (Annulla, Rimetti…): resta qualche secondo in più e si può toccare
  function toastAct(s, label, fn, ms) {
    toast(s, ms || 9000);
    const b = document.createElement('button'); b.type = 'button'; b.className = 'tact'; b.textContent = label;
    b.addEventListener('click', () => { clearTimeout(toastT); toastEl.classList.remove('show', 'act'); fn(); });
    toastEl.append(' ', b); toastEl.classList.add('act');
  }

  // ---------- stato salvato ----------
  // ciò che serve per rifare l'armonizzazione (va anche nell'archivio condiviso); la vista resta di chi guarda
  function workData() {
    return { v: 1, tab: st.tab, abc: $('abc').value, chords: $('chords').value, opts: st.opts, tempo: +$('tempo').value, fileSong: st.tab === 'file' ? st.fileSong : null, fileName: st.fileName, seed: st.seed };
  }
  function snapshot() { return Object.assign(workData(), { view: st.view, cloud: st.cloud }); }
  let saveT = 0;
  function save() {
    clearTimeout(saveT);
    saveT = setTimeout(() => { try { localStorage.setItem(LS, JSON.stringify(snapshot())); } catch (e) { /* niente spazio */ } storeUi(); }, 400);
  }

  // ---------- controlli ----------
  function pressed(a, b, on) { $(a).setAttribute('aria-pressed', on); $(b).setAttribute('aria-pressed', !on); }
  function setTab(t) {
    st.tab = t; pressed('tabAbc', 'tabFile', t === 'abc');
    $('paneAbc').hidden = t !== 'abc'; $('paneFile').hidden = t !== 'file';
  }
  // menu a schede, nell'ordine in cui si usano (melodia, accordi, strofe e colore, coro): una scheda alla volta,
  // l'ultima resta salvata. Sul telefono le schede sono una barra in fondo e una scheda si apre come pannello
  // sopra la barra: la partitura resta in vista e cambia mentre si sceglie.
  const PANELS = ['Mel', 'Acc', 'Str', 'Idee', 'Coro', 'Mix'];
  const PANEL_NAMES = { Mel: 'Melodia', Acc: 'Accordi', Str: 'Strofe e colore', Idee: 'Idee armoniche', Coro: 'Coro', Mix: 'Mixer' };
  function setPanel(k, focus) {
    if (!PANELS.includes(k)) k = 'Mel';
    const changed = st.view.panel !== k;
    st.view.panel = k;
    for (const p of PANELS) {
      const on = p === k, t = $('tb' + p);
      t.setAttribute('aria-selected', String(on)); t.tabIndex = on ? 0 : -1;
      $('pn' + p).hidden = !on;
    }
    $('sheetT').textContent = PANEL_NAMES[k];
    if (changed) $('spanels').scrollTop = 0;
    if (focus) $('tb' + k).focus();
  }
  const sheetOn = () => document.documentElement.classList.contains('panel-on');
  let sheetW = null;
  function setSheet(on) {
    const h = document.documentElement, was = sheetOn();
    on = !!on && narrow();
    if (!on) typingOff();
    h.classList.toggle('panel-on', on);
    coverVars();
    if (on && !was) sheetW = closer(() => { sheetW = null; setSheet(false); });
    if (!on && sheetW) { const w = sheetW; sheetW = null; w.destroy(); }
    // aprendo dall'inizio della pagina: il riepilogo (tonalità, strofe, esito) sale sopra il pannello, così ogni
    // scelta si vede subito; chi sta già leggendo la partitura resta dov'è
    if (on && !was) {
      const hd = document.querySelector('.head').getBoundingClientRect(), top = $('side').getBoundingClientRect().top;
      if (hd.top > 0 && hd.bottom > top - 8) window.scrollBy({ top: hd.top - 8, behavior: reducedMotion.matches ? 'auto' : 'smooth' });
    }
  }
  // apre una scheda (e sul telefono il pannello), eventualmente su un controllo
  function openPanel(k, focusId) {
    setPanel(k); save();
    if (narrow()) setSheet(true);
    const el = focusId && $(focusId);
    if (el) { el.focus({ preventScroll: true }); el.scrollIntoView({ block: 'nearest' }); }
  }
  // quanto spazio coprono in basso la barra delle schede (--tb) e, se aperto, il pannello (--bb)
  function coverVars() {
    const h = document.documentElement.style;
    if (!narrow()) { h.removeProperty('--tb'); h.removeProperty('--bb'); return; }
    h.setProperty('--tb', $('stabs').offsetHeight + 'px');
    h.setProperty('--bb', $('side').offsetHeight + 'px');
  }
  // scrivendo nel pannello (ABC, accordi) sul telefono il pannello diventa la pagina: il resto si nasconde e il
  // campo resta nel flusso normale, che è il caso che iPhone gestisce bene (cursore al posto giusto, la pagina
  // scorre da sola per tenerlo sopra la tastiera). Un pannello fisso spostato dietro alla tastiera, come prima,
  // su iPhone disegnava il cursore una riga e mezza più in basso di dove finivano le lettere.
  // Finito di scrivere tutto torna com'era, allo stesso punto della pagina e del pannello.
  const TYPE_SEL = 'textarea, input[type=text], input[type=number]';
  let typingAt = null;
  const typing = () => document.documentElement.classList.contains('typing');
  function typingOn(el) {
    const h = document.documentElement;
    if (h.classList.contains('typing')) return;
    typingAt = { y: window.scrollY, box: $('spanels').scrollTop };
    h.classList.add('typing');
    // il campo in alto nello schermo, con sopra il suo titolo: la tastiera copre la parte bassa
    const r = el.getBoundingClientRect();
    window.scrollTo(0, Math.max(0, window.scrollY + r.top - 64));
  }
  function typingOff() {
    const h = document.documentElement;
    if (!h.classList.contains('typing')) return;
    h.classList.remove('typing');
    const at = typingAt; typingAt = null;
    if (st.redraw) { st.redraw = false; drawScore(); }
    if (at) { $('spanels').scrollTop = at.box; window.scrollTo(0, at.y); }
  }
  const DIFF_HINT = [
    'Salti piccoli, niente note cromatiche raggiunte per salto, tensioni sempre preparate, pochi abbellimenti.',
    'Salti fino alla quinta, note cromatiche per grado congiunto, tensioni preparate o raggiunte per grado.',
    'Più libertà: salti più ampi, tensioni anche non preparate, passaggi cromatici nelle voci.',
  ];
  function setDiff(d) {
    st.opts.diff = d;
    for (let i = 0; i < 3; i++) $('diff' + i).setAttribute('aria-pressed', String(i === d));
    $('diffHint').textContent = DIFF_HINT[d];
  }
  const COLORI = A.LEVELS, CARATTERI = [[0, 'Classico'], [4, 'Inno'], [1, 'Terze'], [2, 'Popolare'], [3, 'A orecchio']], MELV = ['Soprani', 'Contralti', 'Tenori'], STILI = [['homo', 'Insieme'], ['pad', 'Tenuti']], BASSI = [['', 'Come le altre voci'], ['bom', 'Bom bom sui tempi']], POSIZ = [['sotto', 'Sotto'], ['sopra', 'Sopra']];
  // al posto dei menu a tendina (legnosi su iPhone): una fila di tasti, premuto quello scelto. box: un contenitore
  // già nella pagina (Quante strofe, Vocale) o null per crearne uno. .value si legge e si scrive come in un select.
  function mkSelect(label, opts, val, on) {
    const sel = document.createElement('select');
    sel.setAttribute('aria-label', label);
    for (const [v, t] of opts) { const o = document.createElement('option'); o.value = v; o.textContent = t; sel.appendChild(o); }
    sel.value = String(val);
    sel.addEventListener('change', () => on(sel.value));
    return sel;
  }
  function mkKeys(box, label, opts, val, on, cols, id) {
    const g = box || document.createElement('div');
    if (id) g.id = id;
    g.classList.add('seg', 'keys'); g.setAttribute('role', 'group'); g.setAttribute('aria-label', label);
    if (cols) g.style.setProperty('--cols', cols);
    g.innerHTML = '';
    let cur = String(val);
    const btns = opts.map(([v, t]) => {
      const b = document.createElement('button'); b.type = 'button'; b.dataset.v = String(v); b.textContent = t;
      if (g.id) b.id = g.id + '_' + v;
      b.addEventListener('click', () => { if (b.dataset.v === cur) return; g.value = b.dataset.v; on(b.dataset.v); });
      g.appendChild(b); return b;
    });
    Object.defineProperty(g, 'value', { configurable: true, get: () => cur, set: v => { cur = String(v); for (const b of btns) b.setAttribute('aria-pressed', String(b.dataset.v === cur)); } });
    g.value = cur;
    return g;
  }
  // le voci che cantano in una strofa (quattro sì/no; la melodia canta sempre) e come si scrive: coro intero, coro
  // a tre voci con i bassi (part) o voci con l'accompagnamento (red)
  const voc = x => (Array.isArray(x.voci) ? x.voci : [true, true, true, true]).map((b, i) => i === x.mv || b !== false);
  const secV = x => E.secVoices(x.mv, x.pos, voc(x));
  const vociTxt = x => voc(x).map((b, i) => b ? VN[i][0] : '').join('');
  // ---------- ricette per strofa ----------
  // un tocco imposta colore, carattere, stile, bassi e voci che cantano; chi ha la melodia resta com'è. La difficoltà
  // vale per tutto il brano: dopo una ricetta diventa la più facile tra quelle delle ricette in uso.
  const TUTTE = () => [true, true, true, true];
  const RICETTE = [
    { id: 'inno', nome: 'Inno semplice', desc: 'Gli accordi scritti, come negli inni', colore: 0, pop: 4, mode: 'homo', bom: false, voci: TUTTE, diff: 0 },
    { id: 'pop', nome: 'Coro popolare', desc: 'Seconda voce a terze, il basso canta', colore: 1, pop: 2, mode: 'homo', bom: false, voci: TUTTE, diff: 0 },
    { id: 'tre', nome: 'Tre voci', desc: 'Senza una sezione, con i bassi', colore: 1, pop: 1, mode: 'homo', bom: false, voci: mv => mv === 2 ? [false, true, true, true] : [true, true, false, true], diff: 0 },
    { id: 'tenuti', nome: 'Accordi tenuti', desc: 'Le altre voci tengono su una vocale', colore: 2, pop: 0, mode: 'pad', bom: false, voci: TUTTE, diff: 1 },
    { id: 'ricco', nome: 'Arrangiamento ricco', desc: 'Idee armoniche, ritardi, cromatismi', colore: 3, pop: 0, mode: 'homo', bom: false, voci: TUTTE, diff: 1 },
  ];
  const DIFF_PARTI = ['parti facili', 'parti medie', 'parti impegnative'];
  // la ricetta che corrisponde alle scelte della strofa (null: su misura)
  function ricettaDi(x) {
    const on = voc(x).join();
    return RICETTE.find(r => r.colore === (x.colore | 0) && r.pop === (x.pop | 0) && r.mode === (x.mode || 'homo') && r.bom === !!x.bom
      && r.voci(x.mv).map((b, i) => i === x.mv || b).join() === on) || null;
  }
  function usaRicetta(k, r) {
    const sf = st.opts.strofe, x = sf[k];
    if (ricettaDi(x) === r) return;
    const prev = { strofe: sf.map(o => Object.assign({}, o, { voci: voc(o) })), diff: st.opts.diff, padSyl: st.opts.padSyl };
    Object.assign(x, { colore: r.colore, pop: r.pop, mode: r.mode, bom: r.bom, voci: r.voci(x.mv).map((b, i) => i === x.mv || b) });
    if (r.mode === 'pad' && !st.opts.padSyl) st.opts.padSyl = 'Uh';
    const ds = sf.map(ricettaDi).filter(Boolean).map(o => o.diff), d = ds.length ? Math.min(...ds) : st.opts.diff;
    const dCh = d !== st.opts.diff;
    if (dCh) setDiff(d);
    $('padSyl').value = st.opts.padSyl;
    strofeUi(); vociUi(); run(); refocus('#ric' + k + '_' + r.id);
    toastAct((sf.length > 1 ? 'Strofa ' + (k + 1) + ': ' : '') + r.nome + (dCh ? '; ' + DIFF_PARTI[d] + (sf.length > 1 ? ' in tutto il brano' : '') : '') + '.', 'Annulla', () => {
      st.opts.strofe = prev.strofe; st.opts.padSyl = prev.padSyl; $('padSyl').value = prev.padSyl;
      setDiff(prev.diff); strofeUi(); vociUi(); save(); run();
    }, 6000);
  }
  // il colore di una strofa (dalle Avanzate o dalla scheda Idee); passando a Semplice si può annullare
  function setColore(k, v) {
    const sf = st.opts.strofe, x = sf[k];
    if (!x || (x.colore | 0) === v) return;
    const prev = harmSnap(), was = x.colore;
    x.colore = v; run();
    if (!x.colore && was) harmUndo(prev, (sf.length > 1 ? 'Strofa ' + (k + 1) + ' in' : 'Colore') + ' Semplice: restano gli accordi scritti, senza idee armoniche.', 'Annulla', true);
  }
  // riassunto delle scelte avanzate di una strofa, nel titolo del pannello piegato
  const advSum = x => [COLORI[x.colore | 0], (CARATTERI.find(c => c[0] === (x.pop | 0)) || CARATTERI[0])[1], x.mode === 'pad' ? 'Tenuti' : 'Insieme',
    'melodia ai ' + MELV[x.mv].toLowerCase(), voc(x).every(Boolean) ? '4 voci' : vociTxt(x).split('').join(' ')].concat(x.bom ? ['bom bom'] : []).join(' · ');
  // dopo aver ridisegnato le strofe il fuoco torna sul menu o sul pulsante appena usato
  const refocus = sel => { const el = $('strofe').querySelector(sel); if (el) el.focus({ preventScroll: true }); };
  function strofeUi() {
    const sf = st.opts.strofe, box = $('strofe');
    $('nStrofe').value = String(sf.length);
    // ridisegnando, il fuoco resta sul tasto che l'aveva (la tastiera e VoiceOver non ripartono da capo)
    const fa = document.activeElement, fid = fa && box.contains(fa) ? fa.id : '';
    box.innerHTML = '';
    // ogni strofa in un riquadro, con l'etichetta sopra ogni menu: colore e carattere, chi ha la melodia e lo stile,
    // le voci che cantano, poi i bassi (o, con meno voci e l'accompagnamento, l'armonia sotto o sopra la melodia)
    // un'etichetta sopra ogni fila di tasti (un div, non un label: un label passerebbe il tocco al primo tasto)
    const field = (lab, el, wide) => {
      const f = document.createElement('div'); f.className = 'sf' + (wide ? ' wide' : '');
      const t = document.createElement('span'); t.textContent = lab; t.setAttribute('aria-hidden', 'true');
      f.append(t, el); return f;
    };
    sf.forEach((x, k) => {
      const w = ' della strofa ' + (k + 1);
      const card = document.createElement('div'); card.className = 'scard';
      card.setAttribute('role', 'group'); card.setAttribute('aria-label', 'Strofa ' + (k + 1));
      const tt = document.createElement('div'); tt.className = 'stit'; tt.textContent = 'Strofa ' + (k + 1);
      // le ricette: un pulsante per ognuna, premuto quello che corrisponde alle scelte della strofa
      const rNow = ricettaDi(x);
      const ric = document.createElement('div'); ric.className = 'ric'; ric.setAttribute('role', 'group'); ric.setAttribute('aria-label', 'Ricetta' + w);
      for (const r of RICETTE) {
        const b = document.createElement('button'); b.type = 'button'; b.id = 'ric' + k + '_' + r.id;
        b.setAttribute('aria-pressed', String(rNow === r));
        const n = document.createElement('span'); n.textContent = r.nome;
        const sm = document.createElement('small'); sm.textContent = r.desc;
        b.append(n, sm);
        b.addEventListener('click', () => usaRicetta(k, r));
        ric.appendChild(b);
      }
      // i menu di prima, nel pannello Avanzate (piegato; resta aperto se lo apri)
      const adv = document.createElement('details'); adv.className = 'sadv';
      const ao = st.view.advOpen || [];
      adv.open = !!ao[k];
      const su = document.createElement('summary');
      const st1 = document.createElement('span'); st1.className = 'sat'; st1.textContent = 'Avanzate';
      const st2 = document.createElement('span'); st2.className = 'ssum'; st2.textContent = advSum(x);
      su.append(st1, st2);
      adv.addEventListener('toggle', () => { const a = (st.view.advOpen || []).slice(); a[k] = adv.open; st.view.advOpen = a; save(); });
      const grid = document.createElement('div'); grid.className = 'sgrid';
      grid.append(
        field('Colore', mkKeys(null, 'Colore' + w, COLORI.map((c, i) => [i, c]), x.colore | 0, v => setColore(k, +v), 3, 'kCol' + k), true),
        // carattere: dal coro classico al canto popolare (la seconda voce a terze, il basso che canta una linea,
        // poi quinte parallele e sensibile libere); Inno (valore 4, dopo Classico) è la scrittura degli inni
        field('Carattere', mkKeys(null, 'Carattere' + w, CARATTERI, x.pop | 0, v => { x.pop = +v; run(); }, 3, 'kCar' + k), true),
        field('Melodia ai', mkKeys(null, 'Melodia' + w, MELV.map((c, i) => [i, c]), x.mv, v => { x.mv = +v; strofeUi(); vociUi(); run(); refocus('#kMel' + k + '_' + v); }, 3, 'kMel' + k), true),
        field('Stile', mkKeys(null, 'Stile' + w, STILI, x.mode || 'homo', v => { x.mode = v; run(); }, 2, 'kSti' + k), true));
      // le voci che cantano in questa strofa: un pulsante per sezione, acceso se canta; chi ha la melodia canta sempre
      const on = voc(x), sv = secV(x);
      {
        const f = document.createElement('div'); f.className = 'sf wide svoci';
        const lb = document.createElement('span'); lb.textContent = 'Voci che cantano'; lb.id = 'svocL' + k;
        const row = document.createElement('div'); row.className = 'vsel'; row.setAttribute('role', 'group'); row.setAttribute('aria-labelledby', 'svocL' + k);
        for (let i = 0; i < 4; i++) {
          const b = document.createElement('button'); b.type = 'button'; b.id = 'sv' + k + '_' + i;
          b.style.setProperty('--vc', 'var(--v' + i + ')');
          const mel = i === x.mv;
          b.setAttribute('aria-pressed', String(on[i]));
          if (mel) b.setAttribute('aria-disabled', 'true');
          b.setAttribute('aria-label', VN[i] + w + (mel ? ': cantano la melodia' : on[i] ? ': cantano' : ': tacciono'));
          const n = document.createElement('span'); n.className = 'n'; n.textContent = VN[i];
          const sm = document.createElement('small'); sm.textContent = mel ? 'melodia' : on[i] ? 'cantano' : 'tacciono';
          b.append(n, sm);
          b.addEventListener('click', () => {
            if (mel) { toast('I ' + VN[i].toLowerCase() + ' hanno la melodia: per farli tacere dai la melodia a un\'altra sezione.'); return; }
            const nv = voc(x).slice(); nv[i] = !nv[i]; x.voci = nv;
            strofeUi(); vociUi(); run(); refocus('#sv' + k + '_' + i);
          });
          row.appendChild(b);
        }
        f.append(lb, row);
        // come si scrive con queste voci (una riga, solo con meno di quattro)
        const nOn = on.filter(Boolean).length;
        if (nOn < 4) {
          const nt = document.createElement('p'); nt.className = 'vnote';
          nt.textContent = nOn === 1 ? 'Solo la melodia.'
            : sv.part ? 'Coro a tre voci senza accompagnamento: i bassi fanno il basso, le altre voci completano l\'accordo.'
              : 'Voci per cantare con l\'accompagnamento: prendono la terza e la settima, il basso lo suona lo strumento.';
          f.appendChild(nt);
        }
        grid.appendChild(f);
      }
      if (sv.red && on.filter(Boolean).length > 1) {
        // con meno voci: le voci armonizzano sotto o sopra la melodia
        const f = document.createElement('div'); f.className = 'sf wide spos';
        const lb = document.createElement('span'); lb.textContent = 'Armonia'; lb.id = 'sposL' + k;
        const seg = document.createElement('div'); seg.className = 'seg'; seg.setAttribute('role', 'group'); seg.setAttribute('aria-labelledby', 'sposL' + k);
        seg.setAttribute('aria-label', 'Voci sotto o sopra la melodia' + w);
        for (const [val, txt] of POSIZ) {
          const b = document.createElement('button'); b.type = 'button'; b.textContent = txt + ' la melodia';
          b.setAttribute('aria-pressed', String((x.pos === 'sopra' ? 'sopra' : 'sotto') === val));
          b.addEventListener('click', () => { if ((x.pos || 'sotto') === val) return; x.pos = val; strofeUi(); run(); });
          seg.appendChild(b);
        }
        f.append(lb, seg); grid.appendChild(f);
      } else if (!sv.red) {
        // bom bom: i bassi battono i tempi su «bom» (con il coro, anche a tre voci: con l'accompagnamento il basso non c'è)
        grid.appendChild(field('Bassi', mkKeys(null, 'Bassi' + w, BASSI, x.bom ? 'bom' : '', v => { x.bom = v === 'bom'; run(); }, 2, 'kBas' + k), true));
      }
      adv.append(su, grid);
      card.append(tt, ric, adv);
      box.appendChild(card);
    });
    $('padRow').hidden = !sf.some(x => x.mode === 'pad');
    if (fid && $(fid)) $(fid).focus({ preventScroll: true });
    const base = st.tab === 'abc' ? st.abcSong : st.fileSong, nv = (base && base.verses) || 1;
    $('strofeHint').textContent = nv > 1
      ? 'Il testo ha ' + nv + ' strofe' + (sf.length < nv ? ': scegli ' + nv + ' per cantarle tutte.' : '.') + (sf.length > nv ? ' Le strofe in più ripetono il testo della prima.' : '')
      : (sf.length > 1 ? 'Il testo ha una strofa sola: le altre la ripetono. Per testi diversi aggiungi altre righe w: sotto la musica.' : 'La melodia si può ripetere per più strofe, ognuna con il suo colore e la melodia a una sezione diversa.');
  }
  // ---------- estensioni delle voci (chi canta si sceglie per ogni strofa) ----------
  // si possono togliere voci in ogni strofa (per esempio soprani, contralti e bassi nella prima e tutti nella
  // seconda, o solo una seconda voce sotto la melodia di un brano pop) e dare a ogni voce la propria estensione
  const NMIN = 33, NMAX = 88, VSPAN = 5;
  const DUO = [41, 65]; // basso-baritono: Fa2–Fa4
  // «in tutte le strofe», «nelle strofe 1 e 3», «non canta»
  const strofeList = ks => ks.length === 1 ? 'nella strofa ' + ks[0] : 'nelle strofe ' + ks.slice(0, -1).join(', ') + ' e ' + ks[ks.length - 1];
  function vociUi() {
    const v = st.opts.voci, box = $('voci'), vs = E.voiceSetup(st.opts.preset, v), sf = st.opts.strofe;
    box.innerHTML = '';
    for (const t of ['', 'Da', 'A']) { const h = document.createElement('span'); h.className = 'vh'; h.textContent = t; box.appendChild(h); }
    for (let i = 0; i < 4; i++) {
      const singK = sf.map((x, k) => voc(x)[i] ? k + 1 : 0).filter(Boolean), melK = sf.map((x, k) => x.mv === i ? k + 1 : 0).filter(Boolean);
      const lab = document.createElement('span'); lab.className = 'vname';
      lab.textContent = VN[i];
      const note = !singK.length ? 'non cantano' : melK.length === sf.length ? 'cantano la melodia'
        : [singK.length === sf.length ? (sf.length > 1 ? 'in tutte le strofe' : '') : 'cantano ' + strofeList(singK), melK.length ? 'melodia ' + strofeList(melK) : ''].filter(Boolean).join('; ');
      if (note) { const sm = document.createElement('small'); sm.textContent = note; lab.appendChild(sm); }
      const r = vs.ranges[i], sings = singK.length > 0;
      const opts = (a, b) => { const o = []; for (let m = a; m <= b; m++) o.push([m, T.noteName(m)]); return o; };
      const setR = (lo, hi) => {
        const pr = vs.preset.ranges[i];
        v.ranges[i] = lo === pr[0] && hi === pr[1] ? null : [lo, hi];
        vociChanged();
      };
      const lo = mkSelect('Nota più grave dei ' + VN[i].toLowerCase(), opts(NMIN, NMAX - VSPAN), r[0], x => setR(+x, Math.max(r[1], +x + VSPAN)));
      const hi = mkSelect('Nota più acuta dei ' + VN[i].toLowerCase(), opts(NMIN + VSPAN, NMAX), r[1], x => setR(Math.min(r[0], +x - VSPAN), +x));
      lo.disabled = hi.disabled = !sings;
      if (v.ranges[i]) lo.classList.add('own'), hi.classList.add('own');
      box.append(lab, lo, hi);
    }
    $('vociStd').hidden = !v.ranges.some(Boolean);
    const less = sf.some(x => voc(x).includes(false));
    $('vociAll').hidden = !less;
    $('vociHint').textContent = !less
      ? 'Canta tutto il coro in ogni strofa. Chi canta si sceglie per ogni strofa nella scheda Strofe (per esempio solo soprani, contralti e bassi nella prima); l\'estensione di ogni voce si cambia qui.'
      : 'Chi canta si sceglie per ogni strofa nella scheda Strofe. Con tre voci, bassi compresi, si scrive per coro senza accompagnamento: i bassi fanno il basso. Con meno voci, o tre senza bassi, si scrive per cantare con l\'accompagnamento: le voci prendono la terza e la settima o la nota di colore, quasi mai la fondamentale, e niente basso walking né passaggi cromatici.';
  }
  function vociChanged() { vociUi(); strofeUi(); run(); }
  // in tutte le strofe solo la melodia e i bassi (una seconda voce sotto la melodia, con l'accompagnamento)
  function vociDuo() {
    const v = st.opts.voci;
    for (const x of st.opts.strofe) x.voci = [false, false, false, true];
    if (!v.ranges[3]) v.ranges[3] = DUO.slice();
    vociChanged();
  }
  // ---------- la melodia nell'estensione della sezione che la canta ----------
  // l'ottava di ogni strofa è automatica; se non basta si propone una tonalità sola per tutto il brano,
  // la più vicina (meno semitoni, poi meno alterazioni), oppure le estensioni complete
  function fitCheck(base) {
    const preset = E.PRESETS[st.opts.preset] ? st.opts.preset : 'amatoriale';
    const r = A.proposeKey(base, st.opts.strofe, E.voiceSetup(preset, st.opts.voci).ranges, st.opts.transpose);
    let prop = null;
    if (r.better && r.best.out === 0) prop = { t: r.best.t, key: r.best.key };
    else if (r.now.out > 0 && preset !== 'esteso') {
      const re = A.proposeKey(base, st.opts.strofe, E.voiceSetup('esteso', st.opts.voci).ranges, st.opts.transpose);
      if (re.best.out === 0) prop = { t: re.now.out === 0 ? st.opts.transpose : re.best.t, key: re.now.out === 0 ? re.now.key : re.best.key, preset: 'esteso' };
    }
    return { now: r.now, prop, base, sus: A.octaveSuspects(base.melody) };
  }
  // per ogni strofa con note fuori: le note più grave e più acuta della melodia (trasposta, nell'ottava scelta)
  // e l'estensione di chi la canta
  function fitSpan(f) {
    const ranges = E.voiceSetup(st.opts.preset, st.opts.voci).ranges, ps = f.base.melody.filter(n => n.midi != null).map(n => n.midi + (st.opts.transpose || 0));
    if (!ps.length) return [];
    const lo = Math.min(...ps), hi = Math.max(...ps);
    return f.now.verses.filter(v => v.low || v.high).map(v => ({ k: v.k, mv: v.mv, lo: lo + v.oct, hi: hi + v.oct, r: ranges[v.mv] }));
  }
  // «batt. 5» o «batt. 5–6» per un gruppo di note
  const barSpan = (song, a, b) => {
    const n = t => E.posLabel(song, t).replace(/ \(.*\)$/, '').replace('batt. ', '');
    const x = n(a), y = n(Math.max(a, b - 1));
    return 'batt. ' + (x === y ? x : x + '–' + y);
  };
  const OTT = ['', 'un\'ottava', 'due ottave', 'tre ottave', 'quattro ottave'];
  const IVN = ['', 'un semitono', 'un tono', 'una terza minore', 'una terza maggiore', 'una quarta', 'un tritono', 'una quinta', 'una sesta minore', 'una sesta maggiore', 'una settima minore', 'una settima maggiore'];
  const spanTxt = n => { const o = Math.floor(n / 12), r = n % 12; return !o ? IVN[r] : !r ? OTT[o] : OTT[o] + ' e ' + IVN[r]; };
  // nome della nota con le alterazioni della tonalità del brano (trasposto)
  const nmK = m => T.noteName(m, T.spellInKey(m, st.song ? st.song.key.fifths : 0));
  // le note forse nell'ottava sbagliata, da aprire nell'editor già scelte (oct < 0: da abbassare)
  function susOpen(dir) {
    const f = st.fit, g = f && f.sus ? f.sus.filter(x => Math.sign(x.oct) === dir) : [];
    if (!g.length) return;
    const n = g.reduce((a, x) => a + x.n, 0), two = g.some(x => Math.abs(x.oct) > 1);
    openEditor(false, null, {
      select: g.map(x => [x.start, x.end]),
      hint: (n === 1 ? '1 nota scelta' : n + ' note scelte') + ': ascoltale e, se sono nell\'ottava sbagliata, tocca 8ª' + (dir < 0 ? '↓' : '↑') + (two ? ' (anche due volte)' : '') + '.',
    });
  }
  // allarga l'estensione di chi canta la melodia quanto basta per tutte le sue note
  function fitWiden() {
    const f = st.fit; if (!f) return;
    const v = st.opts.voci;
    for (const x of fitSpan(f)) v.ranges[x.mv] = [Math.max(NMIN, Math.min(x.r[0], x.lo)), Math.min(NMAX, Math.max(x.r[1], x.hi))];
    vociChanged();
    toast('Estensione allargata: la trovi nella scheda Coro, sotto «Estensione delle voci».');
  }
  const VSEZ = ['soprani', 'contralti', 'tenori', 'bassi'];
  function semis(t) {
    const a = Math.abs(t), d = t > 0 ? ' sopra' : ' sotto';
    return (a === 1 ? 'mezzo tono' : a === 2 ? 'un tono' : a === 3 ? 'un tono e mezzo' : a + ' semitoni') + d;
  }
  const outNotes = (n, one, many) => n + (n === 1 ? ' nota troppo ' + one : ' note troppo ' + many);
  function fitUi() {
    const box = $('fit'), msg = $('fitMsg'), f = st.fit;
    msg.innerHTML = '';
    $('strDot').hidden = !(f && (f.prop || f.now.out > 0 || (f.sus && f.sus.length)));
    $('transHint').textContent = '';
    if (!f) { box.hidden = true; return; }
    const many = f.now.verses.length > 1, lines = [];
    for (const v of f.now.verses) {
      const who = (many ? 'Strofa ' + (v.k + 1) + ': melodia ai ' : 'Melodia ai ') + VSEZ[v.mv];
      const bad = [v.high ? outNotes(v.high, 'acuta', 'acute') : '', v.low ? outNotes(v.low, 'grave', 'gravi') : ''].filter(Boolean).join(' e ');
      if (bad) lines.push(who + (v.oct ? (v.oct < 0 ? ' un\'ottava sotto' : ' un\'ottava sopra') : '') + ': ' + bad + '.');
      else if (v.oct) lines.push(who + (v.oct < 0 ? ' un\'ottava sotto' : ' un\'ottava sopra') + ', così sta nella loro estensione.');
    }
    const cur = st.opts.transpose, keyNow = cur ? E.transposeSong(Object.assign({}, f.base, { melody: [], chords: [] }), cur).key : f.base.key;
    let act = '';
    if (f.prop) {
      const p = f.prop, k = T.keyName(p.key);
      if (p.preset) {
        lines.push('Con una tonalità sola non entra tutta. Con le estensioni complete sì' + (p.t !== cur ? ', ' + semis(p.t - cur) + ' (in ' + k + ').' : '.'));
        act = p.t !== cur ? 'Estensioni complete e ' + k : 'Usa le estensioni complete';
      } else {
        lines.push('Proposta: ' + (p.t === 0 ? 'tornare alla tonalità originale (' + k + ')' : semis(p.t - cur) + ', in ' + k) + ': la melodia entra in tutte le strofe.');
        act = 'Trasporta in ' + k;
        $('transHint').textContent = 'Consigliata: ' + (p.t > 0 ? '+' : '') + p.t + ' (' + k + '), perché la melodia stia nell\'estensione in tutte le strofe. La proposta è anche nella scheda Strofe.';
      }
    } else if (f.now.out > 0) {
      // perché nessuna tonalità basta: la melodia è più ampia dell'estensione di chi la canta
      const wide = fitSpan(f).filter(x => x.hi - x.lo > x.r[1] - x.r[0]);
      if (wide.length) {
        const x = wide[0], nm = VSEZ[x.mv];
        lines.push('Nessuna tonalità basta: la melodia va da ' + nmK(x.lo) + ' a ' + nmK(x.hi) + ' (' + spanTxt(x.hi - x.lo) + '), più dell\'estensione dei ' + nm + ' (' + nmK(x.r[0]) + '–' + nmK(x.r[1]) + ', ' + spanTxt(x.r[1] - x.r[0]) + ').');
        lines.push(f.sus && f.sus.length ? 'Controlla prima le note segnalate qui sotto. Se la melodia è giusta così (la canta un solista che ci arriva), allarga l\'estensione dei ' + nm + ': l\'avviso sparisce e le altre voci non cambiano.'
          : 'Se la melodia è giusta così (la canta un solista che ci arriva), allarga l\'estensione dei ' + nm + ': l\'avviso sparisce e le altre voci non cambiano. Altrimenti correggi la melodia nell\'editor.');
      } else lines.push('Nessuna tonalità fa entrare tutta la melodia in tutte le strofe: prova a darla a un\'altra sezione, allarga l\'estensione nella scheda Coro o lascia qualche nota fuori.');
    } else if (cur) {
      lines.push('Brano trasposto ' + semis(cur) + ' (' + T.keyName(keyNow) + '): la melodia sta nell\'estensione in tutte le strofe.');
    }
    // note forse nell'ottava sbagliata (salti di più di un'ottava)
    const sus = f.sus || [], dn = sus.filter(x => x.oct < 0), up = sus.filter(x => x.oct > 0);
    const cnt = g => g.reduce((a, x) => a + x.n, 0);
    if (sus.length) {
      const bars = [...new Set(sus.map(x => barSpan(f.base, x.start, x.end)))];
      lines.push('Salti di più di un\'ottava nella melodia (' + bars.slice(0, 4).join(', ') + (bars.length > 4 ? '…' : '') + '): forse ' + (cnt(sus) === 1 ? 'una nota è scritta' : cnt(sus) + ' note sono scritte') + ' nell\'ottava sbagliata. Aprile nell\'editor già scelte, ascoltale e spostale di un\'ottava se serve.');
    }
    for (const l of lines) { const q = document.createElement('p'); q.textContent = l; msg.appendChild(q); }
    box.hidden = !lines.length;
    box.classList.toggle('ok', !f.prop && f.now.out === 0 && !sus.length);
    const wideBtn = !f.prop && f.now.out > 0 ? fitSpan(f)[0] : null;
    $('fitApply').hidden = !act;
    $('fitApply').textContent = act || '';
    $('fitEdDn').hidden = !dn.length; $('fitEdDn').textContent = 'Nell\'editor: ' + (cnt(dn) === 1 ? '1 nota' : cnt(dn) + ' note') + ' forse troppo acut' + (cnt(dn) === 1 ? 'a' : 'e');
    $('fitEdUp').hidden = !up.length; $('fitEdUp').textContent = 'Nell\'editor: ' + (cnt(up) === 1 ? '1 nota' : cnt(up) + ' note') + ' forse troppo grav' + (cnt(up) === 1 ? 'e' : 'i');
    $('fitWide').hidden = !wideBtn; if (wideBtn) $('fitWide').textContent = 'Allarga l\'estensione dei ' + VSEZ[wideBtn.mv];
    $('fitDo').hidden = !(act || dn.length || up.length || wideBtn);
  }
  function setStrofe(n) {
    const sf = st.opts.strofe;
    while (sf.length < n) { const o = sf[sf.length - 1]; sf.push(Object.assign({}, o, { voci: voc(o) })); }
    sf.length = n;
    strofeUi();
  }
  // un piano tipico per le strofe: si parte semplici, la melodia passa ai tenori, il finale è il più ricco
  function plan() {
    const prev = harmSnap();
    planSet(); strofeUi(); run();
    if (Object.keys(prev.choices).length) harmUndo(prev, 'Piano proposto: colori nuovi e scelte delle idee fatte a mano azzerate.', 'Annulla', true);
  }
  function planSet() {
    const n = st.opts.strofe.length;
    // colori: 2 Colorito, 3 Ricco
    const P = n === 1 ? [[3, 0, 'homo']] : n === 2 ? [[2, 0, 'homo'], [3, 0, 'homo']]
      : [[2, 0, 'homo']].concat(Array.from({ length: n - 2 }, (_, i) => i % 2 === 0 ? [3, 2, 'homo'] : [2, 0, 'pad']), [[3, 0, 'homo']]);
    // le voci che cantano restano quelle di ogni strofa; la melodia passa ai tenori solo se cantano e se la strofa
    // non è per voci con l'accompagnamento (lì resta a chi la canta), e le voci restano sotto o sopra com'erano
    const old = st.opts.strofe;
    st.opts.strofe = P.map(([colore, mv, mode], k) => {
      const o = old[Math.min(k, old.length - 1)], on = voc(o);
      const keep = secV(o).red || !on[mv];
      return { colore, mv: keep ? o.mv : mv, mode, pos: o.pos === 'sopra' ? 'sopra' : 'sotto', pop: o.pop | 0, bom: !!o.bom, voci: on };
    });
    if (P.some(p => p[2] === 'pad') && !st.opts.padSyl) st.opts.padSyl = 'Mm';
    st.opts.choices = {};
  }
  // brano nuovo: tante strofe quante ne ha il testo, tutte semplici (gli accordi scritti, senza idee armoniche):
  // colori e voci si scelgono nella scheda Strofe o con "Proponi un piano"; scelte a mano azzerate
  function newSongStrofe(base) {
    const n = Math.max(1, Math.min(6, (base && base.verses) || 1));
    st.opts.choices = {};
    const pos = st.opts.strofe[0] && st.opts.strofe[0].pos === 'sopra' ? 'sopra' : 'sotto', pop = st.opts.strofe[0] ? st.opts.strofe[0].pop | 0 : 0;
    const bom = !!(st.opts.strofe[0] && st.opts.strofe[0].bom);
    // le voci che cantano: quelle della prima strofa di prima, in tutte (la melodia ai soprani canta comunque)
    const voci = st.opts.strofe[0] ? voc(st.opts.strofe[0]) : [true, true, true, true];
    st.opts.strofe = Array.from({ length: n }, () => ({ colore: 0, mv: 0, mode: 'homo', pos, pop, bom, voci: voci.slice() }));
    strofeUi();
  }
  // le azioni che tolgono le idee armoniche (strofe tornate in Semplice, scelte fatte a mano azzerate) lo dicono
  // sempre, con un pulsante che rimette com'era
  const harmSnap = () => ({ strofe: st.opts.strofe.map(x => Object.assign({}, x)), choices: Object.assign({}, st.opts.choices) });
  const colNames = sf => [...new Set(sf.filter(x => x.colore > 0).map(x => COLORI[x.colore]))];
  function harmLost(prev) {
    const now = st.opts.strofe;
    const lowered = prev.strofe.some((x, k) => (x.colore | 0) > ((now[Math.min(k, now.length - 1)] || {}).colore | 0));
    const keys = Object.keys(prev.choices).filter(k => st.opts.choices[k] !== prev.choices[k]);
    return { lowered, keys };
  }
  // exact: rimette proprio le strofe di prima; altrimenti (brano nuovo) i loro colori sulle strofe di adesso
  function harmUndo(prev, msg, label, exact) {
    toastAct(msg, label, () => {
      if (exact) st.opts.strofe = prev.strofe;
      else st.opts.strofe = st.opts.strofe.map((x, k) => { const o = prev.strofe[Math.min(k, prev.strofe.length - 1)]; return Object.assign({}, x, { colore: o.colore, mv: o.mv, mode: o.mode }); });
      st.opts.choices = prev.choices;
      strofeUi(); save(); run();
      toast(exact ? 'Rimesso com\'era' : 'Rimessi i colori di prima: ' + colNames(st.opts.strofe).join(', '));
    });
  }
  function newSongNotice(prev) {
    const l = harmLost(prev);
    if (!l.lowered) return;
    const was = colNames(prev.strofe);
    harmUndo(prev, 'Brano nuovo: tutte le strofe in Semplice, senza idee armoniche (prima ' + was.join(', ') + ').', was.length === 1 ? 'Rimetti ' + was[0] : 'Rimetti i colori', false);
  }
  function fillTranspose(song) {
    const sel = $('transpose'), cur = st.opts.transpose;
    sel.innerHTML = '';
    for (let k = -6; k <= 6; k++) {
      const o = document.createElement('option');
      o.value = k;
      const key = song ? T.keyFromTonic(T.mod(T.keyTonic(song.key) + k, 12), song.key.mode) : null;
      o.textContent = (k > 0 ? '+' + k : k === 0 ? '0' : String(k)) + (key ? ' · ' + T.keyName(key) : '') + (k === 0 ? ' (originale)' : '');
      sel.appendChild(o);
    }
    sel.value = String(cur);
  }

  // ---------- costruzione del brano ----------
  // i finali 1° e 2° ([1 [2) si scrivono per intero prima di leggere la melodia; i ritornelli semplici |: :|
  // restano come sono, perché la ripetizione la fanno già le strofe (js/ritornelli.js, lo stesso di Ripassa)
  let ritAvvisato = null;
  function readABC(txt) {
    let ex = null;
    if (S.ritornelli) {
      try {
        const s0 = P.parseABC(txt), head = txt.split(/^K:.*$/m)[0] + ((/^K:.*$/m.exec(txt) || [''])[0]);
        ex = S.ritornelli.expand(txt, { soloFinali: true, strofe: true, full: s0.meter.num * 16 / s0.meter.den, barLen: t => P.parseABC(head + '\n' + t).end });
      } catch (e) { ex = null; }
    }
    const song = P.parseABC(ex && ex.changed ? ex.abc : txt);
    if (ex && (ex.changed || ex.warn.length) && ritAvvisato !== txt) {
      ritAvvisato = txt;
      setTimeout(() => toast((ex.changed ? 'Finali 1° e 2°: li ho scritti per intero, nell\'ordine in cui si cantano. ' : '') + ex.warn.join(' '), 6000), 300);
    }
    return song;
  }
  function baseSong() {
    if (st.tab === 'abc') {
      const txt = $('abc').value;
      if (txt !== st.abcFor) {
        st.abcSong = readABC(txt); st.abcFor = txt;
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
    clearTimeout(runT); setDue(false);
    const resume = synth.playing ? synth.position() : null;
    const msg = $('chordMsg');
    msg.textContent = ''; msg.className = 'msg';
    let base;
    try { base = baseSong(); } catch (e) { showEmpty('Non riesco a leggere la melodia: ' + e.message); return; }
    if (!base || !base.melody.length) { showEmpty(st.tab === 'file' ? 'Carica un file con la melodia.' : 'Scrivi la melodia in ABC.'); return; }
    if (st.pendingNew) { const prev = harmSnap(); st.pendingNew = false; newSongStrofe(base); newSongNotice(prev); }
    const sig = base.title + '|' + base.key.fifths + base.key.mode;
    if (sig !== lastKeyFor) { lastKeyFor = sig; fillTranspose(base); }
    if (st.baseTempoFor !== base) { st.baseTempoFor = base; if (base.tempo) $('tempo').value = base.tempo; }
    const cl = P.parseChordLine($('chords').value, base);
    const notes = base.warnings.concat(cl.errors);
    if (notes.length) msg.textContent = notes.join(' · ');
    // un avviso sugli accordi si vede anche con un'altra scheda aperta: un pallino su "Accordi"
    $('accDot').hidden = !notes.length;
    if (!cl.chords.length) { msg.className = 'msg info'; msg.textContent = (notes.length ? notes.join(' · ') + ' · ' : '') + 'Scrivi gli accordi qui sopra: senza accordi canta solo la melodia.'; }
    const tempo = Math.max(30, Math.min(240, +$('tempo').value || base.tempo || 90));
    st.fit = fitCheck(base);
    let song = Object.assign({}, base, { chords: cl.chords, tempo });
    song = E.transposeSong(song, st.opts.transpose);
    // la riga degli accordi resta nella tonalità originale: con il brano trasportato lo si dice
    if (st.opts.transpose && cl.chords.length && !notes.length) {
      msg.className = 'msg info';
      msg.textContent = 'Accordi scritti nella tonalità originale (' + T.keyName(base.key) + '): nella partitura e nell\'editor sono trasportati in ' + T.keyName(song.key) + '.';
    }
    const vs = E.voiceSetup(st.opts.preset, st.opts.voci);
    const arr = A.arrange(song, { strofe: st.opts.strofe, ranges: vs.ranges, red: vs.red, choices: st.opts.choices, seed: st.seed });
    song = arr.song;
    st.song = song; st.arr = arr;
    st.res = E.harmonize(song, { sections: arr.sections, preset: st.opts.preset, inv: st.opts.inv, seed: st.seed, padSyl: st.opts.padSyl, diff: st.opts.diff, voci: st.opts.voci });
    // l'audio del brano si calcola subito, a pezzi: quando si tocca ▶ è già pronto
    synth.prepare(st.res.voices, song.tempo);
    if (st.at >= song.end) st.at = 0;
    render();
    if (resume != null && resume < song.end) play(onsetAt(resume));
    basiCount(); singUi();
    save();
  }
  // le modifiche si applicano da sole poco dopo; "Aggiorna" (sempre in vista) le applica subito ed è evidenziato
  // finché ce n'è una in attesa
  let runT = 0, updT = 0;
  function setDue(on) { for (const id of ['upd', 'sheetUpd']) { const b = $(id); if (b) b.classList.toggle('due', on); } }
  const runSoon = (ms) => { clearTimeout(runT); setDue(true); runT = setTimeout(run, ms == null ? 650 : ms); };
  function updNow() {
    run();
    for (const id of ['upd', 'sheetUpd']) { const b = $(id); b.classList.add('done'); b.querySelector('span').textContent = 'Aggiornata'; }
    clearTimeout(updT);
    updT = setTimeout(() => { for (const id of ['upd', 'sheetUpd']) { const b = $(id); b.classList.remove('done'); b.querySelector('span').textContent = 'Aggiorna'; } }, 1400);
  }

  // ---------- partitura ----------
  function showEmpty(t) {
    halt();
    $('score').innerHTML = '';
    const d = document.createElement('div'); d.className = 'empty'; d.textContent = t;
    $('score').appendChild(d);
    $('checks').innerHTML = ''; $('ladder').innerHTML = ''; $('facts').textContent = ''; $('abcOut').textContent = '';
    st.res = null; st.arr = null; st.map = []; st.systems = []; sysBoxes = null; st.fit = null;
    qualEl.hidden = true;
    ideasUi(); fitUi(); storeUi();
  }
  const ZOOMS = [0.45, 0.5, 0.6, 0.7, 0.8, 0.9, 1, 1.15, 1.3, 1.5];
  const ZMIN = 0.45, ZMAX = 1.5, ZFIT_MIN = 0.5;
  const effZoom = () => st.view.zoom === 'auto' ? (st.fitZoom || 1) : st.view.zoom;
  // larghezza "di disegno": più piccolo lo zoom, più largo il disegno, che poi viene rimpicciolito per stare nello schermo
  function staffWidth(z) {
    const el = $('score'), cs = getComputedStyle(el);
    const inner = el.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight) - 10;
    return Math.round(Math.max(200, Math.min(1100, inner) / z));
  }
  function viewOpts() {
    const L = st.view.layout;
    return { staves: L === 'short' ? 2 : 4, lyricsFor: L === 'full' ? null : 'mel' };
  }
  // larghezza stimata di ogni battuta (in unità di disegno), da quante note vi attaccano e dal testo sotto
  let widthsKey = null, widths = [];
  function barWidths() {
    const key = st.res && st.res.voices;
    if (widthsKey === key && widths.layout === st.view.layout) return widths;
    const song = st.song, vo = viewOpts();
    const M = st.res.voices.map(ev => X.measures(song, ev)), sing = X.sings(st.res);
    widths = M[0].out.map((_, b) => {
      const on = new Map();
      M.forEach((m, v) => {
        if (!sing[v]) return;
        for (const p of m.out[b]) {
          const showLy = p.lyric && !p.cont && p.midi != null && (vo.lyricsFor == null || (vo.lyricsFor === 'mel' ? p.mel : vo.lyricsFor === v));
          const lyW = showLy ? String(p.lyric.text).length * 6.6 + 10 : 0;
          on.set(p.start, Math.max(on.get(p.start) || 0, 22, lyW));
        }
      });
      // le sigle (anche quelle a metà di una nota, sulla voce invisibile) occupano il loro posto
      const bs = M[0].bars[b], be = M[0].bounds[b + 1];
      for (const c of song.chords) if (c.start >= bs && c.start < be) on.set(c.start, Math.max(on.get(c.start) || 0, 22, ((c.ch && c.ch.sym) || '').length * 8 + 10));
      let w = 18;
      for (const x of on.values()) w += x;
      return w;
    });
    widths.layout = st.view.layout; widthsKey = key;
    widths.boost = widths.map(() => 1); // correzioni misurate dopo il disegno
    return widths;
  }
  // quante battute in ogni sistema: tante quante ci stanno nella larghezza, poi si pareggiano i sistemi
  // (stesso numero di sistemi, ma riempiti in modo uniforme: niente ultima riga con una battuta sola)
  function lineBars(w) {
    const best = packBars(w, 1);
    let out = best;
    for (let f = 0.95; f >= 0.5; f -= 0.05) {
      const p = packBars(w, f);
      if (p.length > best.length) break;
      out = p;
    }
    return out;
  }
  function packBars(w, fill) {
    const ws = barWidths(), short = viewOpts().staves === 2;
    const lead = 40 + Math.abs(st.song.key.fifths || 0) * 9;
    const out = [];
    for (let i = 0, first = true; i < ws.length; first = false) {
      const cap = (w - lead - (first ? (short ? 40 : 74) + 26 : (short ? 34 : 22))) * fill;
      let n = 0, sum = 0;
      while (i + n < ws.length && n < 8 && (n === 0 || sum + ws[i + n] * ws.boost[i + n] <= cap)) { sum += ws[i + n] * ws.boost[i + n]; n++; }
      out.push(n); i += n;
    }
    return out;
  }
  // altezza della finestra "sicura": su telefono le barre del browser vanno e vengono, si tiene la più piccola
  let minH = innerHeight, hW = innerWidth;
  addEventListener('resize', () => {
    if (Math.abs(innerWidth - hW) > 30) { hW = innerWidth; minH = innerHeight; }
    else if (innerHeight < minH) minH = innerHeight;
  });
  const stableH = () => Math.min(minH, innerHeight);
  function render() {
    if (!st.song || !st.res) return;
    $('abcOut').textContent = X.toABC(st.song, st.res, { barsPerLine: 4 });
    drawScore();
    facts(); checks(); ladder(); ideasUi(); strofeUi(); vociUi(); fitUi(); voiceVis();
  }
  // ridisegna solo la partitura (cambio di larghezza, zoom o vista): l'ascolto continua.
  // Con "Adatta" lo zoom si sceglie perché nello schermo stiano sistemi interi, almeno due.
  function drawScore() {
    if (!st.song || !st.res) return;
    // scrivendo nel pannello (telefono) la partitura è nascosta e non si può misurare: si ridisegna dopo
    if (typing()) { st.redraw = true; return; }
    let z = effZoom();
    let crowd = renderAt(z);
    if (!crowd) return;
    if (st.view.zoom === 'auto') {
      for (let i = 0; i < 2; i++) {
        const z2 = fitZoom(z);
        if (!z2 || Math.abs(z2 - z) / z < 0.04) break;
        z = z2;
        if (!(crowd = renderAt(z))) return;
      }
      // una battuta sola è ancora troppo fitta per la larghezza: note un po' più piccole
      if (crowd > 1 && z > ZMIN) { z = Math.max(ZMIN, z / (crowd * 1.03)); if (!renderAt(z)) return; }
      st.fitZoom = z;
    }
    st.zoomNow = z; viewUi();
    sysBoxes = null; fol.sys = -1;
    if (lyr.open) lyrMark(false);
    if (chs.open) chMark(false);
    if (!synth.playing) showCue();
  }
  // disegna; se un sistema esce dal bordo o ha le sillabe attaccate, le sue battute contano di più e si reimpagina
  // restituisce false se il disegno non riesce; altrimenti quanto è troppo fitto il sistema peggiore
  // che non si può dividere (una battuta sola), 1 se va tutto bene
  function renderAt(z) {
    const w = staffWidth(z);
    let lb = lineBars(w);
    for (let i = 0; ; i++) {
      if (!renderLines(w, lb)) return false;
      const bad = crowded();
      const stuck = Math.max(1, ...bad.filter(x => lb[x.k] === 1).map(x => x.ratio));
      if (i >= 3 || !bad.length) return stuck;
      const ws = barWidths(), split = bad.filter(x => lb[x.k] > 1);
      let lb2 = lb;
      for (let j = 0; j < 6 && split.length && lb2.join() === lb.join(); j++) {
        for (const { k, ratio } of split) {
          const b0 = lb.slice(0, k).reduce((a, x) => a + x, 0);
          for (let b = b0; b < b0 + lb[k]; b++) ws.boost[b] *= ratio * 1.04;
        }
        lb2 = lineBars(w);
      }
      if (lb2.join() === lb.join()) return stuck;
      lb = lb2;
    }
  }
  function crowded() {
    const svg = scoreEl.querySelector('svg');
    if (!svg) return [];
    const sr = svg.getBoundingClientRect(), vb = svg.viewBox && svg.viewBox.baseVal;
    const scale = vb && vb.width ? sr.width / vb.width : 1;
    const out = [];
    st.systems.forEach((sy, k) => {
      let right = -Infinity;
      const rows = {};
      for (const e of scoreEl.querySelectorAll('.abcjs-l' + sy.line)) {
        const r = e.getBoundingClientRect();
        if (!r.width) continue;
        if (r.right > right) right = r.right;
        if (e.classList.contains('abcjs-lyric') && e.textContent.trim()) {
          const v = (e.getAttribute('class').match(/abcjs-v\d+/) || [''])[0];
          (rows[v] = rows[v] || []).push({ left: r.left, right: r.right, top: r.top, hy: /-\s*$/.test(e.textContent) });
        }
      }
      let ratio = right > sr.right + 1 ? (right - sr.left) / sr.width : 1;
      for (const v in rows) {
        const a = rows[v].sort((x, y) => x.left - y.left);
        // sillabe staccate: almeno 4 unità di spazio; dopo un trattino basta che non si sovrappongano
        for (let i = 1; i < a.length; i++) if (Math.abs(a[i].top - a[i - 1].top) < 4 && (a[i].left - a[i - 1].right) / scale < (a[i - 1].hy ? 0 : 4)) { ratio = Math.max(ratio, 1.12); break; }
      }
      if (ratio > 1) out.push({ k, ratio });
    });
    return out;
  }
  function renderLines(w, lb) {
    const abc = X.toABC(st.song, st.res, Object.assign({ lineBars: lb, barNumbers: true }, viewOpts()));
    const el = $('score');
    paint([], 'on');
    el.innerHTML = '';
    let vis;
    try {
      vis = ABCJS.renderAbc(el, abc, { add_classes: true, responsive: 'resize', staffwidth: w, paddingleft: 4, paddingright: 4, paddingtop: 4, selectTypes: false, format: { gchordfont: 'Inter 13 bold', vocalfont: 'Inter 12', annotationfont: 'Inter 12', partsfont: 'Inter 12', voicefont: 'Inter 12', measurefont: 'Inter 8' } })[0];
      barNumbers(el);
    } catch (e) { showEmpty('Errore nel disegno della partitura: ' + e.message); return false; }
    st.visual = vis;
    mapScore(vis);
    sysBoxes = null;
    return true;
  }
  // abcjs conta la battuta in levare come prima: qui la levare è la battuta 0, come nelle indicazioni "batt. N"
  function barNumbers(el) {
    if (!E.hasPickup(st.song)) return;
    for (const t of el.querySelectorAll('text.abcjs-bar-number')) { const n = parseInt(t.textContent, 10); if (n > 0) t.textContent = String(n - 1); }
  }
  function fitZoom(z) {
    let maxH = 0;
    for (let k = 0; k < st.systems.length; k++) { const r = sysBox(k); if (r) maxH = Math.max(maxH, r.height); }
    if (!maxH) return null;
    const h1 = maxH / z; // altezza di un sistema allo zoom 100%
    const avail = (stableH() - playerH() - (narrow() ? $('stabs').offsetHeight : 0) - 18) * 0.98;
    for (let n = Math.max(2, Math.floor(avail / h1)); n >= 1; n--) {
      const zz = avail / (n * h1);
      // su schermi stretti non oltre l'85%: qualche battuta in più per sistema
      if (zz >= ZFIT_MIN || n === 1) return Math.max(ZMIN, Math.min(innerWidth < 600 ? 0.85 : 1, zz));
    }
    return null;
  }
  // collega ogni nota disegnata al suo tempo, alla voce e al sistema (riga di righi) in cui si trova
  let elItem = new WeakMap();
  function mapScore(vis) {
    st.map = []; st.systems = []; elItem = new WeakMap();
    const lay = X.staffLayout(st.res, viewOpts().staves);
    const tpos = [0, 0, 0, 0];
    (vis.lines || []).forEach((line, li) => {
      if (!line.staff) return;
      const sys = { line: li, t0: Infinity, t1: 0, items: [] };
      line.staff.forEach((staff, s) => {
        (staff.voices || []).forEach((voice, vi) => {
          // la voce sovrapposta con le sigle (pause invisibili) viene dopo quelle vere e non si conta;
          // i righi delle voci che tacciono non sono disegnati
          const v = lay[s] && vi < lay[s].length ? lay[s][vi] : -1;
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

  // ---------- pizzico con due dita sulla partitura: cambia la dimensione delle note ----------
  let pinch = null;
  const tdist = (a, b) => Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
  scoreEl.addEventListener('touchstart', e => {
    if (e.touches.length !== 2 || !st.res) return;
    const svg = scoreEl.querySelector('svg');
    if (!svg) return;
    const [a, b] = e.touches, r = svg.getBoundingClientRect();
    tap = null;
    pinch = { d0: Math.max(30, tdist(a, b)), z0: st.zoomNow || effZoom(), s: 1, svg, my: (a.clientY + b.clientY) / 2 };
    svg.style.transformOrigin = ((a.clientX + b.clientX) / 2 - r.left).toFixed(0) + 'px ' + (pinch.my - r.top).toFixed(0) + 'px';
    marksEl.hidden = true;
  }, { passive: true });
  scoreEl.addEventListener('touchmove', e => {
    if (!pinch || e.touches.length < 2) return;
    if (e.cancelable) e.preventDefault(); // niente zoom della pagina: si ingrandisce la partitura
    pinch.s = Math.max(ZMIN / pinch.z0, Math.min(ZMAX / pinch.z0, tdist(e.touches[0], e.touches[1]) / pinch.d0));
    pinch.svg.style.transform = 'scale(' + pinch.s.toFixed(3) + ')';
  }, { passive: false });
  function endPinch() {
    const p = pinch; pinch = null;
    p.svg.style.transform = ''; marksEl.hidden = false;
    const z = Math.round(p.z0 * p.s * 100) / 100;
    if (Math.abs(z - p.z0) < 0.03) { drawMarks(); return; }
    st.view.zoom = Math.max(ZMIN, Math.min(ZMAX, z)); save();
    keepPlace(drawScore, p.my);
  }
  scoreEl.addEventListener('touchend', e => { if (pinch && e.touches.length < 2) endPinch(); });
  scoreEl.addEventListener('touchcancel', () => { if (pinch) endPinch(); });
  scoreEl.addEventListener('gesturestart', e => e.preventDefault()); // Safari su iPhone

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
    // con la barra di un accordo aperta un tocco sulla partitura la chiude e basta
    if (chs.open) { chClose(); return; }
    const it = itemAt(e.clientX, e.clientY, e.target);
    // una sillaba del testo: si corregge lì (le note si toccano per ascoltare da lì)
    const hit = lyrHit(e.target, it);
    if (hit) { lyrOpen(hit.k, hit.j); return; }
    if (it) play(it.t);
  });
  scoreEl.addEventListener('click', () => { if (lyr.open && performance.now() - lyr.at < 600) $('lyrIn').focus(); });
  // tocco lungo (o tasto destro) su una sigla o nella riga delle sigle: la barra dell'accordo
  const LONG_MS = 480;
  let press = null;
  const pressEnd = () => { if (press) { clearTimeout(press.timer); press = null; } };
  function longHit(x, y, target) {
    const hit = chordHit(x, y, target);
    if (!hit) return false;
    tap = null; chs.pressAt = performance.now();
    try { if (navigator.vibrate) navigator.vibrate(12); } catch (er) { /* niente vibrazione */ }
    chOpen(hit);
    return true;
  }
  scoreEl.addEventListener('pointerdown', e => {
    pressEnd();
    if (!e.isPrimary || (e.pointerType === 'mouse' && e.button !== 0) || !st.res) return;
    if (e.pointerType !== 'mouse' && performance.now() - fol.lastUserScroll < 160) return;
    const x = e.clientX, y = e.clientY, target = e.target;
    press = { id: e.pointerId, x, y, timer: setTimeout(() => { press = null; if (!pinch) longHit(x, y, target); }, LONG_MS) };
  });
  scoreEl.addEventListener('pointermove', e => { if (press && e.pointerId === press.id && Math.hypot(e.clientX - press.x, e.clientY - press.y) > 10) pressEnd(); });
  scoreEl.addEventListener('pointerup', pressEnd);
  scoreEl.addEventListener('pointercancel', pressEnd);
  scoreEl.addEventListener('touchstart', e => { if (e.touches.length > 1) pressEnd(); }, { passive: true });
  scoreEl.addEventListener('contextmenu', e => {
    // il tocco lungo di Android manda anche questo: l'accordo è già aperto
    if (performance.now() - chs.pressAt < 1500) { e.preventDefault(); return; }
    pressEnd();
    if (longHit(e.clientX, e.clientY, e.target)) e.preventDefault();
  });

  // ---------- testo dalla partitura ----------
  // Un tocco su una sillaba apre una barra con la sillaba da correggere; Invio, spazio o › passano alla nota dopo,
  // il trattino in fondo dice che la parola continua. Il testo nuovo va nella melodia della pagina (diventa ABC,
  // come quando si torna dall'editor), quindi anche l'editor e la casella del testo lo ritrovano. Le scelte,
  // le strofe e la soluzione restano.
  const lyr = { open: false, k: 0, j: 0, at: 0, shown: '', w: null };
  // la nota j della melodia di partenza nella strofa k, con la sua sillaba (le strofe senza testo ripetono la prima)
  function lyrInfo(k, j) {
    const base = baseSong(), sec = st.arr && st.arr.sections[k];
    const n = base && sec && base.melody[j];
    if (!n) return null;
    const nv = base.verses || 1, vk = k < nv ? k : 0;
    const ly = n.lyrics ? n.lyrics[vk] : (vk === 0 ? n.lyric : null);
    return { base, sec, n, vk, ly: ly && ly.text ? ly : null, t: sec.start + n.start };
  }
  const lyrShown = ly => ly ? String(ly.text).replace(/‿/g, '_') + (ly.syl === 'begin' || ly.syl === 'middle' ? '-' : '') : '';
  // la sillaba toccata è quella della melodia in quel punto? (non le vocali delle voci che tengono l'accordo)
  function lyrHit(target, it) {
    const el = target && target.closest ? target.closest('.abcjs-lyric') : null;
    if (!el || !it || !st.arr) return null;
    const norm = x => String(x).replace(/[_*|‿~\s]+/g, ' ').replace(/[-\s]+$/, '').trim();
    const txt = norm(el.textContent);
    if (!txt) return null;
    const k = st.arr.sections.findIndex(s => it.t >= s.start - 1e-6 && it.t < s.end);
    const base = baseSong();
    if (k < 0 || !base) return null;
    const tb = it.t - st.arr.sections[k].start;
    const j = base.melody.findIndex(n => n.start <= tb + 1e-6 && tb < n.start + n.dur - 1e-6);
    const inf = j >= 0 ? lyrInfo(k, j) : null;
    if (!inf || !inf.ly || norm(inf.ly.text) !== txt) return null;
    return { k, j };
  }
  function lyrBar(t) {
    const bars = E.allBars(st.song).filter(b => b < st.song.end);
    let b = 0;
    while (b + 1 < bars.length && bars[b + 1] <= t + 1e-6) b++;
    return 'batt. ' + (E.hasPickup(st.song) ? b : b + 1);
  }
  function lyrOpen(k, j) {
    if (chs.open) chClose();
    if (lyr.open) lyrCommit();
    // si corregge a musica ferma: riparte dal punto in cui era
    if (synth.playing) pause();
    lyr.open = true; lyr.k = k; lyr.j = j; lyr.at = performance.now();
    if (!lyr.w) lyr.w = closer(() => { lyr.w = null; lyrClose(); });
    $('lyrBar').hidden = false;
    document.documentElement.classList.add('lyropen');
    lyrShow(true); lyrPlace();
    const inp = $('lyrIn');
    inp.focus({ preventScroll: true }); inp.select();
  }
  function lyrShow(scroll) {
    const inf = lyrInfo(lyr.k, lyr.j);
    if (!inf) { lyrClose(); return; }
    lyr.shown = lyrShown(inf.ly);
    const inp = $('lyrIn');
    inp.value = lyr.shown;
    const n = st.arr.sections.length;
    $('lyrPos').textContent = (n > 1 ? 'Strofa ' + (lyr.k + 1) + (inf.vk !== lyr.k ? ' (testo della 1ª)' : '') + ' · ' : '') + lyrBar(inf.t);
    $('lyrPrev').disabled = lyr.k === 0 && lyr.j === 0;
    $('lyrNext').disabled = lyr.k === n - 1 && lyr.j === inf.base.melody.length - 1;
    lyrMark(scroll);
  }
  // scrive nella melodia della pagina le sillabe della casella (una o più, dalla nota scelta in poi);
  // restituisce quante note ha usato
  function lyrCommit(val) {
    const inf = lyrInfo(lyr.k, lyr.j);
    if (!inf) return 1;
    val = val == null ? $('lyrIn').value : val;
    if (val === lyr.shown) return 1;
    const K = S.sketch, sl = K.lyricSlots(val);
    let toks = sl.map(K.lyrTok);
    if (!toks.length) { if (!lyr.shown) return 1; toks = [lyr.j > 0 ? '_' : '*']; }
    if (toks.length === 1 && toks[0] === lyr.shown) return 1;
    // la melodia di partenza (tonalità originale, accordi della riga) nel modello dell'editor, con il testo nuovo
    const base = inf.base, cl = P.parseChordLine($('chords').value, base);
    const src = Object.assign({}, base, { chords: cl.chords.length ? cl.chords : base.chords });
    const doc = K.fromSong(src, src.chords.map(c => ({ start: c.start, sym: c.ch.sym })));
    const tempo = +$('tempo').value;
    if (tempo) doc.tempo = tempo;
    while (doc.lyrics.length <= inf.vk) doc.lyrics.push('');
    doc.lyrics[inf.vk] = K.lyrSetSlots(doc.lyrics[inf.vk], lyr.j, toks);
    if (st.tab !== 'abc') { setTab('abc'); st.fileSong = null; st.fileName = ''; }
    $('abc').value = K.toABC(doc).abc;
    st.abcFor = null; st.abcChordSig = null;
    startUi();
    lyr.shown = toks.length === 1 ? toks[0] : lyr.shown;
    runSoon(400);
    return toks.length;
  }
  function lyrGo(dir, used) {
    const base = baseSong(), m = base ? base.melody.length : 0, n = st.arr ? st.arr.sections.length : 0;
    let k = lyr.k, j = lyr.j + (dir > 0 ? (used || 1) : -1);
    while (j >= m && k + 1 < n) { j -= m; k++; }
    if (j >= m) j = m - 1;
    if (j < 0) { if (k > 0) { k--; j = m - 1; } else j = 0; }
    lyr.k = k; lyr.j = j;
    lyrShow(true);
    const inp = $('lyrIn'); inp.focus({ preventScroll: true }); inp.select();
  }
  function lyrClose() {
    if (!lyr.open) return;
    lyrCommit();
    lyr.open = false;
    if (lyr.w) { const w = lyr.w; lyr.w = null; w.destroy(); }
    $('lyrBar').hidden = true;
    document.documentElement.classList.remove('lyropen');
    $('lyrIn').blur();
    lyrMark(false);
  }
  // il riquadro sulla nota e la sillaba che si stanno correggendo (nella voce con la melodia)
  function lyrMark(scroll) {
    const old = wrapEl.querySelector('.lyrmark');
    if (old) old.remove();
    if (!lyr.open || !st.map) return;
    const inf = lyrInfo(lyr.k, lyr.j);
    if (!inf) return;
    const it = st.map.find(m => m.v === inf.sec.mv && !m.rest && Math.abs(m.t - inf.t) < 0.01);
    if (!it) return;
    const rs = markRects(it);
    if (!rs.length) return;
    const base = wrapEl.getBoundingClientRect();
    const l = Math.min(...rs.map(q => q.l)), t = Math.min(...rs.map(q => q.t)), r = Math.max(...rs.map(q => q.r)), b = Math.max(...rs.map(q => q.b));
    const d = document.createElement('i');
    d.className = 'lyrmark';
    d.style.left = (l - base.left - 6).toFixed(1) + 'px'; d.style.top = (t - base.top - 5).toFixed(1) + 'px';
    d.style.width = (r - l + 12).toFixed(1) + 'px'; d.style.height = (b - t + 10).toFixed(1) + 'px';
    wrapEl.appendChild(d);
    if (scroll) {
      const vv = window.visualViewport, top = (vv ? vv.offsetTop : 0) + playerH() + 8;
      const bot = (vv ? vv.offsetTop + vv.height : window.innerHeight) - $('lyrBar').offsetHeight - 12;
      if (t - 5 < top || b + 5 > bot) window.scrollBy({ top: (t + b) / 2 - (top + bot) / 2, behavior: 'instant' });
    }
  }
  // con la tastiera del telefono aperta la barra sta subito sopra
  function lyrPlace() {
    if (!lyr.open) return;
    const vv = window.visualViewport;
    $('lyrBar').style.bottom = (vv ? Math.max(0, window.innerHeight - (vv.offsetTop + vv.height)) : 0) + 'px';
  }
  if (window.visualViewport) { visualViewport.addEventListener('resize', lyrPlace); visualViewport.addEventListener('scroll', lyrPlace); }
  {
    const inp = $('lyrIn');
    inp.addEventListener('keydown', e => {
      if (e.key === 'Enter') { e.preventDefault(); lyrGo(1, lyrCommit()); }
      else if (e.key === 'Escape') { e.preventDefault(); lyrClose(); }
      else if (e.key === 'Tab') { e.preventDefault(); if (e.shiftKey) { lyrCommit(); lyrGo(-1); } else lyrGo(1, lyrCommit()); }
    });
    // spazio in fondo: nota dopo (su una casella vuota, senza cambiare niente); trattino in fondo: la parola continua
    inp.addEventListener('input', () => {
      const v = inp.value;
      if (/\s$/.test(v)) { if (v.trim()) lyrGo(1, lyrCommit(v.trim())); else lyrGo(1); }
      else if (/[^\s-]-$/.test(v)) lyrGo(1, lyrCommit(v));
    });
    // i pulsanti non tolgono la tastiera
    for (const id of ['lyrPrev', 'lyrNext', 'lyrClose', 'lyrKeyHy', 'lyrKeyUs']) {
      $(id).addEventListener('pointerdown', e => e.preventDefault());
      $(id).addEventListener('mousedown', e => e.preventDefault());
    }
    // - e _ con un tocco: vanno dove c'è il cursore; con la sillaba tutta scelta (appena aperta) vanno in fondo
    // (fon → fon- e si passa alla nota dopo; che → che_ e si continua a scrivere)
    const key = ch => {
      let a = inp.selectionStart, b = inp.selectionEnd;
      if (a === 0 && b === inp.value.length && inp.value) a = b;
      inp.focus({ preventScroll: true });
      inp.setRangeText(ch, a, b, 'end');
      inp.dispatchEvent(new Event('input'));
    };
    $('lyrKeyHy').addEventListener('click', () => key('-'));
    $('lyrKeyUs').addEventListener('click', () => key('_'));
    $('lyrPrev').addEventListener('click', () => { lyrCommit(); lyrGo(-1); });
    $('lyrNext').addEventListener('click', () => lyrGo(1, lyrCommit()));
    $('lyrClose').addEventListener('click', lyrClose);
  }

  // ---------- accordi dalla partitura ----------
  // Tenendo premuto su una sigla si apre una barra per cambiarla o toglierla; tenendo premuto nella riga delle sigle,
  // dove non ce n'è una, se ne aggiunge una sopra la nota più vicina. Gli accordi nuovi vanno nella riga degli
  // accordi e, scrivendo in ABC, anche nell'ABC (come quando si torna dall'editor): valgono per tutte le strofe.
  // Un accordo che viene da un'idea armonica, cambiato o tolto, spegne quell'idea.
  const chs = { open: false, t: 0, tb: 0, cur: null, own: false, at: 0, pressAt: 0, w: null, mark: null };
  // l'evento (nota o pausa, in qualsiasi voce) del sistema disegnato nella riga l più vicino in orizzontale a x
  function itemNear(l, x) {
    const sy = st.systems.find(q => q.line === l);
    if (!sy) return null;
    let best = null, bd = Infinity;
    for (const it of sy.items) {
      const e = it.els[0]; if (!e) continue;
      const r = e.getBoundingClientRect(); if (!r.width) continue;
      const d = Math.abs((r.left + r.right) / 2 - x);
      if (d < bd - 0.5 || (Math.abs(d - bd) <= 0.5 && it.t < best.t)) { bd = d; best = it; }
    }
    return best;
  }
  // le sigle disegnate col loro tempo: sono nello stesso ordine degli accordi del brano (riga per riga, da sinistra)
  function chordMarks() {
    const lineOf = e => +(((e.getAttribute('class') || '').match(/abcjs-l(\d+)/) || [0, 0])[1]);
    const ms = [...scoreEl.querySelectorAll('text.abcjs-chord')].filter(e => e.textContent.trim())
      .map(e => ({ el: e, l: lineOf(e), r: e.getBoundingClientRect() }));
    ms.sort((a, b) => a.l - b.l || a.r.left - b.r.left);
    const cs = st.song ? st.song.chords : [];
    if (ms.length === cs.length) ms.forEach((m, i) => { m.t = cs[i].start; });
    else for (const m of ms) { const it = itemNear(m.l, (m.r.left + m.r.right) / 2); m.t = it ? it.t : null; }
    return ms.filter(m => m.t != null);
  }
  // scala del disegno e cima del primo rigo di un sistema (la riga delle sigle sta appena sopra)
  function svgScale() {
    const svg = scoreEl.querySelector('svg'), vb = svg && svg.viewBox && svg.viewBox.baseVal;
    return vb && vb.width ? svg.getBoundingClientRect().width / vb.width : 1;
  }
  function staffTop(l) {
    let top = Infinity;
    for (const e of scoreEl.querySelectorAll('.abcjs-staff.abcjs-l' + l)) { const r = e.getBoundingClientRect(); if (r.height) top = Math.min(top, r.top); }
    return isFinite(top) ? top : null;
  }
  // che cosa c'è sotto il dito: una sigla, o un punto della riga delle sigle (il tempo della nota più vicina)
  function chordHit(x, y, target) {
    if (!st.song || !st.res || !st.arr) return null;
    const ms = chordMarks();
    const el = target && target.closest ? target.closest('.abcjs-chord') : null;
    let m = el ? ms.find(q => q.el === el) || null : null;
    if (!m) {
      let bd = 12;
      for (const q of ms) {
        const d = Math.hypot(Math.max(q.r.left - x, 0, x - q.r.right), Math.max(q.r.top - y, 0, y - q.r.bottom));
        if (d < bd) { bd = d; m = q; }
      }
    }
    if (m) return { t: m.t };
    const sc = svgScale();
    for (const sy of st.systems) {
      const top = staffTop(sy.line);
      if (top == null || y > top - 2 || y < top - 40 * sc) continue;
      const it = itemNear(sy.line, x);
      if (it) return { t: it.t };
    }
    return null;
  }
  // dove segnare l'accordo scelto: la sua sigla, o il posto sopra la nota dove andrà
  function chRect(t) {
    const m = chordMarks().find(q => Math.abs(q.t - t) < 1e-6);
    if (m) return { l: m.r.left, r: m.r.right, t: m.r.top, b: m.r.bottom };
    const it = st.map.find(q => Math.abs(q.t - t) < 1e-6 && q.els[0] && q.els[0].getBoundingClientRect().width);
    if (!it) return null;
    const sy = st.systems[it.sys], top = sy ? staffTop(sy.line) : null, sc = svgScale();
    if (top == null) return null;
    const r = it.els[0].getBoundingClientRect(), cx = (r.left + r.right) / 2;
    return { l: cx - 11 * sc, r: cx + 11 * sc, t: top - 28 * sc, b: top - 8 * sc };
  }
  function chMark(scroll) {
    if (chs.mark) { chs.mark.remove(); chs.mark = null; }
    if (!chs.open) return;
    const q = chRect(chs.t);
    if (!q) return;
    const base = wrapEl.getBoundingClientRect();
    const d = document.createElement('i');
    d.className = 'lyrmark' + (chs.cur ? '' : ' nuovo');
    d.style.left = (q.l - base.left - 6).toFixed(1) + 'px'; d.style.top = (q.t - base.top - 5).toFixed(1) + 'px';
    d.style.width = (q.r - q.l + 12).toFixed(1) + 'px'; d.style.height = (q.b - q.t + 10).toFixed(1) + 'px';
    wrapEl.appendChild(d); chs.mark = d;
    if (scroll) {
      const vv = window.visualViewport, top = (vv ? vv.offsetTop : 0) + playerH() + 8;
      const bot = (vv ? vv.offsetTop + vv.height : window.innerHeight) - $('chBar').offsetHeight - 12;
      if (q.t - 5 < top || q.b + 5 > bot) window.scrollBy({ top: (q.t + q.b) / 2 - (top + bot) / 2, behavior: 'instant' });
    }
  }
  function chPlace() {
    if (!chs.open) return;
    const vv = window.visualViewport;
    $('chBar').style.bottom = (vv ? Math.max(0, window.innerHeight - (vv.offsetTop + vv.height)) : 0) + 'px';
  }
  if (window.visualViewport) { visualViewport.addEventListener('resize', chPlace); visualViewport.addEventListener('scroll', chPlace); }
  // la sigla scritta a mano: iniziale maiuscola (am7 → Am7) e anche i nomi italiani (Lam7 → Am7, Sib → Bb)
  const IT_ROOT = { do: 'C', re: 'D', mi: 'E', fa: 'F', sol: 'G', la: 'A', si: 'B' };
  function readSym(v) {
    v = String(v || '').trim().replace(/\s+/g, '');
    if (!v) return null;
    const en = v[0].toUpperCase() + v.slice(1), ch = T.parseChord(en);
    if (ch && !ch.unknown) return ch;
    const m = /^(do|re|mi|fa|sol|la|si)(.*)$/i.exec(v);
    if (m) { const c2 = T.parseChord(IT_ROOT[m[1].toLowerCase()] + m[2]); if (c2 && !c2.unknown) return c2; }
    return ch;
  }
  function chOpen(hit) {
    if (lyr.open) lyrClose();
    if (synth.playing) pause();
    const k = st.arr.sections.findIndex(q => hit.t >= q.start - 1e-6 && hit.t < q.end);
    const base = baseSong();
    if (k < 0 || !base) return;
    const tb = hit.t - st.arr.sections[k].start;
    const cl = P.parseChordLine($('chords').value, base);
    chs.open = true; chs.t = hit.t; chs.tb = tb; chs.at = performance.now();
    chs.cur = st.song.chords.find(c => Math.abs(c.start - hit.t) < 1e-6) || null;
    chs.own = cl.chords.some(c => Math.abs(c.start - tb) < 1e-6) || !!(chs.cur && chs.cur.idea);
    if (!chs.w) chs.w = closer(() => { chs.w = null; chClose(); });
    const sym = chs.cur ? chs.cur.ch.sym : '';
    $('chIn').value = sym;
    $('chPos').textContent = (chs.cur ? 'Accordo' : 'Nuovo accordo') + ' · ' + E.posLabel(st.song, hit.t);
    $('chDel').disabled = !chs.own;
    $('chDel').title = chs.own ? '' : 'Qui l\'accordo continua quello di prima: cambialo dove comincia';
    const box = $('chChips');
    box.innerHTML = '';
    for (const [s, deg] of S.sketch.palette(st.song.key)) {
      const b = document.createElement('button');
      b.type = 'button';
      b.innerHTML = '<span></span><small></small>';
      b.firstChild.textContent = fmtSym(s); b.lastChild.textContent = deg;
      b.setAttribute('aria-label', s + ' (' + deg + ')');
      b.setAttribute('aria-pressed', String(s === sym));
      b.addEventListener('click', () => chApply(s));
      box.appendChild(b);
    }
    chHintSet();
    $('chBar').hidden = false;
    document.documentElement.classList.add('chopen');
    chPlace(); chMark(true);
    // con il mouse si scrive subito; sul telefono la tastiera si apre solo toccando la casella
    if (!coarse.matches) { const inp = $('chIn'); inp.focus({ preventScroll: true }); inp.select(); }
  }
  function chHintSet(err) {
    const h = $('chHint'), n = st.arr ? st.arr.sections.length : 1;
    h.className = 'hint' + (err ? ' warn' : '');
    h.textContent = err || ((chs.cur && chs.cur.idea ? 'Viene da un\'idea armonica: cambiandolo o togliendolo l\'idea si spegne. ' : '')
      + (coarse.matches ? 'Tocca' : 'Scegli') + ' una sigla o scrivila' + (n > 1 ? '; vale per tutte le strofe.' : '.'));
  }
  function chClose() {
    if (!chs.open) return;
    chs.open = false;
    if (chs.w) { const w = chs.w; chs.w = null; w.destroy(); }
    $('chBar').hidden = true;
    document.documentElement.classList.remove('chopen');
    $('chIn').blur();
    if (chs.mark) { chs.mark.remove(); chs.mark = null; }
  }
  function chCommit() {
    if (!chs.open) return;
    const v = $('chIn').value.trim(), shown = chs.cur ? chs.cur.ch.sym : '';
    if (v === shown) { chClose(); return; }
    if (!v) { if (chs.own) chApply(null); else chClose(); return; }
    const ch = readSym(v);
    if (!ch) { chHintSet('«' + v + '» non è una sigla: per esempio C, Am, G7, F/A, Dsus4 o, all\'italiana, Do, Lam, Sol7.'); return; }
    if (ch.unknown) { chHintSet('In «' + v + '» non capisco «' + ch.unknown + '».'); return; }
    chApply(ch.sym);
  }
  // sym: la sigla come si legge in partitura (nella tonalità trasportata); null: togliere l'accordo
  function chApply(sym) {
    if (!chs.open) return;
    const base = baseSong();
    if (!base) { chClose(); return; }
    const tb = chs.tb, idea = chs.cur && chs.cur.idea, tr = st.opts.transpose || 0;
    const pos = E.posLabel(st.song, chs.t), multi = st.arr && st.arr.sections.length > 1;
    if (sym != null && chs.cur && !idea && sym === chs.cur.ch.sym) { chClose(); return; }
    const cl = P.parseChordLine($('chords').value, base);
    let list = cl.chords, back = null;
    // togliere un accordo di un'idea spegne l'idea: torna quello scritto
    if (sym != null || !idea) list = list.filter(c => Math.abs(c.start - tb) > 1e-6);
    if (sym != null) {
      let ch = T.parseChord(sym);
      if (tr) ch = T.transposeChord(ch, -tr, base.key.fifths);
      // l'accordo che suonava qui (scritto qui o che continuava da prima): se il nuovo andrebbe oltre la battuta,
      // alla battuta dopo torna quello di prima (cambiare un accordo vale per la sua battuta, come una cadenza
      // d'inganno); «Tienilo anche dopo» lo fa continuare fino all'accordo scritto dopo
      const before = cl.chords.filter(c => c.start <= tb + 1e-6).pop();
      const barEnd = E.allBars(base).find(x => x > tb + 1e-6), next = list.find(c => c.start > tb + 1e-6);
      if (before && !before.ch.nc && barEnd != null && barEnd < base.end - 1e-6 && (!next || next.start > barEnd + 1e-6) && before.ch.sym !== ch.sym)
        back = { start: barEnd, ch: before.ch };
      list.push({ start: tb, ch });
      if (back) list.push(back);
      list.sort((a, b) => a.start - b.start);
    }
    if (idea) st.opts.choices[idea] = false;
    chClose();
    chWrite(base, list);
    const where = multi ? ', in tutte le strofe' : '';
    if (back) {
      const backSym = fmtSym(tr ? T.transposeChord(back.ch, tr, st.song.key.fifths).sym : back.ch.sym);
      const backPos = E.posLabel(st.song, chs.t - tb + back.start);
      toastAct('Accordo ' + fmtSym(sym) + ' a ' + pos + where + '; ' + backPos.replace(/^batt\./, 'dalla batt.') + ' torna ' + backSym, 'Tienilo anche dopo', () => {
        const b2 = baseSong();
        if (!b2) return;
        const cur = P.parseChordLine($('chords').value, b2).chords;
        chWrite(b2, cur.filter(c => !(Math.abs(c.start - back.start) < 1e-6 && c.ch.sym === back.ch.sym)));
        toast(fmtSym(sym) + ' continua fino all\'accordo scritto dopo', 3200);
      });
      return;
    }
    toast(sym != null ? 'Accordo ' + fmtSym(sym) + ' a ' + pos + where
      : idea ? 'Tolta l\'idea armonica a ' + pos + ': torna l\'accordo scritto'
      : 'Tolto l\'accordo a ' + pos + where, 3200);
  }
  // scrive gli accordi (tempi del brano di partenza) nella riga degli accordi e, nella scheda ABC, nell'ABC
  function chWrite(base, list) {
    const src = Object.assign({}, base, { chords: list });
    if (st.tab === 'abc') {
      const K = S.sketch, doc = K.fromSong(src, list.map(c => ({ start: c.start, sym: c.ch.sym })));
      const tempo = +$('tempo').value;
      if (tempo) doc.tempo = tempo;
      $('abc').value = K.toABC(doc).abc;
      st.abcFor = null; st.abcChordSig = null;
    }
    $('chords').value = list.length ? P.formatChordLine(src) : '';
    save(); run();
  }
  {
    const inp = $('chIn');
    inp.addEventListener('keydown', e => {
      if (e.key === 'Enter') { e.preventDefault(); chCommit(); }
      else if (e.key === 'Escape') { e.preventDefault(); chClose(); }
    });
    inp.addEventListener('input', () => { if ($('chHint').classList.contains('warn')) chHintSet(); });
    $('chClose').addEventListener('click', chCommit);
    $('chDel').addEventListener('click', () => chApply(null));
  }

  // ---------- riepilogo, controlli, tessiture ----------
  function facts() {
    const s = st.song, bars = E.allBars(s).filter(b => b < s.end).length;
    const f = $('facts');
    f.innerHTML = '';
    const sf = st.opts.strofe, mvs = [...new Set(sf.map(x => x.mv))];
    const items = [];
    if (st.cloud && norm(st.cloud.titolo) !== norm(s.title)) items.push([s.title || 'Senza titolo']);
    items.push([T.keyName(s.key), 'Cambia la tonalità (scheda Coro)', () => openPanel('Coro', 'transpose')]);
    items.push([T.meterLabel(s.meter)], [bars + ' battute']);
    const sv = (sf.length > 1 ? sf.length + ' strofe, ' : '') + (mvs.length === 1 ? 'melodia ai ' + VN[mvs[0]].toLowerCase() : 'melodia: ' + sf.map(x => VN[x.mv][0]).join(' · '));
    items.push([sv, 'Strofe, colore e voce della melodia (scheda Strofe)', () => openPanel('Str')]);
    // con meno voci in qualche strofa: chi canta, strofa per strofa (S C T B)
    if (sf.some(x => voc(x).includes(false))) {
      const tx = sf.map(x => { const n = voc(x).filter(Boolean).length; return n === 1 ? 'solo melodia' : vociTxt(x); });
      items.push(['voci: ' + (new Set(tx).size === 1 ? tx[0] : tx.join(' · ')), 'Voci che cantano in ogni strofa (scheda Strofe)', () => openPanel('Str')]);
    }
    items.forEach(([val, tip, fn], i) => {
      if (i) f.appendChild(document.createTextNode(' · '));
      let el;
      if (fn) { el = document.createElement('button'); el.type = 'button'; el.className = 'fl'; el.title = tip; el.addEventListener('click', fn); }
      else el = document.createElement('b');
      el.textContent = val; f.appendChild(el);
    });
    f.append(' ', qualEl);
    $('first').hidden = !st.seed;
    $('variant').textContent = st.seed ? 'Un\'altra soluzione (' + (st.seed + 1) + ')' : 'Un\'altra soluzione';
  }
  // esito in breve accanto al riepilogo: si vede subito dopo ogni cambio, e porta all'elenco
  // le segnalazioni del motore più quelle sulla melodia scritta (salti di più di un'ottava); quelle sulla melodia
  // hanno «Cosa fare», che porta alla spiegazione e alle proposte nella scheda Strofe
  function allWarnings() {
    const ws = st.res.warnings.map(w => /^La melodia (sale|scende)/.test(w.msg) ? Object.assign({ fit: true }, w) : w);
    const sus = (st.fit && st.fit.sus) || [], tr = st.opts.transpose || 0;
    for (const g of sus) {
      const a = Math.abs(g.oct);
      ws.push({ kind: 'warn', t: g.start, pos: E.posLabel(st.fit.base, g.start), fit: true,
        msg: 'Salto di più di un\'ottava nella melodia' + (g.from != null ? ' (' + nmK(g.from + tr) + ' → ' + nmK(g.to + tr) + ')' : '') + ': forse ' + (g.n === 1 ? 'una nota scritta' : g.n + ' note scritte') + ' ' + (a > 1 ? 'due ottave ' : 'un\'ottava ') + (g.oct < 0 ? 'sopra' : 'sotto') });
    }
    return ws.sort((x, y) => x.t - y.t);
  }
  function quality() {
    const q = qualEl, ws = allWarnings(), seen = new Set();
    let err = 0, warn = 0;
    for (const w of ws) { const k = w.pos + w.msg; if (seen.has(k)) continue; seen.add(k); if (w.kind === 'err') err++; else if (w.kind === 'warn') warn++; }
    const n = err + warn;
    q.hidden = false;
    q.className = 'qual' + (err ? ' err' : warn ? ' warn' : '');
    q.textContent = !st.song.chords.length ? 'Senza accordi' : n ? '⚠ ' + n + (n === 1 ? ' punto da controllare' : ' punti da controllare') : '✓ Scrittura corretta';
    q.title = 'Controllo della scrittura';
  }
  function checks() {
    quality();
    const ul = $('checks'); ul.innerHTML = '';
    const ws = allWarnings();
    const add = (kind, pos, text, fit) => {
      const li = document.createElement('li'); li.className = kind;
      const d = document.createElement('span'); d.className = 'd';
      const p = document.createElement('span'); p.className = 'p'; p.textContent = pos;
      const t = document.createElement('span'); t.textContent = text;
      if (fit) {
        const b = document.createElement('button'); b.type = 'button'; b.className = 'cosa'; b.textContent = 'Cosa fare ›';
        b.addEventListener('click', () => openPanel('Str', 'fit'));
        t.append(' ', b);
      }
      li.append(d, p, t); ul.appendChild(li);
    };
    if (!st.song.chords.length) add('info', '', 'Nessun accordo: scrivili nella casella Accordi.');
    if (!ws.length && st.song.chords.length) {
      add('ok', '', 'Nessuna quinta o ottava parallela, tutte le voci nella loro estensione.');
      return;
    }
    // prima i problemi veri, poi le note; le scelte volute del carattere popolare vanno in una riga
    // per tipo, con l'elenco delle battute, così non coprono l'avviso che conta
    const seen = new Set(), rank = w => w.kind === 'err' ? 0 : w.kind === 'warn' ? 1 : 2, vol = new Map(), list = [];
    for (const w of ws) {
      const k = w.pos + w.msg; if (seen.has(k)) continue; seen.add(k);
      const m = /^(.*?)\s*\((?:voluto|volute): carattere popolare\)$/.exec(w.msg);
      if (!m) { list.push(w); continue; }
      const g = /senza terza/.test(m[1]) ? 'accordi senza terza' : m[1].replace(/^Quinte/, 'quinte').replace(/^Ottave/, 'ottave');
      const b = /batt\. (\d+)/.exec(w.pos || ''); if (!vol.has(g)) vol.set(g, []);
      if (b && !vol.get(g).includes(b[1])) vol.get(g).push(b[1]);
    }
    list.sort((x, y) => rank(x) - rank(y) || x.t - y.t);
    for (const w of list.slice(0, 40)) add(w.kind, w.pos, w.msg, w.fit);
    if (list.length > 40) add('info', '', 'e altre ' + (list.length - 40) + ' segnalazioni');
    for (const [g, bs] of vol) {
      const shown = bs.slice(0, 12).join(', ') + (bs.length > 12 ? ' e altre ' + (bs.length - 12) : '');
      add('info', '', 'Scelte volute del carattere popolare: ' + g + (bs.length ? ' (batt. ' + shown + ')' : '') + '.');
    }
  }
  function ladder() {
    const box = $('ladder'); box.innerHTML = '';
    // la scala va da Do2 a Do6, e si allarga (di ottava in ottava) se note o estensioni escono
    const sg = singing();
    const all = [];
    st.res.voices.forEach((evs, v) => { if (!sg[v]) return; all.push(...st.res.ranges[v]); for (const e of evs) if (e.midi != null) all.push(e.midi); });
    const LO = Math.min(36, Math.floor((Math.min(...all) - 1) / 12) * 12), HI = Math.max(84, Math.ceil((Math.max(...all) + 1) / 12) * 12);
    const pct = m => ((m - LO) / (HI - LO) * 100).toFixed(2) + '%';
    st.res.voices.forEach((evs, v) => {
      if (!sg[v]) return;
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
        // le etichette vicino ai bordi restano dentro la fascia
        const edge = (el, m) => { const x = (m - LO) / (HI - LO); if (x > 0.93) el.style.transform = 'translate(-100%,-50%)'; else if (x < 0.07) el.style.transform = 'translate(0,-50%)'; };
        const a = document.createElement('span'); a.className = 't'; a.style.left = pct(lo); a.textContent = T.noteName(lo, spl); edge(a, lo);
        tr.appendChild(a);
        if (hi - lo >= 5) { const b = document.createElement('span'); b.className = 't'; b.style.left = pct(hi); b.textContent = T.noteName(hi, sph); edge(b, hi); tr.appendChild(b); }
        const out = ps.filter(e => e.midi < r[0] || e.midi > r[1]).length;
        if (out) nm.textContent += ' ⚠';
      }
      row.append(nm, tr); box.appendChild(row);
    });
    const sc = document.createElement('div'); sc.className = 'scale';
    const pad = document.createElement('div'); const line = document.createElement('div');
    for (let m = LO; m <= HI; m += 12) { const s = document.createElement('span'); s.style.left = pct(m); s.textContent = 'Do' + (m / 12 - 1); line.appendChild(s); }
    sc.append(pad, line); box.appendChild(sc);
    const est = A.difficulty(st.song, st.res).filter(d => d.level >= 0), nh = st.res.voices.filter((e, v) => sg[v]).length;
    const LV = ['facile', 'media', 'impegnativa'];
    const de = $('diffEst'); de.textContent = '';
    if (est.length) {
      const b = document.createElement('b'); b.textContent = 'Difficoltà stimata delle parti: ';
      de.appendChild(b);
      de.appendChild(document.createTextNode(est.map(d => VN[d.v] + ' ' + LV[d.level]).join(' · ') + (est.length < nh ? ' (la melodia resta com\'è)' : '') + '.'));
    }
  }

  // ---------- idee armoniche: quelle usate e le alternative, da accendere o spegnere ----------
  // al computer aperte, sul telefono chiuse (sono una rifinitura); la scelta resta salvata
  const fmtSym = x => String(x).replace(/(^|\/)([A-G])b/g, '$1$2♭').replace(/(^|\/)([A-G])#/g, '$1$2♯').replace(/b5/g, '♭5').replace(/b9/g, '♭9');
  // le note di una linea (basso walking, passaggio cromatico) come le ha scritte il motore
  function lineTxt(x) {
    const r = st.res && st.res.lines && st.res.lines.find(y => y.key === x.key);
    if (!r) return x.detail;
    if (!r.ok) return 'con queste voci non ci sta: resta com\'era';
    const nm = r.names.map(fmtSym);
    return x.type === 'chr' ? VN[r.voice].toLowerCase() + ' ' + nm.join(' – ') : 'basso ' + nm.slice(0, -1).join(' – ') + ' → ' + nm[nm.length - 1];
  }
  // il colore di ogni strofa, anche qui: è la scelta che decide le idee, così non serve passare alla scheda Strofe
  function ideasColUi() {
    const box = $('ideasCol'), sf = st.opts.strofe;
    const fa = document.activeElement, fid = fa && box.contains(fa) ? fa.id : '';
    box.innerHTML = '';
    sf.forEach((x, k) => {
      const row = document.createElement('div'); row.className = 'irow';
      const t = document.createElement('span'); t.className = 'ilab'; t.setAttribute('aria-hidden', 'true');
      t.textContent = sf.length > 1 ? 'Colore della strofa ' + (k + 1) : 'Colore';
      row.append(t, mkKeys(null, 'Colore' + (sf.length > 1 ? ' della strofa ' + (k + 1) : ''), COLORI.map((c, i) => [i, c]), x.colore | 0, v => setColore(k, +v), 3, 'iCol' + k));
      box.appendChild(row);
    });
    if (fid && $(fid)) $(fid).focus({ preventScroll: true });
  }
  // la scheda Idee: sopra il colore di ogni strofa (decide quante idee entrano da sole), sotto le idee da spuntare;
  // sul tasto della scheda il numero delle idee usate
  function ideasUi() {
    const ul = $('ideas'), arr = st.arr;
    ul.innerHTML = '';
    $('ideasFacts').textContent = '';
    ideasColUi();
    const used = arr && st.song ? arr.chosen.length : 0;
    $('ideasCnt').hidden = !used; $('tbIdee').classList.toggle('n', !!used);
    $('ideasCnt').innerHTML = used ? ' ' + used + '<span class="ph"> usate</span>' : '';
    if (!arr || !st.song) { $('ideasBody').hidden = true; return; }
    $('ideasBody').hidden = false;
    const list = arr.ideas, more = arr.more || [], all = st.view.ideasAll;
    // «Tutti i colori»: anche le idee che entrano da sole solo con un colore più ricco, da spuntare una a una
    const rich = !!st.view.ideasMore && more.length > 0;
    const custom = list.some(x => x.forced || x.refused);
    $('ideasReset').hidden = !custom;
    $('ideasNone').hidden = !used;
    $('ideasAll').setAttribute('aria-pressed', String(all));
    $('ideasAll').textContent = all ? 'Solo quelle usate' : 'Mostra le alternative (' + (list.length - used) + ')';
    $('ideasAll').hidden = !list.length || rich;
    $('ideasMore').hidden = !more.length;
    $('ideasMore').setAttribute('aria-pressed', String(rich));
    $('ideasMore').textContent = rich ? 'Solo il colore scelto' : 'Tutti i colori (+' + more.length + ')';
    $('ideasFacts').textContent = list.length ? used + (used === 1 ? ' usata' : ' usate') + ' su ' + list.length : '';
    const note = t => { const li = document.createElement('li'); li.className = 'none'; li.textContent = t; ul.appendChild(li); };
    if (!st.song.chords.length) { note('Scrivi gli accordi: le idee partono da quelli.'); return; }
    if (!list.length && !rich) {
      note(st.opts.strofe.every(x => !x.colore) ? 'Con il colore «Semplice» restano gli accordi scritti, senza idee armoniche. Per averne scegli un colore più ricco nella scheda Strofe: Leggero, Colorito, Ricco, Molto ricco o Audace' + (more.length ? ', oppure tocca «Tutti i colori» e spunta solo le idee che vuoi.' : '.')
        : 'Con questa melodia e questo colore non ho trovato accordi alternativi che non stridano con le note lunghe.' + (more.length ? ' Con «Tutti i colori» vedi quelle dei colori più ricchi.' : ''));
      return;
    }
    // per strofa e, con tutti i colori, nell'ordine del brano
    const show = (rich ? list.concat(more) : all ? list : list.filter(x => x.on || x.refused))
      .slice().sort((a, b) => a.sec - b.sec || (rich ? a.s - b.s : 0));
    if (!show.length) note('Nessuna idea usata: «Mostra le alternative» fa vedere quelle adatte a questo colore.');
    const multi = arr.sections.length > 1;
    let lastSec = -1;
    for (const x of show) {
      if (multi && x.sec !== lastSec) {
        lastSec = x.sec;
        const g = document.createElement('li'); g.className = 'grp';
        const sc = arr.sections[x.sec];
        g.textContent = 'Strofa ' + (x.sec + 1) + ' · ' + COLORI[sc.level] + ' · melodia ai ' + VN[sc.mv].toLowerCase();
        ul.appendChild(g);
      }
      const li = document.createElement('li'); li.className = (x.on ? 'on' : 'off') + (x.extra ? ' extra' : '');
      li.dataset.s = x.s; li.dataset.e = x.e;
      const lab = document.createElement('label');
      const cb = document.createElement('input'); cb.type = 'checkbox'; cb.checked = !!x.on;
      const pos = E.posLabel(st.song, x.s);
      cb.addEventListener('change', () => {
        // un'idea di un colore più ricco tolta torna come prima: fuori, finché non la si spunta
        if (x.extra && !cb.checked) delete st.opts.choices[x.key];
        else st.opts.choices[x.key] = cb.checked;
        save(); run();
      });
      const txt = document.createElement('span'); txt.className = 'ix';
      const c1 = document.createElement('span'); c1.className = 'c';
      c1.textContent = x.line ? fmtSym(x.from[0]) + ' → ' + fmtSym(x.next) : x.from.map(fmtSym).join(' ') + ' → ' + x.to.map(t => fmtSym(t.sym)).join(' ');
      const p1 = document.createElement('span'); p1.className = 'p'; p1.textContent = pos + (x.forced ? ' · scelta da te' : x.refused ? ' · tolta da te' : '');
      const t1 = document.createElement('span'); t1.className = 't'; t1.textContent = x.title + (x.detail ? ' (' + (x.on && x.line ? lineTxt(x) : x.detail) + ')' : '');
      // etichetta colorata: il colore più semplice in cui l'idea entra da sola (Leggero, Ricco, Audace)
      const lv = document.createElement('span'); lv.className = 'lv lv' + x.need; lv.textContent = COLORI[x.need];
      lv.title = x.extra ? 'Idea del colore «' + COLORI[x.need] + '»: con questo colore entra solo se la spunti' : 'Entra da sola dal colore «' + COLORI[x.need] + '» in su';
      txt.append(c1, p1, lv, t1);
      lab.append(cb, txt);
      const pb = document.createElement('button'); pb.type = 'button'; pb.className = 'btn small play1'; pb.textContent = '▶';
      pb.setAttribute('aria-label', 'Ascolta da ' + pos);
      pb.addEventListener('click', () => play(x.s));
      li.append(lab, pb);
      ul.appendChild(li);
    }
    ideaAt = -1; ideaNow(synth.playing ? synth.position() : st.at);
  }
  // la lista delle idee segue la musica: l'idea della battuta che suona (o da cui ripartirà) si accende e,
  // se la scheda Idee è aperta, scorre in vista da sola; così la si toglie senza cercarla
  let ideaAt = -1;
  function ideaNow(pos) {
    const lis = $('ideas').querySelectorAll('li[data-s]');
    let hit = null;
    if (pos != null && pos > 0 || synth.playing) for (const li of lis) if (+li.dataset.s <= pos && pos < +li.dataset.e) { hit = li; break; }
    const k = hit ? [...lis].indexOf(hit) : -1;
    if (k === ideaAt) return;
    ideaAt = k;
    for (const li of lis) li.classList.toggle('now', li === hit);
    if (!hit || $('pnIdee').hidden || (narrow() && !sheetOn()) || typing()) return;
    const box = narrow() ? $('spanels') : $('side'), b = box.getBoundingClientRect(), r = hit.getBoundingClientRect();
    const top = narrow() ? b.top + ($('spanels').querySelector('.shead').offsetHeight || 0) : Math.max(b.top, 0), bot = Math.min(b.bottom, innerHeight);
    if (r.top >= top + 4 && r.bottom <= bot - 4) return;
    const dy = r.top - top - Math.max(8, (bot - top - r.height) / 3);
    box.scrollBy({ top: dy, behavior: reducedMotion.matches ? 'auto' : 'smooth' });
  }

  // ---------- ascolto ----------
  const PLAY_ICON = '<svg viewBox="0 0 20 20" fill="currentColor" aria-hidden="true"><path d="M5 3l12 7-12 7z"/></svg>';
  const PAUSE_ICON = '<svg viewBox="0 0 20 20" fill="currentColor" aria-hidden="true"><rect x="4" y="3.5" width="4.2" height="13" rx="1"/><rect x="11.8" y="3.5" width="4.2" height="13" rx="1"/></svg>';
  $('play').innerHTML = PLAY_ICON;
  $('sheetPlay').innerHTML = PLAY_ICON + '<span class="lbl">Ascolta</span>'; $('sheetPlay').setAttribute('aria-label', 'Ascolta');
  $('rew').innerHTML = '<svg viewBox="0 0 20 20" fill="currentColor" aria-hidden="true"><rect x="3.5" y="4" width="2.4" height="12" rx=".8"/><path d="M16.5 4v12L7 10z"/></svg>';
  const audible = v => synth.solo >= 0 ? synth.solo === v : !synth.mute[v];
  const coarse = matchMedia('(pointer: coarse)');
  const idleHint = () => (coarse.matches ? 'Tocca' : 'Clicca') + (compact() ? ' una nota: parte da lì' : ' una nota per ascoltare da lì, una sillaba per correggerla; tieni premuto su una sigla per cambiarla');
  // note accese: solo quelle delle voci che si sentono davvero. Le note sono già colorate per voce,
  // quindi si accendono con un segno giallo da evidenziatore dietro testa, gambo e sillaba.
  let litItems = [], litCls = 'on';
  const wrapEl = scoreEl.parentNode;
  const marksEl = document.createElement('div');
  marksEl.className = 'marks'; marksEl.setAttribute('aria-hidden', 'true');
  wrapEl.appendChild(marksEl);
  function markRects(m) {
    const g = m.els[0], out = [];
    if (!g || !g.querySelectorAll) return out;
    let parts = g.querySelectorAll('.abcjs-notehead, .abcjs-stem');
    if (!parts.length) parts = [g];
    let l = Infinity, t = Infinity, r = -Infinity, b = -Infinity;
    for (const p of parts) { const q = p.getBoundingClientRect(); if (!q.width && !q.height) continue; l = Math.min(l, q.left); t = Math.min(t, q.top); r = Math.max(r, q.right); b = Math.max(b, q.bottom); }
    if (l < r) out.push({ l, t, r, b, ly: false });
    const ly = g.querySelector('.abcjs-lyric');
    if (ly) { const q = ly.getBoundingClientRect(); if (q.width) out.push({ l: q.left, t: q.top, r: q.right, b: q.bottom, ly: true }); }
    return out;
  }
  function drawMarks() {
    marksEl.textContent = '';
    if (!litItems.length) return;
    const base = wrapEl.getBoundingClientRect(), frag = document.createDocumentFragment();
    for (const m of litItems) for (const q of markRects(m)) {
      const d = document.createElement('i');
      const px = q.ly ? 3 : 5, py = q.ly ? 0 : 3;
      d.className = litCls + (q.ly ? ' ly' : '');
      d.style.left = (q.l - base.left - px).toFixed(1) + 'px';
      d.style.top = (q.t - base.top - py).toFixed(1) + 'px';
      d.style.width = (q.r - q.l + 2 * px).toFixed(1) + 'px';
      d.style.height = (q.b - q.t + 2 * py).toFixed(1) + 'px';
      frag.appendChild(d);
    }
    marksEl.appendChild(frag);
  }
  function paint(items, cls) {
    if (cls === litCls && items.length === litItems.length && items.every((m, i) => m === litItems[i])) return;
    for (const m of litItems) for (const e of m.els) e.classList.remove(litCls);
    litItems = items; litCls = cls;
    for (const m of items) for (const e of m.els) e.classList.add(cls);
    drawMarks();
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
    ideaNow(st.at);
  }
  // mentre suona lo schermo resta acceso: si legge la partitura senza toccarla
  let wake = null, wakeBusy = false, wantWake = false;
  async function keepAwake(on) {
    wantWake = on;
    if (!navigator.wakeLock) return;
    if (on) {
      if (wake || wakeBusy || document.visibilityState !== 'visible') return;
      wakeBusy = true;
      let w = null;
      try { w = await navigator.wakeLock.request('screen'); } catch (e) { w = null; }
      wakeBusy = false;
      if (!w) return;
      w.addEventListener('release', () => { if (wake === w) wake = null; });
      if (wantWake) wake = w; else w.release().catch(() => {});
    } else if (wake) { const w = wake; wake = null; w.release().catch(() => {}); }
  }
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && wantWake) keepAwake(true); });
  function setPlaying(on) {
    keepAwake(on);
    $('play').innerHTML = on ? PAUSE_ICON : PLAY_ICON;
    $('play').setAttribute('aria-label', on ? 'Pausa' : 'Ascolta');
    $('sheetPlay').innerHTML = (on ? PAUSE_ICON : PLAY_ICON) + '<span class="lbl">' + (on ? 'Pausa' : 'Ascolta') + '</span>';
    $('sheetPlay').setAttribute('aria-label', on ? 'Pausa' : 'Ascolta');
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
    ideaNow(pos);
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
  // il telefono ha fermato l'audio (telefonata, un'altra app, pagina sospesa) o non l'ha lasciato partire
  synth.onPause = (pos, err) => {
    halt();
    if (pos != null) st.at = onsetAt(pos);
    showCue();
    if (err) toast('Tocca ▶ per ascoltare');
  };
  synth.onResume = () => play();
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
    const low = narrow() ? Math.min(window.innerHeight, $('side').getBoundingClientRect().top) : window.innerHeight;
    return { top: Math.max(bar.bottom, 0) + 6, bottom: low - 6, stuck: bar.height + 6 };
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
    if (typing()) return; // scrivendo nel pannello la partitura è nascosta: la pagina non si muove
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
  addEventListener('touchmove', e => { if (e.touches.length < 2 && !pinch) userScroll(); }, { passive: true });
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
  const edOpen = () => !!(S.editor && S.editor.isOpen());
  addEventListener('keydown', e => {
    if (e.ctrlKey || e.metaKey || e.altKey || edOpen()) return;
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
  // altezza della barra d'ascolto per l'impaginazione: sul telefono la riga delle voci si apre solo per sceglierle,
  // così aprirla o chiuderla non cambia la dimensione delle note
  function playerH() {
    const p = $('player');
    if (!(compact() && st.view.mixOpen)) return p.offsetHeight;
    return p.offsetHeight - $('mix').offsetHeight - (parseFloat(getComputedStyle(p).rowGap) || 0);
  }
  const VIEW_SHORT = { full: '4 righi', melody: 'testo alla melodia', short: '2 righi' };
  function viewUi() {
    $('view').value = st.view.layout;
    $('viewBtn').textContent = 'Vista: ' + (VIEW_SHORT[st.view.layout] || '4 righi');
    $('viewBtn').setAttribute('aria-expanded', String(!!st.view.vbar));
    $('viewbar').classList.toggle('open', !!st.view.vbar);
    $('player').classList.toggle('mixopen', !!st.view.mixOpen);
    $('voicesBtn').setAttribute('aria-expanded', String(!!st.view.mixOpen));
    const z = st.zoomNow || effZoom();
    $('zoomVal').textContent = Math.round(z * 100) + '%';
    $('zoomOut').disabled = z <= ZMIN + 0.005;
    $('zoomIn').disabled = z >= ZMAX - 0.005;
    $('zoomFit').setAttribute('aria-pressed', String(st.view.zoom === 'auto'));
    $('follow').checked = st.view.follow;
  }
  function setZoom(dir) {
    const z = st.zoomNow || effZoom();
    const next = dir < 0 ? ZOOMS.slice().reverse().find(x => x < z - 0.01) : ZOOMS.find(x => x > z + 0.01);
    if (next == null) return;
    st.view.zoom = next; save();
    keepPlace(drawScore);
  }
  // ridisegna tenendo in vista lo stesso punto della musica
  // (i sistemi cambiano quando cambia l'impaginazione: il punto si ritrova dal tempo, non dal numero del sistema)
  function keepPlace(fn, anchorY) {
    // in cima alla pagina si resta in cima (all'avvio, cambiando vista o zoom); il pizzico tiene il punto sotto le dita
    if (anchorY == null && window.scrollY < 1 && !synth.playing) { fn(); return; }
    const f = frame();
    let k = -1;
    if (synth.playing) k = sysAt(synth.position());
    else {
      const y = anchorY != null ? anchorY : f.top;
      for (let i = 0; i < st.systems.length; i++) { const r = sysBox(i); if (r && r.bottom > y) { k = i; break; } }
    }
    const r0 = k >= 0 ? sysBox(k) : null;
    const t = k >= 0 ? (synth.playing ? synth.position() : st.systems[k].t0) : 0;
    const off = r0 ? r0.top - f.top : 0;
    fn();
    if (!r0 || r0.top >= f.bottom || r0.bottom <= f.top) return;
    const r1 = sysBox(sysAt(t));
    if (r1) window.scrollTo({ top: window.scrollY + (r1.top - f.top) - Math.max(0, Math.min(off, 0.5 * (f.bottom - f.top))), behavior: 'auto' });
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
  // le voci che cantano nel brano (con meno voci le altre tacciono e non si mostrano)
  const singing = () => st.res ? X.sings(st.res) : [true, true, true, true];
  function voiceVis() {
    const sg = singing();
    if (synth.solo >= 0 && !sg[synth.solo]) synth.solo = -1;
    for (let i = 0; i < 4; i++) {
      for (const id of ['vc', 'mxr', 'bvl']) { const el = $(id + i); if (el) el.hidden = !sg[i]; }
    }
    mixState();
  }
  function mixState() {
    const vb = $('voicesBtn'), heard = [], sg = singing();
    vb.innerHTML = '';
    for (let i = 0; i < 4; i++) {
      const on = synth.solo >= 0 ? synth.solo === i : !synth.mute[i];
      heard.push(on || !sg[i]);
      $('vc' + i).classList.toggle('off', !on);
      $('vc' + i).querySelector('.nm').setAttribute('aria-pressed', String(!synth.mute[i]));
      $('vc' + i).querySelector('.so').setAttribute('aria-pressed', String(synth.solo === i));
      // telefono: il pulsante delle voci le mostra tutte, barrate quelle spente, in giallo il solo
      const b = document.createElement('b'); b.textContent = VN[i][0]; b.style.setProperty('--c', 'var(--p' + i + ')');
      if (synth.solo === i) b.className = 'solo'; else if (!on) b.className = 'off';
      if (sg[i]) vb.appendChild(b);
    }
    const what = synth.solo >= 0 ? 'solo ' + VN[synth.solo].toLowerCase() : heard.every(Boolean) ? 'tutte' : 'senza ' + VN.filter((n, i) => !heard[i]).map(n => n.toLowerCase()).join(' e ');
    vb.setAttribute('aria-label', 'Voci: ' + what); vb.title = 'Voci: ' + what + ' (tocca per sceglierle)';
    synth.applyGains();
    if (synth.playing) { const p = synth.position(); if (p != null) paint(soundingAt(p, true), 'on'); }
    else showCue();
  }


  // ---------- mixer: volume e timbro di ogni voce (sono di chi ascolta, come la vista) ----------
  const TIMBRI = S.Synth.TIMBRES;
  const DISTINCT = [2, 3, 4, 1];   // soprani flauto, contralti clarinetto, tenori archi, bassi organo
  function mixOpts() {
    const m = st.view.mix;
    if (!m || !Array.isArray(m.pct) || m.pct.length !== 4 || !Array.isArray(m.tim) || m.tim.length !== 4) st.view.mix = { pct: [100, 100, 100, 100], tim: [0, 0, 0, 0] };
    st.view.mix.fx = S.Synth.cleanFx(st.view.mix.fx);
    return st.view.mix;
  }
  // i volumi e il riverbero si rimescolano al volo; un timbro nuovo ricalcola solo la sua voce, il vibrato, la vocale
  // e il coro le voci che ne dipendono; se si sta ascoltando, si riprende dallo stesso punto
  const voiceFx = f => [f.vib, f.vibHz, f.coro, f.vowel].join();
  function applyMix() {
    const m = mixOpts(), lang = m.lang || 'auto', fxChanged = voiceFx(S.Synth.FX) !== voiceFx(m.fx);
    synth.vol = m.pct.map((p, i) => S.Synth.VOL[i] * p / 100);
    Object.assign(S.Synth.FX, m.fx);
    const timChanged = synth.tim.join() !== m.tim.join() || synth.lang !== lang || fxChanged;
    synth.tim = m.tim.slice(); synth.lang = lang;
    if (timChanged && st.res) {
      if (synth.playing) play(synth.position());
      else synth.prepare(st.res.voices, st.song.tempo);
    } else synth.applyGains();
  }
  let mixT = 0;
  function buildMixPanel() {
    const box = $('mixer'), m = mixOpts();
    box.innerHTML = '';
    VN.forEach((n, i) => {
      const row = document.createElement('div'); row.className = 'mxrow'; row.id = 'mxr' + i; row.hidden = !singing()[i];
      const nm = document.createElement('span'); nm.className = 'mxn';
      const dot = document.createElement('i'); dot.style.background = 'var(--p' + i + ')';
      nm.append(dot, document.createTextNode(n));
      const r = document.createElement('input'); r.type = 'range'; r.min = '0'; r.max = '150'; r.step = '5'; r.value = String(m.pct[i]); r.id = 'mxv' + i;
      r.setAttribute('aria-label', 'Volume dei ' + n.toLowerCase());
      const out = document.createElement('output'); out.htmlFor = r.id; out.textContent = m.pct[i] + '%';
      r.addEventListener('input', () => {
        m.pct[i] = +r.value; out.textContent = r.value + '%';
        clearTimeout(mixT); mixT = setTimeout(() => { applyMix(); save(); }, 120);
      });
      const sel = document.createElement('select'); sel.id = 'mxt' + i;
      sel.setAttribute('aria-label', 'Timbro dei ' + n.toLowerCase());
      TIMBRI.forEach((t, k) => { const o = document.createElement('option'); o.value = String(k); o.textContent = t; sel.appendChild(o); });
      sel.value = String(m.tim[i]);
      sel.addEventListener('change', () => { m.tim[i] = +sel.value; applyMix(); singUi(); save(); });
      row.append(nm, r, out, sel);
      box.appendChild(row);
    });
    fxUi();
    singUi();
  }
  // il suono: riverbero e ambiente, vibrato e velocità, vocale, effetto coro
  function fxUi() {
    const f = mixOpts().fx;
    $('fxRev').value = String(f.rev); $('fxRevO').textContent = f.rev + '%'; $('fxRoom').value = String(f.room);
    $('fxVib').value = String(f.vib); $('fxVibO').textContent = f.vib + '%';
    const hz = $('fxVibHz'), near = [...hz.options].reduce((a, o) => Math.abs(+o.value - f.vibHz) < Math.abs(+a.value - f.vibHz) ? o : a);
    hz.value = near.value;
    $('fxVowel').value = f.vowel; $('fxCoro').checked = f.coro;
  }
  let fxT = 0;
  const setFx = (k, v, wait) => { mixOpts().fx[k] = v; clearTimeout(fxT); fxT = setTimeout(() => { applyMix(); save(); }, wait || 0); };
  $('fxRev').addEventListener('input', e => { $('fxRevO').textContent = e.target.value + '%'; setFx('rev', +e.target.value, 150); });
  $('fxRoom').addEventListener('change', e => setFx('room', +e.target.value));
  // il vibrato ricalcola le voci: si aspetta che il dito si fermi
  $('fxVib').addEventListener('input', e => { $('fxVibO').textContent = e.target.value + '%'; });
  $('fxVib').addEventListener('change', e => setFx('vib', +e.target.value));
  $('fxVibHz').addEventListener('change', e => setFx('vibHz', +e.target.value));
  $('fxVowel').addEventListener('change', e => setFx('vowel', e.target.value));
  $('fxCoro').addEventListener('change', e => setFx('coro', e.target.checked));
  // le voci che cantano le parole: la lingua (riconosciuta dal testo, o scelta) e due righe su cosa aspettarsi
  const LINGUE = { it: 'italiano', en: 'inglese' };
  function singUi() {
    const m = mixOpts(), on = m.tim.includes(S.Synth.SING);
    $('mxSing').hidden = !on;
    if (!on) return;
    const sel = $('mixLang'), auto = st.res ? synth.singLang.call({ lang: 'auto' }, st.res.voices) : 'it';
    sel.options[0].textContent = 'Automatica (' + LINGUE[auto] + ')';
    sel.value = m.lang || 'auto';
    const txt = st.res && st.res.voices.some(vs => vs.some(e => e.lyric && e.lyric.text && /[a-zà-ú]/i.test(e.lyric.text)));
    const sg = singing(), vs = VN.filter((n, i) => sg[i] && m.tim[i] === S.Synth.SING).map(n => n.toLowerCase());
    $('mxSingNote').textContent = (!txt ? 'Questo brano non ha testo: chi canta le parole canta «u».'
      : 'Cantano le parole: ' + vs.join(', ') + '. È una voce sintetica, un po\' robotica: serve a sentire quale sillaba va su quale nota. Negli accordi tenuti le voci che accompagnano cantano la vocale scelta (Uh, Oh, Ah, Mm).');
  }
  $('mixLang').addEventListener('change', e => { mixOpts().lang = e.target.value; applyMix(); save(); });
  $('mixSing').addEventListener('click', () => { mixOpts().tim = [0, 1, 2, 3].map(() => S.Synth.SING); buildMixPanel(); applyMix(); save(); });
  $('mixDistinct').addEventListener('click', () => { mixOpts().tim = DISTINCT.slice(); buildMixPanel(); applyMix(); save(); });
  $('mixReset').addEventListener('click', () => { st.view.mix = null; mixOpts(); buildMixPanel(); applyMix(); save(); });

  // ---------- basi per provare a casa: un MP3 per voce e per tipo ----------
  // Tre tipi, dal più facile: la propria parte forte e le altre piano (si sente l'armonia ma non si confonde
  // chi non è professionista), poi le altre piene con la propria appena accennata, poi le altre senza la propria.
  const BASI = [
    { n: 'Impara la parte', d: 'La tua voce forte, le altre piano: senti l\'armonia senza confonderti.', lv: (v, me, bg) => v === me ? 1 : bg },
    { n: 'Prova con la guida', d: 'Le altre voci piene, la tua appena accennata (10%) come aiuto.', lv: (v, me) => v === me ? 0.1 : 1 },
    { n: 'Prova senza guida', d: 'Le altre voci piene, la tua non c\'è: la canti tu.', lv: (v, me) => v === me ? 0 : 1 },
  ];
  const KBPS = 64;   // il suono è a 16 kHz, mono: di più non migliora, raddoppia solo il peso del file
  function basiOpts() {
    const b = st.view.basi;
    if (!b || !Array.isArray(b.types) || !Array.isArray(b.voices)) st.view.basi = { types: [true, true, true], voices: [true, true, true, true], bg: 15, count: true };
    return st.view.basi;
  }
  function buildBasiPanel() {
    const b = basiOpts(), tb = $('bTypes'), vb = $('bVoices');
    tb.innerHTML = ''; vb.innerHTML = '';
    BASI.forEach((t, k) => {
      const l = document.createElement('label'), c = document.createElement('input'), bt = document.createElement('b'), sm = document.createElement('small');
      c.type = 'checkbox'; c.checked = !!b.types[k]; c.id = 'bt' + k;
      bt.textContent = (k + 1) + ' · ' + t.n; sm.textContent = k === 0 ? t.d.replace('piano', 'piano (' + b.bg + '%)') : t.d;
      c.addEventListener('change', () => { b.types[k] = c.checked; basiCount(); save(); });
      l.append(c, bt, sm); tb.appendChild(l);
    });
    VN.forEach((n, v) => {
      const l = document.createElement('label'), c = document.createElement('input'), dot = document.createElement('i');
      l.id = 'bvl' + v; l.hidden = !singing()[v];
      c.type = 'checkbox'; c.checked = !!b.voices[v]; c.id = 'bv' + v;
      dot.style.background = 'var(--p' + v + ')';
      c.addEventListener('change', () => { b.voices[v] = c.checked; basiCount(); save(); });
      l.append(c, dot, document.createTextNode(n)); vb.appendChild(l);
    });
    $('bBg').value = String(b.bg); $('bCount').checked = b.count !== false;
    basiCount();
  }
  $('bBg').addEventListener('change', e => { basiOpts().bg = +e.target.value; buildBasiPanel(); save(); });
  $('bCount').addEventListener('change', e => { basiOpts().count = e.target.checked; save(); });
  // quante basi e quanto pesano (una stima: durata × 64 kbit/s)
  function basiList() {
    const b = basiOpts(), out = [];
    if (!st.res) return out;
    for (let v = 0; v < 4; v++) {
      if (!b.voices[v] || !st.res.voices[v].some(e => e.midi != null)) continue;
      BASI.forEach((t, k) => { if (b.types[k]) out.push({ v, k }); });
    }
    return out;
  }
  function basiSecs() {
    if (!st.song) return 0;
    const spu = 60 / st.song.tempo / 4;
    return st.song.end * spu + 1.4 + S.Synth.tail(S.Synth.FX) + (basiOpts().count !== false ? countIn().lead : 0.3);
  }
  const mb = n => (n / 1e6).toLocaleString('it-IT', { maximumFractionDigits: 1, minimumFractionDigits: 1 }) + ' MB';
  function basiCount() {
    if (basiRun) return;
    const n = basiList().length, go = $('bGo');
    go.disabled = !n;
    go.textContent = n ? 'Crea ' + (n === 1 ? '1 base MP3' : n + ' basi MP3') : 'Crea le basi';
    // il brano è cambiato dopo aver creato le basi: quelle sotto restano, ma si dice che sono vecchie
    const old = basiFiles.length > 0 && basiFor !== st.res;
    $('bOut').classList.toggle('stale', old);
    note('bNote', !st.res ? '' : !n ? 'Scegli almeno un tipo di base e una voce.'
      : (old ? 'Il brano è cambiato: le basi qui sotto sono della versione di prima. ' : '') + 'Circa ' + mb(basiSecs() * KBPS * 125) + ' per file, ' + Math.round(basiSecs()) + ' secondi.');
  }
  // battuta d'attacco: una battuta intera di clic (sul tempo della battuta, accentato il primo) e, se il brano
  // comincia in levare, i tempi che mancano prima del levare
  function countIn() {
    const song = st.song, spu = 60 / song.tempo / 4, L = E.barLen(song), u = E.beatLen(song) || 4;
    const bars = E.allBars(song), p = E.hasPickup(song) ? bars[1] : 0;
    const C = L + (p ? L - p : 0), clicks = [];
    for (let t = 0; t < C - 1e-6; t += u) clicks.push({ t: 0.25 + t * spu, accent: Math.abs(t % L) < 1e-6 });
    return { clicks, lead: 0.25 + C * spu };
  }
  const safeName = t => String(t || 'Armonizzazione').replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60) || 'Armonizzazione';
  let basiRun = null, basiFiles = [], basiAudio = null, basiFor = null;
  async function makeBasi() {
    if (!st.res || basiRun) return;
    const list = basiList();
    if (!list.length) return;
    halt(); stopPreview();
    const b = basiOpts(), m = mixOpts(), run = basiRun = { stopped: false };
    const title = safeName(st.song.title), tempo = st.song.tempo, voices = st.res.voices;
    const ci = b.count !== false ? countIn() : { clicks: [], lead: 0.3 };
    synth.tim = m.tim.slice(); synth.lang = m.lang || 'auto';
    for (const f of basiFiles) URL.revokeObjectURL(f.url);
    basiFiles = [];
    $('bOut').hidden = true; $('bOut').innerHTML = '';
    $('bProg').hidden = false; $('bGo').disabled = true; $('bBar').value = 0;
    const prog = () => { $('bBar').value = basiFiles.length / list.length; $('bProgT').textContent = 'Basi pronte: ' + basiFiles.length + ' di ' + list.length + '…'; };
    prog(); note('bNote', '');
    await new Promise(r => setTimeout(r, 30));
    const t0 = performance.now();
    let err = null;
    try {
      // tre alla volta (tanti quanti i worker): ogni miscela si calcola, si codifica e si lascia andare
      for (let i = 0; i < list.length && !run.stopped; i += 3) {
        await Promise.all(list.slice(i, i + 3).map(async j => {
          const levels = [0, 1, 2, 3].map(v => BASI[j.k].lv(v, j.v, b.bg / 100) * S.Synth.VOL[v] * m.pct[v] / 100);
          const mix = synth.mixTrack(voices, tempo, levels, ci.clicks, ci.lead);
          const what = VN[j.v] + ' – ' + (j.k + 1) + ' ' + BASI[j.k].n;
          const data = await S.mp3.encode(mix, S.Synth.RATE, KBPS, { title: title + ' – ' + what, artist: VN[j.v], album: title }, run);
          if (run.stopped) return;
          const name = title + ' - ' + VN[j.v] + ' - ' + (j.k + 1) + ' ' + BASI[j.k].n + '.mp3';
          basiFiles.push({ v: j.v, k: j.k, name, data, url: URL.createObjectURL(new Blob([data], { type: 'audio/mpeg' })) });
          prog();
        }));
      }
    } catch (e) {
      if (!run.stopped) err = e && e.message || String(e);
      run.stopped = true;
    }
    basiRun = null;
    $('bProg').hidden = true;
    if (run.stopped) {
      for (const f of basiFiles) URL.revokeObjectURL(f.url);
      basiFiles = []; basiCount();
      note('bNote', err ? 'Le basi non si sono potute creare: ' + err : 'Annullato: nessuna base creata.', err ? 'err' : '');
      return;
    }
    basiFiles.sort((a, c) => a.v - c.v || a.k - c.k);
    basiFor = st.res;
    basiCount();
    note('bNote', '');
    basiOut((performance.now() - t0) / 1000);
  }
  $('bGo').addEventListener('click', makeBasi);
  $('bStop').addEventListener('click', () => { if (!basiRun) return; basiRun.stopped = true; S.mp3.cancel(); });

  // le basi pronte: ascoltarle, mandarle (condivisione del telefono: WhatsApp, posta...) o scaricarle
  const shareable = fs => { try { return !!(navigator.canShare && navigator.canShare({ files: fs })); } catch (e) { return false; } };
  const asFiles = list => list.map(f => new File([f.data], f.name, { type: 'audio/mpeg' }));
  async function shareFiles(list) {
    try { await navigator.share({ files: asFiles(list), title: safeName(st.song && st.song.title) + ' – basi' }); }
    catch (e) { if (!e || e.name !== 'AbortError') toast('Condivisione non riuscita: scarica i file e mandali da lì'); }
  }
  function stopPreview() {
    if (basiAudio) { basiAudio.pause(); }
    for (const b of document.querySelectorAll('#bOut .bp[aria-pressed=true]')) { b.setAttribute('aria-pressed', 'false'); b.innerHTML = PLAY_ICON; }
  }
  function basiOut(secs) {
    const box = $('bOut');
    box.innerHTML = '';
    const tot = basiFiles.reduce((n, f) => n + f.data.length, 0);
    const h = document.createElement('p'); h.className = 'hint';
    h.textContent = (basiFiles.length === 1 ? '1 base pronta' : basiFiles.length + ' basi pronte') + ' (' + mb(tot) + ' in tutto, ' + KBPS + ' kbit/s).';
    const acts = document.createElement('div'); acts.className = 'bacts';
    const all = asFiles(basiFiles.slice(0, 1));
    if (shareable(all)) {
      const sh = document.createElement('button'); sh.type = 'button'; sh.className = 'btn small primary'; sh.textContent = 'Condividi tutte';
      sh.addEventListener('click', () => shareFiles(basiFiles));
      acts.appendChild(sh);
    }
    const zip = document.createElement('button'); zip.type = 'button'; zip.className = 'btn small'; zip.textContent = 'Scarica tutte (ZIP)';
    zip.addEventListener('click', () => saveFile(slug() + '-basi.zip', X.makeZip(basiFiles.map(f => ({ name: f.name, data: f.data })))));
    acts.appendChild(zip);
    box.append(h, acts);
    let lastV = -1;
    for (const f of basiFiles) {
      if (f.v !== lastV) {
        lastV = f.v;
        const g = document.createElement('h4'), dot = document.createElement('i');
        dot.style.background = 'var(--p' + f.v + ')';
        g.append(dot, document.createTextNode(VN[f.v]));
        box.appendChild(g);
      }
      const row = document.createElement('div'); row.className = 'bfile';
      const pb = document.createElement('button'); pb.type = 'button'; pb.className = 'bp'; pb.innerHTML = PLAY_ICON; pb.setAttribute('aria-pressed', 'false');
      pb.setAttribute('aria-label', 'Ascolta ' + VN[f.v].toLowerCase() + ', ' + BASI[f.k].n);
      pb.addEventListener('click', () => {
        const on = pb.getAttribute('aria-pressed') === 'true';
        stopPreview();
        if (on) return;
        halt();
        if (!basiAudio) { basiAudio = new Audio(); basiAudio.setAttribute('playsinline', ''); basiAudio.addEventListener('ended', stopPreview); }
        basiAudio.src = f.url;
        const p = basiAudio.play();
        if (p && p.catch) p.catch(() => stopPreview());
        pb.setAttribute('aria-pressed', 'true'); pb.innerHTML = PAUSE_ICON;
      });
      const tx = document.createElement('span'), sm = document.createElement('small');
      tx.textContent = (f.k + 1) + ' · ' + BASI[f.k].n; sm.textContent = mb(f.data.length);
      tx.appendChild(sm);
      const one = asFiles([f]);
      const bt = document.createElement('button'); bt.type = 'button'; bt.className = 'btn small';
      if (shareable(one)) { bt.textContent = 'Condividi'; bt.addEventListener('click', () => shareFiles([f])); }
      else { bt.textContent = 'Scarica'; bt.addEventListener('click', () => saveFile(f.name, f.data)); }
      row.append(pb, tx, bt);
      box.appendChild(row);
    }
    box.hidden = false;
    toast((basiFiles.length === 1 ? '1 base pronta' : basiFiles.length + ' basi pronte') + ' in ' + Math.max(1, Math.round(secs)) + ' s');
  }

  // ---------- file ----------
  // che file è: dal contenuto (i primi byte), poi dal nome. iOS non conosce .abc e .mxl, quindi lì si può scegliere
  // qualunque file e il tipo si riconosce qui; un PDF o una foto dello spartito si dicono, invece di finire nell'ABC
  // lettura del file anche dove Blob.arrayBuffer e Blob.text mancano (Safari prima di iOS 14)
  const readBuf = b => b.arrayBuffer ? b.arrayBuffer() : new Promise((ok, ko) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = () => ko(r.error); r.readAsArrayBuffer(b); });
  const readText = b => b.text ? b.text() : new Promise((ok, ko) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = () => ko(r.error); r.readAsText(b); });
  async function fileKind(f) {
    const head = new Uint8Array(await readBuf(f.slice(0, 1024)));
    const b4 = String.fromCharCode(...head.slice(0, 4)), name = f.name || '';
    if (b4 === 'MThd') return 'mid';
    if (b4 === 'PK\x03\x04') return /\.(zip)$/i.test(name) ? 'zip' : 'mxl';
    if (b4 === '%PDF') return 'pdf';
    if ((head[0] === 0xFF && head[1] === 0xD8) || b4 === '\x89PNG' || b4 === 'GIF8' || String.fromCharCode(...head.slice(4, 8)) === 'ftyp') return 'img';
    if (head.includes(0)) return null;
    const txt = new TextDecoder().decode(head).replace(/^\uFEFF/, '');
    if (/<score-(partwise|timewise)|<!DOCTYPE score-/i.test(txt) || (/^\s*<\?xml/.test(txt) && /\.(musicxml|xml)$/i.test(name))) return 'xml';
    if (/^[ \t]*[XTMLKQCPVw]:/m.test(txt) || /\.(abc|txt)$/i.test(name)) return 'abc';
    if (/\.(mid|midi)$/i.test(name)) return 'mid';
    return null;
  }
  async function loadFile(f) {
    const name = f.name;
    $('fileName').textContent = 'Apro «' + name + '»…';
    let kind = null;
    try { kind = await fileKind(f); } catch (e) { kind = null; }
    if (kind !== 'mid' && kind !== 'mxl' && kind !== 'xml' && kind !== 'abc') {
      const why = kind === 'pdf' ? 'è un PDF' : kind === 'img' ? 'è un\'immagine' : kind === 'zip' ? 'è un archivio ZIP' : 'non è un file di musica che so leggere';
      const msg = '«' + name + '» ' + why + ': servono un MIDI, un MusicXML o un ABC.' + (kind === 'pdf' || kind === 'img' ? ' Uno spartito in PDF o in foto va prima trascritto.' : '');
      $('fileName').textContent = msg;
      toast(msg, 6000);
      return;
    }
    unlink();
    st.fileName = name;
    $('fileName').textContent = 'File: ' + name;
    $('midiSel').hidden = true; $('partSel').hidden = true;
    try {
      if (kind !== 'abc') setTab('file');
      if (kind === 'mid') {
        st.mid = P.readMIDI(await readBuf(f)); st.xml = null;
        const g = P.guessTracks(st.mid);
        const opt = (t) => (t.name || 'Traccia ' + (t.index + 1)) + ' · ' + t.notes.length + ' note';
        const mel = $('melTrack'), chs = $('chordTrack');
        mel.innerHTML = ''; chs.innerHTML = '';
        const auto = document.createElement('option'); auto.value = -2; auto.textContent = 'ricavati dalle voci'; chs.appendChild(auto);
        const none = document.createElement('option'); none.value = -1; none.textContent = 'nessuno (li scrivo io)'; chs.appendChild(none);
        for (const t of st.mid.tracks) {
          if (!t.notes.length) continue;
          const o = document.createElement('option'); o.value = t.index; o.textContent = opt(t); mel.appendChild(o);
          const c = o.cloneNode(true); c.textContent = 'dalla traccia ' + opt(t); chs.appendChild(c);
        }
        mel.value = String(g.melody); chs.value = String(g.chords);
        $('midiSel').hidden = false;
        st.midGuess = g.melody;
        fromMidi(true);
        // più tracce: si sceglie la melodia ascoltandole (l'ipotesi dell'app è già pronta sotto)
        if (P.distinctTracks(st.mid).length > 1) openTracks(true);
      } else if (kind === 'mxl') {
        st.xml = await P.unzipMXL(await readBuf(f)); st.mid = null; fromXml(true);
      } else if (kind === 'xml') {
        st.xml = await readText(f); st.mid = null; fromXml(true);
      } else {
        // un brano nuovo: la riga degli accordi del brano di prima non vale per questo (le sigle, se ci sono, le
        // scrive l'ABC stesso o si ricavano dalle sue voci)
        $('abc').value = await readText(f); setTab('abc'); st.fileSong = null;
        $('chords').value = ''; st.abcFor = null; st.abcChordSig = null;
        st.seed = 0; st.opts.transpose = 0; st.pendingNew = true;
        runSoon(0); return;
      }
    } catch (e) {
      st.fileSong = null;
      showEmpty('Non riesco a leggere «' + name + '»: ' + e.message);
    }
  }
  // un file nuovo è un brano nuovo (strofe in Semplice, con l'avviso); un'altra traccia o parte dello stesso file
  // tiene colori, scelte e trasposizione
  function afterFileSong(isNew) {
    const s = st.fileSong;
    $('chords').value = s.chords.length ? P.formatChordLine(s) : P.formatChordLine(Object.assign({}, s, { chords: [] }));
    lastKeyFor = null;
    if (isNew) { st.seed = 0; st.opts.transpose = 0; st.pendingNew = true; }
    else growStrofe(s);
    run();
  }
  // il brano cambiato ha più strofe di testo: se ne aggiungono, con il colore dell'ultima
  function growStrofe(song) {
    const nv = Math.max(1, Math.min(6, (song && song.verses) || 1));
    if (st.opts.strofe.length < nv) setStrofe(nv);
  }
  function fromMidi(isNew) {
    st.fileSong = P.midiToSong(st.mid, { melody: +$('melTrack').value, chords: +$('chordTrack').value });
    afterFileSong(isNew === true);
  }
  // scelta della traccia della melodia, con l'ascolto di ogni traccia (pianoforte, dal suo primo attacco)
  const preview = new S.Synth();
  preview.tim = [5, 5, 5, 5];
  let pvBtn = null, pvNew = false;
  function stopPreview() {
    preview.stop();
    if (pvBtn) { pvBtn.innerHTML = PLAY_ICON; pvBtn.setAttribute('aria-label', pvBtn.dataset.label); pvBtn = null; }
  }
  function trackLine(t) {
    let lo = 127, hi = 0;
    for (const n of t.notes) { lo = Math.min(lo, n.midi); hi = Math.max(hi, n.midi); }
    return t.notes.length + ' note · da ' + T.noteName(lo) + ' a ' + T.noteName(hi) + ' · ' + (t.poly >= 0.2 ? 'accordi' : 'una nota alla volta');
  }
  function openTracks(isNew) {
    if (!st.mid) return;
    pvNew = isNew === true;
    const list = $('trkList'), cur = +$('melTrack').value;
    list.innerHTML = '';
    // in cima la traccia scelta ora, poi le altre nell'ordine del file
    const tracks = P.distinctTracks(st.mid).sort((a, b) => (b.index === cur) - (a.index === cur));
    for (const t of tracks) {
      const li = document.createElement('li');
      li.setAttribute('aria-current', t.index === cur ? 'true' : 'false');
      const name = t.name || 'Traccia ' + (t.index + 1);
      const pb = document.createElement('button');
      pb.type = 'button'; pb.className = 'btn tplay'; pb.innerHTML = PLAY_ICON; pb.dataset.label = 'Ascolta ' + name; pb.setAttribute('aria-label', pb.dataset.label);
      pb.addEventListener('click', () => playTrack(t, pb));
      const info = document.createElement('div'); info.className = 'tinfo';
      const b = document.createElement('b'); b.textContent = name;
      const sm = document.createElement('small'); sm.textContent = trackLine(t) + (t.index === st.midGuess ? ' · proposta dall\'app' : '');
      info.append(b, sm);
      const ch = document.createElement('button');
      ch.type = 'button'; ch.className = 'btn small' + (t.index === cur ? ' primary' : ''); ch.textContent = 'Melodia';
      ch.setAttribute('aria-pressed', t.index === cur ? 'true' : 'false');
      ch.addEventListener('click', () => chooseTrack(t.index));
      li.append(pb, info, ch);
      list.appendChild(li);
    }
    if (!$('dlgTracks').open) $('dlgTracks').showModal();
  }
  function playTrack(t, btn) {
    const again = pvBtn === btn;
    stopPreview();
    if (again) return;
    if (synth.playing) pause();
    const unit = st.mid.division / 4, tempo = st.mid.tempo || 100;
    const first = Math.min(...t.notes.map(n => n.tick)), span = 25 / (60 / tempo / 4) * unit; // circa 25 secondi
    const notes = t.notes.filter(n => n.tick - first < span).map(n => ({ start: (n.tick - first) / unit, dur: Math.max(0.5, n.dur / unit), midi: n.midi }));
    try {
      preview.unlock();
      preview.play([notes, [], [], []], tempo, 0, () => stopPreview());
    } catch (e) { toast('L\'audio non è disponibile in questa finestra'); return; }
    pvBtn = btn; btn.innerHTML = PAUSE_ICON; btn.setAttribute('aria-label', 'Ferma');
  }
  function chooseTrack(idx) {
    stopPreview();
    $('dlgTracks').close();
    if (+$('melTrack').value === idx) return;
    $('melTrack').value = String(idx);
    fromMidi(pvNew);
  }
  function fromXml(fillParts) {
    if (fillParts) {
      const { parts } = P.musicXMLParts(st.xml);
      const sel = $('part'); sel.innerHTML = '';
      for (const p of parts) { const o = document.createElement('option'); o.value = p.id; o.textContent = p.name; sel.appendChild(o); }
      $('partSel').hidden = parts.length < 2;
    }
    st.fileSong = P.musicXMLToSong(st.xml, $('part').value);
    afterFileSong(!!fillParts);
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
    if (inClaudeNow()) { toast('Il salvataggio dei file non è disponibile in questa finestra: usa «Copia ABC» o «Copia MusicXML» in Esporta'); return; }
    const blob = new Blob([data]), url = URL.createObjectURL(blob), a = document.createElement('a');
    a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }
  async function openExport() {
    if (!st.res) return;
    // dentro claude.ai senza salvataggio dei file restano solo i pulsanti per copiare il testo
    const inClaude = inClaudeNow(), canSave = !inClaude || !!(await getDownloads()), box = $('expList');
    const L = [['zip', 'Tutto in un file ZIP', 'MIDI, MusicXML e ABC insieme']];
    if (!inClaude) L.push(['xml', 'MusicXML', 'per MuseScore, Finale, Sibelius, Dorico: da rifinire e stampare'], ['mid', 'MIDI', 'le quattro voci per un programma musicale o una tastiera']);
    L.push(['abc', 'ABC', 'il testo della partitura, si riapre anche in questa pagina']);
    box.innerHTML = '';
    for (const [k, t, d] of L) {
      const b = document.createElement('button'), bt = document.createElement('b'), sm = document.createElement('small');
      b.type = 'button'; bt.textContent = t; sm.textContent = d; b.append(bt, sm);
      b.addEventListener('click', () => { $('dlgExp').close(); doExport(k); });
      box.appendChild(b);
    }
    box.hidden = !canSave;
    $('expCopyT').textContent = canSave ? 'Oppure copia il testo:' : 'Copia il testo:';
    note('expNote', !canSave ? 'In questa finestra non si possono salvare file: copia il testo e incollalo in un file o in un programma musicale.' : inClaude ? 'Qui MIDI e MusicXML si salvano dentro lo ZIP.' : '');
    if (!$('dlgExp').open) $('dlgExp').showModal();
  }
  function doExport(k) {
    if (!st.res) return;
    const f = files();
    if (k === 'zip') saveFile(f.name + '.zip', X.makeZip([{ name: f.name + '.mid', data: f.mid }, { name: f.name + '.musicxml', data: f.xml }, { name: f.name + '.abc', data: f.abc }]));
    else if (k === 'xml') saveFile(f.name + '.musicxml', f.xml);
    else if (k === 'mid') saveFile(f.name + '.mid', f.mid);
    else saveFile(f.name + (inClaudeNow() ? '.abc.txt' : '.abc'), f.abc);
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
  // ---------- editor della melodia ----------
  // parte dalla melodia della pagina (ABC o file) con gli accordi della riga degli accordi, nella tonalità
  // in cui è trasportata; "Armonizza" la riscrive come ABC nella pagina, già nella nuova tonalità
  function pageSig() {
    const t = st.opts.transpose ? '|t' + st.opts.transpose : '';
    return (st.tab === 'abc' ? 'abc:' + $('abc').value : 'file:' + st.fileName + ':' + (st.fileSong ? st.fileSong.melody.length : 0)) + t;
  }
  // fresh: si apre sul foglio nuovo (chiave, tonalità, tempo); sheet: su un foglio dell'editor (il testo)
  // more: altre scelte per l'editor (select: tratti di note da scegliere subito, hint: il messaggio)
  function openEditor(fresh, sheet, more) {
    lyrClose();
    if (S.editor) S.editor.unlock();
    halt();
    let doc = null;
    try {
      const base = baseSong();
      if (base && base.melody.length) {
        const cl = P.parseChordLine($('chords').value, base);
        const src = E.transposeSong(Object.assign({}, base, { chords: cl.chords.length ? cl.chords : base.chords }), st.opts.transpose);
        doc = S.sketch.fromSong(src, src.chords.map(c => ({ start: c.start, sym: c.ch.sym })));
      }
    } catch (e) { doc = null; }
    S.editor.open(Object.assign({ doc, from: pageSig(), onApply: applyFromEditor, fresh: fresh === true, sheet: doc ? sheet : null }, doc ? more : null));
  }
  function applyFromEditor(abc, doc, how) {
    if (how && how.nuovo) unlink();
    $('abc').value = abc;
    setTab('abc'); st.fileSong = null; st.fileName = '';
    st.abcFor = null; st.abcChordSig = null;
    const song = P.parseABC(abc);
    $('chords').value = song.chords.length ? P.formatChordLine(song) : '';
    // l'editor scrive la melodia già trasportata: la trasposizione torna a 0. Correggendo il brano della pagina
    // colori delle strofe e idee scelte restano; un foglio nuovo o una melodia ripresa sono un brano nuovo
    const fresh = (how && how.nuovo) || !st.song;
    st.opts.transpose = 0; st.at = 0;
    if (fresh) st.pendingNew = true; else growStrofe(song);
    setSheet(false);
    run();
    $('score').scrollIntoView({ block: 'start' });
    return pageSig();
  }
  $('openEd').addEventListener('click', () => openEditor());
  $('openEd2').addEventListener('click', () => openEditor());
  $('openEdNew').addEventListener('click', () => openEditor(true));
  $('openEdLyr').addEventListener('click', () => openEditor(false, 'edLyr'));

  $('example').addEventListener('click', () => { unlink(); $('abc').value = EXAMPLE; st.abcFor = null; st.abcChordSig = null; st.opts.transpose = 0; st.seed = 0; st.pendingNew = true; runSoon(0); });
  // su iPhone e iPad il filtro dei tipi ingrigisce i file .abc e .mxl (tipi che iOS non conosce): lì niente filtro
  if (/iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) $('file').removeAttribute('accept');
  $('file').addEventListener('change', e => { if (e.target.files[0]) loadFile(e.target.files[0]); e.target.value = ''; });
  const drop = $('drop');
  drop.addEventListener('dragover', e => { e.preventDefault(); drop.classList.add('over'); });
  drop.addEventListener('dragleave', () => drop.classList.remove('over'));
  drop.addEventListener('drop', e => { e.preventDefault(); drop.classList.remove('over'); const f = e.dataTransfer.files[0]; if (f) loadFile(f); });
  $('melTrack').addEventListener('change', () => fromMidi(false));
  $('trkOpen').addEventListener('click', () => openTracks(false));
  $('trkClose').addEventListener('click', () => $('dlgTracks').close());
  $('dlgTracks').addEventListener('close', stopPreview);
  $('chordTrack').addEventListener('change', () => fromMidi(false));
  $('part').addEventListener('change', () => fromXml(false));
  // gli aiuti lunghi (testo fisso, senza pulsanti dentro) si piegano a due righe, con «Mostra tutto» sotto.
  // Il testo è solo accorciato a vista: VoiceOver lo legge comunque per intero, quindi il pulsante non dice
  // «espanso/compresso» (niente aria-expanded), è solo un comodo per chi guarda
  document.querySelectorAll('p.hint:not([id])').forEach((h, i) => {
    if (h.closest('.legend, .lyrbar, #lyrBar, #chBar') || h.querySelector('button, input, select, a') || h.textContent.trim().length < 170) return;
    h.classList.add('fold'); h.id = 'hfold' + i;
    const b = document.createElement('button'); b.type = 'button'; b.className = 'hmore';
    const set = open => { h.classList.toggle('open', open); b.textContent = open ? 'Mostra meno' : 'Mostra tutto'; };
    set(false);
    b.addEventListener('click', () => set(!h.classList.contains('open')));
    h.after(b);
  });
  for (let i = 0; i < 3; i++) $('diff' + i).addEventListener('click', () => { setDiff(i); run(); });
  mkKeys($('nStrofe'), 'Quante strofe', [1, 2, 3, 4, 5, 6].map(n => [n, String(n)]), st.opts.strofe.length, v => { setStrofe(+v); run(); }, 6, 'nStrofe');
  $('plan').addEventListener('click', plan);
  $('ideasAll').addEventListener('click', () => { st.view.ideasAll = !st.view.ideasAll; save(); ideasUi(); });
  $('ideasMore').addEventListener('click', () => { st.view.ideasMore = !st.view.ideasMore; save(); ideasUi(); });
  $('ideasReset').addEventListener('click', () => {
    const prev = harmSnap(), n = Object.keys(prev.choices).length;
    st.opts.choices = {}; save(); run();
    harmUndo(prev, 'Tornate le scelte automatiche: ' + (n === 1 ? 'tolta la tua scelta' : 'tolte le tue ' + n + ' scelte') + ' sulle idee.', 'Annulla', true);
  });
  // togliere tutte le idee usate: restano gli accordi scritti (le idee tolte non vengono sostituite da altre)
  $('ideasNone').addEventListener('click', () => {
    if (!st.arr) return;
    const prev = harmSnap(), n = st.arr.chosen.length;
    for (const x of st.arr.chosen) st.opts.choices[x.key] = false;
    save(); run();
    harmUndo(prev, (n === 1 ? 'Tolta l\'idea armonica' : 'Tolte ' + n + ' idee armoniche') + ': restano gli accordi scritti.', 'Annulla', true);
  });
  $('preset').addEventListener('change', e => { st.opts.preset = e.target.value; run(); });
  $('vociDuo').addEventListener('click', vociDuo);
  $('vociAll').addEventListener('click', () => { for (const x of st.opts.strofe) x.voci = [true, true, true, true]; vociChanged(); });
  $('vociStd').addEventListener('click', () => { st.opts.voci.ranges = [null, null, null, null]; vociChanged(); });
  $('transpose').addEventListener('change', e => { st.opts.transpose = +e.target.value; run(); });
  mkKeys($('padSyl'), 'Vocale degli accordi tenuti', [['Uh', 'Uh'], ['Oh', 'Oh'], ['Ah', 'Ah'], ['Mm', 'Mm'], ['', 'Nessuna']], st.opts.padSyl, v => { st.opts.padSyl = v; run(); }, 5, 'padSyl');
  $('inv').addEventListener('change', e => { st.opts.inv = e.target.checked; run(); });
  $('tempo').addEventListener('change', () => run());
  for (const p of PANELS) {
    $('tb' + p).addEventListener('click', () => {
      if (narrow() && st.view.panel === p && sheetOn()) setSheet(false);
      else { setPanel(p); if (narrow()) setSheet(true); }
      if (p === 'Idee') { ideaAt = -1; requestAnimationFrame(() => ideaNow(synth.playing ? synth.position() : st.at)); }
      save();
    });
  }
  $('stabs').addEventListener('keydown', e => {
    const i = PANELS.indexOf(st.view.panel), n = PANELS.length;
    const j = e.key === 'ArrowRight' ? (i + 1) % n : e.key === 'ArrowLeft' ? (i + n - 1) % n : e.key === 'Home' ? 0 : e.key === 'End' ? n - 1 : null;
    if (j == null) return;
    e.preventDefault(); setPanel(PANELS[j], true); save();
  });
  $('variant').addEventListener('click', () => { st.seed++; run(); });
  $('first').addEventListener('click', () => { st.seed = 0; run(); });
  $('play').addEventListener('click', () => { if (synth.playing) pause(); else play(); });
  $('sheetPlay').addEventListener('click', () => { if (synth.playing) pause(); else play(); });
  $('rew').addEventListener('click', () => { st.at = 0; if (synth.playing) play(0); else { showCue(); followTo(0, 'show'); } });
  $('view').addEventListener('change', e => { st.view.layout = e.target.value; save(); keepPlace(drawScore); });
  $('zoomOut').addEventListener('click', () => setZoom(-1));
  $('zoomIn').addEventListener('click', () => setZoom(1));
  $('zoomFit').addEventListener('click', () => { st.view.zoom = 'auto'; save(); keepPlace(drawScore); });
  $('follow').addEventListener('change', e => {
    st.view.follow = e.target.checked; fol.paused = false; save();
    if (st.view.follow && synth.playing) { const k = sysAt(synth.position()); fol.sys = k; followTo(k, 'show'); }
  });
  $('expBtn').addEventListener('click', openExport);
  // le basi stanno in fondo al Mixer: un tasto in vista ci porta dritto
  const goBasi = () => {
    setPanel('Mix'); if (narrow()) setSheet(true); save();
    requestAnimationFrame(() => { $('basi').scrollIntoView({ block: 'start', behavior: reducedMotion.matches ? 'auto' : 'smooth' }); $('bGo').focus({ preventScroll: true }); });
  };
  $('basiBtn').addEventListener('click', goBasi);
  $('toBasi').addEventListener('click', goBasi);
  $('expClose').addEventListener('click', () => $('dlgExp').close());
  $('expCopyAbc').addEventListener('click', () => { if (st.res) copy(files().abc, 'ABC'); });
  $('expCopyXml').addEventListener('click', () => { if (st.res) copy(files().xml, 'MusicXML'); });
  $('viewBtn').addEventListener('click', () => { st.view.vbar = !st.view.vbar; save(); viewUi(); });
  $('voicesBtn').addEventListener('click', () => { st.view.mixOpen = !st.view.mixOpen; save(); viewUi(); });
  // trascinando giù l'intestazione del pannello lo si chiude, come nelle app
  {
    const head = document.querySelector('.shead'), box = $('spanels');
    let id = null, y0 = 0, t0 = 0, dy = 0;
    head.addEventListener('pointerdown', e => {
      if (!sheetOn() || typing() || e.target.closest('button')) return;
      id = e.pointerId; y0 = e.clientY; t0 = performance.now(); dy = 0;
      head.setPointerCapture(id); box.style.transition = 'none';
    });
    head.addEventListener('pointermove', e => {
      if (e.pointerId !== id) return;
      dy = Math.max(0, e.clientY - y0);
      box.style.transform = dy ? 'translateY(' + dy + 'px)' : '';
    });
    const end = e => {
      if (e.pointerId !== id) return;
      id = null; box.style.transition = '';
      const fast = dy > 30 && dy / Math.max(1, performance.now() - t0) > 0.5;
      if (dy > 90 || fast) {
        box.style.transform = 'translateY(100%)';
        setTimeout(() => { setSheet(false); box.style.transform = ''; $('tb' + st.view.panel).focus({ preventScroll: true }); }, reducedMotion.matches ? 0 : 170);
      } else box.style.transform = '';
    };
    head.addEventListener('pointerup', end); head.addEventListener('pointercancel', end);
  }
  $('upd').addEventListener('click', updNow);
  $('sheetUpd').addEventListener('click', updNow);
  qualEl.addEventListener('click', () => { setSheet(false); $('checksBox').scrollIntoView({ block: 'start', behavior: reducedMotion.matches ? 'auto' : 'smooth' }); });
  $('sheetClose').addEventListener('click', () => { setSheet(false); $('tb' + st.view.panel).focus({ preventScroll: true }); });
  $('spanels').addEventListener('focusin', e => {
    if (narrow() && coarse.matches && sheetOn() && e.target.matches && e.target.matches(TYPE_SEL)) typingOn(e.target);
  });
  // si esce un po' dopo: un tocco su un pulsante del pannello arriva prima che la pagina cambi sotto il dito
  $('spanels').addEventListener('focusout', () => {
    setTimeout(() => { const a = document.activeElement; if (!(a && $('spanels').contains(a) && a.matches(TYPE_SEL))) typingOff(); }, 120);
  });
  new ResizeObserver(coverVars).observe($('side'));
  addEventListener('resize', () => { if (!narrow() && sheetOn()) setSheet(false); coverVars(); });
  document.addEventListener('keydown', e => {
    if (e.key !== 'Escape' || !sheetOn() || document.querySelector('dialog[open]') || edOpen()) return;
    setSheet(false); $('tb' + st.view.panel).focus();
  });
  // primo avvio con l'esempio: i quattro modi per cominciare in un posto solo
  const START_X = 'satb-start-x';
  function startUi() {
    let off = false;
    try { off = localStorage.getItem(START_X) === '1'; } catch (e) { /* niente memoria */ }
    $('start').hidden = off || !(st.tab === 'abc' && $('abc').value === EXAMPLE && !st.cloud);
  }
  $('startNew').addEventListener('click', () => openEditor(true));
  $('startFile').addEventListener('click', () => $('file').click());
  $('startAbc').addEventListener('click', () => { setTab('abc'); openPanel('Mel'); const t = $('abc'); t.focus(); t.select(); });
  $('startOpen').addEventListener('click', () => openDialog());
  $('startX').addEventListener('click', () => { try { localStorage.setItem(START_X, '1'); } catch (e) { /* niente memoria */ } startUi(); });
  $('copyAbc').addEventListener('click', () => { if (st.res) copy(files().abc, 'ABC'); });
  $('copyXml').addEventListener('click', () => { if (st.res) copy(files().xml, 'MusicXML'); });
  document.addEventListener('keydown', e => {
    if (!(e.ctrlKey || e.metaKey) || edOpen() || document.querySelector('dialog[open]')) return;
    if (e.key === 'Enter') { e.preventDefault(); run(); }
    else if (e.key === 's' || e.key === 'S') { e.preventDefault(); if (e.shiftKey) saveAsDialog(); else cloudSave(); }
  });
  let rw = 0, lastW = 0;
  const ro = new ResizeObserver(() => {
    sysBoxes = null; drawMarks();
    const w = $('score').clientWidth;
    if (Math.abs(w - lastW) < 40) return;
    lastW = w; clearTimeout(rw); rw = setTimeout(() => { if (st.res) keepPlace(drawScore); }, 250);
  });
  let fitH = innerHeight;
  addEventListener('resize', () => {
    if (st.view.zoom !== 'auto' || coarse.matches || Math.abs(innerHeight - fitH) < 100) return;
    fitH = innerHeight; clearTimeout(rw); rw = setTimeout(() => { if (st.res) keepPlace(drawScore); }, 300);
  });
  ro.observe($('score'));
  $('fitEdDn').addEventListener('click', () => susOpen(-1));
  $('fitEdUp').addEventListener('click', () => susOpen(1));
  $('fitWide').addEventListener('click', fitWiden);
  $('fitApply').addEventListener('click', () => {
    const p = st.fit && st.fit.prop;
    if (!p) return;
    if (p.preset) { st.opts.preset = p.preset; $('preset').value = p.preset; }
    st.opts.transpose = p.t; $('transpose').value = String(p.t);
    run();
  });

  // il primo tocco sulla pagina prepara il lettore audio (sul telefono si sblocca solo con un gesto)
  for (const ev of ['touchend', 'click', 'keydown']) document.addEventListener(ev, () => synth.unlock(), { once: true, capture: true });

  // ---------- archivio condiviso (Supabase) ----------
  // "Salva" scrive sopra l'armonizzazione aperta dall'archivio, solo se nel frattempo nessuno l'ha salvata;
  // "Salva con nome" ne crea una nuova. La versione di prima resta archiviata nel database.
  const WHO = 'satb-autore';
  const who = () => { try { return localStorage.getItem(WHO) || ''; } catch (e) { return ''; } };
  const setWho = (v) => { try { localStorage.setItem(WHO, v); } catch (e) { /* niente spazio */ } };
  const workSig = () => JSON.stringify(workData());
  const norm = (t) => String(t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim();
  let cloudBusy = false, listCache = null;
  function when(iso) {
    const d = new Date(iso), now = new Date();
    if (isNaN(d)) return '';
    const hm = d.toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' });
    const day = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
    const dd = Math.round((day(now) - day(d)) / 864e5);
    if (dd === 0) return 'oggi alle ' + hm;
    if (dd === 1) return 'ieri alle ' + hm;
    return 'il ' + d.toLocaleDateString('it-IT', { day: 'numeric', month: 'short', year: d.getFullYear() === now.getFullYear() ? undefined : 'numeric' });
  }
  const cloudDirty = () => !!st.cloud && st.cloud.sig !== workSig();
  function storeUi() {
    const c = st.cloud, stt = $('storeState');
    $('cloudSave').disabled = $('cloudSaveAs').disabled = !st.res || cloudBusy;
    $('storeName').textContent = c ? c.titolo : (st.song && st.song.title) || 'Senza titolo';
    stt.className = 'chip';
    let pending = true;
    if (!c) stt.textContent = 'non ancora nell\'archivio';
    else if (cloudDirty()) { stt.textContent = 'modifiche non salvate'; stt.classList.add('dirty'); }
    else { stt.textContent = 'salvata ' + when(c.updated_at) + (c.modificato_da ? ' da ' + c.modificato_da : ''); stt.classList.add('saved'); pending = false; }
    // in evidenza solo quando un brano dell'archivio ha modifiche che gli altri non vedono ancora
    $('cloudSave').classList.toggle('primary', !!c && pending && !!st.res);
    startUi();
  }
  function linkTo(row, sig) {
    st.cloud = { id: row.id, titolo: row.titolo, versione: row.versione, autore: row.autore, modificato_da: row.modificato_da, updated_at: row.updated_at, sig };
    if (listCache) { listCache = listCache.filter(r => r.id !== row.id); listCache.unshift(row); }
    save(); storeUi();
  }
  // un brano nuovo non è più quello dell'archivio: "Salva" chiederà un nome
  function unlink() { if (st.cloud) { st.cloud = null; save(); storeUi(); } }
  function record(titolo) {
    return { titolo, tonalita: T.keyName(st.song.key), dati: workData(), abc: X.toABC(st.song, st.res, { barsPerLine: 4 }) };
  }
  function note(id, text, kind) { const el = $(id); el.textContent = text || ''; el.className = 'dnote' + (kind ? ' ' + kind : ''); }
  function ask(title, text, btns) {
    return new Promise(done => {
      const d = $('dlgAsk'), box = $('askActs');
      $('askT').textContent = title; $('askTxt').textContent = text;
      box.innerHTML = '';
      let val = null, first = null;
      for (const [v, label, primary] of btns) {
        const b = document.createElement('button'); b.type = 'button'; b.className = 'btn' + (primary ? ' primary' : ''); b.textContent = label;
        b.addEventListener('click', () => { val = v; d.close(); });
        box.appendChild(b);
        if (primary) first = b;
      }
      d.addEventListener('close', () => done(val === 'no' ? null : val), { once: true });
      d.showModal();
      if (first) first.focus();
    });
  }
  function cloudFail(e) { toast(e && e.message ? e.message : 'Archivio non raggiungibile'); }

  async function cloudSave(force) {
    if (!st.res || cloudBusy) return;
    const c = st.cloud;
    if (!c) { saveAsDialog(); return; }
    cloudBusy = true; storeUi(); $('storeState').textContent = 'salvataggio…'; $('storeState').className = 'chip';
    let conflictWith = null;
    try {
      const sig = workSig();
      const row = await S.cloud.update(c.id, Object.assign(record(c.titolo), { modificato_da: who() || null }), c.versione, force === true);
      if (row) { linkTo(row, sig); toast('Salvata: «' + row.titolo + '»'); }
      else conflictWith = c;
    } catch (e) { cloudFail(e); }
    cloudBusy = false; storeUi();
    if (conflictWith) await conflict(conflictWith);
  }
  async function conflict(c) {
    let info = null;
    try { info = await S.cloud.info(c.id); } catch (e) { cloudFail(e); return; }
    if (!info) {
      const a = await ask('Non è più nell\'archivio', '«' + c.titolo + '» è stata tolta dall\'archivio. Puoi salvarla di nuovo, con un nome.', [['no', 'Annulla'], ['as', 'Salva con nome', true]]);
      if (a === 'as') { st.cloud = null; saveAsDialog(); }
      return;
    }
    const a = await ask('Qualcuno l\'ha salvata dopo di te',
      '«' + info.titolo + '» è stata salvata ' + when(info.updated_at) + (info.modificato_da ? ' da ' + info.modificato_da : '') + ', dopo che l\'hai aperta o salvata tu. Puoi salvare la tua come nuova, oppure sovrascriverla: la versione di prima resta comunque archiviata.',
      [['no', 'Annulla'], ['over', 'Sovrascrivi'], ['as', 'Salva con nome', true]]);
    if (a === 'as') saveAsDialog();
    else if (a === 'over') cloudSave(true);
  }

  function dupNote() {
    const n = norm($('saveName').value);
    if (!n) { note('saveNote', ''); return; }
    if (st.cloud && norm(st.cloud.titolo) === n) { note('saveNote', 'È il nome di quella aperta: ne salvi una copia. Per aggiornarla usa «Salva».', 'warn'); return; }
    const same = (listCache || []).find(r => norm(r.titolo) === n);
    note('saveNote', same ? 'C\'è già un\'armonizzazione con questo nome' + (same.autore ? ' (di ' + same.autore + ')' : '') + ': questa si aggiunge, non la sostituisce.' : '', same ? 'warn' : '');
  }
  async function loadList() {
    listCache = await S.cloud.list();
    return listCache;
  }
  function saveAsDialog() {
    if (!st.res || cloudBusy) return;
    $('saveName').value = (st.cloud && st.cloud.titolo) || (st.song && st.song.title) || '';
    $('saveWho').value = who();
    $('saveGo').disabled = false;
    note('saveNote', '');
    $('dlgSave').showModal();
    $('saveName').focus(); $('saveName').select();
    dupNote();
    loadList().then(() => { if ($('dlgSave').open) dupNote(); }, () => { /* l'avviso sui doppioni è facoltativo */ });
  }
  $('saveName').addEventListener('input', dupNote);
  $('saveCancel').addEventListener('click', () => $('dlgSave').close());
  $('saveForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (cloudBusy || !st.res) return;
    const titolo = $('saveName').value.trim();
    if (!titolo) { note('saveNote', 'Scrivi un nome.', 'err'); $('saveName').focus(); return; }
    const nome = $('saveWho').value.trim();
    setWho(nome);
    cloudBusy = true; $('saveGo').disabled = true; note('saveNote', 'Salvataggio…');
    try {
      const sig = workSig();
      const row = await S.cloud.create(Object.assign(record(titolo), { autore: nome || null }));
      linkTo(row, sig);
      $('dlgSave').close();
      toast('Salvata nell\'archivio: «' + row.titolo + '»');
    } catch (err) { note('saveNote', err.message, 'err'); }
    cloudBusy = false; $('saveGo').disabled = false; storeUi();
  });

  function listUi() {
    const f = norm($('openFind').value), ul = $('openList');
    ul.innerHTML = '';
    if (!listCache) return;
    const rows = listCache.filter(r => !f || norm([r.titolo, r.autore, r.modificato_da, r.tonalita].join(' ')).includes(f));
    note('openNote', !listCache.length ? 'L\'archivio è ancora vuoto: salva la prima armonizzazione con «Salva con nome».' : !rows.length ? 'Nessuna armonizzazione trovata con «' + $('openFind').value.trim() + '».' : '');
    for (const r of rows) {
      const li = document.createElement('li'), b = document.createElement('button'), t = document.createElement('b'), m = document.createElement('small');
      b.type = 'button';
      t.textContent = r.titolo;
      const by = r.modificato_da && r.modificato_da !== r.autore ? (r.autore ? r.autore + ', modificata da ' + r.modificato_da : 'modificata da ' + r.modificato_da) : (r.autore || '');
      m.textContent = [r.tonalita, by, (r.versione > 1 ? 'salvata ' : 'creata ') + when(r.updated_at)].filter(Boolean).join(' · ');
      b.append(t, m);
      if (st.cloud && r.id === st.cloud.id) { b.setAttribute('aria-current', 'true'); m.textContent += ' · aperta ora'; }
      b.addEventListener('click', () => openOne(r));
      li.appendChild(b); ul.appendChild(li);
    }
  }
  async function openDialog() {
    $('openFind').value = '';
    $('openList').innerHTML = '';
    note('openNote', 'Carico l\'archivio…');
    $('dlgOpen').showModal();
    try { await loadList(); listUi(); } catch (e) { note('openNote', e.message, 'err'); }
  }
  // c'è qualcosa che andrebbe perso aprendone un'altra?
  function workAtRisk() {
    if (st.cloud) return cloudDirty();
    return !!st.res && !(st.tab === 'abc' && $('abc').value === EXAMPLE);
  }
  async function openOne(r) {
    if (st.cloud && r.id === st.cloud.id && !cloudDirty()) { $('dlgOpen').close(); return; }
    if (workAtRisk()) {
      const msg = st.cloud ? 'Le modifiche a «' + st.cloud.titolo + '» non sono salvate: aprendo «' + r.titolo + '» le perdi.' : 'Quello che hai ora nella pagina non è nell\'archivio: aprendo «' + r.titolo + '» lo perdi.';
      const a = await ask('Aprire «' + r.titolo + '»?', msg, [['no', 'Annulla'], ['open', 'Apri lo stesso', true]]);
      if (a !== 'open') return;
    }
    note('openNote', 'Apro «' + r.titolo + '»…');
    try {
      const full = await S.cloud.get(r.id);
      if (!full) { note('openNote', '«' + r.titolo + '» non è più nell\'archivio.', 'err'); listCache = listCache.filter(x => x.id !== r.id); listUi(); return; }
      $('dlgOpen').close();
      loadRecord(full);
    } catch (e) { note('openNote', e.message, 'err'); }
  }
  function loadRecord(r) {
    halt(); st.at = 0; setSheet(false);
    applySaved(r.dati);
    st.pendingNew = false;
    run();
    linkTo(r, workSig());
    toast('Aperta: «' + r.titolo + '»');
    if (narrow()) document.querySelector('.main').scrollIntoView({ block: 'start' });
  }
  $('cloudSave').addEventListener('click', () => cloudSave());
  $('cloudSaveAs').addEventListener('click', saveAsDialog);
  $('cloudOpen').addEventListener('click', openDialog);
  $('openClose').addEventListener('click', () => $('dlgOpen').close());
  $('openFind').addEventListener('input', listUi);
  // un tocco fuori dal riquadro lo chiude
  for (const id of ['dlgSave', 'dlgOpen', 'dlgExp']) {
    $(id).addEventListener('click', e => {
      const d = e.currentTarget, r = d.getBoundingClientRect();
      if (e.target === d && (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)) d.close();
    });
  }

  // ---------- avvio ----------
  // melodia, accordi e impostazioni salvati (in questo browser o nell'archivio condiviso)
  // voci salvate (o nessuna, nelle versioni precedenti): quattro sì/no e quattro estensioni [grave, acuta] o null
  function normVoci(x) {
    const on = [0, 1, 2, 3].map(i => !(x && Array.isArray(x.on) && x.on[i] === false));
    const ranges = [0, 1, 2, 3].map(i => {
      const r = x && Array.isArray(x.ranges) && x.ranges[i];
      return Array.isArray(r) && r[0] >= NMIN && r[1] <= NMAX && r[1] - r[0] >= VSPAN ? [r[0] | 0, r[1] | 0] : null;
    });
    return { on, ranges };
  }
  function applySaved(saved) {
    $('abc').value = saved && saved.abc ? saved.abc : EXAMPLE;
    for (const k of Object.keys(st.opts)) delete st.opts[k];
    Object.assign(st.opts, JSON.parse(OPTS0));
    if (saved && saved.opts) {
      const o = saved.opts;
      Object.assign(st.opts, o);
      // versione precedente: una sola strofa con melodia e stile
      if (!Array.isArray(o.strofe) || !o.strofe.length) st.opts.strofe = [{ colore: 1, mv: o.melVoice || 0, mode: o.mode === 'pad' ? 'pad' : 'homo' }];
      // colori salvati prima di Leggero e Molto ricco (Semplice, Colorito, Ricco, Audace)
      if (o.cv !== 2) st.opts.strofe = st.opts.strofe.map(x => Object.assign({}, x, { colore: A.FROM_OLD[Math.max(0, Math.min(3, x.colore | 0))] }));
      st.opts.cv = 2;
      if (!(o.diff >= 0 && o.diff <= 2)) st.opts.diff = 1;
      if (!o.choices || typeof o.choices !== 'object') st.opts.choices = {};
      st.opts.voci = normVoci(o.voci);
      // voci che cantano: prima per tutto il brano (voci.on), ora per ogni strofa
      const on0 = st.opts.voci.on;
      st.opts.strofe = st.opts.strofe.map(x => Object.assign({}, x, { voci: [0, 1, 2, 3].map(i => Array.isArray(x.voci) ? x.voci[i] !== false : on0[i]) }));
      st.opts.voci.on = [true, true, true, true];
      delete st.opts.melVoice; delete st.opts.mode; delete st.opts.ext;
    }
    st.seed = saved && saved.seed ? saved.seed : 0;
    $('preset').value = st.opts.preset; $('padSyl').value = st.opts.padSyl;
    $('inv').checked = st.opts.inv;
    setDiff(st.opts.diff);
    fillTranspose(null); lastKeyFor = null;
    st.abcFor = null; st.abcChordSig = null; st.mid = null; st.xml = null;
    $('midiSel').hidden = true; $('partSel').hidden = true;
    if (saved && saved.tab === 'file' && saved.fileSong) {
      st.fileSong = saved.fileSong; st.fileName = saved.fileName || '';
      $('fileName').textContent = st.fileName ? 'File: ' + st.fileName + ' (ricaricalo per cambiare traccia)' : '';
      setTab('file');
    } else { st.fileSong = null; st.fileName = ''; $('fileName').textContent = ''; setTab('abc'); }
    // la riga degli accordi salvata vince su quella letta dall'ABC
    if (saved && saved.chords != null) {
      if (st.tab === 'abc') { st.abcSong = readABC($('abc').value); st.abcFor = $('abc').value; st.abcChordSig = st.abcSong.chords.length ? P.formatChordLine(st.abcSong) : null; }
      $('chords').value = saved.chords;
    }
    if (saved && saved.tempo) { st.baseTempoFor = st.tab === 'abc' ? st.abcSong : st.fileSong; $('tempo').value = saved.tempo; }
  }
  function start(data) {
    let saved = data && Object.keys(data).length ? data : null;
    if (!saved) { try { saved = JSON.parse(localStorage.getItem(LS) || 'null'); } catch (e) { saved = null; } }
    buildMixer(); mixState();
    if (saved && saved.view) {
      Object.assign(st.view, saved.view);
      if (saved.view.v !== 2) { st.view.zoom = 'auto'; st.view.v = 2; } // prima versione: zoom fisso al 100%
    }
    if (st.view.zoom !== 'auto' && !(st.view.zoom >= ZMIN && st.view.zoom <= ZMAX)) st.view.zoom = 'auto';
    buildMixPanel(); buildBasiPanel(); applyMix();
    viewUi();
    setPanel(st.view.panel);
    applySaved(saved);
    if (!saved) st.pendingNew = true;
    st.cloud = saved && saved.cloud && saved.cloud.id ? saved.cloud : null;
    $('abc').addEventListener('input', startUi);
    setSheet(false);
    run();
    storeUi();
    if (window.claude && window.claude.hot && window.claude.hot.snapshot) window.claude.hot.snapshot(snapshot);
  }
  if (window.claude && window.claude.hot && window.claude.hot.ready) window.claude.hot.ready(start);
  else start((window.claude && window.claude.hot && window.claude.hot.data) || {});
}
