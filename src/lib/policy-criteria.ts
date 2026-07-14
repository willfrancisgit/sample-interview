import type { PolicyCriterion } from "./schema";

interface HeadingSection {
  heading: string;
  body: string[];
}

/** Any markdown heading (any level) becomes a section boundary — we don't assume a fixed depth. */
function splitByHeadings(lines: string[]): HeadingSection[] {
  const headingRe = /^#{1,6}\s+.+/;
  const indices: number[] = [];
  lines.forEach((line, i) => {
    if (headingRe.test(line.trim())) indices.push(i);
  });
  if (indices.length === 0) return [];

  return indices.map((start, k) => {
    const end = k + 1 < indices.length ? indices[k + 1] : lines.length;
    return { heading: lines[start].trim(), body: lines.slice(start + 1, end) };
  });
}

/** Broad, phrasing-agnostic signal that a section states medical-necessity criteria. */
const CRITERIA_PHRASE_RE =
  /(medically necessary when|meets?\s+(all|any|one or more)\s+of the following|following criteria (are|is) met|must meet (all|the) following criteria|criteria (must|shall|are) (be )?met)/i;

// Requires an actual delimiter around the id — a bare leading word must never be mistaken
// for an id (that would misread plain prose bullets like "- The patient meets..." as id "The").
const idParenRe = /^-\s*(?:\*\*)?\(([A-Za-z0-9]{1,3})\)(?:\*\*)?\s*(.+)$/;
const idDotBulletRe = /^-\s*(?:\*\*)?([A-Za-z0-9]{1,3})[.):](?:\*\*)?\s+(.+)$/;
const numberedRe = /^(\d+)[.)]\s+(.+)$/;
const plainDashRe = /^-\s+(.+)$/;
const nestedBulletRe = /^[-*]\s+(.+)$/;

function isIdBulletLine(trimmed: string): boolean {
  return idParenRe.test(trimmed) || idDotBulletRe.test(trimmed) || numberedRe.test(trimmed);
}

/**
 * Extracts top-level criteria from one heading section's body. Only one level of bullets is
 * modeled: nested/indented sub-bullets (e.g. a phenotype option list under one criterion) and
 * wrapped continuation lines are folded into the parent criterion's text as prose, rather than
 * modeled as structured option groups — that nested shape varies too much across real policies
 * to force into one schema.
 */
function extractCriteriaFromSection(body: string[]): PolicyCriterion[] {
  const criteria: PolicyCriterion[] = [];
  let current: PolicyCriterion | null = null;
  let autoIndex = 0;

  const hasAnyIdBullet = body.some(
    (line) => !/^\s/.test(line) && isIdBulletLine(line.trim()),
  );

  for (const rawLine of body) {
    if (rawLine.trim() === "") continue;
    const indented = /^\s{2,}/.test(rawLine);
    const trimmed = rawLine.trim();

    if (!indented) {
      const parenMatch = trimmed.match(idParenRe);
      const dotMatch = !parenMatch ? trimmed.match(idDotBulletRe) : null;
      const numMatch = !parenMatch && !dotMatch ? trimmed.match(numberedRe) : null;
      const match = parenMatch ?? dotMatch ?? numMatch;
      if (match) {
        current = { id: match[1], text: match[2] };
        criteria.push(current);
        continue;
      }
      if (!hasAnyIdBullet) {
        const plainMatch = trimmed.match(plainDashRe);
        if (plainMatch) {
          autoIndex += 1;
          current = { id: String(autoIndex), text: plainMatch[1] };
          criteria.push(current);
          continue;
        }
      }
    }

    if (current) {
      const nestedMatch = trimmed.match(nestedBulletRe);
      const toAppend = nestedMatch ? nestedMatch[1] : trimmed;
      current.text = `${current.text} ${toAppend}`.trim();
    }
  }

  return criteria.map((c) => ({ ...c, text: c.text.replace(/\*\*/g, "").trim() }));
}

/**
 * Best-effort deterministic extraction of a policy's medical-necessity criteria from markdown.
 * Scans every heading section for one that reads like a criteria list (phrase match) and picks
 * whichever such section yields the most top-level criteria. This generalizes past any single
 * policy's exact heading text or bullet style, but it's still fundamentally a markdown-structure
 * heuristic — a policy with no headings/bullets at all, or oddly-formatted lists, may fail here.
 * Use the AI-based extraction path (`policy-criteria-ai.ts`) for those.
 */
export function parsePolicyCriteria(policyMarkdown: string): { criteria: PolicyCriterion[] } {
  const lines = policyMarkdown.replace(/\r\n/g, "\n").split("\n");
  const sections = splitByHeadings(lines);
  const candidates = sections.length > 0 ? sections : [{ heading: "", body: lines }];

  let best: PolicyCriterion[] = [];
  for (const section of candidates) {
    const flattened = section.body.join(" ").replace(/\*\*/g, "").replace(/\s+/g, " ");
    if (!CRITERIA_PHRASE_RE.test(flattened)) continue;
    const criteria = extractCriteriaFromSection(section.body);
    if (criteria.length > best.length) {
      best = criteria;
    }
  }

  if (best.length < 2) {
    throw new Error(
      "Could not find a medical-necessity criteria list in this policy (looking for a heading section phrased like 'medically necessary when ...' with multiple lettered or numbered criteria). Try AI-based parsing instead.",
    );
  }

  return { criteria: best };
}
