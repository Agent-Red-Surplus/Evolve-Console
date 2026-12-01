# Evolve Console-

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

The console reads the saved game-state object and reports the save version, species, current resource amounts, minimum/maximum storage, Evolve net resource change per second, prestige balances, Hell observations, structure records and totals, technology levels, and statistics. Structure totals sum each sector-level structure's saved count; nested counters are not treated as separate buildings. Tabs switch between Overview, Resources, Prestige, Hell, Buildings, Technologies, Statistics, and Save data. Field interpretation is deliberately conservative: unknown or missing values are not fabricated.

## Game ID and account setup

The game creates a persistent installation ID in that game's browser storage and sends it with live telemetry. The console displays the detected ID. After signing in, use **Use detected game ID** and save settings to link the account to that installation. If browser storage is unavailable, the game uses a temporary ID for that page session.

The Firebase web config is generated during the Hosting workflow from these GitHub repository secrets:

- `FIREBASE_WEB_API_KEY`
- `FIREBASE_WEB_APP_ID`

Add them under **Repository → Settings → Secrets and variables → Actions → New repository secret**. These Firebase browser values are public client configuration; the workflow keeps them out of committed source but they are still visible in the deployed browser app. Never put a Firebase service-account JSON or private key in the web config.

Cloud snapshots are opt-in. When enabled and the detected game ID matches the account-linked ID, the console stores a latest snapshot in that account's private Firestore document. Firestore security rules must be deployed before cloud reads/writes work.

## Privacy

Save decoding and analysis happen locally in the browser. Live telemetry is sent only to the console window opened by the game. Cloud snapshots are not written unless the signed-in user enables them. The console does not need game credentials.

## Development

The static site is in `public/`. The LZString decoder is vendored at `public/js/lz-string.min.js` (MIT license). Analytics parsing and rendering are in `public/js/analytics.js`.

Pushes to `main` that change `public/**`, `firebase.json`, or the Hosting workflow trigger Firebase Hosting deployment. The workflow generates `public/js/firebase-config.js` before deploying.

## Roadmap

- Confirm remaining Evolve-specific field mappings against real exported saves.
- Add deeper production, research, and achievement analysis.
- Add user-controlled save snapshots and comparisons.
- Consider optional cloud sync only after the local analytics workflow is stable.
