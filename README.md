# Card Desk

Phone and Echo Show app for buying and opening card boxes. Static, offline-first, built from Comp Kit.

- **Buy**: Rip Math (what chasing a card costs against buying it, with a 100-box simulation), Drops, Show Floor (cash left, price check)
- **Rip**: tap a card as you see it; each tap is stamped with the clip clock. `/echo/` is the on-desk scoreboard
- **Pulls**: every card with its place in the video, its comp, and a pull-list download
- **Grade**: send a card to PSA or sell it raw, worked out from dated sold prices and PSA's fee. `/echo/#grade` is the desk version
- **Data**: comps feed, your numbers, sync, backup

Rules the app enforces:

- A price needs a sold median, a count, a date and a source. Without all four it reads `[NEED COMP]`. There is no field to type a price in.
- `?demo=1` uses made-up cards, never syncs, never exports.

Test: `npm install && npm test`. Sync test: `npm run test:sync` (needs a local Postgres, see `tests/supa-standin.js`).
