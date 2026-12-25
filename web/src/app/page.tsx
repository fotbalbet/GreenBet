import { createClient } from "@supabase/supabase-js";
import DashboardClient, {
  DailyPickItem,
  MatchRow,
  PredictionData,
} from "./DashboardClient";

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
    .limit(5000);

  const fixtureIds = (fixturesData ?? [])
    .map((raw) => Number((raw as Record<string, unknown>).fixture_id))
    .filter((id) => Number.isFinite(id) && id > 0);

  // Chunking la .in("fixture_id", ...) pentru a evita limitele de URL/parametri la volume mari
  const predsList: Record<string, unknown>[] = [];
  let predErr: { message: string } | null = null;
  const chunkSize = 250;

  for (let i = 0; i < fixtureIds.length; i += chunkSize) {
    const chunk = fixtureIds.slice(i, i + chunkSize);
    const { data: chunkData, error: chunkError } = await supabase
      .from("predictions")
      .select("*")
      .in("fixture_id", chunk)
      .limit(2000);

    if (chunkError) {
      predErr = { message: chunkError.message };
      break;
    }
    if (Array.isArray(chunkData)) {
      predsList.push(...(chunkData as Record<string, unknown>[]));
    }
  }

  const { data: dailyPicksData, error: dailyErr } = await supabase
    .from("daily_picks")
    .select("*")
    .order("pick_date", { ascending: false })
    .order("sort_order", { ascending: true })
    .order("id", { ascending: true })
    .limit(1000);

  if (fixErr || predErr || dailyErr) {
    return (
      <main className="mx-auto max-w-4xl px-4 py-12">
        <div className="rounded-xl border border-rose-500/30 bg-rose-950/30 p-6 text-rose-200">
          <h1 className="text-lg font-semibold">Eroare la citirea datelor din Supabase</h1>
          <p className="mt-2 text-sm">
            {fixErr?.message || predErr?.message || dailyErr?.message}
          </p>
        </div>
      </main>
    );
  }

  const predMap = new Map<number, PredictionData>();
  for (const row of predsList) {
    const fid = Number(row.fixture_id);
    if (Number.isFinite(fid) && fid > 0) {
      predMap.set(fid, row as unknown as PredictionData);
    }
  }

const initialDailyPicks: DailyPickItem[] = (dailyPicksData ?? []).map((raw) => {
    const d = raw as Record<string, unknown>;
    return {
      id: d.id !== undefined ? Number(d.id) : undefined,
      fixture_id: Number(d.fixture_id),
      pick_date: typeof d.pick_date === "string" ? d.pick_date : "",
      market_label: typeof d.market_label === "string" ? d.market_label : String(d.market_label ?? ""),
      prob: Number(d.prob ?? 0),
      odd: Number(d.odd ?? 1),
      is_real_odd: Boolean(d.is_real_odd),
      bookmaker_name: typeof d.bookmaker_name === "string" ? d.bookmaker_name : null,
      sort_order: Number(d.sort_order ?? 0),
    };
  });

  // Atenție: în fragmentul tău de mai sus, păstrează linia originală:
  // market_label: typeof d.market_label === "string" ? d.market_label : "",

  const existingFixtureIds = new Set(fixtureIds);
  const missingDailyFixtureIds = Array.from(
    new Set(
      initialDailyPicks
        .map((dp) => dp.fixture_id)
        .filter((id) => Number.isFinite(id) && id > 0 && !existingFixtureIds.has(id))
    )
  );

  const extraFixtures: Record<string, unknown>[] = [];
  for (let i = 0; i < missingDailyFixtureIds.length; i += chunkSize) {
    const chunk = missingDailyFixtureIds.slice(i, i + chunkSize);
    const { data: extraRows } = await supabase
      .from("fixtures")
      .select("*")
      .in("fixture_id", chunk)
      .limit(2000);

    if (Array.isArray(extraRows)) {
      extraFixtures.push(...(extraRows as Record<string, unknown>[]));
    }
  }

  const combinedFixturesMap = new Map<number, Record<string, unknown>>();
  for (const raw of [...(fixturesData ?? []), ...extraFixtures]) {
    const f = raw as Record<string, unknown>;
    const fixtureId = Number(f.fixture_id);
    if (Number.isFinite(fixtureId) && fixtureId > 0 && !combinedFixturesMap.has(fixtureId)) {
      combinedFixturesMap.set(fixtureId, f);
    }
  }

  const matches: MatchRow[] = Array.from(combinedFixturesMap.values()).map((f) => {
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
      home_goals:
        f.home_goals !== null && f.home_goals !== undefined ? Number(f.home_goals) : null,
      away_goals:
        f.away_goals !== null && f.away_goals !== undefined ? Number(f.away_goals) : null,
      prediction: predMap.get(fixtureId) ?? null,
    };
  });

  return <DashboardClient initialMatches={matches} initialDailyPicks={initialDailyPicks} />;
}
