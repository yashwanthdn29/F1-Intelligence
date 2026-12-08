import "./App.css";
import { useCallback, useEffect, useMemo, useState } from "react";
import axios from "axios";
import {
  Activity, Flag, Gauge, RefreshCw, Trophy, Users,
  TrendingUp, TrendingDown, Medal, CalendarDays,
  BrainCircuit, ChartNoAxesCombined, Timer, Zap,
  ChevronRight, Radio, Wrench, Layers, ArrowUpRight, CarFront
} from "lucide-react";
import {
  Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer,
  Tooltip, XAxis, YAxis
} from "recharts";
import { Formula1CarExplorer } from "./Formula1CarExplorer";

const API = (
  import.meta.env.VITE_API_URL || "http://127.0.0.1:8000/api/analytics"
).replace(/\/+$/, "");
const DEFAULT_DASHBOARD_SEASON = 2026;
const DASHBOARD_SEASONS = Array.from(
  { length: 8 },
  (_, index) => 2019 + index
);
const PREDICTION_SEASON = 2024;
type TyreCompound = "Soft" | "Medium" | "Hard";

interface Driver {
  driver: string;
  driver_code?: string;
  team: string;
  points: number;
  wins: number;
  podiums: number;
}

interface Team {
  team: string;
  points: number;
  wins: number;
  podiums: number;
}

interface Race {
  round: number;
  race_name: string;
  date: string;
  drivers: number;
  total_points: number;
  classified_finishers: number;
}

interface RaceResult {
  season: number;
  round: number;
  race_name: string;
  date: string;
  driver: string;
  driver_code?: string;
  team: string;
  grid_position: number | null;
  finish_position: number | null;
  points: number;
  status: string;
  positions_gained: number | null;
}

interface PredictionModelInfo {
  model: string;
  season: number;
  training_records: number;
  test_records: number;
  mae: number;
  baseline_mae: number;
  r2_score: number;
  validation_method: string;
  validation_rounds: number[];
  validation_start_round: number;
  minimum_prediction_round: number;
  multi_season_backtest: {
    start_season: number;
    end_season: number;
    test_seasons: number[];
    training_policy: string;
    folds: Array<{
      season: number;
      training_records: number;
      test_records: number;
      mae: number;
      baseline_mae: number;
    }>;
    aggregate: {
      test_records: number;
      mae: number;
      baseline_mae: number;
      r2_score: number;
    };
  };
  note: string;
}

interface PredictionResult {
  driver: string;
  team: string;
  season: number;
  round: number;
  grid_position: number;
  trained_through_round: number;
  training_records: number;
  estimated_finish_position: number;
  model: string;
  model_mae: number;
  baseline_mae: number;
  model_r2_score: number;
  note: string;
}

interface StrategyEstimate {
  stops: number;
  totalSeconds: number;
  totalMinutes: number;
  pitTime: number;
  tyrePenalty: number;
  compoundPaceTime: number;
  stints: number;
}

function estimateStrategy(
  laps: number,
  stops: number,
  baseLapTime: number,
  pitLoss: number,
  wearRate: number,
  compoundPaceOffset: number,
  compoundWearMultiplier: number
): StrategyEstimate {
  const lapCount = Math.max(1, Math.min(200, laps));
  const stopCount = Math.max(0, Math.min(10, stops));
  const stintCount = stopCount + 1;
  const shortStint = Math.floor(lapCount / stintCount);
  const longerStints = lapCount % stintCount;
  let tyrePenalty = 0;

  for (let index = 0; index < stintCount; index++) {
    const stintLength = shortStint + (index < longerStints ? 1 : 0);
    tyrePenalty +=
      wearRate *
      compoundWearMultiplier *
      (stintLength * (stintLength - 1)) / 2;
  }

  const pitTime = stopCount * pitLoss;
  const compoundPaceTime = lapCount * compoundPaceOffset;
  const totalSeconds =
    lapCount * baseLapTime +
    pitTime +
    tyrePenalty +
    compoundPaceTime;

  return {
    stops: stopCount,
    totalSeconds,
    totalMinutes: totalSeconds / 60,
    pitTime,
    tyrePenalty,
    compoundPaceTime,
    stints: stintCount
  };
}

function App() {
  const [dashboardSeason, setDashboardSeason] = useState(
    DEFAULT_DASHBOARD_SEASON
  );
  const [drivers, setDrivers] = useState<Driver[]>([]);
  const [predictionDrivers, setPredictionDrivers] = useState<Driver[]>([]);
  const [teams, setTeams] = useState<Team[]>([]);
  const [races, setRaces] = useState<Race[]>([]);
  const [results, setResults] = useState<RaceResult[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [refreshVersion, setRefreshVersion] = useState(0);
  const [driverOne, setDriverOne] = useState("");
  const [driverTwo, setDriverTwo] = useState("");
  const [selectedRound, setSelectedRound] = useState("1");

  // Pit-stop simulator inputs
  const [raceLaps, setRaceLaps] = useState(57);
  const [pitStops, setPitStops] = useState(2);
  const [baseLapTime, setBaseLapTime] = useState(90);
  const [pitLoss, setPitLoss] = useState(22);
  const [wearRate, setWearRate] = useState(0.06);
  const [tyreCompound, setTyreCompound] =
    useState<TyreCompound>("Medium");
  const [compoundPaceOffset, setCompoundPaceOffset] = useState(0);
  const [compoundWearMultiplier, setCompoundWearMultiplier] = useState(1);

  // Prediction state
  const [predictionDriver, setPredictionDriver] = useState("");
  const [predictionGrid, setPredictionGrid] = useState(1);
  const [predictionRound, setPredictionRound] = useState(1);
  const [predictionResult, setPredictionResult] =
    useState<PredictionResult | null>(null);
  const [modelInfo, setModelInfo] =
    useState<PredictionModelInfo | null>(null);
  const [modelInfoError, setModelInfoError] = useState("");
  const [predictionLoading, setPredictionLoading] = useState(false);
  const [predictionError, setPredictionError] = useState("");

  const fetchDashboardData = useCallback(
    (season: number) => Promise.all([
      axios.get<{ data: Driver[] }>(`${API}/drivers`, {
        params: { season }
      }),
      axios.get<{ data: Team[] }>(`${API}/teams`, {
        params: { season }
      }),
      axios.get<{ data: Race[] }>(`${API}/races`, {
        params: { season }
      }),
      axios.get<{ data: RaceResult[] }>(`${API}/results`, {
        params: { season }
      }),
      axios.get<{ data: Driver[] }>(`${API}/drivers`, {
        params: { season: PREDICTION_SEASON }
      })
    ]),
    []
  );

  const applyDashboardData = useCallback(
    ([driverResponse, teamResponse, raceResponse, resultResponse,
      predictionDriverResponse]:
      Awaited<ReturnType<typeof fetchDashboardData>>) => {
      const loadedDrivers = driverResponse.data.data;
      const loadedTeams = teamResponse.data.data;
      const loadedRaces = raceResponse.data.data;
      const loadedPredictionDrivers = predictionDriverResponse.data.data;

      setDrivers(loadedDrivers);
      setPredictionDrivers(loadedPredictionDrivers);
      setTeams(loadedTeams);
      setRaces(loadedRaces);
      setResults(resultResponse.data.data);

      setDriverOne(loadedDrivers[0]?.driver ?? "");
      setDriverTwo(loadedDrivers[1]?.driver ?? "");

      if (loadedPredictionDrivers.length > 0) {
        setPredictionDriver(
          (current: string) => current || loadedPredictionDrivers[0].driver
        );
      }

      setSelectedRound(
        loadedRaces[0] ? String(loadedRaces[0].round) : ""
      );
    },
    []
  );

  const loadModelInfo = async () => {
    try {
      const response = await axios.get<PredictionModelInfo>(
        `${API}/prediction/model-info`
      );

      setModelInfo(response.data);
      setModelInfoError("");
      setPredictionRound(response.data.validation_start_round);
    } catch (err) {
      console.error(
        "Model information could not be loaded:",
        err
      );
      const detail = axios.isAxiosError<{ detail?: string }>(err)
        ? err.response?.data?.detail
        : undefined;
      setModelInfoError(
        detail || "Model validation information is unavailable."
      );
    }
  };

  const refreshData = () => {
    setLoading(true);
    setError("");
    setModelInfoError("");
    setRefreshVersion(version => version + 1);
    void loadModelInfo();
  };

  const handleDashboardSeasonChange = (season: number) => {
    setLoading(true);
    setError("");
    setDashboardSeason(season);
  };

  const handleTyreCompoundChange = (compound: string) => {
    if (compound !== "Soft" && compound !== "Medium" && compound !== "Hard") {
      return;
    }

    setTyreCompound(compound);
    setCompoundPaceOffset(0);
    setCompoundWearMultiplier(1);
  };

  const handlePrediction = async () => {
    if (!predictionDriver) return;

    setPredictionLoading(true);
    setPredictionError("");
    setPredictionResult(null);

    try {
      const response = await axios.post<PredictionResult>(
        `${API}/prediction/predict`,
        {
          driver: predictionDriver,
          grid_position: predictionGrid,
          round: predictionRound
        }
      );

      setPredictionResult(response.data);
    } catch (err) {
      console.error(err);
      const detail = axios.isAxiosError<{ detail?: string }>(err)
        ? err.response?.data?.detail
        : undefined;
      setPredictionError(
        detail || "Prediction failed. Check that your backend is running."
      );
    } finally {
      setPredictionLoading(false);
    }
  };

  useEffect(() => {
    let active = true;
    const initializeDashboard = async () => {
      try {
        const responses = await fetchDashboardData(dashboardSeason);
        if (active) applyDashboardData(responses);
      } catch (err) {
        console.error(err);
        if (active) {
          setError(
            "Unable to load F1 data. Check that your backend is running."
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    };

    const initializeModelInfo = async () => {
      try {
        const response = await axios.get<PredictionModelInfo>(
          `${API}/prediction/model-info`
        );
        if (active) {
          setModelInfo(response.data);
          setModelInfoError("");
          setPredictionRound(response.data.validation_start_round);
        }
      } catch (err) {
        console.error("Model information could not be loaded:", err);
        const detail = axios.isAxiosError<{ detail?: string }>(err)
          ? err.response?.data?.detail
          : undefined;
        if (active) {
          setModelInfoError(
            detail || "Model validation information is unavailable."
          );
        }
      }
    };

    void initializeDashboard();
    void initializeModelInfo();
    return () => {
      active = false;
    };
  }, [
    applyDashboardData,
    dashboardSeason,
    fetchDashboardData,
    refreshVersion
  ]);

  const totalPoints = drivers.reduce(
    (sum, driver) => sum + Number(driver.points || 0),
    0
  );

  const champion = drivers[0];
  const constructorChampion = teams[0];
  const latestAvailableRound = races.reduce(
    (latest, race) => Math.max(latest, race.round),
    0
  );
  const backtestAggregate = modelInfo?.multi_season_backtest.aggregate;

  const selectedRace = races.find(
    race => String(race.round) === selectedRound
  );

  const raceResults = useMemo(
    () =>
      results
        .filter(
          result => String(result.round) === selectedRound
        )
        .sort(
          (a, b) =>
            (a.finish_position ?? 999) -
            (b.finish_position ?? 999)
        ),
    [results, selectedRound]
  );

  const comparisonDrivers = drivers.filter(
    driver =>
      driver.driver === driverOne ||
      driver.driver === driverTwo
  );

  const comparisonChart = comparisonDrivers.map(driver => ({
    name: driver.driver,
    Points: Number(driver.points || 0),
    Wins: Number(driver.wins || 0),
    Podiums: Number(driver.podiums || 0)
  }));

  const positionsChart = raceResults.map(result => ({
    name: result.driver_code || result.driver,
    Gained: Math.max(
      Number(result.positions_gained || 0),
      0
    ),
    Lost: Math.abs(
      Math.min(Number(result.positions_gained || 0), 0)
    )
  }));

  const strategy = useMemo(() => {
    return estimateStrategy(
      raceLaps,
      pitStops,
      baseLapTime,
      pitLoss,
      wearRate,
      compoundPaceOffset,
      compoundWearMultiplier
    );
  }, [
    raceLaps,
    pitStops,
    baseLapTime,
    pitLoss,
    wearRate,
    compoundPaceOffset,
    compoundWearMultiplier
  ]);

  const strategyComparisons = useMemo(
    () => [0, 1, 2, 3, 4].map(stops => {
      const estimate = estimateStrategy(
        raceLaps,
        stops,
        baseLapTime,
        pitLoss,
        wearRate,
        compoundPaceOffset,
        compoundWearMultiplier
      );
      return {
        ...estimate,
        strategy: `${stops} stops`,
        deltaSeconds: estimate.totalSeconds - strategy.totalSeconds
      };
    }),
    [
      raceLaps,
      baseLapTime,
      pitLoss,
      wearRate,
      compoundPaceOffset,
      compoundWearMultiplier,
      strategy.totalSeconds
    ]
  );

  if (loading) {
    return (
      <div className="loading-screen">
        <div className="loading-mark">
          <Flag size={30} />
        </div>

        <p className="eyebrow">F1 INTELLIGENCE</p>
        <h2>Preparing the race data</h2>

        <p className="muted">
          Connecting to the {dashboardSeason} season dataset...
        </p>

        <div className="loading-line">
          <span />
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="loading-screen">
        <div className="loading-mark error-mark">
          <Activity size={30} />
        </div>

        <p className="eyebrow">
          CONNECTION INTERRUPTED
        </p>

        <h2>Dashboard unavailable</h2>
        <p className="muted">{error}</p>

        <button
          onClick={refreshData}
          className="primary-button"
        >
          <RefreshCw size={16} />
          Try again
        </button>
      </div>
    );
  }

  return (
    <div className="app-shell">

      {/* TOP NAVIGATION */}
      <header className="topbar">
        <a className="brand" href="#overview">
          <span className="brand-mark">
            <Flag size={24} />
          </span>

          <span>
            <strong>
              F1 <b>INTELLIGENCE</b>
            </strong>

            <small>
              FORMULA 1 PERFORMANCE & RACE ANALYTICS
            </small>
          </span>
        </a>

        <div className="topbar-right">
          <label className="season-select-label" htmlFor="dashboard-season">
            <span>SEASON</span>
            <select
              id="dashboard-season"
              value={dashboardSeason}
              onChange={event =>
                handleDashboardSeasonChange(Number(event.target.value))
              }
            >
              {DASHBOARD_SEASONS.map(season => (
                <option key={season} value={season}>
                  {season}
                </option>
              ))}
            </select>
          </label>

          <span className="season-pill">
            <span className="status-dot" />
            HISTORICAL DATA / {dashboardSeason}
          </span>

          <button
            onClick={refreshData}
            className="refresh-button"
          >
            <RefreshCw size={15} />
            Refresh data
          </button>
        </div>
      </header>

      <div className="dashboard-layout">

        {/* SIDEBAR */}
        <aside className="sidebar">
          <p className="sidebar-label">RACE CONTROL</p>

          <a className="nav-link active" href="#overview">
            <Gauge size={17} />
            Overview
          </a>

          <a className="nav-link" href="#championship">
            <Trophy size={17} />
            Championship
          </a>

          <a className="nav-link" href="#comparison">
            <Users size={17} />
            Driver comparison
          </a>

          <a className="nav-link" href="#race-analysis">
            <Flag size={17} />
            Race analysis
          </a>

          <a className="nav-link" href="#formula-1-cars">
            <CarFront size={17} />
            Formula 1 cars
          </a>

          <p className="sidebar-label nav-spacer">
            PERFORMANCE LAB
          </p>

          <a className="nav-link" href="#predictor">
            <BrainCircuit size={17} />
            AI prediction
          </a>

          <a className="nav-link" href="#strategy">
            <Wrench size={17} />
            Pit strategy
          </a>

          <a className="nav-link" href="#standings">
            <Layers size={17} />
            Standings
          </a>

          <div className="sidebar-bottom">
            <div className="sidebar-status">
              <span className="status-dot" />
              SYSTEM ONLINE
            </div>

            <p>Historical season dataset</p>
            <strong>{dashboardSeason} SEASON</strong>
          </div>
        </aside>

        {/* MAIN DASHBOARD */}
        <main className="main-content">

          {/* HERO */}
          <section className="hero-panel" id="overview">
            <div className="hero-copy">
              <p className="eyebrow">
                <span className="eyebrow-line" />
                SEASON INTELLIGENCE / 01
              </p>

              <h1>
                THE DATA BEHIND
                <br />
                <span>EVERY SECOND.</span>
              </h1>

              <p className="hero-description">
                Explore driver performance, race outcomes
                and strategy through the lens of data.
              </p>

              <div className="hero-tags">
                <span>
                  <Radio size={13} />
                  HISTORICAL ANALYTICS
                </span>

                <span>
                  <ChartNoAxesCombined size={13} />
                  MACHINE LEARNING
                </span>

                <span>
                  <Timer size={13} />
                  STRATEGY SIMULATION
                </span>
              </div>
            </div>

            <div className="hero-graphic hero-photo">
              <video
                className="hero-video"
                autoPlay
                muted
                loop
                playsInline
                poster="/f1-race-poster.jpg"
                aria-label="Cinematic racing car footage"
              >
                <source
                  src="/f1-race-feature.mp4"
                  type="video/mp4"
                />
              </video>

              <div className="hero-photo-shade" />

              <div className="hero-photo-label">
                <span>RACE VISUALIZATION / {dashboardSeason}</span>
                <strong>PRECISION IN EVERY LAP</strong>
              </div>
            </div>

            <div className="hero-index">
              01 <span>/</span> 06
            </div>
          </section>

          {/* SEASON SNAPSHOT */}
          <div className="section-intro">
            <div>
              <p className="eyebrow">
                CHAMPIONSHIP SNAPSHOT
              </p>
              <h2>Season at a glance</h2>
            </div>

            <span className="section-note">
              {latestAvailableRound > 0
                ? `${dashboardSeason} DATA THROUGH ROUND ${latestAvailableRound} · JOLPICA API`
                : `${dashboardSeason} DATA · NO COMPLETED ROUNDS`}
            </span>
          </div>

          {latestAvailableRound === 0 && (
            <EmptyState
              message={`No race data is available for the ${dashboardSeason} season.`}
            />
          )}

          <section className="stats-grid">
            <StatCard
              icon={<Flag />}
              label="Grand Prix"
              value={races.length}
              index="01"
              season={dashboardSeason}
            />

            <StatCard
              icon={<Users />}
              label="Drivers"
              value={drivers.length}
              index="02"
              season={dashboardSeason}
            />

            <StatCard
              icon={<Gauge />}
              label="Constructors"
              value={teams.length}
              index="03"
              season={dashboardSeason}
            />

            <StatCard
              icon={<Trophy />}
              label="Driver points"
              value={totalPoints.toLocaleString()}
              index="04"
              season={dashboardSeason}
            />
          </section>

          <Formula1CarExplorer />

          {/* CHAMPION SPOTLIGHT */}
          <section className="leaders-grid">
            <div className="leader-card driver-leader">
              <div className="leader-top">
                <span className="leader-icon gold">
                  <Trophy size={17} />
                </span>

                <span>DRIVER LEADER</span>
                <span className="leader-rank">P1</span>
              </div>

              <p className="leader-kicker">CURRENT POINTS LEADER</p>

              <h3>{champion?.driver || "—"}</h3>

              <p className="leader-team">
                {champion?.team || `${dashboardSeason} season data`}
              </p>

              <div className="leader-score">
                <strong>{champion?.points ?? 0}</strong>
                <span>POINTS</span>
              </div>

              <div className="leader-bottom">
                <span>POINTS THROUGH ROUND {latestAvailableRound || "—"}</span>

                <span>
                  {champion?.wins ?? 0} WINS ·
                  {champion?.podiums ?? 0} PODIUMS
                </span>
              </div>
            </div>

            <div className="leader-card constructor-leader">
              <div className="leader-top">
                <span className="leader-icon red">
                  <Medal size={17} />
                </span>

                <span>CONSTRUCTOR LEADER</span>
                <span className="leader-rank">P1</span>
              </div>

              <p className="leader-kicker">
                CURRENT POINTS LEADER
              </p>

              <h3>
                {constructorChampion?.team || "—"}
              </h3>

              <p className="leader-team">
                {dashboardSeason} standings through Round{" "}
                {latestAvailableRound || "—"}
              </p>

              <div className="leader-score">
                <strong>
                  {constructorChampion?.points ?? 0}
                </strong>
                <span>POINTS</span>
              </div>

              <div className="leader-bottom">
                <span>POINTS THROUGH ROUND {latestAvailableRound || "—"}</span>

                <span>
                  {constructorChampion?.wins ?? 0} WINS ·
                  {constructorChampion?.podiums ?? 0} PODIUMS
                </span>
              </div>
            </div>
          </section>

          {/* DRIVER CHAMPIONSHIP */}
          <section className="panel" id="championship">
            <SectionHeading
              index="01"
              title="Driver standings"
              subtitle={`Top 10 drivers by recorded ${dashboardSeason} points through Round ${latestAvailableRound || "—"}`}
            />

            <div className="chart-wrap chart-tall">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={drivers.slice(0, 10)}
                  layout="vertical"
                  margin={{
                    left: 12,
                    right: 24,
                    top: 8,
                    bottom: 8
                  }}
                >
                  <CartesianGrid
                    strokeDasharray="3 5"
                    stroke="#252b36"
                    horizontal={false}
                  />

                  <XAxis
                    type="number"
                    stroke="#7f8998"
                    tick={{
                      fill: "#7f8998",
                      fontSize: 11
                    }}
                  />

                  <YAxis
                    dataKey="driver"
                    type="category"
                    width={125}
                    stroke="#7f8998"
                    tick={{
                      fill: "#c5cbd4",
                      fontSize: 11
                    }}
                  />

                  <Tooltip
                    contentStyle={{
                      background: "#111722",
                      border: "1px solid #343c49",
                      borderRadius: 10,
                      color: "#fff"
                    }}
                    cursor={{
                      fill: "rgba(255,255,255,.035)"
                    }}
                  />

                  <Bar
                    dataKey="points"
                    name="Race points"
                    fill="#ed2939"
                    radius={[0, 5, 5, 0]}
                    barSize={17}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </section>

          {/* DRIVER COMPARISON */}
          <section className="panel" id="comparison">
            <SectionHeading
              index="02"
              title="Driver head-to-head"
              subtitle="Compare season statistics across two drivers"
            />

            <div className="selector-row">
              <label>
                DRIVER ONE

                <select
                  value={driverOne}
                  onChange={e => setDriverOne(e.target.value)}
                >
                  {drivers.map(d => (
                    <option key={d.driver} value={d.driver}>
                      {d.driver}
                    </option>
                  ))}
                </select>
              </label>

              <span className="versus">VS</span>

              <label>
                DRIVER TWO

                <select
                  value={driverTwo}
                  onChange={e => setDriverTwo(e.target.value)}
                >
                  {drivers.map(d => (
                    <option key={d.driver} value={d.driver}>
                      {d.driver}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="comparison-cards">
              {comparisonDrivers.map((driver, i) => (
                <div
                  key={driver.driver}
                  className="comparison-card"
                >
                  <div className="comparison-card-top">
                    <span className={`driver-chip chip-${i}`}>
                      {driver.driver_code || `0${i + 1}`}
                    </span>

                    <span>{driver.team}</span>
                  </div>

                  <h3>{driver.driver}</h3>

                  <div className="mini-metrics">
                    <Metric
                      label="Points"
                      value={driver.points}
                    />

                    <Metric
                      label="Wins"
                      value={driver.wins}
                    />

                    <Metric
                      label="Podiums"
                      value={driver.podiums}
                    />
                  </div>
                </div>
              ))}
            </div>

            {drivers.length === 0 && (
              <EmptyState message="No driver standings are available for this season." />
            )}

            <div className="chart-wrap chart-medium">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={comparisonChart}
                  margin={{
                    top: 12,
                    right: 12,
                    left: 0,
                    bottom: 4
                  }}
                >
                  <CartesianGrid
                    strokeDasharray="3 5"
                    stroke="#252b36"
                  />

                  <XAxis
                    dataKey="name"
                    stroke="#7f8998"
                    tick={{
                      fill: "#b9c1cc",
                      fontSize: 11
                    }}
                  />

                  <YAxis
                    stroke="#7f8998"
                    tick={{
                      fill: "#7f8998",
                      fontSize: 11
                    }}
                  />

                  <Tooltip
                    contentStyle={{
                      background: "#111722",
                      border: "1px solid #343c49",
                      borderRadius: 10,
                      color: "#fff"
                    }}
                  />

                  <Legend />

                  <Bar
                    dataKey="Points"
                    fill="#ed2939"
                    radius={[4, 4, 0, 0]}
                  />

                  <Bar
                    dataKey="Wins"
                    fill="#e9b949"
                    radius={[4, 4, 0, 0]}
                  />

                  <Bar
                    dataKey="Podiums"
                    fill="#7294bd"
                    radius={[4, 4, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </section>

          {/* RACE ANALYSIS */}
          <section className="panel" id="race-analysis">
            <SectionHeading
              index="03"
              title="Race control"
              subtitle="Grand Prix classifications and grid-to-finish position changes"
            />

            <div className="race-toolbar">
              <div className="race-select-label">
                <CalendarDays size={17} />
                <span>SELECT GRAND PRIX</span>
              </div>

              {races.length === 0 && (
                <EmptyState message="No race rounds are available for this season." />
              )}
              {races.length > 0 && raceResults.length === 0 && (
                <EmptyState message="No classification results are available for this round." />
              )}

              <select
                value={selectedRound}
                disabled={races.length === 0}
                onChange={e => setSelectedRound(e.target.value)}
              >
                {races.map(race => (
                  <option
                    key={race.round}
                    value={String(race.round)}
                  >
                    Round {race.round} — {race.race_name}
                  </option>
                ))}
              </select>

              {selectedRace && (
                <span className="race-date">
                  {selectedRace.date}
                </span>
              )}
            </div>

            {selectedRace && (
              <div className="race-summary-grid">
                <Metric
                  label="Grand Prix"
                  value={selectedRace.race_name}
                />

                <Metric
                  label="Drivers listed"
                  value={raceResults.length}
                />

                <Metric
                  label="Classified finishers"
                  value={selectedRace.classified_finishers}
                />
              </div>
            )}

            <div className="subheading-row">
              <h3>POSITION CHANGES</h3>
              <span>PLACES GAINED / LOST</span>
            </div>

            <div className="chart-wrap chart-medium">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={positionsChart}
                  margin={{
                    top: 8,
                    right: 12,
                    left: 0,
                    bottom: 4
                  }}
                >
                  <CartesianGrid
                    strokeDasharray="3 5"
                    stroke="#252b36"
                  />

                  <XAxis
                    dataKey="name"
                    stroke="#7f8998"
                    tick={{
                      fill: "#aeb7c4",
                      fontSize: 10
                    }}
                  />

                  <YAxis
                    stroke="#7f8998"
                    tick={{
                      fill: "#7f8998",
                      fontSize: 11
                    }}
                  />

                  <Tooltip
                    contentStyle={{
                      background: "#111722",
                      border: "1px solid #343c49",
                      borderRadius: 10,
                      color: "#fff"
                    }}
                  />

                  <Legend />

                  <Bar
                    dataKey="Gained"
                    fill="#42b883"
                    radius={[4, 4, 0, 0]}
                  />

                  <Bar
                    dataKey="Lost"
                    fill="#ed5360"
                    radius={[4, 4, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>

            <div className="subheading-row">
              <h3>OFFICIAL CLASSIFICATION DATA</h3>
              <span>{raceResults.length} RECORDS</span>
            </div>

            <div className="table-scroll">
              <table className="data-table">
                <thead>
                  <tr>
                    {[
                      "Finish",
                      "Driver",
                      "Constructor",
                      "Grid",
                      "Change",
                      "Points",
                      "Status"
                    ].map(h => (
                      <th key={h}>{h}</th>
                    ))}
                  </tr>
                </thead>

                <tbody>
                  {raceResults.length === 0 ? (
                    <tr>
                      <td className="empty-table" colSpan={7}>
                        No classification records are available for this round.
                      </td>
                    </tr>
                  ) : (
                    raceResults.map(result => (
                      <tr key={`${result.driver}-${result.round}`}>
                        <td className="position-cell">
                          {result.finish_position ?? "—"}
                        </td>

                        <td>
                          <strong>{result.driver}</strong>
                          <small>{result.driver_code}</small>
                        </td>

                        <td>{result.team}</td>

                        <td>
                          {result.grid_position ?? "—"}
                        </td>

                        <td>
                          <PositionChange
                            value={result.positions_gained}
                          />
                        </td>

                        <td className="points-cell">
                          {result.points}
                        </td>

                        <td>
                          <span className="status-tag">
                            {result.status}
                          </span>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>

          {/* AI PREDICTOR */}
          <section
            className="panel feature-panel"
            id="predictor"
          >
            <div className="feature-heading">
              <div className="feature-icon purple">
                <BrainCircuit size={21} />
              </div>

              <div>
                <p className="eyebrow purple-text">
                  PERFORMANCE LAB / 01
                </p>

                <h2>AI race position predictor</h2>

                <p>
                  This experimental model uses {PREDICTION_SEASON} race data,
                  separate from the {dashboardSeason} dashboard dataset.
                </p>
              </div>

              <span className="feature-code">
                ML / RF-2024
              </span>
            </div>

            <div className="prediction-form">
              <label>
                DRIVER

                <select
                  value={predictionDriver}
                  onChange={e =>
                    setPredictionDriver(e.target.value)
                  }
                >
                  <option value="">Select driver</option>

                  {predictionDrivers.map(driver => (
                    <option
                      key={driver.driver}
                      value={driver.driver}
                    >
                      {driver.driver}
                    </option>
                  ))}
                </select>
              </label>

              <label>
                STARTING GRID

                <input
                  type="number"
                  min="1"
                  max="20"
                  value={predictionGrid}
                  onChange={e =>
                    setPredictionGrid(
                      Math.max(
                        1,
                        Math.min(
                          20,
                          Number(e.target.value) || 1
                        )
                      )
                    )
                  }
                />
              </label>

              <label>
                RACE ROUND

                <span className="field-hint">
                  Predictions use completed races before this round.
                </span>

                <input
                  type="number"
                  min={modelInfo?.minimum_prediction_round ?? 1}
                  max="24"
                  value={predictionRound}
                  onChange={e =>
                    setPredictionRound(
                      Math.max(
                        modelInfo?.minimum_prediction_round ?? 1,
                        Math.min(
                          24,
                          Number(e.target.value) || 1
                        )
                      )
                    )
                  }
                />
              </label>
            </div>

            <button
              onClick={handlePrediction}
              disabled={
                !predictionDriver || predictionLoading
              }
              className="primary-button prediction-button"
            >
              <Zap size={16} />

              {predictionLoading
                ? "Running prediction..."
                : "Run race prediction"}

              <ChevronRight size={16} />
            </button>

            {predictionError && (
              <p className="inline-error">
                {predictionError}
              </p>
            )}

            {predictionResult && (
              <div className="prediction-result">
                <div className="prediction-result-main">
                  <div>
                    <p className="eyebrow purple-text">
                      MODEL OUTPUT
                    </p>

                    <h3>{predictionResult.driver}</h3>

                    <p>
                      {predictionResult.team} ·
                      {predictionResult.season} season ·
                      Round {predictionResult.round}
                    </p>
                  </div>

                  <div className="predicted-position">
                    <small>ESTIMATED FINISH</small>

                    <strong>
                      P{predictionResult.estimated_finish_position}
                    </strong>
                  </div>
                </div>

                <div className="prediction-metrics">
                  <Metric
                    label="Starting grid"
                    value={`P${predictionResult.grid_position}`}
                  />

                  <Metric
                    label="Model"
                    value={predictionResult.model}
                  />

                  <Metric
                    label="Holdout MAE"
                    value={predictionResult.model_mae}
                  />

                  <Metric
                    label="Grid baseline MAE"
                    value={predictionResult.baseline_mae}
                  />
                </div>

                <p className="limitation-note">
                  <strong>MODEL LIMITATION</strong>
                  {predictionResult.note}
                </p>
              </div>
            )}

            <div className="model-footnote">
              <Activity size={15} />

              <div className="backtest-summary">
                <span>
                  {modelInfo
                    ? `${modelInfo.validation_method}: rounds ${modelInfo.validation_rounds[0]}–${modelInfo.validation_rounds[modelInfo.validation_rounds.length - 1]}. Model MAE ${modelInfo.mae} vs grid-position baseline ${modelInfo.baseline_mae}.`
                    : modelInfoError ||
                      "Loading chronological model validation metrics…"}
                </span>
                {modelInfo && (
                  <>
                    <span>
                      Season-rolling backtest (
                      {modelInfo.multi_season_backtest.start_season}–
                      {modelInfo.multi_season_backtest.end_season}; test{" "}
                      {modelInfo.multi_season_backtest.test_seasons.join(", ")}):
                      aggregate MAE{" "}
                      {modelInfo.multi_season_backtest.aggregate.mae} vs grid
                      baseline{" "}
                      {modelInfo.multi_season_backtest.aggregate.baseline_mae}.
                    </span>
                    <span>
                      {modelInfo.multi_season_backtest.folds
                        .map(
                          fold =>
                            `${fold.season}: ${fold.mae} vs ${fold.baseline_mae}`
                        )
                        .join(" · ")}{" "}
                      (model vs baseline MAE).
                    </span>
                    {backtestAggregate && (
                      <span
                        className={`model-verdict ${
                          backtestAggregate.mae <
                          backtestAggregate.baseline_mae
                            ? "model-verdict-positive"
                            : "model-verdict-warning"
                        }`}
                      >
                      {backtestAggregate.mae < backtestAggregate.baseline_mae
                        ? "Random Forest outperforms"
                        : "Random Forest does not outperform"}{" "}
                      the grid-position baseline across the full rolling
                      backtest ({backtestAggregate.mae} vs{" "}
                      {backtestAggregate.baseline_mae} MAE).
                      </span>
                    )}
                    <span>{modelInfo.multi_season_backtest.training_policy}</span>
                    <span>{modelInfo.note}</span>
                  </>
                )}
              </div>
            </div>
          </section>

          {/* PIT STOP SIMULATOR */}
          <section
            className="panel feature-panel"
            id="strategy"
          >
            <div className="feature-heading">
              <div className="feature-icon red-icon">
                <Wrench size={21} />
              </div>

              <div>
                <p className="eyebrow">
                  PERFORMANCE LAB / 02
                </p>

                <h2>Pit stop strategy simulator</h2>

                <p>
                  Compare simplified stint and tyre-wear
                  assumptions to estimate race time.
                </p>
              </div>

              <span className="feature-code">
                STRATEGY / SIM
              </span>
            </div>

            <div className="simulator-layout">
              <div className="simulator-controls">
                <label className="field-label">
                  TYRE COMPOUND SCENARIO

                  <select
                    value={tyreCompound}
                    onChange={event =>
                      handleTyreCompoundChange(event.target.value)
                    }
                  >
                    <option value="Soft">Soft</option>
                    <option value="Medium">Medium</option>
                    <option value="Hard">Hard</option>
                  </select>
                </label>

                <RangeControl
                  label="COMPOUND PACE OFFSET VS NEUTRAL BASELINE"
                  value={compoundPaceOffset}
                  min={-1}
                  max={1}
                  step={0.1}
                  suffix=" sec / lap"
                  onChange={setCompoundPaceOffset}
                />

                <RangeControl
                  label="COMPOUND WEAR MULTIPLIER"
                  value={compoundWearMultiplier}
                  min={0.5}
                  max={1.5}
                  step={0.05}
                  suffix=" x"
                  onChange={setCompoundWearMultiplier}
                />

                <RangeControl
                  label="RACE DISTANCE"
                  value={raceLaps}
                  min={10}
                  max={80}
                  suffix=" laps"
                  onChange={setRaceLaps}
                />

                <RangeControl
                  label="PLANNED PIT STOPS"
                  value={pitStops}
                  min={0}
                  max={4}
                  suffix=" stops"
                  onChange={setPitStops}
                />

                <label className="field-label">
                  BASE LAP TIME (SECONDS)

                  <input
                    type="number"
                    min="50"
                    max="180"
                    value={baseLapTime}
                    onChange={e =>
                      setBaseLapTime(
                        Math.max(
                          50,
                          Math.min(
                            180,
                            Number(e.target.value) || 50
                          )
                        )
                      )
                    }
                  />
                </label>

                <label className="field-label">
                  PIT LANE TIME LOSS (SECONDS)

                  <input
                    type="number"
                    min="5"
                    max="60"
                    value={pitLoss}
                    onChange={e =>
                      setPitLoss(
                        Math.max(
                          5,
                          Math.min(
                            60,
                            Number(e.target.value) || 5
                          )
                        )
                      )
                    }
                  />
                </label>

                <RangeControl
                  label="TYRE DEGRADATION RATE"
                  value={wearRate}
                  min={0}
                  max={0.2}
                  step={0.01}
                  suffix=" sec / lap-age step"
                  onChange={setWearRate}
                />

                <p className="simulator-assumption">
                  The compound name labels the scenario only. No
                  compound-specific advantage is assumed because this
                  project's data has no tyre telemetry. The pace and wear
                  controls above start neutral and are user-supplied estimates.
                </p>
              </div>

              <div className="simulator-output">
                <div className="race-time-output">
                  <span>ESTIMATED TOTAL RACE TIME · {tyreCompound.toUpperCase()}</span>

                  <strong>
                    {strategy.totalMinutes.toFixed(2)}
                    <small>MIN</small>
                  </strong>

                  <p>
                    {raceLaps} laps · {pitStops} stops ·
                    {tyreCompound} scenario
                  </p>
                </div>

                <div className="output-metrics">
                  <Metric
                    label="Pit lane time added"
                    value={`${strategy.pitTime.toFixed(1)} sec`}
                  />

                  <Metric
                    label="Tyre penalty estimate"
                    value={`${strategy.tyrePenalty.toFixed(1)} sec`}
                  />

                  <Metric
                    label="Compound pace adjustment"
                    value={`${strategy.compoundPaceTime > 0 ? "+" : ""}${strategy.compoundPaceTime.toFixed(1)} sec`}
                  />
                </div>

                <div className="stint-indicator">
                  <span>STINTS</span>

                  {Array.from({
                    length: strategy.stints
                  }).map((_, i) => (
                    <span
                      key={i}
                      className="stint-block"
                    >
                      {String(i + 1).padStart(2, "0")}
                    </span>
                  ))}
                </div>
              </div>
            </div>

            <div className="subheading-row">
              <h3>STRATEGY COMPARISON</h3>
              <span>
                TOTAL TIME / MINUTES · DELTA VS {pitStops}-STOP PLAN
              </span>
            </div>

            <div className="chart-wrap chart-medium">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={strategyComparisons}
                  margin={{
                    top: 10,
                    right: 15,
                    left: 0,
                    bottom: 4
                  }}
                >
                  <CartesianGrid
                    strokeDasharray="3 5"
                    stroke="#252b36"
                  />

                  <XAxis
                    dataKey="strategy"
                    stroke="#7f8998"
                    tick={{
                      fill: "#aeb7c4",
                      fontSize: 11
                    }}
                  />

                  <YAxis
                    stroke="#7f8998"
                    tick={{
                      fill: "#7f8998",
                      fontSize: 11
                    }}
                  />

                  <Tooltip
                    contentStyle={{
                      background: "#111722",
                      border: "1px solid #343c49",
                      borderRadius: 10,
                      color: "#fff"
                    }}
                  />

                  <Bar
                    dataKey="totalMinutes"
                    name="Estimated minutes"
                    fill="#ed2939"
                    radius={[5, 5, 0, 0]}
                    barSize={38}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>

            <div className="strategy-delta-list">
              {strategyComparisons.map(comparison => (
                <div
                  key={comparison.stops}
                  className={`strategy-delta-row${comparison.stops === pitStops ? " selected" : ""}`}
                >
                  <span>{comparison.strategy}</span>
                  <strong>{comparison.totalMinutes.toFixed(2)} min</strong>
                  <small>
                    {comparison.deltaSeconds === 0
                      ? "Selected plan"
                      : `${comparison.deltaSeconds > 0 ? "+" : ""}${comparison.deltaSeconds.toFixed(1)} sec vs selected`}
                  </small>
                </div>
              ))}
            </div>

            <p className="limitation-note">
              <strong>SIMULATION LIMITATION</strong>
              Estimates use evenly distributed stints, a linear lap-age
              degradation penalty, fixed pit loss, and the editable compound
              assumptions shown above. The datasets contain no tyre-stint
              telemetry. Fuel, traffic, weather, safety cars, tyre temperature,
              driver pace and team tactics are excluded. Results are simulated,
              not actual race results or strategy recommendations.
            </p>
          </section>

          {/* CONSTRUCTOR STANDINGS */}
          <section className="panel" id="standings">
            <SectionHeading
              index="04"
              title="Constructor standings"
              subtitle={`${dashboardSeason} team points through Round ${latestAvailableRound || "—"}`}
            />

            <DataTable
              headers={[
                "Rank",
                "Constructor",
                "Points",
                "Wins",
                "Podiums"
              ]}
              rows={teams.map((team, i) => [
                i + 1,
                team.team,
                team.points,
                team.wins,
                team.podiums
              ])}
            />
          </section>

          {/* DRIVER STANDINGS */}
          <section className="panel">
            <SectionHeading
              index="05"
              title="Driver standings"
              subtitle="Season performance leaderboard"
            />

            <DataTable
              headers={[
                "Rank",
                "Driver",
                "Constructor",
                "Points",
                "Wins",
                "Podiums"
              ]}
              rows={drivers.map((driver, i) => [
                i + 1,
                driver.driver,
                driver.team,
                driver.points,
                driver.wins,
                driver.podiums
              ])}
            />
          </section>

          {/* DATASET INFORMATION */}
          <section className="data-source-panel">
            <div className="source-icon">
              <Activity size={18} />
            </div>

            <div>
              <strong>ABOUT THIS DATASET</strong>

              <p>
                This dashboard analyses historical {dashboardSeason}{" "}
                Formula 1 race-result data collected from
                the Jolpica API. It includes driver and
                constructor standings, race classifications,
                grid-to-finish position changes and an
                assumption-based pit-stop simulator.
                Standings reflect records through Round{" "}
                {latestAvailableRound || "—"} and may be provisional.
                Live telemetry and real-time race updates are not provided.
              </p>
            </div>

            <span className="source-year">{dashboardSeason}</span>
          </section>

          {/* FOOTER */}
          <footer className="footer">
            <div className="footer-brand">
              F1 <b>INTELLIGENCE</b>
            </div>

            <span>
              HISTORICAL FORMULA 1 ANALYTICS · {dashboardSeason} SEASON
            </span>

            <a href="#overview">
              BACK TO TOP
              <ArrowUpRight size={13} />
            </a>
          </footer>
        </main>
      </div>
    </div>
  );
}

/* REUSABLE COMPONENTS */

function StatCard({
  icon,
  label,
  value,
  index,
  season
}: {
  icon: React.ReactNode;
  label: string;
  value: string | number;
  index: string;
  season: number;
}) {
  return (
    <div className="stat-card">
      <div className="stat-top">
        <span>{label}</span>
        <span className="stat-index">{index}</span>
      </div>

      <div className="stat-value-row">
        <strong>{value}</strong>
        <span className="stat-icon">{icon}</span>
      </div>

      <div className="stat-bottom">
        <span className="stat-accent" />
        <span>{season} SEASON</span>
      </div>
    </div>
  );
}

function SectionHeading({
  index,
  title,
  subtitle
}: {
  index: string;
  title: string;
  subtitle: string;
}) {
  return (
    <div className="section-heading">
      <div>
        <p className="eyebrow">
          DATA ANALYSIS / {index}
        </p>

        <h2>{title}</h2>
        <p>{subtitle}</p>
      </div>

      <span className="heading-mark">{index}</span>
    </div>
  );
}

function Metric({
  label,
  value
}: {
  label: string;
  value: string | number;
}) {
  return (
    <div className="metric-box">
      <p>{label}</p>
      <strong>{value}</strong>
    </div>
  );
}

function EmptyState({ message }: { message: string }) {
  return (
    <p className="empty-state" role="status">
      {message}
    </p>
  );
}

function PositionChange({
  value
}: {
  value: number | null;
}) {
  if (value === null || value === undefined) {
    return <span className="neutral-change">—</span>;
  }

  if (value > 0) {
    return (
      <span className="positive-change">
        <TrendingUp size={13} />
        +{value}
      </span>
    );
  }

  if (value < 0) {
    return (
      <span className="negative-change">
        <TrendingDown size={13} />
        {value}
      </span>
    );
  }

  return <span className="neutral-change">0</span>;
}

function DataTable({
  headers,
  rows
}: {
  headers: string[];
  rows: (string | number)[][];
}) {
  return (
    <div className="table-scroll">
      <table className="data-table">
        <thead>
          <tr>
            {headers.map(header => (
              <th key={header}>{header}</th>
            ))}
          </tr>
        </thead>

        <tbody>
          {rows.length === 0 ? (
            <tr>
              <td className="empty-table" colSpan={headers.length}>
                No records available for the selected season.
              </td>
            </tr>
          ) : (
            rows.map((row, index) => (
              <tr key={index}>
                {row.map((cell, cellIndex) => (
                  <td key={cellIndex}>
                    {cellIndex === 0 ? (
                      <span className="rank-number">
                        {String(cell).padStart(2, "0")}
                      </span>
                    ) : (
                      cell
                    )}
                  </td>
                ))}
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}

function RangeControl({
  label,
  value,
  min,
  max,
  step = 1,
  suffix,
  onChange
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  suffix: string;
  onChange: (value: number) => void;
}) {
  return (
    <label className="range-control">
      <span className="range-heading">
        {label}

        <strong>
          {value.toFixed(step < 1 ? 2 : 0)}
          {suffix}
        </strong>
      </span>

      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={e => onChange(Number(e.target.value))}
      />

      <span className="range-limits">
        <small>{min}</small>
        <small>{max}</small>
      </span>
    </label>
  );
}

export default App;
