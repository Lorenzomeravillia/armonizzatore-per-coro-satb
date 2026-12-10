// Prova del testo sillabato (senza browser): ogni nota prende una sillaba, che_il mette due sillabe sulla stessa
// nota (scritte che‿il), un _ staccato tiene la sillaba sulla nota dopo. Editor → ABC → brano → esportazioni e
// ritorno, pronuncia della voce che canta. Esce con codice 1 se qualcosa non va.
const path = require('path');
for (const f of ['theory', 'harmonize', 'parsers', 'exporters', 'arrange', 'sketch', 'sing']) require(path.join(__dirname, '../js', f + '.js'));
const S = globalThis.SATB, P = S.parsers, K = S.sketch, E = S.engine, X = S.exporters;
let fails = 0;
const fail = (...a) => { fails++; console.log('ERRORE', ...a); };
const eq = (tag, a, b) => { if (JSON.stringify(a) !== JSON.stringify(b)) fail(tag, JSON.stringify(a), '≠', JSON.stringify(b)); };
const slots = t => K.lyricSlots(t).map(s => s.hold ? '_' : s.skip ? '*' : s.t + (s.h ? '-' : ''));

// 1. le regole del testo
eq('unite', slots('che_il mio a-mo-re'), ['che‿il', 'mio', 'a-', 'mo-', 're']);
eq('tenuta staccata', slots('grace_ how sweet'), ['grace', '_', 'how', 'sweet']);
eq('tenuta dopo il trattino', slots('a-_ men'), ['a-', '_', 'men']);
eq('unite e tenuta', slots('se_un gior-no_ ah'), ['se‿un', 'gior-', 'no', '_', 'ah']);
eq('tilde', slots('of~the'), ['of‿the']);
eq('dentro una parola', slots('tra-la_la-la'), ['tra-', 'la‿la-', 'la']);
eq('tre sillabe', slots('e_a_un'), ['e‿a‿un']);
eq('a capo', slots('Ti_a-\nmo'), ['Ti‿a-', 'mo']);
eq('trattino in fondo', slots('che_'), ['che', '_']);

// 2. un brano di sei note con il testo: editor → ABC → brano
const doc = K.emptyDoc();
doc.meter = { num: 3, den: 4 };
doc.notes = [60, 62, 64, 65, 67, 65].map(p => ({ p, sp: { step: 'CDEFGF'[[60, 62, 64, 65, 67].indexOf(p)], alter: 0, oct: 4 }, d: 4 }));
doc.lyrics = ['Ti_a-mo se_un gior-no', 'grace_ how sweet the'];
doc.notes[0].ch = 'C'; doc.notes[3].ch = 'F'; doc.notes[4].ch = 'G7'; doc.notes[5].ch = 'C';
const abc = K.toABC(doc).abc;
if (!/w:.*Ti‿a-/.test(abc)) fail('ABC dell\'editor senza Ti‿a', abc);
const song = P.parseABC(abc);
const v1 = song.melody.map(n => n.lyrics && n.lyrics[0] ? n.lyrics[0].text + ':' + n.lyrics[0].syl : '');
eq('strofa 1 sotto le note', v1, ['Ti‿a:begin', 'mo:end', 'se‿un:single', 'gior:begin', 'no:end', '']);
const v2 = song.melody.map(n => n.lyrics && n.lyrics[1] ? n.lyrics[1].text : '');
eq('strofa 2 con la tenuta', v2, ['grace', '', 'how', 'sweet', 'the', '']);
// dal brano all'editor: nella casella si rivede che_il
const back = K.fromSong(song);
if (!/^Ti_a-mo se_un gior-no$/.test(back.lyrics[0])) fail('editor: casella del testo', back.lyrics[0]);
eq('giro editor → ABC → editor', slots(back.lyrics[0]), slots(doc.lyrics[0]));

// 3. righe w: scritte a mano
const abc2 = `X:1\nM:4/4\nL:1/4\nK:C\nC D E F | G A B c |]\nw: che_il mio a-mo-re of~the grace_ how\n`;
const s2 = P.parseABC(abc2);
eq('w: a mano', s2.melody.map(n => n.lyric ? n.lyric.text : ''), ['che‿il', 'mio', 'a', 'mo', 're', 'of‿the', 'grace', '']);
// un ABC di prima con il _ staccato non cambia
const abc3 = `X:1\nM:3/4\nL:1/4\nK:G\nD | G2 B/G/ | B2 A | G2 E | D2 |]\nw: A-ma-zing_ grace how sweet the sound\n`;
const s3 = P.parseABC(abc3);
eq('ABC di prima', s3.melody.map(n => n.lyric ? n.lyric.text : ''), ['A', 'ma', 'zing', '', 'grace', 'how', 'sweet', 'the', 'sound']);

// 4. armonizzazione ed esportazioni: la sillaba unita resta una sola, sotto ogni voce
const arr = S.arrange.arrange(song, { strofe: [{ colore: 0, mv: 0, mode: 'homo' }], ranges: E.PRESETS.amatoriale.ranges, choices: {}, seed: 0 });
const res = E.harmonize(arr.song, { sections: arr.sections, diff: 1 });
for (let v = 0; v < 4; v++) {
  const t = res.voices[v].filter(e => e.lyric && e.lyric.text).map(e => e.lyric.text);
  if (!t.includes('Ti‿a') || !t.includes('se‿un')) fail('voce', v, 'senza sillabe unite', t.join(' '));
}
const out = X.toABC(arr.song, res);
if (!/w:.*Ti‿a-/.test(out) || /Ti~a/.test(out)) fail('ABC esportato', out.split('\n').filter(l => l.startsWith('w:'))[0]);
const xml = X.toMusicXML(arr.song, res);
if (!/<text>Ti‿a<\/text>/.test(xml) || !/<text>se‿un<\/text>/.test(xml)) fail('MusicXML senza sillabe unite');
const mid = X.toMIDI(arr.song, res);
const m = P.readMIDI(mid.buffer.slice(mid.byteOffset, mid.byteOffset + mid.byteLength));
const ms = P.midiToSong(m, { melody: P.guessTracks(m).melody, chords: -1 });
if (!ms.melody.some(n => n.lyric && n.lyric.text === 'se‿un')) fail('MIDI: sillaba unita persa', ms.melody.map(n => n.lyric && n.lyric.text).join(' '));

// 5. la voce che canta: due parole sulla stessa nota si pronunciano tutte e due
const it = S.sing.word(['che‿il'], 'it')[0].join(' ');
if (it !== 'k e i l') fail('pronuncia che‿il', it);
const it2 = S.sing.word(['se‿un'], 'it')[0].join(' ');
if (!/^s e u n$/.test(it2)) fail('pronuncia se‿un', it2);
const en = S.sing.word(['of‿the'], 'en')[0].join(' ');
if (en !== 'V v D @') fail('pronuncia of‿the', en);
if (S.sing.detect(['che‿il', 'mio', 'a', 'mo', 're']) !== 'it') fail('lingua con le sillabe unite');

// 6. una sillaba corretta dalla partitura: cambia solo quella (o quelle incollate), il resto del testo resta com'è
const set = (t, j, toks) => K.lyrSetSlots(t, j, toks);
eq('una sillaba', set('A-ma-zing_ grace how\nsweet the', 4, ['dolce']), 'A-ma-zing_ dolce how\nsweet the');
eq('dentro una parola', set('A-ma-zing_ grace how', 1, ['mmm-']), 'A-mmm-zing_ grace how');
eq('la parola finisce', set('A-ma-zing_ grace how', 1, ['ma']), 'A-ma zing_ grace how');
eq('al posto della tenuta', set('A-ma-zing_ grace how', 3, ['ah']), 'A-ma-zing ah grace how');
eq('nessuna sillaba', set('a-mo-re', 1, ['_']), 'a-_ re');
eq('nessuna sillaba prima di una tenuta', set('gior-no_ ah', 1, ['_']), 'gior-_ _ ah');
eq('unite', set('che_il mio', 0, ['se_un']), 'se_un mio');
eq('più sillabe', set('la la', 1, ['li-', 'lo']), 'la li- lo');
eq('oltre la fine', set('a b', 4, ['x-', 'y']), 'a b * * x- y');
eq('ritorno', slots(set('fon-do spez-ze', 2, ['rot-'])), ['fon-', 'do', 'rot-', 'ze']);
for (const [t, k] of [['A-ma-zing_ grace how', 2], ['che_il mio a-mo-re', 0], ['se_un gior-no_ ah', 3]]) {
  const sl = K.lyricSlots(t);
  eq('stesso testo ' + k, slots(set(t, k, [K.lyrTok(sl[k])])), slots(t));
}

console.log(fails ? fails + ' errori' : 'testo sillabato ok');
process.exit(fails ? 1 : 0);
