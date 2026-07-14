"use client";

import { useState } from "react";
import type { AppealLetter } from "@/lib/letter";
import { downloadAppealLetter } from "@/lib/letter-export";
import type { LetterExportFormat } from "@/lib/letter-file";
import { ChatMarkdown } from "./ChatMarkdown";

function Mark({ on, label }: { on: boolean; label: string }) {
  return on ? (
    <span className="text-emerald-700 font-medium" aria-label={label}>
      ✓
    </span>
  ) : (
    <span className="text-neutral-300" aria-label={`Not ${label.toLowerCase()}`}>
      —
    </span>
  );
}

export function AppealLetterView({ letter }: { letter: AppealLetter }) {
  const [exporting, setExporting] = useState<LetterExportFormat | null>(null);

  async function exportAs(format: LetterExportFormat) {
    if (exporting) return;
    setExporting(format);
    try {
      await downloadAppealLetter(letter.letterMarkdown, format);
    } finally {
      setExporting(null);
    }
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between text-xs text-neutral-500">
        <span>{letter.wordCount} words</span>
        {letter.missingSections.length === 0 ? (
          <span className="text-emerald-700">✓ all required sections present</span>
        ) : (
          <span className="text-amber-700">
            ⚠ missing: {letter.missingSections.join(", ")}
          </span>
        )}
      </div>
      {letter.changeSummary && (
        <div className="text-xs text-indigo-700 bg-indigo-50 border border-indigo-200 rounded px-3 py-2">
          Last revision: {letter.changeSummary}
        </div>
      )}
      <article className="rounded-lg border border-neutral-200 bg-white px-4 py-3">
        <ChatMarkdown text={letter.letterMarkdown} />
      </article>
      {letter.supportSummary.length > 0 && (
        <div className="rounded-lg border border-neutral-200 bg-neutral-50 px-3 py-2.5">
          <h3 className="text-xs font-semibold uppercase text-neutral-500 mb-2">
            Source support vs inference
          </h3>
          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="text-left text-neutral-500 border-b border-neutral-200">
                  <th className="py-1.5 pr-3 font-medium">Statement / section</th>
                  <th className="py-1.5 px-2 font-medium whitespace-nowrap">Direct</th>
                  <th className="py-1.5 px-2 font-medium whitespace-nowrap">Inferred</th>
                </tr>
              </thead>
              <tbody>
                {letter.supportSummary.map((row, i) => (
                  <tr key={i} className="border-b border-neutral-100 last:border-0 align-top">
                    <td className="py-1.5 pr-3 text-neutral-800">
                      {row.statement}
                      {row.note && (
                        <div className="text-neutral-500 mt-0.5 italic">{row.note}</div>
                      )}
                    </td>
                    <td className="py-1.5 px-2 text-center">
                      <Mark on={row.directlySupported} label="Direct" />
                    </td>
                    <td className="py-1.5 px-2 text-center">
                      <Mark on={row.inferred} label="Inferred" />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
      <div className="flex items-center gap-2">
        <button
          type="button"
          disabled={!!exporting}
          onClick={() => exportAs("docx")}
          className="text-xs border border-neutral-300 rounded-lg px-3 py-1.5 hover:bg-neutral-50 disabled:opacity-40"
        >
          {exporting === "docx" ? "Exporting…" : "Download DOCX"}
        </button>
        <button
          type="button"
          disabled={!!exporting}
          onClick={() => exportAs("pdf")}
          className="text-xs border border-neutral-300 rounded-lg px-3 py-1.5 hover:bg-neutral-50 disabled:opacity-40"
        >
          {exporting === "pdf" ? "Exporting…" : "Download PDF"}
        </button>
      </div>
    </div>
  );
}
