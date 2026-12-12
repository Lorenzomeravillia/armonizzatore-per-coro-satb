# Il suono delle voci: cosa si è cercato e cosa si è scelto

L'app non usa librerie pesanti: le voci si calcolano in JavaScript, a 16 000 campioni al secondo, e suonano come file WAV nel lettore audio del browser (è il modo più solido sul telefono). Il lavoro è stato rendere quel suono meno faticoso da ascoltare, senza cambiare questa impostazione.

## Cosa si è cercato

| Soluzione | Cos'è | Perché non è entrata così com'è |
|---|---|---|
| [klatt-syn](https://github.com/chdh/klatt-syn) | il sintetizzatore a formanti di Klatt, in TypeScript, licenza MIT | è pensato per il parlato; l'app aveva già una voce a formanti in cascata (`js/sing.js`) con la stessa idea |
| [meSing.js](https://repository.gatech.edu/entities/publication/ae8333f7-d063-4349-b8bd-a010e3858232) | una libreria per il canto sintetico nel browser | si appoggia a meSpeak.js e all'audio generato al momento, che sul telefono è fragile |
| [Pink Trombone](https://dsuedholt.github.io/posts/2022/12/pink-trombone) | un modello fisico del tratto vocale | molto più pesante da calcolare (decine di secondi per un brano su un telefono); alcune versioni sono GPL |
| [WebAudioFont](https://classic.yarnpkg.com/en/package/webaudiofont), [SpessaSynth](https://github.com/spessasus/SpessaSynth) | suoni campionati (anche cori) | file di suoni di diversi MB da scaricare; si sentirebbe un campione, non le note legate |
| [DattorroReverbNode](https://awesome.ecosyste.ms/projects/github.com%2Fkhoin%2FDattorroReverbNode) e altri | il riverbero di Dattorro per l'audio del browser | lavora sull'audio generato al momento; la licenza non è chiara |

## Cosa si è scelto

- **Riverbero**: lo schema «a piastra» di Jon Dattorro (*Effect Design, Part 1: Reverberator and Other Filters*, J. Audio Eng. Soc. 45/9, 1997), riscritto dall'articolo in `js/synth.js`, calcolato sulla miscela in stereo. Tre ambienti: Sala (circa 1 s), Chiesa (circa 2 s), Cattedrale (circa 3 s). Si regola al volo senza ricalcolare le voci.
- **Coro**: ogni parte la cantano tre cantori. Gli studi di Sten Ternström sul suono del coro all'unisono (*Perceptual evaluations of voice scatter in unison choir sounds*, J. of Voice, 1993) dicono che chi ascolta preferisce cantori stonati tra loro di 0-5 centesimi e ne tollera circa 14; qui ognuno è un poco più alto o più basso su ogni nota (circa 5 centesimi), con attacchi sfalsati di qualche centesimo di secondo e il suo vibrato. Per evitare che la nota ondeggi di volume (le fondamentali quasi uguali si sommano e si annullano a tratti), gli altri due cantori, un poco più piano, cantano senza la fondamentale: il coro si sente nelle armoniche.
- **Vibrato**: profondità e velocità regolabili, come nei sintetizzatori di canto (velocità in oscillazioni al secondo, profondità in centesimi). Arriva dopo l'attacco e solo sulle note lunghe.
- **Voce**: le note di una frase sono legate (la voce scivola dall'una all'altra in qualche centesimo di secondo), la nota ripetuta si riprende appena, all'attacco si arriva da appena sotto; sorgente glottale e cinque formanti in cascata, come nella voce che canta le parole; i soprani acuti alzano la prima formante sulla nota, come fanno i cantanti; le note sopra il centro della voce sono un poco più forti.
- **Spazio**: le voci in stereo come un coro in fila (soprani a sinistra, tenori e bassi al centro, contralti a destra). Le basi per i coristi restano mono.

## Misure (Amazing Grace, 70 secondi)

| | prima | adesso |
|---|---|---|
| tempo di calcolo delle quattro voci (computer) | 0,30 s | 0,40 s (0,29 s senza effetto coro) |
| riverbero sulla miscela | dentro le voci, fisso | 0,1 s, regolabile |
| vibrato misurato | ± 9 centesimi | ± 20 centesimi a 5,5 al secondo (regolabile da 0 a ± 50) |
| centroide dello spettro (più basso = più morbido) | 554 Hz | 500 Hz |

Il suono non si può giudicare dai numeri: le misure dicono che i comandi fanno quello che promettono, l'orecchio decide il resto.
