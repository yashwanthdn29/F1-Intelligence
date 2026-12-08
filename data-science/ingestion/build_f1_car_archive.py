import argparse
import csv
import io
import json
import zipfile
from collections import defaultdict
from pathlib import Path


PROJECT_ROOT = Path(__file__).resolve().parents[2]
DEFAULT_OUTPUT = (
    PROJECT_ROOT
    / "frontend"
    / "public"
    / "f1-car-history.json"
)
F1DB_RELEASE = "v2026.23.0"
F1DB_SOURCE = "https://github.com/f1db/f1db"


def read_csv(archive: zipfile.ZipFile, filename: str) -> list[dict[str, str]]:
    with archive.open(filename) as source:
        text = io.TextIOWrapper(source, encoding="utf-8-sig", newline="")
        return list(csv.DictReader(text))


def number_or_none(value: str | None) -> int | float | None:
    if not value:
        return None

    try:
        number = float(value)
    except ValueError:
        return None

    return int(number) if number.is_integer() else number


def build_archive(source_zip: Path) -> dict[str, object]:
    with zipfile.ZipFile(source_zip) as archive:
        constructors = {
            row["id"]: row["name"]
            for row in read_csv(archive, "f1db-constructors.csv")
        }
        entrants = {
            row["id"]: row["name"]
            for row in read_csv(archive, "f1db-entrants.csv")
        }
        drivers = {
            row["id"]: {
                "name": row["name"],
                "abbreviation": row["abbreviation"],
            }
            for row in read_csv(archive, "f1db-drivers.csv")
        }
        chassis = {
            row["id"]: {
                "name": row["name"],
                "fullName": row["fullName"],
            }
            for row in read_csv(archive, "f1db-chassis.csv")
        }
        engine_manufacturers = {
            row["id"]: row["name"]
            for row in read_csv(
                archive,
                "f1db-engine-manufacturers.csv",
            )
        }
        engines = {
            row["id"]: {
                "name": row["fullName"],
                "capacity": number_or_none(row["capacity"]),
                "configuration": row["configuration"] or None,
                "aspiration": row["aspiration"]
                .replace("_", " ")
                .title()
                or None,
            }
            for row in read_csv(archive, "f1db-engines.csv")
        }
        tyre_manufacturers = {
            row["id"]: row["name"]
            for row in read_csv(
                archive,
                "f1db-tyre-manufacturers.csv",
            )
        }
        countries = {
            row["id"]: row["name"]
            for row in read_csv(archive, "f1db-countries.csv")
        }
        circuits = {
            row["id"]: row
            for row in read_csv(archive, "f1db-circuits.csv")
        }
        grands_prix = {
            row["id"]: row
            for row in read_csv(archive, "f1db-grands-prix.csv")
        }

        cars_by_season: dict[
            str,
            dict[tuple[str, str], dict[str, set[str]]],
        ] = defaultdict(dict)
        for row in read_csv(
            archive,
            "f1db-seasons-entrants-chassis.csv",
        ):
            key = (row["constructorId"], row["chassisId"])
            car = cars_by_season[row["year"]].setdefault(
                key,
                {
                    "entrants": set(),
                    "engineManufacturers": set(),
                },
            )
            car["entrants"].add(row["entrantId"])
            if row["engineManufacturerId"]:
                car["engineManufacturers"].add(
                    row["engineManufacturerId"]
                )

        engines_by_entry: dict[
            tuple[str, str],
            set[tuple[str, str]],
        ] = defaultdict(set)
        for row in read_csv(
            archive,
            "f1db-seasons-entrants-engines.csv",
        ):
            engines_by_entry[(row["year"], row["entrantId"])].add(
                (row["engineId"], row["engineManufacturerId"])
            )

        tyres_by_entry: dict[tuple[str, str], set[str]] = defaultdict(set)
        for row in read_csv(
            archive,
            "f1db-seasons-entrants-tyre-manufacturers.csv",
        ):
            tyres_by_entry[(row["year"], row["entrantId"])].add(
                row["tyreManufacturerId"]
            )

        drivers_by_entry: dict[tuple[str, str], set[str]] = defaultdict(set)
        for row in read_csv(
            archive,
            "f1db-seasons-entrants-drivers.csv",
        ):
            if row["testDriver"].lower() != "true":
                drivers_by_entry[(row["year"], row["entrantId"])].add(
                    row["driverId"]
                )

        constructor_stats = {}
        for row in read_csv(archive, "f1db-seasons-constructors.csv"):
            constructor_stats[(row["year"], row["constructorId"])] = {
                "points": number_or_none(row["totalPoints"]) or 0,
                "wins": number_or_none(row["totalRaceWins"]) or 0,
                "podiums": number_or_none(row["totalPodiums"]) or 0,
            }

        driver_stats = {}
        for row in read_csv(archive, "f1db-seasons-drivers.csv"):
            driver_stats[(row["year"], row["driverId"])] = {
                "wins": number_or_none(row["totalRaceWins"]) or 0,
                "podiums": number_or_none(row["totalPodiums"]) or 0,
                "poles": number_or_none(row["totalPolePositions"]) or 0,
            }

        driver_standings: dict[str, list[dict[str, str]]] = defaultdict(list)
        for row in read_csv(
            archive,
            "f1db-seasons-driver-standings.csv",
        ):
            driver_standings[row["year"]].append(row)

        constructor_standings: dict[str, list[dict[str, str]]] = defaultdict(list)
        for row in read_csv(
            archive,
            "f1db-seasons-constructor-standings.csv",
        ):
            constructor_standings[row["year"]].append(row)

        race_rows: dict[str, list[dict[str, str]]] = defaultdict(list)
        for row in read_csv(archive, "f1db-races.csv"):
            race_rows[row["year"]].append(row)

        years = sorted(
            {row["year"] for row in read_csv(archive, "f1db-seasons.csv")}
        )
        seasons = []

        for year in years:
            year_driver_standings = sorted(
                driver_standings[year],
                key=lambda row: int(row["positionDisplayOrder"]),
            )
            year_constructor_standings = sorted(
                constructor_standings[year],
                key=lambda row: int(row["positionDisplayOrder"]),
            )
            driver_champion_row = next(
                (
                    row for row in year_driver_standings
                    if row["championshipWon"].lower() == "true"
                ),
                None,
            )
            constructor_champion_row = next(
                (
                    row for row in year_constructor_standings
                    if row["championshipWon"].lower() == "true"
                ),
                None,
            )
            driver_champion = None
            if driver_champion_row:
                driver = drivers.get(driver_champion_row["driverId"], {})
                driver_champion = {
                    "name": driver.get("name", "Unknown driver"),
                    "points": number_or_none(
                        driver_champion_row["points"]
                    ),
                }

            constructor_champion = None
            if constructor_champion_row:
                constructor_id = constructor_champion_row["constructorId"]
                constructor_champion = {
                    "name": constructors.get(
                        constructor_id,
                        constructor_id.replace("-", " ").title(),
                    ),
                    "points": number_or_none(
                        constructor_champion_row["points"]
                    ),
                }

            season_drivers = []
            for row in year_driver_standings:
                driver_id = row["driverId"]
                driver = drivers.get(driver_id, {})
                stats = driver_stats.get((year, driver_id), {})
                season_drivers.append({
                    "name": driver.get("name", "Unknown driver"),
                    "abbreviation": driver.get("abbreviation", ""),
                    "position": row["positionText"],
                    "points": number_or_none(row["points"]),
                    "wins": stats.get("wins", 0),
                    "podiums": stats.get("podiums", 0),
                    "poles": stats.get("poles", 0),
                })

            season_cars = []
            for (constructor_id, chassis_id), car_data in cars_by_season[
                year
            ].items():
                entrant_ids = sorted(car_data["entrants"])
                car_drivers = sorted({
                    driver_id
                    for entrant_id in entrant_ids
                    for driver_id in drivers_by_entry[(year, entrant_id)]
                })
                car_engines = sorted({
                    (engine_id, manufacturer_id)
                    for entrant_id in entrant_ids
                    for engine_id, manufacturer_id
                    in engines_by_entry[(year, entrant_id)]
                })
                tyre_ids = sorted({
                    tyre_id
                    for entrant_id in entrant_ids
                    for tyre_id in tyres_by_entry[(year, entrant_id)]
                })
                chassis_data = chassis.get(chassis_id, {})
                constructor_name = constructors.get(
                    constructor_id,
                    constructor_id.replace("-", " ").title(),
                )
                stats = constructor_stats.get(
                    (year, constructor_id),
                    {"points": 0, "wins": 0, "podiums": 0},
                )

                season_cars.append({
                    "id": f"{year}-{constructor_id}-{chassis_id}",
                    "constructor": constructor_name,
                    "chassis": chassis_data.get(
                        "fullName",
                        chassis_data.get("name", chassis_id),
                    ),
                    "entrants": sorted(
                        entrants.get(entrant_id, entrant_id)
                        for entrant_id in entrant_ids
                    ),
                    "drivers": [
                        {
                            "name": drivers.get(driver_id, {}).get(
                                "name",
                                driver_id,
                            ),
                            "abbreviation": drivers.get(
                                driver_id,
                                {},
                            ).get("abbreviation", ""),
                        }
                        for driver_id in car_drivers
                    ],
                    "engines": [
                        {
                            **engines.get(
                                engine_id,
                                {"name": engine_id},
                            ),
                            "manufacturer": engine_manufacturers.get(
                                manufacturer_id,
                                None,
                            ),
                        }
                        for engine_id, manufacturer_id in car_engines
                    ],
                    "tyres": [
                        tyre_manufacturers[tyre_id]
                        for tyre_id in tyre_ids
                        if tyre_id in tyre_manufacturers
                    ],
                    **stats,
                })

            races = []
            for row in sorted(
                race_rows[year],
                key=lambda race: int(race["round"]),
            ):
                circuit = circuits.get(row["circuitId"], {})
                grand_prix = grands_prix.get(row["grandPrixId"], {})
                country_id = circuit.get(
                    "countryId",
                    grand_prix.get("countryId", ""),
                )
                races.append({
                    "round": int(row["round"]),
                    "name": grand_prix.get(
                        "fullName",
                        row["officialName"],
                    ),
                    "date": row["date"] or None,
                    "circuit": circuit.get(
                        "fullName",
                        row["circuitId"],
                    ),
                    "location": circuit.get("placeName") or None,
                    "country": countries.get(country_id, country_id),
                    "circuitType": row["circuitType"].replace(
                        "_",
                        " ",
                    ).title() or None,
                    "lengthKm": number_or_none(row["courseLength"]),
                    "turns": number_or_none(row["turns"]),
                    "laps": number_or_none(row["laps"]),
                    "distanceKm": number_or_none(row["distance"]),
                })

            season_cars.sort(
                key=lambda car: (
                    car["constructor"].casefold(),
                    car["chassis"].casefold(),
                )
            )
            seasons.append({
                "year": int(year),
                "driverChampion": driver_champion,
                "constructorChampion": constructor_champion,
                "driverCount": len(season_drivers),
                "constructorCount": len({
                    car["constructor"] for car in season_cars
                }),
                "carCount": len(season_cars),
                "raceCount": len(races),
                "drivers": season_drivers,
                "cars": season_cars,
                "races": races,
            })

    return {
        "source": {
            "name": "F1DB",
            "release": F1DB_RELEASE,
            "url": F1DB_SOURCE,
            "license": "CC BY 4.0",
            "licenseUrl": "https://creativecommons.org/licenses/by/4.0/",
            "description": (
                "Historical season, entrant, chassis, engine, tyre, driver "
                "and race data, adapted for this car-history explorer."
            ),
        },
        "seasons": seasons,
    }


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Build the all-time F1 car archive from an F1DB CSV zip."
    )
    parser.add_argument(
        "--input",
        type=Path,
        required=True,
        help="Path to the F1DB CSV release archive.",
    )
    parser.add_argument(
        "--output",
        type=Path,
        default=DEFAULT_OUTPUT,
        help=f"Output JSON path (default: {DEFAULT_OUTPUT}).",
    )
    args = parser.parse_args()

    archive = build_archive(args.input)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(
        json.dumps(archive, ensure_ascii=False, separators=(",", ":")),
        encoding="utf-8",
    )
    print(
        f"Wrote {len(archive['seasons'])} seasons to {args.output}"
    )


if __name__ == "__main__":
    main()
