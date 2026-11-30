# Copyright Mixtape

```
        _,'|             _.-''``-...___..--';)
       /_ \'.      __..-' ,      ,--...--'''
      <\    .`--'''       `     /'
       `-';'               ;   ; ;
 __...--''     ___...--_..'  .;.'
(,__....----'''       (,..--''
```

Il sito del Copyright Mixtape di GEEKIO: https://copyrightmixtape.it

```sh
npm install
npm run dev     # in locale
npm run build   # in dist/
```

Ogni push su `main` va online (GitHub Actions → GitHub Pages).

- **Tracce**: gli mp3 in `public/assets/audio/`. Titolo e ordine vengono dai tag (titolo, numero traccia).
- **Testi**: `src/pages/*.txt`. Riga vuota = paragrafo, `# Titolo` = sezione.
- **Parametri**: `src/config.js`. Font e colori: `:root` in `index.html`.
