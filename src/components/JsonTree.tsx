"use client";

import { useEffect, useRef, type RefObject } from "react";

interface JsonTreeProps {
  data: unknown;
  highlightPath?: string;
  highlightText?: string;
  scrollParentRef?: RefObject<HTMLElement | null>;
}

/** Normalize model paths: optional "sections." prefix; "foo.0.bar" ↔ "foo[0].bar". */
function pathCandidates(targetPath: string): string[] {
  const variants = new Set<string>();
  const add = (p: string) => {
    const trimmed = p.replace(/^\.+|\.+$/g, "");
    if (!trimmed) return;
    variants.add(trimmed);
    variants.add(trimmed.replace(/\[(\d+)\]/g, ".$1"));
    variants.add(trimmed.replace(/\.(\d+)(?=\.|$)/g, "[$1]"));
  };

  add(targetPath);
  if (targetPath.startsWith("sections.")) {
    add(targetPath.slice("sections.".length));
  } else {
    add(`sections.${targetPath}`);
  }
  return [...variants];
}

function pathsEqual(currentPath: string, targetPath: string): boolean {
  if (!targetPath) return false;
  return pathCandidates(targetPath).some(
    (candidate) =>
      currentPath === candidate ||
      currentPath.replace(/\[(\d+)\]/g, ".$1") === candidate.replace(/\[(\d+)\]/g, ".$1"),
  );
}

function pathMatches(currentPath: string, targetPath: string): boolean {
  if (!targetPath) return false;
  return pathCandidates(targetPath).some((candidate) => {
    const cur = currentPath.replace(/\[(\d+)\]/g, ".$1");
    const tgt = candidate.replace(/\[(\d+)\]/g, ".$1");
    return cur === tgt || tgt.startsWith(cur + ".");
  });
}

function findHighlightRange(
  value: string,
  highlightText: string,
): { index: number; length: number } | null {
  const direct = value.toLowerCase().indexOf(highlightText.toLowerCase());
  if (direct !== -1) return { index: direct, length: highlightText.length };

  const norm = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();
  const v = norm(value);
  const q = norm(highlightText);
  if (q.length >= 12 && v.includes(q)) {
    const word = q.split(" ").find((w) => w.length > 4);
    if (word) {
      const idx = value.toLowerCase().indexOf(word);
      if (idx !== -1) return { index: idx, length: word.length };
    }
  }
  return null;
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

function JsonValue({
  value,
  path,
  highlightPath,
  highlightText,
  scrollParentRef,
}: {
  value: unknown;
  path: string;
  highlightPath?: string;
  highlightText?: string;
  scrollParentRef?: RefObject<HTMLElement | null>;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const isHighlightTarget = Boolean(highlightPath && pathsEqual(path, highlightPath));

  useEffect(() => {
    if (!isHighlightTarget || !ref.current) return;
    const el = ref.current;
    const id = requestAnimationFrame(() => {
      scrollIntoPanel(el, scrollParentRef?.current);
    });
    return () => cancelAnimationFrame(id);
  }, [isHighlightTarget, highlightText, scrollParentRef]);

  if (value === null) {
    return <span className="text-neutral-400 italic">null</span>;
  }

  if (typeof value === "boolean") {
    return <span className="text-purple-600">{value ? "true" : "false"}</span>;
  }

  if (typeof value === "number") {
    return <span className="text-blue-600">{value}</span>;
  }

  if (typeof value === "string") {
    const highlightClass = isHighlightTarget ? "bg-amber-100 rounded px-1 -mx-1" : "";
    if (isHighlightTarget && highlightText) {
      const range = findHighlightRange(value, highlightText);
      if (range) {
        const before = value.slice(0, range.index);
        const match = value.slice(range.index, range.index + range.length);
        const after = value.slice(range.index + range.length);
        return (
          <div ref={ref} className={highlightClass}>
            <span className="text-emerald-700">
              &quot;{before}
              <mark className="bg-amber-300 text-amber-900 rounded px-0.5">{match}</mark>
              {after}&quot;
            </span>
          </div>
        );
      }
    }
    return (
      <div ref={isHighlightTarget ? ref : undefined} className={highlightClass}>
        <span className="text-emerald-700">&quot;{value}&quot;</span>
      </div>
    );
  }

  if (Array.isArray(value)) {
    if (value.length === 0) {
      return <span className="text-neutral-500">[]</span>;
    }
    const isOnPath = highlightPath && pathMatches(path, highlightPath);
    return (
      <div
        ref={isHighlightTarget ? ref : undefined}
        className={isOnPath ? "border-l-2 border-amber-300 pl-2 -ml-2" : ""}
      >
        <span className="text-neutral-500">[</span>
        <div className="ml-4">
          {value.map((item, i) => (
            <div key={i} className="flex">
              <JsonValue
                value={item}
                path={`${path}[${i}]`}
                highlightPath={highlightPath}
                highlightText={highlightText}
                scrollParentRef={scrollParentRef}
              />
              {i < value.length - 1 && <span className="text-neutral-400">,</span>}
            </div>
          ))}
        </div>
        <span className="text-neutral-500">]</span>
      </div>
    );
  }

  if (typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>);
    if (entries.length === 0) {
      return <span className="text-neutral-500">{"{}"}</span>;
    }
    const isOnPath = highlightPath && pathMatches(path, highlightPath);
    return (
      <div
        ref={isHighlightTarget ? ref : undefined}
        className={isOnPath ? "border-l-2 border-amber-300 pl-2 -ml-2" : ""}
      >
        <span className="text-neutral-500">{"{"}</span>
        <div className="ml-4">
          {entries.map(([key, val], i) => {
            const childPath = path ? `${path}.${key}` : key;
            return (
              <div key={key} className="flex flex-wrap items-start gap-1">
                <span className="text-rose-600">&quot;{key}&quot;</span>
                <span className="text-neutral-400">:</span>
                <JsonValue
                  value={val}
                  path={childPath}
                  highlightPath={highlightPath}
                  highlightText={highlightText}
                  scrollParentRef={scrollParentRef}
                />
                {i < entries.length - 1 && <span className="text-neutral-400">,</span>}
              </div>
            );
          })}
        </div>
        <span className="text-neutral-500">{"}"}</span>
      </div>
    );
  }

  return <span className="text-neutral-600">{String(value)}</span>;
}

export function JsonTree({
  data,
  highlightPath,
  highlightText,
  scrollParentRef,
}: JsonTreeProps) {
  return (
    <div className="font-mono text-xs leading-relaxed">
      <JsonValue
        value={data}
        path=""
        highlightPath={highlightPath}
        highlightText={highlightText}
        scrollParentRef={scrollParentRef}
      />
    </div>
  );
}
