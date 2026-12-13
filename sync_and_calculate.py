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


def has_recent_prediction(supabase: Client, fixture_id: int) -> bool:
    res = (
        supabase.table("predictions")
        .select("updated_at")
        .eq("fixture_id", fixture_id)
        .limit(1)
        .execute()
    )
    rows = res.data or []
    if not rows or not rows[0].get("updated_at"):
        return False
    try:
        updated = datetime.fromisoformat(str(rows[0]["updated_at"]).replace("Z", "+00:00"))
        if updated.tzinfo is None:
            updated = updated.replace(tzinfo=timezone.utc)
        return (datetime.now(timezone.utc) - updated) < timedelta(hours=REFRESH_HOURS)
    except ValueError:
        return False


def main():
    print("=== START sync_and_calculate ===", flush=True)
    if not SUPABASE_URL or not SUPABASE_KEY:
        raise RuntimeError("Lipsesc SUPABASE_URL sau SUPABASE_KEY din variabilele de mediu.")

    supabase: Client = create_client(SUPABASE_URL, SUPABASE_KEY)

    # 1. Sincronizează meciurile zilei și zilelor următoare (doar ligile permise)
    sync_upcoming_fixtures(supabase)

    # 2. Preia meciurile programate din baza de date și filtrează pe ALLOWED_LEAGUE_IDS
    upcoming_res = (
        supabase.table("fixtures")
        .select("*")
        .in_("status", ["NS", "TBD", "PST"])
        .order("match_date", desc=False)
        .limit(200)
        .execute()
    )
    raw_upcoming = upcoming_res.data or []
    upcoming_matches = [
        m
        for m in raw_upcoming
        if m.get("league_id") is not None and int(m["league_id"]) in ALLOWED_LEAGUE_IDS
    ]
    print(f"Meciuri viitoare găsite pentru calcul (ligile permise): {len(upcoming_matches)}", flush=True)

    synced_teams_passers = set()
    predictions_to_save = []

    for fix in upcoming_matches:
        if api_calls_used >= MAX_API_CALLS_PER_RUN:
            print("S-a atins bugetul maxim de cereri API pentru această rulare.", flush=True)
            break

        fid = fix.get("fixture_id")
        if fid and has_recent_prediction(supabase, int(fid)):
            continue

        home_id = fix.get("home_team_id")
        away_id = fix.get("away_team_id")
        season = fix.get("season")
        league_id = fix.get("league_id")

        if home_id:
            ensure_team_history(supabase, home_id, season, league_id)
        if away_id:
            ensure_team_history(supabase, away_id, season, league_id)

        for tid in (home_id, away_id):
            if tid and (tid, season) not in synced_teams_passers:
                sync_team_passers(supabase, tid, season, league_id)
                synced_teams_passers.add((tid, season))

        home_stats = get_team_stats_series(supabase, home_id) if home_id else []
        away_stats = get_team_stats_series(supabase, away_id) if away_id else []

        pred = compute_match_prediction(supabase, fix, home_stats, away_stats)
        predictions_to_save.append(pred)

    if predictions_to_save:
        supabase.table("predictions").upsert(
            predictions_to_save, on_conflict="fixture_id"
        ).execute()
        print(f"Salvate/actualizate {len(predictions_to_save)} predicții în Supabase.", flush=True)

    print(f"Total cereri API-Football folosite în această rulare: {api_calls_used}", flush=True)


if __name__ == "__main__":
    main()
