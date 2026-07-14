import fs from "node:fs";
import path from "node:path";
import {
  type CasePacketDocStatus,
  type DocumentId,
} from "./case-packet-types";

export type { CasePacketDocStatus, DocumentId } from "./case-packet-types";
export { DOCUMENT_IDS, isDocumentId } from "./case-packet-types";

const SAMPLE_DIR = path.join(process.cwd(), "data");
const UPLOAD_DIR = path.join(process.cwd(), "uploaded");

interface DocumentMeta {
  id: DocumentId;
  file: string;
  type: string;
  description: string;
  accept: string;
}

export const DOCUMENTS: DocumentMeta[] = [
  {
    id: "policy",
    file: "policy.md",
    type: "Payer Medical Policy",
    description:
      "The payer's medical policy for the ordered test — coverage rationale and medical-necessity criteria.",
    accept: ".md,.txt,text/markdown,text/plain",
  },
  {
    id: "requisition",
    file: "requisition.json",
    type: "Lab Test Requisition",
    description:
      "The test order: patient/insurance/provider details, ordered CPT codes, and the payer's prior-authorization denial.",
    accept: ".json,application/json",
  },
  {
    id: "clinicalDocument",
    file: "clinical-document.json",
    type: "Clinical Document",
    description:
      "The clinical note attached to the requisition — history, findings, workup, and plan.",
    accept: ".json,application/json",
  },
];

function docMeta(id: DocumentId): DocumentMeta {
  const meta = DOCUMENTS.find((d) => d.id === id);
  if (!meta) throw new Error(`Unknown document id: ${id}`);
  return meta;
}

function uploadedPath(meta: DocumentMeta): string {
  return path.join(UPLOAD_DIR, meta.file);
}

function samplePath(meta: DocumentMeta): string {
  return path.join(SAMPLE_DIR, meta.file);
}

function activePath(meta: DocumentMeta): {
  filePath: string;
  source: "uploaded" | "sample";
} {
  const up = uploadedPath(meta);
  if (fs.existsSync(up)) return { filePath: up, source: "uploaded" };
  return { filePath: samplePath(meta), source: "sample" };
}

export function getCasePacketStatus(): CasePacketDocStatus[] {
  return DOCUMENTS.map((meta) => {
    const up = uploadedPath(meta);
    const uploaded = fs.existsSync(up);
    return {
      id: meta.id,
      file: meta.file,
      type: meta.type,
      description: meta.description,
      accept: meta.accept,
      source: uploaded ? "uploaded" : "sample",
      uploadedAt: uploaded ? fs.statSync(up).mtime.toISOString() : null,
    };
  });
}

export class CasePacketValidationError extends Error {}

function validateContent(id: DocumentId, content: string): void {
  if (id === "policy") {
    // Deliberately loose: criteria extraction (markdown or AI) happens later, at analysis time,
    // so upload validation only needs to reject obviously-wrong files, not any one policy's
    // specific structure or formatting.
    const trimmed = content.trim();
    if (trimmed.length < 200) {
      throw new CasePacketValidationError("This file looks too short to be a policy document.");
    }
    if (!/medically?\s+necess|\bcriteria\b/i.test(trimmed)) {
      throw new CasePacketValidationError(
        "This doesn't look like a payer medical policy — couldn't find language like 'medically necessary' or 'criteria'. Make sure you're uploading the payer policy document.",
      );
    }
    return;
  }

  let json: unknown;
  try {
    json = JSON.parse(content);
  } catch {
    throw new CasePacketValidationError(
      "This file isn't valid JSON. The requisition and clinical document must be uploaded as JSON.",
    );
  }

  if (id === "requisition") {
    const obj = json as Record<string, unknown>;
    if (!obj.priorDetermination || !obj.test) {
      throw new CasePacketValidationError(
        "This JSON doesn't look like a test requisition (missing 'test' or 'priorDetermination').",
      );
    }
  }
  if (id === "clinicalDocument") {
    const obj = json as Record<string, unknown>;
    if (!obj.sections) {
      throw new CasePacketValidationError(
        "This JSON doesn't look like a clinical document (missing 'sections').",
      );
    }
  }
}

export function saveUploadedDocument(id: DocumentId, content: string): void {
  const meta = docMeta(id);
  validateContent(id, content);
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
  fs.writeFileSync(uploadedPath(meta), content, "utf-8");
}

export function clearUploadedDocument(id: DocumentId): void {
  const meta = docMeta(id);
  const up = uploadedPath(meta);
  if (fs.existsSync(up)) fs.rmSync(up);
}

export function clearAllUploadedDocuments(): void {
  for (const meta of DOCUMENTS) clearUploadedDocument(meta.id);
}

function readRaw(meta: DocumentMeta): string {
  const { filePath } = activePath(meta);
  return fs.readFileSync(filePath, "utf-8");
}

export function readDocumentContent(id: DocumentId): {
  meta: DocumentMeta;
  content: string;
  json: unknown | null;
} {
  const meta = docMeta(id);
  const content = readRaw(meta);
  const json = meta.file.endsWith(".json") ? JSON.parse(content) : null;
  return { meta, content, json };
}

export interface Requisition {
  requisitionId: string;
  orderDate: string;
  patient: {
    name: string;
    mrn: string;
    dateOfBirth: string;
    ageAtOrder: string;
    sex: string;
  };
  insurance: {
    payer: string;
    planName: string;
    memberId: string;
    groupNumber: string;
    subscriber: string;
  };
  orderingProvider: {
    name: string;
    credentials: string;
    specialty: string;
    npi: string;
    practice: string;
    address: string;
    phone: string;
    fax: string;
  };
  test: {
    name: string;
    cptCodes: Array<{ code: string; role: string; description: string }>;
  };
  indication: { clinicalStatement: string; icd10Codes: unknown[] };
  priorDetermination: {
    determination: string;
    determinationDate: string;
    referenceNumber: string;
    citedPolicyNumber: string;
    denialReasonSummary: string;
    denialRationale: string;
    appealRights: {
      appealAvailable: boolean;
      appealWindowDays: number;
      appealDeadline: string;
      submitTo: { attention: string; address: string; fax: string };
    };
  };
}

export function loadRequisition(): Requisition {
  return readDocumentContent("requisition").json as Requisition;
}

export function loadClinicalDocument(): Record<string, unknown> {
  return readDocumentContent("clinicalDocument").json as Record<
    string,
    unknown
  >;
}

export function loadPolicyText(): string {
  return readDocumentContent("policy").content;
}
