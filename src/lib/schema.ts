import { z } from "zod";

export const CRITERIA_MODES = ["markdown", "ai"] as const;
export type CriteriaMode = (typeof CRITERIA_MODES)[number];

export type CriterionStatus = "met" | "not-met" | "unclear";

export interface PolicyCriterion {
  id: string;
  text: string;
}

const policyCriterionSchema = z.object({
  id: z
    .string()
    .describe("Short stable identifier for this criterion, e.g. 'A', '1', or 'i'."),
  text: z
    .string()
    .describe(
      "The full text of this criterion, condensed from the policy, with any nested sub-conditions (e.g. 'one or more of: ...') folded into this text rather than modeled separately.",
    ),
});

export const policyCriteriaExtractionSchema = z.object({
  criteria: z
    .array(policyCriterionSchema)
    .describe(
      "Every discrete medical-necessity criterion that must be satisfied for the ordered test/service, in the order they appear in the policy. Do not include unrelated policy sections (definitions, codes, documentation requirements) as criteria.",
    ),
});

const evidenceRefSchema = z.object({
  sourceDocument: z
    .enum(["policy", "requisition", "clinicalDocument"])
    .describe("Which case packet document this evidence comes from."),
  sourceField: z
    .string()
    .describe(
      "Dot-path to where this lives in that document, e.g. 'sections.physicalExam.dysmorphology' — used to verify the citation is real.",
    ),
  quote: z
    .string()
    .describe("A short, direct quote or close paraphrase of the supporting text."),
  supportType: z
    .enum(["direct", "inferred"])
    .describe(
      "'direct' if this quote/citation explicitly and directly supports the claim; 'inferred' if it required clinical judgment beyond what's explicitly stated in this specific citation.",
    ),
});
export type EvidenceRef = z.infer<typeof evidenceRefSchema> & {
  verified: boolean;
};

const criterionAssessmentSchema = z.object({
  criterionId: z.string().describe("Policy criterion id, e.g. 'A' or 'E'."),
  criterionText: z
    .string()
    .describe(
      "The exact text of this policy criterion, copied from the policy criteria provided — so this assessment is self-contained and doesn't require re-joining against the policy.",
    ),
  status: z
    .enum(["met", "not-met", "unclear"])
    .describe("Whether the case packet's evidence satisfies this criterion."),
  evidence: z
    .array(evidenceRefSchema)
    .describe(
      "Specific evidence supporting the status. Empty if 'unclear' due to missing documentation.",
    ),
  reasoning: z
    .string()
    .describe("Brief explanation of how the evidence leads to this status."),
  missingInformation: z
    .array(z.string())
    .describe(
      "Documentation gaps specific to THIS criterion that would strengthen or clarify its status. Empty array if there are none.",
    ),
});
type CriterionAssessmentInput = z.infer<typeof criterionAssessmentSchema>;
type CriterionAssessment = Omit<CriterionAssessmentInput, "evidence"> & {
  evidence: EvidenceRef[];
};

const rebuttalPointSchema = z.object({
  denialPoint: z
    .string()
    .describe("The specific point from the payer's denial rationale being addressed."),
  rebuttal: z
    .string()
    .describe("The specific rebuttal to this point, grounded in the criteria assessment."),
  evidence: z
    .array(evidenceRefSchema)
    .describe(
      "Specific evidence backing this rebuttal, cited the same way as criterion evidence — do not assert a rebuttal without citing what it's grounded in.",
    ),
});
type RebuttalPointInput = z.infer<typeof rebuttalPointSchema>;
type RebuttalPoint = Omit<RebuttalPointInput, "evidence"> & {
  evidence: EvidenceRef[];
};

const OVERALL_CONCLUSIONS = [
  "appeal_supported",
  "appeal_partially_supported",
  "insufficient_information",
  "criteria_not_met",
] as const;
export type OverallConclusion = (typeof OVERALL_CONCLUSIONS)[number];

export const caseAnalysisSchema = z.object({
  assessments: z
    .array(criterionAssessmentSchema)
    .describe("One assessment per policy criterion, covering every criterion id."),
  overallConclusion: z
    .enum(OVERALL_CONCLUSIONS)
    .describe(
      "The single best summary verdict: 'appeal_supported' if all criteria are met with solid documented evidence; 'appeal_partially_supported' if most are met but at least one is unclear or weakly supported; 'insufficient_information' if too much is unclear to judge; 'criteria_not_met' if any criterion is clearly not met.",
    ),
  caveats: z
    .array(z.string())
    .describe(
      "General caveats or uncertainty about the analysis as a whole, not tied to a single criterion (e.g. assumptions about policy version or scope). Use each criterion's own missingInformation for criterion-specific gaps instead.",
    ),
  rebuttalPoints: z
    .array(rebuttalPointSchema)
    .describe("One rebuttal per point raised in the payer's denial rationale."),
});

export interface CaseAnalysis {
  assessments: CriterionAssessment[];
  overallConclusion: OverallConclusion;
  caveats: string[];
  rebuttalPoints: RebuttalPoint[];
  generatedAt: string;
  criteriaMode: CriteriaMode;
}

export interface DenialInfo {
  determination: string;
  determinationDate: string;
  referenceNumber: string;
  citedPolicyNumber: string;
  denialReasonSummary: string;
  denialRationale: string;
  citedPoints: string[];
  appealRights: {
    appealAvailable: boolean;
    appealWindowDays: number;
    appealDeadline: string;
    submitTo: { attention: string; address: string; fax: string };
  };
}
