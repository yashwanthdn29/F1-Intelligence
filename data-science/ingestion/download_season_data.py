import argparse
import time
from pathlib import Path

import pandas as pd
import requests


PROJECT_ROOT = Path(__file__).resolve().parents[2]
DATA_DIR = PROJECT_ROOT / "data" / "raw"
DATA_DIR.mkdir(parents=True, exist_ok=True)

API_ROOT = "https://api.jolpi.ca/ergast/f1"
PAGE_SIZE = 100
MAX_ATTEMPTS = 5


def fetch_season_results(
    season: int,
    session: requests.Session,
) -> pd.DataFrame:
    all_results = []
    offset = 0
    total_results = None

    while total_results is None or offset < total_results:
        url = f"{API_ROOT}/{season}/results.json"
        response_data = None

        for attempt in range(1, MAX_ATTEMPTS + 1):
            try:
                response = session.get(
                    url,
                    params={"limit": PAGE_SIZE, "offset": offset},
                    timeout=30,
                )
                if response.status_code == 429:
                    wait_time = attempt * 5
                    print(f"Rate limited; retrying in {wait_time} seconds.")
                    time.sleep(wait_time)
                    continue
                response.raise_for_status()
                response_data = response.json()["MRData"]
                break
            except requests.RequestException as error:
                if attempt == MAX_ATTEMPTS:
                    raise RuntimeError(
                        f"Unable to download {season} results at offset "
                        f"{offset} after {MAX_ATTEMPTS} attempts."
                    ) from error
                time.sleep(attempt * 2)

        if response_data is None:
            raise RuntimeError(
                f"The API returned no data for {season} at offset {offset}."
            )

        total_results = int(response_data["total"])
        races = response_data["RaceTable"]["Races"]
        page_results = 0

        for race in races:
            for result in race.get("Results", []):
                all_results.append({
                    "season": season,
                    "round": int(race["round"]),
                    "race_name": race["raceName"],
                    "date": race["date"],
                    "driver": (
                        result["Driver"]["givenName"]
                        + " "
                        + result["Driver"]["familyName"]
                    ),
                    "driver_code": result["Driver"].get("code"),
                    "team": result["Constructor"]["name"],
                    "grid_position": result["grid"],
                    "finish_position": result["position"],
                    "points": result["points"],
                    "status": result["status"],
                })
                page_results += 1

        if page_results == 0 and offset < total_results:
            raise RuntimeError(
                f"The API returned no results for {season} at offset {offset}."
            )
        offset += page_results
        if offset < total_results:
            time.sleep(0.5)

    if not all_results:
        raise RuntimeError(f"No race results were available for {season}.")

    frame = pd.DataFrame(all_results)
    for column in ["points", "grid_position", "finish_position"]:
        frame[column] = pd.to_numeric(frame[column], errors="coerce")

    return frame


def parse_arguments() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Download Formula 1 race results from Jolpica."
    )
    parser.add_argument("--start-year", type=int, default=2024)
    parser.add_argument("--end-year", type=int, default=2024)
    arguments = parser.parse_args()
    if arguments.start_year > arguments.end_year:
        parser.error("--start-year must be less than or equal to --end-year")
    return arguments


def main() -> None:
    arguments = parse_arguments()
    session = requests.Session()
    session.headers.update({
        "User-Agent": "F1-Intelligence-Student-Project/1.0"
    })

    for season in range(arguments.start_year, arguments.end_year + 1):
        frame = fetch_season_results(season, session)
        output_file = DATA_DIR / f"f1_{season}_season_results.csv"
        frame.to_csv(output_file, index=False)
        print(
            f"{season}: saved {len(frame)} driver-race results across "
            f"{frame['round'].nunique()} rounds to {output_file}"
        )


if __name__ == "__main__":
    main()
