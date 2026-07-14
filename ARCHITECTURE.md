# Architecture & Data Flow

How the Appeal Letter Assistant is put together — modules, request paths, and where
deterministic code ends and the model begins. For setup and the product pitch, see
[`README.md`](README.md). For the exercise brief, see [`EXERCISE.md`](EXERCISE.md).

---

## Design rule

**Deterministic TypeScript owns loading, parsing, formatting, and verification. The model only
does judgment-heavy reasoning, and each of those jobs is bounded.**

Concretely:

- One tool-calling chat run produces a structured `CaseAnalysis`, then can draft/revise the letter.
- One `generateText` call drafts or revises the letter’s narrative body (via letter tools).
- The same Step 2 chat handles follow-up questions and letter revisions — no dedicated letter page.

If you need to know whether a fact is trustworthy: did it come from a `.ts` path that reads
`fs` / builds a template, or from a model tool call / prompt? The former is correct by
construction; the latter is either checked (citations, completeness) or scoped (letter body
only — never patient/member identifiers).

**No server-side session store.** Analysis and letter live in React state for the browser
session. Any API that needs them receives them in the request body. The only deliberate disk
write is case-packet uploads (`uploaded/`). Letters download to the user's computer via the
browser.

---

## Stack

| Layer | Choice |
| --- | --- |
| App | Next.js 16 (App Router), React 19, TypeScript |
| AI | Vercel AI SDK (`ai`), `@ai-sdk/openai`, `@ai-sdk/react` (`useChat`) |
| Model | `gpt-4.1` via `OPENAI_TOKEN` |
| Schemas | Zod |
| UI | Tailwind CSS 4, `react-markdown`, Geist fonts |

Every model call sets `providerOptions: { openai: { store: false } }` so Zero Data Retention
orgs don’t hit Responses API `item_reference` failures on multi-turn chats.

---

## Layout

```
fde-appeal-letter-assistant/
├── data/                     # Sample case packet (committed)
│   ├── policy.md
│   ├── requisition.json
│   └── clinical-document.json
├── uploaded/                 # User overrides (gitignored)
├── ARCHITECTURE.md           # This file
├── README.md / EXERCISE.md
└── src/
    ├── app/
    │   ├── page.tsx          # 2-step client state machine
    │   ├── layout.tsx
    │   └── api/              # Route handlers below
    ├── components/           # Step UIs + shared presentational pieces
    └── lib/                  # Domain logic, schemas, tools
```

---

## Module map

| File | Kind | Role |
| --- | --- | --- |
| `src/lib/schema.ts` | Types / Zod | `CaseAnalysis`, criteria/evidence/rebuttal schemas, `CriteriaMode`, `DenialInfo` |
| `src/lib/case-packet-types.ts` | Types | Shared `DocumentId` / status shapes (no `fs`) for client + server |
| `src/lib/openai.ts` | Config | Shared OpenAI client, model id, ZDR `store: false` |
| `src/lib/data.ts` | Deterministic | Resolve sample vs upload, validate uploads, `readDocumentContent` / loaders |
| `src/lib/policy-criteria.ts` | Deterministic | Markdown heading/bullet criteria extraction |
| `src/lib/policy-criteria-ai.ts` | AI + verify | Structured criteria extraction; overlap-checked afterward |
| `src/lib/denial.ts` | Deterministic | Denial fields + regex-split `citedPoints` from rationale |
| `src/lib/citations.ts` | Deterministic | Resolve `sourceField`, fuzzy-match quote → set `verified` |
| `src/lib/analysis-tools.ts` | Tools | Five analysis tools; `recordCaseAnalysis` validates + verifies |
| `src/lib/letter-tools.ts` | Tools | `draftAppealLetter` / `reviseLetter` |
| `src/lib/letter-file.ts` | Client helper | Filename + Markdown parse for export |
| `src/lib/letter-export.ts` | Client helper | Build + download DOCX / PDF |
| `src/lib/letter.ts` | Hybrid | Deterministic header/footer; one AI body call; stores `bodyMarkdown` for revisions |
| `src/app/page.tsx` | Client | Step state; holds `analysis` / `letter`; keeps both steps mounted |
| `src/components/Stepper.tsx` | UI | Upload → Analysis |
| `src/components/CasePacketIntake.tsx` | UI | Step 1 upload / revert cards |
| `src/components/CaseAnalysisChat.tsx` | UI | Step 2 chat: analysis + letter draft/revise |
| `src/components/CaseAnalysisView.tsx` | UI | Conclusion, criteria cards, caveats, rebuttal map |
| `src/components/AppealLetterView.tsx` | UI | Letter markdown preview + DOCX/PDF download |
| `src/components/EvidenceList.tsx` | UI | Citation rows, verified badges, “View in context” bubble |
| `src/components/DocumentContextViewer.tsx` | UI | Scrollable document bubble; highlight quote / field |
| `src/components/JsonTree.tsx` | UI | Path-tagged JSON renderer with highlight + scroll-into-view |
| `src/components/ChatMarkdown.tsx` | UI | Shared markdown for assistant text + letter preview |
| `src/components/StatusBadge.tsx` | UI | met / not-met / unclear |

---

## End-to-end flow

```
data/ or uploaded/  ──►  Step 1 CasePacketIntake
                              │
                              ▼
                    Step 2 CaseAnalysisChat
                      POST /api/analysis-chat
                      analysis tools → recordCaseAnalysis
                      letter tools → draftAppealLetter / reviseLetter
                      verifyEvidence on every citation
                              │
                              ▼  CaseAnalysis + AppealLetter in React state
                      Download DOCX / PDF → browser download to user's computer
```

`Home` in `page.tsx` owns `step`, `criteriaMode`, `analysis`, and `letter`. Both step panels
stay mounted (hidden when inactive) so the chat transcript survives Upload ↔ Analysis
navigation. Reloading the page clears analysis/letter; uploads on disk remain.

---

## Step 1 — Case packet

**UI:** `CasePacketIntake`  
**API:** `GET|POST|DELETE /api/case-packet`

1. Mount → `GET /api/case-packet` → `getCasePacketStatus()`.
2. For each of `policy` | `requisition` | `clinicalDocument`, if `uploaded/<file>` exists →
   `source: "uploaded"`, else fall back to `data/<file>` (`source: "sample"`).
3. Upload → multipart `POST` → `saveUploadedDocument(id, content)`:
   - **Policy:** length + language check (`medically necessary` / `criteria`) — criteria
     extraction happens later, so upload validation stays loose.
   - **Requisition / clinical:** valid JSON with `test`+`priorDetermination` or `sections`.
4. Revert → `DELETE ?documentId=` removes the upload; omit id to clear all.

Every later reader (`readDocumentContent`, loaders, citations, document viewer) goes through
`activePath()` in `data.ts`, so uploads override samples everywhere without further wiring.

**On-demand raw fetch for the citation UI:**  
`GET /api/case-packet/document?documentId=` → `{ documentId, type, content, json }`.

---

## Step 2 — Analysis + letter chat

**UI:** `CaseAnalysisChat`  
**API:** `POST /api/analysis-chat`  
**Tools:** `createAnalysisTools(criteriaMode)` + `createLetterTools(analysis, letter)`

This is the only place the model acts as an agent, and each message is still a **single bounded
run** (`stopWhen: isStepCount(16)`). The chat stays open after the first analysis so the user
can ask questions, draft the appeal letter, or request revisions — all in the same transcript.

### Kickoff

There is **no auto-start**. An empty transcript shows a **Start Analysis** button that sends:

> Analyze this case against the policy's medical-necessity criteria.

The criteria-mode toggle (markdown vs AI) locks after the first send.

After analysis succeeds, the user can ask in chat to draft or revise the appeal letter.

### Tool sequence (typical)

| Tool | Execute | Notes |
| --- | --- | --- |
| `listDocuments` | Document metadata from `DOCUMENTS` | Orientation |
| `readDocument` | `readDocumentContent(id)` | Real file I/O; visible as progress lines |
| `getPolicyCriteria` | `parsePolicyCriteria` or `extractPolicyCriteriaWithAI` | Stores criterion ids in a **request-scoped** closure |
| `identifyDenialReason` | `getDenialInfo()` | Stores cited-point count in the same closures |
| `recordCaseAnalysis` | Completeness checks + `verifyEvidence` on every citation | Returns verified `CaseAnalysis` (no disk write) |
| `draftAppealLetter` | `generateAppealLetter(analysis)` | Needs analysis from the request body |
| `reviseLetter` | `generateAppealLetter(analysis, { revision… })` | Needs analysis + current letter `bodyMarkdown` from the body |

The model reads the packet via tools rather than having the full packet pre-stuffed into the
system prompt. Tool progress and finished analysis/letter cards render inline in the transcript.

`CaseAnalysisChat` sends live `criteriaMode` / `analysis` / `letter` on every request (refs read
at send time so the transport isn’t stuck on a stale snapshot).

### What `recordCaseAnalysis` enforces

1. **Prerequisite:** `getPolicyCriteria` and `identifyDenialReason` must have run in *this*
   HTTP request (closures set). Otherwise it throws — the model must fix and retry in the same run.
2. **Completeness:** every criterion id from that extraction must appear in `assessments`;
   `rebuttalPoints.length` must be ≥ the denial’s `citedPoints` count from
   `identifyDenialReason` in this request.
3. **Citations:** every `EvidenceRef` in assessments and rebuttals passes through
   `verifyEvidence()`. The tool returns the object with `verified` flags set.

Because `createAnalysisTools()` is constructed **per request**, closures do not survive across
turns. A later “redo” message must re-call `getPolicyCriteria` / `identifyDenialReason` (or
`recordCaseAnalysis` fails). The system prompt tells the model not to re-fetch information it
already has *unless* the user asks to redo/refresh — when it does redo, tool errors force the
re-calls if it skipped them.

### Bubbling to the page

`CaseAnalysisChat` watches for successful `tool-recordCaseAnalysis`, `tool-draftAppealLetter`,
and `tool-reviseLetter` outputs, calls `onAnalysisComplete` / `onLetterComplete`, and renders
`CaseAnalysisView` / `AppealLetterView` inline. Download is a UI button on the letter card.

### Citation context UI

`EvidenceList` shows each quote with ✓ verified / ⚠ unverified and a **View in context →**
control. Opening it mounts `DocumentContextViewer` as a fixed-height bubble **to the right of
that evidence row** (scroll inside the bubble; close via × or Hide context).

- JSON docs → `JsonTree` with `highlightPath` / `highlightText`, scroll to match.
- Markdown policy → full text with the quote span highlighted and scrolled into view.
- Content comes from `GET /api/case-packet/document`.

---

## Citation verification

`verifyEvidence` in `citations.ts`:

1. **Policy:** `wordOverlapRatio(quote, fullPolicyText) ≥ 0.5`.
2. **JSON:** resolve `sourceField` with `resolveWithFallback` (retry `sections.` prefix if the
   leaf is missing — the model often drops it).
3. Leaf overlap ≥ 0.5 → verified.
4. Else if leaf overlap &gt; 0 and the immediate parent (not the document root) clears ≥ 0.5 →
   verified (quotes that span sibling fields of one record).
5. Else / thrown errors → `verified: false`.

`wordOverlapRatio` is also reused by AI criteria extraction (threshold 0.3, majority of
criteria must clear).

---

## Appeal letter (via Step 2 tools)

**Tools:** `draftAppealLetter` / `reviseLetter` in `letter-tools.ts`  
**Download:** UI buttons via `letter-export.ts` (DOCX + PDF)

### Generation (`generateAppealLetter` in `letter.ts`)

1. **Header / footer** — pure templates from `loadRequisition()` + `getDenialInfo()`
   (`buildHeader` / `buildFooter`). Identifiers and signature never go through the model.
2. **Body** — one `generateText` call. Prompt receives the verified `CaseAnalysis` (not the raw
   packet) and returns narrative markdown only; no new evidence beyond the analysis.
3. Concatenate header + body + footer; `checkMissingSections()` regex-sanity-checks required
   headings. Persist `bodyMarkdown` on the returned `AppealLetter` so revisions revise the body
   only (header/footer stay deterministic).
4. Return `AppealLetter` to the client — no automatic disk write.

Revisions use the same function with `revisionInstruction` + previous `bodyMarkdown`; the
prompt branches to revise-in-place and returns a short `changeSummary`.

**Download** is a UI control on the letter card (**Download DOCX** / **Download PDF**), not a
chat tool.

---

## HTTP surface

```
GET    /api/case-packet              → document status (sample vs uploaded)
POST   /api/case-packet              → validate + write upload
DELETE /api/case-packet              → revert one or all uploads

GET    /api/case-packet/document     → raw content + parsed JSON for context viewer

POST   /api/analysis-chat            → bounded tool chat (analysis + letter tools)
```

---

## Deterministic vs AI boundary (cheat sheet)

| Deterministic | Model |
| --- | --- |
| File load / upload validation | Criterion met / not-met / unclear judgment |
| Markdown criteria parse | Optional AI criteria extraction (then overlap-checked) |
| Denial field load + point split | Evidence selection and reasoning text |
| Citation path resolve + overlap check | Letter narrative body |
| Letter header / footer / section check | Chat Q&A answers |
| Completeness throws inside `recordCaseAnalysis` | Choosing which tools to call within the step cap |

---

## What this trades away

Reload mid-session drops analysis and letter; Step 2 starts empty again (Start Analysis). For a
local single-user exercise that’s intentional: no cache invalidation story, no server session.
If persistence is needed later, prefer client `sessionStorage` / `localStorage` and keep the
server stateless.
