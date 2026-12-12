# Per un'app di studio dell'armonia

Da questo armonizzatore nasce un'app separata per imparare l'armonia a orecchio, a piccoli passi. L'app fa sentire e
vedere come si muove ognuna delle quattro voci da un accordo all'altro: prima le cadenze più comuni, poi gli inni e
gli artifici armonici.

L'app ha un suo repository, privato. Lì ci sono il percorso, i dati degli inni pronti da usare e le note per chi ci
lavora. Questo file elenca solo cosa, di questo repository, le serve.

## Cosa riusare da qui

| File | A cosa serve nell'app di studio |
|---|---|
| `js/theory.js` | Nomi delle note (anche italiani), tonalità, gradi, sigle degli accordi (`Lam7`, `Sol7`, `Fa#m`) |
| `js/harmonize.js` | Le quattro voci di qualsiasi progressione (`S.engine.harmonize`). `analyse` trova quinte e ottave parallele, sensibile che non sale, raddoppi ed estensioni: serve a spiegare *perché* una soluzione non va |
| `js/synth.js`, `js/sing.js` | Ascolto voce per voce (una traccia per voce, volume, solo e muto), più lento senza cambiare altezza, la «Voce» a coro, il canto con le parole, il riverbero |
| `js/parsers.js` | Brani in MusicXML, ABC e MIDI |
| `js/abcjs-basic-min.js` | Il pentagramma (abcjs, licenza MIT) |
| `js/cloud.js` | Accesso a Supabase via REST, senza librerie |
| `test/*.js` | Prove con Playwright su telefoni simulati, con tocchi veri |
| `index.html` | Colori delle voci (`--v0` … `--v3`: soprani, contralti, tenori, bassi) |

## Cosa sappiamo già, da riusare negli esercizi

- **Gli inni:** [`docs/armonia-inni.md`](armonia-inni.md) descrive cosa fanno con le voci 321 inni a quattro voci
  dell'Open Hymnal (di pubblico dominio), confrontati con i corali di Bach. Gli strumenti per estrarli e misurarli
  sono in [`tools/inni/`](../tools/inni/README.md).
- **Le idee armoniche:** sono nel README, sezione «Colore armonico», con il livello di ognuna:
  - quarta e sesta di cadenza, ritardi 4–3;
  - dominanti secondarie, sottodominante minore, diminuite di passaggio;
  - cadenza d'inganno, terza piccarda;
  - basso walking, passaggio cromatico, seste aggiunte.

  L'armonizzatore può generare un esempio di ognuna su una melodia qualsiasi.
- **I caratteri di scrittura:** *Classico*, *Inno*, *Terze*, *Popolare*, *A orecchio*, più i bassi «bom bom». Sono
  le trame che l'orecchio deve imparare a riconoscere: seconda voce a terze, melodia raddoppiata all'ottava, voci
  tenute.
- **Il suono:** [`docs/suono.md`](suono.md) raccoglie cosa si è cercato e cosa si è scelto.

## Come copiare

I file si copiano così come sono, scrivendo da quale commit vengono. Non c'è niente da compilare: ogni file
aggiunge il suo pezzo a `globalThis.SATB` e si carica con un `<script>` o con `require` in Node, come fanno le prove.
