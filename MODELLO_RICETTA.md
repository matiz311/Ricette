# Nome della ricetta

**Pranzo, cena o colazione** · Numero di porzioni · Tempo totale · Metodo di cottura

## Ingredienti

| Ingrediente | Quantità |
| --- | --- |
| Ingrediente e stato di pesatura | … g o … ml |

Specifica se il peso è a crudo, a secco, al netto degli scarti o dopo aver scolato l’ingrediente.

## Preparazione

1. Indica come preparare gli ingredienti e, se serve il forno, modalità, temperatura e preriscaldamento.
2. Scrivi i passaggi in ordine con minuti e indicazioni per verificare la cottura.

## Valori nutrizionali stimati

| Quantità | Energia (kcal) | Carboidrati (g) | Proteine (g) | Grassi (g) |
| --- | ---: | ---: | ---: | ---: |
| Ricetta intera | … | … | … | … |
| 1 porzione | … | … | … | … |

Per una ricetta monoporzione basta una riga. Se aggiungi una variante, indica le sue dosi e i suoi valori. Annota i prodotti di riferimento e le modifiche alle dosi recuperate quando servono per rifare la ricetta.

Per la scheda salvata sotto `ricette/<categoria>/`, collega le [fonti nutrizionali](FONTI_NUTRIZIONALI.md) con il percorso relativo `../../FONTI_NUTRIZIONALI.md`.

## Pizze e altre ricette componibili

Per separare l’impasto dal condimento, usa le sezioni `## Impasti` e `## Condimenti`. Sotto ciascuna, ogni impasto o condimento ha una sottosezione `### Nome` con:

- una riga di servizio, per esempio `**Cena** · Per 4 porzioni (4 pizze individuali)`, con lo stesso numero di porzioni per tutti i componenti;
- `#### Ingredienti`, `#### Preparazione` e `#### Valori nutrizionali stimati`, con le righe `Ricetta intera (… porzioni)` e `1 porzione`;
- solo per gli impasti, facoltativa: `**Condimento consigliato:** Nome del condimento`.

Il sito calcola ogni abbinamento sommando le ricette intere e dividendo per le porzioni. Riporta gli stessi valori in una tabella finale `## Valori per porzione degli abbinamenti`. In una pizza a scheda unica, dividi invece gli ingredienti in `### Impasto` e `### Condimento consigliato`: sul sito il condimento si potrà escludere.

