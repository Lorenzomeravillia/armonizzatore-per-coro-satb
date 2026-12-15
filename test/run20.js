// Accordi ricavati dalle voci di un MIDI a più tracce (una per voce): il file esportato dall'app torna con gli
// stessi accordi; un corale inventato con note di passaggio non cambia sigla per una croma di passaggio e i punti
// incerti (accordo senza terza, solo due note) finiscono negli avvisi. Esce con codice 1 se qualcosa non va.
const path = require('path');
for (const f of ['theory', 'harmonize', 'parsers', 'exporters', 'arrange']) require(path.join(__dirname, '../js', f + '.js'));
const S = globalThis.SATB, T = S.theory, E = S.engine, P = S.parsers, X = S.exporters;
const check = (c, msg) => { if (!c) { console.log('ERRORE', msg); process.exitCode = 1; } };
const readBack = (song, voices) => {
  const mid = X.toMIDI(song, { voices });
  return P.readMIDI(mid.buffer.slice(mid.byteOffset, mid.byteOffset + mid.byteLength));
};
const pcs = c => T.chordPcs(c).slice().sort((a, b) => a - b).join();

// 1. brani armonizzati dall'app, esportati in MIDI e riletti
const SONGS = {
  valzer: `X:1\nM:3/4\nL:1/8\nK:F\n"F"c4 A2 | "C7"G4 E2 | "F"F2 A2 c2 | "Bb"d6 | "Gm"B4 G2 | "C7"E4 C2 | "F"F6- | F6 |]`,
  inno: `X:1\nM:4/4\nL:1/4\nK:G\n"G"G G "C"E "D"D | "G"G A "Em"B "D"A | "C"c B "Am"A "D"G | "G"G2 "D7"F2 | "G"B B "C"c "G"B | "Em"A G "A7"E "D"D | "G"G B "C"A "D7"F | "G"G4 |]`,
  minore: `X:1\nM:4/4\nL:1/4\nK:Dm\n"Dm"D F "A"E A | "Dm"F2 "Gm"G2 | "C"E G "F"F A | "Bb"G2 "A"A2 | "Dm"F D "Gm"B, D | "A7"^C E "Dm"D F | "Gm"G "A7"E "Dm"D2 |]`,
};
let same = 0, all = 0;
for (const [name, abc] of Object.entries(SONGS)) {
  const song = P.parseABC(abc), arr = S.arrange.arrange(song, {});
  const res = E.harmonize(arr.song, { sections: arr.sections });
  const m = readBack(arr.song, res.voices);
  const g = P.guessTracks(m);
  check(g.chords === -2, name + ': con una traccia per voce gli accordi si ricavano dalle voci (' + g.chords + ')');
  const back = P.midiToSong(m, g);
  check(back.warnings.some(w => /^Accordi ricavati dalle 4 voci/.test(w)), name + ': manca l\'avviso sugli accordi ricavati');
  let ok = 0, n = 0;
  for (let t = 0; t < back.end; t += E.beatLen(song)) {
    const a = E.chordAt(arr.song, t), b = E.chordAt(back, t);
    if (!a || a.nc) continue;
    n++; if (b && T.chordPcs(a)[0] === T.chordPcs(b)[0]) ok++;
  }
  console.log(name, 'stessa fondamentale', ok + '/' + n, P.formatChordLine(back).replace(/\n/g, ' '));
  same += ok; all += n;
  // senza accordi scelti, nessuna sigla
  check(!P.midiToSong(m, { melody: g.melody, chords: -1 }).chords.length, name + ': «nessuno» deve lasciare vuota la riga degli accordi');
}
check(same >= all * 0.85, 'fondamentale giusta solo ' + same + '/' + all);

// 2. corale inventato a 4 voci, con una croma di passaggio nel tenore e accordi incompleti
const N = { G2: 43, B2: 47, C3: 48, D3: 50, E3: 52, 'F#3': 54, G3: 55, A3: 57, B3: 59, C4: 60, D4: 62, E4: 64, 'F#4': 66, G4: 67, A4: 69, B4: 71, C5: 72 };
const v = seq => { let t = 0; return seq.trim().split(/\s+/).map(x => { const [n, d] = x.split(':'); const o = { start: t, dur: +d, midi: N[n] }; t += +d; return o; }); };
const sop = v('B4:4 B4:4 A4:4 G4:4 C5:4 B4:4 A4:8 G4:4 A4:4 B4:4 C5:4 B4:4 A4:4 G4:8');
const alt = v('G4:4 G4:4 F#4:4 E4:4 E4:4 D4:4 D4:8 E4:4 F#4:4 G4:4 E4:2 D4:2 D4:4 C4:4 B3:8');
const ten = v('D4:4 D4:4 D4:2 C4:2 B3:4 C4:4 B3:4 A3:8 B3:4 A3:4 B3:4 C4:4 B3:4 C4:4 B3:8');
const bas = v('G3:4 B2:4 D3:4 E3:2 D3:2 C3:4 D3:4 D3:8 E3:4 F#3:4 G3:4 A3:4 D3:4 D3:4 G2:8');
const corale = { title: 'Corale inventato', key: { fifths: 1, mode: 'major' }, meter: { num: 4, den: 4 }, tempo: 80, bars: [0, 16, 32, 48], melody: sop, chords: [], end: 64, warnings: [] };
const cm = readBack(corale, [sop, alt, ten, bas]);
const cs = P.midiToSong(cm, P.guessTracks(cm));
const at = t => E.chordAt(cs, t);
console.log('corale', P.formatChordLine(cs));
console.log(cs.warnings.join(' | '));
check(at(0) && at(0).sym === 'G', 'battuta 1: G');
check(at(8) && pcs(at(8)) === pcs(T.parseChord('D')), 'battuta 1, 3° tempo: D, la croma Do del tenore è di passaggio (' + (at(8) && at(8).sym) + ')');
check(at(52) && /^D7/.test(at(52).sym), 'battuta 4, 2° tempo: D7 (' + (at(52) && at(52).sym) + ')');
check(at(56) && at(56).sym === 'G', 'ultimo accordo G');
check(cs.chordDoubts.some(d => d.start === 24 && /manca la terza/.test(d.why)), 'il Re senza terza della battuta 2 va tra i dubbi');
check(cs.chordDoubts.some(d => d.start === 52 && /manca la terza/.test(d.why)), 'il D7 senza terza della battuta 4 va tra i dubbi');

// 3. brano a tre voci (soprano, contralto, basso)
const tre = readBack(corale, [sop, alt, bas]);
const g3 = P.guessTracks(tre);
check(g3.chords === -2, 'tre voci: accordi dalle voci');
const s3 = P.midiToSong(tre, g3);
check(s3.chords.length >= 8 && E.chordAt(s3, 0).sym === 'G', 'tre voci: accordi ricavati (' + P.formatChordLine(s3) + ')');
// 4. pianoforte suonato a mano (note staccate, attacchi sfasati), batteria su un canale diverso dal 10 con il
// conteggio iniziale, traccia del pianoforte copiata due volte: melodia = note alte legate, accordi dal pianoforte
function smf(tracks, div) {
  const vlq = n => { const b = [n & 0x7f]; while ((n >>= 7)) b.unshift((n & 0x7f) | 0x80); return b; };
  const chunk = (id, data) => [...id].map(c => c.charCodeAt(0)).concat([data.length >>> 24, (data.length >> 16) & 255, (data.length >> 8) & 255, data.length & 255], data);
  let out = chunk('MThd', [0, 1, 0, tracks.length + 1, div >> 8, div & 255]);
  const meta = [0, 0xff, 0x58, 4, 2, 2, 24, 8, 0, 0xff, 0x51, 3, 0x09, 0x27, 0xc0, 0, 0xff, 0x2f, 0];
  out = out.concat(chunk('MTrk', meta));
  for (const tr of tracks) {
    const ev = [];
    for (const n of tr.notes) { ev.push([n[0], 0x90 | tr.ch, n[2], 80]); ev.push([n[0] + n[1], 0x80 | tr.ch, n[2], 0]); }
    ev.sort((a, b) => a[0] - b[0] || (a[1] & 0xf0) - (b[1] & 0xf0));
    let d = [0, 0xff, 0x03, tr.name.length, ...[...tr.name].map(c => c.charCodeAt(0))], t = 0;
    for (const e of ev) { d = d.concat(vlq(e[0] - t), [e[1], e[2], e[3]]); t = e[0]; }
    out = out.concat(chunk('MTrk', d.concat([0, 0xff, 0x2f, 0])));
  }
  return new Uint8Array(out).buffer;
}
{
  const D = 192, E8 = 96, start = 2 * 2 * D; // due battute di 2/4 di conteggio
  // melodia in Sol: G G G D | E E D - | B B A A | G - - -, crome staccate, con il basso e una nota interna
  const mel = [[67, 1], [67, 1], [67, 1], [62, 1], [64, 1], [64, 1], [62, 2], [71, 1], [71, 1], [69, 1], [69, 1], [67, 4]];
  const harm = [[43, 59], [43, 59], [43, 59], [43, 59], [48, 60], [48, 60], [43, 59], [43, 59], [43, 62], [43, 62], [50, 54], [50, 54], [43, 59]];
  const piano = [];
  let t = start;
  mel.forEach(([m, len], i) => {
    const j = (i % 3) * 4; // attacchi un po' sfasati
    piano.push([t + j, len > 1 ? len * E8 - 10 : 18, m]);
    const h = harm[Math.min(harm.length - 1, i)];
    piano.push([t + 6, 15, h[0]], [t + 2, 12, h[1]]);
    t += len * E8;
  });
  const drums = []; for (let k = 0; k < 8; k++) drums.push([k * D, 30, 42]);
  const buf = smf([{ name: 'Piano', ch: 0, notes: piano }, { name: 'Drum Track', ch: 15, notes: drums }, { name: 'Piano', ch: 12, notes: piano }], D);
  const pm = P.readMIDI(buf);
  const pg = P.guessTracks(pm);
  check(pm.tracks.find(x => x.name === 'Drum Track').drums, 'la batteria sul canale 16 non è riconosciuta');
  check(pg.melody >= 0 && pm.tracks[pg.melody].name === 'Piano' && pg.chords === -2, 'pianoforte solo: melodia dal pianoforte e accordi dalle voci ' + JSON.stringify(pg));
  const ps = P.midiToSong(pm, pg);
  const ml = ps.melody.map(n => n.midi + ':' + n.start + '+' + n.dur).join(' ');
  console.log('pianoforte', ml, '|', P.formatChordLine(ps));
  check(ps.melody.length === mel.length && ps.melody.every((n, i) => n.midi === mel[i][0]), 'melodia del pianoforte: ' + ml);
  check(ps.melody[0].start === 0, 'le battute del conteggio iniziale restano: ' + ps.melody[0].start);
  check(ps.melody.slice(0, -1).every((n, i) => n.dur === mel[i][1] * 2), 'note staccate non allungate: ' + ml);
  check(ps.key.fifths === 1, 'tonalità Sol maggiore, non Do: ' + JSON.stringify(ps.key));
  check(E.chordAt(ps, 0) && E.chordAt(ps, 0).sym === 'G' && E.chordAt(ps, 8) && /^C/.test(E.chordAt(ps, 8).sym), 'accordi del pianoforte: ' + P.formatChordLine(ps));
}
console.log(process.exitCode ? 'accordi dalle voci: errori' : 'accordi dalle voci ok');
