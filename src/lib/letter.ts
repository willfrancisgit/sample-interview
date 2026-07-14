import { generateText, Output } from "ai";
import { z } from "zod";
import { loadRequisition } from "./data";
import { getDenialInfo } from "./denial";
import { MODEL, OPENAI_PROVIDER_OPTIONS, openai } from "./openai";
import type { CaseAnalysis } from "./schema";

export interface AppealLetter {
  letterMarkdown: string;
  /** Narrative body only — used as the revision prompt input (header/footer stay deterministic). */
  bodyMarkdown: string;
  missingSections: string[];
  wordCount: number;
  changeSummary: string | null;
  /** Which letter claims are source-backed vs judgment calls. */
  supportSummary: SupportSummaryRow[];
  generatedAt: string;
}

interface SupportSummaryRow {
  statement: string;
  directlySupported: boolean;
  inferred: boolean;
  note: string | null;
}

/** orderingProvider.name may already include a suffix like ", MD" — avoid "Roe, MD, MD, FACMG". */
function providerNameWithCredentials(orderingProvider: {
  name: string;
  credentials: string;
}): string {
  return `${orderingProvider.name.split(",")[0].trim()}, ${orderingProvider.credentials}`;
}

function buildHeader(): string {
  const requisition = loadRequisition();
  const denial = getDenialInfo();
  const { patient, insurance, orderingProvider, test } = requisition;
  const today = new Date().toLocaleDateString("en-US", {
    year: "numeric",
    month: "long",
    day: "numeric",
  });

  return `# ${today}

**To:** ${denial.appealRights.submitTo.attention}
${denial.appealRights.submitTo.address}
Fax: ${denial.appealRights.submitTo.fax}

**Re:** Appeal of Denied Prior Authorization — ${patient.name}
**Patient:** ${patient.name} (DOB: ${patient.dateOfBirth}; MRN: ${patient.mrn})
**Member ID:** ${insurance.memberId} · **Group:** ${insurance.groupNumber}
**Prior Authorization Reference Number:** ${denial.referenceNumber}
**Ordering Provider:** ${providerNameWithCredentials(orderingProvider)} (NPI: ${orderingProvider.npi})
**Test Requested:** ${test.name}
**CPT Codes:** ${test.cptCodes.map((c) => `${c.code} (${c.role})`).join(", ")}
**Governing Policy:** ${denial.citedPolicyNumber}
**Denial Date:** ${denial.determinationDate}
**Appeal Deadline:** ${denial.appealRights.appealDeadline}`;
}

function buildFooter(): string {
  const requisition = loadRequisition();
  const { orderingProvider } = requisition;
  return `## Enclosures
1. Clinical consultation note supporting medical necessity
2. Test requisition and prior diagnostic workup summary
3. This appeal letter

Sincerely,

**${providerNameWithCredentials(orderingProvider)}**
${orderingProvider.practice}
NPI: ${orderingProvider.npi}
Phone: ${orderingProvider.phone} · Fax: ${orderingProvider.fax}`;
}

const bodySchema = z.object({
  bodyMarkdown: z
    .string()
    .describe(
      "The letter's narrative body in Markdown: denial summary, criterion-by-criterion analysis citing the given evidence verbatim, rebuttal of each denial point, supporting evidence summary, and requested action. Do not include the header/identifiers or signature block — those are added separately.",
    ),
  changeSummary: z
    .string()
    .nullable()
    .describe(
      "If this is a revision, a short summary of what changed and why. Null if this is a fresh draft.",
    ),
  supportSummary: z
    .array(
      z.object({
        statement: z
          .string()
          .describe(
            "A specific claim or section from the letter body (e.g. 'Criterion A met based on Bayley-4 delay' or 'Prior testing satisfies first-tier requirement').",
          ),
        directlySupported: z
          .boolean()
          .describe(
            "True if the letter's claim is explicitly backed by a case-analysis citation marked supportType 'direct' (or by identifiers copied from the requisition/denial).",
          ),
        inferred: z
          .boolean()
          .describe(
            "True if the claim required clinical or policy judgment beyond a direct quote — including mapping findings onto policy language, arguing sufficiency, or interpreting management impact. A row may be both direct and inferred when the facts are quoted but the policy fit is judgment.",
          ),
        note: z
          .string()
          .nullable()
          .describe(
            "One short clarifying note when inferred or mixed; null when purely direct.",
          ),
      }),
    )
    .describe(
      "5–10 rows covering the letter's main substantive claims: phenotype/evidence, criterion mappings, denial rebuttals, and medical-necessity justification. Use the case analysis supportType labels; do not mark something direct if the analysis marked that evidence inferred.",
    ),
});

function checkMissingSections(letterMarkdown: string): string[] {
  const requiredSections = [
    { label: "Patient/member identifiers", re: /member|MRN|MBR-/i },
    { label: "Denial / PA reference number", re: /reference number|AUTH-/i },
    { label: "Governing policy", re: /policy/i },
    { label: "Criterion-by-criterion analysis", re: /criterion|\(A\)|\(B\)/i },
    { label: "Rebuttal of denial rationale", re: /rebut|disagree|respectfully/i },
    { label: "Requested action", re: /request|overturn|authorize/i },
    { label: "Signature block", re: /Sincerely|MD|signature/i },
  ];
  return requiredSections
    .filter((s) => !s.re.test(letterMarkdown))
    .map((s) => s.label);
}

const SUPPORT_SUMMARY_INSTRUCTIONS = `Also return supportSummary: a table of the letter's main claims, marking each as directlySupported and/or inferred. Ground this in the case analysis evidence supportType fields ('direct' vs 'inferred') — quoted chart facts are direct; mapping those facts onto policy criteria, arguing that prior testing was 'sufficient', or interpreting management impact for the payer is inferred. Identifiers in the header (name, member ID, PA number) are directlySupported.`;

export async function generateAppealLetter(
  analysis: CaseAnalysis,
  options?: { revisionInstruction?: string; previousLetter?: string },
): Promise<AppealLetter> {
  const denial = getDenialInfo();
  const header = buildHeader();
  const footer = buildFooter();

  const prompt = options?.revisionInstruction
    ? `You previously drafted this appeal letter body:

${options.previousLetter ?? ""}

The user asked for this revision: "${options.revisionInstruction}"

Revise the body accordingly. Keep every citation grounded in the case analysis below — do not invent new evidence. Return the full revised body, a one-sentence changeSummary of what you changed, and an updated supportSummary for the revised letter.

${SUPPORT_SUMMARY_INSTRUCTIONS}

## Case analysis
${JSON.stringify(analysis, null, 2)}

## Denial
${JSON.stringify(denial, null, 2)}`
    : `Draft the narrative body of a payer appeal letter using ONLY the case analysis and denial information below. For each criterion, state its status and cite the evidence quotes given (verbatim or lightly paraphrased) — do not invent evidence beyond what's listed. Address every rebuttal point given. Do not overstate criteria marked "unclear".

${SUPPORT_SUMMARY_INSTRUCTIONS}

## Letter header (already finalized, for context only — do not repeat it)
${header}

## Case analysis (source of truth for criteria/evidence/open questions/rebuttals)
${JSON.stringify(analysis, null, 2)}

## Denial
${JSON.stringify(denial, null, 2)}`;

  const { output } = await generateText({
    model: openai(MODEL),
    output: Output.object({ schema: bodySchema }),
    prompt,
    providerOptions: OPENAI_PROVIDER_OPTIONS,
  });

  const letterMarkdown = [header, output.bodyMarkdown, footer].join("\n\n");

  return {
    letterMarkdown,
    bodyMarkdown: output.bodyMarkdown,
    missingSections: checkMissingSections(letterMarkdown),
    wordCount: letterMarkdown.trim().split(/\s+/).length,
    changeSummary: output.changeSummary,
    supportSummary: output.supportSummary,
    generatedAt: new Date().toISOString(),
  };
}
