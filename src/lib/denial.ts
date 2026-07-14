import { loadRequisition } from "./data";
import type { DenialInfo } from "./schema";

/**
 * Splits a denial rationale like "...Specifically: (1) foo; and (2) bar. If you believe..."
 * into ["foo", "bar"], dropping the preamble and any trailing unrelated closing sentence.
 */
function splitDenialPoints(rationale: string): string[] {
  const segments = rationale.split(/\(\d+\)\s*/).slice(1);
  if (segments.length === 0) return [rationale.trim()].filter(Boolean);

  return segments
    .map((segment) => {
      let text = segment.replace(/;?\s*(and|or)\s*$/i, "").trim();

      const sentences = text.split(/(?<=[.;])\s+/);
      const kept: string[] = [];
      for (const sentence of sentences) {
        if (/^if\b/i.test(sentence.trim())) break;
        kept.push(sentence);
      }
      text = (kept.length ? kept.join(" ") : text).trim();
      text = text.replace(/[;.]+$/, "").trim();
      return text;
    })
    .filter(Boolean);
}

export function getDenialInfo(): DenialInfo {
  const requisition = loadRequisition();
  const pd = requisition.priorDetermination;
  return {
    determination: pd.determination,
    determinationDate: pd.determinationDate,
    referenceNumber: pd.referenceNumber,
    citedPolicyNumber: pd.citedPolicyNumber,
    denialReasonSummary: pd.denialReasonSummary,
    denialRationale: pd.denialRationale,
    citedPoints: splitDenialPoints(pd.denialRationale),
    appealRights: pd.appealRights,
  };
}
