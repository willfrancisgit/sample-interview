import { generateText, Output } from "ai";
import { wordOverlapRatio } from "./citations";
import { MODEL, OPENAI_PROVIDER_OPTIONS, openai } from "./openai";
import { policyCriteriaExtractionSchema, type PolicyCriterion } from "./schema";

/**
 * AI-based fallback for policies the deterministic markdown parser can't handle — different
 * payer, different test, different formatting entirely. Unlike the markdown parser, this makes
 * no assumption about heading text, bullet style, or even that the policy uses markdown at all;
 * it just reads the prose and identifies the discrete medical-necessity criteria.
 *
 * Each returned criterion's text is checked with the same word-overlap heuristic used for
 * evidence citations, so an extraction that doesn't actually correspond to real policy text
 * gets caught rather than silently trusted.
 */
export async function extractPolicyCriteriaWithAI(
  policyText: string,
): Promise<PolicyCriterion[]> {
  const { output } = await generateText({
    model: openai(MODEL),
    output: Output.object({ schema: policyCriteriaExtractionSchema }),
    prompt: `Read this payer medical policy and identify every discrete medical-necessity criterion that must be satisfied for the ordered test/service to be covered — the kind of list usually introduced by language like "is proven and medically necessary when all/any of the following are met." Do not include unrelated sections (definitions, applicable codes, documentation requirements, other tests/indications this policy also covers). Give each criterion a short stable id (a letter or number) and condense its full text, folding any nested sub-conditions into that same text rather than omitting them.

## Policy
${policyText}`,
    providerOptions: OPENAI_PROVIDER_OPTIONS,
  });

  if (output.criteria.length < 2) {
    throw new Error(
      "The model couldn't identify a medical-necessity criteria list in this policy.",
    );
  }

  const verifiedCount = output.criteria.filter(
    (c) => wordOverlapRatio(c.text, policyText) >= 0.3,
  ).length;
  if (verifiedCount < output.criteria.length / 2) {
    throw new Error(
      "The extracted criteria don't check out against the source policy text closely enough to trust — try again or use markdown parsing.",
    );
  }

  return output.criteria;
}
