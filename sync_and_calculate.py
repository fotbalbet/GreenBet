import math
import os
import sys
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
DAYS_AHEAD = int(os.environ.get("DAYS_AHEAD", "6"))
DAYS_BACK = int(os.environ.get("DAYS_BACK", "3"))
SKIP_API_SYNC = os.environ.get("SKIP_API_SYNC", "false").strip().lower() in {
    "1",
    "true",
    "yes",
}
ONLY_ODDS = (
    "--only-odds" in sys.argv
    or os.environ.get("ONLY_ODDS", "false").strip().lower() in {"1", "true", "yes"}
)

# Buget de siguranță per rulare de workflow (pentru a proteja limita de 7500/zi)
MAX_API_CALLS_PER_RUN = int(os.environ.get("MAX_API_CALLS_PER_RUN", "2500"))
MAX_ODDS_CALLS_PER_RUN = int(os.environ.get("MAX_ODDS_CALLS_PER_RUN", "200"))
MAX_RUN_SECONDS = int(os.environ.get("MAX_RUN_SECONDS", "420"))
MAX_ODDS_RUN_SECONDS = int(os.environ.get("MAX_ODDS_RUN_SECONDS", "300"))
HISTORY_MATCHES_LIMIT = 10
REFRESH_HOURS = int(os.environ.get("REFRESH_HOURS", "12"))
ODDS_REFRESH_HOURS = int(os.environ.get("ODDS_REFRESH_HOURS", "12"))
PREFERRED_BOOKMAKERS = [
    b.strip().lower()
    for b in os.environ.get(
        "PREFERRED_BOOKMAKERS", "Bet365,Unibet,Pinnacle,Bwin,1xBet"
    ).split(",")
    if b.strip()
]
FINISHED_STATUSES = {"FT", "AET", "PEN"}

# Aceleași league_id-uri permise ca în DashboardClient.tsx
ALLOWED_LEAGUE_IDS: set[int] = {
    # Cupe Europene de Cluburi
    2, 3, 848, 531,
    # Naționale
    1, 4, 5, 9, 10, 32, 960,
    # Anglia
    39, 40, 41, 42, 45, 48, 46, 528,
    # Spania
    140, 141, 143, 556,
    # Italia
    135, 136, 137, 547,
    # Franța
    61, 62, 66, 526,
    # Germania
    78, 79, 81, 529,
    # România
    283, 284, 285, 551,
    # Austria
    218, 219, 220,
    # Belgia
    144, 145, 147, 519,
    # Danemarca
    119, 120, 121,
    # Elveția
    207, 208, 209,
    # Norvegia
    103, 104, 105,
    # Polonia
    106, 107, 108, 727,
    # Portugalia
    94, 95, 96, 97, 550,
    # Turcia
    203, 204, 206, 552,
    # Olanda
    88, 89, 90, 543,
    # Bulgaria
    172, 174, 656,
    # Cipru
    318, 321, 522,
    # Croația
    210, 212, 658,
    # Grecia
    197, 199,
    # Cehia
    345, 347,
    # Scoția
    179, 181, 182,
    # Suedia
    113, 115,
    # Slovacia
    332, 334,
}

api_calls_used = 0
odds_calls_used = 0
api_daily_limit_reached = False
run_start_ts = time.monotonic()
odds_phase_start_ts: float | None = None


def elapsed_seconds() -> int:
    return int(time.monotonic() - run_start_ts)


def time_budget_exceeded() -> bool:
    return (time.monotonic() - run_start_ts) >= MAX_RUN_SECONDS


def odds_time_budget_exceeded() -> bool:
    if odds_phase_start_ts is None:
        return False
    return (time.monotonic() - odds_phase_start_ts) >= MAX_ODDS_RUN_SECONDS


def can_call_api() -> bool:
    return (
        not SKIP_API_SYNC
        and not api_daily_limit_reached
        and api_calls_used < MAX_API_CALLS_PER_RUN
        and not time_budget_exceeded()
    )


def can_call_odds_api() -> bool:
    return (
        not SKIP_API_SYNC
        and not api_daily_limit_reached
        and api_calls_used < MAX_API_CALLS_PER_RUN
        and odds_calls_used < MAX_ODDS_CALLS_PER_RUN
        and not odds_time_budget_exceeded()
    )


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


def is_daily_limit_error(errors: object) -> bool:
    if not errors:
        return False
    text = str(errors).lower()
    return "request limit for the day" in text or "rate limit" in text


def api_get(endpoint: str, params: dict | None = None, is_odds: bool = False) -> dict:
    global api_calls_used, odds_calls_used, api_daily_limit_reached
    if SKIP_API_SYNC or api_daily_limit_reached:
        return {"response": [], "errors": {"skipped": "API sync disabled or daily limit reached"}}
    if not API_FOOTBALL_KEY:
        raise RuntimeError("Lipsește API_FOOTBALL_KEY din secrets.")
    if api_calls_used >= MAX_API_CALLS_PER_RUN:
        return {"response": [], "errors": {"budget": "Total API call budget reached"}}
    if is_odds:
        if odds_calls_used >= MAX_ODDS_CALLS_PER_RUN or odds_time_budget_exceeded():
            return {"response": [], "errors": {"odds_budget": "Odds call or time budget reached"}}
    elif time_budget_exceeded():
        return {"response": [], "errors": {"budget": "Time limit reached"}}

    url = f"{BASE_URL}{endpoint}"
    api_calls_used += 1
    if is_odds:
        odds_calls_used += 1
    time.sleep(0.35)

    try:
        resp = requests.get(url, headers=API_HEADERS, params=params or {}, timeout=20)
        resp.raise_for_status()
        payload = resp.json()
    except requests.RequestException as exc:
        print(f"[EROARE REȚEA API] {endpoint} -> {exc}", flush=True)
        return {"response": [], "errors": {"network": str(exc)}}

    errors = payload.get("errors")
    if errors:
        print(f"[AVERTISMENT API] {endpoint} -> {errors}", flush=True)
        if is_daily_limit_error(errors):
            api_daily_limit_reached = True
            print(
                "[INFO] Limita zilnică API-Football a fost atinsă. Trecem pe calcul din datele locale din Supabase.",
                flush=True,
            )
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


def _build_fixture_row(item: dict, force_status: str | None = None) -> dict | None:
    fix = item.get("fixture", {})
    league = item.get("league", {})
    teams = item.get("teams", {})
    goals = item.get("goals", {})
    halftime = item.get("score", {}).get("halftime", {})
    fixture_id = fix.get("id")
    league_id = league.get("id")
    if not fixture_id:
        return None
    if league_id is not None and int(league_id) not in ALLOWED_LEAGUE_IDS:
        return None

    return {
        "fixture_id": fixture_id,
        "league_id": league_id,
        "league_name": league.get("name"),
        "season": league.get("season"),
        "match_date": fix.get("date"),
        "status": force_status or fix.get("status", {}).get("short"),
        "referee": fix.get("referee"),
        "home_team_id": teams.get("home", {}).get("id"),
        "home_team_name": teams.get("home", {}).get("name"),
        "away_team_id": teams.get("away", {}).get("id"),
        "away_team_name": teams.get("away", {}).get("name"),
        "home_goals": goals.get("home"),
        "away_goals": goals.get("away"),
        "goals_ht_home": halftime.get("home"),
        "goals_ht_away": halftime.get("away"),
    }


def sync_upcoming_fixtures(supabase: Client):
    if not can_call_api():
        print("Se sare peste sincronizarea API a meciurilor noi (limită API sau SKIP_API_SYNC).", flush=True)
        return

    today = datetime.now(timezone.utc).date()
    for offset in range(DAYS_AHEAD + 1):
        if not can_call_api():
            break
        target_date = (today + timedelta(days=offset)).isoformat()
        data = api_get("/fixtures", {"date": target_date})
        rows = []

        for item in data.get("response", []):
            row = _build_fixture_row(item)
            if row is not None:
                rows.append(row)

        if rows:
            supabase.table("fixtures").upsert(rows, on_conflict="fixture_id").execute()
            print(
                f"Sincronizate {len(rows)} meciuri (ligile permise) pentru data {target_date}.",
                flush=True,
            )


def sync_recent_finished_fixtures(supabase: Client, days_back: int = DAYS_BACK):
    if not can_call_api() or days_back <= 0:
        return

    today = datetime.now(timezone.utc).date()
    for offset in range(1, days_back + 1):
        if not can_call_api():
            break
        target_date = (today - timedelta(days=offset)).isoformat()
        data = api_get("/fixtures", {"date": target_date})
        rows = []

        for item in data.get("response", []):
            status = item.get("fixture", {}).get("status", {}).get("short")
            if status not in FINISHED_STATUSES:
                continue
            row = _build_fixture_row(item, force_status=status)
            if row is not None:
                rows.append(row)

        if rows:
            supabase.table("fixtures").upsert(rows, on_conflict="fixture_id").execute()
            print(
                f"Actualizate {len(rows)} rezultate finale (FT/AET/PEN) pentru data {target_date}.",
                flush=True,
            )


def fetch_and_store_fixture_stats(
    supabase: Client,
    fixture_id: int,
    home_team_id: int,
    away_team_id: int,
    home_goals: int | None,
    away_goals: int | None,
):
    if not can_call_api():
        return False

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
            "total_shots": parse_stat_int(statistics, "Total Shots"),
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
    if not team_id or not season or not can_call_api():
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
        halftime = item.get("score", {}).get("halftime", {})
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
            "goals_ht_home": halftime.get("home"),
            "goals_ht_away": halftime.get("away"),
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
        if not can_call_api():
            break
        existing = (
            supabase.table("team_match_stats")
            .select("id, total_shots")
            .eq("fixture_id", fid)
            .eq("team_id", team_id)
            .limit(1)
            .execute()
        )
        rows_exist = existing.data or []
        needs_fetch = (not rows_exist) or (rows_exist[0].get("total_shots") is None)
        if needs_fetch:
            fetch_and_store_fixture_stats(supabase, fid, h_id, a_id, h_g, a_g)


def sync_team_passers(
    supabase: Client, team_id: int, season: int | None, league_id: int | None
):
    if not team_id or not season or not can_call_api():
        return

    params = {"team": team_id, "season": season}
    if league_id:
        params["league"] = league_id

    deduped_players: dict[tuple[int, int], dict] = {}
    page = 1
    total_pages = 1

    while page <= total_pages and can_call_api():
        params["page"] = page
        data = api_get("/players", params)
        paging = data.get("paging", {})
        total_pages = int(paging.get("total") or 1)

        for entry in data.get("response", []):
            player_info = entry.get("player", {})
            player_id = player_info.get("id")
            if not player_id:
                continue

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
                key = (int(team_id), int(player_id))
                deduped_players[key] = {
                    "team_id": int(team_id),
                    "player_id": int(player_id),
                    "player_name": player_info.get("name"),
                    "appearances": appearances,
                    "minutes": minutes,
                    "assists": assists,
                    "key_passes": key_passes,
                    "passes_total": passes_total,
                    "passes_accuracy": accuracy,
                    "updated_at": datetime.now(timezone.utc).isoformat(),
                }
        page += 1

    player_rows = list(deduped_players.values())
    if player_rows:
        supabase.table("player_stats").upsert(
            player_rows, on_conflict="team_id,player_id"
        ).execute()


def _safe_float_odd(raw_val: object) -> float | None:
    if raw_val is None:
        return None
    try:
        val = float(str(raw_val).replace(",", ".").strip())
        return round(val, 2) if val > 1.0 else None
    except (ValueError, TypeError):
        return None


def _extract_odds_from_bookmaker(bookmaker: dict) -> dict[str, float]:
    extracted: dict[str, float] = {}
    for bet in bookmaker.get("bets", []) or []:
        bet_name = str(bet.get("name") or "").strip().lower()
        values = bet.get("values") or []

        if bet_name in {"match winner", "1x2"}:
            for v in values:
                label = str(v.get("value") or "").strip().lower()
                odd = _safe_float_odd(v.get("odd"))
                if odd is None:
                    continue
                if label in {"home", "1"}:
                    extracted.setdefault("1", odd)
                elif label in {"draw", "x"}:
                    extracted.setdefault("X", odd)
                elif label in {"away", "2"}:
                    extracted.setdefault("2", odd)

        elif bet_name in {"goals over/under", "over/under line"}:
            for v in values:
                label = str(v.get("value") or "").strip().lower().replace(",", ".")
                odd = _safe_float_odd(v.get("odd"))
                if odd is None:
                    continue
                if label == "over 1.5":
                    extracted.setdefault("over_15", odd)
                elif label == "under 1.5":
                    extracted.setdefault("under_15", odd)
                elif label == "over 2.5":
                    extracted.setdefault("over_25", odd)
                elif label == "under 2.5":
                    extracted.setdefault("under_25", odd)
                elif label == "over 3.5":
                    extracted.setdefault("over_35", odd)
                elif label == "under 3.5":
                    extracted.setdefault("under_35", odd)

        elif bet_name in {"both teams score", "btts"}:
            for v in values:
                label = str(v.get("value") or "").strip().lower()
                odd = _safe_float_odd(v.get("odd"))
                if odd is None:
                    continue
                if label == "yes":
                    extracted.setdefault("gg", odd)
                elif label == "no":
                    extracted.setdefault("ng", odd)

        elif bet_name in {"1st half goals", "goals over/under first half"}:
            for v in values:
                label = str(v.get("value") or "").strip().lower().replace(",", ".")
                odd = _safe_float_odd(v.get("odd"))
                if odd is not None and label == "over 0.5":
                    extracted.setdefault("goal_1h", odd)

        elif bet_name in {"2nd half goals", "goals over/under second half"}:
            for v in values:
                label = str(v.get("value") or "").strip().lower().replace(",", ".")
                odd = _safe_float_odd(v.get("odd"))
                if odd is not None and label == "over 0.5":
                    extracted.setdefault("goal_2h", odd)

    return extracted


def fetch_real_odds_for_fixture(fixture_id: int) -> tuple[str | None, dict[str, float] | None]:
    if not can_call_odds_api():
        return None, None

    data = api_get("/odds", {"fixture": fixture_id}, is_odds=True)
    response_list = data.get("response") or []
    if not response_list:
        return None, None

    bookmakers = response_list[0].get("bookmakers") or []
    if not bookmakers:
        return None, None

    def bk_rank(bk: dict) -> tuple[int, int]:
        name = str(bk.get("name") or "").strip().lower()
        for idx, pref in enumerate(PREFERRED_BOOKMAKERS):
            if pref in name:
                return (0, idx)
        return (1, 999)

    for bk in sorted(bookmakers, key=bk_rank):
        parsed = _extract_odds_from_bookmaker(bk)
        if parsed:
            bk_name = str(bk.get("name") or "Bookmaker").strip()
            return bk_name, parsed

    return None, None


def needs_odds_refresh(pred_row: dict, now_utc: datetime) -> bool:
    if pred_row.get("real_odds_json") is None:
        return True
    updated_raw = pred_row.get("odds_updated_at")
    if not updated_raw:
        return True
    try:
        updated = datetime.fromisoformat(str(updated_raw).replace("Z", "+00:00"))
        if updated.tzinfo is None:
            updated = updated.replace(tzinfo=timezone.utc)
        return (now_utc - updated) >= timedelta(hours=ODDS_REFRESH_HOURS)
    except ValueError:
        return True


def sync_odds_for_existing_predictions(
    supabase: Client, upcoming_matches: list[dict], now_utc: datetime
):
    global odds_phase_start_ts
    odds_phase_start_ts = time.monotonic()

    if not can_call_odds_api() or not upcoming_matches:
        return

    fixture_ids = [
        int(m["fixture_id"]) for m in upcoming_matches if m.get("fixture_id") is not None
    ]
    if not fixture_ids:
        return

    existing_preds: dict[int, dict] = {}
    chunk_size = 200
    for i in range(0, len(fixture_ids), chunk_size):
        chunk = fixture_ids[i : i + chunk_size]
        res = (
            supabase.table("predictions")
            .select("fixture_id, real_odds_json, odds_updated_at")
            .in_("fixture_id", chunk)
            .execute()
        )
        for row in res.data or []:
            fid = row.get("fixture_id")
            if fid is not None:
                existing_preds[int(fid)] = row

    targets = [
        m
        for m in upcoming_matches
        if m.get("fixture_id") is not None
        and int(m["fixture_id"]) in existing_preds
        and needs_odds_refresh(existing_preds[int(m["fixture_id"])], now_utc)
    ]

    if not targets:
        print("Cotele reale sunt la zi pentru pronosticurile existente.", flush=True)
        return

    print(
        f"Preluare cote reale (/odds) pentru {len(targets)} meciuri cu pronosticuri existente (max {MAX_ODDS_CALLS_PER_RUN} apeluri, max {MAX_ODDS_RUN_SECONDS}s)...",
        flush=True,
    )

    updated_count = 0
    for fix in targets:
        if not can_call_odds_api():
            break
        fid = int(fix["fixture_id"])
        bk_name, odds_map = fetch_real_odds_for_fixture(fid)
        if odds_map:
            supabase.table("predictions").update({
                "real_odds_json": odds_map,
                "bookmaker_name": bk_name,
                "odds_updated_at": datetime.now(timezone.utc).isoformat(),
            }).eq("fixture_id", fid).execute()
            updated_count += 1

    print(
        f"Actualizate cote reale pentru {updated_count} meciuri (apeluri /odds folosite: {odds_calls_used}).",
        flush=True,
    )


def weighted_avg(values: list[float]) -> float:
    if not values:
        return 0.0
    weights = list(range(1, len(values) + 1))
    return sum(v * w for v, w in zip(values, weights)) / sum(weights)


def poisson_over_prob(expected_total: float, line: float) -> float:
    threshold = math.floor(line)
    prob = 1.0 - float(poisson.cdf(threshold, mu=max(expected_total, 0.05)))
    return round(max(0.0, min(100.0, prob * 100.0)), 2)


def poisson_at_least_one_pct(expected_total: float) -> float:
    prob = 1.0 - math.exp(-max(0.0, float(expected_total)))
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


def get_team_last_5_matches(
    supabase: Client, team_id: int | None, team_name: str | None
) -> list[dict]:
    if not team_id:
        return []

    res = (
        supabase.table("fixtures")
        .select(
            "fixture_id, match_date, league_name, status, "
            "home_team_id, home_team_name, away_team_id, away_team_name, "
            "home_goals, away_goals, goals_ht_home, goals_ht_away"
        )
        .or_(f"home_team_id.eq.{int(team_id)},away_team_id.eq.{int(team_id)}")
        .in_("status", list(FINISHED_STATUSES))
        .order("match_date", desc=True)
        .limit(5)
        .execute()
    )

    rows = res.data or []
    formatted: list[dict] = []

    for fix in rows[:5]:
        hg = fix.get("home_goals")
        ag = fix.get("away_goals")
        ht_h = fix.get("goals_ht_home")
        ht_a = fix.get("goals_ht_away")

        has_goals = hg is not None and ag is not None
        hg_int = int(hg) if has_goals else None
        ag_int = int(ag) if has_goals else None
        ht_h_int = int(ht_h) if ht_h is not None else None
        ht_a_int = int(ht_a) if ht_a is not None else None

        is_home = fix.get("home_team_id") == team_id
        team_gf = (hg_int if is_home else ag_int) if has_goals else None
        team_ga = (ag_int if is_home else hg_int) if has_goals else None

        has_ht = ht_h_int is not None and ht_a_int is not None
        goals_1h_total = (ht_h_int + ht_a_int) if has_ht else None
        goals_2h_total = (
            max(0, (hg_int + ag_int) - (ht_h_int + ht_a_int))
            if (has_goals and has_ht)
            else None
        )

        scored = bool(has_goals and team_gf is not None and team_gf > 0)
        is_gg = bool(
            has_goals
            and hg_int is not None
            and ag_int is not None
            and hg_int > 0
            and ag_int > 0
        )
        is_over_25 = bool(
            has_goals
            and hg_int is not None
            and ag_int is not None
            and (hg_int + ag_int) > 2
        )

        formatted.append({
            "fixture_id": fix.get("fixture_id"),
            "date": fix.get("match_date"),
            "league_name": fix.get("league_name"),
            "home_team": fix.get("home_team_name"),
            "away_team": fix.get("away_team_name"),
            "home_goals": hg_int,
            "away_goals": ag_int,
            "goals_ht_home": ht_h_int,
            "goals_ht_away": ht_a_int,
            "goals_1h_total": goals_1h_total,
            "goals_2h_total": goals_2h_total,
            "team_scored": scored,
            "team_ga": team_ga,
            "gg": is_gg,
            "over_25": is_over_25,
            "team_label": team_name,
        })

    return formatted


def calc_last5_scoring_stats(home_last5: list[dict], away_last5: list[dict]) -> dict:
    home_scored_count = sum(1 for m in home_last5 if m.get("team_scored"))
    home_scores_pct = (
        round((home_scored_count / len(home_last5)) * 100.0, 1) if home_last5 else 0.0
    )

    away_scored_count = sum(1 for m in away_last5 if m.get("team_scored"))
    away_scores_pct = (
        round((away_scored_count / len(away_last5)) * 100.0, 1) if away_last5 else 0.0
    )

    combined = list(home_last5) + list(away_last5)
    gg_count = sum(1 for m in combined if m.get("gg"))
    gg_pct = round((gg_count / len(combined)) * 100.0, 1) if combined else 0.0

    return {
        "home_scores_pct": home_scores_pct,
        "away_scores_pct": away_scores_pct,
        "gg_pct": gg_pct,
    }


def compute_halves_goals_prediction(
    home_last_5: list[dict],
    away_last_5: list[dict],
    lambda_home_ft: float,
    lambda_away_ft: float,
) -> dict:
    def team_half_means(matches: list[dict], fallback_ft: float) -> tuple[float, float, bool]:
        vals_1h: list[float] = []
        vals_2h: list[float] = []
        for m in matches:
            g1 = m.get("goals_1h_total")
            g2 = m.get("goals_2h_total")
            if g1 is not None and g2 is not None:
                vals_1h.append(float(g1))
                vals_2h.append(float(g2))
        if vals_1h and vals_2h:
            return weighted_avg(vals_1h), weighted_avg(vals_2h), True
        base = max(0.0, float(fallback_ft))
        return base * 0.45, base * 0.55, False

    h_1h, h_2h, h_has_ht = team_half_means(home_last_5, lambda_home_ft)
    a_1h, a_2h, a_has_ht = team_half_means(away_last_5, lambda_away_ft)

    exp_1h = round((h_1h + a_1h) / 2.0, 2)
    exp_2h = round((h_2h + a_2h) / 2.0, 2)

    return {
        "expected_1h": exp_1h,
        "expected_2h": exp_2h,
        "prob_goal_1h": poisson_at_least_one_pct(exp_1h),
        "prob_goal_2h": poisson_at_least_one_pct(exp_2h),
        "home_avg_1h": round(h_1h, 2),
        "home_avg_2h": round(h_2h, 2),
        "away_avg_1h": round(a_1h, 2),
        "away_avg_2h": round(a_2h, 2),
        "used_ht_data": bool(h_has_ht or a_has_ht),
    }


def compute_total_shots_prediction(home_stats: list[dict], away_stats: list[dict]) -> dict:
    h_shots_vals = [float(r.get("total_shots", 0)) for r in home_stats if r.get("total_shots") is not None]
    a_shots_vals = [float(r.get("total_shots", 0)) for r in away_stats if r.get("total_shots") is not None]

    h_shots = weighted_avg(h_shots_vals) if h_shots_vals else 11.5
    a_shots = weighted_avg(a_shots_vals) if a_shots_vals else 10.5

    exp_shots_home = round(h_shots * 1.03, 2)
    exp_shots_away = round(a_shots * 0.97, 2)
    exp_shots_total = round(exp_shots_home + exp_shots_away, 2)

    return {
        "expected_home": exp_shots_home,
        "expected_away": exp_shots_away,
        "expected_total": exp_shots_total,
        "prob_total_over_205": poisson_over_prob(exp_shots_total, 20.5),
        "prob_total_over_225": poisson_over_prob(exp_shots_total, 22.5),
        "prob_total_over_245": poisson_over_prob(exp_shots_total, 24.5),
    }


def compute_match_prediction(
    supabase: Client, fix: dict, home_stats: list[dict], away_stats: list[dict]
) -> dict:
    h_gf = weighted_avg([float(r.get("goals_for", 0)) for r in home_stats]) or 1.35
    h_ga = weighted_avg([float(r.get("goals_against", 0)) for r in home_stats]) or 1.15
    a_gf = weighted_avg([float(r.get("goals_for", 0)) for r in away_stats]) or 1.15
    a_ga = weighted_avg([float(r.get("goals_against", 0)) for r in away_stats]) or 1.35

    league_goal_avg = 1.35
    lambda_home = max(0.2, min(4.5, (h_gf * (a_ga / league_goal_avg) + h_gf) / 2.0 * 1.05))
    lambda_away = max(0.2, min(4.5, (a_gf * (h_ga / league_goal_avg) + a_gf) / 2.0 * 0.95))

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

    h_corn_for = weighted_avg([float(r.get("corners", 0)) for r in home_stats]) or 5.0
    h_corn_ag = weighted_avg([float(r.get("corners", 0)) for r in away_stats]) or 4.8
    a_corn_for = weighted_avg([float(r.get("corners", 0)) for r in away_stats]) or 4.5
    a_corn_ag = weighted_avg([float(r.get("corners", 0)) for r in home_stats]) or 5.0

    exp_corners_home = round((h_corn_for + a_corn_ag) / 2.0, 2)
    exp_corners_away = round((a_corn_for + h_corn_ag) / 2.0, 2)
    exp_corners_total = round(exp_corners_home + exp_corners_away, 2)

    h_sot = weighted_avg([float(r.get("shots_on_goal", 0)) for r in home_stats]) or 4.5
    a_sot = weighted_avg([float(r.get("shots_on_goal", 0)) for r in away_stats]) or 3.8
    exp_sot_home = round(h_sot * 1.03, 2)
    exp_sot_away = round(a_sot * 0.97, 2)
    exp_sot_total = round(exp_sot_home + exp_sot_away, 2)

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

    h_fouls = weighted_avg([float(r.get("fouls", 0)) for r in home_stats]) or 11.5
    a_fouls = weighted_avg([float(r.get("fouls", 0)) for r in away_stats]) or 12.0
    exp_fouls_home = round(h_fouls, 2)
    exp_fouls_away = round(a_fouls, 2)
    exp_fouls_total = round(exp_fouls_home + exp_fouls_away, 2)

    home_id = fix.get("home_team_id")
    away_id = fix.get("away_team_id")
    home_last_5 = get_team_last_5_matches(supabase, home_id, fix.get("home_team_name"))
    away_last_5 = get_team_last_5_matches(supabase, away_id, fix.get("away_team_name"))

    return {
        "fixture_id": fix["fixture_id"],
        "prob_1": prob_1,
        "prob_x": prob_x,
        "prob_2": prob_2,
        "prob_over_15": poisson_over_prob(exp_goals_total, 1.5),
        "prob_over_25": poisson_over_prob(exp_goals_total, 2.5),
        "prob_over_35": poisson_over_prob(exp_goals_total, 3.5),
        "halves_goals_json": compute_halves_goals_prediction(
            home_last_5, away_last_5, lambda_home, lambda_away
        ),
        "total_shots_json": compute_total_shots_prediction(home_stats, away_stats),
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
        "h2h_goals_json": {
            **calc_last5_scoring_stats(home_last_5, away_last_5),
            "home_last_5": home_last_5,
            "away_last_5": away_last_5,
        },
        "updated_at": datetime.now(timezone.utc).isoformat(),
    }


def load_predictions_map(supabase: Client, fixture_ids: list[int]) -> dict[int, dict]:
    if not fixture_ids:
        return {}
    pred_map: dict[int, dict] = {}
    chunk_size = 200
    for i in range(0, len(fixture_ids), chunk_size):
        chunk = fixture_ids[i : i + chunk_size]
        res = (
            supabase.table("predictions")
            .select(
                "fixture_id, updated_at, prob_1, prob_x, prob_2, "
                "halves_goals_json, total_shots_json, h2h_goals_json"
            )
            .in_("fixture_id", chunk)
            .execute()
        )
        for row in res.data or []:
            fid = row.get("fixture_id")
            if fid is not None:
                pred_map[int(fid)] = row
    return pred_map


def classify_prediction_state(pred_row: dict | None, now_utc: datetime) -> tuple[int, str]:
    if not pred_row:
        return (0, "missing")
    if pred_row.get("prob_1") is None or pred_row.get("prob_2") is None:
        return (0, "incomplete")
    if pred_row.get("halves_goals_json") is None or pred_row.get("total_shots_json") is None:
        return (0, "missing_new_metrics")
    updated_raw = pred_row.get("updated_at")
    if not updated_raw:
        return (0, "no_timestamp")
    try:
        updated = datetime.fromisoformat(str(updated_raw).replace("Z", "+00:00"))
        if updated.tzinfo is None:
            updated = updated.replace(tzinfo=timezone.utc)
        if (now_utc - updated) >= timedelta(hours=REFRESH_HOURS):
            return (1, "stale")
        return (2, "recent")
    except ValueError:
        return (0, "invalid_timestamp")


def flush_predictions_batch(supabase: Client, batch: list[dict]) -> int:
    if not batch:
        return 0
    supabase.table("predictions").upsert(batch, on_conflict="fixture_id").execute()
    saved = len(batch)
    batch.clear()
    return saved


def main():
    print(
        f"=== START sync_and_calculate | ONLY_ODDS={ONLY_ODDS} | DAYS_AHEAD={DAYS_AHEAD} | DAYS_BACK={DAYS_BACK} | MAX_RUN_SECONDS={MAX_RUN_SECONDS}s ===",
        flush=True,
    )
    if not SUPABASE_URL or not SUPABASE_KEY:
        raise RuntimeError("Lipsesc SUPABASE_URL sau SUPABASE_KEY din variabilele de mediu.")

    supabase: Client = create_client(SUPABASE_URL, SUPABASE_KEY)

    if not ONLY_ODDS:
        sync_upcoming_fixtures(supabase)
        sync_recent_finished_fixtures(supabase, days_back=DAYS_BACK)

    now_utc = datetime.now(timezone.utc)
    start_of_today_iso = datetime(
        now_utc.year, now_utc.month, now_utc.day, tzinfo=timezone.utc
    ).isoformat()
    max_horizon_iso = (now_utc + timedelta(days=DAYS_AHEAD + 1)).isoformat()

    upcoming_res = (
        supabase.table("fixtures")
        .select("*")
        .in_("status", ["NS", "TBD", "PST"])
        .gte("match_date", start_of_today_iso)
        .lte("match_date", max_horizon_iso)
        .order("match_date", desc=False)
        .limit(2000)
        .execute()
    )
    raw_upcoming = upcoming_res.data or []
    upcoming_matches = [
        m
        for m in raw_upcoming
        if m.get("league_id") is not None and int(m["league_id"]) in ALLOWED_LEAGUE_IDS
    ]

    total_saved = 0
    processed_count = 0

    if not ONLY_ODDS:
        fixture_ids = [int(m["fixture_id"]) for m in upcoming_matches if m.get("fixture_id") is not None]
        pred_map = load_predictions_map(supabase, fixture_ids)

        prioritized: list[tuple[int, int, dict]] = []
        missing_count = 0
        stale_count = 0
        recent_count = 0

        for original_idx, fix in enumerate(upcoming_matches):
            fid = fix.get("fixture_id")
            rank, _ = classify_prediction_state(
                pred_map.get(int(fid)) if fid is not None else None,
                now_utc,
            )
            if rank == 0:
                missing_count += 1
            elif rank == 1:
                stale_count += 1
            else:
                recent_count += 1
            prioritized.append((rank, original_idx, fix))

        prioritized.sort(key=lambda item: (item[0], item[1]))

        print(
            f"Meciuri viitoare găsite: {len(upcoming_matches)} | fără predicție / metrici noi: {missing_count} | expirate (>{REFRESH_HOURS}h): {stale_count} | recente: {recent_count}",
            flush=True,
        )

        synced_teams_passers: set[tuple[int, int | None]] = set()
        predictions_to_save: list[dict] = []

        for rank, _, fix in prioritized:
            if api_calls_used >= MAX_API_CALLS_PER_RUN:
                print("S-a atins bugetul maxim de cereri API pentru această rulare.", flush=True)
                break
            if time_budget_exceeded():
                print(
                    f"S-a atins limita de timp per rulare ({MAX_RUN_SECONDS}s). Salvăm ce s-a calculat și trecem la cote reale.",
                    flush=True,
                )
                break

            if rank == 2 and (missing_count > 0 or stale_count > 0):
                continue

            fid = fix.get("fixture_id")
            home_id = fix.get("home_team_id")
            away_id = fix.get("away_team_id")
            season = fix.get("season")
            league_id = fix.get("league_id")

            if can_call_api():
                print(
                    f"[{processed_count + 1}] Sincronizare + calcul {fix.get('home_team_name')} vs {fix.get('away_team_name')} (id={fid}, API={api_calls_used}, t={elapsed_seconds()}s)",
                    flush=True,
                )
                if home_id:
                    ensure_team_history(supabase, home_id, season, league_id)
                if away_id and can_call_api():
                    ensure_team_history(supabase, away_id, season, league_id)

                for tid in (home_id, away_id):
                    if not can_call_api():
                        break
                    if tid and (tid, season) not in synced_teams_passers:
                        sync_team_passers(supabase, tid, season, league_id)
                        synced_teams_passers.add((tid, season))

            home_stats = get_team_stats_series(supabase, home_id) if home_id else []
            away_stats = get_team_stats_series(supabase, away_id) if away_id else []

            pred = compute_match_prediction(supabase, fix, home_stats, away_stats)
            predictions_to_save.append(pred)
            processed_count += 1

            if len(predictions_to_save) >= 25:
                total_saved += flush_predictions_batch(supabase, predictions_to_save)
                print(f"Progres: {total_saved} predicții salvate în Supabase până acum.", flush=True)

        if predictions_to_save:
            total_saved += flush_predictions_batch(supabase, predictions_to_save)

    # Pas dedicat: preia cote reale (/odds) pentru pronosticurile existente care nu au sau au cote expirate
    sync_odds_for_existing_predictions(supabase, upcoming_matches, now_utc)

    print(
        f"Salvate/actualizate {total_saved} predicții în Supabase (procesate în buclă: {processed_count}, durată: {elapsed_seconds()}s).",
        flush=True,
    )
    print(f"Total cereri API-Football folosite în această rulare: {api_calls_used} (din care /odds: {odds_calls_used})", flush=True)


if __name__ == "__main__":
    main()
