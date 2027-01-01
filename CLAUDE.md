# LightweightBaby

One app, two hosted versions. Every app change goes to **both** in the same turn, so they never drift apart:

1. **GitHub version**: GitHub Pages serves `docs/`, built from `app/` + `src/`.
2. **Claude version**: the owner's private Claude artifact titled "LightweightBaby" serves the files in `app/` as they are.

Read `ARCHITECTURE.md` before changing code: it explains the data, screens, sync, build and known issues. Update it when a change makes it wrong.

## Making a change

- Edit `app/` (the app, shared by both) or `src/` (offline store, sync, service worker: GitHub version only). Never edit `docs/` by hand, and never edit the artifact directly.
- Run `python3 src/build.py`, then test both versions.
- Commit `app/` and `docs/` together and push to `main`.
- Update the artifact with the changed files from `app/` (find it by title with `list_artifacts`; pass its live version as `base_version`; keep it private).
- Check both: the artifact's `list_files` hashes match `sha256sum` of `app/`, and the hosted site's files match `docs/`. If only one could be updated, say so.

## Differences on purpose

- Only the GitHub version has sign-in, offline use and restore.
- Each version keeps its own log. Workouts entered in one do not appear in the other.

## Rules

- The repository is public: never commit workout data, backups, emails, passwords or the artifact's link.
- Tests in `test/` use the Firebase emulators, never the real database.
