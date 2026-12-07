# Anteprime delle pull request su GitHub Pages

- Produzione: https://matiz311.github.io/Ricette/
- Indice delle anteprime (dopo il primo deploy riuscito): https://matiz311.github.io/Ricette/pr-preview/
- Percorso di ogni PR interna: /pr-preview/pr-<numero>/.

Il workflow Pages pubblica la radice da main e ricostruisce tutte le anteprime dalle HEAD delle PR aperte interne, senza Jekyll. Il commento automatico riporta l'indirizzo e la SHA effettivamente pubblicata. Chiusura/merge rimuovono l'anteprima al deploy successivo. Per modifiche web indicare il link del commento nella PR e in consegna, precisando se non ancora disponibile; verificare il sito prima del merge.

L'evento pull_request invia un segnale privo di checkout e permessi; workflow_run sul branch predefinito pubblica il sito. Non serve abilitare pull_request_target. Il codice di packaging proviene da main; le PR sono soltanto lette come oggetti Git e i file statici consentiti sono copiati, non eseguiti dai runner privilegiati. Fork esclusi. Le anteprime sono pubbliche e condividono l'origine web del sito: pubblicare soltanto codice di branch interni attendibili, senza segreti o dati privati. Il namespace localStorage evita collisioni accidentali ma non è una barriera di sicurezza.

Prerequisito: Settings > Pages > Source = GitHub Actions. Il primo merge del workflow su main avvia il deploy; in alternativa usare Actions > Pubblica ricettario > Run workflow sul branch main. Controllare che gli URL e le SHA nel commento corrispondano e che le anteprime scompaiano alla chiusura. Rollback: ripristinare il workflow Pages precedente e pubblicare main.
