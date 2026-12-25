# LightweightBaby

A gym log that works without internet and syncs between devices.

- `docs/` is the finished app that gets hosted. Don't edit it by hand.
- `app/` holds the app itself, `src/` holds the offline store and sync.
- Run `python3 src/build.py` to make `docs/` again.
- `src/config.js` takes the Firebase project ID and web API key. `src/firestore.rules` are the database rules.
- Tests need the Firebase emulators: `SEED=<folder with a log> OUT=<folder for pictures>/ node test/t1.js`.

No workout data belongs in this repository.
