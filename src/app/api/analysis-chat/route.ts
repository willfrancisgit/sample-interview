import {
  convertToModelMessages,
  createUIMessageStreamResponse,
  isStepCount,
  streamText,
  toUIMessageStream,
  type UIMessage,
} from "ai";
import { createAnalysisTools } from "@/lib/analysis-tools";
import { createLetterTools } from "@/lib/letter-tools";
import type { AppealLetter } from "@/lib/letter";
import { MODEL, OPENAI_PROVIDER_OPTIONS, openai } from "@/lib/openai";
import { CRITERIA_MODES, type CaseAnalysis, type CriteriaMode } from "@/lib/schema";

export const maxDuration = 60;

function isCriteriaMode(value: unknown): value is CriteriaMode {
  return typeof value === "string" && (CRITERIA_MODES as readonly string[]).includes(value);
}

const SYSTEM_PROMPT = `You are the Appeal Letter Assistant, helping evaluate a prior-authorization denial for genetic testing against the payer's medical-necessity policy, then drafting and revising an appeal letter — all in an ongoing chat with the user.

You have tools to read the case packet, extract the policy's criteria, look up the payer's denial, record your finished analysis, draft an appeal letter, and revise that letter. Use them as you see fit — their descriptions explain what each does. Don't guess at anything you can look up, and don't re-call a tool for information you already have in this conversation unless the user asks you to redo or refresh.

Hold your assessment itself to a high bar:
- For each criterion, decide met / not-met / unclear based on the clinical document's actual findings. Mark "unclear" rather than overstating support when the documentation doesn't clearly speak to a criterion, and say what's missing.
- Cite evidence with the exact dot-path within the source document's JSON (e.g. "sections.physicalExam.dysmorphology" for the clinical document — note the required "sections." prefix — or "indication.icd10Codes" for the requisition). Never merge text from two different fields into one quote; use separate evidence entries instead.
- Judge supportType ("direct" vs "inferred") per citation, not once for the whole criterion.
- Give every point in the payer's denial its own cited rebuttal, grounded in your criteria assessments.
- When recordCaseAnalysis reports a problem, fix exactly what it names and call it again — don't call it repeatedly once it succeeds, and don't repeat the full analysis back as chat text afterward since it's already shown to the user.

Letter drafting:
- Only call draftAppealLetter after recordCaseAnalysis has succeeded for this case.
- Only call reviseLetter when the user asks to change an existing draft (and a draft already exists).
- Do not invent clinical facts beyond the verified analysis; the letter tools ground the narrative in that analysis.
- After draftAppealLetter or reviseLetter succeeds, don't paste the full letter or its support-summary table back as chat text — both are already shown to the user. The user downloads the letter themselves via the UI button — you have no download tool.`;

export async function POST(req: Request) {
  const body = await req.json();
  const messages: UIMessage[] = body.messages;
  const criteriaMode: CriteriaMode = isCriteriaMode(body.criteriaMode)
    ? body.criteriaMode
    : "markdown";
  const analysis: CaseAnalysis | null = body.analysis ?? null;
  const letter: AppealLetter | null = body.letter ?? null;

  const tools = {
    ...createAnalysisTools(criteriaMode),
    ...createLetterTools(analysis, letter),
  };

  const result = streamText({
    model: openai(MODEL),
    system: SYSTEM_PROMPT,
    messages: await convertToModelMessages(messages),
    tools,
    stopWhen: isStepCount(16),
    // Zero Data Retention: store:false avoids Responses API item_reference failures. See README.
    providerOptions: OPENAI_PROVIDER_OPTIONS,
  });

  return createUIMessageStreamResponse({
    stream: toUIMessageStream({
      stream: result.stream,
      onError: (error) => (error instanceof Error ? error.message : "Unknown error."),
    }),
  });
}
