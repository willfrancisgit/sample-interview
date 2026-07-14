import { tool } from "ai";
import { z } from "zod";
import { generateAppealLetter, type AppealLetter } from "./letter";
import type { CaseAnalysis } from "./schema";

/**
 * Letter draft/revise tools for the Step 2 chat. Built per-request because they need the
 * current analysis and letter the client sends with each message (no server-side store).
 */
export function createLetterTools(
  analysis: CaseAnalysis | null,
  letter: AppealLetter | null,
) {
  const draftAppealLetter = tool({
    description:
      "Draft a new appeal letter from the completed case analysis. Call only after recordCaseAnalysis has succeeded. Returns the full letter Markdown. Do not invent evidence beyond the analysis.",
    inputSchema: z.object({}),
    execute: async () => {
      if (!analysis) {
        throw new Error("No case analysis available yet — run recordCaseAnalysis first.");
      }
      return generateAppealLetter(analysis);
    },
  });

  const reviseLetter = tool({
    description:
      "Revise the current appeal letter draft per the user's instruction. Returns the full revised letter. Only call when the user asks to change, improve, or revise the letter — and only after a draft already exists.",
    inputSchema: z.object({
      instruction: z.string().describe("What to change about the letter, in the user's words."),
    }),
    execute: async ({ instruction }) => {
      if (!analysis) {
        throw new Error("No case analysis available yet — run recordCaseAnalysis first.");
      }
      if (!letter) {
        throw new Error("No appeal letter draft yet — call draftAppealLetter first.");
      }
      return generateAppealLetter(analysis, {
        revisionInstruction: instruction,
        previousLetter: letter.bodyMarkdown,
      });
    },
  });

  return { draftAppealLetter, reviseLetter };
}
