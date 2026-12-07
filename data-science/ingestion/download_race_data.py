
import requests
import pandas as pd
from pathlib import Path

# Project directory
PROJECT_ROOT = Path(__file__).resolve().parents[2]
DATA_DIR = PROJECT_ROOT / "data" / "raw"
DATA_DIR.mkdir(parents=True, exist_ok=True)

# 2024 Bahrain Grand Prix race results
URL = "https://api.jolpi.ca/ergast/f1/2024/1/results.json?limit=100"

print("Fetching 2024 Bahrain Grand Prix results...")

response = requests.get(URL, timeout=30)
response.raise_for_status()

data = response.json()

races = data["MRData"]["RaceTable"]["Races"]

if not races:
    raise RuntimeError("No race data was returned by the API.")

race = races[0]
results = race["Results"]

# Convert API response into a table
records = []

for result in results:
    records.append({
        "season": race["season"],
        "round": race["round"],
        "race_name": race["raceName"],
        "date": race["date"],
        "driver": result["Driver"]["givenName"] + " " + result["Driver"]["familyName"],
        "driver_code": result["Driver"].get("code"),
        "team": result["Constructor"]["name"],
        "grid_position": result["grid"],
        "finish_position": result["position"],
        "points": result["points"],
        "status": result["status"]
    })

df = pd.DataFrame(records)

# Save results
output_file = DATA_DIR / "bahrain_2024_results.csv"
df.to_csv(output_file, index=False)

print("\nDownload successful!")
print("Race:", race["raceName"])
print("Season:", race["season"])
print("Drivers:", len(df))
print("Saved to:", output_file)

print("\nRace results:")
print(df.to_string(index=False))
