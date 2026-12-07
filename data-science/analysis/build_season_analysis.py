import argparse
from pathlib import Path

import pandas as pd


PROJECT_ROOT = Path(__file__).resolve().parents[2]
RAW_DIR = PROJECT_ROOT / "data" / "raw"
OUTPUT_DIR = PROJECT_ROOT / "data" / "processed"
OUTPUT_DIR.mkdir(parents=True, exist_ok=True)


def build_season_analysis(season: int) -> None:
    input_file = RAW_DIR / f"f1_{season}_season_results.csv"
    if not input_file.exists():
        raise FileNotFoundError(
            f"Missing {input_file}. Run the season ingestion script first."
        )

    print(f"Building {season} Formula 1 season analysis...")
    frame = pd.read_csv(input_file)
    for column in ["points", "grid_position", "finish_position"]:
        frame[column] = pd.to_numeric(frame[column], errors="coerce")

    driver_standings = (
        frame.groupby(["driver", "driver_code"], dropna=False)
        .agg(
            points=("points", "sum"),
            race_entries=("race_name", "count"),
            wins=("finish_position", lambda values: (values == 1).sum()),
            podiums=("finish_position", lambda values: (values <= 3).sum()),
        )
        .reset_index()
        .sort_values(
            ["points", "wins", "podiums"],
            ascending=[False, False, False],
        )
    )
    driver_standings.insert(
        0, "position", range(1, len(driver_standings) + 1)
    )
    driver_standings.to_csv(
        OUTPUT_DIR / f"driver_standings_{season}.csv",
        index=False,
    )

    team_standings = (
        frame.groupby("team")
        .agg(
            points=("points", "sum"),
            race_entries=("race_name", "count"),
            wins=("finish_position", lambda values: (values == 1).sum()),
            podiums=("finish_position", lambda values: (values <= 3).sum()),
        )
        .reset_index()
        .sort_values(
            ["points", "wins", "podiums"],
            ascending=[False, False, False],
        )
    )
    team_standings.insert(
        0, "position", range(1, len(team_standings) + 1)
    )
    team_standings.to_csv(
        OUTPUT_DIR / f"team_standings_{season}.csv",
        index=False,
    )

    race_summary = (
        frame.groupby(["round", "race_name", "date"])
        .agg(
            drivers=("driver", "nunique"),
            total_points=("points", "sum"),
            classified_finishers=("finish_position", "count"),
        )
        .reset_index()
        .sort_values("round")
    )
    race_summary.to_csv(
        OUTPUT_DIR / f"race_summary_{season}.csv",
        index=False,
    )

    frame["positions_gained"] = (
        frame["grid_position"] - frame["finish_position"]
    )
    frame.to_csv(
        OUTPUT_DIR / f"driver_race_performance_{season}.csv",
        index=False,
    )

    print(
        f"Saved {len(frame)} driver-race results from "
        f"{frame['round'].nunique()} rounds."
    )
    print(driver_standings.head(10).to_string(index=False))


def parse_arguments() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Build processed F1 standings and race data."
    )
    parser.add_argument("--start-year", type=int, default=2024)
    parser.add_argument("--end-year", type=int, default=2024)
    arguments = parser.parse_args()
    if arguments.start_year > arguments.end_year:
        parser.error("--start-year must be less than or equal to --end-year")
    return arguments


def main() -> None:
    arguments = parse_arguments()
    for season in range(arguments.start_year, arguments.end_year + 1):
        build_season_analysis(season)


if __name__ == "__main__":
    main()
