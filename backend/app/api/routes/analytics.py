
from __future__ import annotations

import csv
from dataclasses import dataclass
from math import ceil, isnan
from pathlib import Path
from typing import TYPE_CHECKING

from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel, Field

if TYPE_CHECKING:
    import pandas as pd
    from sklearn.ensemble import RandomForestRegressor

router = APIRouter()

PROJECT_ROOT = Path(__file__).resolve().parents[4]
DATA_DIR = PROJECT_ROOT / "data" / "processed"
BACKTEST_START_SEASON = 2019
BACKTEST_END_SEASON = 2026
MIN_BACKTEST_TRAIN_SEASONS = 3

NUMERIC_FEATURES = [
    "round",
    "grid_position",
    "previous_avg_finish",
    "previous_avg_points",
]
MIN_TRAINING_RECORDS = 30
REQUIRED_MODEL_COLUMNS = [
    "season",
    "driver",
    "team",
    "round",
    "grid_position",
    "finish_position",
    "points",
]


@dataclass
class PredictionModelBundle:
    model: RandomForestRegressor
    feature_columns: list[str]
    historical_data: pd.DataFrame
    training_records: int
    trained_through_round: int


@dataclass
class ModelEvaluation:
    mae: float
    baseline_mae: float
    r2: float
    test_records: int
    validation_rounds: list[int]
    training_records: int


_model_cache: dict[tuple[int, int], PredictionModelBundle] = {}
_evaluation_cache: tuple[int, ModelEvaluation] | None = None


def load_model_dependencies():
    try:
        import pandas as pd
        from sklearn.ensemble import RandomForestRegressor
        from sklearn.metrics import mean_absolute_error, r2_score
    except (ImportError, OSError, AttributeError) as error:
        raise HTTPException(
            status_code=503,
            detail=(
                "Prediction features are unavailable because pandas and "
                "scikit-learn could not be loaded."
            ),
        ) from error

    return pd, RandomForestRegressor, mean_absolute_error, r2_score


def parse_csv_value(value: str | None):
    if value is None or not value.strip():
        return None

    try:
        number = float(value)
    except ValueError:
        return value

    if isnan(number):
        return None
    if number.is_integer():
        return int(number)
    return number


def load_csv(filename: str):
    file_path = DATA_DIR / filename

    if not file_path.exists():
        raise HTTPException(
            status_code=503,
            detail=f"Dataset not found: {filename}"
        )

    with file_path.open("r", encoding="utf-8-sig", newline="") as csv_file:
        reader = csv.DictReader(csv_file)
        return [
            {
                key: parse_csv_value(value)
                for key, value in row.items()
                if key is not None
            }
            for row in reader
        ]

@router.get("/drivers")
def get_driver_standings(
    season: int = Query(2026, ge=2019, le=2026),
):
    data = load_csv(f"driver_standings_{season}.csv")
    return {
        "season": season,
        "count": len(data),
        "data": data
    }

@router.get("/teams")
def get_team_standings(
    season: int = Query(2026, ge=2019, le=2026),
):
    data = load_csv(f"team_standings_{season}.csv")
    return {
        "season": season,
        "count": len(data),
        "data": data
    }

@router.get("/races")
def get_race_summaries(
    season: int = Query(2026, ge=2019, le=2026),
):
    data = load_csv(f"race_summary_{season}.csv")
    return {
        "season": season,
        "count": len(data),
        "data": data
    }

@router.get("/results")
def get_race_results(
    season: int = Query(2026, ge=2019, le=2026),
):
    data = load_csv(f"driver_race_performance_{season}.csv")
    return {
        "season": season,
        "count": len(data),
        "data": data
    }

def prepare_prediction_data(df: pd.DataFrame) -> pd.DataFrame:
    pd, _, _, _ = load_model_dependencies()
    missing = [
        column for column in REQUIRED_MODEL_COLUMNS
        if column not in df.columns
    ]

    if missing:
        raise HTTPException(
            status_code=500,
            detail=f"Dataset is missing columns: {missing}"
        )

    for column in [
        "season",
        "round",
        "grid_position",
        "finish_position",
        "points",
    ]:
        df[column] = pd.to_numeric(df[column], errors="coerce")

    df = df.dropna(subset=REQUIRED_MODEL_COLUMNS).copy()
    df = df[
        (df["season"] > 0)
        & (df["round"] > 0)
        & (df["grid_position"] > 0)
        & (df["finish_position"] > 0)
    ].copy()

    if df.empty:
        raise HTTPException(
            status_code=503,
            detail="No classified race results are available for the model."
        )

    df = df.sort_values(
        ["season", "round", "driver"]
    ).reset_index(drop=True)

    df["previous_avg_finish"] = (
        df.groupby("driver")["finish_position"]
        .transform(lambda values: values.shift().expanding().mean())
    )
    df["previous_avg_points"] = (
        df.groupby("driver")["points"]
        .transform(lambda values: values.shift().expanding().mean())
    )

    return df.dropna(
        subset=["previous_avg_finish", "previous_avg_points"]
    ).copy()


def load_prediction_data() -> pd.DataFrame:
    pd, _, _, _ = load_model_dependencies()
    file_path = DATA_DIR / "driver_race_performance_2024.csv"
    if not file_path.exists():
        raise HTTPException(
            status_code=503,
            detail="Historical race dataset is missing."
        )
    return prepare_prediction_data(pd.read_csv(file_path))


def load_multi_season_prediction_data() -> pd.DataFrame:
    pd, _, _, _ = load_model_dependencies()
    frames = []
    missing_seasons = []
    for season in range(
        BACKTEST_START_SEASON,
        BACKTEST_END_SEASON + 1,
    ):
        file_path = DATA_DIR / f"driver_race_performance_{season}.csv"
        if not file_path.exists():
            missing_seasons.append(season)
            continue
        frames.append(pd.read_csv(file_path))

    if missing_seasons:
        raise HTTPException(
            status_code=503,
            detail=(
                "Multi-season backtest data is missing for seasons "
                f"{missing_seasons}. Run the documented ingestion and "
                "analysis commands for 2019–2026."
            )
        )

    return prepare_prediction_data(pd.concat(frames, ignore_index=True))


def build_feature_matrix(
    rows: pd.DataFrame,
    feature_columns: list[str] | None = None,
) -> pd.DataFrame:
    pd, _, _, _ = load_model_dependencies()
    numeric = rows[NUMERIC_FEATURES].reset_index(drop=True)
    categorical_features = pd.get_dummies(
        rows[["driver", "team"]].reset_index(drop=True),
        prefix=["driver", "team"],
        dtype=int
    )
    features = pd.concat([numeric, categorical_features], axis=1)
    if feature_columns is not None:
        features = features.reindex(columns=feature_columns, fill_value=0)
    return features


def fit_prediction_model(
    training_data: pd.DataFrame,
) -> tuple[RandomForestRegressor, list[str]]:
    _, RandomForestRegressor, _, _ = load_model_dependencies()
    features = build_feature_matrix(training_data)
    model = RandomForestRegressor(
        n_estimators=200,
        max_depth=8,
        min_samples_leaf=2,
        random_state=42,
        n_jobs=1
    )
    model.fit(features, training_data["finish_position"].reset_index(drop=True))
    return model, list(features.columns)


def train_prediction_model(before_round: int) -> PredictionModelBundle:
    file_path = DATA_DIR / "driver_race_performance_2024.csv"
    if not file_path.exists():
        raise HTTPException(
            status_code=503,
            detail="Historical race dataset is missing."
        )

    cache_key = (file_path.stat().st_mtime_ns, before_round)
    cached = _model_cache.get(cache_key)
    if cached is not None:
        return cached

    historical_data = load_prediction_data()
    training_data = historical_data[
        historical_data["round"] < before_round
    ].copy()

    if len(training_data) < MIN_TRAINING_RECORDS:
        raise HTTPException(
            status_code=422,
            detail=(
                f"Not enough pre-race history to predict round {before_round}. "
                "Choose a later round; at least 30 prior driver-race records "
                "are required."
            )
        )

    model, feature_columns = fit_prediction_model(training_data)
    bundle = PredictionModelBundle(
        model=model,
        feature_columns=feature_columns,
        historical_data=historical_data,
        training_records=len(training_data),
        trained_through_round=int(training_data["round"].max()),
    )
    _model_cache.clear()
    _model_cache[cache_key] = bundle
    return bundle


def evaluate_prediction_model() -> ModelEvaluation:
    global _evaluation_cache
    _, _, mean_absolute_error, r2_score = load_model_dependencies()

    file_path = DATA_DIR / "driver_race_performance_2024.csv"
    if not file_path.exists():
        raise HTTPException(
            status_code=503,
            detail="Historical race dataset is missing."
        )

    modified_at = file_path.stat().st_mtime_ns
    if _evaluation_cache is not None and _evaluation_cache[0] == modified_at:
        return _evaluation_cache[1]

    historical_data = load_prediction_data()
    rounds = sorted(
        int(round_number)
        for round_number in historical_data["round"].unique()
    )
    if len(rounds) < 3:
        raise HTTPException(
            status_code=503,
            detail="At least three race rounds are required for time-based validation."
        )

    holdout_count = max(1, ceil(len(rounds) * 0.2))
    validation_rounds = rounds[-holdout_count:]
    first_validation_round = validation_rounds[0]
    training_data = historical_data[
        historical_data["round"] < first_validation_round
    ].copy()
    validation_data = historical_data[
        historical_data["round"].isin(validation_rounds)
    ].copy()

    if len(training_data) < MIN_TRAINING_RECORDS or validation_data.empty:
        raise HTTPException(
            status_code=503,
            detail="Not enough race history for chronological model validation."
        )

    model, feature_columns = fit_prediction_model(training_data)
    validation_features = build_feature_matrix(
        validation_data,
        feature_columns
    )
    predictions = model.predict(validation_features)
    actual = validation_data["finish_position"]
    result = ModelEvaluation(
        mae=float(mean_absolute_error(actual, predictions)),
        baseline_mae=float(
            mean_absolute_error(actual, validation_data["grid_position"])
        ),
        r2=float(r2_score(actual, predictions)),
        test_records=len(validation_data),
        validation_rounds=validation_rounds,
        training_records=len(training_data),
    )
    _evaluation_cache = (modified_at, result)
    return result


def evaluate_multi_season_backtest() -> dict[str, object]:
    _, _, mean_absolute_error, r2_score = load_model_dependencies()
    historical_data = load_multi_season_prediction_data()
    seasons = sorted(
        int(season) for season in historical_data["season"].unique()
    )
    if len(seasons) <= MIN_BACKTEST_TRAIN_SEASONS:
        raise HTTPException(
            status_code=503,
            detail=(
                "At least four seasons are required for a multi-season "
                "backtest with three or more training seasons."
            )
        )

    fold_results = []
    all_actual = []
    all_predictions = []
    all_baseline_predictions = []

    for validation_season in seasons[MIN_BACKTEST_TRAIN_SEASONS:]:
        training_data = historical_data[
            historical_data["season"] < validation_season
        ].copy()
        validation_data = historical_data[
            historical_data["season"] == validation_season
        ].copy()

        if len(training_data) < MIN_TRAINING_RECORDS:
            raise HTTPException(
                status_code=503,
                detail=(
                    f"Not enough pre-season records to validate "
                    f"{validation_season}."
                )
            )

        model, feature_columns = fit_prediction_model(training_data)
        predictions = model.predict(
            build_feature_matrix(validation_data, feature_columns)
        )
        actual = validation_data["finish_position"]
        baseline = validation_data["grid_position"]
        training_seasons = sorted(
            int(season) for season in training_data["season"].unique()
        )
        fold_results.append({
            "season": validation_season,
            "training_seasons": training_seasons,
            "training_records": len(training_data),
            "test_records": len(validation_data),
            "mae": round(float(mean_absolute_error(actual, predictions)), 3),
            "baseline_mae": round(
                float(mean_absolute_error(actual, baseline)),
                3,
            ),
            "r2_score": round(float(r2_score(actual, predictions)), 3),
        })
        all_actual.extend(actual.tolist())
        all_predictions.extend(predictions.tolist())
        all_baseline_predictions.extend(baseline.tolist())

    return {
        "start_season": seasons[0],
        "end_season": seasons[-1],
        "test_seasons": [fold["season"] for fold in fold_results],
        "training_policy": (
            "Each test season is evaluated using only earlier seasons; "
            "driver form features use only earlier race results."
        ),
        "folds": fold_results,
        "aggregate": {
            "test_records": len(all_actual),
            "mae": round(
                float(mean_absolute_error(all_actual, all_predictions)),
                3,
            ),
            "baseline_mae": round(
                float(
                    mean_absolute_error(
                        all_actual,
                        all_baseline_predictions,
                    )
                ),
                3,
            ),
            "r2_score": round(
                float(r2_score(all_actual, all_predictions)),
                3,
            ),
        },
    }


def get_minimum_prediction_round(historical_data: pd.DataFrame) -> int:
    available_rounds = sorted(
        int(round_number)
        for round_number in historical_data["round"].unique()
    )
    for round_number in available_rounds:
        prior_records = historical_data[
            historical_data["round"] < round_number
        ]
        if len(prior_records) >= MIN_TRAINING_RECORDS:
            return round_number
    raise HTTPException(
        status_code=503,
        detail="Not enough prior race records are available for predictions."
    )


class PredictionRequest(BaseModel):
    driver: str = Field(min_length=2, max_length=100)
    grid_position: int = Field(ge=1, le=20)
    round: int = Field(ge=1, le=24)

@router.get("/prediction/model-info")
def get_prediction_model_info():
    evaluation = evaluate_prediction_model()
    historical_data = load_prediction_data()
    multi_season_backtest = evaluate_multi_season_backtest()

    return {
        "model": "Random Forest Regressor",
        "season": 2024,
        "training_records": evaluation.training_records,
        "test_records": evaluation.test_records,
        "mae": round(evaluation.mae, 3),
        "baseline_mae": round(evaluation.baseline_mae, 3),
        "r2_score": round(evaluation.r2, 3),
        "validation_method": "Chronological holdout by race round",
        "validation_rounds": evaluation.validation_rounds,
        "validation_start_round": evaluation.validation_rounds[0],
        "minimum_prediction_round": get_minimum_prediction_round(
            historical_data
        ),
        "multi_season_backtest": multi_season_backtest,
        "features": [
            "Starting grid position",
            "Race round",
            "Previous average finishing position",
            "Previous average points",
            "Driver identity",
            "Constructor identity"
        ],
        "note": (
            "The live predictor uses only 2024 data and is not a future-season "
            "forecast. The multi-season backtest is a retrospective "
            "generalization check, not a guarantee of future performance."
        )
    }

@router.post("/prediction/predict")
def predict_race_position(request: PredictionRequest):
    pd, _, _, _ = load_model_dependencies()
    bundle = train_prediction_model(request.round)
    df = bundle.historical_data

    driver_data = df[
        df["driver"].astype(str) == request.driver
    ]

    if driver_data.empty:
        raise HTTPException(
            status_code=404,
            detail="Driver not found in the 2024 dataset."
        )

    earlier_races = driver_data[
        driver_data["round"] < request.round
    ]
    if earlier_races.empty:
        raise HTTPException(
            status_code=422,
            detail=(
                f"No completed history is available for {request.driver} "
                f"before round {request.round}. Choose a later round."
            )
        )

    team = str(earlier_races.iloc[-1]["team"])
    prediction_row = pd.DataFrame([{
        "driver": request.driver,
        "team": team,
        "round": request.round,
        "grid_position": request.grid_position,
        "previous_avg_finish": float(earlier_races["finish_position"].mean()),
        "previous_avg_points": float(earlier_races["points"].mean()),
    }])
    features = build_feature_matrix(
        prediction_row,
        bundle.feature_columns
    )
    predicted_position = float(
        bundle.model.predict(features)[0]
    )
    evaluation = evaluate_prediction_model()

    return {
        "driver": request.driver,
        "team": team,
        "season": 2024,
        "round": request.round,
        "grid_position": request.grid_position,
        "trained_through_round": bundle.trained_through_round,
        "training_records": bundle.training_records,
        "estimated_finish_position": round(predicted_position, 1),
        "model": "Random Forest Regressor",
        "model_mae": round(evaluation.mae, 3),
        "baseline_mae": round(evaluation.baseline_mae, 3),
        "model_r2_score": round(evaluation.r2, 3),
        "note": (
            f"Trained only on races before round {request.round} and evaluated "
            "using a chronological holdout. This experimental model uses only "
            "2024 data and is not a future-season forecast."
        )
    }