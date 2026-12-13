# Strumenti per la taratura del carattere *Inno*

Servono solo a rifare le misure: l'app non li usa e non contengono musica. I dati vanno scaricati a parte.

1. Scarica la raccolta in ABC da [openhymnal.org](https://openhymnal.org) (pubblico dominio; se il sito non risponde, la stessa raccolta è su Hugging Face, [noahtye/openhymnal](https://huggingface.co/datasets/noahtye/openhymnal), in un file parquet con una colonna `abc`: unisci gli inni in un solo file) ed estrai le quattro voci:
   `node tools/inni/estrai.js OpenHymnal.abc inni4.json`
2. Misura l'armonia degli inni e scrivi gli accordi riconosciuti su ogni tempo:
   `python3 tools/inni/analisi.py inni4.json inni - accordi.json > an-inni.json`
3. Fai armonizzare all'app le stesse melodie con gli stessi accordi (qui con *Inno*, colore *Semplice*) e misura:
   `node tools/inni/confronto.js inni4.json accordi.json app.json 4 0 && python3 tools/inni/analisi.py app.json app > an-app.json`
4. Confronta: `python3 tools/inni/tabella.py inni=an-inni.json app=an-app.json`

Per i corali di Bach serve music21 (`pip install music21`): `python3 tools/inni/corali2json.py corali4.json`, poi gli stessi passi.
I risultati e le regole che ne vengono sono in `docs/armonia-inni.md`.

Voci ferme (`STILL` in js/harmonize.js): `STILL='{"hold":4,"contr":1.5}' node tools/inni/confronto.js …` prova altri pesi; per contare ribattute, gradi e salti di contralti e tenori separando accordo fermo e accordo che cambia serve lo script `ribattute-per-accordo.py` nei file del progetto (innario/).
