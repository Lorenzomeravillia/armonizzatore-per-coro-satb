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
  - Viste per vedere più musica sullo schermo: 4 righi con il testo a ogni voce, 4 righi con il testo solo alla melodia, 2 righi (partitura ridotta)
  - **Adatta** (scelta iniziale): la dimensione delle note si sceglie perché nello schermo stiano sistemi interi, almeno due, anche nel browser del telefono con le sue barre
  - Battute per sistema secondo quante note e sillabe ci sono: dopo il disegno si controlla che nessun sistema esca dal bordo o abbia le sillabe attaccate, altrimenti si reimpagina
  - Dimensione delle note dal 45 al 150% con i pulsanti − e +, oppure allargando o stringendo due dita sulla partitura
  - Ascolto con volume e "solo" per ogni sezione: si illuminano, con un segno giallo da evidenziatore su nota e sillaba, solo le note che si sentono davvero
  - Pausa e ripresa dallo stesso punto (anche con la barra spaziatrice), ritorno all'inizio; un tocco su una nota fa partire da lì
- **Seguire la musica durante l'ascolto**
  - Si scorre per sistemi interi: quello che suona resta sotto la barra dell'ascolto e sotto si vedono i successivi; la pagina "gira" quando si arriva all'ultimo sistema intero in vista
  - Se si scorre la pagina col dito, con la rotella o con la tastiera, la pagina smette di seguire e l'audio continua dov'era; compare il pulsante "Segui l'ascolto" per tornare alla musica, e il seguire riprende da solo quando il sistema che suona torna in vista
  - Uno scorrimento col dito non è mai preso per un tocco su una nota, nemmeno il tocco che ferma lo scorrimento per inerzia
  - "Segui l'ascolto" si può spegnere; vista, dimensione e questa scelta restano salvate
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
| `manifest.webmanifest`, `icons/` | per aggiungerla alla schermata Home del telefono |

## Sul telefono

Dal browser si può aggiungere alla schermata Home ("Aggiungi a Home" nel menu Condividi su iPhone, "Installa app" su Android): si apre a tutto schermo, senza le barre del browser, e c'è più spazio per la partitura.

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

Le prove nel browser usano Playwright con Chromium:

```bash
node test/phone.js     # telefono 390×674 con tocco: sistemi interi, pizzico, evidenziazione, voci udibili, seguire, scorrimento col dito, tocco su una nota
node test/desktop.js   # computer: barra dell'ascolto, rotella, pausa e ripresa, barra spaziatrice, vista salvata
node test/layout.js    # impaginazione a varie larghezze e dimensioni: niente sillabe attaccate, niente fuori dal bordo
```
