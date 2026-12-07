
import pandas as pd
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parents[2]

file_path = (
    PROJECT_ROOT
    / "data"
    / "raw"
    / "bahrain_2024_results.csv"
)

df = pd.read_csv(file_path)

print("\n--- DATASET SHAPE ---")
print(df.shape)

print("\n--- COLUMN INFORMATION ---")
print(df.info())

print("\n--- MISSING VALUES ---")
print(df.isnull().sum())

print("\n--- TOP 3 FINISHERS ---")
print(
    df.sort_values("finish_position")
    [["driver", "team", "grid_position", "finish_position", "points"]]
    .head(3)
)

print("\n--- TEAM POINTS ---")
print(
    df.groupby("team")["points"]
    .sum()
    .sort_values(ascending=False)
)

print("\n--- GRID POSITION VS FINISH POSITION ---")
df["positions_gained"] = (
    df["grid_position"] - df["finish_position"]
)

print(
    df[["driver", "grid_position", "finish_position", "positions_gained"]]
    .sort_values("positions_gained", ascending=False)
    .head(10)
)
