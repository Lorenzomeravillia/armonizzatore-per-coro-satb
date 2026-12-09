const path = require('path');
for (const f of ['theory','harmonize','parsers','exporters']) require(path.join(__dirname,'../js',f+'.js'));
const S = globalThis.SATB, T=S.theory;
// sigle
for (const s of ['C','Am7','G/B','F#m7b5','Bbmaj7','Dsus4','D7sus4','Eb6','Cadd9','C6/9','A7b9','Gm(maj7)','E7#9','Bdim7','C+','F/G','N.C.','Cø','Abm6','Dmaj9','G13','Csus2','E5','Xyz','C7alt'])
  { const c=T.parseChord(s); console.log(s.padEnd(9), c ? (c.nc?'NC':c.tones.map(t=>t.role[0]+t.iv).join(' ')+(c.bass!=null?' /'+c.bass:'')+(c.unknown?' ??'+c.unknown:'')) : 'null'); }
const pop = `X:1
T:Prova pop
M:4/4
L:1/8
Q:1/4=96
K:Am
z2 E2 A2 B c | "F"c2 B A- A2 z G | "C"G2 E2 "G/B"D2 E2 | "Am"E8 | "Fmaj7"z A A A "G"B2 c2 | "Dsus4"d4 "D"d2 c B | "Esus4"B4 "E7"^G4 | "Am"A8 |]`;
const song = S.parsers.parseABC(pop);
console.log('key',song.key, T.keyName(song.key),'bars',song.bars.join(','),'warn',song.warnings);
console.log(S.parsers.formatChordLine(song));
for (const [mode, mv] of [['homo',0],['pad',0],['homo',2]]) {
  const res = S.engine.harmonize(song,{mode, melVoice: mv});
  console.log('\n== ', mode, 'melodia in voce', mv);
  res.voices.forEach((v,i)=>console.log(S.engine.VOICE_NAMES[i].padEnd(10), v.map(n=>n.midi==null?'z'+n.dur:T.noteName(n.midi,n.spell)+'/'+n.dur).join(' ')));
  console.log('warn', res.warnings.map(w=>w.pos+': '+w.msg).join(' | '));
}
// riga accordi
const cl = S.parsers.parseChordLine('| N.C. | Dm . G7 . | C | Am F | G7 |', song);
console.log('chordline', cl.chords.map(c=>c.ch.sym+'@'+c.start).join(' '), cl.errors);
// trasposizione
console.log('suggest', S.engine.suggestTranspose(song,'amatoriale',0));
const tr = S.engine.transposeSong(song, 3); console.log('tr key', T.keyName(tr.key), tr.chords.map(c=>c.ch.sym).join(' '));
// MIDI round trip
const res = S.engine.harmonize(song,{});
const mid = S.exporters.toMIDI(song,res);
const m = S.parsers.readMIDI(mid.buffer);
console.log('tracks', m.tracks.map(t=>t.name+':'+t.notes.length+' poly'+t.poly.toFixed(2)+' mean'+t.mean.toFixed(1)));
const g = S.parsers.guessTracks(m); console.log('guess', g);
const s2 = S.parsers.midiToSong(m, {melody: 1, chords: -1});
console.log('midi song', T.keyName(s2.key), s2.meter, s2.tempo, s2.melody.length, 'lyrics', s2.melody.filter(n=>n.lyric).length, 'chords', s2.chords.length);
// accordi dal blocco ATB come traccia accordi: costruisco traccia polifonica unendo 2-4
m.tracks.push({name:'acc', notes:[...m.tracks[2].notes,...m.tracks[3].notes,...m.tracks[4].notes].sort((a,b)=>a.tick-b.tick), texts:[], index: m.tracks.length, poly: 1, mean: 50});
const s3 = S.parsers.midiToSong(m, {melody:1, chords: m.tracks.length-1});
console.log('detected', s3.chords.map(c=>c.ch.sym+'@'+c.start).join(' '));
