export interface RuleAnalysisInput {
  marketLabel: string;
  prob: number;
  valueEdgePct?: number | null;
  isRealOdd: boolean;
  bookmakerName?: string | null;
  adminUser?: boolean;
  validationStatus?: "won" | "lost" | "pending";
}

export function buildRuleBasedAnalysis({
  marketLabel,
  prob,
  valueEdgePct,
  isRealOdd,
  bookmakerName,
  adminUser = false,
  validationStatus,
}: RuleAnalysisInput): string {
  const safeProb = Number.isFinite(prob) ? prob.toFixed(1) : "0.0";

  const confidenceSentence =
    prob >= 70
      ? `${marketLabel} are o probabilitate ridicată (${safeProb}%) în modelul curent.`
      : prob >= 55
      ? `${marketLabel} indică o probabilitate moderată (${safeProb}%), potrivită mai ales pentru selecție controlată.`
      : `${marketLabel} rămâne o piață speculativă (${safeProb}%), cu risc ridicat de variație.`;

  if (validationStatus === "won") {
    return `${confidenceSentence} Selecția s-a validat deja ca fiind corectă.`;
  }
  if (validationStatus === "lost") {
    return `${confidenceSentence} Rezultatul final nu a confirmat piața aleasă.`;
  }

  if (!adminUser) {
    const publicSource = isRealOdd
      ? "Calibrarea folosește o linie de piață verificată, fără expunerea cotei publice."
      : "Estimarea se bazează pe statistici și model intern, fără cotă reală atașată.";
    return `${confidenceSentence} ${publicSource}`;
  }

  const sourcePart = isRealOdd
    ? `cotă reală${bookmakerName ? ` (${bookmakerName})` : ""}`
    : "cotă estimată din probabilitate";

  if (isRealOdd && typeof valueEdgePct === "number" && Number.isFinite(valueEdgePct)) {
    if (valueEdgePct >= 3) {
      return `${confidenceSentence} Prezintă valoare pozitivă (+${valueEdgePct.toFixed(1)}% edge) pe ${sourcePart}.`;
    }
    if (valueEdgePct <= -2) {
      return `${confidenceSentence} Piața pare ușor supraevaluată (${valueEdgePct.toFixed(1)}% edge) pe ${sourcePart}.`;
    }
    return `${confidenceSentence} Prețul este apropiat de echilibru (${valueEdgePct >= 0 ? "+" : ""}${valueEdgePct.toFixed(1)}% edge) pe ${sourcePart}.`;
  }

  return `${confidenceSentence} Analiza rulează pe ${sourcePart}, fără edge confirmat de piață.`;
}
