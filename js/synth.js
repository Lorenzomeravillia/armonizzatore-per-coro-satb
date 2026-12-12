/* Sintetizzatore corale: un piccolo coro per parte, volume e solo per ciascuna, riverbero e vibrato regolabili.
   Il suono non si genera mentre suona: le quattro voci si calcolano prima (in JavaScript, a pezzi, senza
   bloccare la pagina) e il brano suona come un file audio WAV nel lettore audio del browser (<audio>).
   Sul telefono e nelle app (schermata Home, app che aprono la pagina) il lettore audio è molto più solido
   dell'audio generato al momento: suona anche con l'interruttore del silenzioso, riparte dopo essere
   passati a un'altra app, non gracchia sui telefoni lenti. Il mixer rimescola le voci già pronte, le mette
   nello spazio (stereo) e aggiunge il riverbero. */
(function (S) {
  'use strict';
  const RATE = 16000;          // basta per le voci: sopra i 7 kHz non hanno quasi nulla
  const GAIN = 2.8;            // livello di uscita (con un limite contro la saturazione)
  const TAIL = 1.4;            // dopo l'ultima nota

  // ---------- la voce «Voce»: un piccolo coro per ogni parte ----------
  // Ogni parte la cantano tre cantori (uno solo se l'effetto coro è spento) con le piccole differenze di un coro
  // vero: su ogni nota ciascuno è un poco più alto o più basso (pochi centesimi di semitono), attacca e cambia
  // nota un attimo prima o dopo gli altri, ha il suo vibrato. Le note di una frase sono legate: la voce scivola
  // dall'una all'altra e si riprende appena quando ripete la stessa nota; il vibrato arriva sulle note lunghe.
  // Il suono: la vibrazione delle corde vocali (armoniche fino a 7 kHz, come in sing.js), un filo di fiato e
  // cinque formanti in cascata, la vocale; i soprani acuti alzano la prima formante sulla nota, come fanno i cantanti.
  const FT = 32, FS = FT / RATE;                     // i parametri si aggiornano ogni 2 ms
  const VOW = { u: [320, 750, 2350], o: [460, 880, 2450], a: [700, 1220, 2600] };   // F1-F3 di una voce maschile
  const FSC = [1.17, 1.1, 1, 0.94], F4 = [3900, 3700, 3400, 3250], F5 = [4950, 4700, 4400, 4200];
  const BWS = [[130, 150, 200, 280, 330], [130, 150, 200, 280, 330], [100, 120, 170, 250, 300], [100, 120, 170, 250, 300]];
  const MID = [71, 64, 57, 50];      // il centro di ogni voce: sopra si canta un poco più forte, sotto più piano
  const VREF = 0.035;                // l'energia di una nota tenuta (la stessa di sing.js e degli altri timbri)
  // la sorgente: tabelle per ottava, con le armoniche fino a 7,2 kHz; hi: senza la fondamentale (vedi voice)
  const GLOT = [[], []];
  function glot(b, hi) {
    hi = hi ? 1 : 0;
    if (GLOT[hi][b]) return GLOT[hi][b];
    const N = 2048, t = new Float32Array(N + 1), K = Math.max(1, Math.floor(7200 / (55 * Math.pow(2, b + 1))));
    let pk = 0;
    for (let i = 0; i < N; i++) { let x = 0; for (let k = 1; k <= K; k++) x += Math.sin(2 * Math.PI * k * i / N) / k; pk = Math.max(pk, Math.abs(x)); }
    for (let i = 0; i < N; i++) { let x = 0; for (let k = 1 + hi; k <= K; k++) x += Math.sin(2 * Math.PI * k * i / N) / k; t[i] = x / pk; }
    t[N] = t[0];
    t.K = K; t.pk = pk;
    return (GLOT[hi][b] = t);
  }
  const octOf = hz => Math.max(0, Math.min(7, Math.floor(Math.log2(hz / 55))));
  function rng(seed) {
    let s = (seed >>> 0) || 0x9e3779b9;
    return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
  }
  const gauss = r => Math.sqrt(-2 * Math.log(r() || 1e-9)) * Math.cos(2 * Math.PI * r());
  const scurve = u => u <= 0 ? 0 : u >= 1 ? 1 : 0.5 - 0.5 * Math.cos(Math.PI * u);
  // le formanti della voce v sulla vocale scelta, con la prima che non sta sotto la nota (hz)
  function formants(v, vowel, hz) {
    const F = (VOW[vowel] || VOW.o).map(f => f * FSC[v]);
    const f1 = Math.max(F[0], 1.08 * hz);
    return [f1, Math.max(F[1], f1 + 220), F[2], F4[v], F5[v]];
  }
  // quanto esce dalla cascata con quella nota: serve a dare a ogni nota la stessa energia, qualunque armonica
  // cada sulle formanti (si conserva per quarti di semitono)
  const GCACHE = new Map();
  function gainOf(v, vowel, hz, kt) {
    const q = Math.round(48 * Math.log2(hz / 27.5)), key = v + vowel + q;
    let g = GCACHE.get(key);
    if (g) return g;
    const f = 27.5 * Math.pow(2, q / 48), tab = glot(octOf(f)), F = formants(v, vowel, f), B = BWS[v];
    let e = 0, e1 = 0;
    for (let k = 1; k <= tab.K && k * f < RATE / 2; k++) {
      const w = 2 * Math.PI * k * f / RATE, a = 1 / (k * tab.pk);
      let h2 = kt * kt / (1 - 2 * (1 - kt) * Math.cos(w) + (1 - kt) * (1 - kt));
      for (let r = 0; r < 5; r++) {
        const rr = Math.exp(-Math.PI * B[r] / RATE), b1 = 2 * rr * Math.cos(2 * Math.PI * F[r] / RATE), c1 = -rr * rr, a0 = 1 - b1 - c1;
        const re = 1 - b1 * Math.cos(w) - c1 * Math.cos(2 * w), im = b1 * Math.sin(w) + c1 * Math.sin(2 * w);
        h2 *= a0 * a0 / (re * re + im * im);
      }
      e += a * a * h2 / 2;
      if (k === 1) e1 = a * a * h2 / 2;
    }
    g = [e || 1e-12, Math.max(1e-12, e - e1)];
    GCACHE.set(key, g);
    return g;
  }
  // i piani dei cantori: altezza (in semitoni), intensità e peso del vibrato, ogni 2 ms
  // notes: [{t0, t1, midi}] in secondi, in ordine e senza sovrapposizioni
  function plan(notes, NF, K, coro, r, v, sc) {
    const phr = [];
    for (const n of notes) {
      const last = phr[phr.length - 1], p = last && last[last.length - 1];
      if (p && n.t0 - p.t1 < 0.02) last.push(n); else phr.push([n]);
    }
    const fr = t => Math.round(t / FS);
    const sing = [];
    for (let s = 0; s < K; s++) {
      const P = new Float32Array(NF).fill(NaN), A = new Float32Array(NF), W = new Float32Array(NF);
      phr.forEach((ph, pi) => {
        const next = phr[pi + 1];
        // attacco: chi un poco prima, chi un poco dopo (entro 25 ms); la fine come scritta, ± 12 ms
        const on = ph[0].t0 + (coro ? 0.025 * r() : 0), end = ph[ph.length - 1].t1 + (coro ? 0.024 * (r() - 0.5) : 0);
        const tb = ph.map((n, i) => i === 0 ? on : n.t0 + (coro ? 0.02 * (r() - 0.5) : 0));
        const pitch = ph.map(n => n.midi + (coro ? sc * gauss(r) : 0));     // pochi centesimi di scarto tra i cantori
        const att = Math.min(0.07, (ph[0].t1 - ph[0].t0) / 3), rs = end - 0.05;
        let rel = 0.16;
        if (next) rel = Math.max(0.03, Math.min(rel, next.t0 - rs - 0.005));
        const j0 = Math.max(0, fr(on) - 2), j1 = Math.min(NF, fr(rs + rel) + 2);
        for (let j = j0; j < j1; j++) {
          const t = j * FS;
          let i = 0;
          while (i + 1 < ph.length && t >= tb[i + 1]) i++;
          const n = ph[i], d = n.t1 - n.t0, last = i === ph.length - 1;
          // altezza: la nota; legato, si scivola verso la successiva (da 20-30 ms prima a 40-60 ms dopo)
          let p = pitch[i];
          if (i + 1 < ph.length) {
            const big = Math.abs(ph[i + 1].midi - n.midi) > 5, g1 = big ? 0.03 : 0.02, g2 = big ? 0.06 : 0.04;
            if (t > tb[i + 1] - g1) p += (pitch[i + 1] - p) * scurve((t - tb[i + 1] + g1) / (g1 + g2));
          }
          if (i > 0) {
            const big = Math.abs(n.midi - ph[i - 1].midi) > 5, g1 = big ? 0.03 : 0.02, g2 = big ? 0.06 : 0.04;
            if (t < tb[i] + g2) p = pitch[i - 1] + (p - pitch[i - 1]) * scurve((t - tb[i] + g1) / (g1 + g2));
          } else p -= 0.12 * (1 - scurve((t - on) / 0.07));          // all'attacco si arriva alla nota da appena sotto
          P[j] = p;
          // intensità: attacco morbido, poco più forte sopra il centro della voce, le note lunghe crescono appena,
          // l'ultima della frase cala un poco, rilascio morbido
          let a = Math.pow(10, Math.max(-2.5, Math.min(2.5, 2.5 * (n.midi - MID[v]) / 12)) / 20);
          if (d > 0.8) a *= 0.92 + 0.08 * scurve((t - n.t0) / (0.5 * d));
          if (last && ph.length > 1) a *= 1 - 0.12 * scurve((t - n.t0 - 0.5 * d) / (0.5 * d));
          a *= scurve((t - on) / att) * (1 - scurve((t - rs) / rel));
          // cambio di nota: la voce si appoggia appena; sulla stessa nota si riprende di più, perché si senta
          for (let k = Math.max(1, i); k <= Math.min(ph.length - 1, i + 1); k++) {
            const same = Math.abs(ph[k].midi - ph[k - 1].midi) < 0.5, w = same ? 0.04 : 0.03, x = (t - tb[k]) / w;
            if (x > -1 && x < 1) a *= 1 - (same ? 0.55 : 0.18) * (0.5 + 0.5 * Math.cos(Math.PI * x));
          }
          if (a > A[j]) A[j] = a;
          // vibrato: arriva dopo 0,16 s di nota, pieno dopo altri 0,3 s
          W[j] = Math.max(0, Math.min(1, (t - tb[i] - 0.16) / 0.3));
        }
      });
      // dove non canta, l'altezza resta quella vicina (serve al rilascio e all'attacco)
      let lastV = NaN;
      for (let j = 0; j < NF; j++) { if (isNaN(P[j])) P[j] = lastV; else lastV = P[j]; }
      lastV = NaN;
      for (let j = NF - 1; j >= 0; j--) { if (isNaN(P[j])) P[j] = lastV; else lastV = P[j]; }
      // il vibrato non scatta: media su 40 ms
      const c = new Float64Array(NF + 1);
      for (let j = 0; j < NF; j++) c[j + 1] = c[j] + W[j];
      for (let j = 0; j < NF; j++) { const lo = Math.max(0, j - 10), hi = Math.min(NF, j + 11); W[j] = (c[hi] - c[lo]) / (hi - lo); }
      sing.push({ P, A, W });
    }
    return sing;
  }
  // canta le note di una voce (o: vib = profondità del vibrato in centesimi, hz = sua velocità, coro, vowel, seed)
  function* voice(buf, v, notes, o) {
    o = o || {};
    if (!notes.length) return 0;
    const N = buf.length, NF = Math.ceil(N / FT) + 2;
    const coro = o.coro !== false, K = coro ? 3 : 1, vowel = o.vowel || 'o';
    const r = rng(((o.seed | 0) * 2654435761 + v * 40503 + notes.length * 97 + Math.round(notes[0].t0 * 1000)) >>> 0);
    const sg = plan(notes, NF, K, coro, r, v, 0.05);
    const depth = (o.vib == null ? 20 : o.vib) / 100, rate = o.hz || 5.5;
    // i cantori: il proprio vibrato (velocità ± 5 %, ampiezza ± 15 %, fase a caso) e un poco più o meno forti
    const vr = new Float64Array(K), vd = new Float64Array(K), vph = new Float64Array(K), gs = new Float64Array(K);
    // il primo cantore guida; gli altri due, un poco più piano, cantano senza la fondamentale: la nota non ondeggia
    // (le fondamentali quasi uguali si sommano e si annullano a tratti) e il coro si sente nelle armoniche
    let rest = 0;
    for (let s = 0; s < K; s++) {
      vr[s] = 2 * Math.PI * rate * (1 + (coro ? 0.1 * (r() - 0.5) : 0)) * FS;
      vd[s] = depth * (coro ? 0.85 + 0.3 * r() : 1);
      vph[s] = 2 * Math.PI * r();
      gs[s] = s === 0 ? 1 : 0.7 * (0.85 + 0.3 * r());
      if (s) rest += gs[s] * gs[s];
    }
    const ph = new Float64Array(K), dph = new Float64Array(K), a0 = new Float64Array(K), da = new Float64Array(K);
    const drift = new Float64Array(K), jit = new Float64Array(K), wob = new Float64Array(K), shim = new Float64Array(K);
    for (let s = 0; s < K; s++) ph[s] = r();
    const kt = 1 - Math.exp(-2 * Math.PI * (v < 2 ? 3200 : 2600) / RATE);   // voce morbida: meno acuti nella sorgente
    const s1 = new Float64Array(5), s2 = new Float64Array(5), ra = new Float64Array(5), rb = new Float64Array(5), rc = new Float64Array(5);
    const B = BWS[v], BREATH = 0.03;
    let tl = 0, seed = (r() * 4294967296) >>> 0 || 1, gS = 0, fHz = 0;
    const res = (q, f, bw) => { const rr = Math.exp(-Math.PI * bw / RATE); rc[q] = -rr * rr; rb[q] = 2 * rr * Math.cos(2 * Math.PI * f / RATE); ra[q] = 1 - rb[q] - rc[q]; };
    const P0 = sg[0].P;
    for (let j = 0; j < NF - 1; j++) {
      const n0 = j * FT;
      if (n0 >= N) break;
      if ((j & 255) === 255) yield;
      let on = false;
      for (let s = 0; s < K; s++) if (sg[s].A[j] > 1e-5 || sg[s].A[j + 1] > 1e-5) on = true;
      if (!on && Math.abs(s1[4]) + Math.abs(tl) < 1e-7) { s1.fill(0); s2.fill(0); tl = 0; continue; }
      // ogni cantore: la nota, il vibrato, una lenta deriva (± 3 centesimi) e un tremito appena
      for (let s = 0; s < K; s++) {
        const S_ = sg[s];
        drift[s] = 0.995 * drift[s] + 0.005 * 0.6 * gauss(r);
        jit[s] = 0.9 * jit[s] + 0.002 * gauss(r);
        wob[s] = 0.998 * wob[s] + 0.002 * gauss(r);
        shim[s] = 0.97 * shim[s] + 0.03 * 0.15 * gauss(r);
        vph[s] += vr[s] * (1 + 0.6 * wob[s]);
        const semi = S_.P[j] + vd[s] * S_.W[j] * Math.sin(vph[s]) + drift[s] + jit[s];
        dph[s] = 440 * Math.pow(2, (semi - 69) / 12) / RATE;
        const g = gs[s] * (1 + shim[s]);
        a0[s] = S_.A[j] * g; da[s] = (S_.A[j + 1] - S_.A[j]) * g;
      }
      // formanti e livello dalla nota del primo cantore (senza vibrato)
      const hz = 440 * Math.pow(2, (P0[j] - 69) / 12);
      if (Math.abs(hz - fHz) > 0.5) {
        fHz = hz;
        const F = formants(v, vowel, hz);
        for (let q = 0; q < 5; q++) res(q, F[q], B[q]);
      }
      const e = gainOf(v, vowel, hz, kt), gT = VREF / Math.sqrt(e[0] + rest * e[1]);
      gS = gS ? gS + 0.3 * (gT - gS) : gT;
      const tab = glot(octOf(hz)), tabH = glot(octOf(hz), true);
      // il calcolo campione per campione, con le variabili a portata di mano (è la parte che costa)
      const a00 = a0[0], d00 = da[0], p0d = dph[0], a01 = K > 1 ? a0[1] : 0, d01 = K > 1 ? da[1] : 0, p1d = K > 1 ? dph[1] : 0;
      const a02 = K > 2 ? a0[2] : 0, d02 = K > 2 ? da[2] : 0, p2d = K > 2 ? dph[2] : 0;
      const r0 = ra[0], r1 = ra[1], r2 = ra[2], r3 = ra[3], r4 = ra[4], b0 = rb[0], b1 = rb[1], b2 = rb[2], b3 = rb[3], b4 = rb[4];
      const c0 = rc[0], c1 = rc[1], c2 = rc[2], c3 = rc[3], c4 = rc[4];
      let p0 = ph[0], p1 = K > 1 ? ph[1] : 0, p2 = K > 2 ? ph[2] : 0;
      let x0 = s1[0], x1 = s1[1], x2 = s1[2], x3 = s1[3], x4 = s1[4], y0 = s2[0], y1 = s2[1], y2 = s2[2], y3 = s2[3], y4 = s2[4];
      const end = Math.min(N, n0 + FT);
      for (let n = n0, i = 0; n < end; n++, i++) {
        const u = i / FT;
        let x = 0, am = 0, a = a00 + d00 * u, q, k;
        p0 += p0d; if (p0 >= 1) p0 -= 1;
        if (a > 0) { q = p0 * 2048; k = q | 0; x += a * (tab[k] + (tab[k + 1] - tab[k]) * (q - k)); am += a; }
        if (K > 1) {
          a = a01 + d01 * u; p1 += p1d; if (p1 >= 1) p1 -= 1;
          if (a > 0) { q = p1 * 2048; k = q | 0; x += a * (tabH[k] + (tabH[k + 1] - tabH[k]) * (q - k)); am += a; }
          a = a02 + d02 * u; p2 += p2d; if (p2 >= 1) p2 -= 1;
          if (a > 0) { q = p2 * 2048; k = q | 0; x += a * (tabH[k] + (tabH[k + 1] - tabH[k]) * (q - k)); am += a; }
        }
        seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5;
        x += BREATH * am * ((seed | 0) / 2147483648);
        tl += kt * (x - tl);
        let z = r0 * tl + b0 * x0 + c0 * y0; y0 = x0; x0 = z;
        z = r1 * z + b1 * x1 + c1 * y1; y1 = x1; x1 = z;
        z = r2 * z + b2 * x2 + c2 * y2; y2 = x2; x2 = z;
        z = r3 * z + b3 * x3 + c3 * y3; y3 = x3; x3 = z;
        z = r4 * z + b4 * x4 + c4 * y4; y4 = x4; x4 = z;
        buf[n] += gS * z;
      }
      ph[0] = p0; if (K > 1) { ph[1] = p1; ph[2] = p2; }
      s1[0] = x0; s1[1] = x1; s1[2] = x2; s1[3] = x3; s1[4] = x4; s2[0] = y0; s2[1] = y1; s2[2] = y2; s2[3] = y3; s2[4] = y4;
    }
    return notes.length;
  }
  // una nota (anteprima mentre si scrive, prove): la voce, o un altro timbro
  function renderNote(buf, v, midi, t, dur, tim, o) {
    if (tim && tim !== SING) { renderInst(buf, tim, midi, t, dur, o); return; }
    const g = voice(buf, v, [{ t0: t, t1: t + dur, midi }], o);
    while (!g.next().done);
  }

  // ---------- altri timbri ----------
  // Non vogliono imitare gli strumenti: servono a distinguere le voci a orecchio (per esempio la propria parte
  // con un timbro diverso dalle altre). Ognuno è una forma d'onda (le armoniche) letta a velocità variabile,
  // con il suo inviluppo; il pianoforte passa da un suono brillante a uno scuro mentre si spegne.
  // I livelli (peak) danno a ogni timbro più o meno la stessa energia della voce "uh".
  // «Parole» non è uno strumento: è la voce che canta il testo (sing.js)
  const TIMBRES = ['Voce', 'Organo', 'Flauto', 'Clarinetto', 'Archi', 'Pianoforte', 'Parole'], SING = 6;
  const tabCache = new Map();
  function waveTable(amps) {
    const N = 1024, t = new Float32Array(N + 1);
    let pk = 0;
    for (let i = 0; i < N; i++) {
      let x = 0;
      for (let k = 0; k < amps.length; k++) if (amps[k]) x += amps[k] * Math.sin(2 * Math.PI * (k + 1) * i / N);
      t[i] = x; if (Math.abs(x) > pk) pk = Math.abs(x);
    }
    for (let i = 0; i < N; i++) t[i] /= pk || 1;
    t[N] = t[0];
    return t;
  }
  // armoniche fino a 7 kHz (oltre, con 16000 campioni al secondo, tornerebbero indietro come fischi)
  function harmonics(f, fn) {
    const a = [];
    for (let k = 1; k * f < 7000 && k <= 24; k++) a.push(fn(k));
    return a;
  }
  function timbreSpec(tim, f) {
    switch (tim) {
      case 1: return { amps: harmonics(f, k => [1, 0.6, 0.3, 0.25, 0, 0.12, 0, 0.08][k - 1] || 0), att: 0.012, rel: 0.05, peak: 0.07 };
      case 2: return { amps: harmonics(f, k => [1, 0.16, 0.05, 0.02][k - 1] || 0), att: 0.07, rel: 0.1, vib: [5, 7, 0.2], noise: 0.05, peak: 0.065 };
      case 3: return { amps: harmonics(f, k => (k % 2 ? 1 : 0.06) / k * Math.exp(-(k - 1) * f / 3200)), att: 0.03, rel: 0.07, vib: [4.5, 3, 0.3], peak: 0.047 };
      case 4: return { amps: harmonics(f, k => Math.exp(-(k - 1) * f / 2600) / k), att: 0.14, rel: 0.2, vib: [5.5, 11, 0.15], peak: 0.064 };
      default: return { amps: harmonics(f, k => [1, 0.5, 0.3, 0.18, 0.1, 0.06][k - 1] || 0), amps2: harmonics(f, k => [1, 0.22, 0.06][k - 1] || 0), att: 0.004, rel: 0.12, decay: Math.min(1.6, Math.max(0.45, 0.9 * Math.sqrt(262 / f))), peak: 0.11 };
    }
  }
  function tableFor(tim, midi, which) {
    const key = tim + ':' + midi + ':' + which;
    let t = tabCache.get(key);
    if (!t) {
      const sp = timbreSpec(tim, 440 * Math.pow(2, (midi - 69) / 12));
      t = waveTable(which && sp.amps2 ? sp.amps2 : sp.amps);
      tabCache.set(key, t);
    }
    return t;
  }
  function renderInst(buf, tim, midi, t, dur, o) {
    const f = 440 * Math.pow(2, (midi - 69) / 12), sp = timbreSpec(tim, f);
    const A = tableFor(tim, midi, 0), B = sp.amps2 ? tableFor(tim, midi, 1) : null;
    const n0 = Math.max(0, Math.round(t * RATE));
    const nDur = Math.max(1, Math.round(dur * RATE)), nRel = Math.round(sp.rel * RATE);
    const nEnd = Math.min(buf.length, n0 + nDur + nRel);
    const att = Math.max(1, Math.round(Math.min(sp.att, dur / 3) * RATE));
    const dt = f / RATE * 1024;
    const vib = sp.vib, vw = vib ? 2 * Math.PI * vib[0] / RATE : 0, vd = vib ? vib[1] * 0.000578 * (o && o.vibScale != null ? o.vibScale : 1) : 0, vUp = vib ? Math.max(1, vib[2] * RATE) : 1;
    const dk = Math.exp(-1 / ((sp.decay || 0.25) * RATE)), bk = Math.exp(-1 / (0.22 * RATE));
    let ph = 0, env = 0, dec = 1, bright = 1, relFrom = 0, nz = 0, seed = (midi * 7919 + n0) | 0;
    for (let i = 0, n = n0; n < nEnd; i++, n++) {
      if (i < att) env = i / att;
      else if (i < nDur) { dec *= dk; env = sp.decay ? dec : 0.85 + 0.15 * dec; relFrom = env; }
      else env = relFrom * (1 - (i - nDur) / nRel);
      const step = vib && i > vUp * 0.5 ? dt * (1 + vd * Math.sin(vw * i) * Math.min(1, (i - vUp * 0.5) / vUp)) : dt;
      ph += step; if (ph >= 1024) ph -= 1024;
      const j = ph | 0, fr = ph - j;
      let x = A[j] + (A[j + 1] - A[j]) * fr;
      if (B) { bright *= bk; x = bright * x + (1 - bright) * (B[j] + (B[j + 1] - B[j]) * fr); }
      if (sp.noise) { seed = (seed * 1103515245 + 12345) | 0; nz += 0.18 * (((seed >>> 8) & 0xffff) / 32768 - 1 - nz); x += sp.noise * 6 * nz * env; }
      buf[n] += sp.peak * env * x;
    }
  }

  // ---------- riverbero «a piastra» ----------
  // Lo schema di Jon Dattorro («Effect Design, Part 1: Reverberator and Other Filters», J. Audio Eng. Soc. 45/9,
  // 1997): quattro passa-tutto che diffondono l'ingresso, poi due anelli incrociati di ritardi e passa-tutto,
  // con gli acuti che si spengono prima dei gravi e un lieve movimento dei ritardi che toglie il suono metallico.
  // Esce in stereo, da prese diverse degli anelli. Si calcola sulla miscela, così il mixer lo cambia al volo.
  // Le lunghezze sono quelle dell'articolo (a 29761 campioni al secondo), riportate ai nostri 16000.
  const ROOMS = [   // tempo di riverberazione (s), pre-ritardo (s), smorzamento degli acuti, livello
    { n: 'Sala', rt: 1.2, pre: 0.012, damp: 0.45 },
    { n: 'Chiesa', rt: 2.0, pre: 0.025, damp: 0.35 },
    { n: 'Cattedrale', rt: 3.4, pre: 0.04, damp: 0.3 },
  ];
  // start: il campione del brano da cui si comincia (il movimento dei ritardi è lo stesso, da qualunque punto si parta)
  function plate(room, start) {
    const R = ROOMS[room] || ROOMS[1], sc = RATE / 29761, L = n => Math.max(2, Math.round(n * sc));
    const buf = n => { let z = 4; while (z < n + 16) z <<= 1; return new Float32Array(z); };
    // ritardi: pre-ritardo, 4 diffusori d'ingresso, poi per ogni metà dell'anello un passa-tutto mosso (m),
    // un ritardo (d), un passa-tutto (a) e un altro ritardo
    const nP = Math.max(1, Math.round(R.pre * RATE)), n1 = L(142), n2 = L(107), n3 = L(379), n4 = L(277);
    const nM1 = L(672), nD1 = L(4453), nA1 = L(1800), nD2 = L(3720), nM2 = L(908), nD3 = L(4217), nA2 = L(2656), nD4 = L(3163);
    const bP = buf(nP), b1 = buf(n1), b2 = buf(n2), b3 = buf(n3), b4 = buf(n4);
    const bM1 = buf(nM1 + 20), bD1 = buf(nD1), bA1 = buf(nA1), bD2 = buf(nD2), bM2 = buf(nM2 + 20), bD3 = buf(nD3), bA2 = buf(nA2), bD4 = buf(nD4);
    const mP = bP.length - 1, m1 = b1.length - 1, m2 = b2.length - 1, m3 = b3.length - 1, m4 = b4.length - 1;
    const mM1 = bM1.length - 1, mD1 = bD1.length - 1, mA1 = bA1.length - 1, mD2 = bD2.length - 1;
    const mM2 = bM2.length - 1, mD3 = bD3.length - 1, mA2 = bA2.length - 1, mD4 = bD4.length - 1;
    const [t0, t1, t2, t3, t4, t5, t6, t7, t8, t9, t10, t11, t12, t13] = [266, 2974, 1913, 1996, 1990, 187, 1066, 353, 3627, 1228, 2673, 2111, 335, 121].map(L);
    const decay = Math.pow(10, -0.75 * 21589 / 29761 / R.rt), damp = R.damp, exc = 16 * sc;
    const kb = 1 - Math.exp(-2 * Math.PI * 5000 / RATE), kh = 1 - Math.exp(-2 * Math.PI * 150 / RATE);
    const cw1 = Math.cos(2 * Math.PI * 0.8 / RATE), sw1 = Math.sin(2 * Math.PI * 0.8 / RATE), cw2 = Math.cos(2 * Math.PI * 0.6 / RATE), sw2 = Math.sin(2 * Math.PI * 0.6 / RATE);
    // lo stato resta tra una chiamata e l'altra (indici di scrittura, filtri, oscillatori del movimento)
    const W = new Int32Array(13), F = new Float64Array(8);
    const ph1 = 2 * Math.PI * 0.8 * (start || 0) / RATE, ph2 = 2 * Math.PI * 0.6 * (start || 0) / RATE;
    F[4] = Math.cos(ph1); F[5] = Math.sin(ph1); F[6] = Math.cos(ph2); F[7] = Math.sin(ph2);
    // x: ingresso mono; somma il riverbero in L e R (o tutto in L, se R manca) da `at`, moltiplicato per k
    return function (x, from, to, L_, R_, at, k) {
      let [wP, w1, w2, w3, w4, wM1, wD1, wA1, wD2, wM2, wD3, wA2, wD4] = W;
      let [bwS, hpS, dL, dR, lc1, ls1, lc2, ls2] = F;
      for (let n = from, o = at; n < to; n++, o++) {
        let s = n < x.length ? x[n] : 0, z, v;
        hpS += kh * (s - hpS); s -= hpS;                       // niente rimbombo dei bassi
        z = bP[(wP - nP) & mP]; bP[wP] = s; wP = (wP + 1) & mP; s = z;
        bwS += kb * (s - bwS); s = bwS;
        z = b1[(w1 - n1) & m1]; v = s - 0.75 * z; b1[w1] = v; w1 = (w1 + 1) & m1; s = 0.75 * v + z;
        z = b2[(w2 - n2) & m2]; v = s - 0.75 * z; b2[w2] = v; w2 = (w2 + 1) & m2; s = 0.75 * v + z;
        z = b3[(w3 - n3) & m3]; v = s - 0.625 * z; b3[w3] = v; w3 = (w3 + 1) & m3; s = 0.625 * v + z;
        z = b4[(w4 - n4) & m4]; v = s - 0.625 * z; b4[w4] = v; w4 = (w4 + 1) & m4; s = 0.625 * v + z;
        const zL = bD2[(wD2 - nD2) & mD2], zR = bD4[(wD4 - nD4) & mD4];
        let c = lc1 * cw1 - ls1 * sw1; ls1 = ls1 * cw1 + lc1 * sw1; lc1 = c;
        c = lc2 * cw2 - ls2 * sw2; ls2 = ls2 * cw2 + lc2 * sw2; lc2 = c;
        // metà sinistra
        let p = wM1 - nM1 - exc * (1 + ls1), i = Math.floor(p), f = p - i;
        z = bM1[i & mM1]; z += (bM1[(i + 1) & mM1] - z) * f;
        v = s + zR + 0.7 * z; bM1[wM1] = v; wM1 = (wM1 + 1) & mM1;
        let l = -0.7 * v + z;
        z = bD1[(wD1 - nD1) & mD1]; bD1[wD1] = l; wD1 = (wD1 + 1) & mD1;
        dL += (1 - damp) * (z - dL);
        z = bA1[(wA1 - nA1) & mA1]; v = dL * decay - 0.5 * z; bA1[wA1] = v; wA1 = (wA1 + 1) & mA1; l = 0.5 * v + z;
        bD2[wD2] = l * decay; wD2 = (wD2 + 1) & mD2;
        // metà destra
        p = wM2 - nM2 - exc * (1 + lc2); i = Math.floor(p); f = p - i;
        z = bM2[i & mM2]; z += (bM2[(i + 1) & mM2] - z) * f;
        v = s + zL + 0.7 * z; bM2[wM2] = v; wM2 = (wM2 + 1) & mM2;
        let r = -0.7 * v + z;
        z = bD3[(wD3 - nD3) & mD3]; bD3[wD3] = r; wD3 = (wD3 + 1) & mD3;
        dR += (1 - damp) * (z - dR);
        z = bA2[(wA2 - nA2) & mA2]; v = dR * decay - 0.5 * z; bA2[wA2] = v; wA2 = (wA2 + 1) & mA2; r = 0.5 * v + z;
        bD4[wD4] = r * decay; wD4 = (wD4 + 1) & mD4;
        if (o < 0 || o >= L_.length) continue;
        const yl = bD3[(wD3 - t0) & mD3] + bD3[(wD3 - t1) & mD3] - bA2[(wA2 - t2) & mA2] + bD4[(wD4 - t3) & mD4] - bD1[(wD1 - t4) & mD1] - bA1[(wA1 - t5) & mA1] - bD2[(wD2 - t6) & mD2];
        const yr = bD1[(wD1 - t7) & mD1] + bD1[(wD1 - t8) & mD1] - bA1[(wA1 - t9) & mA1] + bD2[(wD2 - t10) & mD2] - bD3[(wD3 - t11) & mD3] - bA2[(wA2 - t12) & mA2] - bD4[(wD4 - t13) & mD4];
        if (R_) { L_[o] += k * yl; R_[o] += k * yr; } else L_[o] += k * (yl + yr);
      }
      W.set([wP, w1, w2, w3, w4, wM1, wD1, wA1, wD2, wM2, wD3, wA2, wD4]);
      F.set([bwS, hpS, dL, dR, lc1, ls1, lc2, ls2]);
    };
  }
  // livello del riverbero di ogni ambiente: con «Riverbero» al 100% si sente tanto riverbero quanto suono diretto
  const ROOM_K = [0.5, 0.53, 0.52];

  // ---------- file WAV (16 bit, mono o stereo) ----------
  function wav(chs) {
    if (!Array.isArray(chs)) chs = [chs];
    const nc = chs.length, n = chs[0].length, buf = new ArrayBuffer(44 + n * 2 * nc), d = new DataView(buf);
    const w = (o, s) => { for (let i = 0; i < s.length; i++) d.setUint8(o + i, s.charCodeAt(i)); };
    w(0, 'RIFF'); d.setUint32(4, 36 + n * 2 * nc, true); w(8, 'WAVE'); w(12, 'fmt ');
    d.setUint32(16, 16, true); d.setUint16(20, 1, true); d.setUint16(22, nc, true);
    d.setUint32(24, RATE, true); d.setUint32(28, RATE * 2 * nc, true); d.setUint16(32, 2 * nc, true); d.setUint16(34, 16, true);
    w(36, 'data'); d.setUint32(40, n * 2 * nc, true);
    const pcm = new Int16Array(buf, 44, n * nc);
    for (let c = 0; c < nc; c++) {
      const x = chs[c];
      for (let i = 0, o = c; i < n; i++, o += nc) { const s = x[i]; pcm[o] = s >= 1 ? 32767 : s <= -1 ? -32767 : s * 32767; }
    }
    return new Blob([buf], { type: 'audio/wav' });
  }
  let silence = null;
  const SILENCE = () => silence || (silence = URL.createObjectURL(wav(new Float32Array(RATE / 20))));

  // ---------- le regolazioni del suono (Mixer) ----------
  // rev: riverbero 0-100; room: 0 Sala, 1 Chiesa, 2 Cattedrale; vib: vibrato 0-100 (40 = 20 centesimi);
  // vibHz: velocità del vibrato; coro: tre cantori per voce; vowel: la vocale della «Voce» (u, o, a)
  const FX0 = { rev: 30, room: 1, vib: 40, vibHz: 5.5, coro: true, vowel: 'o' };
  const VOWELS = ['u', 'o', 'a'];
  function cleanFx(f) {
    const o = Object.assign({}, FX0);
    if (f && typeof f === 'object') {
      if (isFinite(f.rev)) o.rev = Math.max(0, Math.min(100, +f.rev));
      if ([0, 1, 2].includes(+f.room)) o.room = +f.room;
      if (isFinite(f.vib)) o.vib = Math.max(0, Math.min(100, +f.vib));
      if (isFinite(f.vibHz)) o.vibHz = Math.max(4, Math.min(7.5, +f.vibHz));
      if (typeof f.coro === 'boolean') o.coro = f.coro;
      if (VOWELS.includes(f.vowel)) o.vowel = f.vowel;
    }
    return o;
  }
  // quello che serve a calcolare la traccia di una voce con il timbro tim (se cambia, la traccia si ricalcola)
  function voiceOpts(fx, tim) {
    const vib = fx.vib / 2;   // centesimi
    if (tim === 0) return { vib, hz: fx.vibHz, coro: fx.coro, vowel: fx.vowel };
    if (tim === SING) return { vib, hz: fx.vibHz, coro: fx.coro };
    return { vibScale: fx.vib / FX0.vib };
  }
  const optKey = o => JSON.stringify(o);
  // la coda del riverbero dopo la fine del brano, in secondi
  const tailOf = fx => fx.rev ? ROOMS[fx.room].rt * 0.6 : 0;
  // le voci nello spazio, come un coro in fila: soprani a sinistra, tenori e bassi al centro, contralti a destra
  const PAN = [-0.4, 0.4, -0.15, 0.15].map(p => [Math.cos((p + 1) * Math.PI / 4), Math.sin((p + 1) * Math.PI / 4)]);

  // ---------- calcolo delle quattro tracce, a pezzi ----------
  // voices: array di 4 liste di eventi {start, dur, midi}; tempo in semiminime al minuto;
  // tim: il timbro di ogni voce; reuse: le tracce già calcolate che non cambiano (stesso brano, stesso timbro);
  // lang: la lingua del testo per le voci che cantano le parole; fx: le regolazioni del suono
  function* job(voices, tempo, out, tim, reuse, lang, fx) {
    tim = tim || [0, 0, 0, 0];
    fx = cleanFx(fx);
    const spu = 60 / tempo / 4;
    const end = voices.reduce((m, vs) => vs.length ? Math.max(m, vs[vs.length - 1].start + vs[vs.length - 1].dur) : m, 0);
    const N = Math.ceil((end * spu + TAIL) * RATE);
    // ogni traccia, finita, si conserva in 16 bit con il suo fattore di scala: metà della memoria
    out.spu = spu; out.len = N; out.stems = []; out.scale = [];
    for (let v = 0; v < 4; v++) {
      if (reuse && reuse[v]) { out.stems.push(reuse[v].stem); out.scale.push(reuse[v].scale); continue; }
      const buf = new Float32Array(N), o = voiceOpts(fx, tim[v]);
      let k = 0;
      if (tim[v] === SING && S.sing) k = yield* S.sing.render(buf, v, voices[v] || [], spu, lang || 'it', o);
      else if (!tim[v] || tim[v] === SING) {
        const notes = [];
        for (const n of voices[v] || []) if (n.midi != null) notes.push({ t0: n.start * spu, t1: (n.start + n.dur) * spu, midi: n.midi });
        k = yield* voice(buf, v, notes, o);
      } else for (const n of voices[v] || []) {
        if (n.midi == null) continue;
        renderInst(buf, tim[v], n.midi, n.start * spu, Math.max(0.05, n.dur * spu - 0.03), o);
        if (++k % 8 === 0) yield;
      }
      if (!k) { out.stems.push(null); out.scale.push(0); continue; }
      let pk = 0;
      for (let i = 0; i < N; i++) { const x = buf[i] < 0 ? -buf[i] : buf[i]; if (x > pk) pk = x; }
      const q = new Int16Array(N), m = pk ? 32767 / pk : 0;
      for (let i = 0; i < N; i++) q[i] = buf[i] * m;
      out.stems.push(q); out.scale.push(pk / 32767);
      yield;
    }
    out.done = true;
  }

  function Synth() {
    this.vol = Synth.VOL.slice(); this.mute = [false, false, false, false]; this.solo = -1; this.tim = [0, 0, 0, 0];
    this.lang = 'auto';   // la lingua del testo cantato: 'it', 'en' o 'auto' (si riconosce dal testo)
    this.fx = Synth.FX;   // le regolazioni del suono: le stesse per tutti i lettori della pagina
    this.playing = false; this.spu = 0.16; this.from = 0;
    this.track = null; this.gen = null; this.timer = 0;
    this.el = null; this.bel = null; this.url = null; this.blips = new Map();
    this.onEnd = null; this.onPause = null; this.onResume = null;
  }
  Synth.RATE = RATE;
  Synth.VOL = [0.9, 0.75, 0.75, 0.85];
  Synth.TIMBRES = TIMBRES;
  Synth.SING = SING;
  Synth.FX0 = FX0;
  Synth.FX = Object.assign({}, FX0);
  Synth.ROOMS = ROOMS.map(r => r.n);
  Synth.cleanFx = cleanFx;
  Synth.tail = f => tailOf(cleanFx(f));
  // la lingua in cui si cantano le parole di questo brano
  const langOf = new WeakMap();
  Synth.prototype.singLang = function (voices) {
    if (this.lang === 'it' || this.lang === 'en') return this.lang;
    if (!S.sing || !voices) return 'it';
    let l = langOf.get(voices);
    if (!l) {
      const t = [];
      for (const vs of voices) for (const e of vs) if (e.mel && e.lyric && e.lyric.text) t.push(e.lyric.text);
      langOf.set(voices, l = S.sing.detect(t));
    }
    return l;
  };
  Synth.prototype.ensure = function () {
    if (this.el) return;
    const mk = () => { const a = new Audio(); a.preload = 'auto'; a.setAttribute('playsinline', ''); return a; };
    this.el = mk(); this.bel = mk();
    this.el.addEventListener('ended', () => {
      if (!this.playing) return;
      this.playing = false;
      if (this.onEnd) this.onEnd();
    });
    // pausa che non abbiamo chiesto noi (telefonata, un'altra app che suona, il telefono che sospende
    // la pagina): la pagina lo sa e al prossimo tocco riparte da lì
    this.el.addEventListener('pause', () => {
      if (!this.playing || !this.el.paused || this.el.ended) return;
      const pos = this.position();
      this.playing = false;
      if (this.onPause) this.onPause(pos);
    });
    // Play dallo schermo di blocco o dalle cuffie dopo una pausa: riparte la pagina, da dove era rimasta
    this.el.addEventListener('play', () => {
      if (this.playing || !this.url || this.el.src !== this.url || !this.onResume) return;
      this.el.pause();
      this.onResume();
    });
  };
  Synth.prototype.gains = function () {
    return [0, 1, 2, 3].map(i => (this.solo >= 0 ? this.solo === i : !this.mute[i]) ? this.vol[i] : 0);
  };
  // comincia a calcolare le tracce di un brano (a pezzi, senza bloccare la pagina); play() le aspetta
  Synth.prototype.prepare = function (voices, tempo) {
    const old = this.track, tim = this.tim.slice(), lang = tim.includes(SING) ? this.singLang(voices) : '';
    const fx = cleanFx(this.fx), keys = tim.map(x => optKey(voiceOpts(fx, x)) + (x === SING ? lang : ''));
    if (old && old.voices === voices && old.tempo === tempo && old.keys.join('\n') === keys.join('\n')) return old;
    clearTimeout(this.timer);
    // cambia solo il timbro di qualche voce (o la lingua di quelle che cantano, o il vibrato): le altre tracce restano
    const reuse = old && old.done && old.voices === voices && old.tempo === tempo ? keys.map((k, v) => old.keys[v] === k && tim[v] === old.tim[v] ? { stem: old.stems[v], scale: old.scale[v] } : null) : null;
    const tr = this.track = { voices, tempo, tim, lang, keys, done: false, peak: 0 };
    const g = this.gen = job(voices, tempo, tr, tim, reuse, lang, fx);
    const slice = () => {
      if (this.gen !== g) return;
      const until = performance.now() + 8;
      while (performance.now() < until) if (g.next().done) return;
      this.timer = setTimeout(slice, 0);
    };
    this.timer = setTimeout(slice, 0);
    return tr;
  };
  Synth.prototype.ready = function (voices, tempo) {
    const tr = this.prepare(voices, tempo);
    if (!tr.done) { clearTimeout(this.timer); const g = this.gen; while (!g.next().done); }
    if (!tr.peak) {
      // livello: lo stesso per ogni miscela, scelto perché tutte le voci insieme non saturino
      const Z = new Int16Array(tr.len);
      const [a, b, c, d] = tr.stems.map(x => x || Z), [ka, kb, kc, kd] = tr.scale.map((x, v) => x * Synth.VOL[v]);
      let pk = 0;
      for (let i = 0; i < tr.len; i++) { const x = Math.abs(ka * a[i] + kb * b[i] + kc * c[i] + kd * d[i]); if (x > pk) pk = x; }
      tr.peak = pk || 1;
    }
    return tr;
  };
  // la miscela da un punto in poi (s0 in campioni): le voci con i loro livelli (g), nello spazio (stereo) o in mono,
  // più il riverbero; dopo la fine il riverbero si spegne in una coda
  function mixDown(tr, s0, g, fx, stereo) {
    fx = cleanFx(fx);
    const R = ROOMS[fx.room], wet = fx.rev / 100;
    const tail = Math.round(tailOf(fx) * RATE), n = tr.len - s0 + tail;
    const Lc = new Float32Array(n), Rc = stereo ? new Float32Array(n) : null;
    const parts = [];
    tr.stems.forEach((st, v) => { if (st && g[v]) parts.push([st, g[v] * tr.scale[v], v]); });
    for (const [st, gv, v] of parts) {
      if (stereo) { const gl = gv * PAN[v][0] * Math.SQRT2, gr = gv * PAN[v][1] * Math.SQRT2; for (let i = 0, j = s0; j < tr.len; i++, j++) { const x = st[j]; Lc[i] += gl * x; Rc[i] += gr * x; } }
      else for (let i = 0, j = s0; j < tr.len; i++, j++) Lc[i] += gv * st[j];
    }
    if (wet && parts.length) {
      // il riverbero parte qualche secondo prima, così chi riprende a metà sente la coda delle note di prima
      const p0 = Math.max(0, s0 - Math.round((R.rt + 1) * RATE)), send = new Float32Array(tr.len - p0);
      for (const [st, gv] of parts) for (let i = 0, j = p0; j < tr.len; i++, j++) send[i] += gv * st[j];
      plate(fx.room, p0)(send, 0, send.length + tail, Lc, Rc, p0 - s0, wet * ROOM_K[fx.room] * (stereo ? 1 : 0.5));
      const fade = Math.round(0.5 * RATE);
      for (let i = 0; i < fade && i < n; i++) { const f = i / fade; Lc[n - 1 - i] *= f; if (Rc) Rc[n - 1 - i] *= f; }
    }
    return stereo ? [Lc, Rc] : [Lc];
  }
  Synth.prototype.mixChannels = function (tr, from, stereo) {
    const s0 = Math.min(tr.len, Math.max(0, Math.round(from * tr.spu * RATE)));
    return mixDown(tr, s0, this.gains(), this.fx, stereo !== false);
  };
  // la miscela delle voci da un punto in poi (in sedicesimi), come file WAV stereo
  // (il livello è lo stesso per ogni miscela; se il mixer alza le voci e si satura, si abbassa tutto)
  Synth.prototype.mixFrom = function (tr, from) {
    const ch = this.mixChannels(tr, from, true);
    let pk = 0;
    for (const c of ch) for (let i = 0; i < c.length; i++) { const x = c[i] < 0 ? -c[i] : c[i]; if (x > pk) pk = x; }
    const k = Math.min(GAIN, 0.92 / tr.peak, pk ? 0.98 / pk : GAIN);
    for (const c of ch) for (let i = 0; i < c.length; i++) c[i] *= k;
    return URL.createObjectURL(wav(ch));
  };
  // una base da esportare (mono): le voci con i loro livelli (0–1, già moltiplicati per il mixer), il brano intero
  // con il riverbero del mixer, prima le battute d'attacco (clicks: {t in secondi, accent}); il picco della musica a 0.9
  Synth.prototype.mixTrack = function (voices, tempo, levels, clicks, lead) {
    const tr = this.ready(voices, tempo);
    const pre = Math.round((lead || 0) * RATE);
    const m = mixDown(tr, 0, levels, this.fx, false)[0];
    const out = new Float32Array(pre + m.length);
    out.set(m, pre);
    let pk = 0;
    for (let i = pre; i < out.length; i++) { const x = out[i] < 0 ? -out[i] : out[i]; if (x > pk) pk = x; }
    const k = pk ? 0.9 / pk : 1;
    for (let i = pre; i < out.length; i++) out[i] *= k;
    // clic di legno: un colpo breve e smorzato, più acuto sul primo tempo della battuta
    for (const c of clicks || []) {
      const n0 = Math.round(c.t * RATE), f = c.accent ? 1760 : 1320, len = Math.round(0.05 * RATE);
      for (let i = 0; i < len && n0 + i < out.length; i++) out[n0 + i] += (c.accent ? 0.5 : 0.36) * Math.exp(-i / (0.008 * RATE)) * Math.sin(2 * Math.PI * f * i / RATE);
    }
    return out;
  };
  Synth.prototype.start = function (url) {
    const el = this.el, old = this.url;
    this.url = url;
    el.src = url;
    const p = el.play();
    if (old) URL.revokeObjectURL(old);
    if (p && p.catch) p.catch(e => {
      if (this.url !== url || !this.playing || (e && e.name === 'AbortError')) return;
      this.playing = false;
      if (this.onPause) this.onPause(this.from, e);
    });
  };
  Synth.prototype.play = function (voices, tempo, from, onEnd) {
    this.ensure();
    this.stop();
    const tr = this.ready(voices, tempo);
    this.spu = tr.spu; this.from = from; this.onEnd = onEnd;
    this.playing = true;
    this.start(this.mixFrom(tr, from));
  };
  Synth.prototype.position = function () {
    if (!this.playing || !this.el) return null;
    return this.from + (this.el.currentTime || 0) / this.spu;
  };
  // mute, solo, volumi e riverbero: con l'ascolto in corso si rimescola e si riprende dallo stesso punto
  Synth.prototype.applyGains = function () {
    if (!this.playing || !this.track || !this.track.done) return;
    const pos = this.position();
    this.from = pos;
    this.start(this.mixFrom(this.track, pos));
  };
  Synth.prototype.stop = function () {
    this.playing = false;
    if (this.el && !this.el.paused) this.el.pause();
  };
  // anteprima breve di una nota (o di un accordo) mentre si scrive; tones: [[voce, midi], ...]
  Synth.prototype.blip = function (tones, dur) {
    this.ensure();
    dur = dur || 0.5;
    const g = this.gains(), fx = cleanFx(this.fx), key = tones.map(t => t.join(':')).join(',') + '|' + dur + '|' + g.join(',') + '|' + optKey(fx);
    let url = this.blips.get(key);
    if (!url) {
      const tail = fx.rev ? Math.min(1.2, ROOMS[fx.room].rt * 0.5) : 0.1;
      const buf = new Float32Array(Math.ceil((dur + 0.3 + tail) * RATE)), dry = new Float32Array(buf.length);
      for (const [v, m] of tones) if (g[v]) renderNote(dry, v, m, 0.01, dur, 0, voiceOpts(fx, 0));
      buf.set(dry);
      if (fx.rev) plate(fx.room)(dry, 0, dry.length, buf, null, 0, fx.rev / 100 * ROOM_K[fx.room] * 0.5);
      let pk = 0;
      for (let i = 0; i < buf.length; i++) pk = Math.max(pk, Math.abs(buf[i]));
      const k = Math.min(GAIN * 0.85, pk ? 0.85 / pk : 1), fade = Math.round(0.15 * RATE);
      for (let i = 0; i < buf.length; i++) buf[i] *= k * Math.min(1, (buf.length - i) / fade);
      url = URL.createObjectURL(wav(buf));
      this.blips.set(key, url);
      if (this.blips.size > 60) { const k0 = this.blips.keys().next().value; URL.revokeObjectURL(this.blips.get(k0)); this.blips.delete(k0); }
    }
    const b = this.bel;
    b.src = url;
    const p = b.play();
    if (p && p.catch) p.catch(() => { /* senza un tocco il telefono non lascia suonare */ });
  };
  // da chiamare dentro un gesto dell'utente (tocco, clic): sul telefono il lettore audio parte la prima
  // volta solo così; dopo può ripartire anche da solo (per esempio quando cambiano gli accordi)
  Synth.prototype.unlock = function () {
    this.ensure();
    for (const a of [this.el, this.bel]) {
      if (a.unlocked || !a.paused) continue;
      a.unlocked = true;
      const s = SILENCE();
      a.src = s;
      const p = a.play();
      if (p && p.then) p.then(() => { if (a.src === s) a.pause(); }, e => { if (e && e.name === 'NotAllowedError') a.unlocked = false; });
    }
  };
  S.Synth = Synth;
  S.synthInternals = { renderNote, voice, plate, mixDown, wav, job, glot, RATE, TIMBRES, ROOMS, PAN };
})(globalThis.SATB = globalThis.SATB || {});
