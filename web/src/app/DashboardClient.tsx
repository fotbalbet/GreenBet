"use client";

import React, { useEffect, useMemo, useState } from "react";
import { createClient, type User } from "@supabase/supabase-js";
import {
  ArrowUpRight,
  Calendar,
  Check,
  ChevronRight,
  Copy,
  Flame,
  Home,
  ListChecks,
  Lock,
  MessageSquare,
  LogOut,
  Plus,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Ticket,
  Trash2,
  Trophy,
  X as CloseIcon,
} from "lucide-react";
import ChatBox from "./ChatBox";
import { buildRuleBasedAnalysis } from "../lib/ruleBasedAnalysis";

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

export interface HalvesGoalsBlock {
  expected_1h?: number;
  expected_2h?: number;
  prob_goal_1h?: number;
  prob_goal_2h?: number;
  home_avg_1h?: number;
  home_avg_2h?: number;
  away_avg_1h?: number;
  away_avg_2h?: number;
  used_ht_data?: boolean;
}

export interface H2HMatchItem {
  fixture_id?: number;
  date?: string | null;
  league_name?: string | null;
  home_team?: string | null;
  away_team?: string | null;
  home_goals?: number | null;
  away_goals?: number | null;
  gg?: boolean;
  over_25?: boolean;
}

export interface H2HGoalsBlock {
  home_scores_pct?: number;
  away_scores_pct?: number;
  gg_pct?: number;
  home_last_5?: H2HMatchItem[];
  away_last_5?: H2HMatchItem[];
  h2h_last_5?: H2HMatchItem[];
}

export type RealOddsMap = Record<string, number | string | null | undefined>;

export interface PredictionData {
  fixture_id: number;
  prob_1: number | string | null;
  prob_x: number | string | null;
  prob_2: number | string | null;
  prob_over_15: number | string | null;
  prob_over_25: number | string | null;
  prob_over_35: number | string | null;
  halves_goals_json?: HalvesGoalsBlock | null;
  total_shots_json?: StatMarketBlock | null;
  corners_json: StatMarketBlock | null;
  shots_on_goal_json: StatMarketBlock | null;
  cards_json: StatMarketBlock | null;
  fouls_json: StatMarketBlock | null;
  top_passers_json: {
    home?: PasserStat[];
    away?: PasserStat[];
  } | null;
  h2h_goals_json?: H2HGoalsBlock | null;
  real_odds_json?: RealOddsMap | null;
  bookmaker_name?: string | null;
  odds_updated_at?: string | null;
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

export interface DailyPickItem {
  id?: number;
  fixture_id: number;
  pick_date: string;
  market_label: string;
  prob: number;
  odd: number;
  is_real_odd: boolean;
  bookmaker_name: string | null;
  sort_order?: number;
}

type PickValidationStatus = "won" | "lost" | "pending" | "no_stat";

type NavSection = "home" | "matches" | "daily" | "top15" | "tickets" | "chat";
type DetailTab = "overview" | "goals" | "corners" | "shots" | "cards" | "fouls" | "passers";
type TicketMode = "target_odds" | "manual_odds" | "fixed_count";
type TicketOddsPreference = "prefer_real" | "only_real" | "best_value" | "all_by_prob";
type MatchesDayFilter = "ALL" | "TODAY" | "TOMORROW";

interface RankedPick {
  id: string;
  fixtureId: number;
  matchLabel: string;
  leagueLabel: string;
  matchDate: string;
  marketLabel: string;
  prob: number;
  odd: number;
  isRealOdd: boolean;
  bookmakerName: string | null;
  oddsUpdatedAt: string | null;
  valueEdgePct: number | null;
  targetTab: DetailTab;
  validationStatus?: PickValidationStatus;
  scoreLabel?: string | null;
  analysisText?: string;
}
interface CompetitionMeta {
  country: string;
  label?: string;
}
interface HistoricalMatchMeta {
  fixture_id: number;
  league_id: number | null;
  league_name: string;
  match_date: string;
  status: string;
  home_team_name: string;
  away_team_name: string;
  home_goals: number | null;
  away_goals: number | null;
}

const ALLOWED_LEAGUES_BY_ID: Record<number, CompetitionMeta> = {
  // Cupe Europene de Cluburi
  2: { country: "Cupe Europene", label: "UEFA Champions League" },
  3: { country: "Cupe Europene", label: "UEFA Europa League" },
  848: { country: "Cupe Europene", label: "UEFA Conference League" },
  531: { country: "Cupe Europene", label: "UEFA Super Cup" },

  // Naționale (turnee, calificări, Liga Națiunilor, amicale)
  1: { country: "Naționale", label: "World Cup" },
  4: { country: "Naționale", label: "Euro Championship" },
  5: { country: "Naționale", label: "UEFA Nations League" },
  9: { country: "Naționale", label: "Copa America" },
  10: { country: "Naționale", label: "Amicale Internaționale" },
  32: { country: "Naționale", label: "Calificări CM - Europa" },
  960: { country: "Naționale", label: "Calificări Euro" },

  // Anglia (4 ligi + cupe)
  39: { country: "Anglia", label: "Premier League" },
  40: { country: "Anglia", label: "Championship" },
  41: { country: "Anglia", label: "League One" },
  42: { country: "Anglia", label: "League Two" },
  45: { country: "Anglia", label: "FA Cup" },
  48: { country: "Anglia", label: "EFL Cup (Carabao)" },
  46: { country: "Anglia", label: "EFL Trophy" },
  528: { country: "Anglia", label: "Community Shield" },

  // Spania (2 ligi + cupe)
  140: { country: "Spania", label: "La Liga" },
  141: { country: "Spania", label: "Segunda División" },
  143: { country: "Spania", label: "Copa del Rey" },
  556: { country: "Spania", label: "Supercopa de España" },

  // Italia (2 ligi + cupe)
  135: { country: "Italia", label: "Serie A" },
  136: { country: "Italia", label: "Serie B" },
  137: { country: "Italia", label: "Coppa Italia" },
  547: { country: "Italia", label: "Supercoppa Italiana" },

  // Franța (2 ligi + cupe)
  61: { country: "Franța", label: "Ligue 1" },
  62: { country: "Franța", label: "Ligue 2" },
  66: { country: "Franța", label: "Coupe de France" },
  526: { country: "Franța", label: "Trophée des Champions" },

  // Germania (2 ligi + cupe)
  78: { country: "Germania", label: "Bundesliga" },
  79: { country: "Germania", label: "2. Bundesliga" },
  81: { country: "Germania", label: "DFB-Pokal" },
  529: { country: "Germania", label: "DFL-Supercup" },

  // România (2 ligi + cupe)
  283: { country: "România", label: "Superliga (Liga 1)" },
  284: { country: "România", label: "Liga 2" },
  285: { country: "România", label: "Cupa României" },
  551: { country: "România", label: "Supercupa României" },

  // Austria (2 ligi + cupă)
  218: { country: "Austria", label: "Bundesliga" },
  219: { country: "Austria", label: "2. Liga" },
  220: { country: "Austria", label: "ÖFB-Cup" },

  // Belgia (2 ligi + cupe)
  144: { country: "Belgia", label: "Jupiler Pro League" },
  145: { country: "Belgia", label: "Challenger Pro League" },
  147: { country: "Belgia", label: "Cupa Belgiei" },
  519: { country: "Belgia", label: "Supercupa Belgiei" },

  // Danemarca (2 ligi + cupă)
  119: { country: "Danemarca", label: "Superliga" },
  120: { country: "Danemarca", label: "1. Division" },
  121: { country: "Danemarca", label: "DBU Pokalen" },

  // Elveția (2 ligi + cupă)
  207: { country: "Elveția", label: "Super League" },
  208: { country: "Elveția", label: "Challenge League" },
  209: { country: "Elveția", label: "Cupa Elveției" },

  // Norvegia (2 ligi + cupă)
  103: { country: "Norvegia", label: "Eliteserien" },
  104: { country: "Norvegia", label: "OBOS-ligaen (1. Division)" },
  105: { country: "Norvegia", label: "NM Cupen" },

  // Polonia (2 ligi + cupe)
  106: { country: "Polonia", label: "Ekstraklasa" },
  107: { country: "Polonia", label: "I Liga" },
  108: { country: "Polonia", label: "Cupa Poloniei" },
  727: { country: "Polonia", label: "Supercupa Poloniei" },

  // Portugalia (2 ligi + cupe)
  94: { country: "Portugalia", label: "Primeira Liga" },
  95: { country: "Portugalia", label: "Liga Portugal 2" },
  96: { country: "Portugalia", label: "Taça de Portugal" },
  97: { country: "Portugalia", label: "Taça da Liga" },
  550: { country: "Portugalia", label: "Supertaça" },

  // Turcia (2 ligi + cupe)
  203: { country: "Turcia", label: "Süper Lig" },
  204: { country: "Turcia", label: "1. Lig" },
  206: { country: "Turcia", label: "Cupa Turciei" },
  552: { country: "Turcia", label: "Supercupa Turciei" },

  // Olanda (2 ligi + cupe)
  88: { country: "Olanda", label: "Eredivisie" },
  89: { country: "Olanda", label: "Eerste Divisie" },
  90: { country: "Olanda", label: "KNVB Beker" },
  543: { country: "Olanda", label: "Johan Cruijff Schaal" },

  // Bulgaria (1 ligă + cupe)
  172: { country: "Bulgaria", label: "Parva Liga" },
  174: { country: "Bulgaria", label: "Cupa Bulgariei" },
  656: { country: "Bulgaria", label: "Supercupa Bulgariei" },

  // Cipru (1 ligă + cupe)
  318: { country: "Cipru", label: "First Division" },
  321: { country: "Cipru", label: "Cupa Ciprului" },
  522: { country: "Cipru", label: "Supercupa Ciprului" },

  // Croația (1 ligă + cupe)
  210: { country: "Croația", label: "HNL" },
  212: { country: "Croația", label: "Cupa Croației" },
  658: { country: "Croația", label: "Supercupa Croației" },

  // Grecia (1 ligă + cupă)
  197: { country: "Grecia", label: "Super League 1" },
  199: { country: "Grecia", label: "Cupa Greciei" },

  // Cehia (1 ligă + cupă)
  345: { country: "Cehia", label: "Chance Liga (First League)" },
  347: { country: "Cehia", label: "MOL Cup" },

  // Scoția (1 ligă + cupe)
  179: { country: "Scoția", label: "Premiership" },
  181: { country: "Scoția", label: "Scottish Cup" },
  182: { country: "Scoția", label: "League Cup" },

  // Suedia (1 ligă + cupă)
  113: { country: "Suedia", label: "Allsvenskan" },
  115: { country: "Suedia", label: "Svenska Cupen" },

  // Slovacia (1 ligă + cupă)
  332: { country: "Slovacia", label: "Niké Liga" },
  334: { country: "Slovacia", label: "Cupa Slovaciei" },
};

const UPCOMING_MATCH_STATUSES = new Set(["NS", "TBD"]);

function getCompetitionMeta(m: MatchRow): CompetitionMeta | null {
  if (m.league_id !== null && ALLOWED_LEAGUES_BY_ID[m.league_id]) {
    return ALLOWED_LEAGUES_BY_ID[m.league_id];
  }
  return null;
}

function toNum(v: number | string | null | undefined): number {
  if (v === null || v === undefined) return 0;
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

function toLocalDateKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function getDateKeyFromIso(iso: string): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return toLocalDateKey(d);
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

function formatDayLabelRo(dateKey: string): string {
  const parts = dateKey.split("-").map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return dateKey;
  const d = new Date(parts[0], parts[1] - 1, parts[2]);
  return d.toLocaleDateString("ro-RO", {
    weekday: "short",
    day: "2-digit",
    month: "short",
  });
}

function estimateOddFromProb(probPct: number): number {
  const clamped = Math.max(4, Math.min(95, probPct));
  const raw = 100 / clamped;
  return Number(Math.max(1.05, Math.min(25, raw)).toFixed(2));
}

function parsePositiveOdd(raw: unknown): number | null {
  if (raw === null || raw === undefined) return null;
  const parsed = typeof raw === "string" ? Number(raw.replace(",", ".").trim()) : Number(raw);
  if (!Number.isFinite(parsed) || parsed <= 1.0) return null;
  return Number(parsed.toFixed(2));
}

function resolveMarketOdd(
  realOdds: RealOddsMap | null | undefined,
  oddsKey: string | undefined,
  probPct: number,
  fallbackKeys: string[] = []
): { odd: number; isRealOdd: boolean } {
  if (realOdds) {
    const keysToTry = oddsKey ? [oddsKey, ...fallbackKeys] : fallbackKeys;
    for (const k of keysToTry) {
      const parsed = parsePositiveOdd(realOdds[k]);
      if (parsed !== null) {
        return { odd: parsed, isRealOdd: true };
      }
    }
  }
  return { odd: estimateOddFromProb(probPct), isRealOdd: false };
}

function probBadgeClass(pct: number): string {
  if (pct >= 65) return "bg-emerald-500/20 text-emerald-300 border-emerald-500/40";
  if (pct >= 45) return "bg-sky-500/20 text-sky-300 border-sky-500/40";
  return "bg-amber-500/15 text-amber-200 border-amber-500/30";
}

function evaluateDailyPick(
  marketLabel: string,
  match: MatchRow | undefined
): { status: PickValidationStatus; scoreLabel: string | null } {
  if (!match) {
    return { status: "pending", scoreLabel: null };
  }

  const hasScore =
    match.home_goals !== null &&
    match.home_goals !== undefined &&
    match.away_goals !== null &&
    match.away_goals !== undefined;

  const scoreLabel = hasScore ? `${match.home_goals} - ${match.away_goals}` : null;
  const finishedStatuses = ["FT", "AET", "PEN"];
  const isFinished = finishedStatuses.includes((match.status ?? "").toUpperCase());

  if (!hasScore || !isFinished) {
    return { status: "pending", scoreLabel };
  }

  const hg = Number(match.home_goals);
  const ag = Number(match.away_goals);
  if (!Number.isFinite(hg) || !Number.isFinite(ag)) {
    return { status: "pending", scoreLabel };
  }

  const totalGoals = hg + ag;
  const lbl = marketLabel.toLowerCase();

  if (lbl.startsWith("1 (") || lbl === "1") {
    return { status: hg > ag ? "won" : "lost", scoreLabel };
  }
  if (lbl.startsWith("x (") || lbl === "x") {
    return { status: hg === ag ? "won" : "lost", scoreLabel };
  }
  if (lbl.startsWith("2 (") || lbl === "2") {
    return { status: ag > hg ? "won" : "lost", scoreLabel };
  }
  if (lbl.startsWith("1x") || lbl === "1x") {
    return { status: hg >= ag ? "won" : "lost", scoreLabel };
  }
  if (lbl.startsWith("x2") || lbl === "x2") {
    return { status: ag >= hg ? "won" : "lost", scoreLabel };
  }
  if (lbl.startsWith("12") || lbl === "12") {
    return { status: hg !== ag ? "won" : "lost", scoreLabel };
  }
  if (lbl.includes("peste 1.5") || lbl.includes("over 1.5")) {
    return { status: totalGoals > 1.5 ? "won" : "lost", scoreLabel };
  }
  if (lbl.includes("peste 2.5") || lbl.includes("over 2.5")) {
    return { status: totalGoals > 2.5 ? "won" : "lost", scoreLabel };
  }
  if (lbl.includes("peste 3.5") || lbl.includes("over 3.5")) {
    return { status: totalGoals > 3.5 ? "won" : "lost", scoreLabel };
  }
  if (lbl.startsWith("gg") || lbl.includes("ambele marchează")) {
    return { status: hg > 0 && ag > 0 ? "won" : "lost", scoreLabel };
  }
  if (lbl.startsWith("ng") || lbl.includes("nu marchează ambele")) {
    return { status: hg === 0 || ag === 0 ? "won" : "lost", scoreLabel };
  }

  const homeLower = (match.home_team_name ?? "").trim().toLowerCase();
  const awayLower = (match.away_team_name ?? "").trim().toLowerCase();
  if (homeLower && lbl.includes(`${homeLower} marchează`)) {
    return { status: hg > 0 ? "won" : "lost", scoreLabel };
  }
  if (awayLower && lbl.includes(`${awayLower} marchează`)) {
    return { status: ag > 0 ? "won" : "lost", scoreLabel };
  }

  return { status: "no_stat", scoreLabel };
}

function getFormOutcome(
  item: H2HMatchItem,
  perspectiveTeam?: string
): { code: "V" | "E" | "Î"; cls: string } | null {
  if (
    item.home_goals === null ||
    item.home_goals === undefined ||
    item.away_goals === null ||
    item.away_goals === undefined
  ) {
    return null;
  }
  const hg = Number(item.home_goals);
  const ag = Number(item.away_goals);
  if (!Number.isFinite(hg) || !Number.isFinite(ag)) return null;

  const teamNorm = (perspectiveTeam ?? "").trim().toLowerCase();
  const homeNorm = (item.home_team ?? "").trim().toLowerCase();
  const awayNorm = (item.away_team ?? "").trim().toLowerCase();

  let teamGoals = hg;
  let oppGoals = ag;

  if (teamNorm && awayNorm && teamNorm === awayNorm && teamNorm !== homeNorm) {
    teamGoals = ag;
    oppGoals = hg;
  }

  if (teamGoals > oppGoals) {
    return { code: "V", cls: "border-emerald-500/40 bg-emerald-500/20 text-emerald-300" };
  }
  if (teamGoals < oppGoals) {
    return { code: "Î", cls: "border-rose-500/40 bg-rose-500/20 text-rose-300" };
  }
  return { code: "E", cls: "border-amber-500/40 bg-amber-500/15 text-amber-300" };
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
        <p className="text-xs text-slate-400">
          Analiză meciuri, meciurile zilei, top procente și bilete
        </p>
      </div>
    </div>
  );
}

function TeamLastFiveColumn({
  title,
  matches,
  perspectiveTeam,
}: {
  title: string;
  matches: H2HMatchItem[];
  perspectiveTeam?: string;
}) {
  return (
    <div className="overflow-hidden rounded-xl border border-slate-800 bg-[#080d17]">
      <div className="flex items-center justify-between border-b border-slate-800 bg-[#111a2e] px-3.5 py-2 text-[11px] font-bold uppercase tracking-wider text-emerald-300">
        <span className="truncate">{title}</span>
        <span className="text-slate-400">{matches.length}/5</span>
      </div>

      {matches.length === 0 ? (
        <div className="px-3.5 py-3 text-xs text-slate-400">
          Nu există ultimele 5 meciuri înregistrate.
        </div>
      ) : (
        <div className="divide-y divide-slate-800/80">
          {matches.slice(0, 5).map((item, idx) => {
            const hasScore =
              item.home_goals !== null &&
              item.home_goals !== undefined &&
              item.away_goals !== null &&
              item.away_goals !== undefined;
            const scoreText = hasScore
              ? `${item.home_goals} - ${item.away_goals}`
              : "vs";
            const outcome = getFormOutcome(item, perspectiveTeam);

            return (
              <div
                key={`${item.fixture_id ?? "m"}-${idx}`}
                className="flex items-center justify-between gap-2 px-3.5 py-2 text-xs"
              >
                <div className="min-w-0 flex-1">
                  <div className="truncate font-semibold text-slate-100">
                    {item.home_team ?? "Gazde"}{" "}
                    <span className="mx-1 rounded bg-slate-800 px-1.5 py-0.5 font-extrabold text-emerald-300">
                      {scoreText}
                    </span>{" "}
                    {item.away_team ?? "Oaspeți"}
                  </div>
                  <div className="mt-0.5 text-[10px] text-slate-400">
                    {item.date ? formatShortDateRo(item.date) : "-"}
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-1">
                  {outcome && (
                    <span
                      className={`rounded border px-1.5 py-0.5 text-[10px] font-extrabold ${outcome.cls}`}
                    >
                      {outcome.code}
                    </span>
                  )}
                  {item.gg && (
                    <span className="rounded border border-amber-500/40 bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-bold text-amber-300">
                      GG
                    </span>
                  )}
                  {item.over_25 && (
                    <span className="rounded border border-sky-500/40 bg-sky-500/15 px-1.5 py-0.5 text-[10px] font-bold text-sky-300">
                      +2.5
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function LastFivePerTeamSubTeams({
  h2hBlock,
  homeName,
  awayName,
}: {
  h2hBlock: H2HGoalsBlock | null | undefined;
  homeName: string;
  awayName: string;
}) {
  const homeList = Array.isArray(h2hBlock?.home_last_5) ? h2hBlock.home_last_5 : [];
  const awayList = Array.isArray(h2hBlock?.away_last_5) ? h2hBlock.away_last_5 : [];

  return (
    <div className="border-b border-slate-800/90 bg-[#0d1424] px-5 py-3.5">
      <div className="mb-2.5 text-xs font-bold uppercase tracking-wider text-emerald-300">
        Ultimele 5 meciuri jucate de fiecare echipă
      </div>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <TeamLastFiveColumn
          title={`Gazde — ${homeName}`}
          matches={homeList}
          perspectiveTeam={homeName}
        />
        <TeamLastFiveColumn
          title={`Oaspeți — ${awayName}`}
          matches={awayList}
          perspectiveTeam={awayName}
        />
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

function PassersList({
  title,
  players,
}: {
  title: string;
  players?: PasserStat[];
}) {
  if (!players || players.length === 0) {
    return (
      <div className="rounded-xl border border-slate-800 bg-[#0d1424] p-4 text-sm text-slate-400">
        Nu există date despre top pasatori pentru {title}.
      </div>
    );
  }

  return (
    <div className="overflow-hidden rounded-xl border border-slate-800 bg-[#0d1424]">
      <div className="border-b border-slate-800 bg-[#121c30] px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-emerald-300">
        {title}
      </div>
      <div className="divide-y divide-slate-800/80">
        {players.map((p, i) => (
          <div
            key={`${p.player_name}-${i}`}
            className="flex items-center justify-between gap-3 px-4 py-3 text-sm"
          >
            <div>
              <div className="font-semibold text-white">{p.player_name}</div>
              <div className="text-xs text-slate-400">
                Pase cheie: {toNum(p.key_passes)} • Total pase: {toNum(p.passes_total)}
              </div>
            </div>
            <div className="text-right">
              <div className="text-xs font-bold text-emerald-300">
                {toNum(p.assists)} assisturi
              </div>
              <div className="text-[11px] text-slate-400">
                {toNum(p.assists_per_90).toFixed(2)} / 90m
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function buildAllCandidatePicksForMatches(matches: MatchRow[]): RankedPick[] {
  const candidates: RankedPick[] = [];

  for (const m of matches) {
    const p = m.prediction;
    if (!p) continue;

    const meta = getCompetitionMeta(m);
    const leagueLabel = meta ? `${meta.country} • ${meta.label ?? m.league_name}` : m.league_name;
    const matchLabel = `${m.home_team_name} vs ${m.away_team_name}`;
    const bookmakerName = p.bookmaker_name ? String(p.bookmaker_name).trim() : null;
    const oddsUpdatedAt = p.odds_updated_at ? String(p.odds_updated_at) : null;

    const p1 = toNum(p.prob_1);
    const px = toNum(p.prob_x);
    const p2 = toNum(p.prob_2);
    const ggPct = toNum(p.h2h_goals_json?.gg_pct);

    const dc1xProb = p1 > 0 && px > 0 ? Math.min(99, Number((p1 + px).toFixed(1))) : 0;
    const dcx2Prob = px > 0 && p2 > 0 ? Math.min(99, Number((px + p2).toFixed(1))) : 0;
    const dc12Prob = p1 > 0 && p2 > 0 ? Math.min(99, Number((p1 + p2).toFixed(1))) : 0;
    const ngProb = ggPct > 0 ? Math.max(1, Number((100 - ggPct).toFixed(1))) : 0;

    const pushMarket = (
      suffix: string,
      marketLabel: string,
      rawVal: number | string | null | undefined,
      targetTab: DetailTab,
      oddsKey?: string,
      fallbackKeys: string[] = []
    ) => {
      const val = toNum(rawVal);
      if (val > 0 && val <= 100) {
        const resolved = resolveMarketOdd(p.real_odds_json, oddsKey, val, fallbackKeys);
        const impliedPct = resolved.odd > 1 ? 100 / resolved.odd : 0;
        const valueEdgePct =
          resolved.isRealOdd && impliedPct > 0
            ? Number((val - impliedPct).toFixed(1))
            : null;

        candidates.push({
          id: `${m.fixture_id}-${suffix}`,
          fixtureId: m.fixture_id,
          matchLabel,
          leagueLabel,
          matchDate: m.match_date,
          marketLabel,
          prob: val,
          odd: resolved.odd,
          isRealOdd: resolved.isRealOdd,
          bookmakerName: resolved.isRealOdd ? bookmakerName : null,
          oddsUpdatedAt: resolved.isRealOdd ? oddsUpdatedAt : null,
          valueEdgePct,
          targetTab,
        });
      }
    };

    pushMarket("1", "1 (Victorie Gazde)", p.prob_1, "overview", "1");
    pushMarket("X", "X (Egal)", p.prob_x, "overview", "X");
    pushMarket("2", "2 (Victorie Oaspeți)", p.prob_2, "overview", "2");

    if (dc1xProb >= 55) {
      pushMarket("1X", "1X (Gazde sau Egal)", dc1xProb, "overview", "1X", ["home_draw", "1x"]);
    }
    if (dcx2Prob >= 55) {
      pushMarket("X2", "X2 (Egal sau Oaspeți)", dcx2Prob, "overview", "X2", ["draw_away", "x2"]);
    }
    if (dc12Prob >= 65) {
      pushMarket("12", "12 (Fără egal)", dc12Prob, "overview", "12", ["home_away", "12"]);
    }

    pushMarket("o15", "Peste 1.5 Goluri", p.prob_over_15, "overview", "over_15");
    pushMarket("o25", "Peste 2.5 Goluri", p.prob_over_25, "overview", "over_25");
    pushMarket("o35", "Peste 3.5 Goluri", p.prob_over_35, "overview", "over_35");

    pushMarket("gg", "GG (Ambele marchează)", p.h2h_goals_json?.gg_pct, "goals", "gg");
    if (ngProb >= 50) {
      pushMarket("ng", "NG (Nu marchează ambele)", ngProb, "goals", "ng", ["btts_no"]);
    }
    pushMarket(
      "hscore",
      `${m.home_team_name} marchează`,
      p.h2h_goals_json?.home_scores_pct,
      "goals"
    );
    pushMarket(
      "ascore",
      `${m.away_team_name} marchează`,
      p.h2h_goals_json?.away_scores_pct,
      "goals"
    );
    pushMarket("g1h", "Gol în Prima Repriză (1H)", p.halves_goals_json?.prob_goal_1h, "goals", "goal_1h");
    pushMarket("g2h", "Gol în A Doua Repriză (2H)", p.halves_goals_json?.prob_goal_2h, "goals", "goal_2h");

    pushMarket("c85", "Total peste 8.5 cornere", p.corners_json?.prob_total_over_85, "corners");
    pushMarket("c95", "Total peste 9.5 cornere", p.corners_json?.prob_total_over_95, "corners");
    pushMarket("c105", "Total peste 10.5 cornere", p.corners_json?.prob_total_over_105, "corners");

    pushMarket(
      "sot85",
      "Total peste 8.5 șuturi pe poartă",
      p.shots_on_goal_json?.prob_total_over_85,
      "shots"
    );
    pushMarket(
      "ts205",
      "Total peste 20.5 șuturi totale",
      p.total_shots_json?.prob_total_over_205,
      "shots"
    );
    pushMarket(
      "ts225",
      "Total peste 22.5 șuturi totale",
      p.total_shots_json?.prob_total_over_225,
      "shots"
    );

    pushMarket(
      "cd35",
      "Total peste 3.5 cartonașe",
      p.cards_json?.prob_total_over_35,
      "cards"
    );
    pushMarket(
      "fl225",
      "Total peste 22.5 faulturi",
      p.fouls_json?.prob_total_over_225,
      "fouls"
    );
  }

  return candidates;
}

function buildRankedPicksForMatches(
  matches: MatchRow[],
  oddsPreference: TicketOddsPreference = "all_by_prob",
  minLegOdd: number = 1.0,
  maxLegOdd: number = 999,
  minValuePct: number = 0
): RankedPick[] {
  const allCandidates = buildAllCandidatePicksForMatches(matches);
  const filteredCandidates = allCandidates.filter((c) => {
    if ((oddsPreference === "only_real" || oddsPreference === "best_value") && !c.isRealOdd) {
      return false;
    }
    if (c.odd < minLegOdd || c.odd > maxLegOdd) return false;
    if (minValuePct > 0) {
      if (!c.isRealOdd || c.valueEdgePct === null || c.valueEdgePct < minValuePct) {
        return false;
      }
    }
    return true;
  });

  const comparePicks = (a: RankedPick, b: RankedPick) => {
    if (oddsPreference === "best_value") {
      const va = a.valueEdgePct ?? -999;
      const vb = b.valueEdgePct ?? -999;
      if (vb !== va) return vb - va;
    }
    if (oddsPreference === "prefer_real" && a.isRealOdd !== b.isRealOdd) {
      return a.isRealOdd ? -1 : 1;
    }
    if (b.prob !== a.prob) return b.prob - a.prob;
    return a.matchDate.localeCompare(b.matchDate);
  };

  filteredCandidates.sort(comparePicks);

  // Un singur pronostic per meci
  const seenFixtures = new Set<number>();
  const uniquePerMatch: RankedPick[] = [];
  for (const item of filteredCandidates) {
    if (seenFixtures.has(item.fixtureId)) continue;
    seenFixtures.add(item.fixtureId);
    uniquePerMatch.push(item);
  }

  uniquePerMatch.sort(comparePicks);

  return uniquePerMatch;
}

function generateTicketPicks(
  dayPicks: RankedPick[],
  mode: TicketMode,
  targetOddPreset: number,
  manualOddValue: number,
  fixedMatchCount: number,
  shuffleSeed: number,
  excludedFixtureIds: Set<number>
): { picks: RankedPick[]; totalOdd: number; realOddsCount: number; reachedGoal: boolean } {
  const eligible = dayPicks.filter((item) => !excludedFixtureIds.has(item.fixtureId));
  if (eligible.length === 0) {
    return { picks: [], totalOdd: 0, realOddsCount: 0, reachedGoal: false };
  }

  const ordered = [...eligible];
  if (shuffleSeed > 0) {
    const windowSize = Math.min(4, ordered.length);
    for (let i = 0; i < ordered.length - windowSize; i += windowSize) {
      const shift = (shuffleSeed + i) % windowSize;
      if (shift > 0 && i + shift < ordered.length) {
        const temp = ordered[i];
        ordered[i] = ordered[i + shift];
        ordered[i + shift] = temp;
      }
    }
  }

  if (mode === "fixed_count") {
    const count = Math.max(1, Math.min(20, Math.floor(fixedMatchCount) || 1, ordered.length));
    const chosen = ordered.slice(0, count);
    const totalOdd = Number(
      chosen.reduce((acc, item) => acc * item.odd, 1).toFixed(2)
    );
    const realOddsCount = chosen.filter((item) => item.isRealOdd).length;
    return { picks: chosen, totalOdd, realOddsCount, reachedGoal: chosen.length === count };
  }

  const desiredOdd =
    mode === "manual_odds"
      ? Math.max(1.1, Math.min(5000, Number(manualOddValue) || 100))
      : Math.max(1.1, Number(targetOddPreset) || 3);

  const chosen: RankedPick[] = [];
  let runningOdd = 1;
  const maxLegs = 25;

  for (const item of ordered) {
    if (chosen.length >= maxLegs) break;
    chosen.push(item);
    runningOdd *= item.odd;
    if (runningOdd >= desiredOdd) {
      break;
    }
  }

  const realOddsCount = chosen.filter((item) => item.isRealOdd).length;

  return {
    picks: chosen,
    totalOdd: Number(runningOdd.toFixed(2)),
    realOddsCount,
   reachedGoal: runningOdd >= desiredOdd,
  };
}

type ManualPickOverride = "auto" | "won" | "lost" | "pending";

const MANUAL_PICK_OVERRIDES_STORAGE_KEY = "greenbet_manual_pick_overrides_v1";

function getPickOverrideKey(
  pickId: number | string | undefined,
  fixtureId: number,
  pickDate: string,
  marketLabel: string
): string {
  return pickId !== undefined && pickId !== null
    ? `id:${pickId}`
    : `key:${fixtureId}|${pickDate}|${marketLabel}`;
}

export default function DashboardClient({
  initialMatches,
  initialDailyPicks = [],
}: {
  initialMatches: MatchRow[];
  initialDailyPicks?: DailyPickItem[];
}) {
  const [activeNav, setActiveNav] = useState<NavSection>("home");
  const [search, setSearch] = useState("");
  const [selectedCountry, setSelectedCountry] = useState("ALL");
  const [selectedLeague, setSelectedLeague] = useState("ALL");
  const [matchesDayFilter, setMatchesDayFilter] = useState<MatchesDayFilter>("ALL");
  const [onlyUpcoming, setOnlyUpcoming] = useState(true);
  const [onlyValueMatches, setOnlyValueMatches] = useState(false);
  const [minProb, setMinProb] = useState<number>(0);
  const [selectedFixtureId, setSelectedFixtureId] = useState<number | null>(
    initialMatches[0]?.fixture_id ?? null
  );
  const [activeTab, setActiveTab] = useState<DetailTab>("overview");

  // Supabase client (doar în browser, opțional dacă sunt setate variabilele NEXT_PUBLIC_*)
  const supabaseClient = useMemo(() => {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    if (!url || !anonKey) return null;
    return createClient(url, anonKey);
  }, []);

  const [adminUser, setAdminUser] = useState<User | null>(null);
  const [authEmail, setAuthEmail] = useState("");
  const [authPassword, setAuthPassword] = useState("");
  const [authLoading, setAuthLoading] = useState(false);
  const [authMessage, setAuthMessage] = useState<string | null>(null);
  const [picksLoading, setPicksLoading] = useState<boolean>(false);

  // Stare pentru secțiunea Meciurile zilei
  const todayKey = useMemo(() => toLocalDateKey(new Date()), []);
  const tomorrowKey = useMemo(() => {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    return toLocalDateKey(d);
  }, []);

  const [dailyPicks, setDailyPicks] = useState<DailyPickItem[]>(initialDailyPicks);
  const [dailyDateKey, setDailyDateKey] = useState<string>(todayKey);
  const [pickFixtureIdInput, setPickFixtureIdInput] = useState<string>("");
  const [pickMarketChoice, setPickMarketChoice] = useState<string>("AUTO");
  const [dailyStatusMsg, setDailyStatusMsg] = useState<string | null>(null);
  const [dailyTicketCount, setDailyTicketCount] = useState<number>(3);
  const [dailyTicketSeed, setDailyTicketSeed] = useState<number>(0);
  const [dailyExcludedIds, setDailyExcludedIds] = useState<string[]>([]);
  const [copiedDailyTicket, setCopiedDailyTicket] = useState<boolean>(false);
  const [historicalMatchesById, setHistoricalMatchesById] = useState<
    Record<number, HistoricalMatchMeta>
  >({});
  const [manualPickOverrides, setManualPickOverrides] = useState<
    Record<string, ManualPickOverride>
  >(() => {
    if (typeof window === "undefined") return {};
    try {
      const raw = window.localStorage.getItem(MANUAL_PICK_OVERRIDES_STORAGE_KEY);
      return raw ? (JSON.parse(raw) as Record<string, ManualPickOverride>) : {};
    } catch {
      return {};
    }
  });

  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      window.localStorage.setItem(
        MANUAL_PICK_OVERRIDES_STORAGE_KEY,
        JSON.stringify(manualPickOverrides)
      );
    } catch {
      // ignoră erorile de storage
    }
  }, [manualPickOverrides]);

  const setPickManualStatus = (overrideKey: string, nextStatus: ManualPickOverride) => {
    setManualPickOverrides((prev) => {
      if (nextStatus === "auto") {
        const copy = { ...prev };
        delete copy[overrideKey];
        return copy;
      }
      return { ...prev, [overrideKey]: nextStatus };
    });
  };

  // Stare pentru secțiunea Bilete
  const [ticketDayKey, setTicketDayKey] = useState<string>(todayKey);
  const [ticketMode, setTicketMode] = useState<TicketMode>("target_odds");
  const [ticketOddsPreference, setTicketOddsPreference] =
    useState<TicketOddsPreference>("prefer_real");
  const [targetOddPreset, setTargetOddPreset] = useState<number>(3);
  const [manualOddInput, setManualOddInput] = useState<string>("100");
  const [fixedMatchCount, setFixedMatchCount] = useState<number>(4);
  const [minLegOddInput, setMinLegOddInput] = useState<string>("");
  const [maxLegOddInput, setMaxLegOddInput] = useState<string>("");
  const [minValuePct, setMinValuePct] = useState<number>(0);
  const [excludedFixtureIds, setExcludedFixtureIds] = useState<number[]>([]);
  const [ticketSeed, setTicketSeed] = useState<number>(0);
  const [copiedTicket, setCopiedTicket] = useState<boolean>(false);

  useEffect(() => {
    if (!supabaseClient) return;
    let mounted = true;
    supabaseClient.auth.getUser().then(({ data }) => {
      if (mounted) setAdminUser(data.user ?? null);
    });
    const { data: listener } = supabaseClient.auth.onAuthStateChange((_event, session) => {
      if (mounted) setAdminUser(session?.user ?? null);
    });
    return () => {
      mounted = false;
      listener.subscription.unsubscribe();
    };
  }, [supabaseClient]);

 useEffect(() => {
    if (!supabaseClient) return;
    let active = true;
    setPicksLoading(true);

    const loadDailyPicks = async () => {
      try {
        const { data, error } = await supabaseClient
          .from("daily_picks")
          .select("*")
          .order("pick_date", { ascending: false })
          .order("sort_order", { ascending: true })
          .order("id", { ascending: true });

        if (!active) return;
        if (error || !Array.isArray(data)) return;

        setDailyPicks(
          data.map((row) => ({
            id: row.id,
            fixture_id: Number(row.fixture_id),
            pick_date: String(row.pick_date),
            market_label: String(row.market_label),
            prob: Number(row.prob),
            odd: Number(row.odd),
            is_real_odd: Boolean(row.is_real_odd),
            bookmaker_name: row.bookmaker_name ? String(row.bookmaker_name) : null,
            sort_order: Number(row.sort_order ?? 0),
          }))
        );
      } finally {
        if (active) setPicksLoading(false);
      }
    };

    void loadDailyPicks();

    return () => {
      active = false;
    };
  }, [supabaseClient]);

  const allowedMatches = useMemo(() => {
    return initialMatches.filter((m) => getCompetitionMeta(m) !== null);
  }, [initialMatches]);

  const matchByFixtureId = useMemo(() => {
    const map = new Map<number, MatchRow>();
    for (const m of allowedMatches) {
      map.set(m.fixture_id, m);
    }
    return map;
  }, [allowedMatches]);
  const dailyAvailableDays = useMemo(() => {
    const set = new Set<string>([todayKey]);
    for (const dp of dailyPicks) {
      if (dp.pick_date) set.add(dp.pick_date);
    }
    for (const m of allowedMatches) {
      const dk = getDateKeyFromIso(m.match_date);
      if (dk && dk >= todayKey) set.add(dk);
    }
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [dailyPicks, allowedMatches, todayKey]);

  const addableMatches = useMemo(() => {
    const nowMs = Date.now();
    return allowedMatches.filter((m) => {
      const dk = getDateKeyFromIso(m.match_date);
      if (!dk || dk < todayKey) return false;

      const status = (m.status || "").toUpperCase();
      const isFinished =
        status === "FT" ||
        status === "AET" ||
        status === "PEN" ||
        status === "PST" ||
        status === "CANC" ||
        status === "ABD" ||
        status === "AWD" ||
        status === "WO";
      if (isFinished) return false;

      const matchMs = Date.parse(m.match_date);
      if (Number.isFinite(matchMs) && matchMs < nowMs - 15 * 60 * 1000) {
        return false;
      }

      return true;
    });
  }, [allowedMatches, todayKey]);
  
  const candidateMatchesForDaily = useMemo(() => {
    const dayMatches = addableMatches.filter(
      (m) => getDateKeyFromIso(m.match_date) === dailyDateKey
    );
    return dayMatches.length > 0 ? dayMatches : addableMatches;
  }, [addableMatches, dailyDateKey]);

  useEffect(() => {
    if (candidateMatchesForDaily.length > 0) {
      const exists = candidateMatchesForDaily.some(
        (m) => String(m.fixture_id) === pickFixtureIdInput
      );
      if (!exists) {
        setPickFixtureIdInput(String(candidateMatchesForDaily[0].fixture_id));
      }
    }
  }, [candidateMatchesForDaily, pickFixtureIdInput]);

  const currentDayDailyPicks = useMemo(() => {
    return dailyPicks.filter((dp) => dp.pick_date === dailyDateKey);
  }, [dailyPicks, dailyDateKey]);

  useEffect(() => {
    if (!supabaseClient || currentDayDailyPicks.length === 0) return;

    const missingIds = Array.from(
      new Set(
        currentDayDailyPicks
          .map((dp) => dp.fixture_id)
          .filter(
            (id) => !matchByFixtureId.has(id) && !historicalMatchesById[id]
          )
      )
    );

    if (missingIds.length === 0) return;

    let active = true;

    const loadMissingMatches = async () => {
      const { data, error } = await supabaseClient
        .from("matches")
        .select(
          "fixture_id, league_id, league_name, match_date, status, home_team_name, away_team_name, home_goals, away_goals"
        )
        .in("fixture_id", missingIds);

      if (!active || error || !Array.isArray(data) || data.length === 0) {
        return;
      }

      setHistoricalMatchesById((prev) => {
        const next = { ...prev };
        for (const row of data) {
          const id = Number(row.fixture_id);
          if (!Number.isFinite(id)) continue;
          next[id] = {
            fixture_id: id,
            league_id: row.league_id !== null ? Number(row.league_id) : null,
            league_name: String(row.league_name ?? "Competiție"),
            match_date: String(row.match_date ?? ""),
            status: String(row.status ?? ""),
            home_team_name: String(row.home_team_name ?? `Echipa gazdă #${id}`),
            away_team_name: String(row.away_team_name ?? `Echipa oaspete #${id}`),
            home_goals: row.home_goals !== null ? Number(row.home_goals) : null,
            away_goals: row.away_goals !== null ? Number(row.away_goals) : null,
          };
        }
        return next;
      });
    };

    void loadMissingMatches();

    return () => {
      active = false;
    };
  }, [supabaseClient, currentDayDailyPicks, matchByFixtureId, historicalMatchesById]);

  const dailyRankedPicks = useMemo<RankedPick[]>(() => {
    return currentDayDailyPicks.map((dp, index) => {
  const m = matchByFixtureId.get(dp.fixture_id);
      const fallbackMatch = !m ? historicalMatchesById[dp.fixture_id] : undefined;
      const meta = m
        ? getCompetitionMeta(m)
        : fallbackMatch?.league_id !== null &&
            fallbackMatch?.league_id !== undefined
          ? ALLOWED_LEAGUES_BY_ID[fallbackMatch.league_id] ?? null
          : null;
      const leagueLabel = m
        ? meta
          ? `${meta.country} • ${meta.label ?? m.league_name}`
          : m.league_name
        : fallbackMatch
          ? meta
            ? `${meta.country} • ${meta.label ?? fallbackMatch.league_name}`
            : fallbackMatch.league_name
          : "Competiție";
      const matchLabel = m
        ? `${m.home_team_name} vs ${m.away_team_name}`
        : fallbackMatch
          ? `${fallbackMatch.home_team_name} vs ${fallbackMatch.away_team_name}`
          : `Meci #${dp.fixture_id}`;
      const matchDate =
        m?.match_date ??
        fallbackMatch?.match_date ??
        `${dp.pick_date}T18:00:00Z`;
      const impliedPct = dp.odd > 1 ? 100 / dp.odd : 0;
      const valueEdgePct =
        dp.is_real_odd && impliedPct > 0
          ? Number((dp.prob - impliedPct).toFixed(1))
          : null;
      const evaluated = evaluateDailyPick(dp.market_label, m);
      const overrideKey = getPickOverrideKey(
        dp.id,
        dp.fixture_id,
        dp.pick_date,
        dp.market_label
      );
      const manualOverride = manualPickOverrides[overrideKey] ?? "auto";
      const resolvedStatus: PickValidationStatus =
        manualOverride === "auto" ? evaluated.status : manualOverride;
      const probNum = toNum(dp.prob);

     const analysisText = buildRuleBasedAnalysis({
        marketLabel: dp.market_label,
        prob: probNum,
        valueEdgePct,
        isRealOdd: Boolean(dp.is_real_odd),
        bookmakerName: dp.is_real_odd ? dp.bookmaker_name : null,
        adminUser: Boolean(adminUser),
        validationStatus:
          resolvedStatus === "won" ||
          resolvedStatus === "lost" ||
          resolvedStatus === "pending"
            ? resolvedStatus
            : undefined,
        homeTeam: m?.home_team_name ?? null,
        awayTeam: m?.away_team_name ?? null,
        isHomeTeam: true,
      });

      return {
        id: `daily-${dp.id ?? index}-${dp.fixture_id}-${dp.market_label}`,
        fixtureId: dp.fixture_id,
        matchLabel,
        leagueLabel,
        matchDate,
        marketLabel: dp.market_label,
        prob: probNum,
        odd: dp.odd > 1 ? dp.odd : estimateOddFromProb(probNum),
        isRealOdd: Boolean(dp.is_real_odd),
        bookmakerName: dp.is_real_odd ? dp.bookmaker_name : null,
        oddsUpdatedAt: m?.prediction?.odds_updated_at ?? null,
        valueEdgePct,
        targetTab: "overview",
        validationStatus: resolvedStatus,
        scoreLabel: evaluated.scoreLabel,
        analysisText,
      };
    });
  }, [currentDayDailyPicks, matchByFixtureId, historicalMatchesById, manualPickOverrides, adminUser]);

  const dailyValidationSummary = useMemo(() => {
    let won = 0;
    let lost = 0;
    let pending = 0;
    for (const p of dailyRankedPicks) {
      if (p.validationStatus === "won") won += 1;
      else if (p.validationStatus === "lost") lost += 1;
      else if (p.validationStatus === "pending") pending += 1;
    }
    const settled = won + lost;
    const winRatePct = settled > 0 ? Number(((won / settled) * 100).toFixed(1)) : null;
    return { won, lost, pending, settled, winRatePct };
  }, [dailyRankedPicks]);

  const dailyExcludedSet = useMemo(() => new Set<string>(dailyExcludedIds), [dailyExcludedIds]);

  const dailyUpcomingPicks = useMemo(() => {
    return dailyRankedPicks.filter((p) => {
      if (dailyExcludedSet.has(p.id)) return false;
      const m = matchByFixtureId.get(p.fixtureId);
      const status = (m?.status ?? "").toUpperCase();
      if (status) {
        return UPCOMING_MATCH_STATUSES.has(status);
      }
      // Fallback dacă meciul nu e găsit în map: păstrează doar dacă nu are scor deja
      return !p.scoreLabel;
    });
  }, [dailyRankedPicks, dailyExcludedSet, matchByFixtureId]);

  const dailyGeneratedTicket = useMemo(() => {
    const eligible = dailyUpcomingPicks;
    if (eligible.length === 0) {
      return { picks: [], totalOdd: 0, realOddsCount: 0, availableCount: 0 };
    }
    const ordered = [...eligible];
    if (dailyTicketSeed > 0 && ordered.length > 1) {
      const shift = dailyTicketSeed % ordered.length;
      const rotated = [...ordered.slice(shift), ...ordered.slice(0, shift)];
      ordered.splice(0, ordered.length, ...rotated);
    }
    const maxAllowed = ordered.length;
    const count = Math.max(
      1,
      Math.min(maxAllowed, Math.floor(dailyTicketCount) || 1)
    );
    const chosen = ordered.slice(0, count);
    const totalOdd = Number(chosen.reduce((acc, item) => acc * item.odd, 1).toFixed(2));
    const realOddsCount = chosen.filter((item) => item.isRealOdd).length;
    return {
      picks: chosen,
      totalOdd,
      realOddsCount,
      availableCount: ordered.length,
    };
  }, [dailyUpcomingPicks, dailyTicketCount, dailyTicketSeed]);

  const valueFixtureIds = useMemo(() => {
    const allPicks = buildAllCandidatePicksForMatches(allowedMatches);
    const set = new Set<number>();
    for (const pick of allPicks) {
      if (pick.isRealOdd && pick.valueEdgePct !== null && pick.valueEdgePct >= 3) {
        set.add(pick.fixtureId);
      }
    }
    return set;
  }, [allowedMatches]);

  const availableDays = useMemo(() => {
    const set = new Set<string>([todayKey]);
    for (const m of allowedMatches) {
      const dk = getDateKeyFromIso(m.match_date);
      if (dk) set.add(dk);
    }
    return Array.from(set).sort();
  }, [allowedMatches, todayKey]);

  const todayMatches = useMemo(() => {
    return allowedMatches.filter((m) => getDateKeyFromIso(m.match_date) === todayKey);
  }, [allowedMatches, todayKey]);

  const top15Today = useMemo(() => {
    return buildRankedPicksForMatches(todayMatches, "all_by_prob").slice(0, 15);
  }, [todayMatches]);

  const ticketDayMatches = useMemo(() => {
    return allowedMatches.filter((m) => getDateKeyFromIso(m.match_date) === ticketDayKey);
  }, [allowedMatches, ticketDayKey]);

  const parsedMinLegOdd = useMemo(() => {
    const n = Number(minLegOddInput.replace(",", ".").trim());
    return Number.isFinite(n) && n > 1 ? n : 1.0;
  }, [minLegOddInput]);

  const parsedMaxLegOdd = useMemo(() => {
    const n = Number(maxLegOddInput.replace(",", ".").trim());
    return Number.isFinite(n) && n > 1 ? n : 999;
  }, [maxLegOddInput]);

  const ticketDayRankedPicks = useMemo(() => {
    return buildRankedPicksForMatches(
      ticketDayMatches,
      ticketOddsPreference,
      parsedMinLegOdd,
      parsedMaxLegOdd,
      minValuePct
    );
  }, [ticketDayMatches, ticketOddsPreference, parsedMinLegOdd, parsedMaxLegOdd, minValuePct]);

  const ticketDayRealOnlyCount = useMemo(() => {
    return buildRankedPicksForMatches(
      ticketDayMatches,
      "only_real",
      parsedMinLegOdd,
      parsedMaxLegOdd,
      minValuePct
    ).length;
  }, [ticketDayMatches, parsedMinLegOdd, parsedMaxLegOdd, minValuePct]);

  const ticketDayValueCount = useMemo(() => {
    const threshold = minValuePct > 0 ? minValuePct : 3;
    return buildRankedPicksForMatches(
      ticketDayMatches,
      "best_value",
      parsedMinLegOdd,
      parsedMaxLegOdd,
      threshold
    ).length;
  }, [ticketDayMatches, parsedMinLegOdd, parsedMaxLegOdd, minValuePct]);

  const latestOddsUpdatedAt = useMemo(() => {
    let latest: string | null = null;
    let latestTime = 0;
    for (const m of ticketDayMatches) {
      const iso = m.prediction?.odds_updated_at;
      if (!iso) continue;
      const t = new Date(iso).getTime();
      if (Number.isFinite(t) && t > latestTime) {
        latestTime = t;
        latest = iso;
      }
    }
    return latest;
  }, [ticketDayMatches]);

  const excludedSet = useMemo(() => new Set<number>(excludedFixtureIds), [excludedFixtureIds]);

  const generatedTicket = useMemo(() => {
    const manualNum = Number(manualOddInput.replace(",", "."));
    return generateTicketPicks(
      ticketDayRankedPicks,
      ticketMode,
      targetOddPreset,
      Number.isFinite(manualNum) && manualNum > 1 ? manualNum : 100,
      fixedMatchCount,
      ticketSeed,
      excludedSet
    );
  }, [
    ticketDayRankedPicks,
    ticketMode,
    targetOddPreset,
    manualOddInput,
    fixedMatchCount,
    ticketSeed,
    excludedSet,
  ]);

  const countries = useMemo(() => {
    const counts = new Map<string, number>();
    for (const m of allowedMatches) {
      const meta = getCompetitionMeta(m);
      if (meta) {
        counts.set(meta.country, (counts.get(meta.country) ?? 0) + 1);
      }
    }
    const priority = [
      "Cupe Europene",
      "Naționale",
      "România",
      "Anglia",
      "Spania",
      "Italia",
      "Germania",
      "Franța",
    ];
    return Array.from(counts.entries())
      .sort((a, b) => {
        const ia = priority.indexOf(a[0]);
        const ib = priority.indexOf(b[0]);
        if (ia !== -1 && ib !== -1) return ia - ib;
        if (ia !== -1) return -1;
        if (ib !== -1) return 1;
        return a[0].localeCompare(b[0], "ro");
      })
      .map(([name, count]) => ({ name, count }));
  }, [allowedMatches]);

  const leagues = useMemo(() => {
    const map = new Map<string, { key: string; label: string; count: number }>();
    for (const m of allowedMatches) {
      const meta = getCompetitionMeta(m);
      if (!meta) continue;
      if (selectedCountry !== "ALL" && meta.country !== selectedCountry) continue;

      const key = m.league_id !== null ? String(m.league_id) : m.league_name;
      const baseLabel = meta.label ?? m.league_name;
      const label = selectedCountry === "ALL" ? `${meta.country} — ${baseLabel}` : baseLabel;

      const existing = map.get(key);
      if (existing) {
        existing.count += 1;
      } else {
        map.set(key, { key, label, count: 1 });
      }
    }
    return Array.from(map.values()).sort((a, b) => a.label.localeCompare(b.label, "ro"));
  }, [allowedMatches, selectedCountry]);

  const getBestMatchProb = (m: MatchRow): number => {
    const p = m.prediction;
    if (!p) return 0;
    const p1 = toNum(p.prob_1);
    const px = toNum(p.prob_x);
    const p2 = toNum(p.prob_2);
    const dc1x = p1 > 0 && px > 0 ? Math.min(99, p1 + px) : 0;
    const dcx2 = px > 0 && p2 > 0 ? Math.min(99, px + p2) : 0;
    const gg = toNum(p.h2h_goals_json?.gg_pct);
    const ng = gg > 0 ? Math.max(1, 100 - gg) : 0;
    return Math.max(
      p1,
      px,
      p2,
      dc1x,
      dcx2,
      toNum(p.prob_over_15),
      toNum(p.prob_over_25),
      toNum(p.prob_over_35),
      gg,
      ng
    );
  };

  const filteredMatches = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allowedMatches.filter((m) => {
      const meta = getCompetitionMeta(m);
      if (!meta) return false;

      if (matchesDayFilter === "TODAY" && getDateKeyFromIso(m.match_date) !== todayKey) {
        return false;
      }
      if (matchesDayFilter === "TOMORROW" && getDateKeyFromIso(m.match_date) !== tomorrowKey) {
        return false;
      }
      const UPCOMING_OR_LIVE_STATUSES = [
        "NS",
        "TBD",
        "1H",
        "HT",
        "2H",
        "ET",
        "BT",
        "P",
        "LIVE",
      ];

      const isUpcomingOrLiveStatus = UPCOMING_OR_LIVE_STATUSES.includes(m.status);
      const matchTime = new Date(m.match_date).getTime();
      // Marjă de ~4 ore în urmă pentru meciurile începute / în desfășurare
      const isWithinActiveWindow =
        Number.isFinite(matchTime) && matchTime >= Date.now() - 4 * 60 * 60 * 1000;

      if (onlyUpcoming && (!isUpcomingOrLiveStatus || !isWithinActiveWindow)) {
        return false;
      }
      if (onlyValueMatches && !valueFixtureIds.has(m.fixture_id)) {
        return false;
      }
      if (selectedCountry !== "ALL" && meta.country !== selectedCountry) {
        return false;
      }
      if (selectedLeague !== "ALL") {
        const key = m.league_id !== null ? String(m.league_id) : m.league_name;
        if (key !== selectedLeague) return false;
      }
      if (q) {
        const hay =
          `${m.home_team_name} ${m.away_team_name} ${m.league_name} ${meta.country}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (minProb > 0 && getBestMatchProb(m) < minProb) {
        return false;
      }
      return true;
    });
  }, [
    allowedMatches,
    matchesDayFilter,
    todayKey,
    tomorrowKey,
    onlyUpcoming,
    onlyValueMatches,
    valueFixtureIds,
    selectedCountry,
    selectedLeague,
    search,
    minProb,
  ]);

  const [matchesSort, setMatchesSort] = useState<"prob_desc" | "date_asc" | "date_desc">("prob_desc");

  const sortedMatches = useMemo(() => {
    const list = [...filteredMatches];
    if (matchesSort === "prob_desc") {
      return list.sort((a, b) => {
        const diff = getBestMatchProb(b) - getBestMatchProb(a);
        if (Math.abs(diff) > 0.05) return diff;
        return new Date(a.match_date).getTime() - new Date(b.match_date).getTime();
      });
    }
    if (matchesSort === "date_desc") {
      return list.sort(
        (a, b) => new Date(b.match_date).getTime() - new Date(a.match_date).getTime()
      );
    }
    return list.sort(
      (a, b) => new Date(a.match_date).getTime() - new Date(b.match_date).getTime()
    );
  }, [filteredMatches, matchesSort]);

  const selectedMatch = useMemo(() => {
    return (
      sortedMatches.find((m) => m.fixture_id === selectedFixtureId) ??
      allowedMatches.find((m) => m.fixture_id === selectedFixtureId) ??
      sortedMatches[0] ??
      null
    );
  }, [sortedMatches, allowedMatches, selectedFixtureId]);

  const pred = selectedMatch?.prediction ?? null;
  const halves = pred?.halves_goals_json ?? null;
  const totalShots = pred?.total_shots_json ?? null;

  const openMatchInMatchesTab = (fixtureId: number, tab: DetailTab = "overview") => {
    setSelectedFixtureId(fixtureId);
    setActiveTab(tab);
    setOnlyUpcoming(false);
    setOnlyValueMatches(false);
    setMatchesDayFilter("ALL");
    setActiveNav("matches");
  };

  const handleAdminLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabaseClient) {
      setAuthMessage("Configurează NEXT_PUBLIC_SUPABASE_URL și NEXT_PUBLIC_SUPABASE_ANON_KEY.");
      return;
    }
    setAuthLoading(true);
    setAuthMessage(null);
    const { error } = await supabaseClient.auth.signInWithPassword({
      email: authEmail.trim(),
      password: authPassword,
    });
    setAuthLoading(false);
    if (error) {
      setAuthMessage(error.message);
    } else {
      setAuthPassword("");
      setAuthMessage("Autentificat cu succes.");
    }
  };

  const handleAdminLogout = async () => {
    if (!supabaseClient) return;
    await supabaseClient.auth.signOut();
    setAuthMessage(null);
  };

  const buildPickPayloadFromMatch = (m: MatchRow, marketChoice: string): DailyPickItem => {
    const p = m.prediction;
    const p1 = toNum(p?.prob_1);
    const px = toNum(p?.prob_x);
    const p2 = toNum(p?.prob_2);
    const o15 = toNum(p?.prob_over_15);
    const o25 = toNum(p?.prob_over_25);
    const gg = toNum(p?.h2h_goals_json?.gg_pct);
    const ng = gg > 0 ? Math.max(1, Number((100 - gg).toFixed(1))) : 0;
    const dc1x = p1 > 0 && px > 0 ? Math.min(99, Number((p1 + px).toFixed(1))) : 0;
    const dcx2 = px > 0 && p2 > 0 ? Math.min(99, Number((px + p2).toFixed(1))) : 0;

    const calcComboProb = (dcProb: number, over25Prob: number) => {
      const dc = Number.isFinite(dcProb) ? dcProb / 100 : 0;
      const o25 = Number.isFinite(over25Prob) ? over25Prob / 100 : 0;
      if (dc <= 0 || o25 <= 0) return 0;
      const raw = Math.min(dc, o25) * 0.65 + dc * o25 * 0.35;
      return Math.max(5, Math.min(95, Number((raw * 100).toFixed(1))));
    };

    const combo1x25 = calcComboProb(dc1x, o25);
    const comboX225 = calcComboProb(dcx2, o25);

    const options: {
      key: string;
      label: string;
      prob: number;
      oddsKey?: string;
      fallbackKeys?: string[];
    }[] = [
      { key: "1", label: "1 (Victorie Gazde)", prob: p1, oddsKey: "1" },
      { key: "X", label: "X (Egal)", prob: px, oddsKey: "X" },
      { key: "2", label: "2 (Victorie Oaspeți)", prob: p2, oddsKey: "2" },
      { key: "1X", label: "1X (Gazde sau Egal)", prob: dc1x, oddsKey: "1X", fallbackKeys: ["home_draw", "1x"] },
      { key: "X2", label: "X2 (Egal sau Oaspeți)", prob: dcx2, oddsKey: "X2", fallbackKeys: ["draw_away", "x2"] },
      { key: "o15", label: "Peste 1.5 Goluri", prob: o15, oddsKey: "over_15" },
      { key: "o25", label: "Peste 2.5 Goluri", prob: o25, oddsKey: "over_25" },
      { key: "gg", label: "GG (Ambele marchează)", prob: gg, oddsKey: "gg" },
      { key: "ng", label: "NG (Nu marchează ambele)", prob: ng, oddsKey: "ng", fallbackKeys: ["btts_no"] },
      {
        key: "combo_1x_o25",
        label: "1X & 2+ Goluri",
        prob: combo1x25,
        oddsKey: "1x_over_25",
        fallbackKeys: ["dc_1x_o25", "1x_25"],
      },
      {
        key: "combo_x2_o25",
        label: "X2 & 2+ Goluri",
        prob: comboX225,
        oddsKey: "x2_over_25",
        fallbackKeys: ["dc_x2_o25", "x2_25"],
      },

      // Cornere: meci (inclusiv Peste 6.5 și Peste 7.5), echipă, repriză
      { key: "corners_meci_o65", label: "Cornere meci • Peste 6.5", prob: 0, oddsKey: "corners_over_65" },
      { key: "corners_meci_o75", label: "Cornere meci • Peste 7.5", prob: 0, oddsKey: "corners_over_75" },
      { key: "corners_meci_o85", label: "Cornere meci • Peste 8.5", prob: 0, oddsKey: "corners_over_85" },
      { key: "corners_meci_o95", label: "Cornere meci • Peste 9.5", prob: 0, oddsKey: "corners_over_95" },
      { key: "corners_meci_o105", label: "Cornere meci • Peste 10.5", prob: 0, oddsKey: "corners_over_105" },
      { key: "corners_meci_u85", label: "Cornere meci • Sub 8.5", prob: 0, oddsKey: "corners_under_85" },
      { key: "corners_meci_u95", label: "Cornere meci • Sub 9.5", prob: 0, oddsKey: "corners_under_95" },
      { key: "corners_meci_u105", label: "Cornere meci • Sub 10.5", prob: 0, oddsKey: "corners_under_105" },
      { key: "corners_echipa_home_o35", label: "Cornere echipă (Gazde) • Peste 3.5", prob: 0 },
      { key: "corners_echipa_home_o45", label: "Cornere echipă (Gazde) • Peste 4.5", prob: 0 },
      { key: "corners_echipa_home_o55", label: "Cornere echipă (Gazde) • Peste 5.5", prob: 0 },
      { key: "corners_echipa_away_o25", label: "Cornere echipă (Oaspeți) • Peste 2.5", prob: 0 },
      { key: "corners_echipa_away_o35", label: "Cornere echipă (Oaspeți) • Peste 3.5", prob: 0 },
      { key: "corners_echipa_away_o45", label: "Cornere echipă (Oaspeți) • Peste 4.5", prob: 0 },
      { key: "corners_repriza_1h_o35", label: "Cornere repriză (R1) • Peste 3.5", prob: 0 },
      { key: "corners_repriza_1h_o45", label: "Cornere repriză (R1) • Peste 4.5", prob: 0 },
      { key: "corners_repriza_2h_o45", label: "Cornere repriză (R2) • Peste 4.5", prob: 0 },
      { key: "corners_repriza_2h_o55", label: "Cornere repriză (R2) • Peste 5.5", prob: 0 },

      // Cartonașe: meci, echipă, repriză
      { key: "cards_meci_o25", label: "Cartonașe meci • Peste 2.5", prob: 0, oddsKey: "cards_over_25" },
      { key: "cards_meci_o35", label: "Cartonașe meci • Peste 3.5", prob: 0, oddsKey: "cards_over_35" },
      { key: "cards_meci_o45", label: "Cartonașe meci • Peste 4.5", prob: 0, oddsKey: "cards_over_45" },
      { key: "cards_echipa_home_o15", label: "Cartonașe echipă (Gazde) • Peste 1.5", prob: 0 },
      { key: "cards_echipa_away_o15", label: "Cartonașe echipă (Oaspeți) • Peste 1.5", prob: 0 },
      { key: "cards_repriza_1h_o15", label: "Cartonașe repriză (R1) • Peste 1.5", prob: 0 },
      { key: "cards_repriza_2h_o25", label: "Cartonașe repriză (R2) • Peste 2.5", prob: 0 },

      // Șuturi: total meci sau echipă
      { key: "shots_total_o185", label: "Șuturi total • Peste 18.5", prob: 0 },
      { key: "shots_total_o205", label: "Șuturi total • Peste 20.5", prob: 0 },
      { key: "shots_total_o225", label: "Șuturi total • Peste 22.5", prob: 0 },
      { key: "shots_total_o245", label: "Șuturi total • Peste 24.5", prob: 0 },
      { key: "shots_total_o265", label: "Șuturi total • Peste 26.5", prob: 0 },
      { key: "shots_echipa_home_o95", label: "Șuturi echipă (Gazde) • Peste 9.5", prob: 0 },
      { key: "shots_echipa_home_o115", label: "Șuturi echipă (Gazde) • Peste 11.5", prob: 0 },
      { key: "shots_echipa_home_o135", label: "Șuturi echipă (Gazde) • Peste 13.5", prob: 0 },
      { key: "shots_echipa_away_o85", label: "Șuturi echipă (Oaspeți) • Peste 8.5", prob: 0 },
      { key: "shots_echipa_away_o105", label: "Șuturi echipă (Oaspeți) • Peste 10.5", prob: 0 },
      { key: "shots_echipa_away_o125", label: "Șuturi echipă (Oaspeți) • Peste 12.5", prob: 0 },

      // Șuturi pe poartă: total meci sau echipă
      { key: "sot_total_o65", label: "Șuturi pe poartă total • Peste 6.5", prob: 0 },
      { key: "sot_total_o75", label: "Șuturi pe poartă total • Peste 7.5", prob: 0 },
      { key: "sot_total_o85", label: "Șuturi pe poartă total • Peste 8.5", prob: 0 },
      { key: "sot_total_o95", label: "Șuturi pe poartă total • Peste 9.5", prob: 0 },
      { key: "sot_echipa_home_o35", label: "Șuturi pe poartă (Gazde) • Peste 3.5", prob: 0 },
      { key: "sot_echipa_home_o45", label: "Șuturi pe poartă (Gazde) • Peste 4.5", prob: 0 },
      { key: "sot_echipa_away_o25", label: "Șuturi pe poartă (Oaspeți) • Peste 2.5", prob: 0 },
      { key: "sot_echipa_away_o35", label: "Șuturi pe poartă (Oaspeți) • Peste 3.5", prob: 0 },

      // Faulturi: total meci sau echipă
      { key: "fouls_total_o185", label: "Faulturi total • Peste 18.5", prob: 0 },
      { key: "fouls_total_o205", label: "Faulturi total • Peste 20.5", prob: 0 },
      { key: "fouls_total_o225", label: "Faulturi total • Peste 22.5", prob: 0 },
      { key: "fouls_total_o245", label: "Faulturi total • Peste 24.5", prob: 0 },
      { key: "fouls_total_o265", label: "Faulturi total • Peste 26.5", prob: 0 },
      { key: "fouls_echipa_home_o95", label: "Faulturi echipă (Gazde) • Peste 9.5", prob: 0 },
      { key: "fouls_echipa_home_o115", label: "Faulturi echipă (Gazde) • Peste 11.5", prob: 0 },
      { key: "fouls_echipa_home_o135", label: "Faulturi echipă (Gazde) • Peste 13.5", prob: 0 },
      { key: "fouls_echipa_away_o95", label: "Faulturi echipă (Oaspeți) • Peste 9.5", prob: 0 },
      { key: "fouls_echipa_away_o115", label: "Faulturi echipă (Oaspeți) • Peste 11.5", prob: 0 },
      { key: "fouls_echipa_away_o135", label: "Faulturi echipă (Oaspeți) • Peste 13.5", prob: 0 },
    ];

    const chosenOpt =
      marketChoice === "AUTO"
        ? [...options].sort((a, b) => b.prob - a.prob)[0]
        : options.find((o) => o.key === marketChoice) ?? options[0];

    const finalProb = chosenOpt.prob > 0 ? chosenOpt.prob : 55;
    const resolved = resolveMarketOdd(
      p?.real_odds_json,
      chosenOpt.oddsKey,
      finalProb,
      chosenOpt.fallbackKeys ?? []
    );

    return {
      fixture_id: m.fixture_id,
      pick_date: dailyDateKey,
      market_label: chosenOpt.label,
      prob: Number(finalProb.toFixed(1)),
      odd: resolved.odd,
      is_real_odd: resolved.isRealOdd,
      bookmaker_name: resolved.isRealOdd ? p?.bookmaker_name ?? null : null,
      sort_order: currentDayDailyPicks.length + 1,
    };
  };
  const handleAddDailyPick = async (e: React.FormEvent) => {
    e.preventDefault();
    setDailyStatusMsg(null);

    if (!adminUser) {
      setDailyStatusMsg("Trebuie să fii logat ca admin pentru a adăuga meciuri.");
      return;
    }

    const fid = Number(pickFixtureIdInput);
    const match = matchByFixtureId.get(fid);
    if (!match) {
      setDailyStatusMsg("Selectează un meci valid din listă.");
      return;
    }

    const payload = buildPickPayloadFromMatch(match, pickMarketChoice);

    if (supabaseClient) {
      const { data, error } = await supabaseClient
        .from("daily_picks")
        .upsert(payload, { onConflict: "fixture_id,pick_date,market_label" })
        .select("*")
        .single();

      if (error) {
        setDailyStatusMsg(`Eroare salvare: ${error.message}`);
        return;
      }

      if (data) {
        const savedItem: DailyPickItem = {
          id: data.id,
          fixture_id: Number(data.fixture_id),
          pick_date: String(data.pick_date),
          market_label: String(data.market_label),
          prob: Number(data.prob),
          odd: Number(data.odd),
          is_real_odd: Boolean(data.is_real_odd),
          bookmaker_name: data.bookmaker_name ? String(data.bookmaker_name) : null,
          sort_order: Number(data.sort_order ?? 0),
        };
        setDailyPicks((prev) => {
          const filtered = prev.filter(
            (item) =>
              !(
                item.fixture_id === savedItem.fixture_id &&
                item.pick_date === savedItem.pick_date &&
                item.market_label === savedItem.market_label
              )
          );
          return [...filtered, savedItem];
        });
        setDailyExcludedIds([]);
        setDailyStatusMsg(`Adăugat: ${match.home_team_name} vs ${match.away_team_name}`);
        return;
      }
    }

    setDailyPicks((prev) => [...prev, payload]);
    setDailyExcludedIds([]);
    setDailyStatusMsg("Adăugat local.");
  };

  const handleRemoveDailyPick = async (item: DailyPickItem) => {
    if (!adminUser) return;
    setDailyStatusMsg(null);

    if (supabaseClient && item.id) {
      const { error } = await supabaseClient.from("daily_picks").delete().eq("id", item.id);
      if (error) {
        setDailyStatusMsg(`Eroare ștergere: ${error.message}`);
        return;
      }
    }

    setDailyPicks((prev) =>
      prev.filter((row) => {
        if (item.id && row.id) return row.id !== item.id;
        return !(
          row.fixture_id === item.fixture_id &&
          row.pick_date === item.pick_date &&
          row.market_label === item.market_label
        );
      })
    );
  };

 const handleCopyTicket = async () => {
    if (generatedTicket.picks.length === 0) return;

    const header = adminUser
      ? `GreenBet • Bilet (${formatDayLabelRo(ticketDayKey)}) — Cotă totală: @${generatedTicket.totalOdd.toFixed(2)}`
      : `GreenBet • Bilet (${formatDayLabelRo(ticketDayKey)})`;

    const lines = [
      header,
      ...generatedTicket.picks.map((pick, i) => {
        const base = `${i + 1}. ${pick.matchLabel} | ${pick.marketLabel} (${pick.prob.toFixed(1)}%)`;
        if (!adminUser) return base;

        const sourceTag = pick.isRealOdd
          ? ` [Real${pick.bookmakerName ? ` • ${pick.bookmakerName}` : ""}]`
          : " [Est.]";
        const valueTag =
          pick.valueEdgePct !== null && pick.valueEdgePct >= 3
            ? ` (+${pick.valueEdgePct.toFixed(1)}% value)`
            : "";

        return `${base} @${pick.odd.toFixed(2)}${sourceTag}${valueTag}`;
      }),
    ];

    const text = lines.join("\n");
    try {
      if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        setCopiedTicket(true);
        setTimeout(() => setCopiedTicket(false), 2000);
      }
    } catch {
      // Ignorăm dacă clipboard-ul este blocat de browser
    }
  };

  const handleCopyDailyTicket = async () => {
    if (dailyRankedPicks.length === 0) return;

    const header = `GreenBet • Meciurile zilei (${formatDayLabelRo(dailyDateKey)})`;

    const lines = [
      header,
      ...dailyRankedPicks.map((pick, i) => {
        const base = `${i + 1}. ${pick.matchLabel} | ${pick.marketLabel} (${pick.prob.toFixed(1)}%)`;
        if (!adminUser) return base;

        const sourceTag = pick.isRealOdd
          ? ` [Real${pick.bookmakerName ? ` • ${pick.bookmakerName}` : ""}]`
          : " [Est.]";
        const valueTag =
          pick.valueEdgePct !== null && pick.valueEdgePct >= 3
            ? ` (+${pick.valueEdgePct.toFixed(1)}% value)`
            : "";

        return `${base} @${pick.odd.toFixed(2)}${sourceTag}${valueTag}`;
      }),
    ];

    const text = lines.join("\n");
    try {
      if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        setCopiedDailyTicket(true);
        setTimeout(() => setCopiedDailyTicket(false), 2000);
      }
    } catch {
      // Ignorăm dacă clipboard-ul este blocat de browser
    }
  };
  const handleExcludeFixture = (e: React.MouseEvent, fixtureId: number) => {
    e.stopPropagation();
    setExcludedFixtureIds((prev) => (prev.includes(fixtureId) ? prev : [...prev, fixtureId]));
  };

  const navItems: { key: NavSection; label: string; icon: React.ReactNode; badge?: number }[] = [
    { key: "home", label: "Acasă", icon: <Home className="h-4 w-4" /> },
    {
      key: "matches",
      label: "Meciuri",
      icon: <ListChecks className="h-4 w-4" />,
      badge: allowedMatches.length,
    },
    {
      key: "daily",
      label: "Meciurile zilei",
      icon: <Trophy className="h-4 w-4" />,
      badge: currentDayDailyPicks.length,
    },
    {
      key: "top15",
      label: "Top 15 Procentaje",
      icon: <Flame className="h-4 w-4" />,
      badge: top15Today.length,
    },
    { key: "tickets", label: "Bilete", icon: <Ticket className="h-4 w-4" /> },
    { key: "chat", label: "Chat", icon: <MessageSquare className="h-4 w-4" /> },
  ];

  return (
    <div className="min-h-screen bg-[#070b12] text-slate-100">
      <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
        {/* Header GreenBet + Bara de navigare sus */}
        <header className="mb-6 rounded-2xl border border-emerald-500/20 bg-gradient-to-r from-[#0b1f17] via-[#0c1322] to-[#0b1626] p-4 sm:p-5">
          <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
            <GreenBetLogo />

            <nav
              aria-label="Navigare principală"
              className="flex flex-wrap items-center gap-2"
            >
              {navItems.map((item) => {
                const isActive = activeNav === item.key;
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => setActiveNav(item.key)}
                    className={`flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-bold transition sm:text-sm ${
                      isActive
                        ? "border-emerald-400 bg-emerald-500/20 text-emerald-300 shadow-sm shadow-emerald-950"
                        : "border-slate-700/80 bg-[#070b12]/80 text-slate-300 hover:border-emerald-500/40 hover:text-white"
                    }`}
                  >
                    {item.icon}
                    <span>{item.label}</span>
                    {typeof item.badge === "number" && (
                      <span
                        className={`rounded-full px-2 py-0.5 text-[11px] font-extrabold ${
                          isActive
                            ? "bg-emerald-400/25 text-emerald-200"
                            : "bg-slate-800 text-slate-300"
                        }`}
                      >
                        {item.badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>
          </div>
        </header>

        {/* SECȚIUNEA 1: ACASĂ */}
        {activeNav === "home" && (
          <div className="space-y-6">
            <section className="rounded-2xl border border-emerald-500/25 bg-gradient-to-br from-[#0d2219] via-[#0c1220] to-[#09111e] p-6">
              <div className="flex flex-col justify-between gap-4 md:flex-row md:items-center">
                <div>
                  <div className="text-xs font-bold uppercase tracking-wider text-emerald-400">
                    Bine ai venit pe GreenBet
                  </div>
                  <h1 className="mt-1 text-2xl font-extrabold text-white sm:text-3xl">
                    Panou pronosticuri și statistici pe meciuri
                  </h1>
                  <p className="mt-2 max-w-2xl text-sm text-slate-300">
                    Explorează meciurile disponibile, vezi cele mai mari 15 procente din ziua în
                    curs sau generează bilete rapide din cele mai tari probabilități.
                  </p>
                </div>

                <div className="flex flex-wrap gap-2.5">
                  <button
                    type="button"
                    onClick={() => setActiveNav("daily")}
                    className="rounded-xl border border-emerald-400 bg-emerald-500 px-4 py-2.5 text-sm font-bold text-slate-950 transition hover:bg-emerald-400"
                  >
                    Meciurile zilei
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveNav("matches")}
                    className="rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-4 py-2.5 text-sm font-bold text-emerald-300 transition hover:bg-emerald-500/25"
                  >
                    Vezi Meciuri
                  </button>
                </div>
              </div>

              <div className="mt-6 grid grid-cols-1 gap-3.5 sm:grid-cols-3">
                <div className="rounded-xl border border-slate-800 bg-[#080d17] p-4">
                  <div className="text-xs text-slate-400">Meciuri azi (ziua în curs)</div>
                  <div className="mt-1 text-2xl font-extrabold text-white">
                    {todayMatches.length}
                  </div>
                </div>
                <div className="rounded-xl border border-slate-800 bg-[#080d17] p-4">
                  <div className="text-xs text-slate-400">Meciurile zilei alese</div>
                  <div className="mt-1 text-2xl font-extrabold text-emerald-300">
                    {currentDayDailyPicks.length}
                  </div>
                </div>
                <div className="rounded-xl border border-slate-800 bg-[#080d17] p-4">
                  <div className="text-xs text-slate-400">Cel mai mare procent azi</div>
                  <div className="mt-1 text-2xl font-extrabold text-sky-300">
                    {top15Today[0] ? `${top15Today[0].prob.toFixed(1)}%` : "-"}
                  </div>
                </div>
              </div>
            </section>

            <section className="rounded-2xl border border-slate-800 bg-[#0c1220] p-5">
              <div className="mb-4 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm font-bold text-emerald-300">
                  <Flame className="h-4 w-4 text-emerald-400" />
                  <span>Cele mai bune 5 procente de astăzi</span>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveNav("top15")}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-300 hover:text-emerald-200"
                >
                  <span>Vezi tot Top 15</span>
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </button>
              </div>

              {top15Today.length === 0 ? (
                <p className="rounded-xl border border-slate-800 bg-[#080d17] p-4 text-sm text-slate-400">
                  Nu există încă pronosticuri calculate pentru meciurile de astăzi.
                </p>
              ) : (
                <div className="grid grid-cols-1 gap-3 md:grid-cols-5">
                  {top15Today.slice(0, 5).map((pick, index) => (
                    <button
                      key={pick.id}
                      type="button"
                      onClick={() => openMatchInMatchesTab(pick.fixtureId, pick.targetTab)}
                      className="rounded-xl border border-slate-800 bg-[#080d17] p-3.5 text-left transition hover:border-emerald-500/40"
                    >
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-extrabold text-slate-400">#{index + 1}</span>
                        <span
                          className={`rounded border px-2 py-0.5 font-bold ${probBadgeClass(
                            pick.prob
                          )}`}
                        >
                          {pick.prob.toFixed(1)}%
                        </span>
                      </div>
                      <div className="mt-2 truncate text-xs font-bold text-white">
                        {pick.matchLabel}
                      </div>
                      <div className="mt-1 truncate text-[11px] text-emerald-300/90">
                        {pick.marketLabel}
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </section>
          </div>
        )}

        {/* SECȚIUNEA 2: MECIURI */}
        {activeNav === "matches" && (
          <>
            <section className="mb-6 rounded-2xl border border-slate-800/90 bg-[#0c1220] p-4 sm:p-5">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs font-semibold uppercase tracking-wider text-emerald-400">
                <div className="flex items-center gap-2">
                  <Trophy className="h-4 w-4" />
                  <span>Pasul 1 — Alege ziua, țara și competiția, apoi filtrează meciurile</span>
                </div>

                <div className="flex items-center gap-1.5 text-[11px] normal-case">
                  {(
                    [
                      ["ALL", "Toate zilele"],
                      ["TODAY", "Astăzi"],
                      ["TOMORROW", "Mâine"],
                    ] as [MatchesDayFilter, string][]
                  ).map(([dayKey, label]) => (
                    <button
                      key={dayKey}
                      type="button"
                      onClick={() => setMatchesDayFilter(dayKey)}
                      className={`rounded-lg border px-2.5 py-1 font-bold transition ${
                        matchesDayFilter === dayKey
                          ? "border-emerald-400 bg-emerald-500/20 text-emerald-300"
                          : "border-slate-700 bg-[#070b12] text-slate-300 hover:border-slate-600"
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-5">
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-300">
                    1. Țară / Categorie
                  </label>
                  <select
                    value={selectedCountry}
                    onChange={(e) => {
                      setSelectedCountry(e.target.value);
                      setSelectedLeague("ALL");
                      setActiveTab("overview");
                    }}
                    className="w-full rounded-xl border border-emerald-500/30 bg-[#070b12] px-3.5 py-2.5 text-sm font-medium text-white focus:border-emerald-400 focus:outline-none"
                  >
                    <option value="ALL">Toate țările ({allowedMatches.length})</option>
                    {countries.map((c) => (
                      <option key={c.name} value={c.name}>
                        {c.name} ({c.count})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-300">
                    2. Competiție / Ligă
                  </label>
                  <select
                    value={selectedLeague}
                    onChange={(e) => {
                      setSelectedLeague(e.target.value);
                      setActiveTab("overview");
                    }}
                    className="w-full rounded-xl border border-emerald-500/30 bg-[#070b12] px-3.5 py-2.5 text-sm font-medium text-white focus:border-emerald-400 focus:outline-none"
                  >
                    <option value="ALL">
                      {selectedCountry === "ALL"
                        ? `Toate competițiile (${allowedMatches.length})`
                        : `Toate din ${selectedCountry}`}
                    </option>
                    {leagues.map((lg) => (
                      <option key={lg.key} value={lg.key}>
                        {lg.label} ({lg.count})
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

                <div className="flex flex-col justify-end gap-2">
                  <label className="flex w-full cursor-pointer items-center gap-2 rounded-xl border border-slate-700 bg-[#070b12] px-3 py-1.5 text-xs text-slate-200 select-none">
                    <input
                      type="checkbox"
                      checked={onlyUpcoming}
                      onChange={(e) => setOnlyUpcoming(e.target.checked)}
                      className="h-3.5 w-3.5 accent-emerald-400"
                    />
                    Doar meciuri viitoare (NS)
                  </label>
                  <label className="flex w-full cursor-pointer items-center gap-2 rounded-xl border border-amber-500/30 bg-[#141008] px-3 py-1.5 text-xs text-amber-200 select-none">
                    <input
                      type="checkbox"
                      checked={onlyValueMatches}
                      onChange={(e) => setOnlyValueMatches(e.target.checked)}
                      className="h-3.5 w-3.5 accent-amber-400"
                    />
                    Doar cu Value +3% ({valueFixtureIds.size})
                  </label>
                </div>
              </div>
            </section>

            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
              <div className="space-y-2.5 lg:col-span-5">
                <div className="mb-1 flex flex-wrap items-center justify-between gap-2 px-1 text-xs text-slate-400">
                  <span className="font-semibold uppercase tracking-wider text-slate-300">
                    Pasul 2 — Selectează un meci
                  </span>
                  <div className="flex items-center gap-2">
                    <select
                      value={matchesSort}
                      onChange={(e) =>
                        setMatchesSort(
                          e.target.value as "prob_desc" | "date_asc" | "date_desc"
                        )
                      }
                      aria-label="Sortează meciurile"
                      className="rounded-lg border border-slate-700 bg-[#080d17] px-2.5 py-1 text-[11px] font-bold text-slate-200 focus:border-emerald-400/60 focus:outline-none"
                    >
                      <option value="prob_desc">Pronostic (desc.)</option>
                      <option value="date_asc">Ora (cresc.)</option>
                      <option value="date_desc">Ora (desc.)</option>
                    </select>
                    <span>{sortedMatches.length} disponibile</span>
                  </div>
                </div>

                <div className="max-h-[780px] space-y-2.5 overflow-y-auto pr-1">
                  {sortedMatches.length === 0 ? (
                    <div className="rounded-2xl border border-slate-800 bg-[#0c1220] p-6 text-center text-sm text-slate-400">
                      Niciun meci nu corespunde filtrelor selectate.
                    </div>
                  ) : (
                    sortedMatches.map((m) => {
                      const meta = getCompetitionMeta(m);
                      const displayLeague = meta?.label ?? m.league_name;
                      const p = m.prediction;
                      const p1 = toNum(p?.prob_1);
                      const px = toNum(p?.prob_x);
                      const p2 = toNum(p?.prob_2);
                      const o25 = toNum(p?.prob_over_25);
                      const ggPct = toNum(p?.h2h_goals_json?.gg_pct);
                      const hScorePct = toNum(p?.h2h_goals_json?.home_scores_pct);
                      const aScorePct = toNum(p?.h2h_goals_json?.away_scores_pct);
                      const isSelected = selectedMatch?.fixture_id === m.fixture_id;
                      const hasValue = valueFixtureIds.has(m.fixture_id);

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
                              {meta ? `${meta.country} • ${displayLeague}` : displayLeague}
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
                              {hasValue && (
                                <span className="rounded-md border border-amber-500/40 bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-bold text-amber-300">
                                  Value
                                </span>
                              )}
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
                              <span className="rounded-md border border-amber-500/30 bg-amber-950/50 px-2 py-1 text-amber-300">
                                GG: <strong>{ggPct.toFixed(0)}%</strong>
                              </span>
                              <span className="rounded-md border border-sky-500/30 bg-sky-950/50 px-2 py-1 text-sky-300">
                                Marchează:{" "}
                                <strong>
                                  {hScorePct.toFixed(0)}% / {aScorePct.toFixed(0)}%
                                </strong>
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

              <div className="lg:col-span-7">
                <div className="mb-1 flex items-center justify-between px-1 text-xs text-slate-400">
                  <span className="font-semibold uppercase tracking-wider text-slate-300">
                    Pasul 3 — Procente și statistici detaliate meci
                  </span>
                  {selectedMatch && (
                    <span>
                      {getCompetitionMeta(selectedMatch)?.label ?? selectedMatch.league_name}
                    </span>
                  )}
                </div>

                {!selectedMatch ? (
                  <div className="rounded-2xl border border-slate-800 bg-[#0c1220] p-10 text-center text-sm text-slate-400">
                    Selectează un meci din listă pentru a vedea procentele și comparația echipelor.
                  </div>
                ) : (
                  <div className="overflow-hidden rounded-2xl border border-slate-800 bg-[#0b101b] shadow-xl">
                    <div className="flex items-center justify-between border-b border-emerald-900/50 bg-[#08120e] px-5 py-2.5 text-xs text-emerald-200/90">
                      <span className="flex items-center gap-1.5 font-medium">
                        <Calendar className="h-3.5 w-3.5 text-emerald-400" />
                        {formatDateRo(selectedMatch.match_date)}
                      </span>
                      <span className="rounded bg-emerald-500/20 px-2 py-0.5 font-semibold text-emerald-300">
                        {getCompetitionMeta(selectedMatch)?.label ?? selectedMatch.league_name}
                      </span>
                    </div>

                    <div className="border-b border-emerald-700/50 bg-gradient-to-r from-[#143d24] via-[#1b5231] to-[#143d24] px-5 py-5">
                      <div className="grid grid-cols-3 items-center gap-2 text-center">
                        <div>
                          <div className="text-[11px] font-bold uppercase tracking-widest text-emerald-200/80">
                            GAZDE
                          </div>
                          <div className="mt-1 text-base font-extrabold text-white sm:text-lg">
                            {selectedMatch.home_team_name}
                          </div>
                        </div>

                        <div className="text-xs font-bold uppercase tracking-widest text-emerald-200/80">
                          VS
                        </div>

                        <div>
                          <div className="text-[11px] font-bold uppercase tracking-widest text-emerald-200/80">
                            OASPEȚI
                          </div>
                          <div className="mt-1 text-base font-extrabold text-white sm:text-lg">
                            {selectedMatch.away_team_name}
                          </div>
                        </div>
                      </div>
                    </div>

                    <LastFivePerTeamSubTeams
                      h2hBlock={pred?.h2h_goals_json}
                      homeName={selectedMatch.home_team_name}
                      awayName={selectedMatch.away_team_name}
                    />

                    <div className="space-y-3 border-b border-slate-800/90 bg-[#0c1220] px-5 py-4">
                      <div className="text-xs font-bold uppercase tracking-wider text-emerald-300">
                        Pronosticuri principale, GG &amp; Marchează
                      </div>

                      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                        <div className="rounded-xl border border-slate-800 bg-[#080d17] p-3">
                          <div className="text-[11px] text-slate-400">1 (Gazde)</div>
                          <div
                            className={`mt-1 inline-block rounded border px-2 py-0.5 text-xs font-bold ${probBadgeClass(
                              toNum(pred?.prob_1)
                            )}`}
                          >
                            {toNum(pred?.prob_1).toFixed(1)}%
                          </div>
                        </div>

                        <div className="rounded-xl border border-slate-800 bg-[#080d17] p-3">
                          <div className="text-[11px] text-slate-400">X (Egal)</div>
                          <div
                            className={`mt-1 inline-block rounded border px-2 py-0.5 text-xs font-bold ${probBadgeClass(
                              toNum(pred?.prob_x)
                            )}`}
                          >
                            {toNum(pred?.prob_x).toFixed(1)}%
                          </div>
                        </div>

                        <div className="rounded-xl border border-slate-800 bg-[#080d17] p-3">
                          <div className="text-[11px] text-slate-400">2 (Oaspeți)</div>
                          <div
                            className={`mt-1 inline-block rounded border px-2 py-0.5 text-xs font-bold ${probBadgeClass(
                              toNum(pred?.prob_2)
                            )}`}
                          >
                            {toNum(pred?.prob_2).toFixed(1)}%
                          </div>
                        </div>

                        <div className="rounded-xl border border-slate-800 bg-[#080d17] p-3">
                          <div className="text-[11px] text-slate-400">+2.5 Goluri</div>
                          <div
                            className={`mt-1 inline-block rounded border px-2 py-0.5 text-xs font-bold ${probBadgeClass(
                              toNum(pred?.prob_over_25)
                            )}`}
                          >
                            {toNum(pred?.prob_over_25).toFixed(1)}%
                          </div>
                        </div>

                        <div className="rounded-xl border border-amber-500/30 bg-[#141008] p-3">
                          <div className="text-[11px] text-amber-200/80">GG (Ambele marchează)</div>
                          <div className="mt-1 text-sm font-extrabold text-amber-300">
                            {toNum(pred?.h2h_goals_json?.gg_pct).toFixed(1)}%
                          </div>
                        </div>

                        <div className="rounded-xl border border-sky-500/30 bg-[#09121e] p-3">
                          <div className="truncate text-[11px] text-sky-200/80">
                            Marchează ({selectedMatch.home_team_name} / {selectedMatch.away_team_name})
                          </div>
                          <div className="mt-1 text-sm font-extrabold text-sky-300">
                            {toNum(pred?.h2h_goals_json?.home_scores_pct).toFixed(1)}% /{" "}
                            {toNum(pred?.h2h_goals_json?.away_scores_pct).toFixed(1)}%
                          </div>
                        </div>
                      </div>
                    </div>

                    <div className="border-b border-slate-800/90 bg-[#0b101b] px-5 pt-3">
                      <div className="flex flex-wrap gap-1.5 text-xs">
                        {(
                          [
                            ["overview", "General"],
                            ["goals", "Goluri"],
                            ["corners", "Cornere"],
                            ["shots", "Șuturi"],
                            ["cards", "Cartonașe"],
                            ["fouls", "Faulturi"],
                            ["passers", "Pasatori"],
                          ] as [DetailTab, string][]
                        ).map(([tabKey, tabLabel]) => (
                          <button
                            key={tabKey}
                            type="button"
                            onClick={() => setActiveTab(tabKey)}
                            className={`rounded-t-lg border px-3 py-2 font-semibold transition ${
                              activeTab === tabKey
                                ? "border-emerald-400/50 border-b-transparent bg-[#0c1220] text-emerald-300"
                                : "border-transparent text-slate-400 hover:text-slate-200"
                            }`}
                          >
                            {tabLabel}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="bg-[#0c1220] p-5">
                      {activeTab === "overview" && (
                        <div className="space-y-4">
                          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                            <div className="rounded-xl border border-slate-800 bg-[#080d17] p-3.5">
                              <div className="text-xs text-slate-400">Peste 1.5 Goluri</div>
                              <div className="mt-1 text-lg font-bold text-emerald-300">
                                {toNum(pred?.prob_over_15).toFixed(1)}%
                              </div>
                            </div>
                            <div className="rounded-xl border border-slate-800 bg-[#080d17] p-3.5">
                              <div className="text-xs text-slate-400">Peste 2.5 Goluri</div>
                              <div className="mt-1 text-lg font-bold text-sky-300">
                                {toNum(pred?.prob_over_25).toFixed(1)}%
                              </div>
                            </div>
                            <div className="rounded-xl border border-slate-800 bg-[#080d17] p-3.5">
                              <div className="text-xs text-slate-400">Peste 3.5 Goluri</div>
                              <div className="mt-1 text-lg font-bold text-amber-300">
                                {toNum(pred?.prob_over_35).toFixed(1)}%
                              </div>
                            </div>
                          </div>

                          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                            <div className="rounded-xl border border-slate-800 bg-[#080d17] p-3.5">
                              <div className="text-xs text-slate-400">Șansă dublă 1X</div>
                              <div className="mt-1 text-base font-bold text-white">
                                {Math.min(
                                  99,
                                  toNum(pred?.prob_1) + toNum(pred?.prob_x)
                                ).toFixed(1)}
                                %
                              </div>
                            </div>
                            <div className="rounded-xl border border-slate-800 bg-[#080d17] p-3.5">
                              <div className="text-xs text-slate-400">Șansă dublă X2</div>
                              <div className="mt-1 text-base font-bold text-white">
                                {Math.min(
                                  99,
                                  toNum(pred?.prob_x) + toNum(pred?.prob_2)
                                ).toFixed(1)}
                                %
                              </div>
                            </div>
                            <div className="rounded-xl border border-slate-800 bg-[#080d17] p-3.5">
                              <div className="text-xs text-slate-400">Șansă dublă 12</div>
                              <div className="mt-1 text-base font-bold text-white">
                                {Math.min(
                                  99,
                                  toNum(pred?.prob_1) + toNum(pred?.prob_2)
                                ).toFixed(1)}
                                %
                              </div>
                            </div>
                          </div>
                        </div>
                      )}

                      {activeTab === "goals" && (
                        <div className="space-y-4">
                          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                            <div className="rounded-xl border border-emerald-500/25 bg-[#08120e] p-3.5">
                              <div className="text-xs text-slate-400">
                                {selectedMatch.home_team_name} marchează
                              </div>
                              <div className="mt-1 text-lg font-bold text-emerald-300">
                                {toNum(pred?.h2h_goals_json?.home_scores_pct).toFixed(1)}%
                              </div>
                            </div>
                            <div className="rounded-xl border border-sky-500/25 bg-[#08111e] p-3.5">
                              <div className="text-xs text-slate-400">
                                {selectedMatch.away_team_name} marchează
                              </div>
                              <div className="mt-1 text-lg font-bold text-sky-300">
                                {toNum(pred?.h2h_goals_json?.away_scores_pct).toFixed(1)}%
                              </div>
                            </div>
                            <div className="rounded-xl border border-amber-500/25 bg-[#16120a] p-3.5">
                              <div className="text-xs text-amber-200/80">
                                GG / NG (Ambele marchează)
                              </div>
                              <div className="mt-1 text-lg font-bold text-amber-300">
                                {toNum(pred?.h2h_goals_json?.gg_pct).toFixed(1)}% /{" "}
                                {Math.max(
                                  0,
                                  100 - toNum(pred?.h2h_goals_json?.gg_pct)
                                ).toFixed(1)}
                                %
                              </div>
                            </div>
                          </div>

                          <div className="rounded-xl border border-slate-800 bg-[#080d17] p-4">
                            <div className="mb-3 flex items-center justify-between gap-2">
                              <span className="text-xs font-bold uppercase tracking-wider text-emerald-300">
                                Goluri pe reprize (1H / 2H)
                              </span>
                              <span className="text-[11px] text-slate-400">
                                {halves?.used_ht_data
                                  ? "Din istoric HT/FT"
                                  : "Estimare standard 45%/55%"}
                              </span>
                            </div>

                            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                              <div className="rounded-xl border border-slate-800 bg-[#0c1220] p-3.5">
                                <div className="flex items-center justify-between">
                                  <span className="text-xs font-semibold text-slate-200">
                                    Gol în prima repriză (1H)
                                  </span>
                                  <span
                                    className={`rounded border px-2 py-0.5 text-xs font-bold ${probBadgeClass(
                                      toNum(halves?.prob_goal_1h)
                                    )}`}
                                  >
                                    {toNum(halves?.prob_goal_1h).toFixed(1)}%
                                  </span>
                                </div>
                                <div className="mt-2 text-xs text-slate-400">
                                  Medie așteptată 1H:{" "}
                                  <strong className="text-white">
                                    {toNum(halves?.expected_1h).toFixed(2)}
                                  </strong>{" "}
                                  ({toNum(halves?.home_avg_1h).toFixed(2)} /{" "}
                                  {toNum(halves?.away_avg_1h).toFixed(2)})
                                </div>
                              </div>

                              <div className="rounded-xl border border-slate-800 bg-[#0c1220] p-3.5">
                                <div className="flex items-center justify-between">
                                  <span className="text-xs font-semibold text-slate-200">
                                    Gol în a doua repriză (2H)
                                  </span>
                                  <span
                                    className={`rounded border px-2 py-0.5 text-xs font-bold ${probBadgeClass(
                                      toNum(halves?.prob_goal_2h)
                                    )}`}
                                  >
                                    {toNum(halves?.prob_goal_2h).toFixed(1)}%
                                  </span>
                                </div>
                                <div className="mt-2 text-xs text-slate-400">
                                  Medie așteptată 2H:{" "}
                                  <strong className="text-white">
                                    {toNum(halves?.expected_2h).toFixed(2)}
                                  </strong>{" "}
                                  ({toNum(halves?.home_avg_2h).toFixed(2)} /{" "}
                                  {toNum(halves?.away_avg_2h).toFixed(2)})
                                </div>
                              </div>
                            </div>
                          </div>
                        </div>
                      )}

                      {activeTab === "corners" && (
                        <StatLinesGrid
                          block={pred?.corners_json}
                          homeLabel={selectedMatch.home_team_name}
                          awayLabel={selectedMatch.away_team_name}
                          lines={[
                            { key: "prob_home_over_45", label: "Gazde peste 4.5 cornere" },
                            { key: "prob_away_over_35", label: "Oaspeți peste 3.5 cornere" },
                            { key: "prob_total_over_85", label: "Total peste 8.5 cornere" },
                            { key: "prob_total_over_95", label: "Total peste 9.5 cornere" },
                            { key: "prob_total_over_105", label: "Total peste 10.5 cornere" },
                          ]}
                        />
                      )}

                      {activeTab === "shots" && (
                        <div className="space-y-6">
                          <div>
                            <div className="mb-2.5 text-xs font-bold uppercase tracking-wider text-sky-300">
                              Șuturi pe poartă
                            </div>
                            <StatLinesGrid
                              block={pred?.shots_on_goal_json}
                              homeLabel={selectedMatch.home_team_name}
                              awayLabel={selectedMatch.away_team_name}
                              lines={[
                                { key: "prob_home_over_45", label: "Gazde peste 4.5 șuturi pe poartă" },
                                { key: "prob_away_over_35", label: "Oaspeți peste 3.5 șuturi pe poartă" },
                                { key: "prob_total_over_85", label: "Total peste 8.5 șuturi pe poartă" },
                                { key: "prob_total_over_95", label: "Total peste 9.5 șuturi pe poartă" },
                              ]}
                            />
                          </div>

                          <div className="border-t border-slate-800/90 pt-5">
                            <div className="mb-2.5 text-xs font-bold uppercase tracking-wider text-emerald-300">
                              Șuturi totale (Total Shots)
                            </div>
                            <StatLinesGrid
                              block={totalShots}
                              homeLabel={selectedMatch.home_team_name}
                              awayLabel={selectedMatch.away_team_name}
                              lines={[
                                { key: "prob_total_over_205", label: "Total peste 20.5 șuturi" },
                                { key: "prob_total_over_225", label: "Total peste 22.5 șuturi" },
                                { key: "prob_total_over_245", label: "Total peste 24.5 șuturi" },
                              ]}
                            />
                          </div>
                        </div>
                      )}

                      {activeTab === "cards" && (
                        <StatLinesGrid
                          block={pred?.cards_json}
                          homeLabel={selectedMatch.home_team_name}
                          awayLabel={selectedMatch.away_team_name}
                          lines={[
                            { key: "prob_home_over_15", label: "Gazde peste 1.5 cartonașe" },
                            { key: "prob_away_over_15", label: "Oaspeți peste 1.5 cartonașe" },
                            { key: "prob_total_over_35", label: "Total peste 3.5 cartonașe" },
                            { key: "prob_total_over_45", label: "Total peste 4.5 cartonașe" },
                          ]}
                        />
                      )}

                      {activeTab === "fouls" && (
                        <StatLinesGrid
                          block={pred?.fouls_json}
                          homeLabel={selectedMatch.home_team_name}
                          awayLabel={selectedMatch.away_team_name}
                          lines={[
                            { key: "prob_home_over_115", label: "Gazde peste 11.5 faulturi" },
                            { key: "prob_away_over_115", label: "Oaspeți peste 11.5 faulturi" },
                            { key: "prob_total_over_225", label: "Total peste 22.5 faulturi" },
                            { key: "prob_total_over_245", label: "Total peste 24.5 faulturi" },
                          ]}
                        />
                      )}

                      {activeTab === "passers" && (
                        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                          <PassersList
                            title={`Gazde — ${selectedMatch.home_team_name}`}
                            players={pred?.top_passers_json?.home}
                          />
                          <PassersList
                            title={`Oaspeți — ${selectedMatch.away_team_name}`}
                            players={pred?.top_passers_json?.away}
                          />
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </>
        )}

        {/* SECȚIUNEA 3: MECIURILE ZILEI + VALIDARE + ISTORIC + GENERATOR PE NUMĂR DE MECIURI */}
        {activeNav === "daily" && (
          <div className="space-y-6">
            {/* Bara de zi (inclusiv zile trecute) + bilanț validare + autentificare admin */}
            <section className="rounded-2xl border border-slate-800 bg-[#0c1220] p-5">
              <div className="flex flex-col justify-between gap-4 border-b border-slate-800 pb-4 lg:flex-row lg:items-center">
                <div>
                  <div className="flex flex-wrap items-center gap-2 text-xs font-bold uppercase tracking-wider text-emerald-400">
                    <Trophy className="h-4 w-4" />
                    <span>
                      {dailyDateKey < todayKey ? "Istoric zi trecută" : "Selecție curată"} •{" "}
                      {dailyRankedPicks.length} meciuri
                    </span>
                    {dailyValidationSummary.winRatePct !== null && (
                      <span className="rounded border border-emerald-500/40 bg-emerald-500/15 px-2 py-0.5 text-[10px] text-emerald-300">
                        {dailyValidationSummary.won}/{dailyValidationSummary.settled} corecte (
                        {dailyValidationSummary.winRatePct}%)
                      </span>
                    )}
                  </div>
                  <h2 className="mt-1 text-xl font-extrabold text-white">Meciurile zilei</h2>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <div>
                    <label className="sr-only" htmlFor="daily-date-select">
                      Ziua / Istoric
                    </label>
                    <select
                      id="daily-date-select"
                      value={dailyDateKey}
                      onChange={(e) => {
                        setDailyDateKey(e.target.value);
                        setDailyExcludedIds([]);
                        setDailyTicketSeed(0);
                      }}
                      className="rounded-xl border border-emerald-500/30 bg-[#070b12] px-3.5 py-2 text-xs font-bold text-white focus:border-emerald-400 focus:outline-none sm:text-sm"
                    >
                      {dailyAvailableDays.map((dk) => (
                        <option key={dk} value={dk}>
                          {dk === todayKey
                            ? `Astăzi (${formatDayLabelRo(dk)})`
                            : dk < todayKey
                            ? `Istoric • ${formatDayLabelRo(dk)} (${dk})`
                            : formatDayLabelRo(dk)}
                        </option>
                      ))}
                    </select>
                  </div>

                  {adminUser ? (
                    <div className="flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-950/40 px-3 py-2 text-xs">
                      <span className="font-semibold text-emerald-300">
                        Admin: {adminUser.email}
                      </span>
                      <button
                        type="button"
                        onClick={handleAdminLogout}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-[#070b12] px-2.5 py-1 font-bold text-slate-200 hover:border-rose-500/40 hover:text-rose-300"
                      >
                        <LogOut className="h-3.5 w-3.5" />
                        <span>Ieși</span>
                      </button>
                    </div>
                  ) : (
                    <form
                      onSubmit={handleAdminLogin}
                      className="flex flex-wrap items-center gap-2"
                    >
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-slate-400">
                        <Lock className="h-3.5 w-3.5 text-emerald-400" />
                        <span>Doar admin:</span>
                      </span>
                      <input
                        type="email"
                        required
                        value={authEmail}
                        onChange={(e) => setAuthEmail(e.target.value)}
                        placeholder="Email admin"
                        className="rounded-xl border border-slate-700 bg-[#070b12] px-3 py-1.5 text-xs text-white placeholder-slate-500 focus:border-emerald-400 focus:outline-none"
                      />
                      <input
                        type="password"
                        required
                        value={authPassword}
                        onChange={(e) => setAuthPassword(e.target.value)}
                        placeholder="Parolă"
                        className="rounded-xl border border-slate-700 bg-[#070b12] px-3 py-1.5 text-xs text-white placeholder-slate-500 focus:border-emerald-400 focus:outline-none"
                      />
                      <button
                        type="submit"
                        disabled={authLoading}
                        className="rounded-xl border border-emerald-400 bg-emerald-500 px-3 py-1.5 text-xs font-extrabold text-slate-950 transition hover:bg-emerald-400 disabled:opacity-60"
                      >
                        {authLoading ? "..." : "Logare"}
                      </button>
                    </form>
                  )}
                </div>
              </div>

              {/* Rezumat validare pe ziua selectată */}
              {dailyRankedPicks.length > 0 && (
                <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                  <div className="rounded-xl border border-emerald-500/25 bg-[#08130e] px-3.5 py-2.5">
                    <div className="text-[11px] text-emerald-300/80">Corecte</div>
                    <div className="mt-0.5 text-lg font-extrabold text-emerald-300">
                      {dailyValidationSummary.won}
                    </div>
                  </div>
                  <div className="rounded-xl border border-rose-500/25 bg-[#17090e] px-3.5 py-2.5">
                    <div className="text-[11px] text-rose-300/80">Greșite</div>
                    <div className="mt-0.5 text-lg font-extrabold text-rose-300">
                      {dailyValidationSummary.lost}
                    </div>
                  </div>
                  <div className="rounded-xl border border-slate-800 bg-[#080d17] px-3.5 py-2.5">
                    <div className="text-[11px] text-slate-400">În așteptare</div>
                    <div className="mt-0.5 text-lg font-extrabold text-slate-200">
                      {dailyValidationSummary.pending}
                    </div>
                  </div>
                  <div className="rounded-xl border border-sky-500/25 bg-[#08121f] px-3.5 py-2.5">
                    <div className="text-[11px] text-sky-300/80">Rată reușită</div>
                    <div className="mt-0.5 text-lg font-extrabold text-sky-300">
                      {dailyValidationSummary.winRatePct !== null
                        ? `${dailyValidationSummary.winRatePct}%`
                        : "-"}
                    </div>
                  </div>
                </div>
              )}

              {authMessage && (
                <div className="mt-3 rounded-xl border border-emerald-500/30 bg-emerald-950/30 px-3.5 py-2 text-xs text-emerald-200">
                  {authMessage}
                </div>
              )}

              {/* Formular vizibil doar după logarea ta ca admin */}
              {adminUser && (
                <form
                  onSubmit={handleAddDailyPick}
                  className="mt-4 grid grid-cols-1 gap-3 rounded-xl border border-emerald-500/25 bg-[#080d17] p-4 md:grid-cols-12"
                >
                  <div className="md:col-span-6">
                    <label className="mb-1 block text-xs font-medium text-slate-300">
                      Adaugă meci în Meciurile zilei
                    </label>
                    <select
                      value={pickFixtureIdInput}
                      onChange={(e) => setPickFixtureIdInput(e.target.value)}
                      className="w-full rounded-xl border border-slate-700 bg-[#0c1220] px-3 py-2 text-xs font-semibold text-white focus:border-emerald-400 focus:outline-none sm:text-sm"
                    >
                      {candidateMatchesForDaily.map((m) => (
                        <option key={m.fixture_id} value={m.fixture_id}>
                          {m.home_team_name} vs {m.away_team_name} ({formatShortDateRo(m.match_date)})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="md:col-span-4">
                    <label className="mb-1 block text-xs font-medium text-slate-300">
                      Piață / pronostic
                    </label>
                     <select
                      value={pickMarketChoice}
                      onChange={(e) => setPickMarketChoice(e.target.value)}
                      className="w-full rounded-xl border border-slate-700 bg-[#0c1220] px-3 py-2 text-xs font-semibold text-white focus:border-emerald-400 focus:outline-none sm:text-sm"
                    >
                      <option value="AUTO">Auto (% cel mai mare)</option>
                      <optgroup label="Rezultat & Goluri">
                        <option value="1">1 (Victorie Gazde)</option>
                        <option value="X">X (Egal)</option>
                        <option value="2">2 (Victorie Oaspeți)</option>
                        <option value="1X">1X (Gazde sau Egal)</option>
                        <option value="X2">X2 (Egal sau Oaspeți)</option>
                        <option value="o15">Peste 1.5 Goluri</option>
                        <option value="o25">Peste 2.5 Goluri</option>
                        <option value="gg">GG (Ambele marchează)</option>
                        <option value="ng">NG (Nu marchează ambele)</option>
                      </optgroup>
                      <optgroup label="Combo (Șansă dublă + Goluri)">
                        <option value="combo_1x_o25">1X &amp; 2+ Goluri</option>
                        <option value="combo_x2_o25">X2 &amp; 2+ Goluri</option>
                      </optgroup>
                      <optgroup label="Cornere">
                        <option value="corners_meci_o65">Cornere meci • Peste 6.5</option>
                        <option value="corners_meci_o75">Cornere meci • Peste 7.5</option>
                        <option value="corners_meci_o85">Cornere meci • Peste 8.5</option>
                        <option value="corners_meci_o95">Cornere meci • Peste 9.5</option>
                        <option value="corners_meci_o105">Cornere meci • Peste 10.5</option>
                        <option value="corners_meci_u85">Cornere meci • Sub 8.5</option>
                        <option value="corners_meci_u95">Cornere meci • Sub 9.5</option>
                        <option value="corners_meci_u105">Cornere meci • Sub 10.5</option>
                        <option value="corners_echipa_home_o35">Cornere echipă (Gazde) • Peste 3.5</option>
                        <option value="corners_echipa_home_o45">Cornere echipă (Gazde) • Peste 4.5</option>
                        <option value="corners_echipa_home_o55">Cornere echipă (Gazde) • Peste 5.5</option>
                        <option value="corners_echipa_away_o25">Cornere echipă (Oaspeți) • Peste 2.5</option>
                        <option value="corners_echipa_away_o35">Cornere echipă (Oaspeți) • Peste 3.5</option>
                        <option value="corners_echipa_away_o45">Cornere echipă (Oaspeți) • Peste 4.5</option>
                        <option value="corners_repriza_1h_o35">Cornere repriză (R1) • Peste 3.5</option>
                        <option value="corners_repriza_1h_o45">Cornere repriză (R1) • Peste 4.5</option>
                        <option value="corners_repriza_2h_o45">Cornere repriză (R2) • Peste 4.5</option>
                        <option value="corners_repriza_2h_o55">Cornere repriză (R2) • Peste 5.5</option>
                      </optgroup>
                      <optgroup label="Cartonașe">
                        <option value="cards_meci_o25">Cartonașe meci • Peste 2.5</option>
                        <option value="cards_meci_o35">Cartonașe meci • Peste 3.5</option>
                        <option value="cards_meci_o45">Cartonașe meci • Peste 4.5</option>
                        <option value="cards_echipa_home_o15">Cartonașe echipă (Gazde) • Peste 1.5</option>
                        <option value="cards_echipa_away_o15">Cartonașe echipă (Oaspeți) • Peste 1.5</option>
                        <option value="cards_repriza_1h_o15">Cartonașe repriză (R1) • Peste 1.5</option>
                        <option value="cards_repriza_2h_o25">Cartonașe repriză (R2) • Peste 2.5</option>
                      </optgroup>
                      <optgroup label="Șuturi">
                        <option value="shots_total_o185">Șuturi total • Peste 18.5</option>
                        <option value="shots_total_o205">Șuturi total • Peste 20.5</option>
                        <option value="shots_total_o225">Șuturi total • Peste 22.5</option>
                        <option value="shots_total_o245">Șuturi total • Peste 24.5</option>
                        <option value="shots_total_o265">Șuturi total • Peste 26.5</option>
                        <option value="shots_echipa_home_o95">Șuturi echipă (Gazde) • Peste 9.5</option>
                        <option value="shots_echipa_home_o115">Șuturi echipă (Gazde) • Peste 11.5</option>
                        <option value="shots_echipa_home_o135">Șuturi echipă (Gazde) • Peste 13.5</option>
                        <option value="shots_echipa_away_o85">Șuturi echipă (Oaspeți) • Peste 8.5</option>
                        <option value="shots_echipa_away_o105">Șuturi echipă (Oaspeți) • Peste 10.5</option>
                        <option value="shots_echipa_away_o125">Șuturi echipă (Oaspeți) • Peste 12.5</option>
                      </optgroup>
                      <optgroup label="Șuturi pe poartă">
                        <option value="sot_total_o65">Șuturi pe poartă total • Peste 6.5</option>
                        <option value="sot_total_o75">Șuturi pe poartă total • Peste 7.5</option>
                        <option value="sot_total_o85">Șuturi pe poartă total • Peste 8.5</option>
                        <option value="sot_total_o95">Șuturi pe poartă total • Peste 9.5</option>
                        <option value="sot_echipa_home_o35">Șuturi pe poartă (Gazde) • Peste 3.5</option>
                        <option value="sot_echipa_home_o45">Șuturi pe poartă (Gazde) • Peste 4.5</option>
                        <option value="sot_echipa_away_o25">Șuturi pe poartă (Oaspeți) • Peste 2.5</option>
                        <option value="sot_echipa_away_o35">Șuturi pe poartă (Oaspeți) • Peste 3.5</option>
                      </optgroup>
                      <optgroup label="Faulturi">
                        <option value="fouls_total_o185">Faulturi total • Peste 18.5</option>
                        <option value="fouls_total_o205">Faulturi total • Peste 20.5</option>
                        <option value="fouls_total_o225">Faulturi total • Peste 22.5</option>
                        <option value="fouls_total_o245">Faulturi total • Peste 24.5</option>
                        <option value="fouls_total_o265">Faulturi total • Peste 26.5</option>
                        <option value="fouls_echipa_home_o95">Faulturi echipă (Gazde) • Peste 9.5</option>
                        <option value="fouls_echipa_home_o115">Faulturi echipă (Gazde) • Peste 11.5</option>
                        <option value="fouls_echipa_home_o135">Faulturi echipă (Gazde) • Peste 13.5</option>
                        <option value="fouls_echipa_away_o95">Faulturi echipă (Oaspeți) • Peste 9.5</option>
                        <option value="fouls_echipa_away_o115">Faulturi echipă (Oaspeți) • Peste 11.5</option>
                        <option value="fouls_echipa_away_o135">Faulturi echipă (Oaspeți) • Peste 13.5</option>
                      </optgroup>
                    </select>
                  </div>

                 <div className="flex items-end md:col-span-2">
                    <button
                      type="submit"
                      className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-emerald-400 bg-emerald-500 px-3 py-2 text-xs font-extrabold text-slate-950 transition hover:bg-emerald-400 sm:text-sm"
                    >
                      <Plus className="h-4 w-4" />
                      <span>Adaugă</span>
                    </button>
                  </div>
                </form>
              )}

              {dailyStatusMsg && (
                <div className="mt-3 text-xs font-medium text-emerald-300">{dailyStatusMsg}</div>
              )}
            </section>

            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
              {/* Lista meciurilor alese de tine + status validare */}
              <section className="space-y-2.5 rounded-2xl border border-slate-800 bg-[#0c1220] p-5 lg:col-span-6">
                <div className="mb-2 flex items-center justify-between">
                  <h3 className="text-sm font-extrabold uppercase tracking-wider text-emerald-300">
                    Meciuri alese ({dailyRankedPicks.length})
                  </h3>
                  <span className="text-xs text-slate-400">
                    Click pe meci pentru detalii
                  </span>
                </div>

                {dailyRankedPicks.length === 0 ? (
                  <div className="rounded-xl border border-slate-800 bg-[#080d17] p-8 text-center text-sm text-slate-400">
                    Nu au fost adăugate încă meciuri la „Meciurile zilei” pentru această dată.
                  </div>
                ) : (
                  <div className="space-y-3">
                    {dailyRankedPicks.map((pick, idx) => {
                      const rawRow = currentDayDailyPicks[idx];
                      return (
                        <div
                          key={pick.id}
                          role="button"
                          tabIndex={0}
                          onClick={() => {
                            openMatchInMatchesTab(pick.fixtureId, "overview");
                          }}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" || e.key === " ") {
                              e.preventDefault();
                              openMatchInMatchesTab(pick.fixtureId, "overview");
                            }
                          }}
                          className="flex cursor-pointer flex-col gap-2.5 rounded-xl border border-slate-800 bg-[#080d17] p-3.5 transition hover:border-emerald-400/50"
                        >
                          {/* Rând 1: Index + Ligă + Status în dreapta */}
                          <div className="flex items-start justify-between gap-2 text-xs text-slate-400">
                            <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                              <span className="font-extrabold text-emerald-300">#{idx + 1}</span>
                              <span className="truncate">{pick.leagueLabel}</span>
                              {pick.scoreLabel && (
                                <span className="rounded bg-slate-800 px-1.5 py-0.5 font-extrabold text-white">
                                  {pick.scoreLabel}
                                </span>
                              )}
                            </div>

                            <div className="shrink-0">
                              {pick.validationStatus === "won" && (
                                <span className="rounded border border-emerald-500/40 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-extrabold text-emerald-300">
                                  Corect
                                </span>
                              )}
                              {pick.validationStatus === "lost" && (
                                <span className="rounded border border-rose-500/40 bg-rose-500/15 px-2 py-0.5 text-[10px] font-extrabold text-rose-300">
                                  Greșit
                                </span>
                              )}
                              {pick.validationStatus === "pending" && (
                                <span className="rounded border border-slate-700 bg-slate-800/70 px-2 py-0.5 text-[10px] font-semibold text-slate-300">
                                  În așteptare
                                </span>
                              )}
                            </div>
                          </div>

                          {/* Rând 2: Nume complet meci (fără tăiere în "T...") */}
                          <div className="text-sm font-bold leading-snug text-white">
                            {pick.matchLabel}
                          </div>

                          {/* Rând 3: Piață + Procent (+ Cotă/Sursă doar pentru admin) */}
                          <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                            <div className="flex flex-wrap items-center gap-1.5 text-xs font-semibold text-sky-300">
                              <span>{pick.marketLabel}</span>
                              {adminUser && (
                                <span className="rounded border border-slate-700 bg-slate-800/80 px-1.5 py-0.5 text-[10px] text-slate-300">
                                  {pick.isRealOdd
                                    ? `Real${pick.bookmakerName ? ` • ${pick.bookmakerName}` : ""}`
                                    : "Est."}
                                </span>
                              )}
                            </div>

                            <div className="flex items-center gap-1.5">
                              <span
                                className={`rounded-lg border px-2.5 py-1 text-xs font-extrabold ${probBadgeClass(
                                  pick.prob
                                )}`}
                              >
                                {pick.prob.toFixed(1)}%
                              </span>
                              {adminUser && (
                                <span className="rounded-lg border border-slate-700 bg-[#0c1220] px-2.5 py-1 text-xs font-extrabold text-white">
                                  @{pick.odd.toFixed(2)}
                                </span>
                              )}
                            </div>
                          </div>

                          {/* Rând 3.5: Analiza fact-based */}
                          {pick.analysisText && (
                            <p className="rounded-lg border border-slate-800/80 bg-[#0c1220]/80 px-2.5 py-2 text-xs leading-relaxed text-slate-300">
                              {pick.analysisText}
                            </p>
                          )}

                          {/* Rând 4: Controale manuale & ștergere doar pentru admin */}
                          {adminUser && rawRow && (
                            <div
                              onClick={(e) => e.stopPropagation()}
                              className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-800/80 pt-2.5"
                            >
                              <div className="flex flex-wrap items-center gap-1 rounded-lg border border-slate-800 bg-[#0c1220] p-1 text-[11px] font-bold">
                                {(
                                  [
                                    { code: "won", label: "Câștigat" },
                                    { code: "lost", label: "Pierdut" },
                                    { code: "pending", label: "Așteptare" },
                                    { code: "auto", label: "Auto" },
                                  ] as { code: ManualPickOverride; label: string }[]
                                ).map((st) => {
                                  const overrideKey = getPickOverrideKey(
                                    rawRow.id,
                                    rawRow.fixture_id,
                                    rawRow.pick_date,
                                    rawRow.market_label
                                  );
                                  const currentOverride = manualPickOverrides[overrideKey] ?? "auto";
                                  const isActive = currentOverride === st.code;
                                  return (
                                    <button
                                      key={st.code}
                                      type="button"
                                      onClick={() => setPickManualStatus(overrideKey, st.code)}
                                      className={`rounded px-2 py-0.5 transition ${
                                        isActive
                                          ? "bg-emerald-500 text-slate-950"
                                          : "text-slate-300 hover:bg-slate-800"
                                      }`}
                                    >
                                      {st.label}
                                    </button>
                                  );
                                })}
                              </div>

                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleRemoveDailyPick(rawRow);
                                }}
                                title="Șterge din Meciurile zilei"
                                className="rounded-lg border border-slate-800 bg-[#0c1220] p-1.5 text-slate-400 transition hover:border-rose-500/40 hover:bg-rose-950/40 hover:text-rose-300"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>

              {/* Generator de bilete pe număr de meciuri din Meciurile zilei */}
              <section className="space-y-4 rounded-2xl border border-slate-800 bg-[#0c1220] p-5 lg:col-span-6">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-4">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-emerald-400">
                      <Sparkles className="h-4 w-4 shrink-0" />
                      <span>Generator pe număr de meciuri</span>
                    </div>
                    <h3 className="mt-1 text-lg font-extrabold text-white">
                      Bilet din Meciurile zilei ({dailyGeneratedTicket.picks.length} meciuri)
                    </h3>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {dailyGeneratedTicket.picks.length > 0 && (
                      <button
                        type="button"
                        onClick={handleCopyDailyTicket}
                        className="flex items-center gap-1.5 rounded-xl border border-slate-700 bg-[#080d17] px-3 py-2 text-xs font-bold text-slate-200 transition hover:border-emerald-400/50"
                      >
                        {copiedDailyTicket ? (
                          <>
                            <Check className="h-3.5 w-3.5 text-emerald-400" />
                            <span className="text-emerald-300">Copiat!</span>
                          </>
                        ) : (
                          <>
                            <Copy className="h-3.5 w-3.5 text-emerald-300" />
                            <span>Copiază</span>
                          </>
                        )}
                      </button>
                    )}

                    {adminUser && (
                      <div className="rounded-xl border border-emerald-500/35 bg-emerald-950/50 px-3.5 py-2 text-right">
                        <div className="text-[10px] uppercase tracking-wider text-emerald-300/80">
                          Cotă totală
                        </div>
                        <div className="text-lg font-extrabold text-emerald-300">
                          {dailyGeneratedTicket.totalOdd > 0
                            ? dailyGeneratedTicket.totalOdd.toFixed(2)
                            : "-"}
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                <div className="rounded-xl border border-slate-800 bg-[#080d17] p-4">
                  <div className="mb-2 flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-300">
                      Alege numărul de meciuri pe bilet:
                    </span>
                    <strong className="text-sm text-emerald-400">
                    {Math.min(
                      dailyTicketCount,
                      Math.max(1, dailyUpcomingPicks.length || 1)
                    )}
                  </strong>
                  </div>

                  <div className="mb-3 flex flex-wrap gap-1.5">
                    {[1, 2, 3, 4, 5, 6].map((cnt) => {
                      const disabled = cnt > dailyUpcomingPicks.length;
                      return (
                        <button
                          key={cnt}
                          type="button"
                          disabled={disabled}
                          onClick={() => setDailyTicketCount(cnt)}
                          className={`rounded-lg border px-3 py-1.5 text-xs font-extrabold transition ${
                            disabled
                              ? "cursor-not-allowed border-slate-800 bg-[#080d17] text-slate-600"
                              : dailyTicketCount === cnt
                              ? "border-emerald-400 bg-emerald-500 text-slate-950"
                              : "border-slate-700 bg-[#0c1220] text-slate-200 hover:border-emerald-500/40"
                          }`}
                        >
                          {cnt} {cnt === 1 ? "meci" : "meciuri"}
                        </button>
                      );
                    })}
                  </div>

                  <input
                    type="range"
                    min={1}
                    max={Math.max(1, dailyUpcomingPicks.length || 1)}
                    step={1}
                    value={Math.min(
                      dailyTicketCount,
                      Math.max(1, dailyUpcomingPicks.length || 1)
                    )}
                    onChange={(e) => setDailyTicketCount(Number(e.target.value))}
                    className="w-full accent-emerald-400"
                  />
                  <div className="mt-3 flex gap-2">
                    <button
                      type="button"
                      onClick={() => setDailyTicketSeed((s) => s + 1)}
                      className="flex flex-1 items-center justify-center gap-2 rounded-xl border border-emerald-400 bg-emerald-500 px-4 py-2 text-xs font-extrabold text-slate-950 transition hover:bg-emerald-400 sm:text-sm"
                    >
                      <RefreshCw className="h-4 w-4" />
                      <span>Rotire / Regenerează</span>
                    </button>

                    {dailyExcludedIds.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setDailyExcludedIds([])}
                        className="flex items-center gap-1 rounded-xl border border-slate-700 bg-[#0c1220] px-3 py-2 text-xs font-bold text-slate-200 hover:border-emerald-500/40"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        <span>({dailyExcludedIds.length})</span>
                      </button>
                    )}
                  </div>
                </div>

                {dailyGeneratedTicket.picks.length === 0 ? (
                  <div className="rounded-xl border border-slate-800 bg-[#080d17] p-6 text-center text-sm text-slate-400">
                    Adaugă meciuri în „Meciurile zilei” ca să poți genera biletul.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {dailyGeneratedTicket.picks.map((pick, idx) => (
                      <div
                        key={pick.id}
                        className="flex items-start justify-between gap-3 rounded-xl border border-slate-800 bg-[#080d17] p-3"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="text-sm font-bold leading-snug text-white">
                            <span className="mr-1.5 text-emerald-300">#{idx + 1}</span>
                            {pick.matchLabel}
                          </div>
                          <div className="mt-0.5 text-xs font-semibold text-sky-300">
                            {pick.marketLabel}{" "}
                            <span className="text-slate-400">({pick.prob.toFixed(1)}%)</span>
                          </div>
                        </div>

                        <div className="flex shrink-0 items-center gap-2">
                          {adminUser && (
                            <span className="rounded-lg border border-slate-700 bg-[#0c1220] px-2.5 py-1 text-xs font-extrabold text-white">
                              @{pick.odd.toFixed(2)}
                            </span>
                          )}
                          <button
                            type="button"
                            onClick={() =>
                              setDailyExcludedIds((prev) =>
                                prev.includes(pick.id) ? prev : [...prev, pick.id]
                              )
                            }
                            title="Scoate din bilet"
                            className="rounded-lg border border-slate-800 bg-[#0c1220] p-1.5 text-slate-400 hover:border-rose-500/40 hover:text-rose-300"
                          >
                            <CloseIcon className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>
          </div>
        )}

        {/* SECȚIUNEA 4: TOP 15 PROCENTAJE DIN ZIUA ÎN CURS */}
        {activeNav === "top15" && (
          <section className="rounded-2xl border border-slate-800 bg-[#0c1220] p-5">
            <div className="mb-4 flex flex-col justify-between gap-2 border-b border-slate-800 pb-4 sm:flex-row sm:items-center">
              <div>
                <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-emerald-400">
                  <Flame className="h-4 w-4" />
                  <span>Ziua în curs • {todayMatches.length} meciuri analizate</span>
                </div>
                <h2 className="mt-1 text-xl font-extrabold text-white">
                  Top 15 Procentaje ale zilei
                </h2>
              </div>
              <span className="text-xs text-slate-400">
                Click pe un rând pentru a deschide meciul în tab-ul Meciuri
              </span>
            </div>

            {top15Today.length === 0 ? (
              <div className="rounded-xl border border-slate-800 bg-[#080d17] p-8 text-center text-sm text-slate-400">
                Nu există încă pronosticuri calculate pentru ziua de astăzi.
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
                {top15Today.map((pick, idx) => (
                  <button
                    key={pick.id}
                    type="button"
                    onClick={() => openMatchInMatchesTab(pick.fixtureId, pick.targetTab)}
                    className="flex flex-col justify-between rounded-xl border border-slate-800 bg-[#080d17] p-4 text-left transition hover:border-emerald-400/60 hover:bg-[#0d1626]"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="rounded-md bg-slate-800 px-2 py-0.5 text-xs font-extrabold text-emerald-300">
                          #{idx + 1}
                        </span>
                        <span
                          className={`rounded-lg border px-2.5 py-1 text-xs font-extrabold ${probBadgeClass(
                            pick.prob
                          )}`}
                        >
                          {pick.prob.toFixed(1)}%
                        </span>
                      </div>

                      <div className="mt-3 text-sm font-bold text-white">
                        {pick.matchLabel}
                      </div>
                      <div className="mt-1 text-xs font-semibold text-sky-300">
                        {pick.marketLabel}
                      </div>
                    </div>

                    <div className="mt-3 flex items-center justify-between border-t border-slate-800/80 pt-2.5 text-[11px] text-slate-400">
                      <span className="truncate">{pick.leagueLabel}</span>
                      <span className="shrink-0">{formatShortDateRo(pick.matchDate)}</span>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </section>
        )}

        {/* SECȚIUNEA 5: GENERATOR BILETE */}
        {activeNav === "tickets" && (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <section className="space-y-4 rounded-2xl border border-slate-800 bg-[#0c1220] p-5 lg:col-span-5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-emerald-400">
                  <Sparkles className="h-4 w-4" />
                  <span>Setări Generator Bilet</span>
                </div>
                {latestOddsUpdatedAt && (
                  <span className="text-[11px] text-slate-400">
                    Cote: {formatShortDateRo(latestOddsUpdatedAt)}
                  </span>
                )}
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-300">
                  Ziua meciurilor
                </label>
                <select
                  value={ticketDayKey}
                  onChange={(e) => {
                    setTicketDayKey(e.target.value);
                    setExcludedFixtureIds([]);
                    setTicketSeed(0);
                  }}
                  className="w-full rounded-xl border border-emerald-500/30 bg-[#070b12] px-3.5 py-2.5 text-sm font-medium text-white focus:border-emerald-400 focus:outline-none"
                >
                  {availableDays.map((dayKey) => (
                    <option key={dayKey} value={dayKey}>
                      {dayKey === todayKey
                        ? `Astăzi (${formatDayLabelRo(dayKey)})`
                        : formatDayLabelRo(dayKey)}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-300">
                  Sursă &amp; ordonare cote
                </label>
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <button
                    type="button"
                    onClick={() => {
                      setTicketOddsPreference("prefer_real");
                      setTicketSeed(0);
                    }}
                    className={`rounded-xl border px-2 py-2.5 font-bold transition ${
                      ticketOddsPreference === "prefer_real"
                        ? "border-emerald-400 bg-emerald-500/20 text-emerald-300"
                        : "border-slate-700 bg-[#070b12] text-slate-300 hover:border-slate-600"
                    }`}
                  >
                    Preferă reale
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setTicketOddsPreference("only_real");
                      setTicketSeed(0);
                    }}
                    className={`rounded-xl border px-2 py-2.5 font-bold transition ${
                      ticketOddsPreference === "only_real"
                        ? "border-emerald-400 bg-emerald-500/20 text-emerald-300"
                        : "border-slate-700 bg-[#070b12] text-slate-300 hover:border-slate-600"
                    }`}
                  >
                    Doar reale ({ticketDayRealOnlyCount})
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setTicketOddsPreference("best_value");
                      setTicketSeed(0);
                    }}
                    className={`rounded-xl border px-2 py-2.5 font-bold transition ${
                      ticketOddsPreference === "best_value"
                        ? "border-amber-400 bg-amber-500/20 text-amber-300"
                        : "border-slate-700 bg-[#070b12] text-slate-300 hover:border-slate-600"
                    }`}
                  >
                    După Value max ({ticketDayValueCount})
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setTicketOddsPreference("all_by_prob");
                      setTicketSeed(0);
                    }}
                    className={`rounded-xl border px-2 py-2.5 font-bold transition ${
                      ticketOddsPreference === "all_by_prob"
                        ? "border-emerald-400 bg-emerald-500/20 text-emerald-300"
                        : "border-slate-700 bg-[#070b12] text-slate-300 hover:border-slate-600"
                    }`}
                  >
                    După % max
                  </button>
                </div>
              </div>

              <div>
                <div className="mb-1.5 flex items-center justify-between text-xs">
                  <label className="font-medium text-slate-300">
                    Filtru Value minim (cote reale)
                  </label>
                  <span className="font-bold text-amber-300">
                    {minValuePct > 0 ? `+${minValuePct}%` : "Dezactivat"}
                  </span>
                </div>
                <div className="grid grid-cols-4 gap-2 text-xs">
                  {[0, 3, 5, 10].map((valThreshold) => (
                    <button
                      key={valThreshold}
                      type="button"
                      onClick={() => {
                        setMinValuePct(valThreshold);
                        setTicketSeed(0);
                      }}
                      className={`rounded-xl border py-2 font-bold transition ${
                        minValuePct === valThreshold
                          ? "border-amber-400 bg-amber-500/20 text-amber-300"
                          : "border-slate-700 bg-[#070b12] text-slate-300 hover:border-slate-600"
                      }`}
                    >
                      {valThreshold === 0 ? "Toate" : `+${valThreshold}%`}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-300">
                  Mod de generare
                </label>
                <div className="grid grid-cols-3 gap-2 text-xs">
                  <button
                    type="button"
                    onClick={() => setTicketMode("target_odds")}
                    className={`rounded-xl border px-2.5 py-2.5 font-bold transition ${
                      ticketMode === "target_odds"
                        ? "border-emerald-400 bg-emerald-500/20 text-emerald-300"
                        : "border-slate-700 bg-[#070b12] text-slate-300 hover:border-slate-600"
                    }`}
                  >
                    Cotă țintă
                  </button>
                  <button
                    type="button"
                    onClick={() => setTicketMode("manual_odds")}
                    className={`rounded-xl border px-2.5 py-2.5 font-bold transition ${
                      ticketMode === "manual_odds"
                        ? "border-emerald-400 bg-emerald-500/20 text-emerald-300"
                        : "border-slate-700 bg-[#070b12] text-slate-300 hover:border-slate-600"
                    }`}
                  >
                    Cotă manuală
                  </button>
                  <button
                    type="button"
                    onClick={() => setTicketMode("fixed_count")}
                    className={`rounded-xl border px-2.5 py-2.5 font-bold transition ${
                      ticketMode === "fixed_count"
                        ? "border-emerald-400 bg-emerald-500/20 text-emerald-300"
                        : "border-slate-700 bg-[#070b12] text-slate-300 hover:border-slate-600"
                    }`}
                  >
                    Nr. meciuri
                  </button>
                </div>
              </div>

              {ticketMode === "target_odds" && (
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-300">
                    Alege cotă țintă
                  </label>
                  <div className="grid grid-cols-4 gap-2">
                    {[2, 3, 5, 10].map((oddPreset) => (
                      <button
                        key={oddPreset}
                        type="button"
                        onClick={() => setTargetOddPreset(oddPreset)}
                        className={`rounded-xl border py-2 text-xs font-extrabold transition ${
                          targetOddPreset === oddPreset
                            ? "border-emerald-400 bg-emerald-500 text-slate-950"
                            : "border-slate-700 bg-[#070b12] text-slate-200 hover:border-emerald-500/40"
                        }`}
                      >
                        @{oddPreset}.00
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {ticketMode === "manual_odds" && (
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-300">
                    Scrie cotă dorită (ex: 100)
                  </label>
                  <input
                    type="number"
                    min={1.1}
                    max={5000}
                    step={0.5}
                    value={manualOddInput}
                    onChange={(e) => setManualOddInput(e.target.value)}
                    placeholder="Ex: 100"
                    className="w-full rounded-xl border border-emerald-500/30 bg-[#070b12] px-3.5 py-2.5 text-sm font-bold text-white focus:border-emerald-400 focus:outline-none"
                  />
                </div>
              )}

              {ticketMode === "fixed_count" && (
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-300">
                    Număr fix de meciuri: <strong className="text-emerald-400">{fixedMatchCount}</strong>
                  </label>
                  <input
                    type="range"
                    min={1}
                    max={12}
                    step={1}
                    value={fixedMatchCount}
                    onChange={(e) => setFixedMatchCount(Number(e.target.value))}
                    className="mt-1.5 w-full accent-emerald-400"
                  />
                </div>
              )}

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-300">
                    Cotă min. selecție
                  </label>
                  <input
                    type="number"
                    min={1.01}
                    max={50}
                    step={0.05}
                    value={minLegOddInput}
                    onChange={(e) => setMinLegOddInput(e.target.value)}
                    placeholder="Ex: 1.25"
                    className="w-full rounded-xl border border-slate-700 bg-[#070b12] px-3 py-2 text-xs font-semibold text-white placeholder-slate-500 focus:border-emerald-400 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-300">
                    Cotă max. selecție
                  </label>
                  <input
                    type="number"
                    min={1.05}
                    max={100}
                    step={0.1}
                    value={maxLegOddInput}
                    onChange={(e) => setMaxLegOddInput(e.target.value)}
                    placeholder="Ex: 2.50"
                    className="w-full rounded-xl border border-slate-700 bg-[#070b12] px-3 py-2 text-xs font-semibold text-white placeholder-slate-500 focus:border-emerald-400 focus:outline-none"
                  />
                </div>
              </div>

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setTicketSeed((s) => s + 1)}
                  className="flex flex-1 items-center justify-center gap-2 rounded-xl border border-emerald-400 bg-emerald-500 px-4 py-2.5 text-sm font-extrabold text-slate-950 transition hover:bg-emerald-400"
                >
                  <RefreshCw className="h-4 w-4" />
                  <span>Regenerează</span>
                </button>

                {excludedFixtureIds.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setExcludedFixtureIds([])}
                    title="Resetează meciurile excluse"
                    className="flex items-center gap-1.5 rounded-xl border border-slate-700 bg-[#070b12] px-3 py-2.5 text-xs font-bold text-slate-200 transition hover:border-emerald-500/40"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>({excludedFixtureIds.length})</span>
                  </button>
                )}
              </div>

              <div className="rounded-xl border border-slate-800 bg-[#080d17] p-3.5 text-xs text-slate-400">
                {ticketOddsPreference === "best_value" ? (
                  <>
                    Modul <strong>După Value max</strong> folosește doar cote reale și le
                    ordonează descrescător după avantajul procentual față de cota casei (
                    {ticketDayValueCount} selecții eligibile).
                  </>
                ) : ticketOddsPreference === "only_real" ? (
                  <>
                    Modul <strong>Doar reale</strong> folosește exclusiv meciurile care au cotă
                    reală salvată în baza de date ({ticketDayRealOnlyCount} meciuri disponibile în
                    această zi).
                  </>
                ) : ticketOddsPreference === "prefer_real" ? (
                  <>
                    Modul <strong>Preferă reale</strong> alege prioritar piața cu cotă reală din
                    baza de date la fiecare meci ({ticketDayRealOnlyCount} meciuri cu cotă reală)
                    și folosește <code>Est.</code> doar când lipsește cota reală.
                  </>
                ) : (
                  <>
                    Modul <strong>După % max</strong> alege cel mai mare procent din ziua aleasă (
                    {ticketDayRankedPicks.length} meciuri), cu cotă reală unde există și fallback
                    pe cotă estimată (<code>100 / %</code>).
                  </>
                )}
              </div>
            </section>

            <section className="rounded-2xl border border-slate-800 bg-[#0c1220] p-5 lg:col-span-7">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-4">
                <div>
                  <div className="flex flex-wrap items-center gap-2 text-xs font-bold uppercase tracking-wider text-emerald-400">
                    <span>Bilet Generat ({formatDayLabelRo(ticketDayKey)})</span>
                    {generatedTicket.picks.length > 0 && (
                      <span className="rounded border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] text-emerald-300">
                        {generatedTicket.realOddsCount}/{generatedTicket.picks.length} cote reale
                      </span>
                    )}
                    {minValuePct > 0 && (
                      <span className="rounded border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[10px] text-amber-300">
                        Value ≥ +{minValuePct}%
                      </span>
                    )}
                  </div>
                  <h2 className="mt-1 text-xl font-extrabold text-white">
                    {generatedTicket.picks.length} selecții pe bilet
                  </h2>
                </div>

                <div className="flex items-center gap-2.5">
                  {generatedTicket.picks.length > 0 && (
                    <button
                      type="button"
                      onClick={handleCopyTicket}
                      className="flex items-center gap-1.5 rounded-xl border border-slate-700 bg-[#080d17] px-3 py-2 text-xs font-bold text-slate-200 transition hover:border-emerald-400/50 hover:text-white"
                    >
                      {copiedTicket ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-emerald-400" />
                          <span className="text-emerald-300">Copiat!</span>
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5 text-emerald-300" />
                          <span>Copiază</span>
                        </>
                      )}
                    </button>
                  )}

                  {adminUser && (
                    <div className="rounded-xl border border-emerald-500/35 bg-emerald-950/50 px-3.5 py-2 text-right">
                      <div className="text-[10px] uppercase tracking-wider text-emerald-300/80">
                        Cotă totală
                      </div>
                      <div className="text-lg font-extrabold text-emerald-300">
                        {generatedTicket.totalOdd > 0 ? generatedTicket.totalOdd.toFixed(2) : "-"}
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {adminUser && !generatedTicket.reachedGoal && generatedTicket.picks.length > 0 && (
                <div className="mb-4 rounded-xl border border-amber-500/30 bg-amber-950/30 px-4 py-2.5 text-xs text-amber-200">
                  S-au inclus toate selecțiile disponibile / limita de siguranță a biletului; cota
                  totală atinsă este <strong>{generatedTicket.totalOdd.toFixed(2)}</strong>.
                </div>
              )}

              {generatedTicket.picks.length === 0 ? (
                <div className="rounded-xl border border-slate-800 bg-[#080d17] p-8 text-center text-sm text-slate-400">
                  Nu există selecții care să respecte combinația actuală de filtre (sursă cote,
                  prag Value și interval cotă) pentru ziua selectată.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {generatedTicket.picks.map((pick, idx) => (
                    <div
                      key={pick.id}
                      onClick={() => openMatchInMatchesTab(pick.fixtureId, pick.targetTab)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          openMatchInMatchesTab(pick.fixtureId, pick.targetTab);
                        }
                      }}
                      className="flex w-full cursor-pointer flex-col gap-3 rounded-xl border border-slate-800 bg-[#080d17] p-3.5 text-left transition hover:border-emerald-400/50 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
                          <span className="font-extrabold text-emerald-300">#{idx + 1}</span>
                          <span className="truncate">{pick.leagueLabel}</span>
                          <span>•</span>
                          <span className="shrink-0">{formatShortDateRo(pick.matchDate)}</span>
                        </div>
                        <div className="mt-1 truncate text-sm font-bold text-white">
                          {pick.matchLabel}
                        </div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs font-semibold text-sky-300">
                          <span>{pick.marketLabel}</span>
                          {adminUser &&
                            (pick.isRealOdd ? (
                              <span className="rounded border border-emerald-500/40 bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-bold text-emerald-300">
                                Real{pick.bookmakerName ? ` • ${pick.bookmakerName}` : ""}
                              </span>
                            ) : (
                              <span className="rounded border border-slate-700 bg-slate-800/80 px-1.5 py-0.5 text-[10px] font-semibold text-slate-300">
                                Est.
                              </span>
                            ))}
                          {adminUser && pick.valueEdgePct !== null && pick.valueEdgePct >= 3 && (
                            <span className="rounded border border-amber-500/40 bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-bold text-amber-300">
                              +{pick.valueEdgePct.toFixed(1)}% value
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 sm:shrink-0 sm:justify-end">
                        <span
                          className={`rounded-lg border px-2.5 py-1 text-xs font-extrabold ${probBadgeClass(
                            pick.prob
                          )}`}
                        >
                          {pick.prob.toFixed(1)}%
                        </span>
                        {adminUser && (
                          <span className="rounded-lg border border-slate-700 bg-[#0c1220] px-2.5 py-1 text-xs font-extrabold text-white">
                            @{pick.odd.toFixed(2)}
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={(e) => handleExcludeFixture(e, pick.fixtureId)}
                          title="Scoate meciul de pe bilet și înlocuiește"
                          aria-label={`Scoate ${pick.matchLabel} de pe bilet`}
                          className="rounded-lg border border-slate-800 bg-[#0c1220] p-1.5 text-slate-400 transition hover:border-rose-500/40 hover:bg-rose-950/40 hover:text-rose-300"
                        >
                          <CloseIcon className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        )}

        {/* SECȚIUNEA CHAT */}
        {activeNav === "chat" && <ChatBox />}
      </div>
    </div>
  );
}
