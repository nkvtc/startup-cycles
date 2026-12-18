# Where are we in the startup cycle?

A one-page data report: what Y Combinator is funding now, how earlier themes rose and faded, how many companies reach an exit, and how the current market run compares with the dot-com and 2021 runs.

**Read it: https://nkvtc.github.io/startup-cycles/**

Everything on the page is generated from public data by one script, so anyone can rebuild it or refresh it later.

## Rebuild it

Needs Python 3.9 or newer. The only dependency is `openpyxl`.

```
python -m venv .venv
.venv\Scripts\python -m pip install -r requirements.txt      (Windows)
.venv/bin/python -m pip install -r requirements.txt          (macOS, Linux)

python pipeline/build.py             rebuild (downloads the sources on first run, then reuses data/raw/)
python pipeline/build.py --refresh   download the sources again, then rebuild
```

Then open `site/index.html` in a browser. No server is needed.

The build is deterministic: the same raw files always produce the same `site/data.js` and CSVs. `data/manifest.json` records where each raw file came from, when it was fetched and its SHA-256, and the build stops if a raw file no longer matches it.

The raw downloads are not in this repository, because they are other people's files. The first build fetches them. If a source has changed since the published snapshot, the build says so, and the numbers will differ from the published page; `data/processed/` holds the exact series behind the published charts.

## What is where

| Path | What it is |
|---|---|
| `pipeline/config.json` | Source URLs, theme definitions, market-run start dates. Change the analysis here. |
| `pipeline/build.py` | Downloads, caches and transforms the data. |
| `data/raw/` | The downloaded files, one folder per source. Created by the build, not stored in the repository. |
| `data/processed/` | Every series behind the charts, as CSV. |
| `data/manifest.json` | Provenance of the raw files. |
| `.github/workflows/pages.yml` | Publishes `site/` to GitHub Pages on every push to `main`. |
| `site/` | The report: `index.html` (text), `report.js` (wiring), `charts.js` (chart code), `style.css`, `data.js` (generated). |

## Changing the analysis

- **Themes.** Each entry in `themes` in `config.json` has a list of YC tags, optional industries and an optional keyword pattern. A company counts toward a theme if any of them matches. Add, remove or edit entries and rebuild.
- **Market runs.** `market_runs` sets the month each Nasdaq run is indexed from. The comparison is sensitive to these dates, so state them whenever you quote the chart.
- **First year shown.** `share_first_year` is the first YC class in the share charts. Earlier classes have fewer than 50 companies and are noisy.

## After a refresh, re-read the text

Numbers inside the text, the chart titles and the headline tiles are filled in from the data. The surrounding sentences in `site/index.html` are written by hand for the December 2026 data, for example "the fastest-growing theme is physical". After a refresh, check that those sentences still match the charts.

## Sources and limits

- **Y Combinator company directory**, through the [yc-oss/api](https://github.com/yc-oss/api) mirror. It lists companies that chose to be public, recent batches are still being filled in, and tags and descriptions reflect today rather than the time of the batch.
- **Monthly IPO statistics** from [Jay R. Ritter](https://site.warrington.ufl.edu/ritter/ipo-data/), University of Florida. Counts use his "net" definition, which leaves out SPACs, closed-end funds, penny stocks and similar listings.
- **Nasdaq Composite** and **federal funds rate** from [FRED](https://fred.stlouisfed.org/), Federal Reserve Bank of St. Louis.

The report does not include venture funding totals. The free machine-readable source for those, SEC Form D filings, requires a contact address in each request, so it is left as an extension.

Nothing in the report is investment advice. The market overlay shows resemblance between periods, not a forecast.

## Reusing this for another report

The pattern is: one config file, one build script that caches raw data and writes `site/data.js`, and a static page that reads it. To start a new report, copy the folder, replace the sources and transforms in `pipeline/`, and rewrite `site/index.html` and `site/report.js`. `site/charts.js` and `site/style.css` can be reused as they are.
