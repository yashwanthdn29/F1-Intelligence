# F1 Intelligence

F1 Intelligence is an educational Formula 1 analytics application built with
React, TypeScript, FastAPI, and Python. It combines historical race analysis,
an experimental finishing-position model, a transparent pit-strategy simulator,
and an interactive archive of Formula 1 cars.

The application is intended for data exploration and portfolio demonstration.
It is not a live timing product, official championship service, or source of
race strategy recommendations.

## Screenshots

### Dashboard hero

![F1 Intelligence dashboard hero](./f1-intelligence-dashboard.png)

The application dashboard also includes a 2019–2026 season selector for
standings, race summaries, and race results.

## Features

- Season-aware driver and constructor standings, race summaries, classifications,
  position-change charts, and driver comparisons for 2019–2026.
- Explicit loading, connection-error, and empty-data states.
- A Random Forest finishing-position predictor with chronological evaluation
  and a starting-grid baseline.
- A pit-strategy simulator with Soft, Medium, and Hard compound labels,
  editable pace/degradation assumptions, stop-count comparisons, and time
  deltas against the selected plan.
- An all-time Formula 1 car archive covering 1950–2026. Its data is adapted
  from F1DB; car photos are requested from Wikimedia Commons only when reusable
  licensing and attribution are available, otherwise the explorer shows a
  labeled illustration.
- Reproducible scripts for downloading race results and building processed
  season CSVs.

## Technology and architecture

| Layer | Technologies |
| --- | --- |
| Frontend | React 19, TypeScript, Vite, Tailwind CSS, Recharts, Axios, Lucide |
| API | FastAPI, Pydantic, Python |
| Data and model | Pandas, scikit-learn, CSV |
| Source data | Jolpica F1 API, F1DB car archive |

```text
Jolpica API
    └── data-science/ingestion/download_season_data.py
          └── data/raw/f1_{season}_season_results.csv
                └── data-science/analysis/build_season_analysis.py
                      └── data/processed/*_{season}.csv
                            └── FastAPI analytics routes
                                  └── React dashboard
```

The car explorer consumes the generated `frontend/public/f1-car-history.json`
archive and queries Wikimedia Commons at runtime for licensed, chassis-matched
photos. Image lookup requires an internet connection.

## Data sources and coverage

- **Race results:** [Jolpica F1 API](https://api.jolpi.ca/ergast/f1/), an
  Ergast-compatible API. The ingestion script stores raw driver-race results;
  the analysis script derives the standings, race summaries, and position
  changes.
- **Car archive:** [F1DB](https://github.com/f1db/f1db), release
  `v2026.23.0`, adapted under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
- **Car photographs:** Wikimedia Commons. The explorer shows the source,
  license, and attribution when it finds a compatible image; it does not
  present the fallback illustration as a photograph.

Included processed race-result snapshots:

| Season | Rounds in snapshot | Driver-race records |
| ---: | ---: | ---: |
| 2019 | 21 | 420 |
| 2020 | 17 | 340 |
| 2021 | 22 | 440 |
| 2022 | 22 | 440 |
| 2023 | 22 | 440 |
| 2024 | 24 | 479 |
| 2025 | 24 | 479 |
| 2026 | 23 | 506 |

These are counts in the checked-in snapshots, not a promise that a season is
complete. The dashboard describes standings as points from the loaded records
through the latest included round. It does not label a points leader as a
confirmed season champion.

### Processed CSV columns

| File | Important columns |
| --- | --- |
| `driver_standings_{season}.csv` | `position`, `driver`, `driver_code`, `points`, `race_entries`, `wins`, `podiums` |
| `team_standings_{season}.csv` | `position`, `team`, `points`, `race_entries`, `wins`, `podiums` |
| `race_summary_{season}.csv` | `round`, `race_name`, `date`, `drivers`, `total_points`, `classified_finishers` |
| `driver_race_performance_{season}.csv` | `season`, `round`, `race_name`, `date`, `driver`, `driver_code`, `team`, `grid_position`, `finish_position`, `points`, `status`, `positions_gained` |

`positions_gained` is calculated as grid position minus classified finish
position. Missing or non-numeric grid and finish positions are excluded from
the finishing-position model; retirements are not modeled as a separate
prediction class.

## Machine-learning methodology and measured results

The model predicts a driver's **classified finishing position** with a
RandomForestRegressor. Its features are:

- Starting grid position, which is known after qualifying and before the race.
- Race round.
- The driver's average finishing position and points from prior races only.
- Driver and constructor identity, one-hot encoded.

Historical features are shifted so a race result never contributes to its own
prediction. The live predictor uses 2024 data only and fits using races before
the requested round. For evaluation, the 2024 holdout uses the final 20% of
available rounds (rounds 20–24). The rolling backtest tests 2022–2026, training
each fold only on seasons before the test season. Within a test season, earlier
race results may contribute to later races' driver-history features; the model
is not refit during that test season.

The pipeline downloads race classifications from Jolpica, coerces numeric
result columns, and builds the processed CSVs. Model preprocessing drops rows
missing required values and excludes non-positive grid/finish positions. It
then sorts results chronologically, creates shifted expanding driver averages,
and one-hot encodes driver and constructor names. A
`RandomForestRegressor` (200 trees, maximum depth 8, minimum leaf size 2,
random seed 42) is fitted on the training partition. A prediction request
supplies the driver, grid position, and round; only records before that round
are used for its training history.

The comparison baseline predicts finishing position using grid position
directly. MAE is the mean absolute finishing-position error; lower is better.
R² is reported for the Random Forest only.

| Evaluation | Test records | Random Forest MAE | Grid baseline MAE | Random Forest R² |
| --- | ---: | ---: | ---: | ---: |
| 2024 chronological holdout, rounds 20–24 | 98 | 3.488 | 3.541 | 0.411 |
| 2019–2026 rolling backtest, test seasons 2022–2026 | 2,315 | 3.497 | 3.460 | 0.418 |

The 2024 holdout is trained on 356 earlier driver-race records. Rolling-backtest
training data expands season by season and contains only seasons before each
fold.

The 2024 holdout is slightly better than the grid baseline, but the aggregate
multi-season backtest is worse. Results are mixed, so the project does **not**
claim that the model consistently outperforms starting grid. The model remains
an experiment, not a dependable forecast.

| Test season | Random Forest MAE | Grid baseline MAE |
| ---: | ---: | ---: |
| 2022 | 3.761 | 3.892 |
| 2023 | 3.339 | 3.763 |
| 2024 | 3.314 | 2.878 |
| 2025 | 3.230 | 3.319 |
| 2026 | 3.837 | 3.515 |

## Pit-stop simulator assumptions

The simulator compares zero through four stops and reports estimated total
minutes plus each plan's difference in seconds against the selected stop
count. Users can select a Soft, Medium, or Hard compound label and enter an
estimated pace offset and wear multiplier for the selected compound. Both
controls start at a neutral value (zero pace offset, one-times base wear);
selecting a different compound resets them to neutral. Users can also change
the base lap time, pit loss, race distance, and base degradation rate.

The compound name is a scenario label; the application does not assign a
compound-specific pace or wear advantage automatically. The project datasets
do not contain tyre compounds or stint telemetry, so compound effects must be
entered as user assumptions rather than fabricated data. The simulator also
omits fuel load, traffic, weather, safety cars, temperature, driver pace, and
team tactics. Its output is simulated time, not actual race data.

## Installation and running

Requirements: Python 3.10+, Node.js 20+, and npm. The current backend tests
were run with Python 3.13.

### 1. Install backend dependencies

Run from the repository root in PowerShell:

```powershell
py -3.13 -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r backend\requirements.txt
```

### 2. Start the API

In the first terminal, from the repository root:

```powershell
python -m uvicorn app.main:app --app-dir backend --reload
```

The API listens at `http://127.0.0.1:8000`. Interactive OpenAPI documentation
is available at `http://127.0.0.1:8000/docs`.

### 3. Start the frontend

In a second terminal:

```powershell
Set-Location frontend
npm install
npm run dev
```

Open the Vite URL (normally `http://localhost:5173`). The default API URL is
`http://127.0.0.1:8000/api/analytics`; configure another URL with
`frontend/.env.local`, based on `frontend/.env.example`. For a different
frontend origin, set `FRONTEND_ORIGINS` to a comma-separated list of allowed
origins before starting the API.

The API creates `data/processed/f1_intelligence.db` for a minimal metadata
table on startup. Analytics currently read the processed CSV files; this local
SQLite database is not a required source dataset and is ignored by Git.

## Refreshing the race data

The processed 2019–2026 CSVs are included. To download and rebuild a season
range, run these commands from the repository root:

```powershell
python data-science\ingestion\download_season_data.py --start-year 2019 --end-year 2026
python data-science\analysis\build_season_analysis.py --start-year 2019 --end-year 2026
```

Downloading requires internet access. Review the resulting files and source
coverage before treating an in-progress season's standings as final.

To rebuild the car archive from its documented F1DB release:

```powershell
curl.exe -fL https://github.com/f1db/f1db/releases/download/v2026.23.0/f1db-csv.zip -o data\raw\f1db-csv-v2026.23.0.zip
python data-science\ingestion\build_f1_car_archive.py --input data\raw\f1db-csv-v2026.23.0.zip
```

## API reference

Base URL: `http://127.0.0.1:8000`

| Method and path | Description |
| --- | --- |
| `GET /api/health` | Service health |
| `GET /api/analytics/drivers?season=2024` | Driver standings |
| `GET /api/analytics/teams?season=2024` | Constructor standings |
| `GET /api/analytics/races?season=2024` | Race summaries |
| `GET /api/analytics/results?season=2024` | Driver-race classifications |
| `GET /api/analytics/prediction/model-info` | Chronological holdout and rolling-backtest metrics |
| `POST /api/analytics/prediction/predict` | Experimental 2024 finishing-position estimate |

The four dashboard endpoints accept an integer `season` from 2019 through
2026. It defaults to 2026. Successful CSV responses include the selected
`season`, `count`, and `data` array; a missing CSV returns HTTP 503. Invalid
season values return HTTP 422.

Example prediction request:

```json
{
  "driver": "Max Verstappen",
  "grid_position": 1,
  "round": 20
}
```

The prediction endpoint accepts grid positions 1–20 and rounds 1–24, and
requires enough earlier classified results. It returns the estimated position,
training cutoff, training-record count, holdout metrics, and a cautionary note.
Predictions are tied to the 2024 dataset and are not forecasts for the selected
dashboard season.

## Tests and checks

From the repository root:

```powershell
$env:PYTHONPATH = "backend"
python -m unittest discover -s backend\tests -v
```

Frontend lint and production build:

```powershell
Set-Location frontend
npm run lint
npm run build
```

## Known limitations and next steps

- The Random Forest does not beat the grid baseline consistently across
  chronological validation.
- The predictor only uses 2024 training data and only predicts classified
  finishing positions.
- The simulator uses configurable, illustrative assumptions rather than tyre
  telemetry or strategy data.
- Race data is a checked-in snapshot, not live timing; season completeness must
  be assessed from the included rounds.
- Wikimedia photo search requires an internet connection and may fall back to
  an illustration when no reusable chassis-matched photo is found.

Potential improvements include adding sourced tyre-stint data, extending the
prediction target to model retirements, validating on future seasons as they
become available, and adding frontend automated interaction tests.
