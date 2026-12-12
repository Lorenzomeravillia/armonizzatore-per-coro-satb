# L'armonia a quattro voci degli inni

Uno studio di **321 inni a quattro voci** dell'[Open Hymnal](https://openhymnal.org), tutti di pubblico dominio e
quasi tutti dell'Ottocento inglese e americano: 247 in maggiore, 41 in minore, 33 che non finiscono sulla tonica
dell'armatura. Per confronto ho misurato anche **351 corali di Bach** (corpus di music21). Da qui nasce il
carattere *Inno* dell'app.

## Come è stato misurato

- Le quattro voci di ogni inno sono lette con il lettore ABC dell'app (`tools/inni/estrai.js`).
- Su ogni tempo si cerca l'accordo che copre meglio le note delle quattro voci, pesate per durata. Il basso è
  favorito come fondamentale.
- Le misure (`tools/inni/analisi.py`) si fanno su ogni tempo:
  - rivolti, raddoppi e distanze tra le voci;
  - moto di ogni voce, quinte e ottave parallele;
  - sensibile e settima;
  - note estranee e cadenze, cioè le corone e le sillabe con la punteggiatura.
- Poi l'app armonizza **le stesse melodie con gli stessi accordi**, e le sue voci si misurano allo stesso modo
  (`tools/inni/confronto.js`). Le differenze dicono cosa cambiare nel motore.

## Cosa fanno gli inni con le voci

| | Inni | App, *Classico* | App, *Inno* |
|---|---|---|---|
| Accordi in stato fondamentale | 70,7% | 80,1% | 70,6% |
| Primo rivolto | 20,6% | 18,4% | 21,7% |
| Secondo rivolto (quarta e sesta) | 7,2% | 0,3% | 6,7% |
| Quarte e seste di cadenza (I⁶₄ → V) | 234 | 10 | 154 |
| Soprani e tenori entro l'ottava (posizione stretta) | 70,2% | 61,2% | 68,2% |
| Contralti a 3–5 semitoni dai soprani | 52,3% | 50,0% | 51,5% |
| Soprani e contralti all'unisono | 6,8% | 1,5% | 4,5% |
| Fondamentale raddoppiata nello stato fondamentale (sul totale delle triadi complete) | 62,9% | 73,3% | 64,3% |
| Nel primo rivolto: raddoppiata la fondamentale / la terza / la quinta | 7,1 / 7,0 / 6,5% | 11,0 / 3,8 / 3,6% | 10,8 / 6,5 / 4,0% |
| Basso per grado / di salto (più di una terza) | 34,2 / 29,4% | 23,7 / 34,8% | 32,2 / 24,6% |
| Basso sulla fondamentale in battere | 74,3% | 83,3% | 77,0% |
| Sensibile che sale alla tonica / che scende | 1657 / 168 | 1523 / 321 | 1726 / 123 |
| Settima che scende di grado / che sale | 1821 / 370 | 1809 / 420 | 1904 / 339 |
| Contralti e tenori che tengono la nota comune | 71,7% | 80,7% | 81,5% |
| Quinte / ottave parallele ogni 1000 coppie di voci | 0,86 / 5,57 | 0,13 / 0,05 | 0,13 / 0,04 |
| Note estranee ogni 100 note: contralti, tenori, bassi | 3,3 / 3,7 / 2,7 | 0 (in *Semplice*) | 0 (in *Semplice*) |

In parole semplici:

1. **Le voci di sopra stanno strette.** I contralti sono a una terza, quarta o sesta dai soprani, mai oltre l'ottava.
   I tenori stanno vicini ai contralti. Lo spazio largo è tra tenori e bassi, spesso più di un'ottava.
2. **Il basso canta una linea.** Va per grado una volta su tre, usando i rivolti. Sta sulla fondamentale in tre
   battere su quattro.
3. **La quarta e sesta c'è, in quattro modi.**
   - **Di cadenza.** Quando la I cade in battere (o a metà battuta) prima di V–I, è in secondo rivolto due volte su
     tre. Sui tempi deboli solo una volta su tre. Il basso resta fermo dalla I⁶₄ alla V.
   - **Sullo stesso accordo.** Il basso salta dalla fondamentale alla quinta: è il caso più frequente, metà delle
     altre quarte e seste.
   - **Sul basso fermo.** Per esempio I – IV⁶₄ – I.
   - **Di passaggio.** Il basso arriva per grado e se ne va per grado, per esempio I – V⁶₄ – I⁶.
4. **Nel primo rivolto si raddoppia qualunque nota.** Fondamentale, terza e quinta si raddoppiano circa una volta
   su tre ciascuna. Nello stato fondamentale si raddoppia la fondamentale.
5. **La sensibile sale alla tonica**, anche nelle voci interne: scende 168 volte su circa 1800. Pur di farla salire,
   si accetta la triade senza quinta, con la fondamentale triplicata. Il 10% delle triadi è incompleto, e quasi
   sempre manca la quinta.
6. **L'accordo finale ha la fondamentale al basso** (97 volte su 100). Nei brani in minore la terza piccarda è
   rara: 5 inni su 41.
7. **Poche note estranee**: 3–4 ogni 100 note nelle voci interne.
   - Soprattutto note di passaggio.
   - Ritardi nei contralti: uno su cinque delle loro note estranee.
   - Qualche nota di volta.
   - Quinte parallele quasi assenti: 0,9 ogni 1000 coppie di voci.
   - Le ottave parallele misurate (5,6 ogni 1000) non le ho controllate una per una. Possono essere raddoppi voluti
     o errori di lettura dei file.

Quello che il carattere *Inno* fa nell'app:
- i punti 1–6 sono nel motore;
- il punto 7 corrisponde ai colori *Leggero* e *Colorito*.

Le voci interne degli inni si muovono un po' di più di quelle dell'app: contralti e tenori saltano oltre la terza
il 6–9% delle volte, nell'app l'1–2%. L'ho lasciato così: per un coro amatoriale le voci interne ferme sono più
facili da cantare.

## Gli accordi degli inni

- **Ritmo armonico.** 0,64 cambi d'accordo per tempo (Bach: 0,82). Per battuta 2 accordi nel 33% dei casi, 3 nel
  31%, 1 nel 23%, 4 nel 12%.
- **Accordi più usati in maggiore.** I 41%, V 17%, IV 9%, V7 6%, vi 5%, ii 4%, ii7 2%.
  Le dominanti secondarie (accordi di settima di dominante su un grado diverso dalla V) sono 2,4 ogni 100 tempi.
- **In minore.** i 28%, III 15%, V 11%, iv 7%, VI 7%, VII 7%. La V maggiore è più frequente della v minore.
- **Fine delle frasi.**
  - In maggiore: autentica 35%, sospesa sulla V 26%, plagale 9%, su IV 6%.
  - In minore si chiude spesso anche sul III (15%) e sul VII (8%).

Quale accordo sotto quale nota della melodia, in maggiore (su ogni tempo):

| Nota della melodia | Accordi più usati |
|---|---|
| 1 (tonica) | I 62%, vi 18%, IV 8% |
| 2 | V 49%, V7 21%, ii 11% |
| 3 | I 76%, vi 6%, iii 4% |
| 4 | IV 35%, ii 21%, V7 21% |
| ♯4 | II (V del V) 36%, ♯iv° 27%, II7 25% |
| 5 | I 51%, V 29%, iii 6% |
| 6 | IV 55%, II 8%, vi 8% |
| 7 (sensibile) | V 49%, V7 15%, iii 7% |

In minore:

| Nota della melodia | Accordi più usati |
|---|---|
| 1 | i 51%, VI 23%, iv 6% |
| 2 | V 46%, iiø7 11%, V7 11% |
| ♭3 | i 57%, III 22%, VI 9% |
| 4 | iv 36%, VII 28%, iv7 8% |
| 5 | III 44%, i 21%, V 12% |
| ♭6 | iv 37%, VI 25%, iv7 14% |
| ♭7 | III 42%, VII 24%, v 21% |

## Bach, per confronto

I corali di Bach sono più mobili e più densi:
- note estranee 10–12 ogni 100 note in ogni voce;
- basso per grado il 64% delle volte;
- primo rivolto 32%;
- settime su un tempo su tre (anche di passaggio);
- la sensibile scende più spesso (505 volte contro 1216 che salgono).

Per un coro amatoriale gli inni sono un modello più vicino.
Con le melodie dei corali, *Inno* porta la posizione stretta dal 47% del *Classico* al 57% (Bach: 69%).
