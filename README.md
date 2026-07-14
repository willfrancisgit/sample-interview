# Appeal Letter Assistant

An assistant that takes a payer medical policy, a lab test requisition, and its attached
clinical document, evaluates whether a denied test meets the policy's medical-necessity
criteria, and drafts a cited, payer-ready appeal letter.

Built for the exercise described in [`EXERCISE.md`](EXERCISE.md). For a function-by-function
walkthrough of how a request actually flows through the system, see
[`ARCHITECTURE.md`](ARCHITECTURE.md).

## Setup

Requirements: Node.js 18+.

```bash
npm install
```

Add your OpenAI API key to `.env.local` (already gitignored):

```
OPENAI_TOKEN=sk-...
```

Run the app:

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

## Architecture

This is deliberately **not** an autonomous agent that re-reads the case packet and re-derives
everything from scratch on every chat turn. The reasoning-heavy work happens **once per step**,
inside a bounded tool-calling chat that produces a reusable structured object; deterministic
code handles everything else — loading, parsing, formatting, and verification.

```
Local case packet (data/, or your uploads)
        │
        ▼
Deterministic loaders + validators             src/lib/data.ts
        │
        ▼
Step 2 — bounded tool-calling chat             src/app/api/analysis-chat, src/lib/analysis-tools.ts
  tools: listDocuments, readDocument,
  getPolicyCriteria, identifyDenialReason,
  recordCaseAnalysis (validates + verifies
  citations, or rejects with an error the
  model must fix and retry)
        │
        ▼
Deterministic citation verification            src/lib/citations.ts
  (resolves each cited field path against
  the real document; flags unverified ones)
        │
        ▼
CaseAnalysis object — held in React state,     src/app/page.tsx
not persisted server-side
        │
        ├──────────────► Rendered inline in the Step 2 chat as it's produced
        │
        ▼
Deterministic header/footer + ONE AI call      src/lib/letter.ts
  for the narrative body, sent by the client
  with each request (grounded only in the
  analysis, not raw documents)
        │
        ▼
AppealLetter object — again just React state
        │
        ▼
Rendered inline in the Step 2 chat — revise / download
```

Step 2 **is** the chatbot — there's no separate summary panel bolted on top of it. An empty
transcript shows a **Start Analysis** button; once started it calls real tools (visible inline —
"Reading policy…", "Extracting policy criteria…", "Identifying denial reason…"), renders the
recorded analysis as a rich card inside its own chat bubble once done, and stays open afterward
so you can ask questions, draft the appeal letter, or request revisions — all the case data lives
behind tool calls, not pre-loaded into the page. Each individual message is a bounded run (capped
at 16 steps) that, when producing a fresh analysis, ends in exactly one `recordCaseAnalysis`
call. That tool's `execute` function is where the citation verification and completeness checks
(every criterion assessed, every denial point rebutted) happen — deterministically, not trusted
from the model's text. If the submission is incomplete, `recordCaseAnalysis` throws a specific
error back at the model, which gets a chance to fix it and call it again, rather than silently
accepting bad output.

Letter drafting lives in the same chat via `draftAppealLetter` / `reviseLetter` tools: the
header/footer/identifiers are template-interpolated from the requisition (never AI-generated),
and the model only drafts the narrative body, grounded in the `CaseAnalysis` object the client
sends with each request — not the raw case packet.

Nothing here is cached or persisted server-side — the analysis and letter live in the browser's
React state for the session, and get sent explicitly to whichever API call needs them. See
"What this trades away" in [`ARCHITECTURE.md`](ARCHITECTURE.md) for the consequence of that.

### Case packet handling

The exercise's sample case packet lives in [`data/`](data). The app supports actually
uploading your own copies of the three documents (Step 1) — uploads are validated loosely (the
policy must look roughly like a medical policy; the requisition/clinical document must be JSON
with the expected top-level shape) and stored in `uploaded/` (gitignored), which transparently
overrides the sample files.

### Policy criteria extraction: two modes

Step 2 has a toggle for how the `getPolicyCriteria` tool extracts the policy's criteria:

- **Markdown parsing** (`src/lib/policy-criteria.ts`) — free, instant, deterministic. Scans every
  heading section for one that reads like a criteria list (a phrase like "medically necessary
  when...") and parses whichever such section has the most lettered/numbered top-level bullets.
  Generalized past any single policy's exact heading text, but still fundamentally a markdown-
  structure heuristic — it won't work on a policy with no headings/bullets at all.
- **AI parsing** (`src/lib/policy-criteria-ai.ts`) — a model call that reads the policy prose
  directly and identifies the criteria, with no assumption about formatting. Each extracted
  criterion's text is checked with the same word-overlap heuristic used for evidence citations,
  so a fabricated extraction gets caught rather than trusted. Use this for a policy the markdown
  parser can't handle.

## UI flow

1. **Upload** — attach or confirm the three case packet documents.
2. **Analysis** — chat with the assistant as it works: watch its tool calls, review the criteria
   coverage table (status + cited evidence + a ✓/⚠ verified flag per citation), the payer's
   denial broken into itemized points, the rebuttal mapped to each point, and any missing-
   documentation notes — then draft or revise the appeal letter in the same chat and download
   it as DOCX or PDF.

## Demo flow

1. Open the app; Step 1 shows the three sample documents already attached — click Continue (or
   upload your own copies first).
2. Click **Start Analysis** and watch the Step 2 chat: it reads the case packet, extracts the
   policy criteria, and records its analysis. Review the criteria table and the denial→rebuttal
   mapping, then try asking it something, e.g. "which criterion has the weakest evidence?" or
   "redo this focusing more on criterion C."
3. Ask in chat to draft the appeal letter. Review the letter card inline.
4. Ask for a revision, e.g. "strengthen the rebuttal for point 2."
5. Click **Download DOCX** or **Download PDF** on the letter card.

## Known limitations

- This OpenAI org has Zero Data Retention enabled, so every `streamText`/`generateText` call
  sets `providerOptions: { openai: { store: false } }`. Without it, the AI SDK's Responses API
  provider optimizes multi-turn requests by referencing a previous turn's server-stored item id
  instead of resending its content — which fails with "Item ... not found" the moment a later
  message in the same chat references anything from an earlier turn, since OpenAI never actually
  stored it. If you fork this against a non-ZDR org, `store: false` is still safe (just slightly
  more tokens per request) — no need to remove it.
- The markdown criteria parser is still a best-effort heuristic — it can pick the wrong section
  on an oddly-structured policy, or find nothing at all. Switch to AI parsing when that happens.
- Citation verification is a deterministic word-overlap heuristic against the resolved
  document field, not a proof of correctness — it catches fabricated paths and wildly
  unrelated quotes, not subtle misreadings.
- Nothing is persisted server-side — reloading the page mid-session loses the current analysis
  and letter (Step 2 starts fresh). This is a single-user local dev tool, not a multi-session app.
- No auth and no actual submission to a payer.
