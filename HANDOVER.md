# Card Desk handover

v0.4.1 (12-22): Score tab says when a newer raw price changes the answer (the Board keeps the aired price).
v0.4.0 (12-22): Score tab (box score), phone only.
v0.3.2 (12-22): Grade tab, phone only (VP: not needed on the Echo; the Echo page was in 0.3.0-0.3.1, see cef94f1). Comps arrive by themselves every week.

- `app/math.js` pure maths + clip clock · `app/grade.js` grade-or-skip maths · `app/gradeview.js` Grade tab markup · `app/feed.js` comps feed reader · `app/export.js` export schema v1 · `app/ui.js` phone · `app/echo.js` scoreboard · `app.js` storage, sync records, feed pull, actions
- Sync records (app `card-desk`): `set/main`, `set/feed`, `set/grade` (the last card opened), `ses`, `pull`, `box`, `drop`, `buy`, `comp`
- Clip clock: a pull stores the wall time and clip number; its video time is worked out from the clip's start and head start, so fixing a clip's head start fixes every pull in it
- A comp is copied onto the pull with its date, so an aired number does not drift
- Every deploy: bump `VERSION` in `sw.js`, keep `ASSETS` complete, run `npm test` (and `npm run test:sync`, needs a local Postgres)

## Comps feed
Cards tab > `tools/build_feed.py` > `card-feed.json` in Drive > laptop job > DeskHub (`tools/slatefeed.py`) > Supabase, saved under DeskHub's own user as `feed/meta` + `feed/p0..` > the app, which only reads it (`pullFeed` in `app.js`).
- It stays on the device in `auto`. It never becomes one of the account's own records. A hand-loaded file (Data tab) is the fallback; the newer of the two is used.
- Needs the WEEKLY FEED GRANT line in `supabase/slate.sql`.
- The builder drops anything without a dated median that matches the table. PSA 10 and 9 prices come only from dated grade notes ("median $X, n=N", or an explicit zero). A half-read table never replaces the last feed.
- PSA fees: `tools/psa-fees.json`, dated, from psacard.com.

## Grade
| Stamp | Rule |
|---|---|
| SUBMIT | a PSA 10 and a PSA 9 both keep more than selling raw |
| IF CLEAN | only a 10 does |
| WAIT | held for PSA, or worth more than the fee, and no PSA 10 price yet |
| SKIP | a 10 keeps less than raw, or the fee costs more than the card |

Fee level: the cheapest one whose insured limit covers the PSA 10 price (or the raw price and the needed sale when no 10 has sold). Shipping to PSA is not counted. Raw prices older than 30 days are flagged. `tests/fixture-grade.json` is shared with the laptop export, which writes `grade.json`.

## Score
`app/score.js` maths, `app/scoreview.js` markup. Nothing to type; the tapped box is not saved.
- Boxes ride in the comps feed (`boxes`), built with `build_feed.py --boxes board.xlsx` (the Board saved as .xlsx). DeskHub 2.5.1 or later is needed to pass them on.
- A box counts when it is Ripped, has an all-in cost, and its priced cards add up to the Cards tab's TOTAL row to the cent. Else it is listed as waiting: `cost`, `cards` or `total`.
- The Boxes row and its cards are matched by episode number. With no number, the product name in `feed_products.json` must fit exactly one box.
- `newer`: a raw price from a later GRADE SWEEP note. The bars and the table stay on the Board total; the box under them and Rippy use the newer price when it changes who paid off.
- Keep: each card's price less eBay's cut and postage ($5 at $20 and up). A card that would lose money counts as $0. Rounded per box, then added.
- `tests/fixture-score.json` is shared with the laptop export (`ops\api\box_out.py`), which writes `box-score.json`.

Later phases: Ops. (Stamp was dropped 12-22: the edit scripts already draw name, price and running total.)
