"use client";

import { useEffect, useRef, useState } from "react";
import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport } from "ai";
import type { AppealLetter } from "@/lib/letter";
import type { CaseAnalysis, CriteriaMode } from "@/lib/schema";
import { AppealLetterView } from "./AppealLetterView";
import { CaseAnalysisView, CRITERIA_MODE_LABELS } from "./CaseAnalysisView";
import { ChatMarkdown } from "./ChatMarkdown";

interface GenericToolPart {
  type: string;
  toolCallId: string;
  state?: "input-streaming" | "input-available" | "output-available" | "output-error";
  input?: unknown;
  output?: unknown;
  errorText?: string;
}

function toolLine(part: GenericToolPart): string {
  const done = part.state === "output-available";
  switch (part.type) {
    case "tool-listDocuments":
      return done ? "Listed case packet documents" : "Listing case packet documents…";
    case "tool-readDocument": {
      const documentId = (part.input as { documentId?: string } | undefined)?.documentId;
      const label = documentId ?? "document";
      return done ? `Read ${label}` : `Reading ${label}…`;
    }
    case "tool-getPolicyCriteria":
      return done ? "Extracted policy criteria" : "Extracting policy criteria…";
    case "tool-identifyDenialReason":
      return done ? "Identified denial reason" : "Identifying denial reason…";
    case "tool-recordCaseAnalysis":
      return done ? "Recorded case analysis" : "Recording case analysis…";
    case "tool-draftAppealLetter":
      return done ? "Drafted appeal letter" : "Drafting appeal letter…";
    case "tool-reviseLetter":
      return done ? "Revised appeal letter" : "Revising appeal letter…";
    default:
      return part.type.replace(/^tool-/, "");
  }
}

export function CaseAnalysisChat({
  criteriaMode,
  onCriteriaModeChange,
  analysis,
  letter,
  onAnalysisComplete,
  onLetterComplete,
}: {
  criteriaMode: CriteriaMode;
  onCriteriaModeChange: (mode: CriteriaMode) => void;
  analysis: CaseAnalysis | null;
  letter: AppealLetter | null;
  onAnalysisComplete: (analysis: CaseAnalysis) => void;
  onLetterComplete: (letter: AppealLetter) => void;
}) {
  const analysisRef = useRef(analysis);
  const letterRef = useRef(letter);
  const criteriaModeRef = useRef(criteriaMode);
  useEffect(() => {
    analysisRef.current = analysis;
    letterRef.current = letter;
    criteriaModeRef.current = criteriaMode;
  }, [analysis, letter, criteriaMode]);

  /* eslint-disable react-hooks/refs -- prepareSendMessagesRequest is stored by
     DefaultChatTransport and only invoked later, when a message is actually sent — never
     synchronously during this construction — so reading the refs here is safe. */
  const [transport] = useState(
    () =>
      new DefaultChatTransport({
        api: "/api/analysis-chat",
        prepareSendMessagesRequest: ({ messages }) => ({
          body: {
            messages,
            criteriaMode: criteriaModeRef.current,
            analysis: analysisRef.current,
            letter: letterRef.current,
          },
        }),
      }),
  );
  /* eslint-enable react-hooks/refs */

  const { messages, sendMessage, status, error } = useChat({ transport });
  const handledToolCallIds = useRef(new Set<string>());

  useEffect(() => {
    for (const message of messages) {
      for (const part of message.parts as GenericToolPart[]) {
        if (
          part.state === "output-available" &&
          !handledToolCallIds.current.has(part.toolCallId)
        ) {
          if (part.type === "tool-recordCaseAnalysis") {
            handledToolCallIds.current.add(part.toolCallId);
            onAnalysisComplete(part.output as CaseAnalysis);
          } else if (
            part.type === "tool-draftAppealLetter" ||
            part.type === "tool-reviseLetter"
          ) {
            handledToolCallIds.current.add(part.toolCallId);
            onLetterComplete(part.output as AppealLetter);
          }
        }
      }
    }
  }, [messages, onAnalysisComplete, onLetterComplete]);

  const [input, setInput] = useState("");
  const isBusy = status === "submitted" || status === "streaming";
  const locked = messages.length > 0 || analysis !== null;
  const analysisReady = analysis !== null;
  const isEmpty = messages.length === 0 && !isBusy;

  function submit(text: string) {
    if (!text.trim() || isBusy) return;
    sendMessage({ text });
    setInput("");
  }

  return (
    <div className="flex flex-1 min-h-0 flex-col">
      <header className="border-b border-neutral-200 px-4 py-2.5 flex items-center justify-between">
        <div>
          <h2 className="text-sm font-semibold text-neutral-800">Appeal Letter Assistant</h2>
          <p className="text-xs text-neutral-500">
            Analyze the case, then draft or revise the appeal letter in this chat.
          </p>
        </div>
        <div className="flex items-center gap-2 text-xs">
          <span className="text-neutral-500">Policy criteria:</span>
          <div
            className="inline-flex rounded-lg border border-neutral-300 overflow-hidden"
            role="group"
            aria-label="Policy criteria extraction mode"
          >
            {(["markdown", "ai"] as const).map((m) => (
              <button
                key={m}
                type="button"
                disabled={locked}
                aria-pressed={criteriaMode === m}
                onClick={() => onCriteriaModeChange(m)}
                className={`px-2 py-1 font-medium transition-colors disabled:opacity-40 ${
                  criteriaMode === m
                    ? "bg-indigo-600 text-white"
                    : "bg-white text-neutral-600 hover:bg-neutral-50"
                }`}
              >
                {CRITERIA_MODE_LABELS[m]}
              </button>
            ))}
          </div>
        </div>
      </header>

      <div className="flex-1 min-h-0 overflow-y-auto px-4 py-4 space-y-4">
        {isEmpty && (
          <div className="flex flex-col items-center justify-center h-full text-center">
            <div className="text-neutral-400 text-sm mb-4">
              Ready to analyze the case packet against the policy criteria.
            </div>
            <button
              type="button"
              onClick={() => submit("Analyze this case against the policy's medical-necessity criteria.")}
              className="bg-indigo-600 text-white text-sm font-medium rounded-lg px-4 py-2 hover:bg-indigo-700 transition-colors"
            >
              Start Analysis
            </button>
          </div>
        )}

        {messages.map((message) => (
          <div key={message.id} className="max-w-5xl">
            <div className="text-[11px] font-medium text-neutral-400 mb-1">
              {message.role === "user" ? "You" : "Assistant"}
            </div>
            <div className="space-y-2">
              {(message.parts as GenericToolPart[]).map((part, i) => {
                if (part.type === "text") {
                  const text = (part as unknown as { text: string }).text;
                  if (!text.trim()) return null;
                  return <ChatMarkdown key={i} text={text} className="text-neutral-800" />;
                }
                if (part.type === "step-start") return null;
                if (!part.type.startsWith("tool-")) return null;

                if (part.type === "tool-recordCaseAnalysis" && part.state === "output-available") {
                  return (
                    <div
                      key={i}
                      className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-3"
                    >
                      <div className="text-xs font-medium text-emerald-800 mb-2">
                        ✓ Case analysis recorded
                      </div>
                      <CaseAnalysisView analysis={part.output as CaseAnalysis} />
                    </div>
                  );
                }
                if (
                  (part.type === "tool-draftAppealLetter" || part.type === "tool-reviseLetter") &&
                  part.state === "output-available"
                ) {
                  return (
                    <div
                      key={i}
                      className="rounded-xl border border-indigo-200 bg-indigo-50/40 p-3"
                    >
                      <div className="text-xs font-medium text-indigo-800 mb-2">
                        {part.type === "tool-reviseLetter"
                          ? "✓ Appeal letter revised"
                          : "✓ Appeal letter drafted"}
                      </div>
                      <AppealLetterView letter={part.output as AppealLetter} />
                    </div>
                  );
                }
                if (part.state === "output-error") {
                  return (
                    <div key={i} className="text-xs text-red-600">
                      ⚠ {toolLine(part)} failed: {part.errorText}
                    </div>
                  );
                }
                const done = part.state === "output-available";
                return (
                  <div key={i} className="flex items-center gap-1.5 text-xs text-neutral-600">
                    <span
                      className={`inline-block h-1.5 w-1.5 rounded-full ${done ? "bg-emerald-500" : "bg-neutral-300 animate-pulse"}`}
                    />
                    {toolLine(part)}
                  </div>
                );
              })}
            </div>
          </div>
        ))}

        {isBusy && <div className="text-xs text-neutral-400 italic">Thinking…</div>}
        {error && (
          <div className="text-xs text-red-600 border border-red-200 bg-red-50 rounded px-3 py-2">
            Something went wrong: {error.message}
          </div>
        )}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          submit(input);
        }}
        className="border-t border-neutral-200 p-3 flex gap-2"
      >
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          disabled={isBusy}
          aria-label="Chat message"
          placeholder={
            analysisReady
              ? "Ask about the case, draft the letter, or request a revision…"
              : "Ask about the case, or tell it to redo/refocus the analysis…"
          }
          className="flex-1 border border-neutral-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-neutral-400"
        />
        <button
          type="submit"
          disabled={isBusy || !input.trim()}
          className="bg-neutral-800 text-white text-sm rounded-lg px-4 py-2 disabled:opacity-40"
        >
          Send
        </button>
      </form>
    </div>
  );
}
