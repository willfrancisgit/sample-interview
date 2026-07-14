"use client";

import {
  AlignmentType,
  Document,
  HeadingLevel,
  Packer,
  Paragraph,
  TextRun,
} from "docx";
import { jsPDF } from "jspdf";
import {
  appealLetterFilename,
  downloadBlob,
  parseLetterMarkdown,
  type LetterBlock,
  type LetterExportFormat,
  type LetterRun,
} from "./letter-file";

export async function downloadAppealLetter(
  letterMarkdown: string,
  format: LetterExportFormat,
): Promise<string> {
  const filename = appealLetterFilename(format);
  const blocks = parseLetterMarkdown(letterMarkdown);
  const blob =
    format === "docx" ? await buildDocxBlob(blocks) : buildPdfBlob(blocks);
  return downloadBlob(blob, filename);
}

async function buildDocxBlob(blocks: LetterBlock[]): Promise<Blob> {
  const children = blocks.map((block) => {
    if (block.type === "blank") return new Paragraph({ children: [] });
    const runs = block.runs.map(
      (run) =>
        new TextRun({
          text: run.text,
          bold: run.bold,
          size: block.type === "h1" ? 28 : block.type === "h2" ? 24 : 22,
        }),
    );
    if (block.type === "h1") {
      return new Paragraph({
        children: runs,
        heading: HeadingLevel.HEADING_1,
        spacing: { after: 200 },
      });
    }
    if (block.type === "h2") {
      return new Paragraph({
        children: runs,
        heading: HeadingLevel.HEADING_2,
        spacing: { before: 240, after: 120 },
      });
    }
    if (block.type === "h3") {
      return new Paragraph({
        children: runs,
        heading: HeadingLevel.HEADING_3,
        spacing: { before: 200, after: 100 },
      });
    }
    return new Paragraph({
      children: runs,
      spacing: { after: 120 },
      alignment: AlignmentType.LEFT,
    });
  });

  const doc = new Document({
    sections: [{ children }],
  });
  return Packer.toBlob(doc);
}

function buildPdfBlob(blocks: LetterBlock[]): Blob {
  const doc = new jsPDF({ unit: "pt", format: "letter" });
  const margin = 54;
  const maxWidth = doc.internal.pageSize.getWidth() - margin * 2;
  let y = margin;

  function ensureSpace(needed: number) {
    if (y + needed > doc.internal.pageSize.getHeight() - margin) {
      doc.addPage();
      y = margin;
    }
  }

  function drawRuns(runs: LetterRun[], fontSize: number, lineHeight: number) {
    doc.setFontSize(fontSize);
    const parts = runs.length > 0 ? runs : [{ text: "" }];
    let line = "";
    let lineStyles: Array<{ text: string; bold?: boolean }> = [];

    function flushLine() {
      if (!line && lineStyles.length === 0) return;
      ensureSpace(lineHeight);
      let x = margin;
      for (const part of lineStyles) {
        doc.setFont("helvetica", part.bold ? "bold" : "normal");
        doc.text(part.text, x, y);
        x += doc.getTextWidth(part.text);
      }
      y += lineHeight;
      line = "";
      lineStyles = [];
    }

    for (const run of parts) {
      const words = run.text.split(/(\s+)/);
      for (const word of words) {
        if (!word) continue;
        const candidate = line + word;
        doc.setFont("helvetica", run.bold ? "bold" : "normal");
        if (doc.getTextWidth(candidate) > maxWidth && line) {
          flushLine();
          if (/^\s+$/.test(word)) continue;
          line = word;
          lineStyles = [{ text: word, bold: run.bold }];
        } else {
          line = candidate;
          const last = lineStyles[lineStyles.length - 1];
          if (last && last.bold === run.bold) {
            last.text += word;
          } else {
            lineStyles.push({ text: word, bold: run.bold });
          }
        }
      }
    }
    flushLine();
  }

  for (const block of blocks) {
    if (block.type === "blank") {
      y += 8;
      continue;
    }
    if (block.type === "h1") {
      y += 6;
      drawRuns(block.runs, 16, 20);
      y += 6;
    } else if (block.type === "h2") {
      y += 10;
      drawRuns(block.runs, 13, 17);
      y += 4;
    } else if (block.type === "h3") {
      y += 8;
      drawRuns(block.runs, 12, 16);
      y += 2;
    } else {
      drawRuns(block.runs, 11, 15);
      y += 4;
    }
  }

  return doc.output("blob");
}
