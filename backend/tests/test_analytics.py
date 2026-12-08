import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import pandas as pd
from fastapi import FastAPI, HTTPException
from fastapi.testclient import TestClient

from app.api.routes import analytics


def write_prediction_fixtures(data_dir: Path, seasons: range) -> None:
    for season in seasons:
        records = []
        for round_number in range(1, 11):
            for driver_index in range(12):
                finish_position = (
                    (
                        driver_index
                        + round_number
                        + season
                        - 2021
                    )
                    % 12
                ) + 1
                records.append({
                    "season": season,
                    "round": round_number,
                    "race_name": f"Race {round_number}",
                    "date": f"{season}-03-{round_number:02d}",
                    "driver": f"Driver {driver_index:02d}",
                    "driver_code": f"D{driver_index:02d}",
                    "team": f"Team {driver_index % 3}",
                    "grid_position": driver_index + 1,
                    "finish_position": finish_position,
                    "points": max(0, 13 - finish_position),
                    "status": "Finished",
                })
        pd.DataFrame(records).to_csv(
            data_dir / f"driver_race_performance_{season}.csv",
            index=False,
        )


class PredictionModelTests(unittest.TestCase):
    def setUp(self):
        self.temp_dir = tempfile.TemporaryDirectory()
        self.data_dir = Path(self.temp_dir.name)
        write_prediction_fixtures(self.data_dir, range(2019, 2027))
        self.data_dir_patch = patch.object(
            analytics,
            "DATA_DIR",
            self.data_dir,
        )
        self.data_dir_patch.start()
        analytics._model_cache.clear()
        analytics._evaluation_cache = None

    def tearDown(self):
        analytics._model_cache.clear()
        analytics._evaluation_cache = None
        self.data_dir_patch.stop()
        self.temp_dir.cleanup()

    def test_driver_history_features_exclude_the_current_race(self):
        data = analytics.load_prediction_data()
        raw_data = pd.read_csv(
            self.data_dir / "driver_race_performance_2024.csv"
        )
        driver_rows = data[data["driver"] == "Driver 00"]
        first_result = raw_data.loc[
            (raw_data["driver"] == "Driver 00")
            & (raw_data["round"] == 1),
            "finish_position",
        ].iloc[0]
        second_race = driver_rows[driver_rows["round"] == 2].iloc[0]

        self.assertEqual(second_race["previous_avg_finish"], first_result)

    def test_validation_holds_out_later_rounds(self):
        evaluation = analytics.evaluate_prediction_model()

        self.assertEqual(evaluation.validation_rounds, [9, 10])
        self.assertGreaterEqual(evaluation.training_records, 30)
        self.assertGreater(evaluation.test_records, 0)
        self.assertGreaterEqual(evaluation.mae, 0)
        self.assertGreaterEqual(evaluation.baseline_mae, 0)

    def test_driver_form_carries_forward_only_from_prior_seasons(self):
        data = analytics.load_multi_season_prediction_data()
        previous_season_results = pd.read_csv(
            self.data_dir / "driver_race_performance_2019.csv"
        )
        previous_season_results = previous_season_results.loc[
            previous_season_results["driver"] == "Driver 00",
            "finish_position",
        ]
        first_race_next_season = data[
            (data["driver"] == "Driver 00")
            & (data["season"] == 2020)
            & (data["round"] == 1)
        ].iloc[0]

        self.assertAlmostEqual(
            first_race_next_season["previous_avg_finish"],
            previous_season_results.mean(),
        )

    def test_multi_season_backtest_trains_only_on_earlier_seasons(self):
        result = analytics.evaluate_multi_season_backtest()

        expected_test_seasons = list(range(2022, 2027))
        self.assertEqual(result["test_seasons"], expected_test_seasons)
        self.assertEqual(
            [
                fold["training_seasons"]
                for fold in result["folds"]
            ],
            [
                list(range(2019, season))
                for season in expected_test_seasons
            ],
        )
        self.assertGreater(result["aggregate"]["test_records"], 0)
        self.assertGreaterEqual(result["aggregate"]["mae"], 0)
        self.assertGreaterEqual(result["aggregate"]["baseline_mae"], 0)

    def test_model_info_exposes_multi_season_backtest_metrics(self):
        info = analytics.get_prediction_model_info()

        self.assertEqual(
            info["multi_season_backtest"]["test_seasons"],
            [2022, 2023, 2024, 2025, 2026],
        )
        self.assertIn(
            "baseline_mae",
            info["multi_season_backtest"]["aggregate"],
        )

    def test_prediction_model_uses_only_rounds_before_request(self):
        bundle = analytics.train_prediction_model(before_round=9)

        self.assertEqual(bundle.trained_through_round, 8)
        self.assertEqual(bundle.training_records, 84)
        self.assertTrue(
            (bundle.historical_data["round"] > 8).any(),
            "The fixture must include future rounds to detect leakage.",
        )

    def test_too_early_round_returns_actionable_validation_error(self):
        with self.assertRaises(HTTPException) as raised:
            analytics.train_prediction_model(before_round=2)

        self.assertEqual(raised.exception.status_code, 422)
        self.assertIn("30 prior driver-race records", raised.exception.detail)

    def test_prediction_response_reports_its_training_cutoff(self):
        result = analytics.predict_race_position(
            analytics.PredictionRequest(
                driver="Driver 00",
                grid_position=2,
                round=9,
            )
        )

        self.assertEqual(result["trained_through_round"], 8)
        self.assertEqual(result["round"], 9)
        self.assertGreaterEqual(result["training_records"], 30)
        self.assertIn("baseline_mae", result)


class DashboardSeasonEndpointTests(unittest.TestCase):
    ENDPOINTS = {
        "/drivers": "driver_standings",
        "/teams": "team_standings",
        "/races": "race_summary",
        "/results": "driver_race_performance",
    }

    def setUp(self):
        self.temp_dir = tempfile.TemporaryDirectory()
        self.data_dir = Path(self.temp_dir.name)
        self.data_dir_patch = patch.object(
            analytics,
            "DATA_DIR",
            self.data_dir,
        )
        self.data_dir_patch.start()

        for season in (2019, 2024, 2026):
            for filename_prefix in self.ENDPOINTS.values():
                pd.DataFrame([
                    {
                        "season": season,
                        "entry": f"{filename_prefix}-{season}-{index}",
                    }
                    for index in range(2)
                ]).to_csv(
                    self.data_dir
                    / f"{filename_prefix}_{season}.csv",
                    index=False,
                )

        app = FastAPI()
        app.include_router(
            analytics.router,
            prefix="/api/analytics",
        )
        self.client = TestClient(app)

    def tearDown(self):
        self.client.close()
        self.data_dir_patch.stop()
        self.temp_dir.cleanup()

    def test_endpoints_load_requested_season_data(self):
        for endpoint, filename_prefix in self.ENDPOINTS.items():
            for season in (2019, 2026):
                with self.subTest(endpoint=endpoint, season=season):
                    response = self.client.get(
                        f"/api/analytics{endpoint}",
                        params={"season": season},
                    )

                    self.assertEqual(response.status_code, 200)
                    payload = response.json()
                    self.assertEqual(payload["season"], season)
                    self.assertEqual(payload["count"], 2)
                    self.assertEqual(
                        payload["data"][0]["entry"],
                        f"{filename_prefix}-{season}-0",
                    )

    def test_endpoints_default_to_2026(self):
        for endpoint, filename_prefix in self.ENDPOINTS.items():
            with self.subTest(endpoint=endpoint):
                response = self.client.get(
                    f"/api/analytics{endpoint}"
                )

                self.assertEqual(response.status_code, 200)
                payload = response.json()
                self.assertEqual(payload["season"], 2026)
                self.assertEqual(payload["count"], 2)
                self.assertEqual(
                    payload["data"][0]["entry"],
                    f"{filename_prefix}-2026-0",
                )

    def test_invalid_season_values_return_validation_errors(self):
        invalid_requests = (
            ("/drivers", 2018),
            ("/teams", 2027),
            ("/races", "not-a-year"),
            ("/results", 2027),
        )
        for endpoint, season in invalid_requests:
            with self.subTest(endpoint=endpoint, season=season):
                response = self.client.get(
                    f"/api/analytics{endpoint}",
                    params={"season": season},
                )

                self.assertEqual(response.status_code, 422)

    def test_missing_season_file_preserves_load_csv_error(self):
        response = self.client.get(
            "/api/analytics/drivers",
            params={"season": 2025},
        )

        self.assertEqual(response.status_code, 503)
        self.assertEqual(
            response.json()["detail"],
            "Dataset not found: driver_standings_2025.csv",
        )


class PredictionApiTests(unittest.TestCase):
    def setUp(self):
        self.temp_dir = tempfile.TemporaryDirectory()
        self.data_dir = Path(self.temp_dir.name)
        write_prediction_fixtures(self.data_dir, range(2024, 2025))
        self.data_dir_patch = patch.object(
            analytics,
            "DATA_DIR",
            self.data_dir,
        )
        self.data_dir_patch.start()
        analytics._model_cache.clear()
        analytics._evaluation_cache = None

        app = FastAPI()
        app.include_router(
            analytics.router,
            prefix="/api/analytics",
        )
        self.client = TestClient(app)

    def tearDown(self):
        self.client.close()
        analytics._model_cache.clear()
        analytics._evaluation_cache = None
        self.data_dir_patch.stop()
        self.temp_dir.cleanup()

    def test_prediction_endpoint_returns_estimate_and_training_cutoff(self):
        response = self.client.post(
            "/api/analytics/prediction/predict",
            json={
                "driver": "Driver 00",
                "grid_position": 2,
                "round": 9,
            },
        )

        self.assertEqual(response.status_code, 200)
        payload = response.json()
        self.assertEqual(payload["season"], 2024)
        self.assertEqual(payload["round"], 9)
        self.assertEqual(payload["trained_through_round"], 8)
        self.assertGreaterEqual(payload["training_records"], 30)
        self.assertIn("model_mae", payload)
        self.assertIn("baseline_mae", payload)

    def test_prediction_endpoint_rejects_invalid_inputs(self):
        invalid_payloads = (
            {"driver": "", "grid_position": 1, "round": 5},
            {"driver": "Driver One", "grid_position": 0, "round": 5},
            {"driver": "Driver One", "grid_position": 21, "round": 5},
            {"driver": "Driver One", "grid_position": 1, "round": 25},
        )
        for payload in invalid_payloads:
            with self.subTest(payload=payload):
                response = self.client.post(
                    "/api/analytics/prediction/predict",
                    json=payload,
                )

                self.assertEqual(response.status_code, 422)

    def test_prediction_endpoint_rejects_round_without_prior_data(self):
        response = self.client.post(
            "/api/analytics/prediction/predict",
            json={
                "driver": "Driver 00",
                "grid_position": 1,
                "round": 2,
            },
        )

        self.assertEqual(response.status_code, 422)


if __name__ == "__main__":
    unittest.main()
