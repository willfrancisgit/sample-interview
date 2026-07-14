import { loadClinicalDocument, loadPolicyText, loadRequisition } from "./data";
import type { EvidenceRef } from "./schema";

/** Resolves a dot-path one segment at a time, returning every value along the way
 * (root first, leaf last) so callers can fall back to a parent/ancestor object. */
function resolveChain(obj: unknown, dotPath: string): unknown[] {
  const chain: unknown[] = [obj];
  let current: unknown = obj;
  for (const key of dotPath.split(".")) {
    if (current === null || current === undefined) break;
    current = (current as Record<string, unknown>)[key];
    chain.push(current);
  }
  return chain;
}

/** The model sometimes forgets the "sections." prefix on clinicalDocument paths. */
function resolveWithFallback(obj: unknown, dotPath: string): unknown[] {
  const chain = resolveChain(obj, dotPath);
  if (chain[chain.length - 1] !== undefined || dotPath.startsWith("sections.")) {
    return chain;
  }
  const withPrefix = resolveChain(obj, `sections.${dotPath}`);
  return withPrefix[withPrefix.length - 1] !== undefined ? withPrefix : chain;
}

function normalize(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ").trim();
}

export function wordOverlapRatio(quote: string, source: string): number {
  const quoteWords = normalize(quote)
    .split(" ")
    .filter((w) => w.length > 3);
  if (quoteWords.length === 0) return 0;
  const sourceNorm = ` ${normalize(source)} `;
  const hits = quoteWords.filter((w) => sourceNorm.includes(` ${w} `)).length;
  return hits / quoteWords.length;
}

function asText(value: unknown): string {
  return typeof value === "string" ? value : JSON.stringify(value);
}

/**
 * Deterministically checks whether a model-cited evidence quote plausibly exists in the
 * named source document/field, rather than trusting the citation blindly.
 *
 * The leaf field must clear the overlap threshold on its own, OR show partial overlap that
 * clears it once its immediate parent object is included — this tolerates a quote that spans
 * two sibling fields of the same record (e.g. a workup entry's "test" and "result") without
 * also passing wildly wrong or fabricated citations, which show zero overlap even at the
 * parent level.
 */
export function verifyEvidence(
  ref: Omit<EvidenceRef, "verified">,
): EvidenceRef {
  try {
    if (ref.sourceDocument === "policy") {
      const policyText = loadPolicyText();
      return { ...ref, verified: wordOverlapRatio(ref.quote, policyText) >= 0.5 };
    }

    const doc =
      ref.sourceDocument === "requisition"
        ? (loadRequisition() as unknown as Record<string, unknown>)
        : (loadClinicalDocument() as Record<string, unknown>);

    const chain = resolveWithFallback(doc, ref.sourceField);
    const leaf = chain[chain.length - 1];
    if (leaf === undefined) {
      return { ...ref, verified: false };
    }

    const leafRatio = wordOverlapRatio(ref.quote, asText(leaf));
    if (leafRatio >= 0.5) {
      return { ...ref, verified: true };
    }

    const parent = chain.length >= 2 ? chain[chain.length - 2] : undefined;
    if (leafRatio > 0 && parent !== undefined && parent !== doc) {
      const parentRatio = wordOverlapRatio(ref.quote, asText(parent));
      if (parentRatio >= 0.5) {
        return { ...ref, verified: true };
      }
    }

    return { ...ref, verified: false };
  } catch {
    return { ...ref, verified: false };
  }
}
