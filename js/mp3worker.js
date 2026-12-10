/* Codifica MP3 in un worker (in parallelo e senza bloccare la pagina): riceve i campioni a 16 bit,
   restituisce il file. Il codificatore è LAME (lamejs, LGPL-3.0, js/lame.min.js, usato senza modifiche). */
importScripts('lame.min.js');
onmessage = e => {
  const { id, pcm, rate, kbps } = e.data;
  try {
    const enc = new lamejs.Mp3Encoder(1, rate, kbps), parts = [];
    let n = 0;
    for (let i = 0; i < pcm.length; i += 11520) {
      const b = enc.encodeBuffer(pcm.subarray(i, i + 11520));
      if (b.length) { parts.push(b); n += b.length; }
    }
    const last = enc.flush(); parts.push(last); n += last.length;
    const out = new Uint8Array(n);
    let o = 0;
    for (const b of parts) { out.set(new Uint8Array(b.buffer, b.byteOffset, b.length), o); o += b.length; }
    postMessage({ id, mp3: out }, [out.buffer]);
  } catch (err) { postMessage({ id, error: String(err && err.message || err) }); }
};
