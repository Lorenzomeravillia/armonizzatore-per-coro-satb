// Prova della sillabazione automatica dell'italiano (senza browser): parole di canzoni divise come si cantano,
// sinalefe tra le parole (che_il), apostrofi, punteggiatura e a capo che restano, parole già divise a mano che
// non cambiano. Esce con codice 1 se qualcosa non va.
const path = require('path');
for (const f of ['theory', 'harmonize', 'parsers', 'exporters', 'arrange', 'sketch', 'sillabe']) require(path.join(__dirname, '../js', f + '.js'));
const S = globalThis.SATB, Y = S.sillabe, K = S.sketch;
let fails = 0;
const fail = (...a) => { fails++; console.log('ERRORE', ...a); };
const eq = (tag, a, b) => { if (JSON.stringify(a) !== JSON.stringify(b)) fail(tag, JSON.stringify(a), '≠', JSON.stringify(b)); };

// 1. parole: come si dividono cantando (doppie, gruppi di consonanti, dittonghi e iati, s impura, gn, gl, sc, qu)
const W = `a-mo-re cuo-re can-zo-ne ter-ra mac-chi-ne fab-bri-che ca-pi-ta-le so-cie-tà spez-ze-re-mo di-strug-ge-re-mo
que-sto mon-do ul-ti-mi sia-mo pa-e-se po-e-ta le-o-ne a-e-re-o i-de-a be-a-to te-a-tro cre-a-re ma-e-stro a-iu-to
gio-ia no-ia ma-ia-le o-pe-ra-io pia-no chie-sa guer-ra lin-gua ac-qua qua-dro suo-no fuo-co buo-no cuo-ri miei suoi
mai poi noi voi lei pau-sa eu-ro-pa neu-tro au-ro-ra fi-glio fo-glia o-gni so-gno ba-gno pe-sce fi-schio la-scia-re
u-sci-re pa-sta mo-stro in-stal-la-re in-gle-se den-tro con-tro an-che lun-ghi Al-le-san-dro im-pre-sa at-le-ta
tec-ni-co dog-ma al-to par-te can-to cam-po cor-re-re bel-lo ros-so piaz-za ag-gre-di-re fe-li-ci-tà cit-tà per-ché
co-sì può più già giù ciao cie-lo giu-sto scien-za cia-scu-no l'a-mo-re del-l'uo-mo u-n'al-tra que-st'an-no d'a-mo-re
c'è dal-l'al-to pa-u-ra Ma-ri-a fan-ta-si-a al-le-gri-a ma-lin-co-ni-a fol-li-a ad-di-o ge-o-gra-fi-a fi-nal-men-te
vo-glio ca-mi-cia spiag-gia gra-zie si-len-zio spa-zio na-zio-ne par-ti-gia-no sve-glia-to in-va-sor om-bra fio-re
mon-ta-gna sep-pel-li-re vo-la-re di-pin-to stel-le not-te gior-no stra-da li-ber-tà fra-tel-li com-pa-gni ban-die-ra
trion-fe-rà bi-so-gna`.split(/\s+/);
let ok = 0;
const bad = [];
for (const w of W) { const got = Y.parola(w.replace(/-/g, '')).join('-'); if (got === w) ok++; else bad.push(w + ' → ' + got); }
if (ok / W.length < 0.95) fail('parole divise bene ' + ok + '/' + W.length, bad.join(', '));
// in fondo alla frase mio, via, Dio vanno su due note; dentro la frase su una (più, può mai)
eq('mio in fondo', Y.testo('o sole mio'), 'o so-le mi-o');
eq('mio dentro', Y.testo('il mio cuore'), 'il mio cuo-re');
eq('via, prima della virgola', Y.testo('portami via, ché'), 'por-ta-mi vi-a, ché');
eq('più', Y.testo('mai più'), 'mai più');

// 2. un testo intero: sinalefe, a capo e punteggiatura al loro posto
const INT = 'Noi siamo gli ultimi del mondo\nma questo mondo non ci avrà\nnoi lo distruggeremo a fondo\nspezzeremo la società.\nNelle fabbriche il capitale\ncome macchine ci usò';
eq('Internazionale', Y.testo(INT), 'Noi sia-mo gli_ul-ti-mi del mon-do\nma que-sto mon-do non ci_a-vrà\nnoi lo di-strug-ge-re-mo_a fon-do\nspez-ze-re-mo la so-cie-tà.\nNel-le fab-bri-che_il ca-pi-ta-le\nco-me mac-chi-ne ci_u-sò');
eq('senza sinalefe', Y.testo('che il mio amore e io', { sinalefe: false }), 'che il mio a-mo-re e i-o');
eq('h muta', Y.testo('io ho paura'), 'io_ho pa-u-ra');
eq('non oltre la punteggiatura', Y.testo('ciao, amore'), 'ciao, a-mo-re');
eq('non oltre l\'a capo', Y.testo('canto\nancora'), 'can-to\nan-co-ra');
eq('apostrofi', Y.testo("sta 'nfronte a te, dell'amore c'è"), "sta 'nfron-te_a te, del-l'a-mo-re c'è");
eq('maiuscole e virgolette', Y.testo('«Bella ciao» disse'), '«Bel-la ciao» dis-se');
// già diviso a mano: resta com'è (si può ridividere un testo corretto a metà), e così le tenute e i *
eq('già diviso', Y.testo('re-sta_ co-sì e poi basta * _ mio-o'), 're-sta_ co-sì e poi ba-sta * _ mio-o');
eq('due volte', Y.testo(Y.testo(INT)), Y.testo(INT));
// spazi e a capo identici, fuori dalle parole
eq('spazi', Y.testo('  uno   due\n\ntre  '), '  u-no   du-e\n\ntre  ');

// 3. il testo diviso va bene per l'editor: una sillaba per nota, sinalefe su una nota sola
const sl = K.lyricSlots(Y.testo(INT)).map(s => s.t);
eq('sillabe per le note', sl.length, 9 + 8 + 9 + 8 + 9 + 7);
if (!sl.includes('gli‿ul') || !sl.includes('che‿il') || !sl.includes('mo‿a')) fail('sinalefe nelle sillabe', sl.join(' '));

console.log('parole', ok + '/' + W.length, bad.length ? '· diverse: ' + bad.join(', ') : '');
console.log(fails ? fails + ' errori' : 'sillabazione ok');
process.exit(fails ? 1 : 0);
