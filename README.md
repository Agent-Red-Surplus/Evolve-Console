# Evolve Console

An independent browser-based analytics dashboard for the Evolve Idle game.

## Live apps

- Analytics console: https://evolve-console-d6d9e.web.app
- Modded game: https://evolve-modded-d6d9e.web.app

The game and console are separate Firebase Hosting sites in the same Firebase project. They deploy independently from their respective GitHub repositories.

## Importing a save

1. Open the modded Evolve game.
2. Use the game's **Export Game** feature.
3. Copy the complete export string, or save it as a text file.
4. Open the console and paste the export or upload the text file.
5. The console decodes the compressed Base64/LZString payload in your browser.

The console currently reads the saved game-state object and reports the save version, species, resource values/rates, recognized building counts, technology levels, and scalar statistics. Field interpretation is deliberately conservative: unknown or missing values are not fabricated.

## Privacy

Save decoding and analysis happen locally in the browser. The imported save is not sent to a server or stored in a cloud database. The console does not need game credentials.

## Development

The static site is in `public/`. The LZString decoder is vendored at `public/js/lz-string.min.js` (MIT license). Analytics parsing and rendering are in `public/js/analytics.js`.

Pushes to `main` that change `public/**` or `firebase.json` trigger the Firebase Hosting GitHub Actions workflow.

## Roadmap

- Confirm additional Evolve-specific field mappings against real exported saves.
- Add deeper building, production, research, prestige, and achievement analysis.
- Add user-controlled save snapshots and comparisons.
- Consider optional cloud sync only after the local analytics workflow is stable.
