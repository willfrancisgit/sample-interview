"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { CasePacketDocStatus } from "@/lib/case-packet-types";

async function fetchStatus(): Promise<CasePacketDocStatus[]> {
  const res = await fetch("/api/case-packet");
  const data = await res.json();
  return data.documents;
}

function DocSlot({
  doc,
  onUploaded,
  onReverted,
}: {
  doc: CasePacketDocStatus;
  onUploaded: (doc: CasePacketDocStatus) => void;
  onReverted: (doc: CasePacketDocStatus) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);

  const upload = useCallback(
    async (file: File) => {
      setBusy(true);
      setError(null);
      const formData = new FormData();
      formData.append("documentId", doc.id);
      formData.append("file", file);
      try {
        const res = await fetch("/api/case-packet", {
          method: "POST",
          body: formData,
        });
        const data = await res.json();
        if (!res.ok) {
          setError(data.error ?? "Upload failed.");
          return;
        }
        const updated = data.documents.find((d: CasePacketDocStatus) => d.id === doc.id);
        if (updated) onUploaded(updated);
      } catch {
        setError("Upload failed. Please try again.");
      } finally {
        setBusy(false);
      }
    },
    [doc.id, onUploaded],
  );

  const revert = useCallback(async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/case-packet?documentId=${doc.id}`, {
        method: "DELETE",
      });
      const data = await res.json();
      const updated = data.documents.find((d: CasePacketDocStatus) => d.id === doc.id);
      if (updated) onReverted(updated);
    } finally {
      setBusy(false);
    }
  }, [doc.id, onReverted]);

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setDragOver(true);
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragOver(false);
        const file = e.dataTransfer.files?.[0];
        if (file) upload(file);
      }}
      className={`rounded-xl border p-4 transition-colors ${
        dragOver
          ? "border-indigo-400 bg-indigo-50"
          : doc.source === "uploaded"
            ? "border-emerald-200 bg-emerald-50"
            : "border-neutral-200 bg-white"
      }`}
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="text-sm font-medium text-neutral-800">{doc.type}</div>
          <p className="text-xs text-neutral-500 mt-0.5">{doc.description}</p>
        </div>
        {doc.source === "uploaded" ? (
          <span className="shrink-0 inline-flex items-center rounded-full border border-emerald-300 bg-emerald-100 px-2 py-0.5 text-[11px] font-medium text-emerald-800">
            Uploaded
          </span>
        ) : (
          <span className="shrink-0 inline-flex items-center rounded-full border border-neutral-300 bg-neutral-100 px-2 py-0.5 text-[11px] font-medium text-neutral-600">
            Sample file
          </span>
        )}
      </div>

      <div className="mt-3 flex items-center gap-2 text-xs">
        <span className="font-mono text-neutral-500">{doc.file}</span>
        {busy && <span className="text-neutral-400 italic">working…</span>}
      </div>

      {error && (
        <div className="mt-2 text-xs text-red-700 bg-red-50 border border-red-200 rounded px-2 py-1">
          {error}
        </div>
      )}

      <div className="mt-3 flex gap-2">
        <button
          type="button"
          disabled={busy}
          onClick={() => inputRef.current?.click()}
          className="text-xs font-medium border border-neutral-300 rounded-lg px-3 py-1.5 hover:bg-neutral-50 disabled:opacity-40"
        >
          {doc.source === "uploaded" ? "Replace file…" : "Upload your own…"}
        </button>
        {doc.source === "uploaded" && (
          <button
            type="button"
            disabled={busy}
            onClick={revert}
            className="text-xs font-medium text-neutral-500 hover:text-neutral-700 disabled:opacity-40"
          >
            Revert to sample
          </button>
        )}
      </div>

      <input
        ref={inputRef}
        type="file"
        accept={doc.accept}
        className="hidden"
        aria-label={`Upload ${doc.type}`}
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) upload(file);
          e.target.value = "";
        }}
      />
      <p className="mt-2 text-[11px] text-neutral-400">
        Drag a file onto this card, or click to browse.
      </p>
    </div>
  );
}

export function CasePacketIntake({ onContinue }: { onContinue: () => void }) {
  const [docs, setDocs] = useState<CasePacketDocStatus[] | null>(null);

  useEffect(() => {
    fetchStatus().then(setDocs);
  }, []);

  if (!docs) {
    return (
      <div className="flex-1 flex items-center justify-center text-sm text-neutral-400">
        Loading case packet…
      </div>
    );
  }

  const uploadedCount = docs.filter((d) => d.source === "uploaded").length;

  return (
    <div className="flex-1 overflow-y-auto">
      <div className="max-w-3xl mx-auto px-6 py-10">
        <h2 className="text-2xl font-semibold text-neutral-900">Step 1 — Attach the case packet</h2>
        <p className="mt-2 text-sm text-neutral-600">
          The assistant needs the payer&apos;s medical policy, the test requisition (with the
          denial), and the attached clinical document. Each slot below is pre-loaded with the
          provided sample case — upload your own copies to replace any of them.
        </p>

        <div className="mt-6 space-y-3">
          {docs.map((doc) => (
            <DocSlot
              key={doc.id}
              doc={doc}
              onUploaded={(updated) =>
                setDocs((prev) =>
                  prev ? prev.map((d) => (d.id === updated.id ? updated : d)) : prev,
                )
              }
              onReverted={(updated) =>
                setDocs((prev) =>
                  prev ? prev.map((d) => (d.id === updated.id ? updated : d)) : prev,
                )
              }
            />
          ))}
        </div>

        <div className="mt-8 flex items-center justify-between">
          <p className="text-xs text-neutral-500">
            {uploadedCount > 0
              ? `${uploadedCount} of 3 files replaced with your own uploads.`
              : "Using the sample case packet for all 3 documents."}
          </p>
          <button
            type="button"
            onClick={onContinue}
            className="bg-neutral-900 text-white text-sm font-medium rounded-lg px-5 py-2.5 hover:bg-neutral-800 transition-colors"
          >
            Continue with these 3 files →
          </button>
        </div>
      </div>
    </div>
  );
}
