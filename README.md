# BAC Fuel

Phone web page with Saskatchewan gas and diesel prices for Bohn Ag Consulting.

- Prices: Natural Resources Canada daily average retail prices, taxes included, for the cities in `config.json` (`nrcanLocations`: 12 Regina, 13 Saskatoon, 14 Prince Albert). Weekdays only. No key needed.
- `scripts/fetch_prices.py` writes `prices.json` (standard library Python only).
- `.github/workflows/update.yml` runs it twice each weekday, saves the prices in the repo and publishes the site to GitHub Pages.
- The GasBuddy buttons (`towns` in `config.json`) open live station prices for each town.
- Run locally with `Start BAC Fuel.cmd` (http://localhost:8767).
