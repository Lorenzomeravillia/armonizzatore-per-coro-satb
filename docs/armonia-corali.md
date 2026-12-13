# Dove stanno gli artifici armonici nei corali

Uno studio di **628 corali a quattro voci** del meta-corpus [Beyond Ba(t)ch](https://doi.org/10.5281/zenodo.17229783)
(licenza CC BY-NC-SA 4.0: i dati non stanno nel repository): 41 salmi di Goudimel (1564), 389 corali di Bach,
102 di Schiørring e 96 di Apel (1832). Serve a decidere dove le idee armoniche dell'app possono entrare da sole
senza suonare «da studente».

## Come è stato misurato

`tools/corali/finali.py` taglia ogni brano in fette (ogni volta che una voce cambia nota) e guarda le note
rispetto al basso. `tools/corali/finali-app.js` fa lo stesso controllo sui finali dell'app, per ogni brano di
prova, colore e variante, ed è tra le prove di `npm test`.

## Cosa fanno i corali

| | Goudimel | Bach | Schiørring | Apel |
|---|---|---|---|---|
| Finale su una triade o una quinta vuota | 41 su 41 | 389 su 389 | 101 su 102 | 96 su 96 |
| Soprano sulla fondamentale nel finale | 41 su 41 | 375 su 389 | 101 su 101 | 95 su 96 |
| Dominante prima del finale | 41 | 344 | 93 | 83 |
| …di cui con la settima | 0 | 220 | 57 | 75 |
| Sesta aggiunta sul IV, e poi V | 1 su 1 | 119 su 124 | 128 su 132 | 72 su 77 |

1. **L'accordo d'arrivo è una triade.** Su 628 finali uno solo ha una nota aggiunta. Mai una sesta, una nona o
   una settima maggiore sull'ultimo accordo.
2. **La sesta aggiunta ha un posto solo**: sulla sottodominante che va alla dominante (il «IV con la sesta»).
   Più di 95 volte su 100 l'accordo dopo è il V.
3. **La settima sta sulla dominante che va alla tonica**: prima del finale 6-8 volte su 10 da Bach in poi.
4. **Gli intervalli stretti nel grave non esistono**: una terza sopra un basso sotto il Do2 in meno di un accordo
   su cento. L'app è già così (`tools/corali/ruvidezza.py` e `ruvidezza-app.js`): è il criterio che pesa di più
   nel modello di Harrison e Pearce (2020), e qui non c'era niente da correggere.

## Cosa è cambiato nell'app

- Un'idea che mette una nota aggiunta sull'ultimo accordo di una frase non entra più da sola (resta tra le
  proposte, per chi la vuole). Prima, dal colore Ricco, 14 strofe su 56 chiudevano con la sesta aggiunta e in
  Leggero 26 con la nona.
- La sesta aggiunta entra da sola solo sul IV che va al V; sulla tonica resta tra le idee audaci.
- La settima di dominante è la prima scelta alla cadenza; la settima minore vale di più sugli accordi che
  salgono di quarta (II7–V).
- Le linee cromatiche (basso walking cromatico, passaggio cromatico) entrano dal colore Ricco, non più da
  Leggero; il cliché cromatico (Lam – Lam(maj7) – Lam7 – Lam6) solo in Audace.
- Sull'accordo d'arrivo di una frase le voci stanno ferme: niente note di passaggio verso la frase dopo.
