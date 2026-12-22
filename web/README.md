# Sito interattivo

Il sito statico è servito dalla root di GitHub Pages (branch main). Non richiede un server, dipendenze esterne o token. Per provarlo in locale: `python -m http.server 8000`, poi aprire http://localhost:8000. Test nel browser: `node tests/web.cjs` (variabili facoltative `TEST_URL` e `CHROME_PATH`).

## File

- `index.html`: struttura delle viste (catalogo, scheda prodotto, preferiti, menu, spesa), barra in basso, pannello dal basso e notifiche.
- `web/model.js`: legge README, fonti nutrizionali e schede Markdown e costruisce ricette, varianti e note.
- `web/app.js`: navigazione, filtri, personalizzazioni, ricalcolo dei valori, esportazione per le app conta calorie, menu, spesa, commenti e mini-renderer Markdown.
- `web/style.css`: stile da app, prima per il telefono; colori in `:root` (tema chiaro e scuro).
- `web/manifest.json`, `web/icon*.{svg,png}`: installazione sulla schermata Home.

## Navigazione

- `#/` catalogo; `#/?cat=pasta` catalogo filtrato per categoria.
- `#/r/<categoria>/<scheda>?v=<versione>` scheda di una ricetta e versione: l'indirizzo si può condividere.
- `#/preferiti`, `#/menu`, `#/spesa`: preferiti, menu del giorno (il «carrello»), lista della spesa.
- Il tasto `/` porta alla ricerca.

## Esportazione per le app conta calorie

La scheda «Per l’app» mostra i campi di un alimento personalizzato per **1 porzione**: nome, kcal intere, carboidrati, proteine e grassi con un decimale, ciascuno con il pulsante Copia. Sono i valori della scheda; se la ricetta è personalizzata, quelli ricalcolati, segnalati come tali. Il peso indicativo (ingredienti a crudo, acqua esclusa) è solo informativo. Il riepilogo del menu elenca un alimento per piatto con il numero di porzioni e i totali della giornata, confrontati con i riferimenti giornalieri del README.

## Dati locali e commenti

Preferiti, menu, spunte della spesa, voti, note e personalizzazioni sono salvati in `localStorage`, con prefisso separato per le anteprime delle PR. I commenti sono le issue aperte che contengono `Ricetta: <categoria>/<scheda>` o hanno il titolo `Commento: <titolo>`; il pulsante «Scrivi un commento» apre una nuova issue già compilata. Il sito le legge con una sola richiesta all'API pubblica di GitHub per visita.

## Regole

I file Markdown sono la fonte primaria; ogni nuova ricetta deve comparire nell'indice README. Il parser legge le tabelle secondo MODELLO_RICETTA.md.

- **Ricette componibili** (pizze): con le sezioni `## Impasti` e `## Condimenti` ogni abbinamento diventa una versione, senza mapping manuale. Valori = (ricetta intera dell'impasto + ricetta intera del condimento) / porzioni. L'abbinamento indicato da `**Condimento consigliato:**` è marcato con ★ e usato per i filtri e le schede dell'elenco.
- **Gruppi di ingredienti**: le tabelle sotto un titolo che contiene «Impasto» o «Condimento» sono mostrate come gruppi; un condimento si può escludere con un clic.
- **Varianti con tabelle non standard** hanno un mapping esplicito in `parse()` di `web/model.js`: quando si modifica la loro struttura, aggiornare e verificare anche tale mapping.

I valori iniziali sono quelli delle schede per porzione; le personalizzazioni applicano il delta nutrizionale dei riferimenti per 100 g/ml, senza sostituire i valori originali. Se un dato manca, non mostrare totali apparentemente completi. Le sostituzioni sono simulazioni, non adattamenti culinari verificati. Le modifiche si annullano con «Ripristina originale» nella modalità Personalizza. Per ricette nuove, verificare titoli, ingredienti, porzioni, varianti e corrispondenze con FONTI_NUTRIZIONALI.md.

### Classificazione e menu

Gli ingredienti sono raggruppati per macrofamiglia funzionale e categoria (es. Proteine → Carne, Pesce, Uova; Carboidrati → Farine, Pasta, Pane). Non è una classificazione del macronutriente predominante. Le sostituzioni richiedono la stessa categoria e unità; gli ingredienti senza riferimento non possono essere sostituiti con valori affidabili. Per aggiungere alimenti si usa il catalogo classificato. La lista della spesa si basa sulle porzioni da consumare e viene raggruppata nello stesso modo. Il menu e le spunte sono salvati per data locale, senza assegnazione a pasti. Il manifest non implica disponibilità offline.
