// Open Hymnal: le 4 voci (S1V1 soprano, S1V2 contralto, S2V1 tenore, S2V2 basso) di ogni inno con il lettore ABC dell'app.
// Uso: node tools/inni/estrai.js OpenHymnal.abc inni4.json (il file ABC dell'intera raccolta, da openhymnal.org)
const path = require('path'), fs = require('fs');
const APP = path.join(__dirname, '../..');
for (const f of ['theory', 'harmonize', 'parsers', 'exporters', 'arrange']) require(path.join(APP, 'js', f + '.js'));
const P = globalThis.SATB.parsers;
const [src, out] = process.argv.slice(2);
const t = fs.readFileSync(src, 'utf8');
const tunes = t.split(/\n(?=X:)/).filter(x => x.startsWith('X:'));
const IDS = ['S1V1', 'S1V2', 'S2V1', 'S2V2'];
const res = [], skip = {};
for (const x of tunes) {
  const ids = [...new Set([...x.matchAll(/^V:\s*(\S+)/gm)].map(m => m[1]))];
  if (ids.length !== 4 || !IDS.every(i => ids.includes(i))) { skip.voci = (skip.voci || 0) + 1; continue; }
  const L = x.split('\n');
  const head = [], body = {}; IDS.forEach(i => body[i] = []);
  let cur = null, inBody = false;
  for (const l of L) {
    if (/^V:/.test(l) || /^%%/.test(l)) continue;
    if (/^K:/.test(l)) { head.push(l.replace(/\s%.*$/, '')); inBody = true; continue; }
    const m = /^\[V:\s*(\S+)\]\s*(.*)$/.exec(l);
    if (m) { cur = m[1]; if (body[cur]) body[cur].push(m[2]); continue; }
    if (/^w:/.test(l)) { if (cur === 'S1V1') body.S1V1.push(l); continue; }
    if (!inBody) { if (/^[XTMLQCS]:/.test(l)) head.push(l.replace(/\s%.*$/, '')); continue; }
    if (/^\s*%/.test(l) || !l.trim()) continue;
    if (cur && body[cur]) body[cur].push(l);
  }
  const songs = IDS.map((id, v) => {
    let lines = body[id];
    if (v === 0) lines = lines.map(l => /^w:/.test(l) ? l : l.replace(/!(inverted)?fermata!/g, 'H').replace(/H(?=[\^_=]*[A-Ga-g\[(])/g, '"FERMATA"'));
    const hd = head.filter(h => !/^K:/.test(h)), k = head.find(h => /^K:/.test(h)) || 'K:C';
    const abc = hd.join('\n') + '\nV:' + id + (v === 3 || v === 2 ? ' clef=bass' : '') + '\n' + k + '\n' + lines.join('\n') + '\n';
    return P.parseABC(abc);
  });
  const ends = songs.map(s => s.melody.length ? Math.max(...s.melody.map(n => n.start + n.dur)) : 0);
  const title = (x.match(/^T:\s*(.*)$/m) || [])[1];
  if (songs.some(s => s.melody.length < 8) || Math.max(...ends) - Math.min(...ends) > 0.01) { skip.durate = (skip.durate || 0) + 1; (skip.esempi = skip.esempi || []).push(title + ' ' + ends.join('/')); continue; }
  const s0 = songs[0];
  // tonica e modo: l'ultima nota del basso; armatura maggiore con il basso sulla relativa minore = minore
  const bl = songs[3].melody[songs[3].melody.length - 1].midi % 12, maj = ((s0.key.fifths * 7) % 12 + 12) % 12;
  const tonic = bl, mode = bl === maj ? 'major' : bl === (maj + 9) % 12 ? 'minor' : 'other';
  s0.key = Object.assign({}, s0.key, { tonic, mode });
  res.push({ x: +(x.match(/^X:\s*(\d+)/m) || [])[1], title, setting: ((x.match(/^C:\s*Music:(.*)$/m) || [])[1] || '').trim(),
    key: s0.key, meter: s0.meter, bars: s0.bars, end: ends[0],
    fermatas: s0.chords.filter(c => /ermata/i.test((c.sym || '') + ' ' + ((c.ch && c.ch.unknown) || ''))).map(c => c.start),
    voices: songs.map(s => s.melody.map(n => ({ start: n.start, dur: n.dur, midi: n.midi, ...(n.lyric ? { syl: n.lyric.text } : {}) }))) });
}
fs.writeFileSync(out, JSON.stringify(res));
console.log('inni a 4 voci estratti:', res.length, '| scartati', JSON.stringify({ voci: skip.voci, durate: skip.durate }), (skip.esempi || []).slice(0, 5));
const fz = res.map(r => r.fermatas.length);
console.log('con corone:', fz.filter(n => n > 0).length, '| corone in media', (fz.reduce((a, b) => a + b, 0) / res.length).toFixed(1));
console.log('modi:', JSON.stringify(res.reduce((o, r) => (o[r.key.mode] = (o[r.key.mode] || 0) + 1, o), {})));
const r0 = res[0]; console.log(r0.title, '|', r0.setting, '| tonalità', JSON.stringify(r0.key), '| note per voce', r0.voices.map(v => v.length).join('/'), '| corone', r0.fermatas.join(','));
