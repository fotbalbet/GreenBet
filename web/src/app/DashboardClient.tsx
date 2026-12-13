"use client";

import React, { useMemo, useState } from "react";
import { Calendar, ChevronRight, ShieldCheck, Trophy } from "lucide-react";

export interface PasserStat {
  player_name: string;
  assists: number;
  key_passes: number;
  passes_total: number;
  assists_per_90: number;
}

export interface StatMarketBlock {
  expected_home?: number;
  expected_away?: number;
  expected_total?: number;
  [key: string]: number | undefined;
}

export interface PredictionData {
  fixture_id: number;
  prob_1: number | string | null;
  prob_x: number | string | null;
  prob_2: number | string | null;
  prob_over_15: number | string | null;
  prob_over_25: number | string | null;
  prob_over_35: number | string | null;
  corners_json: StatMarketBlock | null;
  shots_on_goal_json: StatMarketBlock | null;
  cards_json: StatMarketBlock | null;
  fouls_json: StatMarketBlock | null;
  top_passers_json: {
    home?: PasserStat[];
    away?: PasserStat[];
  } | null;
  updated_at?: string;
}

export interface MatchRow {
  fixture_id: number;
  league_id: number | null;
  league_name: string;
  season: number | null;
  match_date: string;
  status: string;
  referee: string | null;
  home_team_id: number | null;
  home_team_name: string;
  away_team_id: number | null;
  away_team_name: string;
  home_goals: number | null;
  away_goals: number | null;
  prediction: PredictionData | null;
}

type DetailTab = "overview" | "goals" | "corners" | "shots" | "cards" | "fouls" | "passers";

function toNum(v: number | string | null | undefined): number {
  if (v === null || v === undefined) return 0;
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

function formatDateRo(iso: string): string {
  if (!iso) return "-";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("ro-RO", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function formatShortDateRo(iso: string): string {
  if (!iso) return "-";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("ro-RO", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function probBadgeClass(pct: number): string {
  if (pct >= 65) return "bg-emerald-500/20 text-emerald-300 border-emerald-500/40";
  if (pct >= 45) return "bg-sky-500/20 text-sky-300 border-sky-500/40";
  return "bg-amber-500/15 text-amber-200 border-amber-500/30";
}

function normalizeCompText(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function isAllowedCompetition(leagueName: string, leagueId: number | null): boolean {
  const allowedIds = new Set<number>([]);
  if (leagueId !== null && allowedIds.has(leagueId)) {
    return true;
  }

  const name = normalizeCompText(leagueName);
  if (!name) return false;

  const blockedKeywords = [
    "u17", "u18", "u19", "u20", "u21", "u23",
    "youth", "women", "feminin", "reserve", "reserves",
    "amateur", "futsal", "beach", "esports",
  ];
  if (blockedKeywords.some((kw) => new RegExp(`\\b${kw}\\b`).test(name))) {
    return false;
  }

  // Cupe europene de cluburi
  const europeanClubCups = [
    "uefa champions league", "champions league",
    "uefa europa league", "europa league",
    "uefa europa conference league", "conference league",
  ];
  if (europeanClubCups.some((c) => name.includes(c))) {
    return true;
  }

  // Competiții / cupe ale naționalelor
  const nationalTeamPatterns = [
    "world cup", "fifa world cup", "euro", "european championship",
    "nations league", "uefa nations league", "copa america",
    "africa cup of nations", "afc asian cup", "gold cup",
    "international friendly", "friendly international",
    "world cup qualification", "euro qualification", "nations cup",
  ];
  if (nationalTeamPatterns.some((p) => name.includes(p))) {
    return true;
  }

  // Anglia: primele 4 ligi + cupele interne
  const englandAllowed = [
    "premier league", "championship", "league one", "league two",
    "efl league one", "efl league two", "efl championship",
    "fa cup", "efl cup", "carabao cup", "efl trophy",
  ];
  if (englandAllowed.some((item) => name.includes(item))) {
    return true;
  }

  // Țări cu primele 2 ligi + cupele lor
  const twoTierCountries = [
    { country: "spain", leagues: ["la liga", "segunda division", "la liga 2", "laliga", "laliga2"], cups: ["copa del rey", "super cup"] },
    { country: "italy", leagues: ["serie a", "serie b"], cups: ["coppa italia", "supercoppa"] },
    { country: "france", leagues: ["ligue 1", "ligue 2"], cups: ["coupe de france"] },
    { country: "germany", leagues: ["bundesliga", "2 bundesliga"], cups: ["dfb pokal"] },
    { country: "romania", leagues: ["liga i", "liga 1", "superliga", "liga ii", "liga 2"], cups: ["cupa romaniei"] },
    { country: "austria", leagues: ["bundesliga", "2 liga", "erste liga"], cups: ["ofb cup", "cup"] },
    { country: "belgium", leagues: ["pro league", "first division a", "first division b", "challenger pro league"], cups: ["belgian cup", "cup"] },
    { country: "denmark", leagues: ["superliga", "1st division", "first division", "nordicbet liga"], cups: ["dbu pokalen", "landspokal", "cup"] },
    { country: "switzerland", leagues: ["super league", "challenge league"], cups: ["schweizer cup", "swiss cup", "cup"] },
    { country: "norway", leagues: ["eliteserien", "1st division", "obos ligaen"], cups: ["nm cupen", "cup"] },
    { country: "poland", leagues: ["ekstraklasa", "i liga", "1 liga"], cups: ["puchar polski", "polish cup", "cup"] },
    { country: "portugal", leagues: ["primeira liga", "liga portugal", "liga portugal 2", "segunda liga"], cups: ["taca de portugal", "taca da liga", "cup"] },
    { country: "turkey", leagues: ["super lig", "1 lig", "tff 1 lig"], cups: ["turkiye kupasi", "turkish cup", "cup"] },
    { country: "netherlands", leagues: ["eredivisie", "eerste divisie"], cups: ["knvb beker", "knvb cup", "cup"] },
  ];

  for (const entry of twoTierCountries) {
    const mentionsCountry = name.includes(entry.country);
    const matchesLeague = entry.leagues.some((l) => name.includes(l));
    const matchesCup = entry.cups.some((c) => name.includes(c));
    if ((matchesLeague || matchesCup) && (mentionsCountry || !name.includes(" "))) {
      return true;
    }
    if (mentionsCountry && matchesCup) {
      return true;
    }
  }

  // Țări cu prima ligă + cupele lor
  const oneTierCountries = [
    { country: "bulgaria", leagues: ["first league", "parva liga"], cups: ["bulgarian cup", "cup"] },
    { country: "cyprus", leagues: ["1st division", "first division", "cyprus league"], cups: ["cypriot cup", "cup"] },
    { country: "croatia", leagues: ["hnl", "1 hnl", "football league"], cups: ["croatian cup", "cup"] },
    { country: "greece", leagues: ["super league 1", "super league"], cups: ["greek cup", "cup"] },
    { country: "czechia", leagues: ["first league", "fortuna liga", "chance liga"], cups: ["mol cup", "cup"] },
    { country: "scotland", leagues: ["premiership", "scottish premiership"], cups: ["scottish cup", "league cup"] },
    { country: "sweden", leagues: ["allsvenskan"], cups: ["svenska cupen", "cup"] },
    { country: "slovakia", leagues: ["super liga", "nike liga", "first league"], cups: ["slovak cup", "cup"] },
  ];

  for (const entry of oneTierCountries) {
    const mentionsCountry = name.includes(entry.country);
    const matchesLeague = entry.leagues.some((l) => name.includes(l));
    const matchesCup = entry.cups.some((c) => name.includes(c));
    if (matchesLeague && (mentionsCountry || entry.leagues.length > 0)) {
      return true;
    }
    if (mentionsCountry && matchesCup) {
      return true;
    }
  }

  return false;
}

function GreenBetLogo() {
  return (
    <div className="flex items-center gap-3">
      <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-emerald-400/40 bg-gradient-to-br from-emerald-500 to-emerald-800 shadow-lg shadow-emerald-950/70">
        <svg
          viewBox="0 0 24 24"
          className="h-6 w-6 text-white"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <circle cx="12" cy="12" r="9" />
          <path d="M12 3v18" />
          <path d="M3 12h18" />
          <path d="m8.5 8.5 7 7" />
        </svg>
      </div>
      <div>
        <div className="flex items-center gap-2">
          <span className="text-xl font-extrabold tracking-tight text-white">
            Green<span className="text-emerald-400">Bet</span>
          </span>
          <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-emerald-300">
            Analytics
          </span>
        </div>
        <p className="text-xs text-slate-400">Alege campionatul, selectează meciul și vezi procentele</p>
      </div>
    </div>
  );
}

function StatLinesGrid({
  block,
  homeLabel,
  awayLabel,
  lines,
}: {
  block: StatMarketBlock | null | undefined;
  homeLabel: string;
  awayLabel: string;
  lines: { key: string; label: string }[];
}) {
  if (!block) {
    return (
      <p className="rounded-lg border border-slate-800 bg-[#0c1220] p-4 text-sm text-slate-400">
        Nu există încă date calculate pentru această categorie la meciul selectat.
      </p>
    );
  }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-emerald-500/25 bg-[#0c1620] p-3.5">
          <div className="text-xs text-slate-400">Medie așteptată — {homeLabel}</div>
          <div className="mt-1 text-xl font-bold text-emerald-300">
            {toNum(block.expected_home).toFixed(2)}
          </div>
        </div>
        <div className="rounded-xl border border-sky-500/25 bg-[#0d1524] p-3.5">
          <div className="text-xs text-slate-400">Medie așteptată — {awayLabel}</div>
          <div className="mt-1 text-xl font-bold text-sky-300">
            {toNum(block.expected_away).toFixed(2)}
          </div>
        </div>
        <div className="rounded-xl border border-amber-500/25 bg-[#191610] p-3.5">
          <div className="text-xs text-amber-200/80">Total așteptat meci</div>
          <div className="mt-1 text-xl font-bold text-amber-300">
            {toNum(block.expected_total).toFixed(2)}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
        {lines.map((item) => {
          const val = toNum(block[item.key]);
          return (
            <div
              key={item.key}
              className="flex items-center justify-between rounded-xl border border-slate-800 bg-[#0b101b] px-4 py-3"
            >
              <span className="text-sm text-slate-200">{item.label}</span>
              <span
                className={`rounded-lg border px-2.5 py-1 text-xs font-bold ${probBadgeClass(
                  val
                )}`}
              >
                {val.toFixed(1)}%
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export default function DashboardClient({ initialMatches }: { initialMatches: MatchRow[] }) {
  const [search, setSearch] = useState("");
  const [selectedLeague, setSelectedLeague] = useState("ALL");
  const [onlyUpcoming, setOnlyUpcoming] = useState(true);
  const [minProb, setMinProb] = useState<number>(0);
  const [selectedFixtureId, setSelectedFixtureId] = useState<number | null>(
    initialMatches[0]?.fixture_id ?? null
  );
  const [activeTab, setActiveTab] = useState<DetailTab>("overview");

  const allowedMatches = useMemo(() => {
    return initialMatches.filter((m) =>
      isAllowedCompetition(m.league_name, m.league_id)
    );
  }, [initialMatches]);
  
  const leagues = useMemo(() => {
    const counts = new Map<string, number>();
    for (const m of allowedMatches) {
      if (m.league_name) {
        counts.set(m.league_name, (counts.get(m.league_name) ?? 0) + 1);
      }
    }
    return Array.from(counts.entries())
      .sort((a, b) => a[0].localeCompare(b[0], "ro"))
      .map(([name, count]) => ({ name, count }));
  }, [initialMatches]);

  const filteredMatches = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allowedMatches.filter((m) => {
      if (onlyUpcoming && !["NS", "TBD", "PST"].includes(m.status)) {
        return false;
      }
      if (selectedLeague !== "ALL" && m.league_name !== selectedLeague) {
        return false;
      }
      if (q) {
        const hay = `${m.home_team_name} ${m.away_team_name} ${m.league_name}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (minProb > 0) {
        const p = m.prediction;
        if (!p) return false;
        const maxMarket = Math.max(
          toNum(p.prob_1),
          toNum(p.prob_x),
          toNum(p.prob_2),
          toNum(p.prob_over_15),
          toNum(p.prob_over_25),
          toNum(p.prob_over_35)
        );
        if (maxMarket < minProb) return false;
      }
      return true;
    });
  }, [initialMatches, onlyUpcoming, selectedLeague, search, minProb]);

  const selectedMatch = useMemo(() => {
    return (
      filteredMatches.find((m) => m.fixture_id === selectedFixtureId) ??
      filteredMatches[0] ??
      null
    );
  }, [filteredMatches, selectedFixtureId]);

  const pred = selectedMatch?.prediction ?? null;

  const topThreeCards = useMemo(() => {
    if (!pred || !selectedMatch) {
      return [
        { label: "Victorie Gazde (1)", pct: 0, accent: "emerald" },
        { label: "Egal (X)", pct: 0, accent: "sky" },
        { label: "Victorie Oaspeți (2)", pct: 0, accent: "amber" },
      ];
    }

    const candidates = [
      { label: `${selectedMatch.home_team_name} (1)`, pct: toNum(pred.prob_1), accent: "emerald" },
      { label: "Egal (X)", pct: toNum(pred.prob_x), accent: "sky" },
      { label: `${selectedMatch.away_team_name} (2)`, pct: toNum(pred.prob_2), accent: "amber" },
      { label: "Peste 1.5 Goluri", pct: toNum(pred.prob_over_15), accent: "emerald" },
      { label: "Peste 2.5 Goluri", pct: toNum(pred.prob_over_25), accent: "sky" },
      { label: "Peste 3.5 Goluri", pct: toNum(pred.prob_over_35), accent: "amber" },
    ];

    return [...candidates].sort((a, b) => b.pct - a.pct).slice(0, 3);
  }, [pred, selectedMatch]);

  const comparisonRows = useMemo(() => {
    if (!pred) return [];
    const corners = pred.corners_json;
    const shots = pred.shots_on_goal_json;
    const cards = pred.cards_json;
    const fouls = pred.fouls_json;

    return [
      {
        label: "Probabilitate victorie (1X2)",
        homeVal: `${toNum(pred.prob_1).toFixed(1)}%`,
        awayVal: `${toNum(pred.prob_2).toFixed(1)}%`,
      },
      {
        label: "Medie așteptată cornere",
        homeVal: corners ? toNum(corners.expected_home).toFixed(2) : "-",
        awayVal: corners ? toNum(corners.expected_away).toFixed(2) : "-",
      },
      {
        label: "Medie așteptată șuturi pe poartă",
        homeVal: shots ? toNum(shots.expected_home).toFixed(2) : "-",
        awayVal: shots ? toNum(shots.expected_away).toFixed(2) : "-",
      },
      {
        label: "Medie așteptată cartonașe",
        homeVal: cards ? toNum(cards.expected_home).toFixed(2) : "-",
        awayVal: cards ? toNum(cards.expected_away).toFixed(2) : "-",
      },
      {
        label: "Medie așteptată faulturi",
        homeVal: fouls ? toNum(fouls.expected_home).toFixed(2) : "-",
        awayVal: fouls ? toNum(fouls.expected_away).toFixed(2) : "-",
      },
    ];
  }, [pred]);

  return (
    <div className="min-h-screen bg-[#070b12] text-slate-100">
      <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
        {/* Header GreenBet */}
        <header className="mb-6 flex flex-col justify-between gap-4 rounded-2xl border border-emerald-500/20 bg-gradient-to-r from-[#0b1f17] via-[#0c1322] to-[#0b1626] p-4 sm:flex-row sm:items-center sm:p-5">
          <GreenBetLogo />

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="rounded-lg border border-slate-700/80 bg-slate-900/80 px-3 py-1.5 text-slate-300">
              Încărcate: <strong className="text-white">{initialMatches.length}</strong>
            </span>
            <span className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5 text-emerald-300">
              Filtrate: <strong>{filteredMatches.length}</strong>
            </span>
          </div>
        </header>

        {/* Pasul 1: Alegerea campionatului + filtre */}
        <section className="mb-6 rounded-2xl border border-slate-800/90 bg-[#0c1220] p-4 sm:p-5">
          <div className="mb-3 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-emerald-400">
            <Trophy className="h-4 w-4" />
            <span>Pasul 1 — Alege campionatul și filtrează meciurile</span>
          </div>

          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-300">
                Campionat / Ligă
              </label>
              <select
                value={selectedLeague}
                onChange={(e) => {
                  setSelectedLeague(e.target.value);
                  setActiveTab("overview");
                }}
                className="w-full rounded-xl border border-emerald-500/30 bg-[#070b12] px-3.5 py-2.5 text-sm font-medium text-white focus:border-emerald-400 focus:outline-none"
              >
                <option value="ALL">Toate campionatele ({allowedMatches.length})</option>
                {leagues.map((lg) => (
                  <option key={lg.name} value={lg.name}>
                    {lg.name} ({lg.count})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-300">
                Caută echipă
              </label>
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Ex: Arsenal, Marseille, Corvinul..."
                className="w-full rounded-xl border border-slate-700 bg-[#070b12] px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:border-emerald-400 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-300">
                Probabilitate minimă: <strong className="text-emerald-400">{minProb}%</strong>
              </label>
              <input
                type="range"
                min={0}
                max={85}
                step={5}
                value={minProb}
                onChange={(e) => setMinProb(Number(e.target.value))}
                className="mt-2.5 w-full accent-emerald-400"
              />
            </div>

            <div className="flex items-end">
              <label className="flex w-full cursor-pointer items-center gap-2.5 rounded-xl border border-slate-700 bg-[#070b12] px-3.5 py-2.5 text-sm text-slate-200 select-none">
                <input
                  type="checkbox"
                  checked={onlyUpcoming}
                  onChange={(e) => setOnlyUpcoming(e.target.checked)}
                  className="h-4 w-4 accent-emerald-400"
                />
                Doar meciuri viitoare (NS)
              </label>
            </div>
          </div>
        </section>

        {/* Pasul 2 & 3: Lista de meciuri + Panou detalii la click */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Coloana stânga: Lista meciurilor */}
          <div className="space-y-2.5 lg:col-span-5">
            <div className="mb-1 flex items-center justify-between px-1 text-xs text-slate-400">
              <span className="font-semibold uppercase tracking-wider text-slate-300">
                Pasul 2 — Selectează un meci
              </span>
              <span>{filteredMatches.length} disponibile</span>
            </div>

            <div className="max-h-[780px] space-y-2.5 overflow-y-auto pr-1">
              {filteredMatches.length === 0 ? (
                <div className="rounded-2xl border border-slate-800 bg-[#0c1220] p-6 text-center text-sm text-slate-400">
                  Niciun meci nu corespunde filtrelor selectate.
                </div>
              ) : (
                filteredMatches.map((m) => {
                  const p = m.prediction;
                  const p1 = toNum(p?.prob_1);
                  const px = toNum(p?.prob_x);
                  const p2 = toNum(p?.prob_2);
                  const o25 = toNum(p?.prob_over_25);
                  const isSelected = selectedMatch?.fixture_id === m.fixture_id;

                  return (
                    <button
                      key={m.fixture_id}
                      type="button"
                      onClick={() => {
                        setSelectedFixtureId(m.fixture_id);
                        setActiveTab("overview");
                      }}
                      className={`w-full rounded-2xl border p-4 text-left transition ${
                        isSelected
                          ? "border-emerald-400 bg-gradient-to-r from-emerald-950/60 to-[#0e1729] shadow-md shadow-emerald-950/40"
                          : "border-slate-800 bg-[#0c1220] hover:border-slate-700 hover:bg-[#10192c]"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 text-xs text-slate-400">
                        <span className="truncate font-semibold text-emerald-300/90">
                          {m.league_name}
                        </span>
                        <span className="shrink-0">{formatShortDateRo(m.match_date)}</span>
                      </div>

                      <div className="mt-2 flex items-center justify-between gap-2">
                        <div className="text-sm font-bold text-white">
                          {m.home_team_name}{" "}
                          <span className="mx-1 text-xs font-normal text-slate-400">vs</span>{" "}
                          {m.away_team_name}
                        </div>
                        <div className="flex shrink-0 items-center gap-1">
                          <span className="rounded-md bg-slate-800/90 px-2 py-0.5 text-[11px] font-medium text-slate-300">
                            {m.status}
                          </span>
                          <ChevronRight
                            className={`h-4 w-4 ${
                              isSelected ? "text-emerald-400" : "text-slate-500"
                            }`}
                          />
                        </div>
                      </div>

                      {p ? (
                        <div className="mt-3 flex flex-wrap items-center gap-1.5 text-xs">
                          <span className="rounded-md border border-slate-700/80 bg-[#070b12] px-2 py-1 text-slate-300">
                            1: <strong className="text-white">{p1.toFixed(0)}%</strong>
                          </span>
                          <span className="rounded-md border border-slate-700/80 bg-[#070b12] px-2 py-1 text-slate-300">
                            X: <strong className="text-white">{px.toFixed(0)}%</strong>
                          </span>
                          <span className="rounded-md border border-slate-700/80 bg-[#070b12] px-2 py-1 text-slate-300">
                            2: <strong className="text-white">{p2.toFixed(0)}%</strong>
                          </span>
                          <span className="rounded-md border border-emerald-500/30 bg-emerald-950/60 px-2 py-1 text-emerald-300">
                            +2.5 Gol: <strong>{o25.toFixed(0)}%</strong>
                          </span>
                        </div>
                      ) : (
                        <div className="mt-2.5 text-xs text-amber-300/80">
                          Pronostic în curs de actualizare...
                        </div>
                      )}
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {/* Coloana dreaptă: Card detalii meci în stilul dorit */}
          <div className="lg:col-span-7">
            <div className="mb-1 flex items-center justify-between px-1 text-xs text-slate-400">
              <span className="font-semibold uppercase tracking-wider text-slate-300">
                Pasul 3 — Procente și statistici detaliate meci
              </span>
              {selectedMatch && <span>{selectedMatch.league_name}</span>}
            </div>

            {!selectedMatch ? (
              <div className="rounded-2xl border border-slate-800 bg-[#0c1220] p-10 text-center text-sm text-slate-400">
                Selectează un meci din listă pentru a vedea procentele și comparația echipelor.
              </div>
            ) : (
              <div className="overflow-hidden rounded-2xl border border-slate-800 bg-[#0b101b] shadow-xl">
                {/* Data deasupra bannerului verde */}
                <div className="flex items-center justify-between border-b border-emerald-900/50 bg-[#08120e] px-5 py-2.5 text-xs text-emerald-200/90">
                  <span className="flex items-center gap-1.5 font-medium">
                    <Calendar className="h-3.5 w-3.5 text-emerald-400" />
                    {formatDateRo(selectedMatch.match_date)}
                  </span>
                  <span className="rounded bg-emerald-500/20 px-2 py-0.5 font-semibold text-emerald-300">
                    {selectedMatch.league_name}
                  </span>
                </div>

                {/* Banner verde închis GAZDE vs OASPEȚI */}
                <div className="border-b border-emerald-700/50 bg-gradient-to-r from-[#143d24] via-[#1b5231] to-[#143d24] px-5 py-5">
                  <div className="grid grid-cols-3 items-center gap-2 text-center">
                    <div>
                      <div className="text-[11px] font-bold uppercase tracking-widest text-emerald-200/80">
                        GAZDE
                      </div>
                      <div className="mt-1 text-lg font-extrabold text-white sm:text-2xl">
                        {selectedMatch.home_team_name}
                      </div>
                    </div>

                    <div className="flex flex-col items-center justify-center">
                      <span className="rounded-full border border-emerald-300/30 bg-black/25 px-3 py-1 text-xs font-bold uppercase tracking-wider text-emerald-100">
                        VS
                      </span>
                      {selectedMatch.referee && (
                        <span className="mt-1.5 text-[11px] text-emerald-100/75">
                          Arbitru: {selectedMatch.referee}
                        </span>
                      )}
                    </div>

                    <div>
                      <div className="text-[11px] font-bold uppercase tracking-widest text-emerald-200/80">
                        OASPEȚI
                      </div>
                      <div className="mt-1 text-lg font-extrabold text-white sm:text-2xl">
                        {selectedMatch.away_team_name}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Notă estimări */}
                <div className="flex items-center justify-center gap-1.5 border-b border-slate-800/80 bg-[#0d1322] px-4 py-2 text-xs text-slate-400">
                  <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
                  <span>Estimări ale modelului • nu rezultate garantate</span>
                </div>

                <div className="p-5">
                  {/* Cele 3 carduri evidențiate */}
                  <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3">
                    {topThreeCards.map((card, idx) => {
                      const cardStyle =
                        idx === 0
                          ? "border-emerald-500/45 bg-gradient-to-b from-[#10291e] to-[#0c1424] text-emerald-300"
                          : idx === 1
                          ? "border-sky-500/40 bg-gradient-to-b from-[#102238] to-[#0c1424] text-sky-300"
                          : "border-amber-500/40 bg-gradient-to-b from-[#292010] to-[#0c1424] text-amber-300";

                      return (
                        <div
                          key={card.label}
                          className={`rounded-xl border p-4 text-center ${cardStyle}`}
                        >
                          <div className="text-xs font-semibold text-slate-200">{card.label}</div>
                          <div className="mt-2 text-2xl font-extrabold tracking-tight">
                            {card.pct.toFixed(1)}%
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Tab-uri categorii */}
                  <div className="mt-6 flex flex-wrap gap-2 border-b border-slate-800 pb-3.5">
                    {(
                      [
                        ["overview", "Comparație & 1X2"],
                        ["goals", "Goluri (1.5–3.5)"],
                        ["corners", "Cornere"],
                        ["shots", "Șuturi pe poartă"],
                        ["cards", "Cartonașe"],
                        ["fouls", "Faulturi"],
                        ["passers", "Top Pasatori"],
                      ] as [DetailTab, string][]
                    ).map(([key, label]) => (
                      <button
                        key={key}
                        type="button"
                        onClick={() => setActiveTab(key)}
                        className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                          activeTab === key
                            ? "bg-emerald-500 text-slate-950"
                            : "border border-slate-800 bg-[#111829] text-slate-300 hover:border-slate-700 hover:text-white"
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>

                  {/* Conținut tab */}
                  <div className="mt-5">
                    {activeTab === "overview" && (
                      <div className="space-y-5">
                        {/* Toate piețele 1X2 + Goluri */}
                        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                          {[
                            { label: "1 — Gazde", val: toNum(pred?.prob_1) },
                            { label: "X — Egal", val: toNum(pred?.prob_x) },
                            { label: "2 — Oaspeți", val: toNum(pred?.prob_2) },
                            { label: "Peste 1.5 Goluri", val: toNum(pred?.prob_over_15) },
                            { label: "Peste 2.5 Goluri", val: toNum(pred?.prob_over_25) },
                            { label: "Peste 3.5 Goluri", val: toNum(pred?.prob_over_35) },
                          ].map((item) => (
                            <div
                              key={item.label}
                              className="flex items-center justify-between rounded-xl border border-slate-800 bg-[#0d1424] px-3.5 py-2.5"
                            >
                              <span className="text-xs text-slate-300">{item.label}</span>
                              <span
                                className={`rounded-md border px-2 py-0.5 text-xs font-bold ${probBadgeClass(
                                  item.val
                                )}`}
                              >
                                {item.val.toFixed(1)}%
                              </span>
                            </div>
                          ))}
                        </div>

                        {/* Tabel comparativ GAZDE vs OASPEȚI */}
                        <div className="overflow-hidden rounded-xl border border-slate-800 bg-[#0d1424]">
                          <div className="border-b border-slate-800 bg-[#121c30] px-4 py-3 text-center text-xs font-bold uppercase tracking-wider text-emerald-300">
                            COMPARAȚIE MODEL — GAZDE VS OASPEȚI
                          </div>
                          <div className="grid grid-cols-3 border-b border-slate-800 bg-[#0f1728] px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-slate-400">
                            <div>Indicator</div>
                            <div className="text-center text-emerald-300">GAZDE</div>
                            <div className="text-center text-sky-300">OASPEȚI</div>
                          </div>
                          <div className="divide-y divide-slate-800/80 text-sm">
                            {comparisonRows.map((row) => (
                              <div
                                key={row.label}
                                className="grid grid-cols-3 items-center px-4 py-3"
                              >
                                <div className="text-xs font-medium text-slate-200 sm:text-sm">
                                  • {row.label}
                                </div>
                                <div className="text-center font-bold text-white">
                                  {row.homeVal}
                                </div>
                                <div className="text-center font-bold text-white">
                                  {row.awayVal}
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      </div>
                    )}

                    {activeTab === "goals" && (
                      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3">
                        {[
                          { label: "Peste 1.5 Goluri", val: toNum(pred?.prob_over_15) },
                          { label: "Peste 2.5 Goluri", val: toNum(pred?.prob_over_25) },
                          { label: "Peste 3.5 Goluri", val: toNum(pred?.prob_over_35) },
                        ].map((g) => (
                          <div
                            key={g.label}
                            className="rounded-xl border border-slate-800 bg-[#0d1424] p-4 text-center"
                          >
                            <div className="text-xs text-slate-400">{g.label}</div>
                            <div
                              className={`mt-2.5 inline-block rounded-lg border px-3 py-1.5 text-lg font-extrabold ${probBadgeClass(
                                g.val
                              )}`}
                            >
                              {g.val.toFixed(1)}%
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                    {activeTab === "corners" && (
                      <StatLinesGrid
                        block={pred?.corners_json}
                        homeLabel={selectedMatch.home_team_name}
                        awayLabel={selectedMatch.away_team_name}
                        lines={[
                          { key: "prob_home_over_45", label: "Gazde Peste 4.5 cornere" },
                          { key: "prob_away_over_35", label: "Oaspeți Peste 3.5 cornere" },
                          { key: "prob_total_over_85", label: "Meci Peste 8.5 cornere" },
                          { key: "prob_total_over_95", label: "Meci Peste 9.5 cornere" },
                          { key: "prob_total_over_105", label: "Meci Peste 10.5 cornere" },
                        ]}
                      />
                    )}

                    {activeTab === "shots" && (
                      <StatLinesGrid
                        block={pred?.shots_on_goal_json}
                        homeLabel={selectedMatch.home_team_name}
                        awayLabel={selectedMatch.away_team_name}
                        lines={[
                          { key: "prob_home_over_45", label: "Gazde Peste 4.5 șuturi pe poartă" },
                          { key: "prob_away_over_35", label: "Oaspeți Peste 3.5 șuturi pe poartă" },
                          { key: "prob_total_over_85", label: "Meci Peste 8.5 șuturi pe poartă" },
                          { key: "prob_total_over_95", label: "Meci Peste 9.5 șuturi pe poartă" },
                        ]}
                      />
                    )}

                    {activeTab === "cards" && (
                      <StatLinesGrid
                        block={pred?.cards_json}
                        homeLabel={selectedMatch.home_team_name}
                        awayLabel={selectedMatch.away_team_name}
                        lines={[
                          { key: "prob_home_over_15", label: "Gazde Peste 1.5 cartonașe" },
                          { key: "prob_away_over_15", label: "Oaspeți Peste 1.5 cartonașe" },
                          { key: "prob_total_over_35", label: "Meci Peste 3.5 cartonașe" },
                          { key: "prob_total_over_45", label: "Meci Peste 4.5 cartonașe" },
                        ]}
                      />
                    )}

                    {activeTab === "fouls" && (
                      <StatLinesGrid
                        block={pred?.fouls_json}
                        homeLabel={selectedMatch.home_team_name}
                        awayLabel={selectedMatch.away_team_name}
                        lines={[
                          { key: "prob_home_over_115", label: "Gazde Peste 11.5 faulturi" },
                          { key: "prob_away_over_115", label: "Oaspeți Peste 11.5 faulturi" },
                          { key: "prob_total_over_225", label: "Meci Peste 22.5 faulturi" },
                          { key: "prob_total_over_245", label: "Meci Peste 24.5 faulturi" },
                        ]}
                      />
                    )}

                    {activeTab === "passers" && (
                      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                        {[
                          {
                            team: selectedMatch.home_team_name,
                            list: pred?.top_passers_json?.home ?? [],
                          },
                          {
                            team: selectedMatch.away_team_name,
                            list: pred?.top_passers_json?.away ?? [],
                          },
                        ].map((side) => (
                          <div
                            key={side.team}
                            className="rounded-xl border border-slate-800 bg-[#0d1424] p-4"
                          >
                            <h3 className="mb-3 text-sm font-bold text-white">
                              Top Pasatori — {side.team}
                            </h3>
                            {side.list.length === 0 ? (
                              <p className="text-xs text-slate-400">
                                Nu există date jucători sincronizate încă.
                              </p>
                            ) : (
                              <ul className="space-y-2">
                                {side.list.map((pl, idx) => (
                                  <li
                                    key={`${pl.player_name}-${idx}`}
                                    className="flex items-center justify-between rounded-lg border border-slate-800/80 bg-[#090e1a] px-3 py-2 text-xs"
                                  >
                                    <div>
                                      <div className="font-semibold text-slate-100">
                                        {idx + 1}. {pl.player_name}
                                      </div>
                                      <div className="text-slate-400">
                                        Pase cheie: {pl.key_passes} · Pase/90m: {pl.assists_per_90}
                                      </div>
                                    </div>
                                    <span className="rounded-md bg-emerald-500/20 px-2 py-1 font-bold text-emerald-300">
                                      {pl.assists} pase dec.
                                    </span>
                                  </li>
                                ))}
                              </ul>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
