export interface RuleAnalysisInput {
  marketLabel: string;
  prob: number;
  valueEdgePct?: number | null;
  isRealOdd: boolean;
  bookmakerName?: string | null;
  adminUser?: boolean;
  validationStatus?: "won" | "lost" | "pending";
  // Context opțional pentru explicația fact-based (1-2 fraze)
  homeTeam?: string | null;
  awayTeam?: string | null;
  isHomeTeam?: boolean;
  homeScoredStreak?: number | null;
  awayConcededStreak?: number | null;
  sampleSize?: number | null;
}

export function buildRuleBasedAnalysis({
  marketLabel,
  prob,
  valueEdgePct,
  isRealOdd,
  bookmakerName,
  adminUser = false,
  validationStatus,
  homeTeam,
  awayTeam,
  isHomeTeam = true,
  homeScoredStreak,
  awayConcededStreak,
  sampleSize,
}: RuleAnalysisInput): string {
  const isPerfect = Number.isFinite(prob) && prob >= 99.9;
  const safeProb = Number.isFinite(prob) ? prob.toFixed(1) : "0.0";

  const signals: string[] = [];
  if (homeTeam && isHomeTeam) {
    signals.push(`${homeTeam} este gazdă`);
  } else if (homeTeam && awayTeam) {
    signals.push(`${homeTeam} – ${awayTeam}`);
  }

  if (typeof homeScoredStreak === "number" && homeScoredStreak >= 3) {
    const teamLabel = homeTeam ? `${homeTeam} ` : "";
    signals.push(`${teamLabel}vine după ${homeScoredStreak} meciuri consecutive cu gol marcat`);
  }

  if (typeof awayConcededStreak === "number" && awayConcededStreak >= 3) {
    const awayLabel = awayTeam ? `${awayTeam} a` : "adversarul a";
    signals.push(`${awayLabel} primit gol în ultimele ${awayConcededStreak} meciuri`);
  }

  const reasonSuffix =
    signals.length > 0 ? `, deoarece ${signals.join(" și ")}` : "";

  const firstSentence = isPerfect
    ? `${marketLabel} are 100% pe fereastra analizată${reasonSuffix} (rată istorică a regulii, nu garanție).`
    : prob >= 70
    ? `${marketLabel} are o probabilitate ridicată (${safeProb}%) în modelul curent${reasonSuffix}.`
    : prob >= 55
    ? `${marketLabel} indică o probabilitate moderată (${safeProb}%)${reasonSuffix}, potrivită pentru selecție controlată.`
    : `${marketLabel} rămâne o piață speculativă (${safeProb}%)${reasonSuffix}, cu risc ridicat de variație.`;

  const sampleNote =
    typeof sampleSize === "number" && sampleSize > 0 && sampleSize <= 5
      ? ` Eșantion mic (${sampleSize} meciuri).`
      : "";

  if (validationStatus === "won") {
    return `${firstSentence}${sampleNote} Selecția s-a validat deja ca fiind corectă.`.trim();
  }
  if (validationStatus === "lost") {
    return `${firstSentence}${sampleNote} Rezultatul final nu a confirmat piața aleasă.`.trim();
  }

  if (!adminUser) {
    const publicSource = isRealOdd
      ? "Calibrarea folosește o linie de piață verificată, fără expunerea cotei publice."
      : "Estimarea se bazează pe statistici și model intern, fără cotă reală atașată.";
    return `${firstSentence}${sampleNote} ${publicSource}`.trim();
  }

  const sourcePart = isRealOdd
    ? `cotă reală${bookmakerName ? ` (${bookmakerName})` : ""}`
    : "cotă estimată din probabilitate";

  if (isRealOdd && typeof valueEdgePct === "number" && Number.isFinite(valueEdgePct)) {
    if (valueEdgePct >= 3) {
      return `${firstSentence}${sampleNote} Prezintă valoare pozitivă (+${valueEdgePct.toFixed(1)}% edge) pe ${sourcePart}.`.trim();
    }
    if (valueEdgePct <= -2) {
      return `${firstSentence}${sampleNote} Piața pare ușor supraevaluată (${valueEdgePct.toFixed(1)}% edge) pe ${sourcePart}.`.trim();
    }
    return `${firstSentence}${sampleNote} Prețul este apropiat de echilibru (${valueEdgePct >= 0 ? "+" : ""}${valueEdgePct.toFixed(1)}% edge) pe ${sourcePart}.`.trim();
  }

  return `${firstSentence}${sampleNote} Analiza rulează pe ${sourcePart}, fără edge confirmat de piață.`.trim();
}
