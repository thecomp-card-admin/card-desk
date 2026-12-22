# Card Desk handover

v0.1.0 (12-21): P1 = Buy + Rip. Look not applied yet: `theme.css` is empty until the mockup is approved.

- `app/math.js` pure maths + clip clock · `app/feed.js` comps feed reader · `app/export.js` export schema v1 · `app/ui.js` phone · `app/echo.js` scoreboard · `app.js` storage, sync records, actions
- Sync records (app `card-desk`): `set/main`, `set/feed`, `ses`, `pull`, `box`, `drop`, `buy`, `comp`
- Clip clock: a pull stores the wall time and clip number; its video time is worked out from the clip's start and head start, so fixing a clip's head start fixes every pull in it
- A comp is copied onto the pull with its date, so an aired number does not drift
- `tools/build_feed.py` builds the feed from an export of the comps table. It drops anything without a dated median that matches the table
- Export v1 is checked against `tests/fixture-pulls.json`; the laptop job is tested against the same file
- Every deploy: bump `VERSION` in `sw.js`, keep `ASSETS` complete, run `npm test`

Later phases: Grade, Ops, Stamp.
