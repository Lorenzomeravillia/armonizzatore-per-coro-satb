const path = require('path');
for (const f of ['theory','harmonize','parsers','exporters']) require(path.join(__dirname,'../js',f+'.js'));
const S = globalThis.SATB;
const abc = `X:1
T:Amazing Grace
C:Melodia tradizionale (New Britain), testo J. Newton
M:3/4
L:1/4
Q:1/4=80
K:G
D | "G"G2 B/G/ | "G7"B2 A | "C"G2 E | "G"D2 D | "G"G2 B/G/ | "Em"B2 A | "D"d3- | "D7"d2 B | "G"d2 B/G/ | "G7"B2 A | "C"G2 E | "G"D2 D | "G"G2 "Em"B/G/ | "D7"B2 A | "G"G3 |]
w: A-ma-zing_ grace how sweet the sound that saved a_ wretch like me I once was_ lost but now am found was blind but_ now I see`;
const song = S.parsers.parseABC(abc);
console.log('title', song.title, 'key', song.key, 'meter', song.meter, 'tempo', song.tempo, 'end', song.end);
console.log('bars', song.bars.join(','));
console.log('melody', song.melody.map(n=>S.theory.noteName(n.midi,n.spell)+':'+n.start+'+'+n.dur+(n.lyric?'('+n.lyric.text+')':'')).join(' '));
console.log('chords', song.chords.map(c=>c.ch.sym+'@'+c.start).join(' '));
console.log('warnings', song.warnings);
console.log('chordline\n'+S.parsers.formatChordLine(song));
const t0=Date.now();
for (const mode of ['homo','pad']) {
  const res = S.engine.harmonize(song, {mode});
  console.log('\n== mode', mode, 'ms', Date.now()-t0);
  res.voices.forEach((v,i)=>console.log(S.engine.VOICE_NAMES[i].padEnd(10), v.map(n=>n.midi==null?'z'+n.dur:S.theory.noteName(n.midi,n.spell)+'/'+n.dur).join(' ')));
  console.log('warn', res.warnings.map(w=>w.pos+': '+w.msg));
  if (mode==='homo') { require('fs').writeFileSync(path.join(require('os').tmpdir(),'satb-out.abc'), S.exporters.toABC(song,res)); require('fs').writeFileSync(path.join(require('os').tmpdir(),'satb-out.musicxml'), S.exporters.toMusicXML(song,res)); require('fs').writeFileSync(path.join(require('os').tmpdir(),'satb-out.mid'), S.exporters.toMIDI(song,res)); }
}
console.log(require('fs').readFileSync(path.join(require('os').tmpdir(),'satb-out.abc'),'utf8'));
