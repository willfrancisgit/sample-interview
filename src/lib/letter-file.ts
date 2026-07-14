/** Client-safe letter filename + browser download helpers (no Node fs). */

export type LetterExportFormat = "docx" | "pdf";

export function appealLetterFilename(format: LetterExportFormat): string {
  const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
  return `appeal-letter-${timestamp}.${format}`;
}

export function downloadBlob(blob: Blob, filename: string): string {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
  return filename;
}

export type LetterRun = { text: string; bold?: boolean };

export type LetterBlock =
  | { type: "h1" | "h2" | "h3" | "p"; runs: LetterRun[] }
  | { type: "blank" };

/** Minimal Markdown → blocks for DOCX/PDF (headings, bold, paragraphs). */
export function parseLetterMarkdown(markdown: string): LetterBlock[] {
  const blocks: LetterBlock[] = [];
  for (const raw of markdown.replace(/\r\n/g, "\n").split("\n")) {
    const line = raw.trimEnd();
    if (!line.trim()) {
      blocks.push({ type: "blank" });
      continue;
    }
    if (line.startsWith("### ")) {
      blocks.push({ type: "h3", runs: parseInline(line.slice(4)) });
    } else if (line.startsWith("## ")) {
      blocks.push({ type: "h2", runs: parseInline(line.slice(3)) });
    } else if (line.startsWith("# ")) {
      blocks.push({ type: "h1", runs: parseInline(line.slice(2)) });
    } else {
      blocks.push({ type: "p", runs: parseInline(line) });
    }
  }
  return blocks;
}

function parseInline(text: string): LetterRun[] {
  const runs: LetterRun[] = [];
  const re = /\*\*(.+?)\*\*/g;
  let last = 0;
  let match: RegExpExecArray | null;
  while ((match = re.exec(text)) !== null) {
    if (match.index > last) {
      runs.push({ text: text.slice(last, match.index) });
    }
    runs.push({ text: match[1], bold: true });
    last = match.index + match[0].length;
  }
  if (last < text.length) runs.push({ text: text.slice(last) });
  return runs.length > 0 ? runs : [{ text }];
}
