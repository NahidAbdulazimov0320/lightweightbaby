# LightweightBaby

This repository is the main version of the app. Make all app changes here.

- Edit `app/` (the app) or `src/` (offline store, sync, service worker). Never edit `docs/` by hand.
- After every change run `python3 src/build.py`, test, then commit `docs/` too and push to `main`. GitHub Pages serves `docs/`.
- The repository is public: never commit workout data, backups, emails or passwords.
- Tests in `test/` use the Firebase emulators, never the real database.
