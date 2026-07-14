import { tool } from "ai";
import { z } from "zod";
import {
  DOCUMENTS,
  loadPolicyText,
  readDocumentContent,
  type DocumentId,
} from "./data";
import { parsePolicyCriteria } from "./policy-criteria";
import { extractPolicyCriteriaWithAI } from "./policy-criteria-ai";
import { getDenialInfo } from "./denial";
import { verifyEvidence } from "./citations";
import {
  caseAnalysisSchema,
  type CaseAnalysis,
  type CriteriaMode,
  type PolicyCriterion,
} from "./schema";

const documentIdEnum = z.enum(["policy", "requisition", "clinicalDocument"]);

/**
 * Tools for the Step 2 analysis chat. Built per-request via a factory (rather than as static
 * module-level tools) because recordCaseAnalysis needs to validate against whatever criteria
 * and denial points this run's readDocument/getPolicyCriteria/identifyDenialReason calls
 * surfaced — that state is scoped to one chat turn, not shared across requests.
 */
export function createAnalysisTools(criteriaMode: CriteriaMode) {
  let lastCriteria: PolicyCriterion[] | null = null;
  let denialSeen = false;
  let lastCitedPointCount = 0;

  const listDocuments = tool({
    description:
      "List every document available in the case packet (payer policy, test requisition, attached clinical document), with type and a short description of each.",
    inputSchema: z.object({}),
    execute: async () => ({
      documents: DOCUMENTS.map((d) => ({
        id: d.id,
        file: d.file,
        type: d.type,
        description: d.description,
      })),
    }),
  });

  const readDocument = tool({
    description:
      "Read the full contents of one document from the case packet: 'policy' (payer medical policy text), 'requisition' (lab test requisition JSON, including the payer's prior-authorization denial), or 'clinicalDocument' (the attached clinical note JSON).",
    inputSchema: z.object({ documentId: documentIdEnum }),
    execute: async ({ documentId }: { documentId: DocumentId }) => {
      const { meta, content, json } = readDocumentContent(documentId);
      return { documentId, type: meta.type, content: json ?? content };
    },
  });

  const getPolicyCriteria = tool({
    description:
      "Extract the payer policy's structured medical-necessity criteria (stable ids + text). Call this before assessing the case — always refer to criteria by the ids this returns.",
    inputSchema: z.object({}),
    execute: async () => {
      const policyText = loadPolicyText();
      const criteria =
        criteriaMode === "ai"
          ? await extractPolicyCriteriaWithAI(policyText)
          : parsePolicyCriteria(policyText).criteria;
      lastCriteria = criteria;
      return { criteria, extractionMode: criteriaMode };
    },
  });

  const identifyDenialReason = tool({
    description:
      "Read the payer's prior-authorization denial: reason summary, full rationale, itemized denial points, and appeal filing instructions/deadline.",
    inputSchema: z.object({}),
    execute: async () => {
      const denial = getDenialInfo();
      denialSeen = true;
      lastCitedPointCount = denial.citedPoints.length;
      return denial;
    },
  });

  const recordCaseAnalysis = tool({
    description:
      "Record your complete, final criterion-by-criterion case analysis. Call this exactly once, after calling getPolicyCriteria and identifyDenialReason and evaluating every criterion. If it returns an error, fix the specific problem it names and call it again.",
    inputSchema: caseAnalysisSchema,
    execute: async (input) => {
      if (!lastCriteria) {
        throw new Error(
          "Call getPolicyCriteria before recordCaseAnalysis, so there's a known set of criterion ids to validate against.",
        );
      }
      if (!denialSeen) {
        throw new Error(
          "Call identifyDenialReason before recordCaseAnalysis, so rebuttals can be checked against the denial's cited points.",
        );
      }
      const criterionIds = lastCriteria.map((c) => c.id);
      const returnedIds = new Set(input.assessments.map((a) => a.criterionId));
      const missingIds = criterionIds.filter((id) => !returnedIds.has(id));
      if (missingIds.length > 0) {
        throw new Error(
          `Missing an assessment for criteria: ${missingIds.join(", ")}. Call recordCaseAnalysis again with every criterion covered.`,
        );
      }
      if (input.rebuttalPoints.length < lastCitedPointCount) {
        throw new Error(
          `Only ${input.rebuttalPoints.length} rebuttal point(s) were given, but the denial raised ${lastCitedPointCount}. Call recordCaseAnalysis again with a rebuttal for every denial point.`,
        );
      }

      const analysis: CaseAnalysis = {
        assessments: input.assessments.map((a) => ({
          ...a,
          evidence: a.evidence.map(verifyEvidence),
        })),
        overallConclusion: input.overallConclusion,
        caveats: input.caveats,
        rebuttalPoints: input.rebuttalPoints.map((r) => ({
          ...r,
          evidence: r.evidence.map(verifyEvidence),
        })),
        generatedAt: new Date().toISOString(),
        criteriaMode,
      };

      return analysis;
    },
  });

  return { listDocuments, readDocument, getPolicyCriteria, identifyDenialReason, recordCaseAnalysis };
}
