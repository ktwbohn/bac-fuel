# BAC Fuel

Phone web page with gas and diesel prices in the Bohn Ag Consulting service area.

- `config.json`: centre point, radius (100 km at most) and the GasBuddy town buttons.
- `.github/workflows/update.yml`: gets prices from Cardog each morning and publishes the site to GitHub Pages.
- Needs a repository secret called `CARDOG_API_KEY` (free Cardog plan: 50 requests a month; this uses about 31).
- Run locally with `Start BAC Fuel.cmd` (http://localhost:8767).

GitHub pauses scheduled runs in a public repository after 60 days without activity. It can be turned back on from the Actions tab.
