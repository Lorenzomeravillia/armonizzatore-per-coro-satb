# Armonizzatore SATB

Webapp che armonizza una melodia a quattro voci miste (soprano, contralto, tenore, basso) partendo dalla sequenza di accordi data. Pensata per arrangiare brani popolari per coro misto. Funziona tutta nel browser: nessun server, nessuna installazione.

## Cosa fa

- **Input**
  - ABC con le sigle tra virgolette (`"Am"A2 c2`) e il testo nella riga `w:`
  - MIDI: si sceglie la traccia della melodia; gli accordi si leggono dagli eventi di testo con le sigle, da una traccia di accompagnamento oppure si scrivono a mano
  - MusicXML e `.mxl` (per esempio esportati da MuseScore), con sigle e testo
  - Riga degli accordi modificabile, una battuta tra due barre: `| C | Am | F G | C . G7 . |`
- **Armonizzazione**
  - Due stili: *omoritmico* (tutte le voci cantano il testo con la melodia) e *accordi tenuti* (le altre voci tengono l'accordo su una vocale)
  - Melodia ai soprani, ai contralti o ai tenori; estensioni da coro amatoriale o complete; trasposizione con quella consigliata
  - "Un'altra soluzione" propone una disposizione diversa con gli stessi accordi
- **Output**
  - Partitura a quattro righi (abcjs), voci colorate, testo sotto le note
  - Ascolto con volume e "solo" per ogni sezione; clic su una nota per partire da lì
  - Elenco delle quinte e ottave parallele rimaste e delle note fuori estensione, battuta per battuta
  - Esportazione MIDI, MusicXML e ABC (in uno ZIP)

## Come funziona il motore

Per ogni momento in cui le voci cambiano, `js/harmonize.js` genera tutte le disposizioni dell'accordo che stanno nelle estensioni delle voci libere, sotto (o intorno) alla melodia. Poi sceglie con la programmazione dinamica la sequenza di costo minimo secondo le regole della scrittura a quattro parti:

- fondamentale, terza e settima presenti; niente raddoppio della sensibile né della settima
- la settima scende, la sensibile sale alla tonica
- niente quinte e ottave parallele o per moto contrario, niente quinte e ottave nascoste tra soprano e basso
- moto per grado, note comuni tenute, nessun incrocio o sovrapposizione tra voci
- voci nella loro tessitura comoda; rivolti solo se rendono il basso più cantabile (disattivabile)

Il risultato è una base corretta da rifinire: con melodie molto sincopate conviene aprire il MusicXML in MuseScore e sistemare ritmi e sillabe delle voci interne. Le terzine vengono arrotondate alla semicroma e i ritornelli non sono letti.

## File

| File | Contenuto |
|---|---|
| `index.html` | pagina e stile |
| `js/theory.js` | altezze, grafia delle note, tonalità, sigle degli accordi |
| `js/harmonize.js` | motore di armonizzazione |
| `js/parsers.js` | lettura di ABC, MIDI, MusicXML/MXL e della riga degli accordi |
| `js/exporters.js` | esportazione ABC, MusicXML, MIDI e ZIP |
| `js/synth.js` | sintetizzatore corale con Web Audio |
| `js/app.js` | interfaccia |
| `js/abcjs-basic-min.js` | [abcjs](https://github.com/paulrosen/abcjs) 6.4.4, licenza MIT (`js/abcjs-LICENSE.txt`) |

## Usarla in locale

Basta aprire `index.html` nel browser, oppure servire la cartella:

```bash
python3 -m http.server 8000
# poi http://localhost:8000
```

Fuori da Claude i pulsanti scaricano direttamente i file `.mid`, `.musicxml` e `.abc`.

## Test

Servono solo Node.js 18 o più recente:

```bash
npm test
```

I test leggono l'esempio (Amazing Grace, di pubblico dominio) e un brano pop di prova, li armonizzano in tutti gli stili, controllano le sigle degli accordi e fanno il giro completo MIDI → brano.
