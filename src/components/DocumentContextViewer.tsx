"use client";

import { useEffect, useRef, useState, type RefObject } from "react";
import type { EvidenceRef } from "@/lib/schema";
import { JsonTree } from "./JsonTree";

interface DocumentData {
  documentId: string;
  type: string;
  content: string;
  json: unknown | null;
}

function scrollIntoPanel(
  el: HTMLElement,
  scrollParent: HTMLElement | null | undefined,
) {
  if (!scrollParent) {
    el.scrollIntoView({ behavior: "smooth", block: "center" });
    return;
  }
  const elRect = el.getBoundingClientRect();
  const parentRect = scrollParent.getBoundingClientRect();
  const offset =
    elRect.top - parentRect.top - parentRect.height / 2 + elRect.height / 2;
  scrollParent.scrollTo({
    top: scrollParent.scrollTop + offset,
    behavior: "smooth",
  });
}

function MarkdownViewer({
  content,
  highlightText,
  scrollParentRef,
}: {
  content: string;
  highlightText: string;
  scrollParentRef: RefObject<HTMLDivElement | null>;
}) {
  const highlightRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    if (!highlightRef.current) return;
    const el = highlightRef.current;
    const id = requestAnimationFrame(() => {
      scrollIntoPanel(el, scrollParentRef.current);
    });
    return () => cancelAnimationFrame(id);
  }, [highlightText, scrollParentRef]);

  const idx = content.toLowerCase().indexOf(highlightText.toLowerCase());
  if (idx === -1) {
    return (
      <pre className="whitespace-pre-wrap text-xs font-mono text-neutral-700 leading-relaxed">
        {content}
      </pre>
    );
  }

  const before = content.slice(0, idx);
  const match = content.slice(idx, idx + highlightText.length);
  const after = content.slice(idx + highlightText.length);

  return (
    <pre className="whitespace-pre-wrap text-xs font-mono text-neutral-700 leading-relaxed">
      {before}
      <span ref={highlightRef} className="bg-amber-200 text-amber-900 rounded px-0.5">
        {match}
      </span>
      {after}
    </pre>
  );
}

export function DocumentContextViewer({
  evidence,
  onClose,
}: {
  evidence: EvidenceRef;
  onClose: () => void;
}) {
  const [error, setError] = useState<string | null>(null);
  const [docData, setDocData] = useState<DocumentData | null>(null);
  const scrollParentRef = useRef<HTMLDivElement>(null);
  const loading = !docData && !error;

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/case-packet/document?documentId=${evidence.sourceDocument}`)
      .then((res) => {
        if (!res.ok) throw new Error(`Failed to fetch document: ${res.status}`);
        return res.json();
      })
      .then((data: DocumentData) => {
        if (!cancelled) setDocData(data);
      })
      .catch((err: Error) => {
        if (!cancelled) setError(err.message);
      });
    return () => {
      cancelled = true;
    };
  }, [evidence.sourceDocument]);

  return (
    <div className="w-80 shrink-0 flex flex-col rounded-xl border border-neutral-300 bg-white shadow-lg overflow-hidden self-start max-h-[28rem]">
      <header className="border-b border-neutral-200 px-3 py-2 flex items-center justify-between bg-neutral-50 shrink-0">
        <div className="min-w-0">
          <h2 className="text-xs font-semibold text-neutral-800 truncate">
            {docData?.type ?? evidence.sourceDocument}
          </h2>
          <p className="text-[10px] text-neutral-500 font-mono truncate">{evidence.sourceField}</p>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="text-neutral-400 hover:text-neutral-600 text-base leading-none ml-2 shrink-0"
          aria-label="Close"
        >
          ×
        </button>
      </header>

      <div className="px-2.5 py-1.5 bg-amber-50 border-b border-amber-200 shrink-0">
        <div className="text-[10px] text-amber-800 line-clamp-2">
          <span className="font-medium">Quote:</span> &ldquo;{evidence.quote}&rdquo;
        </div>
      </div>

      <div ref={scrollParentRef} className="flex-1 min-h-0 overflow-y-auto p-3">
        {loading && (
          <div className="text-neutral-400 text-xs">Loading document…</div>
        )}
        {error && (
          <div className="text-red-600 text-xs">{error}</div>
        )}
        {docData && (
          docData.json ? (
            <JsonTree
              data={docData.json}
              highlightPath={evidence.sourceField}
              highlightText={evidence.quote}
              scrollParentRef={scrollParentRef}
            />
          ) : (
            <MarkdownViewer
              content={docData.content}
              highlightText={evidence.quote}
              scrollParentRef={scrollParentRef}
            />
          )
        )}
      </div>
    </div>
  );
}
