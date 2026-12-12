"use client";

import React, { useMemo, useState } from "react";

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

type DetailTab = "goals" | "corners" | "shots" | "cards" | "fouls" | "passers";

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
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function probBadgeClass(pct: number): string {
  if (pct >= 70) return "bg-emerald-500/20 text-emerald-300 border-emerald-500/40";
  if (pct >= 50) return "bg-sky-500/20 text-sky-300 border-sky-500/40";
  return "bg-slate-800 text-slate-300 border-slate-700";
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
      <p className="text-sm text-slate-400">
        Nu există încă date calculate pentru această categorie la meciul selectat.
      </p>
    );
  }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-lg border border-slate-800 bg-slate-900/80 p-3">
          <div className="text-xs text-slate-400">Medie așteptată — {homeLabel}</div>
          <div className="mt-1 text-xl font-bold text-white">
            {toNum(block.expected_home).toFixed(2)}
          </div>
        </div>
        <div className="rounded-lg border border-slate-800 bg-slate-900/80 p-3">
          <div className="text-xs text-slate-400">Medie așteptată — {awayLabel}</div>
          <div className="mt-1 text-xl font-bold text-white">
            {toNum(block.expected_away).toFixed(2)}
          </div>
        </div>
        <div className="rounded-lg border border-emerald-500/30 bg-emerald-950/20 p-3">
          <div className="text-xs text-emerald-300/80">Total așteptat meci</div>
          <div className="mt-1 text-xl font-bold text-emerald-300">
            {toNum(block.expected_total).toFixed(2)}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
        {lines.map((item) => {
          const val = toNum(block[item.key]);
          return (
            <div
              key={item.key}
              className="flex items-center justify-between rounded-lg border border-slate-800/90 bg-slate-950/60 px-3.5 py-2.5"
            >
              <span className="text-sm text-slate-300">{item.label}</span>
              <span
                className={`rounded-md border px-2 py-0.5 text-xs font-semibold ${probBadgeClass(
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
  const [activeTab, setActiveTab] = useState<DetailTab>("goals");

  const leagues = useMemo(() => {
    const set = new Set<string>();
    for (const m of initialMatches) {
      if (m.league_name) set.add(m.league_name);
    }
    return ["ALL", ...Array.from(set).sort()];
  }, [initialMatches]);

  const filteredMatches = useMemo(() => {
    const q = search.trim().toLowerCase();
    return initialMatches.filter((m) => {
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

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
      {/* Header */}
      <header className="mb-6 flex flex-col justify-between gap-4 border-b border-slate-800 pb-5 md:flex-row md:items-end">
        <div>
          <span className="inline-block rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-0.5 text-xs font-medium text-emerald-300">
            Supabase + GitHub Actions + Vercel
          </span>
          <h1 className="mt-2 text-2xl font-bold tracking-tight text-white sm:text-3xl">
            Calculator Probabilități Fotbal
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Procente calculate din istoricul echipelor (1X2, goluri, cornere, șuturi pe poartă,
            cartonașe, faulturi și top pasatori).
          </p>
        </div>
        <div className="text-xs text-slate-400">
          Meciuri încărcate: <strong className="text-slate-200">{initialMatches.length}</strong> ·
          Afișate: <strong className="text-emerald-400">{filteredMatches.length}</strong>
        </div>
      </header>

      {/* Filtre */}
      <section className="mb-6 grid grid-cols-1 gap-3 rounded-xl border border-slate-800 bg-slate-900/60 p-4 sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <label className="mb-1 block text-xs text-slate-400">Caută echipă sau ligă</label>
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Ex: Arsenal, Real Madrid, Serie A..."
            className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white placeholder-slate-500 focus:border-emerald-500 focus:outline-none"
          />
        </div>

        <div>
          <label className="mb-1 block text-xs text-slate-400">Competiție / Ligă</label>
          <select
            value={selectedLeague}
            onChange={(e) => setSelectedLeague(e.target.value)}
            className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-emerald-500 focus:outline-none"
          >
            {leagues.map((lg) => (
              <option key={lg} value={lg}>
                {lg === "ALL" ? "Toate ligile" : lg}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="mb-1 block text-xs text-slate-400">
            Probabilitate minimă principală: <strong className="text-white">{minProb}%</strong>
          </label>
          <input
            type="range"
            min={0}
            max={85}
            step={5}
            value={minProb}
            onChange={(e) => setMinProb(Number(e.target.value))}
            className="mt-2 w-full accent-emerald-500"
          />
        </div>

        <div className="flex items-end">
          <label className="flex cursor-pointer items-center gap-2.5 rounded-lg border border-slate-800 bg-slate-950/70 px-3.5 py-2 text-sm text-slate-200 select-none">
            <input
              type="checkbox"
              checked={onlyUpcoming}
              onChange={(e) => setOnlyUpcoming(e.target.checked)}
              className="h-4 w-4 accent-emerald-500"
            />
            Doar meciuri viitoare (NS)
          </label>
        </div>
      </section>

      {/* Layout principal: Lista meciuri + Detalii meci selectat */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Coloana stânga: Meciuri */}
        <div className="space-y-2.5 lg:col-span-5">
          {filteredMatches.length === 0 ? (
            <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-6 text-center text-sm text-slate-400">
              Niciun meci nu corespunde filtrelor actuale.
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
                  onClick={() => setSelectedFixtureId(m.fixture_id)}
                  className={`w-full rounded-xl border p-3.5 text-left transition ${
                    isSelected
                      ? "border-emerald-500 bg-emerald-950/20"
                      : "border-slate-800 bg-slate-900/50 hover:border-slate-700 hover:bg-slate-900"
                  }`}
                >
                  <div className="flex items-center justify-between text-xs text-slate-400">
                    <span className="truncate font-medium text-slate-300">{m.league_name}</span>
                    <span>{formatDateRo(m.match_date)}</span>
                  </div>

                  <div className="mt-2 flex items-center justify-between gap-2">
                    <div className="text-sm font-semibold text-white">
                      {m.home_team_name} <span className="text-slate-500">vs</span>{" "}
                      {m.away_team_name}
                    </div>
                    <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[11px] text-slate-300">
                      {m.status}
                    </span>
                  </div>

                  {p ? (
                    <div className="mt-3 flex flex-wrap items-center gap-1.5 text-xs">
                      <span className="rounded bg-slate-950 px-2 py-1 text-slate-300">
                        1: <strong className="text-white">{p1.toFixed(0)}%</strong>
                      </span>
                      <span className="rounded bg-slate-950 px-2 py-1 text-slate-300">
                        X: <strong className="text-white">{px.toFixed(0)}%</strong>
                      </span>
                      <span className="rounded bg-slate-950 px-2 py-1 text-slate-300">
                        2: <strong className="text-white">{p2.toFixed(0)}%</strong>
                      </span>
                      <span className="rounded bg-emerald-950/60 px-2 py-1 text-emerald-300">
                        +2.5 Gol: <strong>{o25.toFixed(0)}%</strong>
                      </span>
                    </div>
                  ) : (
                    <div className="mt-2 text-xs text-amber-400/80">
                      În așteptarea calculului din GitHub Actions...
                    </div>
                  )}
                </button>
              );
            })
          )}
        </div>

        {/* Coloana dreaptă: Detalii complete pronosticuri */}
        <div className="lg:col-span-7">
          {!selectedMatch ? (
            <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-8 text-center text-sm text-slate-400">
              Selectează un meci din stânga pentru a vedea toate procentele.
            </div>
          ) : (
            <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-5">
              <div className="border-b border-slate-800 pb-4">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
                  <span>{selectedMatch.league_name}</span>
                  <span>{formatDateRo(selectedMatch.match_date)}</span>
                </div>
                <h2 className="mt-1.5 text-xl font-bold text-white">
                  {selectedMatch.home_team_name} — {selectedMatch.away_team_name}
                </h2>
                {selectedMatch.referee && (
                  <p className="mt-1 text-xs text-slate-400">
                    Arbitru: <span className="text-slate-300">{selectedMatch.referee}</span>
                  </p>
                )}

                {/* Rezumat 1X2 */}
                <div className="mt-4 grid grid-cols-3 gap-3">
                  <div className="rounded-lg border border-slate-800 bg-slate-950/80 p-3 text-center">
                    <div className="text-xs text-slate-400">Victorie Gazde (1)</div>
                    <div className="mt-1 text-lg font-bold text-white">
                      {toNum(pred?.prob_1).toFixed(1)}%
                    </div>
                  </div>
                  <div className="rounded-lg border border-slate-800 bg-slate-950/80 p-3 text-center">
                    <div className="text-xs text-slate-400">Egal (X)</div>
                    <div className="mt-1 text-lg font-bold text-white">
                      {toNum(pred?.prob_x).toFixed(1)}%
                    </div>
                  </div>
                  <div className="rounded-lg border border-slate-800 bg-slate-950/80 p-3 text-center">
                    <div className="text-xs text-slate-400">Victorie Oaspeți (2)</div>
                    <div className="mt-1 text-lg font-bold text-white">
                      {toNum(pred?.prob_2).toFixed(1)}%
                    </div>
                  </div>
                </div>
              </div>

              {/* Tab-uri categorii */}
              <div className="mt-4 flex flex-wrap gap-2 border-b border-slate-800 pb-3">
                {(
                  [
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
                    className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                      activeTab === key
                        ? "bg-emerald-500 text-slate-950"
                        : "bg-slate-800/80 text-slate-300 hover:bg-slate-800"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {/* Conținut tab activ */}
              <div className="mt-5">
                {activeTab === "goals" && (
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    {[
                      { label: "Peste 1.5 Goluri", val: toNum(pred?.prob_over_15) },
                      { label: "Peste 2.5 Goluri", val: toNum(pred?.prob_over_25) },
                      { label: "Peste 3.5 Goluri", val: toNum(pred?.prob_over_35) },
                    ].map((g) => (
                      <div
                        key={g.label}
                        className="rounded-lg border border-slate-800 bg-slate-950/70 p-4"
                      >
                        <div className="text-xs text-slate-400">{g.label}</div>
                        <div
                          className={`mt-2 inline-block rounded-md border px-2.5 py-1 text-base font-bold ${probBadgeClass(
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
                        className="rounded-lg border border-slate-800 bg-slate-950/70 p-4"
                      >
                        <h3 className="mb-3 text-sm font-semibold text-white">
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
                                className="flex items-center justify-between rounded border border-slate-800/70 bg-slate-900/60 px-3 py-2 text-xs"
                              >
                                <div>
                                  <div className="font-medium text-slate-100">
                                    {idx + 1}. {pl.player_name}
                                  </div>
                                  <div className="text-slate-400">
                                    Pase cheie: {pl.key_passes} · Pase/90m: {pl.assists_per_90}
                                  </div>
                                </div>
                                <span className="rounded bg-emerald-500/20 px-2 py-1 font-semibold text-emerald-300">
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
          )}
        </div>
      </div>
    </div>
  );
}
