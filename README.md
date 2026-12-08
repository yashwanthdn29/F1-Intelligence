HEAD
# F1 Intelligence

F1 Intelligence is an educational motorsport analytics project. It combines a
React dashboard, a FastAPI service, a reproducible 2019–2026 results pipeline,
and an experimental finishing-position model.

## What it includes

- Driver and constructor standings, race summaries, and race-by-race analysis.
- Driver comparisons, a pit-stop strategy simulator, and a race-position model.
- Data ingestion from the [Jolpica F1 API](https://api.jolpi.ca/ergast/f1/).
- CSV-based processed data for the 2019–2026 seasons, with the dashboard
  defaulting to 2026.
- An interactive all-time Formula 1 car archive covering 1950–2026, including
  season entrants, chassis, engines, tyres, drivers, champions, and race
  calendars. The explorer searches Wikimedia Commons for matching chassis
  photos with reuse-compatible licenses and displays attribution; when none
  are found, it uses a clearly labeled team-livery illustration.
- A Random Forest model using starting grid and only prior driver results.
- Chronological evaluation on the last 20% of race rounds, compared with a
  starting-grid-position baseline.
- A season-rolling backtest trained on earlier seasons and evaluated separately
  on 2022–2026, with each fold compared against the same baseline.

The model is a learning and demonstration feature, not a reliable future-season
forecast. The live predictor uses 2024 data; the separate season-rolling
backtest measures whether the same approach generalizes to later seasons.

## Requirements

- Python 3.10 or later
- Node.js 20 or later
- Internet access when downloading or refreshing source data

## Setup on Windows

From the project root, create a Python environment and install backend
dependencies:

```powershell
py -3.13 -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r backend\requirements.txt
```

The processed 2019–2026 CSV files are included. To refresh them from the
Jolpica API:

```powershell
python data-science\ingestion\download_season_data.py --start-year 2019 --end-year 2026
python data-science\analysis\build_season_analysis.py --start-year 2019 --end-year 2026
```

The car archive is adapted from [F1DB](https://github.com/f1db/f1db), release
`v2026.23.0`, under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
Car photos are searched from Wikimedia Commons at runtime and loaded only when
the image metadata provides a reusable license and attribution. They require an
internet connection; the Commons source page and license are linked beside each
photo. The explorer falls back to an illustration when no matching image is
available.
To rebuild it from that release:

```powershell
curl.exe -fL https://github.com/f1db/f1db/releases/download/v2026.23.0/f1db-csv.zip -o data\raw\f1db-csv-v2026.23.0.zip
py data-science\ingestion\build_f1_car_archive.py --input data\raw\f1db-csv-v2026.23.0.zip
```

Start the API in one terminal:

```powershell
python -m uvicorn app.main:app --app-dir backend --reload
```

Install and start the frontend in another terminal:

```powershell
Set-Location frontend
npm install
npm run dev
```

Open the Vite URL shown in the terminal (normally `http://localhost:5173`).
The frontend defaults to `http://127.0.0.1:8000/api/analytics`; override it in
`frontend/.env.local` using the key in [frontend/.env.example](frontend/.env.example).
For another frontend origin, set `FRONTEND_ORIGINS` to a comma-separated list
of allowed origins before starting the API.

## API

- `GET /api/health` — service health
- `GET /api/analytics/drivers` — driver standings
- `GET /api/analytics/teams` — constructor standings
- `GET /api/analytics/races` — race summaries
- `GET /api/analytics/results` — race results
- `GET /api/analytics/prediction/model-info` — 2024 chronological holdout and
  2019–2026 season-rolling backtest metrics
- `POST /api/analytics/prediction/predict` — estimate for a driver, grid
  position, and 2024 round

The `drivers`, `teams`, `races`, and `results` endpoints accept an optional
`season` query parameter from 2019 to 2026; it defaults to 2026 (for example,
`GET /api/analytics/drivers?season=2026`).

Predictions are rejected when there are not enough earlier classified results.
The response identifies the latest training round and reports both model and
grid-baseline MAE so the estimate has context.

## Tests and checks

Run backend tests from the project root:

```powershell
$env:PYTHONPATH = "backend"
python -m unittest discover -s backend\tests -v
```

Run frontend checks:

```powershell
Set-Location frontend
npm run lint
npm run build
```

## Data notes

The model predicts classified finishing positions and excludes records without
a numeric grid or finish position. In particular, unclassified/DNF results are
not currently modeled as a separate outcome.

The multi-season evaluation trains each fold using only seasons before its test
season. Driver-form features for a race use only earlier race results, including
earlier rounds in that test season; the model itself is not refit during that
season. The 2024 live predictor still uses only 2024 data. The raw and processed
CSV files are kept under `data`; runtime caches and the SQLite metadata
database are ignored by Git.

# F1-Intelligence
AI-powered Formula 1 analytics, race prediction and strategy optimization platform.
1127cabfa508a2e7ac08c410b38b6b4b4f646e97
