import type { CaseAnalysis, CriteriaMode, OverallConclusion } from "@/lib/schema";
import { StatusBadge } from "./StatusBadge";
import { EvidenceList } from "./EvidenceList";

export const CRITERIA_MODE_LABELS: Record<CriteriaMode, string> = {
  markdown: "Markdown parsing",
  ai: "AI parsing",
};

const CONCLUSION_LABELS: Record<OverallConclusion, string> = {
  appeal_supported: "Appeal well-supported",
  appeal_partially_supported: "Partially supported",
  insufficient_information: "Insufficient information",
  criteria_not_met: "Criteria not met",
};

const CONCLUSION_STYLES: Record<OverallConclusion, string> = {
  appeal_supported: "bg-emerald-100 text-emerald-800 border-emerald-300",
  appeal_partially_supported: "bg-amber-100 text-amber-800 border-amber-300",
  insufficient_information: "bg-neutral-100 text-neutral-700 border-neutral-300",
  criteria_not_met: "bg-red-100 text-red-800 border-red-300",
};

export function CaseAnalysisView({ analysis }: { analysis: CaseAnalysis }) {
  return (
    <>
      <section className="rounded-xl border border-neutral-200 bg-white p-4 flex items-center justify-between">
        <span className="text-sm font-medium text-neutral-700">
          Overall conclusion{" "}
          <span className="font-normal text-neutral-400">
            (criteria via {CRITERIA_MODE_LABELS[analysis.criteriaMode].toLowerCase()})
          </span>
        </span>
        <span
          className={`inline-flex items-center rounded-full border px-3 py-1 text-xs font-medium ${CONCLUSION_STYLES[analysis.overallConclusion]}`}
        >
          {CONCLUSION_LABELS[analysis.overallConclusion]}
        </span>
      </section>

      <section className="mt-6">
        <h2 className="text-xs font-semibold uppercase text-neutral-500 mb-2">
          Criteria coverage
        </h2>
        <div className="space-y-3">
          {analysis.assessments.map((a) => (
            <div key={a.criterionId} className="rounded-xl border border-neutral-200 bg-white p-4">
              <div className="flex items-center justify-between gap-3">
                <span className="text-sm font-medium text-neutral-800">
                  Criterion ({a.criterionId})
                </span>
                <StatusBadge status={a.status} />
              </div>
              <p className="mt-1 text-xs text-neutral-500 italic">{a.criterionText}</p>
              <p className="mt-1.5 text-sm text-neutral-600">{a.reasoning}</p>
              <EvidenceList evidence={a.evidence} />
              {a.missingInformation.length > 0 && (
                <div className="mt-2 text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5">
                  <span className="font-medium">Missing: </span>
                  {a.missingInformation.join(" ")}
                </div>
              )}
            </div>
          ))}
        </div>
      </section>

      {analysis.caveats.length > 0 && (
        <section className="mt-4 rounded-xl border border-neutral-200 bg-white p-4">
          <h2 className="text-xs font-semibold uppercase text-neutral-500 mb-2">Caveats</h2>
          <ul className="list-disc list-inside space-y-1 text-sm text-neutral-600">
            {analysis.caveats.map((c, i) => (
              <li key={i}>{c}</li>
            ))}
          </ul>
        </section>
      )}

      <section className="mt-4 rounded-xl border border-neutral-200 bg-white p-4">
        <h2 className="text-xs font-semibold uppercase text-neutral-500 mb-2">
          Denial rebuttal map
        </h2>
        <div className="space-y-3">
          {analysis.rebuttalPoints.map((r, i) => (
            <div key={i} className="text-sm">
              <div className="text-neutral-500 text-xs">Payer said:</div>
              <div className="text-neutral-700 italic">&ldquo;{r.denialPoint}&rdquo;</div>
              <div className="text-neutral-500 text-xs mt-1">Rebuttal:</div>
              <div className="text-neutral-800">{r.rebuttal}</div>
              <EvidenceList evidence={r.evidence} />
            </div>
          ))}
        </div>
      </section>
    </>
  );
}
