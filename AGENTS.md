# Istruzioni per il ricettario

- Parti dall’[indice](README.md) e cerca per piatto e ingrediente principale. Usa la scheda esistente quando risponde alla richiesta. Aggiungi nello stesso file le varianti che condividono la preparazione, con dosi e valori aggiornati.
- Scrivi in italiano. Usa [il modello](MODELLO_RICETTA.md) e un nome file con parole in minuscolo separate da trattini. Aggiorna l’indice quando aggiungi una scheda o cambi i valori che vi compaiono.
- Includi porzioni, grammi o millilitri, tempi, metodo di cottura, calorie, carboidrati, proteine e grassi. Dai la priorità a una fonte proteica, poi dimensiona carboidrati e grassi. Non classificare le ricette come pranzo o cena e non adattare arbitrariamente le dosi delle versioni storiche. Usa calorie e macro per porzione; se una stima è storica o mancano dati, dichiaralo.
- Calcola i valori con i pesi indicati nella ricetta. Usa l’etichetta per i prodotti specifici o [i dati di riferimento](FONTI_NUTRIZIONALI.md). Segnala quando la stima usa un prodotto comparabile e indica gli adattamenti rispetto a una versione precedente.

- Il sito GitHub Pages legge README.md e le schede Markdown: aggiorna sempre l’indice. Quando aggiungi varianti con tabelle separate o strutture non standard, aggiorna `web/model.js` e verifica il caricamento e i valori. Non duplicare le ricette in un catalogo manuale.
- Nelle pizze tieni separati impasto e condimento secondo la sezione «Pizze e altre ricette componibili» del [modello](MODELLO_RICETTA.md) e indica il condimento consigliato. Il codice del sito è in `web/` (model.js legge le schede, app.js gestisce l’interfaccia, style.css lo stile): mantienilo leggibile e commentato.
