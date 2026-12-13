import { createClient } from "@supabase/supabase-js";
import DashboardClient, { MatchRow, PredictionData } from "./DashboardClient";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!supabaseUrl || !supabaseAnonKey) {
    return (
      <main className="mx-auto max-w-4xl px-4 py-12">
        <div className="rounded-xl border border-amber-500/30 bg-amber-950/30 p-6 text-amber-200">
          <h1 className="text-lg font-semibold">Lipsesc variabilele Supabase în Vercel</h1>
          <p className="mt-2 text-sm text-amber-200/80">
            Adaugă <code className="rounded bg-black/40 px-1.5 py-0.5">NEXT_PUBLIC_SUPABASE_URL</code> și{" "}
            <code className="rounded bg-black/40 px-1.5 py-0.5">NEXT_PUBLIC_SUPABASE_ANON_KEY</code> în{" "}
            <strong>Vercel → Project Settings → Environment Variables</strong>, apoi reîncarcă aplicația.
          </p>
        </div>
      </main>
    );
  }

  const supabase = createClient(supabaseUrl, supabaseAnonKey);

  const todayStart = new Date();
  todayStart.setHours(0, 0, 0, 0);
  
  const { data: fixturesData, error: fixErr } = await supabase
    .from("fixtures")
    .select("*")
    .gte("match_date", todayStart.toISOString())
    .order("match_date", { ascending: true })
    .limit(3000);

  const fixtureIds = (fixturesData ?? [])
    .map((raw) => Number((raw as Record<string, unknown>).fixture_id))
    .filter((id) => Number.isFinite(id) && id > 0);

  const { data: predsData, error: predErr } = fixtureIds.length
    ? await supabase
        .from("predictions")
        .select("*")
        .in("fixture_id", fixtureIds)
        .limit(2000)
    : { data: [], error: null };

  if (fixErr || predErr) {
    return (
      <main className="mx-auto max-w-4xl px-4 py-12">
        <div className="rounded-xl border border-rose-500/30 bg-rose-950/30 p-6 text-rose-200">
          <h1 className="text-lg font-semibold">Eroare la citirea datelor din Supabase</h1>
          <p className="mt-2 text-sm">{fixErr?.message || predErr?.message}</p>
        </div>
      </main>
    );
  }

  const predMap = new Map<number, PredictionData>();
  for (const p of predsData ?? []) {
    const row = p as Record<string, unknown>;
    predMap.set(Number(row.fixture_id), row as unknown as PredictionData);
  }

  const matches: MatchRow[] = (fixturesData ?? []).map((raw) => {
    const f = raw as Record<string, unknown>;
    const fixtureId = Number(f.fixture_id);
    return {
      fixture_id: fixtureId,
      league_id: f.league_id ? Number(f.league_id) : null,
      league_name: typeof f.league_name === "string" ? f.league_name : "Ligă necunoscută",
      season: f.season ? Number(f.season) : null,
      match_date: typeof f.match_date === "string" ? f.match_date : "",
      status: typeof f.status === "string" ? f.status : "",
      referee: typeof f.referee === "string" ? f.referee : null,
      home_team_id: f.home_team_id ? Number(f.home_team_id) : null,
      home_team_name: typeof f.home_team_name === "string" ? f.home_team_name : "Gazde",
      away_team_id: f.away_team_id ? Number(f.away_team_id) : null,
      away_team_name: typeof f.away_team_name === "string" ? f.away_team_name : "Oaspeți",
      home_goals: f.home_goals !== null && f.home_goals !== undefined ? Number(f.home_goals) : null,
      away_goals: f.away_goals !== null && f.away_goals !== undefined ? Number(f.away_goals) : null,
      prediction: predMap.get(fixtureId) ?? null,
    };
  });

  return <DashboardClient initialMatches={matches} />;
}
