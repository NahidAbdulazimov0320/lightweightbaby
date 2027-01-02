# Architecture

How LightweightBaby works inside, for whoever changes it next. `CLAUDE.md` holds the working rules (two versions, what never to commit); this file explains the code. Line numbers are as of commit `e7181c0` and will drift, so search for the names instead.

## The idea

A personal gym log for one person on a phone. In the gym, logging a set must take as few taps as possible, work without internet and never lose anything. Around that it tracks body weight, sleep, water and cardio, and shows progress.

What follows from that:

- **The previous workout is the reference.** Last time's numbers are the placeholders, each field shows the difference (`+2.5`, `−1`, `=`), and a set can be repeated in one tap.
- **No "done" button per set.** A set counts as done when its reps (or time) are entered and the keyboard is closed.
- **Forgiving.** Deleting a set, a drink or a log entry offers Undo; bigger deletions need a second tap.
- **Names are enough.** A new exercise only needs a name: muscle and logging type are guessed.
- **Plain wording, no jargon**, in English. Dates are `en-GB`, weeks start on Monday.

## Files

| Path | What it is |
|---|---|
| `app/app.js` | The whole app: state, maths, screens, actions, gestures. Plain JS, no framework, no dependencies, very dense lines |
| `app/app.css` | All styles. Later blocks override earlier ones |
| `app/index.html` | Page for the Claude version |
| `app/exercises.json` | Built-in library, 1147 exercises |
| `app/body.js` | The 3D body on Progress, Muscles: a small WebGL viewer of its own, loaded when the tab is first opened |
| `app/body.v2.bin` | Its model. `src/body/make.mjs` makes it and describes the format. Not our own work: see Credits in `README.md` |
| `src/store.js` | GitHub version only: IndexedDB, sign-in, Firestore sync, merging, restore, service worker registration |
| `src/sw.js` | Service worker template; the build fills in the version and file list |
| `src/build.py` | Makes `docs/`. The GitHub version's `index.html` and its extra CSS live inside this script |
| `src/firestore.rules` | Each user can only reach `users/{uid}/log/*` |
| `docs/` | Build output, never edited by hand |
| `test/t1.js`, `test/t2.js` | Playwright tests against the Firebase emulators |

## How the two versions share one app

`app.js` only talks to `window.claude`:

- `claude.use('db')` gives `{collection(c).onSnapshot(cb, err), doc('col/id').set(v) / .delete()}`
- `claude.use('downloads')` gives `{save({filename, data})}`

In the Claude version the host provides these. In the GitHub version `store.js` provides the same shape, backed by IndexedDB and Firestore. So a feature in `app.js` normally works in both with no extra work.

`build.py` also patches `app.js` by **exact text replacement** (sign-in, Account section, restore, sync line). Every anchor is asserted, so if you edit one of these places the build stops with an `AssertionError` and the anchor in `build.py` must be updated too:

- the "Sign in to Claude…", "Still connecting…" and "Open this page from your Claude account…" messages
- the "changes waiting to sync" line and the "Export sets" item in `V.more`
- `exInfo:e=>open('` in `A`
- `${d==t&&!a?myWk():''}<div class="mts">` in `V.today`
- `window.claude?.hot?.ready?` at the end

## Data

Three collections, all held in memory in `S`. **Weights are always stored in kg**; `W()`/`B()` convert for display, `toKg()` converts lifting input.

```
sessions/<id>  { id, date:'YYYY-MM-DD', start:ms|null, done, dur:sec, end, name, note,
                 rid (routine it came from), type, split (only if chosen by hand),
                 gn:{groupId:name}, res+prev (only while a finished workout is continued), ex:[Exercise] }
Exercise       { x:exerciseId, n:name, t:'w'|'i'|'c', g:groupId|null, lr (right/left apart),
                 now (current exercise), note, sets:[Set] }
Set            { k:'normal'|'warm'|'drop'|'board', d:done, w, r, rir, f (failure),
                 w2, r2, rir2, f2, side (left / other side), sec, km, hr, note,
                 sg (suggested values, not confirmed yet) }
days/<date>    { date, kg, water:[{id, ml, t}], sleep:{bed, asleep, wake, up, q:1-5},
                 hs (the sleep times as they came from Health) }
kv/settings    { unit, bwUnit, rest, restOn, restWarm, restDrop, restSnd, restOut,
                 restX:{exerciseId:sec}, water (goal, ml), goalKg, look, allOpen }
kv/routines    { list:[{id, name, type, gn, ex:[Exercise with sets {k}]}] }   "My workouts"
kv/exercises   { list:[{id, n, c, m, t, e, custom}] }                         made or renamed by the user
kv/numbers     { list:[{id:exerciseId, n, t}] }                               each exercise's own number, t is when it was given
kv/archive     { days:{...} }                                                 older days, read only
```

- `t`: `w` weight and reps, `i` weight and time held, `c` cardio.
- Sleep belongs to the day you **woke up**.
- A session with `start` and not `done` is the running workout (`active()`); there is only ever one. Past workouts have `start:null`.
- Library entry: `id, n` name, `c` category, `e` equipment, `p` position, `u` one side at a time.
- `byId` (built by `index()`) merges the library, exercises found in sessions, and the user's own; the user's own win.

### Writing

Never change `S` directly and never skip `put`. Use:

| Helper | For |
|---|---|
| `eds(s => …)` | the open session: clones, edits, saves, renders |
| `edr(r => …)` | the open routine |
| `edl('routines'\|'exercises', l => …)` | a `kv` list |
| `saveDay(date, {…})` | merges fields into a day |
| `saveSet({…})` | settings |
| `put('col/id', obj\|null)` | anything else; `null` deletes |

`put` updates `S`, queues the change in `dirty` (also in `localStorage`), and `flush` sends it to the db 500 ms later. Snapshots never overwrite queued changes.

## Screens

State is one object, `state` (`v` is the current screen). `render()` rebuilds `#app` from `V[state.v]()` as an HTML string.

- `V`: screens `today`, `train`, `lib`, `build` (edit a routine), `session`, `progress`, `more`
- `P`: Progress tabs `stats`, `strength`, `muscle`, `body`, `sleep`, and `cal`, which is the calendar
  - `muscle` counts sets between two days (`span()`, `musIn()`): this week until `state.ra`/`state.rb` are chosen; an end before the start means that single day
  - **All time** (`A.allT`) is not a mode: it sets From to the first day with working sets, a second tap goes back to this week. `allOn()` is true whenever the dates cover the whole log; then `figTxt()` names the three most worked muscles
  - above the list, `figUp()` gives the same counts to the 3D body (`Body.show`): the more sets, the redder. `state.mp` is the tapped muscle, `figTxt()` its name and sets
- `SH`: bottom sheets, opened with `open(name, ...args)`
- `A`: actions. One click listener runs `A[b.dataset.a](b)` for any `[data-a]` element

To add a feature: a button via `btn(action, text, class, attrs)` or `item(...)`, a handler in `A`, maybe a sheet in `SH` (opened by `data-a="sheet" data-s="name" data-x="arg"`).

Things to know:

- **Escape user text with `esc()`**, but `item()` already escapes its title and subtitle, so don't escape twice. `btn()` and `head()` do not escape.
- `data-sure="Tap again…"` gives a button a second-tap confirmation.
- `toast(text, undoFn)` shows Undo.
- Before the live log arrives, the last saved screen is drawn from `lwb-warm`. Only actions listed in `LOOK` run then; the rest wait in `held`. **A new action that only looks at things belongs in `LOOK`.**
- Typing in a set does not re-render; the `input` listener saves and patches the difference label with `cmpAt`.
- `render()` does nothing while something is being dragged.

Useful helpers: `all()` sessions newest first, `cur()` open session, `day(d)`, `iso()`, `add(date, n)`, `wk0(date)` Monday, `num()` (accepts a comma), `rd()` round, `chart(points, options)`.

## Training rules

- `work(q)`: done and not a warm-up. Used for set counts.
- `full(q)`: `work` and not a board press. Only these count for records and estimated max.
- Estimated max `e1`: `w × (1 + r/30)`, or `w` for one rep.
- `before(x, s, kind)`: the last earlier session with that exercise. `prevOf`: the matching set there, by kind and order. Board sets are compared with the last session that had board sets.
- `muscle(e)`: the exercise's own `m`, else guessed from category and name. `guessM` does this for brand-new names.
- `split(s)` (Chest/Biceps, Back/Triceps, Shoulders/Legs…) and `kindOf(s)` (Upper, Legs, Push…) are worked out unless chosen by hand.
- **Groups**: neighbours with the same `g`. Each group is its own page of the workout (`pages`), labelled 1A, 1B… Its name is its main muscle unless set in `gn`. Renaming one during a workout also renames it in the routine.
- **Drop sets** belong to the set above: same number, move together.
- **Board press** is offered only for barbell bench (`isBench`).
- **Renaming an exercise** (`renameEx`) changes it in every session and routine but keeps its id, number, muscle and type. Everything that belongs to an exercise hangs on its id (`x`), never on its name. It can be renamed from its page (`SH.info`) and from its menu in a workout or a saved workout.
- **Exercise numbers** (#1, #2…, `no(id)` after a name, `noT(id)` as plain text) tell exercises apart, so two of them may have the same name. Show one wherever exercises are listed. A number is given once by `giveNo`, never changed and never used again:
  - `put` gives one to every exercise this device adds to a workout, a saved workout or the own list.
  - `numUp` does the rest: the first time, oldest exercise first, and for what devices with an older version bring in. It waits until the newest log is here (`LWB.fresh`, the first finished sync), or an old copy would hand out numbers that are already taken, and for a second without a tap, because it draws the screen again.
  - If two devices gave out the same number while offline, the earlier one keeps it and the other gets the next free one.
  - Restoring a backup adds numbers but changes none that are already here (`addNos` in `store.js`).
- Finishing a workout turns typed sets into done ones and removes empty sets and exercises.

Completing a set: `okSet` (keyboard closed or Enter) or "Same as last time" calls `A.tick`, which fills gaps from last time, reports a new best, marks the exercise as current and starts the rest timer. RIR has its own small picker (`#rp`) instead of a keyboard.

**Rest timer**: lengths come from `restFor` (own time per exercise, warm-up, between drops). The end time is in `localStorage`, so it survives a reload. The sound code is shaped by iPhone limits (audio must be loaded during a tap, a locked page is paused); read its comments before changing it.

**Gestures**: swipe a set left to delete, hold and drag sets, exercises and groups, swipe Today to change week. `swEnd` blocks the click that follows a gesture.

## 3D body

`render()` replaces the page's HTML, so `body.js` keeps one canvas for good and `figUp()` (at the end of `render()` and when a date changes) puts it back into `#fig`. Front and back are the same figure drawn twice, each half drawn as a mirror image of the other. It draws only when something changed. A tap is looked up by drawing the spot again with part numbers for colours (`hit`).

- Full screen (`A.figFull`, `state.full`) only puts the class `fs` on the card: it then covers the menu, but not the running workout's bar and the rest timer. Upright there is one big figure with Front and Back buttons, sideways and on a computer there are two. Leaving the Muscles tab ends it.
- Muscle names and their groups are in the model's header, from the table `NAMES` in `src/body/make.mjs`. A name must be true for every muscle it covers: the script prints that list. Groups must be spelled like `MUS`; sets of a group that is not on the body show up only in the list.
- Phones sometimes take the graphics memory away in the background; `again()` then builds a new canvas.
- `body.v2.bin` has its version in the name because the service worker takes such files from the old cache on an update, instead of downloading them again. **A changed model needs a new name** in `body.js`, `build.py` and the artifact.

## iPhone Health

A web page can't read Health, so a Shortcut on the phone does and hands over text, one line per sample:

```
weight|2027-01-01T08:12:00+04:00|80,4|kg
sleep|<start>|<end>|Core
```

It arrives by clipboard (More, Import from Health), by hand in the `health` sheet, or in a link `#health=<encoded text>`, which is imported as soon as the log is loaded. Links open in Safari, not in the home-screen app; both use the same account, so the data syncs.

- `hkRead` parses, `hkSave` writes. Only empty days are filled, so what was typed by hand stays.
- Weight: the first weigh-in of the day. Sleep: the longest stretch ending that day; gaps under two hours are joined.
- A night that came from Health may grow (the import ran before the person got up) unless it was changed by hand, which `hs` tells.
- The oldest night in the text is skipped when there are several, because the Shortcut's date range may cut it in half.
- A link is opened without asking, so it reaches back 31 days at most and only fills empty days.

## Sync (GitHub version)

- Each record in IndexedDB is `{v: value, b: last value shared with the server, ut: server updateTime, d: not sent yet}`.
- In Firestore it is `users/{uid}/log/{col~id}` with `j` (the record as a JSON string) and `t` (server time). A deletion is `j: "null"`.
- `sync()` pulls everything newer than the cursor, merges, then pushes with an `updateTime` precondition; a conflict means pull again, up to 6 times. It runs after a change, when the app is opened or comes online, and every 30 seconds.
- `merge(base, mine, theirs)` works field by field. Lists whose items have unique `id` or `x` merge per item, others by position. If one side deleted a record and the other changed it, the data is kept.
- It uses plain REST calls, no Firebase SDK. The page's security policy only allows its own origin and three Google API hosts, so **a new outside service or an inline script needs a change in `build.py`**.
- A new app version is taken over in the background, only while the app is hidden, nothing is waiting and no rest timer runs.
- There is no sign-up in the app; accounts are made in Firebase.

`localStorage` keys start with `barline-` (the app's old name) or `lwb-`. Don't rename them: that would lose waiting changes and sign-ins.

## Working on it

Build (on Windows, Python needs UTF-8 mode or it fails with `UnicodeDecodeError`):

```
python -X utf8 src/build.py
```

Serve the GitHub version:

```
python -m http.server 8080 --bind 127.0.0.1 --directory docs
```

This uses the **real** Firebase project: anything logged while signed in is real data. If a change doesn't show up, the service worker is serving the old copy; turn on "Update on reload" in DevTools.

### Preview with made-up data, no account

Copy `app/` to a temporary folder, load this as a script before `app.js` in its `index.html`, and serve that folder. Nothing leaves the page and a reload resets it.

```js
{const D={sessions:{},days:{},kv:{}},subs={};              // fill D with sample records
const emit=c=>subs[c]?.({metadata:{fromCache:false},docs:Object.entries(D[c]).map(([id,v])=>({id,data:()=>v}))});
const db={collection:c=>({onSnapshot(f){subs[c]=f;setTimeout(()=>emit(c))}}),
  doc:p=>{const[c,i]=p.split('/');return{set:async v=>{D[c][i]=v;emit(c)},delete:async()=>{delete D[c][i];emit(c)}}}};
window.claude={use:async n=>n=='db'?db:{save:async o=>console.log(o)}}}
```

### Tests

`t1.js` covers two devices, offline use, conflicts, exercise numbers and updates; `t2.js` covers merging, big logs, expired sign-in and two tabs. They need things that are not in the repository: Playwright, the Firebase emulators (auth on 9099, Firestore on 8085, with `src/firestore.rules`) and a `SEED` folder of files named `<collection>__<id>.json` that includes at least one routine with a few sets. `SEED` and `OUT` must end with `/`.

### Before finishing a change

1. Edit `app/` or `src/`, then build.
2. Check at 360–390 px wide, in light and dark, with a workout running and without.
3. Check old records: new fields are missing there, so always have a default.
4. Follow the publishing steps in `CLAUDE.md`.

## Known issues

Found while reading the code, not fixed:

- The `start` sheet (pick a workout to start) exists but nothing opens it.
- **The GitHub version can flash the wrong theme at start**: the early theme script in `app/index.html` is missing from the page `build.py` writes. Read from the code, not observed.
- Leftovers: `calc()`, the `msel` listener, `state.sn`, the `steps` setting, and chat styles (`.me`, `.sug`, `.chg`).
- The library has 25 repeated names with different ids; `findEx` picks the first match.
