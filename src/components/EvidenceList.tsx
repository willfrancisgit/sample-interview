"use client";

import { useState } from "react";
import type { EvidenceRef } from "@/lib/schema";
import { DocumentContextViewer } from "./DocumentContextViewer";

function evidenceKey(e: EvidenceRef): string {
  return `${e.sourceDocument}|${e.sourceField}|${e.quote}`;
}

export function EvidenceList({ evidence }: { evidence: EvidenceRef[] }) {
  const [openKey, setOpenKey] = useState<string | null>(null);

  if (evidence.length === 0) return null;
  return (
    <ul className="mt-2 space-y-1.5">
      {evidence.map((e, idx) => {
        const key = evidenceKey(e);
        const isOpen = openKey === key;
        return (
          <li key={idx} className="flex items-start gap-3">
            <div className="flex-1 min-w-0 text-xs bg-neutral-50 border border-neutral-200 rounded-lg px-2.5 py-1.5">
              <div className="flex items-center gap-1.5 text-neutral-400 font-mono flex-wrap">
                {e.sourceDocument}/{e.sourceField}
                <span className="text-neutral-400 font-sans not-italic">· {e.supportType}</span>
                {e.verified ? (
                  <span
                    className="text-emerald-600 font-sans"
                    title="Citation verified against source document"
                  >
                    ✓ verified
                  </span>
                ) : (
                  <span
                    className="text-amber-600 font-sans"
                    title="Could not automatically verify this citation"
                  >
                    ⚠ unverified
                  </span>
                )}
                <button
                  type="button"
                  aria-expanded={isOpen}
                  onClick={() => setOpenKey(isOpen ? null : key)}
                  className="ml-auto text-indigo-600 hover:text-indigo-800 font-sans font-medium"
                >
                  {isOpen ? "Hide context ←" : "View in context →"}
                </button>
              </div>
              <div className="text-neutral-700 mt-0.5">&ldquo;{e.quote}&rdquo;</div>
            </div>
            {isOpen && (
              <DocumentContextViewer
                key={key}
                evidence={e}
                onClose={() => setOpenKey(null)}
              />
            )}
          </li>
        );
      })}
    </ul>
  );
}
