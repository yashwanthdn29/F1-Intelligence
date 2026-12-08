import { useEffect, useState } from "react";
import {
  ArrowUpRight,
  CarFront,
  ChevronDown,
  ChevronRight,
  CircleHelp,
  Gauge,
  Flag,
  Search,
  Trophy,
  Users
} from "lucide-react";
import "./Formula1CarExplorer.css";

interface ArchiveDriver {
  name: string;
  abbreviation: string;
  position: string;
  points: number | null;
  wins: number;
  podiums: number;
  poles: number;
}

interface ArchiveEngine {
  name: string;
  manufacturer: string | null;
  capacity: number | null;
  configuration: string | null;
  aspiration: string | null;
}

interface ArchiveCar {
  id: string;
  constructor: string;
  chassis: string;
  entrants: string[];
  drivers: Array<{
    name: string;
    abbreviation: string;
  }>;
  engines: ArchiveEngine[];
  tyres: string[];
  points: number;
  wins: number;
  podiums: number;
}

interface ArchiveRace {
  round: number;
  name: string;
  date: string | null;
  circuit: string;
  location: string | null;
  country: string;
  circuitType: string | null;
  lengthKm: number | null;
  turns: number | null;
  laps: number | null;
  distanceKm: number | null;
}

interface ArchiveSeason {
  year: number;
  driverChampion: {
    name: string;
    points: number | null;
  } | null;
  constructorChampion: {
    name: string;
    points: number | null;
  } | null;
  driverCount: number;
  constructorCount: number;
  carCount: number;
  raceCount: number;
  drivers: ArchiveDriver[];
  cars: ArchiveCar[];
  races: ArchiveRace[];
}

interface CarArchive {
  source: {
    name: string;
    release: string;
    url: string;
    license: string;
    licenseUrl: string;
    description: string;
  };
  seasons: ArchiveSeason[];
}

const PARTS = [
  {
    id: "front-wing",
    label: "Front wing",
    shortLabel: "FRONT WING",
    x: 90,
    y: 64,
    description:
      "Shapes airflow at the nose, generates front-end aerodynamic load and helps manage the air around the front wheels."
  },
  {
    id: "suspension",
    label: "Suspension",
    shortLabel: "SUSPENSION",
    x: 73,
    y: 63,
    description:
      "Links each wheel to the chassis, controlling wheel movement and helping the tyres stay in contact with the track."
  },
  {
    id: "cockpit",
    label: "Cockpit & safety cell",
    shortLabel: "COCKPIT",
    x: 47,
    y: 39,
    description: ""
  },
  {
    id: "floor",
    label: "Floor & sidepod",
    shortLabel: "FLOOR",
    x: 60,
    y: 62,
    description: ""
  },
  {
    id: "power-unit",
    label: "Power unit",
    shortLabel: "POWER UNIT",
    x: 55,
    y: 49,
    description: ""
  },
  {
    id: "rear-wing",
    label: "Rear wing",
    shortLabel: "REAR WING",
    x: 24,
    y: 42,
    description:
      "Creates rear aerodynamic load and helps balance the car. Its shape and adjustability depend on the rules of the selected season."
  }
] as const;

type CarPartId = (typeof PARTS)[number]["id"];

interface CarLivery {
  primary: string;
  secondary: string;
  accent: string;
}

const TEAM_LIVERIES: Array<{ names: string[]; livery: CarLivery }> = [
  { names: ["ferrari"], livery: { primary: "#d20a2e", secondary: "#f4c430", accent: "#fff1d2" } },
  { names: ["mclaren"], livery: { primary: "#ff8000", secondary: "#00a8e0", accent: "#f7f5ef" } },
  { names: ["mercedes"], livery: { primary: "#00b9a7", secondary: "#c5cbd0", accent: "#f4f6f7" } },
  { names: ["red bull"], livery: { primary: "#172b78", secondary: "#d71920", accent: "#f5c400" } },
  { names: ["racing bulls", "alpha tauri", "toro rosso"], livery: { primary: "#172b45", secondary: "#d71920", accent: "#dce4ec" } },
  { names: ["alpine"], livery: { primary: "#0878c9", secondary: "#f48ab8", accent: "#f6f1ed" } },
  { names: ["aston martin", "jaguar"], livery: { primary: "#00665e", secondary: "#b7d432", accent: "#d7e8d8" } },
  { names: ["audi"], livery: { primary: "#b30824", secondary: "#b7bcc2", accent: "#f6f2ec" } },
  { names: ["cadillac"], livery: { primary: "#15191e", secondary: "#c62032", accent: "#c5cbd1" } },
  { names: ["haas"], livery: { primary: "#e7e8e8", secondary: "#d71920", accent: "#232a32" } },
  { names: ["williams"], livery: { primary: "#0755a6", secondary: "#8bc5ef", accent: "#f3f5f7" } },
  { names: ["alfa romeo", "sauber"], livery: { primary: "#9b1024", secondary: "#20242b", accent: "#f2f0e9" } },
  { names: ["renault"], livery: { primary: "#f0ca22", secondary: "#15191e", accent: "#f4f2e8" } },
  { names: ["lotus"], livery: { primary: "#07583c", secondary: "#d8b63d", accent: "#f2eee0" } },
  { names: ["brabham"], livery: { primary: "#064a91", secondary: "#e5bd32", accent: "#f4f5f2" } },
  { names: ["tyrrell"], livery: { primary: "#08613c", secondary: "#e8e8e3", accent: "#f3f4ef" } },
  { names: ["benetton"], livery: { primary: "#143d93", secondary: "#42a85a", accent: "#f0ca25" } },
  { names: ["jordan"], livery: { primary: "#087a47", secondary: "#f0d323", accent: "#f5f3e8" } },
  { names: ["force india"], livery: { primary: "#f07a24", secondary: "#00a6a6", accent: "#f3f2ed" } },
  { names: ["racing point"], livery: { primary: "#ef82a3", secondary: "#18304e", accent: "#f7f2ed" } },
  { names: ["toyota"], livery: { primary: "#f5f4ee", secondary: "#d71920", accent: "#242a32" } },
  { names: ["bar"], livery: { primary: "#f3f2ec", secondary: "#d71920", accent: "#162c49" } },
  { names: ["minardi"], livery: { primary: "#171b22", secondary: "#d71920", accent: "#e2e4e6" } },
  { names: ["maserati"], livery: { primary: "#123d75", secondary: "#d2d8e0", accent: "#f2f1e9" } },
  { names: ["cooper"], livery: { primary: "#075b3a", secondary: "#d8b63d", accent: "#f3f1e7" } }
];

function getCarLivery(constructor: string, year: number): CarLivery {
  const normalized = constructor.toLowerCase();
  if (normalized.includes("lotus")) {
    return year >= 1972 && year <= 1986
      ? { primary: "#17191d", secondary: "#d6b43b", accent: "#f3f0e6" }
      : { primary: "#07583c", secondary: "#d8b63d", accent: "#f2eee0" };
  }

  if (normalized.includes("mclaren") && year >= 1997 && year < 2015) {
    return { primary: "#a9b5c3", secondary: "#c30d2e", accent: "#f5f6f5" };
  }

  const knownLivery = TEAM_LIVERIES.find(team =>
    team.names.some(name => normalized.includes(name))
  );
  if (knownLivery) return knownLivery.livery;

  let hash = 0;
  for (const character of constructor) {
    hash = (hash * 31 + character.charCodeAt(0)) >>> 0;
  }
  const hue = hash % 360;
  return {
    primary: `hsl(${hue} 68% 42%)`,
    secondary: `hsl(${(hue + 145) % 360} 76% 57%)`,
    accent: "#f3f4f2"
  };
}

function CarIllustration({ car, year }: { car: ArchiveCar; year: number }) {
  const livery = getCarLivery(car.constructor, year);
  const bodyPath =
    year < 1968
      ? "M176 275L245 258L315 239L386 225L449 215L524 208L605 211L681 218L761 229L846 239L921 244L1010 248L1108 264L1150 275L1144 285L1046 290L1005 301L921 299L903 279L838 280L758 287L674 285L595 281L508 287L418 286L375 301L315 300L291 286L176 289Z"
      : year < 1983
        ? "M170 276L246 256L324 238L393 223L455 211L520 205L582 206L649 212L722 222L804 233L886 240L972 245L1099 263L1150 276L1144 286L1047 290L1006 301L922 299L904 279L838 280L758 287L674 285L595 281L508 287L418 286L375 301L315 300L291 286L170 289Z"
        : year < 2017
          ? "M164 276L238 259L305 246L371 230L427 216L486 200L543 181Q578 166 617 180L668 199L730 207L798 215L859 230L914 231L991 239L1092 258L1146 272L1152 283L1054 288L1014 301L925 299L906 276L844 276L765 285L682 284L600 279L511 286L421 286L375 302L315 301L291 286L164 289Z"
          : "M158 276L235 260L307 247L376 230L430 216L484 201L535 178Q577 155 620 174L670 198L735 207L805 214L863 230L918 231L995 239L1094 258L1148 272L1155 283L1056 288L1015 301L926 299L907 276L844 276L765 285L682 284L599 279L511 286L421 286L375 302L315 301L291 286L158 289Z";
  const eraLabel =
    year < 1968
      ? "CLASSIC GRAND PRIX PROFILE"
      : year < 1983
        ? "WING-CAR ERA PROFILE"
        : year < 2017
          ? "HIGH-DOWNFORCE ERA PROFILE"
          : year < 2022
            ? "HYBRID ERA PROFILE"
            : "GROUND-EFFECT ERA PROFILE";

  return (
    <svg
      className="car-illustration"
      viewBox="0 0 1280 455"
      role="img"
      aria-label={`${year} ${car.constructor} ${car.chassis} illustrative Formula 1 car`}
    >
      <defs>
        <linearGradient id="f1-stage-bg" x1="0" x2="1" y1="0" y2="1">
          <stop offset="0%" stopColor="#18222d" />
          <stop offset="55%" stopColor="#0d131b" />
          <stop offset="100%" stopColor="#070a0f" />
        </linearGradient>
        <linearGradient id="f1-car-paint" x1="0" x2=".15" y1="0" y2="1">
          <stop offset="0%" stopColor={livery.accent} />
          <stop offset="18%" stopColor={livery.primary} />
          <stop offset="72%" stopColor={livery.primary} />
          <stop offset="100%" stopColor={livery.secondary} />
        </linearGradient>
        <linearGradient id="f1-wing-paint" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0%" stopColor={livery.accent} />
          <stop offset="100%" stopColor={livery.primary} />
        </linearGradient>
        <radialGradient id="f1-wheel-rim">
          <stop offset="0%" stopColor="#87919d" />
          <stop offset="48%" stopColor="#38414b" />
          <stop offset="100%" stopColor="#151a20" />
        </radialGradient>
      </defs>
      <rect width="1280" height="455" fill="url(#f1-stage-bg)" />
      <path d="M0 359H1280V455H0Z" fill="#080b10" opacity=".8" />
      <path d="M0 359H1280" stroke="#57616d" strokeOpacity=".42" />
      <path d="M0 386H1280" stroke="#2b343e" strokeDasharray="5 13" />
      <path d="M0 0H1280V122Q976 88 642 116T0 115Z" fill="#fff" opacity=".018" />
      <text x="46" y="48" className="car-illustration-kicker">
        {year} / {car.constructor.toUpperCase()}
      </text>
      <text x="46" y="78" className="car-illustration-model">
        {car.chassis}
      </text>
      <text x="1232" y="48" textAnchor="end" className="car-illustration-era">
        {eraLabel}
      </text>
      <ellipse cx="648" cy="352" rx="520" ry="27" fill="#000" opacity=".62" />

      <g aria-hidden="true">
        {[330, 938].map(x => (
          <g key={x} transform={`translate(${x} 292)`}>
            <ellipse rx="79" ry="99" fill="#080a0d" stroke="#303740" strokeWidth="9" />
            <ellipse rx="62" ry="81" fill="url(#f1-wheel-rim)" stroke="#727c87" strokeWidth="3" />
            <ellipse rx="43" ry="59" fill="#1c232b" stroke="#abb1b8" strokeOpacity=".7" strokeWidth="4" />
            <path d="M0-51V51M-38-31L38 31M38-31L-38 31" fill="none" stroke="#69737e" strokeWidth="7" />
            <circle r="13" fill="#11161d" stroke="#d4d8dc" strokeWidth="3" />
            <circle r="4" fill={livery.accent} />
          </g>
        ))}
        <path d="M274 249L356 274L430 232M278 286L369 285L449 259M875 232L916 273L1004 246M875 261L920 286L1000 288" fill="none" stroke="#aab3bd" strokeOpacity=".9" strokeWidth="5" />

        <path d={bodyPath} fill="url(#f1-car-paint)" stroke={livery.accent} strokeOpacity=".8" strokeWidth="3" strokeLinejoin="round" />
        <path d="M431 232Q501 204 552 197L617 198L669 214L752 224L817 239L770 263L655 269L551 267L458 273L407 258Z" fill={livery.secondary} opacity=".92" />
        <path d="M440 234Q539 206 612 213L716 228L814 244" fill="none" stroke={livery.accent} strokeWidth="8" strokeOpacity=".92" />
        <path d="M469 267L553 261L650 263L722 254" fill="none" stroke="#111820" strokeWidth="8" strokeOpacity=".78" />
        <path d="M535 179Q568 150 616 170L669 202L642 210L582 197L531 202Z" fill="#10151c" stroke={livery.accent} strokeWidth="3" />
        <path d="M554 179Q583 159 612 175L629 193L571 190Z" fill="#05080d" />
        {year >= 2018 && (
          <path d="M548 173Q587 139 633 168M588 156L592 194" fill="none" stroke="#c9d0d8" strokeWidth="9" strokeLinecap="round" />
        )}
        {year >= 1995 && year < 2018 && (
          <path d="M586 161L600 125L621 126L627 173" fill="none" stroke={livery.primary} strokeWidth="18" strokeLinejoin="round" />
        )}
        <path d="M238 224L252 174L365 174L356 188L267 188L263 232Z" fill="url(#f1-wing-paint)" stroke={livery.accent} strokeWidth="3" />
        <path d="M250 192H360M254 202H358" stroke={livery.secondary} strokeWidth="7" />
        <path d="M270 211L286 244M345 208L349 240" stroke="#bac2ca" strokeWidth="5" />
        <path d="M1050 274L1220 279L1211 292L1035 289Z" fill="url(#f1-wing-paint)" stroke={livery.accent} strokeWidth="3" />
        <path d="M1071 294L1233 299L1226 307L1053 303Z" fill={livery.secondary} stroke={livery.accent} strokeWidth="2" />
        <path d="M1103 288L1108 302M1190 291L1193 305" stroke="#bbc4ce" strokeWidth="4" />
        <path d="M406 276H906" stroke="#111820" strokeWidth="10" />
        <path d="M461 279L448 314M841 277L858 312" stroke="#c2cad2" strokeWidth="4" />
        <text x="655" y="251" textLength="148" lengthAdjust="spacingAndGlyphs" className="car-illustration-constructor">
          {car.constructor.toUpperCase()}
        </text>
        <path d="M184 281L211 278M1151 282L1198 284" stroke={livery.accent} strokeWidth="5" />
      </g>
    </svg>
  );
}

interface CommonsCarImage {
  imageUrl: string;
  sourceUrl: string;
  artist: string;
  licenseName: string;
  licenseUrl: string;
}

interface CommonsImageInfo {
  thumburl?: string;
  url?: string;
  descriptionurl?: string;
  extmetadata?: Record<string, { value?: string }>;
}

interface CommonsSearchPage {
  title: string;
  imageinfo?: CommonsImageInfo[];
}

interface CommonsSearchResponse {
  query?: {
    pages?: Record<string, CommonsSearchPage>;
  };
}

interface CarImageResult {
  key: string;
  status: "loading" | "found" | "not-found" | "error";
  image: CommonsCarImage | null;
}

const commonsImageCache = new Map<string, CommonsCarImage | null>();

function normalizeSearchText(value: string) {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

function plainMetadata(value: string) {
  return value
    .replace(/<[^>]*>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&#39;|&#039;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, " ")
    .trim();
}

function isReusableLicense(licenseName: string) {
  return /^CC BY(?:-SA)?\s+\d+(?:\.\d+)?$/i.test(licenseName)
    || /^(CC0|Public domain)(?:\s|$)/i.test(licenseName);
}

async function findCommonsCarImage(
  car: ArchiveCar,
  year: number,
  signal: AbortSignal
): Promise<CommonsCarImage | null> {
  const cacheKey = `${year}:${car.id}`;
  if (commonsImageCache.has(cacheKey)) {
    return commonsImageCache.get(cacheKey) ?? null;
  }

  const chassisName = normalizeSearchText(car.chassis);
  const constructorName = normalizeSearchText(car.constructor);
  const searchTerm = chassisName.includes(constructorName)
    ? car.chassis
    : `${car.constructor} ${car.chassis}`;
  const url = new URL("https://commons.wikimedia.org/w/api.php");
  url.search = new URLSearchParams({
    action: "query",
    format: "json",
    generator: "search",
    gsrsearch: `filetype:bitmap "${searchTerm}"`,
    gsrnamespace: "6",
    gsrlimit: "10",
    prop: "imageinfo",
    iiprop: "url|extmetadata",
    iiurlwidth: "1600",
    origin: "*"
  }).toString();

  const response = await fetch(url, { signal });
  if (!response.ok) {
    throw new Error(`Wikimedia Commons search failed with status ${response.status}.`);
  }

  const result = await response.json() as CommonsSearchResponse;
  const chassisTokens = chassisName.split(" ").filter(token => token.length > 1);
  const pages = Object.values(result.query?.pages ?? {});
  const candidates = pages.flatMap(page => {
    const info = page.imageinfo?.[0];
    if (!info) return [];

    const metadata = info.extmetadata ?? {};
    const description = plainMetadata(metadata.ImageDescription?.value ?? "");
    const categories = plainMetadata(metadata.Categories?.value ?? "");
    const searchableText = normalizeSearchText(
      `${page.title} ${description} ${categories}`
    );
    if (!chassisTokens.length || !chassisTokens.every(token => searchableText.includes(token))) {
      return [];
    }
    if (categories.toLowerCase().includes("personality rights warning")) {
      return [];
    }

    const licenseName = plainMetadata(metadata.LicenseShortName?.value ?? "");
    const artist = plainMetadata(metadata.Artist?.value ?? "");
    const licenseUrl = metadata.LicenseUrl?.value ?? "";
    const sourceUrl = info.descriptionurl ?? "";
    const imageUrl = info.thumburl ?? info.url ?? "";
    if (
      !isReusableLicense(licenseName)
      || !artist
      || !licenseUrl.startsWith("https://")
      || !sourceUrl.startsWith("https://commons.wikimedia.org/")
      || (
        !imageUrl.startsWith("https://thumb.wikimedia.org/")
        && !imageUrl.startsWith("https://upload.wikimedia.org/")
      )
    ) {
      return [];
    }

    const hasYear = searchableText.includes(String(year));
    const hasConstructor = searchableText.includes(constructorName);
    const score = Number(hasYear) + Number(hasConstructor);
    return [{
      score,
      image: { imageUrl, sourceUrl, artist, licenseName, licenseUrl }
    }];
  });

  candidates.sort((left, right) => right.score - left.score);
  const image = candidates[0]?.image ?? null;
  commonsImageCache.set(cacheKey, image);
  return image;
}

function describePart(
  partId: CarPartId,
  year: number,
  car: ArchiveCar
): string {
  const part = PARTS.find(item => item.id === partId);
  if (!part) return "";
  if (part.description) return part.description;

  if (partId === "cockpit") {
    return year >= 2018
      ? "The survival cell surrounds the driver. The titanium halo has been mandatory since 2018 and provides additional protection around the cockpit."
      : "The survival cell protects the driver. The halo was not yet mandatory in this season; cockpit protection relied on the safety structures required by that era's rules.";
  }

  if (partId === "floor") {
    return year >= 2022
      ? "The floor and its tunnels are central to ground-effect aerodynamics in this rules era, generating much of the car's downforce."
      : "The floor, diffuser and sidepods shape underbody airflow and cooling. Their designs follow the aerodynamic rules in force for this season.";
  }

  const engineNames = car.engines.map(engine => engine.name);
  return engineNames.length > 0
    ? `F1DB lists ${engineNames.join("; ")} for this car. The power unit converts fuel energy into performance and works with the car's transmission and energy systems.`
    : "The power unit supplies propulsion. Detailed engine specifications are not listed for this entry in the source archive.";
}

export function Formula1CarExplorer() {
  const [archive, setArchive] = useState<CarArchive | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [selectedYear, setSelectedYear] = useState(2026);
  const [selectedCarId, setSelectedCarId] = useState("");
  const [selectedPartId, setSelectedPartId] =
    useState<CarPartId>("front-wing");
  const [search, setSearch] = useState("");
  const [carImageResult, setCarImageResult] =
    useState<CarImageResult | null>(null);

  useEffect(() => {
    let active = true;

    const loadArchive = async () => {
      try {
        const response = await fetch("/f1-car-history.json");
        if (!response.ok) {
          throw new Error(
            `Car archive request failed with status ${response.status}.`
          );
        }

        const data = await response.json() as CarArchive;
        if (active) setArchive(data);
      } catch (loadError) {
        console.error("Could not load the F1 car archive:", loadError);
        if (active) {
          setError(
            "The historical car archive could not be loaded. Try refreshing the page."
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    };

    void loadArchive();
    return () => {
      active = false;
    };
  }, []);

  const season = archive?.seasons.find(item => item.year === selectedYear);
  const seasonYear = season?.year;
  const selectedCar = season?.cars.find(car => car.id === selectedCarId)
    ?? season?.cars[0];
  const normalizedSearch = search.trim().toLocaleLowerCase();
  const visibleCars = !season || !normalizedSearch
    ? season?.cars ?? []
    : season.cars.filter(car => [
      car.constructor,
      car.chassis,
      ...car.entrants,
      ...car.drivers.map(driver => driver.name)
    ].some(value => value.toLocaleLowerCase().includes(normalizedSearch)));
  const selectedPart = PARTS.find(part => part.id === selectedPartId)
    ?? PARTS[0];
  const selectedCarKey = season && selectedCar
    ? `${season.year}:${selectedCar.id}`
    : "";
  const activeImageResult = carImageResult?.key === selectedCarKey
    ? carImageResult
    : null;

  useEffect(() => {
    if (!selectedCar || seasonYear === undefined) return;

    const key = `${seasonYear}:${selectedCar.id}`;
    const controller = new AbortController();

    void findCommonsCarImage(selectedCar, seasonYear, controller.signal)
      .then(image => {
        if (!controller.signal.aborted) {
          setCarImageResult({
            key,
            image,
            status: image ? "found" : "not-found"
          });
        }
      })
      .catch(imageError => {
        if (controller.signal.aborted) return;
        console.error(
          `Could not find a licensed image for ${selectedCar.constructor} ${selectedCar.chassis}:`,
          imageError
        );
        setCarImageResult({ key, image: null, status: "error" });
      });

    return () => controller.abort();
  }, [selectedCar, seasonYear]);

  const changeSeason = (year: number) => {
    setSelectedYear(year);
    setSelectedCarId("");
    setSearch("");
  };

  return (
    <section className="panel f1-car-explorer" id="formula-1-cars">
      <div className="section-heading f1-car-heading">
        <div>
          <p className="eyebrow">THE FORMULA 1 ARCHIVE / 1950–2026</p>
          <h2>Formula 1 cars</h2>
          <p>
            Choose a season, explore every listed chassis and select a
            component to learn how it works.
          </p>
        </div>
        <span className="car-archive-mark" aria-hidden="true">
          <CarFront size={27} />
        </span>
      </div>

      <div className="car-year-toolbar">
        <label htmlFor="f1-archive-year">
          SEASON
          <span className="car-select-wrap">
            <select
              id="f1-archive-year"
              value={selectedYear}
              onChange={event => changeSeason(Number(event.target.value))}
              disabled={!archive}
            >
              {(archive?.seasons ?? []).map(item => (
                <option key={item.year} value={item.year}>
                  {item.year}
                </option>
              ))}
            </select>
            <ChevronDown size={16} aria-hidden="true" />
          </span>
        </label>

        <p>
          <span className="car-status-dot" />
          {loading
            ? "Loading season archive"
            : `${archive?.seasons.length ?? 0} seasons · 1950–2026`}
        </p>
      </div>

      {error && (
        <div className="car-archive-error" role="alert">
          <CircleHelp size={17} />
          {error}
        </div>
      )}

      {!error && loading && (
        <div className="car-archive-loading" role="status">
          <Gauge size={18} />
          Loading historical constructors, chassis, engines and race calendars…
        </div>
      )}

      {!error && !loading && season && (
        <>
          <div className="car-season-summary">
            <div className="car-season-title">
              <span>SEASON FILE</span>
              <strong>{season.year}</strong>
              <small>FORMULA ONE WORLD CHAMPIONSHIP</small>
            </div>
            <div className="car-season-stat">
              <span><Trophy size={14} /> DRIVER CHAMPION</span>
              <strong>{season.driverChampion?.name ?? "Not recorded"}</strong>
              <small>
                {season.driverChampion
                  ? `${season.driverChampion.points ?? "—"} championship points`
                  : "No champion listed in this archive"}
              </small>
            </div>
            <div className="car-season-stat">
              <span><Flag size={14} /> CONSTRUCTOR CHAMPION</span>
              <strong>
                {season.constructorChampion?.name ?? "Not awarded"}
              </strong>
              <small>
                {season.constructorChampion
                  ? `${season.constructorChampion.points ?? "—"} championship points`
                  : "The constructors' title began in 1958"}
              </small>
            </div>
            <div className="car-season-stat">
              <span><Users size={14} /> SEASON FIELD</span>
              <strong>
                {season.carCount} chassis · {season.driverCount} drivers
              </strong>
              <small>
                {season.constructorCount} constructors · {season.raceCount} races
              </small>
            </div>
          </div>

          <div className="car-catalog-heading">
            <div>
              <p className="eyebrow">GRID ARCHIVE / {season.year}</p>
              <h3>Cars and constructors</h3>
            </div>
            <label className="car-search">
              <Search size={15} aria-hidden="true" />
              <span className="visually-hidden">Search cars</span>
              <input
                type="search"
                placeholder="Search car, team or driver"
                value={search}
                onChange={event => setSearch(event.target.value)}
              />
            </label>
          </div>

          {visibleCars.length > 0 ? (
            <div className="car-catalog-grid">
              {visibleCars.map(car => (
                <button
                  className={`car-catalog-card${selectedCar?.id === car.id ? " is-selected" : ""}`}
                  key={car.id}
                  type="button"
                  aria-pressed={selectedCar?.id === car.id}
                  onClick={() => setSelectedCarId(car.id)}
                >
                  <span className="car-catalog-card-top">
                    <span>{car.constructor}</span>
                    <ChevronRight size={15} />
                  </span>
                  <strong>{car.chassis}</strong>
                  <small>
                    {car.drivers.length > 0
                      ? car.drivers.map(driver => driver.name).join(" · ")
                      : car.entrants.join(" · ")}
                  </small>
                  <span className="car-catalog-card-meta">
                    {car.engines[0]?.manufacturer ?? "Engine not listed"}
                    {car.engines[0]?.configuration
                      ? ` · ${car.engines[0].configuration}`
                      : ""}
                  </span>
                </button>
              ))}
            </div>
          ) : (
            <p className="car-empty-state">
              No cars match “{search}” in {season.year}.
            </p>
          )}

          {selectedCar && (
            <div className="selected-car-detail">
              <div className="car-diagram-panel">
                <div className="car-diagram-heading">
                  <div>
                    <span>SELECTED CHASSIS</span>
                    <h3>{selectedCar.chassis}</h3>
                    <p>{selectedCar.constructor} · {season.year}</p>
                  </div>
                  <span className="schematic-badge">
                    {activeImageResult?.image
                      ? "ARCHIVAL CAR PHOTO"
                      : activeImageResult?.status === "loading" || !activeImageResult
                        ? "SEARCHING LICENSED PHOTOS"
                        : "ILLUSTRATION FALLBACK"}
                  </span>
                </div>

                <div className="car-visual-frame">
                  {activeImageResult?.image ? (
                    <img
                      className="car-licensed-photo"
                      src={activeImageResult.image.imageUrl}
                      alt={`${season.year} ${selectedCar.constructor} ${selectedCar.chassis} Formula 1 car`}
                      loading="lazy"
                      referrerPolicy="no-referrer"
                      onError={() => setCarImageResult({
                        key: selectedCarKey,
                        image: null,
                        status: "error"
                      })}
                    />
                  ) : (
                    <CarIllustration car={selectedCar} year={season.year} />
                  )}
                  <div className="car-visual-vignette" aria-hidden="true" />
                  {PARTS.map(part => (
                    <button
                      key={part.id}
                      type="button"
                      className={`car-visual-hotspot${selectedPartId === part.id ? " is-active" : ""}`}
                      style={{ left: `${part.x}%`, top: `${part.y}%` }}
                      aria-label={`Show ${part.label} information`}
                      aria-pressed={selectedPartId === part.id}
                      onClick={() => setSelectedPartId(part.id)}
                    >
                      <span className="car-visual-hotspot-dot" aria-hidden="true" />
                      <span className="car-visual-hotspot-label">{part.shortLabel}</span>
                    </button>
                  ))}
                </div>
                <p className="car-visual-caption">
                  {activeImageResult?.image ? (
                    <>
                      Photo by {activeImageResult.image.artist} ·{" "}
                      <a
                        href={activeImageResult.image.licenseUrl}
                        target="_blank"
                        rel="noreferrer"
                      >
                        {activeImageResult.image.licenseName}
                      </a>{" "}
                      ·{" "}
                      <a
                        href={activeImageResult.image.sourceUrl}
                        target="_blank"
                        rel="noreferrer"
                      >
                        Source and attribution
                      </a>
                      . Hotspot positions are approximate.
                    </>
                  ) : activeImageResult?.status === "loading" || !activeImageResult ? (
                    "Searching Wikimedia Commons for an exact, reuse-licensed car photo; the illustration is shown meanwhile."
                  ) : activeImageResult.status === "not-found" ? (
                    "No exact reuse-licensed photo was found on Wikimedia Commons; showing the team-livery illustration."
                  ) : (
                    "Could not check Wikimedia Commons; showing the team-livery illustration."
                  )}
                </p>

                <div className="car-part-info" aria-live="polite">
                  <span>SELECTED COMPONENT</span>
                  <h4>{selectedPart.label}</h4>
                  <p>
                    {describePart(
                      selectedPartId,
                      season.year,
                      selectedCar
                    )}
                  </p>
                  <small>
                    Select a marker on the car illustration to inspect another part.
                  </small>
                </div>
              </div>

              <aside className="car-spec-panel">
                <div className="car-spec-panel-heading">
                  <span>TECHNICAL RECORD</span>
                  <Gauge size={17} />
                </div>
                <div className="car-spec-row">
                  <span>Chassis</span>
                  <strong>{selectedCar.chassis}</strong>
                </div>
                <div className="car-spec-row">
                  <span>Constructor</span>
                  <strong>{selectedCar.constructor}</strong>
                </div>
                <div className="car-spec-row">
                  <span>Season points</span>
                  <strong>{selectedCar.points}</strong>
                </div>
                <div className="car-spec-row">
                  <span>Race wins / podiums</span>
                  <strong>{selectedCar.wins} / {selectedCar.podiums}</strong>
                </div>
                <div className="car-spec-block">
                  <span>POWER UNIT</span>
                  {selectedCar.engines.length > 0 ? (
                    selectedCar.engines.map(engine => (
                      <p key={`${engine.manufacturer}-${engine.name}`}>
                        <strong>{engine.name}</strong>
                        <small>
                          {[
                            engine.manufacturer,
                            engine.capacity ? `${engine.capacity} L` : null,
                            engine.configuration,
                            engine.aspiration
                          ].filter(Boolean).join(" · ")}
                        </small>
                      </p>
                    ))
                  ) : (
                    <p className="car-spec-missing">
                      Engine detail not listed for this entry.
                    </p>
                  )}
                </div>
                <div className="car-spec-block">
                  <span>TYRE SUPPLIER</span>
                  <strong>
                    {selectedCar.tyres.length > 0
                      ? selectedCar.tyres.join(", ")
                      : "Not listed"}
                  </strong>
                </div>
                <div className="car-spec-block">
                  <span>SEASON ENTRANT</span>
                  <strong>
                    {selectedCar.entrants.length > 0
                      ? selectedCar.entrants.join(", ")
                      : "Not listed"}
                  </strong>
                </div>
                <div className="car-spec-block">
                  <span>SEASON DRIVERS</span>
                  <strong>
                    {selectedCar.drivers.length > 0
                      ? selectedCar.drivers.map(driver => driver.name).join(", ")
                      : "Not listed"}
                  </strong>
                </div>
              </aside>
            </div>
          )}

          <div className="car-history-details">
            <details>
              <summary>
                <span>
                  <Users size={16} />
                  {season.year} driver championship standings
                </span>
                <ChevronDown size={16} />
              </summary>
              <div className="car-table-wrap">
                <table className="car-history-table">
                  <thead>
                    <tr>
                      <th>POS</th>
                      <th>DRIVER</th>
                      <th>POINTS</th>
                      <th>WINS</th>
                      <th>PODIUMS</th>
                      <th>POLES</th>
                    </tr>
                  </thead>
                  <tbody>
                    {season.drivers.map(driver => (
                      <tr key={`${driver.position}-${driver.name}`}>
                        <td>{driver.position}</td>
                        <td>{driver.name}</td>
                        <td>{driver.points ?? "—"}</td>
                        <td>{driver.wins}</td>
                        <td>{driver.podiums}</td>
                        <td>{driver.poles}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </details>

            <details>
              <summary>
                <span>
                  <Flag size={16} />
                  Complete {season.year} race calendar ({season.raceCount} rounds)
                </span>
                <ChevronDown size={16} />
              </summary>
              <div className="car-calendar-list">
                {season.races.map(race => (
                  <article key={`${race.round}-${race.name}`}>
                    <span className="car-calendar-round">
                      R{String(race.round).padStart(2, "0")}
                    </span>
                    <div>
                      <strong>{race.name}</strong>
                      <small>
                        {[race.date, race.circuit, race.location, race.country]
                          .filter(Boolean)
                          .join(" · ")}
                      </small>
                    </div>
                    <span className="car-calendar-spec">
                      {[
                        race.lengthKm ? `${race.lengthKm} km` : null,
                        race.turns ? `${race.turns} turns` : null,
                        race.laps ? `${race.laps} laps` : null
                      ].filter(Boolean).join(" · ") || "Track details N/A"}
                    </span>
                  </article>
                ))}
              </div>
            </details>
          </div>

          <div className="car-archive-credit">
            <span>
              Historical chassis, entrants, power units, tyres, drivers and
              race records are adapted from{" "}
              <a href={archive?.source.url} target="_blank" rel="noreferrer">
                F1DB <ArrowUpRight size={12} />
              </a>
              {" "}under{" "}
              <a
                href={archive?.source.licenseUrl}
                target="_blank"
                rel="noreferrer"
              >
                {archive?.source.license} <ArrowUpRight size={12} />
              </a>.
            </span>
            <small>
              {archive?.source.release} · Historical specifications vary by
              entry; missing source fields are shown as not listed.
            </small>
          </div>
        </>
      )}
    </section>
  );
}
