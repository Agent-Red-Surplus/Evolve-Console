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

## One account cloud key and automatic saves

After sign-in, the console creates and stores exactly one permanent high-entropy cloud key in the account. The key cannot be regenerated from the UI. Copy it, open Evolve on the computer where the game is running, and click **[Attach Cloud Key]** in the in-game menu. Paste the key once; the game stores it in that browser's local storage.

While the game is running and online, it compresses the current game state and writes a snapshot to Firestore approximately every 15 seconds. The game does not need the console window open. When you sign in to the console on any device, it automatically loads the most recent account snapshot. The live Analytics window remains available for same-browser live viewing.

The game loads the same public Firebase web configuration served by the console site. Firebase browser configuration is public client configuration, not a private credential. The console Hosting workflow generates it from these repository Actions secrets:

- `FIREBASE_WEB_API_KEY`
- `FIREBASE_WEB_APP_ID`

Never put a Firebase service-account JSON or private key in a browser app.

Firestore security rules must be deployed for account key creation, cloud reads, and game snapshot writes. The account owns the key and snapshot; the game uses the key as a bearer token to update the snapshot. Keep the key private. Anyone who obtains it could overwrite that game's latest snapshot, but the game cannot read the account profile or cloud save.

## Privacy

Save analysis happens locally in the browser. If a cloud key is attached, the running game uploads compressed save-state snapshots to the account's Firestore link document. The console only reads that document for the signed-in account. Do not share the cloud key or include it in public save exports.

## Development

The static site is in `public/`. The LZString decoder is vendored at `public/js/lz-string.min.js` (MIT license). Analytics parsing and rendering are in `public/js/analytics.js`.

Pushes to `main` that change `public/**`, `firebase.json`, or the Hosting workflow trigger Firebase Hosting deployment. The workflow generates `public/js/firebase-config.js` before deploying.

## Roadmap

- Confirm remaining Evolve-specific field mappings against real exported saves.
- Add deeper production, research, and achievement analysis.
- Add user-controlled save snapshots and comparisons.
- Consider optional cloud sync only after the local analytics workflow is stable.
