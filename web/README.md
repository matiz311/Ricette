# Ricettizzo, il sito interattivo

Il sito statico è servito dalla root di GitHub Pages (branch main). Non richiede un server, dipendenze esterne o token. Per provarlo in locale: `python -m http.server 8000`, poi aprire http://localhost:8000.

## File

- `index.html`: struttura delle due viste, elenco e scheda.
- `web/model.js`: legge README, fonti nutrizionali e schede Markdown e costruisce ricette e varianti.
- `web/plate.js`: disegna il piatto illustrato dagli ingredienti; per un ingrediente nuovo basta una riga in `FOODS`.
- `web/app.js`: navigazione, filtri, personalizzazioni, ricalcolo dei valori e mini-renderer Markdown.
- `web/style.css`: stile; i colori sono variabili in `:root` (tema chiaro e scuro). I colori `--protein`, `--carbs` e `--fat` sono gli stessi nella barra delle calorie, nella legenda e nella scheda.
- `web/fonts/`: Sansita, il carattere dei titoli, con la sua licenza.

## Navigazione

- `#/` mostra l'elenco; `#/?cat=pasta` apre l'elenco filtrato per categoria.
- `#/r/<categoria>/<scheda>?v=<versione>` apre una ricetta e una versione: l'indirizzo si può condividere o salvare nei preferiti.
- «Cerca» nella barra superiore, o il tasto `/`, porta alla ricerca da ogni pagina.
- Le categorie nell'elenco e l'indice nella scheda restano visibili durante lo scorrimento.
- Le icone delle categorie sono in `index.html` (`i-<cartella>`): una categoria nuova funziona anche senza icona. La tinta di ogni categoria è `--tint` in `web/style.css`.
- Nella scheda gli ingredienti si leggono come lista; «Modifica dosi e ingredienti» mostra i campi.
- Le animazioni usano funzioni native del browser; dove mancano, o con «riduci movimento» attivo, il sito funziona senza.

## Regole

I file Markdown sono la fonte primaria; ogni nuova ricetta deve comparire nell'indice README. Il parser legge le tabelle secondo MODELLO_RICETTA.md.

- **Ricette componibili** (pizze): con le sezioni `## Impasti` e `## Condimenti` ogni abbinamento diventa una versione, senza mapping manuale. Valori = (ricetta intera dell'impasto + ricetta intera del condimento) / porzioni. L'abbinamento indicato da `**Condimento consigliato:**` è marcato con ★ e usato per i filtri e le schede dell'elenco.
- **Gruppi di ingredienti**: le tabelle sotto un titolo che contiene «Impasto» o «Condimento» sono mostrate come gruppi; un condimento si può escludere con un clic.
- **Varianti con tabelle non standard** hanno un mapping esplicito in `parse()` di `web/model.js`: quando si modifica la loro struttura, aggiornare e verificare anche tale mapping.

I valori iniziali sono quelli delle schede per porzione; le personalizzazioni applicano il delta nutrizionale dei riferimenti per 100 g/ml, senza sostituire i valori originali. Se un dato manca, non mostrare totali apparentemente completi. Le sostituzioni sono simulazioni, non adattamenti culinari verificati. Le modifiche restano in `localStorage` del browser e si annullano con «Ripristina la ricetta originale». Per ricette nuove, verificare titoli, ingredienti, porzioni, varianti e corrispondenze con FONTI_NUTRIZIONALI.md.

Il catalogo è organizzato per tipologia di piatto, senza filtri o soglie distinte per pranzo e cena. Le ricette con stime storiche non ricalcolate lo dichiarano nella scheda.
