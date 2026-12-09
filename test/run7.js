// Proposta di tonalità quando la melodia passa a una sezione che non la contiene: prima l'ottava (automatica,
// stessa tonalità), poi la trasposizione più piccola per tutto il brano, a parità quella con meno alterazioni.
// Esce con codice 1 se qualcosa non va.
const path = require('path');
const fs = require('fs');
for (const f of ['theory', 'harmonize', 'parsers', 'exporters', 'arrange']) require(path.join(__dirname, '../js', f + '.js'));
const S = globalThis.SATB, P = S.parsers, E = S.engine, A = S.arrange, T = S.theory;
let fails = 0;
const fail = (...a) => { fails++; console.log('ERRORE', ...a); };
const app = fs.readFileSync(path.join(__dirname, '../js/app.js'), 'utf8');
const EXAMPLE = eval(app.match(/const EXAMPLE = (`[\s\S]*?`);/)[1]);
const R = E.PRESETS.amatoriale.ranges, RE = E.PRESETS.esteso.ranges;
const ex = P.parseABC(EXAMPLE);                                                    // Sol maggiore, Re4–Re5
const prova = P.parseABC('X:1\nM:4/4\nL:1/8\nK:Dm\nF B A2 d e g f | d8 |]');        // Re minore, Fa4–Sol5
const sf = (...mv) => mv.map(v => ({ mv: v, colore: 0, mode: 'homo' }));

// tutto dentro: nessuna proposta, anche con la melodia ai tenori (basta l'ottava)
let r = A.proposeKey(ex, sf(0, 2, 0), R, 0);
if (r.better || r.now.out !== 0) fail('soprani e tenori: niente da proporre', r.now.out);
if (r.now.verses[1].oct !== -12) fail('ai tenori un\'ottava sotto', r.now.verses[1].oct);
// contralti: due note troppo acute, basta un tono sotto (Fa maggiore)
r = A.proposeKey(ex, sf(0, 1), R, 0);
if (!r.better || r.best.t !== -2 || r.best.out !== 0 || T.keyName(r.best.key) !== 'Fa maggiore') fail('contralti: un tono sotto', r.best.t, r.best.out);
if (r.now.verses[1].high !== 2) fail('contralti: due note acute', JSON.stringify(r.now.verses[1]));
// proposta già applicata: niente da proporre
if (A.proposeKey(ex, sf(0, 1), R, -2).better) fail('già trasposto: niente da proporre');
// trasposizione sbagliata scelta a mano: la proposta torna verso quella giusta
r = A.proposeKey(ex, sf(0, 1), R, 4);
if (!r.better || r.best.out !== 0) fail('trasposizione a mano troppo acuta', r.best.t);
// ai tenori: un'ottava sotto e un tono sotto
r = A.proposeKey(prova, sf(2), R, 0);
if (!r.better || r.best.t !== -2 || r.best.verses[0].oct !== -12) fail('tenori: ottava e un tono sotto', r.best.t, r.best.verses[0].oct);
// soprani e contralti con 14 semitoni: nessuna tonalità unica, con le estensioni complete sì
r = A.proposeKey(prova, sf(0, 1), R, 0);
if (r.better || r.best.out === 0) fail('soprani e contralti: impossibile con una tonalità', r.best.t, r.best.out);
r = A.proposeKey(prova, sf(0, 1), RE, 0);
if (r.now.out !== 0) fail('con le estensioni complete entra', r.now.out);
// la proposta torna con l'arrangiamento vero: dopo la trasposizione nessun avviso di melodia fuori estensione
{
  const st = sf(0, 1, 2);
  const p = A.proposeKey(ex, st, R, 0);
  const song = E.transposeSong(Object.assign({}, ex, { chords: ex.chords }), p.best.t);
  const arr = A.arrange(song, { strofe: st, ranges: R, choices: {}, seed: 0 });
  const res = E.harmonize(arr.song, { sections: arr.sections });
  const w = res.warnings.filter(x => /melodia/i.test(x.msg));
  if (w.length) fail('avvisi dopo la proposta', w.map(x => x.msg).join(' | '));
  const before = E.harmonize(A.arrange(Object.assign({}, ex), { strofe: st, ranges: R, choices: {}, seed: 0 }).song, { sections: A.arrange(Object.assign({}, ex), { strofe: st, ranges: R, choices: {}, seed: 0 }).sections });
  if (!before.warnings.some(x => /melodia sale/.test(x.msg))) fail('prima della proposta c\'era l\'avviso');
}
// a parità di semitoni, meno alterazioni: da Do maggiore, ±6 porta a Fa♯/Sol♭ (6 alterazioni), costa di più
{
  const c = P.parseABC('X:1\nM:4/4\nL:1/4\nK:C\nc d e f | g a b c\' | d\' e\' f\' g\' |]');   // Do4–Sol5... ai contralti
  const p = A.proposeKey(c, sf(1), R, 0);
  if (p.best.out === 0 && Math.abs(p.best.key.fifths) >= 6 && Math.abs(p.best.t) < 6) fail('tonalità con sei alterazioni scelta senza bisogno', p.best.t);
}
console.log(fails ? fails + ' errori' : 'proposta di tonalità ok');
process.exit(fails ? 1 : 0);
