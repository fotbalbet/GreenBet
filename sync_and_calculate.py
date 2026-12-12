import math
import os
import time
from datetime import datetime, timedelta, timezone

import requests
from scipy.stats import poisson
from supabase import Client, create_client

# --- Configurație din variabile de mediu (GitHub Secrets) ---
API_FOOTBALL_KEY = os.environ.get("API_FOOTBALL_KEY", "").strip()
API_FOOTBALL_MODE = os.environ.get("API_FOOTBALL_MODE", "direct").strip().lower()
SUPABASE_URL = os.environ.get("SUPABASE_URL", "").strip()
SUPABASE_KEY = os.environ.get("SUPABASE_KEY", "").strip()
DAYS_AHEAD = int(os.environ.get("DAYS_AHEAD", "1"))

# Buget de siguranță per rulare de workflow (pentru a proteja limita de 7500/zi)
MAX_API_CALLS_PER_RUN = int(os.environ.get("MAX_API_CALLS_PER_RUN", "600"))
HISTORY_MATCHES_LIMIT = 10
FINISHED_STATUSES = {"FT", "AET", "PEN"}

api_calls_used = 0


def get_api_config():
  if API_FOOTBALL_MODE == "rapidapi":
    return (
        "https://api-football-v1.p.rapidapi.com/v3",
        {
            "x-rapidapi-key": API_FOOTBALL_KEY,
            "x-rapidapi-host": "api-football-v1.p.rapidapi.com",
        },
    )
  return (
      "https://v3.football.api-sports.io",
      {"x-apisports-key": API_FOOTBALL_KEY},
  )


BASE_URL, API_HEADERS = get_api_config()


def api_get(endpoint: str, params: dict | None = None) -> dict:
  global api_calls_used
  if not API_FOOTBALL_KEY:
    raise RuntimeError("Lipsește API_FOOTBALL_KEY din secrets.")
  if api_calls_used >= MAX_API_CALLS_PER_RUN:
    return {"response": [], "errors": {"budget": "Max calls per run reached"}}

  url = f"{BASE_URL}{endpoint}"
  api_calls_used += 1
  time.sleep(0.35)

  resp = requests.get(url, headers=API_HEADERS, params=params or {}, timeout=25)
  resp.raise_for_status()
  payload = resp.json()

  errors = payload.get("errors")
  if errors:
    print(f"[AVERTISMENT API] {endpoint} -> {errors}")
  return payload


def parse_stat_int(stats_list: list[dict], stat_type: str) -> int:
  for item in stats_list:
    if item.get("type") == stat_type:
      val = item.get("value")
      if val is None:
        return 0
      if isinstance(val, int):
        return val
      cleaned = str(val).replace("%", "").strip()
      if cleaned.isdigit():
        return int(cleaned)
  return 0


def sync_upcoming_fixtures(supabase: Client):
  today = datetime.now(timezone.utc).date()
  for offset in range(DAYS_AHEAD + 1):
    target_date = (today + timedelta(days=offset)).isoformat()
    data = api_get("/fixtures", {"date": target_date})
    rows = []

    for item in data.get("response", []):
      fix = item.get("fixture", {})
      league = item.get("league", {})
      teams = item.get("teams", {})
      goals = item.get("goals", {})
      fixture_id = fix.get("id")
      if not fixture_id:
        continue

      rows.append({
          "fixture_id": fixture_id,
          "league_id": league.get("id"),
          "league_name": league.get("name"),
          "season": league.get("season"),
          "match_date": fix.get("date"),
          "status": fix.get("status", {}).get("short"),
          "referee": fix.get("referee"),
          "home_team_id": teams.get("home", {}).get("id"),
          "home_team_name": teams.get("home", {}).get("name"),
          "away_team_id": teams.get("away", {}).get("id"),
          "away_team_name": teams.get("away", {}).get("name"),
          "home_goals": goals.get("home"),
          "away_goals": goals.get("away"),
      })

    if rows:
      supabase.table("fixtures").upsert(
          rows, on_conflict="fixture_id"
      ).execute()
      print(f"Sincronizate {len(rows)} meciuri pentru data {target_date}.")


def fetch_and_store_fixture_stats(
    supabase: Client,
    fixture_id: int,
    home_team_id: int,
    away_team_id: int,
    home_goals: int | None,
    away_goals: int | None,
):
  data = api_get("/fixtures/statistics", {"fixture": fixture_id})
  blocks = data.get("response", [])
  if len(blocks) < 2:
    return False

  stat_rows = []
  for block in blocks:
    team_id = block.get("team", {}).get("id")
    statistics = block.get("statistics", [])
    if not team_id:
      continue

    is_home = team_id == home_team_id
    gf = (
        home_goals
        if is_home and home_goals is not None
        else (away_goals if not is_home and away_goals is not None else 0)
    )
    ga = (
        away_goals
        if is_home and away_goals is not None
        else (home_goals if not is_home and home_goals is not None else 0)
    )

    yellow = parse_stat_int(statistics, "Yellow Cards")
    red = parse_stat_int(statistics, "Red Cards")

    stat_rows.append({
        "fixture_id": fixture_id,
        "team_id": team_id,
        "is_home": is_home,
        "goals_for": gf,
        "goals_against": ga,
        "shots_on_goal": parse_stat_int(statistics, "Shots on Goal"),
        "corners": parse_stat_int(statistics, "Corner Kicks"),
        "fouls": parse_stat_int(statistics, "Fouls"),
        "yellow_cards": yellow,
        "red_cards": red,
    })

  if stat_rows:
    supabase.table("team_match_stats").upsert(
        stat_rows, on_conflict="fixture_id,team_id"
    ).execute()
    supabase.table("fixtures").update({"stats_fetched": True}).eq(
        "fixture_id", fixture_id
    ).execute()
    return True
  return False


def ensure_team_history(
    supabase: Client, team_id: int, season: int | None, league_id: int | None
):
  if not team_id or not season:
    return
  if api_calls_used >= MAX_API_CALLS_PER_RUN:
    return

  params = {"team": team_id, "season": season, "last": HISTORY_MATCHES_LIMIT}
  if league_id:
    params["league"] = league_id

  hist_data = api_get("/fixtures", params)
  matches = hist_data.get("response", [])

  fixture_upserts = []
  finished_to_fetch = []

  for item in matches:
    fix = item.get("fixture", {})
    status = fix.get("status", {}).get("short")
    fid = fix.get("id")
    if not fid:
      continue

    teams = item.get("teams", {})
    goals = item.get("goals", {})
    league = item.get("league", {})

    fixture_upserts.append({
        "fixture_id": fid,
        "league_id": league.get("id"),
        "league_name": league.get("name"),
        "season": league.get("season"),
        "match_date": fix.get("date"),
        "status": status,
        "referee": fix.get("referee"),
        "home_team_id": teams.get("home", {}).get("id"),
        "home_team_name": teams.get("home", {}).get("name"),
        "away_team_id": teams.get("away", {}).get("id"),
        "away_team_name": teams.get("away", {}).get("name"),
        "home_goals": goals.get("home"),
        "away_goals": goals.get("away"),
    })

    if status in FINISHED_STATUSES:
      finished_to_fetch.append((
          fid,
          teams.get("home", {}).get("id"),
          teams.get("away", {}).get("id"),
          goals.get("home"),
          goals.get("away"),
      ))

  if fixture_upserts:
    supabase.table("fixtures").upsert(
        fixture_upserts, on_conflict="fixture_id"
    ).execute()

  for fid, h_id, a_id, h_g, a_g in finished_to_fetch:
    if api_calls_used >= MAX_API_CALLS_PER_RUN:
      break
    existing = (
        supabase.table("team_match_stats")
        .select("id")
        .eq("fixture_id", fid)
        .eq("team_id", team_id)
        .limit(1)
        .execute()
    )
    if not existing.data:
      fetch_and_store_fixture_stats(supabase, fid, h_id, a_id, h_g, a_g)


def sync_team_passers(
    supabase: Client, team_id: int, season: int | None, league_id: int | None
):
  if not team_id or not season or api_calls_used >= MAX_API_CALLS_PER_RUN:
    return

  params = {"team": team_id, "season": season}
  if league_id:
    params["league"] = league_id

  player_rows = []
  page = 1
  total_pages = 1

  while page <= total_pages and api_calls_used < MAX_API_CALLS_PER_RUN:
    params["page"] = page
    data = api_get("/players", params)
    paging = data.get("paging", {})
    total_pages = int(paging.get("total") or 1)

    for entry in data.get("response", []):
      player_info = entry.get("player", {})
      stats_list = entry.get("statistics", [])
      if not stats_list:
        continue

      st = stats_list[0]
      games = st.get("games", {})
      passes = st.get("passes", {})

      appearances = int(games.get("appearences") or 0)
      minutes = int(games.get("minutes") or 0)
      assists = int(st.get("goals", {}).get("assists") or 0)
      key_passes = int(passes.get("key") or 0)
      passes_total = int(passes.get("total") or 0)
      accuracy = int(passes.get("accuracy") or 0)

      if appearances > 0 or assists > 0 or key_passes > 0:
        player_rows.append({
            "team_id": team_id,
            "player_id": player_info.get("id"),
            "player_name": player_info.get("name"),
            "appearances": appearances,
            "minutes": minutes,
            "assists": assists,
            "key_passes": key_passes,
            "passes_total": passes_total,
            "passes_accuracy": accuracy,
            "updated_at": datetime.now(timezone.utc).isoformat(),
        })
    page += 1

  if player_rows:
    supabase.table("player_stats").upsert(
        player_rows, on_conflict="team_id,player_id"
    ).execute()


def weighted_avg(values: list[float]) -> float:
  if not values:
    return 0.0
  # Ponderație crescătoare spre meciurile mai recente
  weights = list(range(1, len(values) + 1))
  return sum(v * w for v, w in zip(values, weights)) / sum(weights)


def poisson_over_prob(expected_total: float, line: float) -> float:
  # Ex: line=2.5 -> P(X >= 3) = 1 - P(X <= 2)
  threshold = math.floor(line)
  prob = 1.0 - float(poisson.cdf(threshold, mu=max(expected_total, 0.05)))
  return round(max(0.0, min(100.0, prob * 100.0)), 2)


def get_team_stats_series(supabase: Client, team_id: int) -> list[dict]:
  res = (
      supabase.table("team_match_stats")
      .select("*")
      .eq("team_id", team_id)
      .order("fixture_id", desc=True)
      .limit(HISTORY_MATCHES_LIMIT)
      .execute()
  )
  rows = res.data or []
  rows.reverse()
  return rows


def get_top_passers(supabase: Client, team_id: int, limit: int = 5) -> list[dict]:
  res = (
      supabase.table("player_stats")
      .select("player_name, assists, key_passes, passes_total, minutes")
      .eq("team_id", team_id)
      .execute()
  )
  players = res.data or []

  def score_key(p):
    mins = max(int(p.get("minutes") or 0), 1)
    assists = int(p.get("assists") or 0)
    key_p = int(p.get("key_passes") or 0)
    assists_per_90 = (assists / mins) * 90.0
    return (assists, key_p, assists_per_90)

  ranked = sorted(players, key=score_key, reverse=True)[:limit]
  formatted = []
  for p in ranked:
    mins = int(p.get("minutes") or 0)
    assists = int(p.get("assists") or 0)
    key_p = int(p.get("key_passes") or 0)
    per_90 = round((assists / mins) * 90.0, 2) if mins >= 45 else 0.0
    formatted.append({
        "player_name": p.get("player_name"),
        "assists": assists,
        "key_passes": key_p,
        "passes_total": int(p.get("passes_total") or 0),
        "assists_per_90": per_90,
    })
  return formatted


def compute_match_prediction(
    supabase: Client, fix: dict, home_stats: list[dict], away_stats: list[dict]
) -> dict:
  # Valori implicite sigure dacă istoricul e încă mic
  h_gf = weighted_avg([float(r.get("goals_for", 0)) for r in home_stats]) or 1.35
  h_ga = (
      weighted_avg([float(r.get("goals_against", 0)) for r in home_stats])
      or 1.15
  )
  a_gf = weighted_avg([float(r.get("goals_for", 0)) for r in away_stats]) or 1.15
  a_ga = (
      weighted_avg([float(r.get("goals_against", 0)) for r in away_stats])
      or 1.35
  )

  # Medii de referință ale ligii / generale
  league_goal_avg = 1.35
  lambda_home = max(
      0.2, min(4.5, (h_gf * (a_ga / league_goal_avg) + h_gf) / 2.0 * 1.05)
  )
  lambda_away = max(
      0.2, min(4.5, (a_gf * (h_ga / league_goal_avg) + a_gf) / 2.0 * 0.95)
  )

  # Matrice Poisson 1X2 (scoruri 0..7)
  max_goals = 7
  prob_1 = 0.0
  prob_x = 0.0
  prob_2 = 0.0

  for hg in range(max_goals + 1):
    p_h = float(poisson.pmf(hg, mu=lambda_home))
    for ag in range(max_goals + 1):
      p_a = float(poisson.pmf(ag, mu=lambda_away))
      p_cell = p_h * p_a
      if hg > ag:
        prob_1 += p_cell
      elif hg == ag:
        prob_x += p_cell
      else:
        prob_2 += p_cell

  total_1x2 = prob_1 + prob_x + prob_2
  if total_1x2 > 0:
    prob_1 = round((prob_1 / total_1x2) * 100.0, 2)
    prob_x = round((prob_x / total_1x2) * 100.0, 2)
    prob_2 = round(max(0.0, 100.0 - prob_1 - prob_x), 2)

  exp_goals_total = lambda_home + lambda_away

  # Cornere
  h_corn_for = (
      weighted_avg([float(r.get("corners", 0)) for r in home_stats]) or 5.0
  )
  h_corn_ag = (
      weighted_avg([float(r.get("corners", 0)) for r in away_stats]) or 4.8
  )
  a_corn_for = (
      weighted_avg([float(r.get("corners", 0)) for r in away_stats]) or 4.5
  )
  a_corn_ag = (
      weighted_avg([float(r.get("corners", 0)) for r in home_stats]) or 5.0
  )

  exp_corners_home = round((h_corn_for + a_corn_ag) / 2.0, 2)
  exp_corners_away = round((a_corn_for + h_corn_ag) / 2.0, 2)
  exp_corners_total = round(exp_corners_home + exp_corners_away, 2)

  # Șuturi pe poartă
  h_sot = (
      weighted_avg([float(r.get("shots_on_goal", 0)) for r in home_stats])
      or 4.5
  )
  a_sot = (
      weighted_avg([float(r.get("shots_on_goal", 0)) for r in away_stats])
      or 3.8
  )
  exp_sot_home = round(h_sot * 1.03, 2)
  exp_sot_away = round(a_sot * 0.97, 2)
  exp_sot_total = round(exp_sot_home + exp_sot_away, 2)

  # Cartonașe (galbene + roșii)
  h_cards = weighted_avg([
      float(r.get("yellow_cards", 0) + r.get("red_cards", 0))
      for r in home_stats
  ]) or 2.0
  a_cards = weighted_avg([
      float(r.get("yellow_cards", 0) + r.get("red_cards", 0))
      for r in away_stats
  ]) or 2.2
  exp_cards_home = round(h_cards, 2)
  exp_cards_away = round(a_cards, 2)
  exp_cards_total = round(exp_cards_home + exp_cards_away, 2)

  # Faulturi
  h_fouls = (
      weighted_avg([float(r.get("fouls", 0)) for r in home_stats]) or 11.5
  )
  a_fouls = (
      weighted_avg([float(r.get("fouls", 0)) for r in away_stats]) or 12.0
  )
  exp_fouls_home = round(h_fouls, 2)
  exp_fouls_away = round(a_fouls, 2)
  exp_fouls_total = round(exp_fouls_home + exp_fouls_away, 2)

  home_id = fix.get("home_team_id")
  away_id = fix.get("away_team_id")

  return {
      "fixture_id": fix["fixture_id"],
      "prob_1": prob_1,
      "prob_x": prob_x,
      "prob_2": prob_2,
      "prob_over_15": poisson_over_prob(exp_goals_total, 1.5),
      "prob_over_25": poisson_over_prob(exp_goals_total, 2.5),
      "prob_over_35": poisson_over_prob(exp_goals_total, 3.5),
      "corners_json": {
          "expected_home": exp_corners_home,
          "expected_away": exp_corners_away,
          "expected_total": exp_corners_total,
          "prob_home_over_45": poisson_over_prob(exp_corners_home, 4.5),
          "prob_away_over_35": poisson_over_prob(exp_corners_away, 3.5),
          "prob_total_over_85": poisson_over_prob(exp_corners_total, 8.5),
          "prob_total_over_95": poisson_over_prob(exp_corners_total, 9.5),
          "prob_total_over_105": poisson_over_prob(exp_corners_total, 10.5),
      },
      "shots_on_goal_json": {
          "expected_home": exp_sot_home,
          "expected_away": exp_sot_away,
          "expected_total": exp_sot_total,
          "prob_home_over_45": poisson_over_prob(exp_sot_home, 4.5),
          "prob_away_over_35": poisson_over_prob(exp_sot_away, 3.5),
          "prob_total_over_85": poisson_over_prob(exp_sot_total, 8.5),
          "prob_total_over_95": poisson_over_prob(exp_sot_total, 9.5),
      },
      "cards_json": {
          "expected_home": exp_cards_home,
          "expected_away": exp_cards_away,
          "expected_total": exp_cards_total,
          "prob_home_over_15": poisson_over_prob(exp_cards_home, 1.5),
          "prob_away_over_15": poisson_over_prob(exp_cards_away, 1.5),
          "prob_total_over_35": poisson_over_prob(exp_cards_total, 3.5),
          "prob_total_over_45": poisson_over_prob(exp_cards_total, 4.5),
      },
      "fouls_json": {
          "expected_home": exp_fouls_home,
          "expected_away": exp_fouls_away,
          "expected_total": exp_fouls_total,
          "prob_home_over_115": poisson_over_prob(exp_fouls_home, 11.5),
          "prob_away_over_115": poisson_over_prob(exp_fouls_away, 11.5),
          "prob_total_over_225": poisson_over_prob(exp_fouls_total, 22.5),
          "prob_total_over_245": poisson_over_prob(exp_fouls_total, 24.5),
      },
      "top_passers_json": {
          "home": get_top_passers(supabase, home_id, limit=5) if home_id else [],
          "away": get_top_passers(supabase, away_id, limit=5) if away_id else [],
      },
      "updated_at": datetime.now(timezone.utc).isoformat(),
  }


def main():
  if not SUPABASE_URL or not SUPABASE_KEY:
    raise RuntimeError(
        "Lipsesc SUPABASE_URL sau SUPABASE_KEY din variabilele de mediu."
    )

  supabase: Client = create_client(SUPABASE_URL, SUPABASE_KEY)

  # 1. Sincronizează meciurile zilei și zilelor următoare
  sync_upcoming_fixtures(supabase)

  # 2. Preia meciurile programate din baza de date
  upcoming_res = (
      supabase.table("fixtures")
      .select("*")
      .in_("status", ["NS", "TBD", "PST"])
      .order("match_date", desc=False)
      .limit(60)
      .execute()
  )
  upcoming_matches = upcoming_res.data or []
  print(f"Meciuri viitoare găsite pentru calcul: {len(upcoming_matches)}")

  synced_teams_passers = set()
  predictions_to_save = []

  for fix in upcoming_matches:
    home_id = fix.get("home_team_id")
    away_id = fix.get("away_team_id")
    season = fix.get("season")
    league_id = fix.get("league_id")

    # Asigură istoricul ultimelor meciuri pentru ambele echipe
    if home_id:
      ensure_team_history(supabase, home_id, season, league_id)
    if away_id:
      ensure_team_history(supabase, away_id, season, league_id)

    # Sincronizează pasatorii o singură dată per echipă/sezon în această rulare
    for tid in (home_id, away_id):
      if tid and (tid, season) not in synced_teams_passers:
        sync_team_passers(supabase, tid, season, league_id)
        synced_teams_passers.add((tid, season))

    home_stats = get_team_stats_series(supabase, home_id) if home_id else []
    away_stats = get_team_stats_series(supabase, away_id) if away_id else []

    pred = compute_match_prediction(supabase, fix, home_stats, away_stats)
    predictions_to_save.append(pred)

    if api_calls_used >= MAX_API_CALLS_PER_RUN:
      print("S-a atins bugetul maxim de cereri API pentru această rulare.")
      break

  if predictions_to_save:
    supabase.table("predictions").upsert(
        predictions_to_save, on_conflict="fixture_id"
    ).execute()
    print(f"Salvate/actualizate {len(predictions_to_save)} predicții în Supabase.")

  print(f"Total cereri API-Football folosite în această rulare: {api_calls_used}")


if __name__ == "__main__":
  main()
