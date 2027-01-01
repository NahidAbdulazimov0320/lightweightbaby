# LightweightBaby

A gym log that works without internet and syncs between devices.

- `docs/` is the finished app that gets hosted. Don't edit it by hand.
- `app/` holds the app itself, `src/` holds the offline store and sync.
- Run `python3 src/build.py` to make `docs/` again.
- `src/config.js` takes the Firebase project ID and web API key. `src/firestore.rules` are the database rules.
- Tests need the Firebase emulators: `SEED=<folder with a log> OUT=<folder for pictures>/ node test/t1.js`.

## Credits

The 3D body (`app/body.v1.bin`, and its copy in `docs/`) is made from a free model:

> Écorché (github.com/Charleeh/ecorche), CC BY-SA 4.0. Based on BodyParts3D, © The Database Center for Life Science, CC BY 4.0, and Z-Anatomy by Gauthier Kervyn, CC BY-SA 4.0.

Changed here: reduced to what can be seen from outside, simplified, sheets over the six-pack and the lower back cut away, muscles named. `src/body/make.mjs` has every step. The changed model is shared under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) too. The credit line under the body in the app has to stay.

No workout data belongs in this repository.
