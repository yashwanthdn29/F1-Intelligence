import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.api.routes import analytics


class DashboardCsvLoadingTests(unittest.TestCase):
    def test_dashboard_endpoint_loads_csv_without_model_dependencies(self):
        with tempfile.TemporaryDirectory() as temp_dir:
            data_dir = Path(temp_dir)
            (data_dir / "driver_standings_2026.csv").write_text(
                "driver,points,wins,podiums,team\n"
                "Example Driver,110.5,2,,Example Team\n",
                encoding="utf-8",
            )
            app = FastAPI()
            app.include_router(
                analytics.router,
                prefix="/api/analytics",
            )

            with patch.object(analytics, "DATA_DIR", data_dir):
                with TestClient(app) as client:
                    response = client.get("/api/analytics/drivers")

        self.assertEqual(response.status_code, 200)
        payload = response.json()
        self.assertEqual(payload["season"], 2026)
        self.assertEqual(payload["count"], 1)
        self.assertEqual(
            payload["data"][0],
            {
                "driver": "Example Driver",
                "points": 110.5,
                "wins": 2,
                "podiums": None,
                "team": "Example Team",
            },
        )


if __name__ == "__main__":
    unittest.main()
