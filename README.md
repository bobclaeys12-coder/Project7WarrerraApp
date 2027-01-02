# Warera loot tracker

Shows, for every ongoing battle in [Warera](https://app.warera.io/), which loot you are on
track to get and how much more damage each higher tier needs. Unofficial and read-only.

- Loot goes by damage rank, both sides combined. The best item goes to rank 1, and so on until
  the pool is empty. The pool grows with total damage.
- Extra damage = damage of the lowest-ranked player holding a tier, minus yours, plus 1.
- Battles are ordered by the least extra damage per gold gained (average item price, minus that
  of the item you are already on track for).
- The number at a higher tier is the extra step only: the extra damage per extra gold compared
  with stopping at the tier below. If that lower tier is poor value itself, it counts from an
  even lower stop, or from what you have now, so a step never looks cheaper than it is.
- All data comes from Warera's public API (`api2.warera.io`). No login, token or server.
- Your username is stored only in your own browser.

```
npm install
npm run dev     # http://localhost:5174/Project7WarrerraApp/
npm test
npm run build
```

Every push to `main` publishes to GitHub Pages.
