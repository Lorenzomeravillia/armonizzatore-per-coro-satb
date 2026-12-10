# Armonizzatore SATB

Webapp che armonizza una melodia a quattro voci miste (soprano, contralto, tenore, basso) partendo dalla sequenza di accordi data. Pensata per arrangiare brani popolari per coro misto, con soluzioni di media difficoltà tecnica e qualche idea armonica interessante. Funziona tutta nel browser: nessun server, nessuna installazione.

## Cosa fa

- **Input**
  - ABC con le sigle tra virgolette (`"Am"A2 c2`) e il testo nella riga `w:`; più righe `w:` sotto la stessa riga di musica sono le strofe
  - MIDI: si sceglie la traccia della melodia; la tonalità scritta nel file si controlla sulle note (un Do maggiore scritto per abitudine lascia il posto a quella delle note, e con la stessa armatura si sceglie tra maggiore e relativa minore, che molti programmi non indicano); gli accordi si leggono dagli eventi di testo con le sigle, da una traccia di accompagnamento oppure si scrivono a mano
  - MusicXML e `.mxl` (per esempio esportati da MuseScore), con sigle e testo (anche più strofe)
  - Riga degli accordi modificabile, una battuta tra due barre: `| C | Am | F G | C . G7 . |`; con i punti una casella per movimento, e se le caselle sono più dei movimenti una per croma (`| C . . F . . G7 . |` in 4/4). Senza punti ogni accordo comincia su un movimento (nei tempi irregolari su un gruppo) e i primi durano di più, come si legge di solito: `| Dm Em G |` in 4/4 è 2 + 1 + 1 movimenti; con più accordi che movimenti si va sulle crome
  - Tempi anche irregolari, scritti per gruppi (`M:2+2+3/8`), e chiave di violino, di violino ottava sotto (`clef=treble-8`, note scritte un'ottava sopra il suono, come le disegna abcjs) o di basso
  - Oppure si scrive la melodia con l'**editor** (sotto)
- **Editor della melodia** ("✎ Editor della melodia" in alto; nella sezione Melodia "Melodia nuova" per un foglio vuoto, "Correggi questa" per la melodia della pagina e "Testo sillabato" per scrivere subito il testo)
  - **Foglio nuovo**: titolo, chiave (violino, che è quella proposta, violino ottava sotto per i tenori, basso), tempo (4/4 proposto; 3/4, 7/8 e 5/4 a portata di dito; nell'elenco anche 2/4, 6/8 e gli irregolari della musica popolare dell'Est: 5/8, 7/8, 8/8, 9/8, 10/8, 11/8, 13/8 con i loro raggruppamenti, per esempio 7/8 come 2+2+3, 3+2+2 o 2+3+2), tonalità, levare, metronomo
  - Pensato per il telefono, come uno schizzo: le note si scrivono una dopo l'altra e le battute si mettono da sole secondo il tempo; non bisogna far tornare i conti di ogni battuta, la nota che supera la stanghetta si divide con una legatura
  - **Legatura**: lega la nota scelta a quella dopo, se è uguale, o toglie la legatura. Su una nota sola disegnata in due pezzi legati (passa la stanghetta, o un gruppo nei tempi in ottavi) è già premuta: un tocco la divide in due note uguali, ognuna con la sua durata, e poi se ne cambia una sola (per esempio ▼ sulla seconda). Gli accordi dentro la nota vanno sul pezzo giusto; nel testo entra un `_`, così la sillaba continua sulla seconda nota e quelle dopo restano dove sono (legando due note il `_` si toglie). Annulla rimette la nota intera
  - Si tocca il rigo all'altezza voluta e la si sente; trascinando il dito la nota sale o scende e suona a ogni gradino. Poi si tocca la durata (𝅝 𝅗𝅥 ♩ ♪ 𝅘𝅥𝅯) e la nota entra; ✓ la mette con l'ultima durata usata
  - Appena inserita, un tocco su un'altra durata o sul punto la cambia; ▲▼ la spostano di un grado, ♭ ♮ ♯ cambiano l'alterazione, ⌫ la cancella, la pausa entra subito
  - Un tocco su una nota della partitura la seleziona: le note nuove vanno dopo di lei, e "Sostituisci con…" ne cambia l'altezza
  - **Più note insieme**: si tiene premuta una nota della partitura (trascinando senza staccare il dito si prende tutto il tratto fino al dito; vicino al bordo la partitura scorre) oppure si tocca **Seleziona**; poi ogni tocco su una nota la aggiunge o la toglie. Le note scelte hanno una fascia colorata e la riga di stato dice quante sono e in che battute. Si tocca il rigo con la nuova altezza (la si sente) e ✓ o "Sostituisci N note con…" la mette a tutte, ognuna con la sua durata; le pause scelte restano pause (se si scelgono solo pause diventano note) e le legature che non uniscono più due note uguali si tolgono. Con le note scelte, ▲▼ e ♭♮♯ le spostano tutte, le durate e il punto le cambiano tutte, la pausa le fa diventare pause, ⌫ le cancella. **Fine**, Indietro su Android o Esc escono; Annulla rimette com'era. Al computer anche Maiusc+clic (tratto), Ctrl/Cmd+clic (una nota in più o in meno) e Maiusc+←/→
  - **8ª↓ / 8ª↑** nella riga di stato spostano di un'ottava la nota scelta o tutte le note scelte (al computer Ctrl/Cmd+↓/↑), senza toccare durate, accordi e testo
  - Se l'ultima battuta non è piena, l'editor lo dice e propone di allungare l'ultima nota o di aggiungere una pausa
  - **Accordi**: anche più di uno per battuta. Una striscia mostra la battuta divisa in crome (con i movimenti numerati e la nota che suona sotto ogni casella): si tocca il punto, poi la sigla tra quelle della tonalità (I, ii, iii, IV, V, V7, vi, dominanti secondarie, prestiti) o una scritta a mano. Un accordo può cominciare anche a metà di una nota lunga: la nota resta intera e la sigla sta nel suo punto, sopra una voce di pause invisibili (in ABC `"C"c8 & x4 "G7"x2 "F"x2`). Si sente l'accordo e si passa da soli alla battuta dopo, al movimento dopo o si resta lì
  - **Testo sillabato**, come in Harmony Assistant: si scrive o si incolla il testo diviso in sillabe, una casella per strofa, e ogni nota prende la sua sillaba in ordine (le pause e la seconda di due note legate no). Il trattino separa le sillabe di una parola (`A-ma-zing`); il trattino basso tra due sillabe le mette sulla stessa nota (`che_il`, `se_un`, `e_a_un`), scritte con il segno di sinalefe (che‿il) in partitura, MusicXML, MIDI e ABC; un `_` staccato (`grace_ how`, o da solo) tiene la sillaba anche sulla nota seguente; `*` lascia una nota senza sillaba. Sopra ogni casella il conto: "una per nota", quante sillabe mancano o quante avanzano e da quale cominciano. Mentre si scrive la partitura dell'editor resta all'inizio; "Armonizza" nel foglio del testo torna subito alla pagina. Il pulsante "Testo sillabato" della sezione Melodia apre l'editor direttamente qui, anche per una melodia caricata da MIDI o MusicXML
  - **Dividi in sillabe** (italiano): si incolla il testo scritto normalmente e un tocco lo divide in sillabe con le regole della lingua (doppie, gruppi di consonanti, s impura, gn, gl, sc, qu, dittonghi e iati, apostrofi: `l'a-mo-re`, `del-l'uo-mo`). Con "Unisci le vocali tra le parole" la vocale in fondo a una parola e quella all'inizio della seguente vanno sulla stessa nota (sinalefe: `gli_ul-ti-mi`, `che_il`, anche con l'h muta: `io_ho`), mai oltre la punteggiatura o l'a capo; togliendo la spunta subito dopo, la divisione si rifà senza. In fondo alla frase *mio, via, Dio, sia* vanno su due note (`mi-o`), dentro la frase su una; poche parole note hanno lo iato (`pa-u-ra`, `fan-ta-si-a`, `ad-di-o`). Le parole che hanno già un trattino, un `_` o un `*` restano come sono, così si può ridividere un testo corretto a metà; Annulla toglie la divisione. È un primo passaggio: i casi dubbi si sistemano a mano, aiutati dal conto delle sillabe
  - **Tasti − e _**: sopra il testo (e nella barra del testo sotto la partitura) due tasti scrivono il trattino e il trattino basso con un tocco, dove c'è il cursore, senza chiudere la tastiera del telefono. Nella barra, con la sillaba appena aperta, il segno va in fondo: `fon` → `fon-` e si passa alla nota dopo
  - Le stesse regole valgono nelle righe `w:` dell'ABC scritto a mano (`~` unisce come `_`); dal MusicXML le sillabe unite con `<elision>` diventano una sola; la voce che canta («Parole») pronuncia tutte e due le parole sulla stessa nota
  - **Impostazioni**: titolo, chiave, tonalità, tempo, levare, "la battuta 1 comincia da questa nota", trasposizione di mezzo tono, inserimento rapido (la nota entra quando si alza il dito)
  - Nei tempi in ottavi le crome si uniscono per gruppi e una nota non scavalca un gruppo (si scrive legata)
  - Ascolto con gli accordi, annulla e ripeti; la bozza resta salvata nel browser
  - Nel foglio degli accordi il pulsante ▶ resta sempre in alto: suona melodia e accordi dalla battuta scelta; ⏸ mette in pausa e porta il foglio alla battuta in cui ci si è fermati, per correggere l'accordo e riascoltare da lì
  - "Armonizza" scrive la melodia in ABC nella pagina e la armonizza; aprendo l'editor si riprende la melodia della pagina, nella tonalità in cui è trasportata (note, accordi e accordi proposti), e "Armonizza" la lascia nella nuova tonalità
  - Al computer: frecce ↑↓ per l'altezza e ←→ per spostarsi, lettere `a`–`g` per la nota, `3`–`7` per la durata (da semicroma a semibreve), `.` punto, `0` pausa, `+` `-` `=` alterazioni, Invio per confermare, Backspace per cancellare, spazio per ascoltare, Ctrl+Z / Ctrl+Shift+Z
  - Non scrive terzine, biscrome o semicrome puntate, e solo una voce
- **Strofe**
  - Da 1 a 6 strofe: la melodia si ripete una volta per strofa, ciascuna con il suo testo (se il testo ha meno strofe, si ripete la prima)
  - Per ogni strofa si scelgono il **colore** armonico, la voce che ha la **melodia** (soprani, contralti o tenori, che la cantano un'ottava sotto) e lo **stile**: *insieme* (omoritmico: tutte le voci cantano il testo con la melodia) o *accordi tenuti* (le altre voci tengono l'accordo su una vocale)
  - Un brano nuovo parte con tutte le strofe *Semplice*: gli accordi scritti, senza idee armoniche
  - "Proponi un piano per le strofe": prima strofa colorita ai soprani, strofe centrali alternate tra melodia ai tenori e accordi tenuti, ultima strofa ricca
  - **Melodia nell'estensione di chi la canta**: per ogni strofa la melodia si sposta da sola di un'ottava se serve (ai tenori di solito un'ottava sotto), e il riquadro sotto le strofe lo dice. Se l'ottava non basta (tipico con la melodia ai contralti), il programma propone la trasposizione più piccola che fa entrare la melodia in tutte le strofe, con una tonalità sola per tutto il brano; a parità di semitoni sceglie la tonalità con meno alterazioni. Un tocco su "Trasporta in…" la applica. Se nessuna tonalità basta ma con le estensioni complete la melodia entra, propone quelle; la melodia non viene mai cambiata nota per nota. Un pallino sulla scheda Strofe segnala che c'è una proposta o qualcosa da controllare
  - Se nessuna tonalità basta, il riquadro dice perché: da quale a quale nota va la melodia e quanto è larga l'estensione di chi la canta (con i nomi delle note nella tonalità del brano). Propone **«Allarga l'estensione dei …»** (per una melodia giusta cantata da un solista che ci arriva: l'avviso sparisce e le altre voci non cambiano)
  - **Note forse nell'ottava sbagliata**: nelle melodie cantate i salti di più di un'ottava sono rarissimi, e di solito sono una nota o un tratto scritti un'ottava sopra o sotto (succede spesso con un MIDI ricavato da una registrazione). `octaveSuspects` in `js/arrange.js` cerca, nota per nota, lo spostamento di un'ottava (o due) che toglie quei salti spostando meno musica possibile, con la linea più cantabile e vicino al registro del brano; si segnalano solo i tratti che servono davvero. Il riquadro e il controllo della scrittura li elencano, e **«Nell'editor: N note forse troppo acute/gravi»** apre l'editor con quelle note già scelte: si ascoltano e si spostano con 8ª↓/8ª↑
  - Ogni avviso del controllo della scrittura che riguarda la melodia fuori estensione o un salto sospetto ha **«Cosa fare ›»**, che apre il riquadro con la spiegazione e i pulsanti
- **Colore armonico**, per strofa, in sei gradi (`LV` in `js/arrange.js`: fino a quale livello di idea, quante ogni quante battute, quanti abbellimenti nelle voci)
  - *Semplice* (predefinito): gli accordi come sono scritti, nessuna idea armonica e nessuna alternativa proposta
  - *Leggero*: al più un tocco di colore ogni otto battute (seste, none e settime aggiunte, quarta e sesta e ritardi 4–3 alle cadenze, II al posto del IV, pedale di tonica, terza piccarda nei brani in minore) e al più una linea (passaggio cromatico in una voce, basso walking, basso walking cromatico); la voce vicina alla melodia a terze parallele, note di passaggio nel basso
  - *Colorito*: gli stessi tocchi, fino a due ogni quattro battute, e una linea ogni quattro battute
  - *Ricco*: in più un'idea armonica ogni quattro battute (dominanti secondarie, II–V alla cadenza, sottodominante minore, diminuite di passaggio, linee cromatiche sull'accordo, cadenza d'inganno, pedale di dominante) e ritardi e note di passaggio nelle voci interne
  - *Molto ricco*: due idee armoniche, due tocchi di colore e due linee ogni quattro battute
  - *Audace*: anche ♭VI–♭VII, sostituzione di tritono e tonicizzazioni (II–V verso un altro grado), ritardi in ogni battuta e cromatismi nelle voci
  - Ogni colore propone solo le idee del suo livello: in *Semplice* nessuna, in *Leggero* e *Colorito* solo i tocchi di colore e le linee, le idee audaci solo in *Audace*
  - **Linee**, da *Leggero* in su: non cambiano gli accordi ma muovono una voce verso l'accordo dopo
    - *Passaggio cromatico*: una voce interna (o il basso) che va di un tono passa per il semitono in mezzo, fuori tonalità, nell'ultima parte dell'accordo (es. contralti Mi – Mi♭ – Re)
    - *Basso walking*: nell'ultima battuta prima di un cambio d'accordo il basso cammina a semiminime, con note dell'accordo sui tempi forti e note di passaggio per grado, e arriva per grado al basso dell'accordo dopo (es. Do – Sol – Fa♯ → Sol)
    - *Basso walking cromatico*: lo stesso, con almeno una nota cromatica di passaggio (es. Sol – Si – Do♯ → Re): così walking e cromatismo stanno nella stessa battuta. Le due varianti sono due idee diverse sullo stesso punto, se ne sceglie una
    - Il walking si propone solo nei tempi semplici con almeno quattro movimenti per battuta e mai quando la melodia è al basso. Se con le voci della disposizione la linea non ci sta (quinte o ottave parallele, semitoni contro la melodia, estensione) resta tutto com'era e la riga dell'idea lo dice; quando ci sta, la riga scrive le note della linea
  - Le idee si propongono solo dove la melodia le permette (la nota della melodia deve stare nell'accordo nuovo o esserne una tensione possibile)
  - Le impostazioni salvate con i quattro colori di prima (Semplice, Colorito, Ricco, Audace) si leggono con lo stesso nome
- **Idee armoniche**
  - Elenco di tutte le idee possibili, strofa per strofa, con battuta, nome e accordi prima → dopo; ▶ fa sentire quel punto
  - Si spunta un'idea per usarla e si toglie la spunta per tornare all'accordo scritto; le scelte restano anche con "Un'altra soluzione", che cambia disposizione e idee proposte
  - Un'idea tolta non viene rimpiazzata: resta al suo posto come segnaposto (occupa la sua battuta e il suo turno nel conto delle idee) e non si usa, così le altre non cambiano. "Togli tutte" lascia gli accordi scritti; "Torna alle scelte automatiche" annulla le scelte a mano
  - Spuntare un'alternativa può invece farne uscire un'altra che cade sulle stesse note (due idee non si sovrappongono)
- **Difficoltà delle parti**
  - *Facile*: salti piccoli, niente note cromatiche raggiunte per salto, tensioni sempre preparate, pochi abbellimenti
  - *Media*: salti di quarta e quinta normali, cromatismi per grado o per terza
  - *Impegnativa*: salti più ampi, più abbellimenti e cromatismi nelle voci interne
  - Sotto la partitura, la stima della difficoltà di ogni voce (salti, cromatismi, estensione)
- **Armonizzazione**
  - Estensioni da coro amatoriale o complete; trasposizione con quella consigliata
- **Meno voci: una seconda (o terza) voce sopra o sotto la melodia**
  - Nella scheda *Coro*, sotto «Voci che cantano», si tolgono le voci che non servono e si sceglie l'estensione di ogni voce («da» – «a»). «Solo una seconda voce (bassi)» lascia la melodia e i bassi con un'estensione da basso-baritono (Fa2–Fa4), da cambiare con la propria; «Coro a 4 voci» riaccende tutto, «Estensioni standard» torna a quelle del coro
  - La voce della melodia canta sempre nelle strofe in cui ha la melodia; le altre voci spente tacciono e spariscono da partitura, mixer, pulsante delle voci, basi ed esportazioni (ABC, MusicXML, MIDI)
  - Pensato per cantare con l'accompagnamento: ogni nota deve far sentire l'accordo, quindi la voce prende la terza e la settima o la nota di colore (quarta sospesa, nona, sesta), quasi mai la fondamentale e la quinta (le suona lo strumento); le note di passaggio solo dove il colore della strofa le prevede
  - Per ogni strofa, nella scheda *Strofe*, «Armonia: sotto la melodia / sopra la melodia»: la voce resta sempre da quella parte, anche rispetto alle note di passaggio della melodia; se l'estensione non basta, prima l'unisono e solo alla fine l'incrocio, e le indicazioni sotto la partitura lo dicono. L'estensione scelta non si supera mai
  - Niente basso walking né passaggi cromatici e niente ritardi: sono pensati per il coro a quattro voci
  - "Un'altra soluzione" propone una disposizione diversa con gli stessi accordi
  - Le modifiche (melodia, accordi, colori, idee) si applicano da sole poco dopo; il pulsante **Aggiorna** ↻, sempre in vista nella barra dell'ascolto e in cima al pannello delle schede, le applica subito ed è acceso finché ce n'è una in attesa
- **La pagina**
  - In cima la riga del brano: il titolo, lo stato (non ancora nell'archivio, modifiche non salvate, salvata quando e da chi) e i pulsanti **Salva**, **Salva con nome**, **Apri** ed **Esporta…**; sotto la barra dell'ascolto e il riepilogo (tonalità, tempo, battute, strofe e voce della melodia) con l'esito della scrittura
  - Ogni cambio si applica da solo, senza un pulsante da premere; Ctrl+Invio rifà subito l'armonizzazione mentre si scrive
  - Nel riepilogo la tonalità e le strofe si toccano per aprire la scheda che le cambia; l'esito ("✓ Scrittura corretta" oppure "⚠ N punti da controllare", "Senza accordi") porta all'elenco del controllo della scrittura
  - Al primo avvio, con l'esempio, un riquadro raccoglie i modi per cominciare: scrivere la melodia nell'editor, caricare un file, incollare l'ABC, aprire dall'archivio; ✕ lo nasconde
  - **Esporta…** apre una finestra con tutto in uno ZIP oppure MusicXML, MIDI o ABC da soli, e i pulsanti per copiare il testo ABC o MusicXML
  - Le idee armoniche stanno in righe compatte e si richiudono (aperte al computer, chiuse sul telefono)
- **Schede**
  - Cinque schede nell'ordine in cui si usano: *Melodia* (editor, ABC o file), *Accordi* (riga degli accordi), *Strofe* (numero di strofe, colore, voce e stile di ciascuna), *Coro* (tonalità, difficoltà, estensioni, rivolti, voci che cantano), *Mixer* (volume e timbro delle voci, basi per provare a casa)
  - Al computer le schede restano ferme accanto alla partitura mentre si scorre
  - Sul telefono e sul tablet in verticale le schede sono una barra in fondo allo schermo, sempre in vista; una scheda si apre come pannello sopra la barra e la partitura resta sopra il pannello. Aprendo dall'inizio della pagina il riepilogo sale sopra il pannello, così ogni scelta si vede subito; in alto nel pannello ci sono "Ascolta" e "Chiudi" (lo chiudono anche un altro tocco sulla scheda, Esc, la maniglia trascinata in giù e, su Android, il tasto o il gesto Indietro). Scrivendo l'ABC o gli accordi il pannello prende tutto lo spazio sopra la tastiera
  - Sul telefono la vista e la dimensione delle note si aprono dal pulsante "Vista", che dice quella in uso
  - Un pallino su "Accordi" segnala un avviso nella riga degli accordi, uno su "Strofe" una proposta di tonalità (anche per i lettori di schermo); l'ultima scheda aperta resta salvata
- **Archivio condiviso** (Supabase, progetto Lorenzo Hub, schema `satb`)
  - In cima alla pagina: il titolo del brano, se è nell'archivio, salvato o con modifiche non salvate, e i pulsanti **Salva**, **Salva con nome** e **Apri**; Salva è in evidenza quando un brano dell'archivio ha modifiche che gli altri non vedono ancora
  - **Salva con nome** la mette nell'archivio con un nome e, se lo si vuole, il nome di chi la salva (resta ricordato nel browser). Se il nome è già usato lo dice, ma la aggiunge senza sostituire l'altra
  - **Salva** aggiorna quella aperta (Ctrl+S al computer, Ctrl+Maiusc+S per Salva con nome); se non è ancora nell'archivio chiede il nome. Se qualcun altro l'ha salvata dopo che l'hai aperta, non scrive sopra: dice chi e quando, e propone Salva con nome o Sovrascrivi
  - **Apri** mostra tutte le armonizzazioni dell'archivio, le più recenti prima, con tonalità, chi l'ha salvata e quando, e una ricerca per titolo o nome. Se nella pagina c'è qualcosa che andrebbe perso chiede prima conferma
  - Si salva quello che serve per rifarla uguale (melodia, accordi, strofe, colore, idee scelte a mano, trasposizione, estensioni, difficoltà, la soluzione scelta, il tempo) e anche il risultato a quattro voci in ABC; la vista (zoom, righi) resta di chi guarda
  - Una melodia nuova (foglio nuovo dell'editor, esempio ricaricato, file caricato) non è più quella aperta: Salva chiede un nome, così non si scrive sopra un altro brano per sbaglio
  - Chi usa il sito vede, salva e modifica tutte le armonizzazioni, senza accesso con password; dal sito non si cancella nulla. Ogni salvataggio sopra un'armonizzazione archivia la versione di prima (`satb.armonizzazioni_versioni`), che si recupera dalla dashboard di Supabase
  - Dentro claude.ai la pagina non può collegarsi ad altri siti: l'archivio funziona dalla versione web
- **Output**
  - Partitura a quattro righi (abcjs), voci colorate, testo sotto le note
  - Numeri di battuta piccoli, in grigio, all'inizio di ogni sistema, per ritrovarsi durante le prove; la battuta in levare è la 0, come nelle indicazioni "batt. N"
  - Tenori in chiave di violino ottava sotto, scritti un'ottava sopra il suono (dentro il pentagramma, non sotto con i tagli)
  - Viste per vedere più musica sullo schermo: 4 righi con il testo a ogni voce, 4 righi con il testo solo alla melodia, 2 righi (partitura ridotta)
  - **Adatta** (scelta iniziale): la dimensione delle note si sceglie perché nello schermo stiano sistemi interi, almeno due, anche nel browser del telefono con le sue barre
  - Battute per sistema secondo quante note e sillabe ci sono: dopo il disegno si controlla che nessun sistema esca dal bordo o abbia le sillabe attaccate, altrimenti si reimpagina
  - Dimensione delle note dal 45 al 150% con i pulsanti − e +, oppure allargando o stringendo due dita sulla partitura
  - Ascolto con volume e "solo" per ogni sezione: si illuminano, con un segno giallo da evidenziatore su nota e sillaba, solo le note che si sentono davvero. Sul telefono la barra dell'ascolto sta in una riga e le sezioni si aprono dal pulsante S C T B, che mostra quali si sentono (barrate quelle spente, in giallo quella in solo)
  - Pausa e ripresa dallo stesso punto (anche con la barra spaziatrice), ritorno all'inizio; un tocco su una nota fa partire da lì
  - **Testo dalla partitura**: un tocco su una sillaba della melodia (in qualunque strofa) apre in fondo una barra con la sillaba da correggere e un riquadro sulla nota. Invio, spazio o › passano alla nota dopo (uno spazio su una sillaba scelta la lascia com'è), ‹ torna indietro, il trattino in fondo (`fon-`) dice che la parola continua e passa da solo alla nota dopo; valgono le regole del testo sillabato (`che_il` su una nota, vuota: nessuna sillaba, più sillabe incollate vanno sulle note seguenti). La sillaba cambia nella riga `w:` della melodia della pagina, il resto del testo resta com'è: l'editor e la casella del testo la ritrovano. Accordi, strofe, scelte e trasposizione restano; una melodia da MIDI o MusicXML diventa ABC, come tornando dall'editor. Sul telefono la barra sta sopra la tastiera, e Indietro la chiude. Le sillabe delle voci che tengono l'accordo ("Uh") non si aprono: il tocco fa partire l'ascolto come sulle note
  - Audio solido anche sul telefono e nelle app (schermata Home, app che aprono la pagina): le quattro voci non si generano mentre suonano, si calcolano prima, a pezzi e senza bloccare la pagina, appena l'armonizzazione cambia; il brano suona poi come un file audio WAV nel lettore audio del browser, che su iPhone suona anche con l'interruttore del silenzioso, non gracchia sui telefoni lenti e riprende dopo un'altra app. Mute e solo rimescolano le voci già pronte. Se il telefono ferma l'audio (telefonata, un'altra app) la pagina si mette in pausa in quel punto; Play dallo schermo di blocco o dalle cuffie riparte da lì
- **Mixer** (scheda *Mixer*)
  - Un cursore di volume per voce, da 0 a 150%: vale subito anche mentre si ascolta
  - Un timbro per voce: *Voce* (il coro "uh", come prima), *Organo*, *Flauto*, *Clarinetto*, *Archi*, *Pianoforte*. Non imitano gli strumenti veri: servono a distinguere le voci a orecchio, per chi impara la parte. "Un timbro diverso per voce" mette flauto ai soprani, clarinetto ai contralti, archi ai tenori e organo ai bassi; "Come all'inizio" rimette tutto a voce e 100%. Cambiando il timbro di una voce si ricalcola solo quella, e se si sta ascoltando si riprende dallo stesso punto
  - **Parole**: il settimo timbro canta il testo scritto sotto le note, in italiano o in inglese ("Tutte cantano le parole" lo mette a tutte le voci). La lingua si riconosce dal testo, oppure si sceglie in "Lingua del testo". È una voce sintetica a formanti, un po' robotica: serve a sentire quale sillaba va su quale nota, non a sembrare un coro vero
    - Pronuncia: l'italiano segue le regole dell'ortografia (c e g dolci, gn, gli, sc, qu, s sonora tra vocali, z, doppie); l'inglese le regole di lettura del Naval Research Laboratory (Elovitz e altri, 1976) più un elenco di circa 350 parole frequenti scritte a mano (le parole irregolari possono uscire storte)
    - Come canta un coro: le consonanti iniziali partono un attimo prima della nota, così la vocale cade sul tempo; le consonanti finali vanno in fondo alla nota; nei melismi la vocale resta; i dittonghi chiudono alla fine della nota; vibrato sulle note lunghe
    - Negli accordi tenuti le voci che accompagnano cantano la vocale scelta (Uh, Oh, Ah, Mm a bocca chiusa); le note senza testo cantano "u"
    - Funziona anche nelle basi: con "Parole" la propria voce canta il testo, utile in *Impara la parte*
  - Volumi, timbri e lingua sono di chi ascolta, come la vista: restano salvati nel browser e non vanno nell'archivio
  - **Basi per provare a casa**: un MP3 per ogni voce e per ogni tipo scelto, con il volume e il timbro del mixer
    - *1 · Impara la parte*: la propria voce al 100%, le altre piano (15%, oppure 10, 20 o 25%): si sente l'armonia senza confondersi
    - *2 · Prova con la guida*: le altre voci al 100%, la propria al 10% come aiuto
    - *3 · Prova senza guida*: le altre voci al 100%, la propria non c'è
    - Si scelgono i tipi e le voci (le voci senza note si saltano); con tutto scelto sono 12 file. Prima della musica una battuta di metronomo (clic di legno, accentato il primo tempo; con il levare anche i tempi che mancano), che si può togliere
    - MP3 a 64 kbit/s, mono, 16 kHz: il suono del sintetizzatore è già a 16 kHz, e a 128 kbit/s il file pesa il doppio senza suonare meglio. Un brano di un minuto e mezzo fa circa 0,7 MB, comodo da mandare su WhatsApp. Nel file ci sono titolo, voce e brano (ID3), e il nome dice tutto: `Amazing Grace - Contralti - 1 Impara la parte.mp3`
    - La codifica (LAME, nella libreria lamejs) gira in worker in parallelo senza bloccare la pagina (12 basi di Amazing Grace in circa 10 secondi al computer); dove i worker non ci sono (pagina aperta come file) si fa nella pagina, a pezzi. Si può annullare
    - Ogni base si ascolta lì; sul telefono "Condividi tutte" o "Condividi" aprono la condivisione del sistema (WhatsApp, posta...), altrimenti "Scarica tutte (ZIP)" o "Scarica". Se il brano cambia dopo averle create, restano lì ma la pagina dice che sono della versione di prima
- **Seguire la musica durante l'ascolto**
  - Si scorre per sistemi interi: quello che suona resta sotto la barra dell'ascolto e sotto si vedono i successivi; la pagina "gira" quando si arriva all'ultimo sistema intero in vista
  - Se si scorre la pagina col dito, con la rotella o con la tastiera, la pagina smette di seguire e l'audio continua dov'era; compare il pulsante "Segui l'ascolto" per tornare alla musica, e il seguire riprende da solo quando il sistema che suona torna in vista
  - Uno scorrimento col dito non è mai preso per un tocco su una nota, nemmeno il tocco che ferma lo scorrimento per inerzia
  - "Segui l'ascolto" si può spegnere; vista, dimensione e questa scelta restano salvate
  - Elenco delle quinte e ottave parallele rimaste e delle note fuori estensione, battuta per battuta
  - Le barre delle estensioni (sotto la partitura) restano dentro il loro riquadro anche con una melodia molto acuta o molto grave: la scala si allarga di ottava in ottava e la nota più acuta si legge sempre
  - Esportazione dalla finestra **Esporta…**: tutto in uno ZIP, oppure MusicXML, MIDI o ABC da soli

## Come funziona il motore

Per ogni momento in cui le voci cambiano, `js/harmonize.js` genera tutte le disposizioni dell'accordo che stanno nelle estensioni delle voci libere, sotto (o intorno) alla melodia. Poi sceglie con la programmazione dinamica la sequenza di costo minimo secondo le regole della scrittura a quattro parti:

- fondamentale, terza e settima presenti; niente raddoppio della sensibile né della settima
- la settima scende, la sensibile sale alla tonica
- niente quinte e ottave parallele o per moto contrario, niente quinte e ottave nascoste tra soprano e basso
- moto per grado, note comuni tenute, nessun incrocio o sovrapposizione tra voci
- voci nella loro tessitura comoda; rivolti solo se rendono il basso più cantabile (disattivabile)
- la terza di una dominante secondaria sale di semitono; con il colore, la voce vicina alla melodia va volentieri a terze parallele
- la difficoltà scelta pesa salti, cromatismi raggiunti per salto e tensioni non preparate

Con meno voci (una o due oltre la melodia) cambiano le regole: nessuna voce fa il basso, le voci stanno tutte sotto o tutte sopra la melodia (secondo la strofa) e i costi premiano il colore dell'accordo invece della completezza a quattro parti: terza o nota sospesa prima di tutto, poi settima o sesta e le note scritte nella sigla, la fondamentale e la quinta pesano, niente unisoni né raddoppi della melodia, la voce vicina alla melodia a distanza comoda (meglio a terze o seste parallele). Restano le regole di condotta: settima che scende, sensibile che sale, niente quinte e ottave parallele.

Prima, `js/arrange.js` ripete la melodia per ogni strofa, cerca le idee armoniche possibili battuta per battuta, controlla che stiano con la melodia e ne sceglie alcune secondo il colore della strofa (al massimo una per cadenza, poche ogni quattro battute, senza ripetere sempre la stessa). Le linee scelte (passaggio cromatico, basso walking) viaggiano a parte, come intervalli di tempo da riempire: la programmazione dinamica preferisce le disposizioni in cui una voce va di un tono con il semitono in mezzo libero; poi `walkLine` cerca, nota per nota, il basso walking più cantabile (salti piccoli, note estranee preparate e risolte per grado, nessuna quinta o ottava parallela, niente semitoni contro la melodia) e il passaggio cromatico si scrive nella voce che lo regge meglio, con il nome giusto della nota (Fa♯ salendo verso Sol, Mi♭ scendendo verso Re). Dopo, si aggiungono gli abbellimenti: ritardi 4–3 e 9–8, note di passaggio diatoniche e cromatiche (da soli, in *Audace*), uno per volta e solo se non creano quinte o ottave parallele; se una linea crea parallele con un abbellimento, si toglie tutta la linea.

Il risultato è una base corretta da rifinire: con melodie molto sincopate conviene aprire il MusicXML in MuseScore e sistemare ritmi e sillabe delle voci interne. Le terzine vengono arrotondate alla semicroma e i ritornelli non sono letti.

## File

| File | Contenuto |
|---|---|
| `index.html` | pagina e stile |
| `js/theory.js` | altezze, grafia delle note, tonalità, sigle degli accordi |
| `js/harmonize.js` | motore di armonizzazione |
| `js/parsers.js` | lettura di ABC, MIDI, MusicXML/MXL e della riga degli accordi |
| `js/arrange.js` | strofe (con l'ottava della melodia e la proposta di tonalità), idee armoniche, stima della difficoltà |
| `js/sketch.js` | modello dell'editor: note in fila, battute automatiche, ABC |
| `js/editor.js` | editor della melodia (rigo a tocco, durate, accordi, testo) |
| `js/exporters.js` | esportazione ABC, MusicXML, MIDI e ZIP |
| `js/synth.js` | sintetizzatore corale: voci "uh" calcolate in JavaScript (due denti di sega, vibrato, formanti, riverbero), timbri del mixer (tabelle d'onda), mixer e ascolto come file WAV nel lettore audio del browser, miscele delle basi |
| `js/sing.js` | il canto con le parole: dal testo ai suoni (italiano e inglese), i tempi di consonanti e vocali, una voce a formanti (sorgente glottale, cinque formanti in cascata, rumore filtrato per s, f, sc, scoppi per p, t, k) con il livello tarato su quello del timbro *Voce* |
| `js/mp3.js`, `js/mp3worker.js` | codifica MP3 delle basi, nei worker o nella pagina, con l'etichetta ID3 |
| `js/lame.min.js` | [lamejs](https://github.com/zhuker/lamejs) 1.2.1, codificatore MP3 derivato da LAME, licenza LGPL-3.0 (`js/lame-LICENSE.txt`), incluso senza modifiche |
| `js/cloud.js` | archivio condiviso: elenco, apertura, salva e salva con nome sull'API REST di Supabase (senza librerie) |
| `js/app.js` | interfaccia |
| `js/abcjs-basic-min.js` | [abcjs](https://github.com/paulrosen/abcjs) 6.4.4, licenza MIT (`js/abcjs-LICENSE.txt`) |
| `manifest.webmanifest`, `icons/` | per aggiungerla alla schermata Home del telefono |

## Sul telefono

Dal browser si può aggiungere alla schermata Home ("Aggiungi a Home" nel menu Condividi su iPhone, "Installa app" su Android): si apre a tutto schermo, senza le barre del browser, e c'è più spazio per la partitura.

- La barra dell'ascolto occupa una riga sola (58 px invece di 102), così con "Adatta" le note sono più grandi
- Durante l'ascolto lo schermo resta acceso, dove il browser lo permette (Chrome, Safari dalla versione 16.4); in pausa torna a spegnersi come sempre
- Su Android il tasto o il gesto Indietro chiude il pannello delle schede e l'editor (prima un foglio aperto dentro l'editor) invece di uscire dalla pagina
- Il pannello si chiude anche trascinandolo in giù dalla maniglia in alto; un trascinamento breve lo lascia aperto
- Con il telefono in orizzontale intestazione, barra dell'ascolto e schede si stringono per lasciare spazio alla musica
- I campi hanno il testo ad almeno 16 px, così l'iPhone non ingrandisce la pagina quando li si tocca; il doppio tocco non ingrandisce e un tocco lungo sulla partitura o sulle barre non seleziona il testo

## Usarla in locale

Basta aprire `index.html` nel browser, oppure servire la cartella:

```bash
python3 -m http.server 8000
# poi http://localhost:8000
```

Fuori da Claude la finestra Esporta… scarica anche i singoli file `.mid`, `.musicxml` e `.abc`.

## Test

Servono solo Node.js 18 o più recente:

```bash
npm test
```

I test leggono l'esempio (Amazing Grace, di pubblico dominio) e un brano pop di prova, li armonizzano in tutti gli stili, controllano le sigle degli accordi e fanno il giro completo MIDI → brano. `test/run3.js` prova quattro brani con tre strofe in ogni difficoltà e nei sei colori: nessuna quinta o ottava parallela (abbellimenti compresi), esportazioni valide, nessuna idea né alternativa in *Semplice*, solo idee del livello del colore, idee scelte o tolte a mano rispettate, e togliendo le idee una per una (in ogni colore e con altre soluzioni) non ne entra mai una nuova. La melodia non si scrive mai diversa per colpa degli accordi: nella partitura, nel MusicXML (sigle con `<offset>`) e nell'editor un accordo che cambia a metà di una nota non la divide. `test/run5.js` lo controlla su più brani e tempi, con e senza idee armoniche, e verifica che tante prove di armonizzazione non tocchino la melodia di partenza. `test/run7.js` prova la proposta di tonalità: niente proposte quando la melodia entra, un tono sotto per Amazing Grace ai contralti, ottava e un tono ai tenori, nessuna tonalità unica quando le strofe non lo permettono, nessun avviso di melodia fuori estensione dopo averla applicata. `test/run6.js` prova il motore audio: tracce complete e non mute, nota con attacco morbido e coda che finisce, file WAV corretto; i timbri del mixer (note finite, livello vicino alla voce, attacco senza scatti), il ricalcolo della sola voce con il timbro cambiato, le miscele delle basi (picco, livello della voce da studiare nei tre tipi, clic d'attacco nel posto giusto); il canto con le parole (pronuncia di parole italiane e inglesi, lingua riconosciuta, melismi, vocale al livello giusto, s prima del tempo e più piana, silenzio nelle pause, spettri diversi per i, u, a, ricalcolo della sola voce che canta quando cambia la lingua). `test/run8.js` prova la tonalità: gli accordi proposti dall'editor in sette tonalità maggiori e minori, la tonalità dei file MIDI (armatura giusta, Do maggiore scritto per abitudine, modo minore non scritto, nessuna armatura) e il brano trasportato che arriva all'editor con note e accordi nella nuova tonalità. `test/run9.js` prova le linee su sei brani (3/4, minore, note lunghe, 6/8, 2/2, 7/8): nessuna linea in *Semplice* e tutte già in *Leggero*, niente walking in 7/8; ogni linea scelta da sola, a voci piene e ad accordi tenuti, nelle tre difficoltà, arriva al motore senza parallele, con la melodia intatta e il basso nell'estensione; il passaggio cromatico ha la nota fuori tonalità nella voce, il walking ha le note annunciate su ogni tempo e arriva per grado, quello semplice senza note cromatiche e quello cromatico con almeno una; walking e walking cromatico sullo stesso punto non si scelgono insieme; almeno l'80% delle linee si scrive davvero nelle voci. `test/run10.js` prova il testo sillabato: le regole (`che_il` su una nota, `_` staccato che tiene la sillaba, `~`, a capo), il giro editor → ABC → brano → editor, le righe `w:` scritte a mano e quelle di prima (che non cambiano), le sillabe unite sotto ogni voce armonizzata e nelle esportazioni ABC, MusicXML e MIDI (riletto), la pronuncia di che‿il, se‿un e of‿the, la correzione di una sillaba dalla partitura (cambia solo quella, trattino e tenute al loro posto, più sillabe incollate). `test/run11.js` prova la sillabazione automatica dell'italiano: 135 parole di canzoni divise come si cantano, *mio* e *via* in fondo e dentro la frase, la sinalefe (anche con l'h muta, non oltre punteggiatura e a capo), apostrofi, virgolette, spazi e a capo che restano, parole già divise che non cambiano, il testo dell'Internazionale con una sillaba per nota. `test/run12.js` prova le voci ridotte su un brano pop: una seconda voce sotto la melodia ai soprani e sopra la melodia ai tenori (terza presente almeno nell'85% degli accordi, settima o sesta in almeno metà, fondamentale e quinta al massimo una nota su cinque, sempre nell'estensione scelta e dal lato giusto anche rispetto alle note di passaggio, nessuna parallela), due voci sotto (accordo completo, voci che non si incrociano), accordi tenuti, due strofe con la voce che passa sopra, un'estensione troppo stretta (unisoni segnalati, mai fuori), le esportazioni con le sole voci che cantano e il coro completo che non cambia. `test/run13.js` prova le note forse nell'ottava sbagliata: tratti un'ottava sopra e sotto, una nota due ottave sopra, il brano che comincia un'ottava sopra, un tratto lungo riportato giù tutto insieme (non solo le note che bastano), un'ottava vera vicino a un salto sbagliato, una melodia con la prima metà acuta, e niente nelle melodie giuste. `test/run4.js` prova il modello dell'editor (anche la divisione di una nota legata: punto alla stanghetta o al gruppo, accordi sul pezzo giusto, testo che non scivola): giro completo brano → editor → ABC su cinque brani (note, accordi, testo, strofe, levare), battute automatiche in uno schizzo, legature, trasposizione, accordi a crome e a metà di una nota, 7/8 per gruppi, chiavi, riga degli accordi a crome, tenori un'ottava sopra.

Le prove nel browser usano Playwright con Chromium:

```bash
node test/mobile.js    # telefono: barra dell'ascolto in una riga e pulsante delle voci, schermo acceso, Indietro di Android, pannello trascinato in giù, telefono in orizzontale
node test/phone.js     # telefono 390×674 con tocco: sistemi interi, pizzico, evidenziazione, voci udibili, seguire, scorrimento col dito, tocco su una nota
node test/desktop.js   # computer: barra dell'ascolto, rotella, pausa e ripresa, barra spaziatrice, vista salvata
node test/layout.js    # impaginazione a varie larghezze e dimensioni: niente sillabe attaccate, niente fuori dal bordo
node test/arrange-ui.js # avvio in Semplice, Aggiorna, idee con Ricco (tolta una: nessuna nuova; Togli tutte), strofe, difficoltà, schede, su computer e telefono
node test/cloud.js     # archivio condiviso con un finto Supabase: Salva, Salva con nome, Apri, conflitti, ricarica, rete assente, su computer e telefono
node test/transpose.js # brano trasportato: editor nella nuova tonalità con i suoi accordi, "Armonizza" la tiene; MusicXML senza modo
node test/select.js    # editor, più note: pressione lunga e trascinamento, tocchi, nuova altezza a tutte con le loro durate, Seleziona/Fine, ▲, cancella; Maiusc/Ctrl+clic, Maiusc+frecce, pause
node test/mixer.js     # Mixer servito via HTTP: volumi e timbri al sintetizzatore e dopo un ricaricamento, una base e 12 basi codificate nei worker, ZIP con ogni MP3 controllato da ffprobe (16 kHz, mono, 64 kbit/s, durata, titolo ID3), clic d'attacco, basi vecchie, Annulla, Parole (lingua riconosciuta e scelta, ascolto, base con le parole), disposizione al telefono (serve ffmpeg)
node test/lyrics.js    # testo sillabato: «Testo sillabato» apre l'editor sul testo, conto di sillabe mancanti e in più, saved_a su una nota nella partitura dell'editor e della pagina, «Armonizza», MusicXML con <elision>; un tocco su una sillaba della partitura della pagina apre la barra del testo (Invio, trattino, spazio, seconda strofa, «Fatto»), la correzione arriva all'ABC, alla partitura e all'editor, il tocco su una nota fa ancora partire l'ascolto; «Dividi in sillabe» con e senza sinalefe, i tasti − e _ nel testo e nella barra; «Legatura» divide una nota lunga che passa la stanghetta e ▼ ne abbassa una sola, Annulla; su telefono e computer
node test/ottave.js    # melodia fuori estensione in Fa minore con quattro note un'ottava sopra: avvisi con «Cosa fare ›», pallino sulla scheda Strofe, barre delle estensioni nel riquadro; spiegazione con Re♭4–Re♭6 e i salti; «Nell'editor: 4 note…» apre l'editor con le note scelte, 8ª↓ le riporta giù e gli avvisi spariscono; «Allarga l'estensione» (salvata); Ctrl+↓/↑ al computer; su computer e telefono
node test/voci.js      # voci ridotte: «Solo una seconda voce (bassi)», estensione Fa2–Fa4 e cambiata a mano (salvata), partitura con i soli righi che cantano, mixer, pulsante delle voci, basi, estensioni; seconda strofa con la melodia ai tenori e i bassi sopra; export; ritorno a 4 voci e ricaricamento; su computer e telefono
node test/editor.js    # editor: trascinamento col dito, durate, accordi, testo, bozza salvata, Armonizza; foglio nuovo in 7/8 e chiave di basso con accordi a crome; tastiera al computer
```

## Database

La migrazione è in `supabase/20261209230911_satb_armonizzazioni.sql`. Tabella `satb.armonizzazioni` nel progetto Supabase Lorenzo Hub (schema esposto all'API insieme agli altri del progetto). Colonne: `titolo`, `autore` (chi l'ha creata), `modificato_da` (chi l'ha salvata per ultimo), `tonalita`, `dati` (JSON per rifarla), `abc` (risultato a 4 voci), `versione`, `created_at`, `updated_at`. Un trigger decide versione e date e, a ogni modifica, copia la riga di prima in `satb.armonizzazioni_versioni`. Permessi per la chiave pubblica: lettura, inserimento e modifica; niente cancellazione e niente accesso alle versioni precedenti. La pagina usa la chiave pubblicabile (`sb_publishable_…`), che è fatta per stare nel codice del sito.
