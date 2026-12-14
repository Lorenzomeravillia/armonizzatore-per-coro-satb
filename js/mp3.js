/* File MP3 delle basi: dai campioni (Float32, mono) al file, con il titolo nei dati del brano (ID3).
   Il codificatore è LAME (lamejs, LGPL-3.0, in js/lame.min.js, usato senza modifiche) e si carica solo quando
   serve. Se il browser lo permette lavora in più worker in parallelo; altrimenti nella pagina, a pezzi. */
(function (S) {
  'use strict';
  let pool = null, noWorkers = false, lameP = null, seq = 0;
  const jobs = new Map();
  // la cartella di questo file (anche da una pagina in un'altra cartella, come Ripassa)
  const SELF = document.currentScript && document.currentScript.src;
  const here = () => SELF ? new URL('./', SELF).href : new URL('js/', document.baseURI).href;

  // ---------- nella pagina ----------
  function loadLame() {
    if (globalThis.lamejs && globalThis.lamejs.Mp3Encoder) return Promise.resolve();
    if (!lameP) lameP = new Promise((ok, ko) => {
      const s = document.createElement('script');
      s.src = here() + 'lame.min.js'; s.onload = () => ok(); s.onerror = () => { lameP = null; ko(new Error('codificatore MP3 non caricato')); };
      document.head.appendChild(s);
    });
    return lameP;
  }
  async function encodeHere(pcm, rate, kbps, stop) {
    await loadLame();
    const enc = new globalThis.lamejs.Mp3Encoder(1, rate, kbps), parts = [];
    let n = 0, t = performance.now();
    for (let i = 0; i < pcm.length; i += 11520) {
      if (stop && stop.stopped) throw new Error('annullato');
      const b = enc.encodeBuffer(pcm.subarray(i, i + 11520));
      if (b.length) { parts.push(b); n += b.length; }
      if (performance.now() - t > 30) { await new Promise(r => setTimeout(r, 0)); t = performance.now(); }
    }
    const last = enc.flush(); parts.push(last); n += last.length;
    const out = new Uint8Array(n);
    let o = 0;
    for (const b of parts) { out.set(new Uint8Array(b.buffer, b.byteOffset, b.length), o); o += b.length; }
    return out;
  }

  // ---------- worker ----------
  function makePool() {
    if (pool || noWorkers) return pool;
    try {
      const n = Math.max(1, Math.min(3, (navigator.hardwareConcurrency || 2) - 1));
      pool = [];
      for (let i = 0; i < n; i++) {
        const w = new Worker(here() + 'mp3worker.js');
        w.busy = null;
        w.onmessage = e => done(w, e.data);
        w.onerror = e => { e.preventDefault(); failPool(); };
        pool.push(w);
      }
    } catch (e) { failPool(); }
    return pool;
  }
  // i worker non partono (pagina dentro un'altra, regole del sito): si rifà tutto nella pagina
  function failPool() {
    noWorkers = true;
    const pend = [...jobs.values()];
    jobs.clear(); queue.length = 0;
    if (pool) for (const w of pool) w.terminate();
    pool = null;
    for (const j of pend) encodeHere(j.pcm, j.rate, j.kbps, j.stop).then(j.ok, j.ko);
  }
  function done(w, d) {
    const j = jobs.get(d.id);
    w.busy = null;
    if (j) { jobs.delete(d.id); if (d.error) j.ko(new Error(d.error)); else j.ok(d.mp3); }
    next();
  }
  const queue = [];
  function next() {
    if (!pool) return;
    for (const w of pool) {
      if (w.busy || !queue.length) continue;
      const j = queue.shift();
      if (j.stop && j.stop.stopped) { j.ko(new Error('annullato')); continue; }
      w.busy = j.id;
      // una copia dei campioni: se il worker non parte, restano quelli per rifarlo nella pagina
      const c = j.pcm.slice();
      w.postMessage({ id: j.id, pcm: c, rate: j.rate, kbps: j.kbps }, [c.buffer]);
    }
  }

  // ---------- ID3: titolo, voce e brano, che i lettori e le app mostrano ----------
  function id3(meta) {
    const frames = [];
    const frame = (id, text) => {
      if (!text) return;
      const body = new Uint8Array(3 + text.length * 2);
      body[0] = 1; body[1] = 0xff; body[2] = 0xfe;               // UTF-16 con BOM
      for (let i = 0; i < text.length; i++) { const c = text.charCodeAt(i); body[3 + i * 2] = c & 255; body[4 + i * 2] = c >> 8; }
      const h = new Uint8Array(10);
      for (let i = 0; i < 4; i++) h[i] = id.charCodeAt(i);
      h[4] = body.length >>> 24; h[5] = (body.length >>> 16) & 255; h[6] = (body.length >>> 8) & 255; h[7] = body.length & 255;
      frames.push(h, body);
    };
    frame('TIT2', meta.title); frame('TPE1', meta.artist); frame('TALB', meta.album);
    const size = frames.reduce((n, f) => n + f.length, 0);
    const out = new Uint8Array(10 + size);
    out.set([0x49, 0x44, 0x33, 3, 0, 0, (size >>> 21) & 127, (size >>> 14) & 127, (size >>> 7) & 127, size & 127]);
    let o = 10;
    for (const f of frames) { out.set(f, o); o += f.length; }
    return out;
  }

  // samples: Float32Array (-1..1); meta: { title, artist, album }; stop: { stopped } per annullare
  function encode(samples, rate, kbps, meta, stop) {
    const pcm = new Int16Array(samples.length);
    for (let i = 0; i < samples.length; i++) { const x = samples[i]; pcm[i] = x >= 1 ? 32767 : x <= -1 ? -32767 : x * 32767; }
    const p = new Promise((ok, ko) => {
      if (!makePool()) { encodeHere(pcm, rate, kbps, stop).then(ok, ko); return; }
      const id = ++seq;
      const j = { id, pcm, rate, kbps, stop, ok, ko };
      jobs.set(id, j); queue.push(j); next();
    });
    return p.then(mp3 => {
      const tag = id3(meta || {}), out = new Uint8Array(tag.length + mp3.length);
      out.set(tag); out.set(mp3, tag.length);
      return out;
    });
  }
  // annulla: i lavori in coda non partono, i worker si fermano
  function cancel() {
    for (const j of queue.splice(0)) j.ko(new Error('annullato'));
    for (const j of jobs.values()) j.ko(new Error('annullato'));
    jobs.clear();
    if (pool) for (const w of pool) w.terminate();
    pool = null;
  }
  S.mp3 = { encode, cancel, id3, _mode: () => noWorkers ? 'pagina' : pool ? 'worker' : '?' };
})(globalThis.SATB = globalThis.SATB || {});
