/** Shared case-packet types (no Node fs) so client and server can import the same shapes. */

export const DOCUMENT_IDS = ["policy", "requisition", "clinicalDocument"] as const;
export type DocumentId = (typeof DOCUMENT_IDS)[number];

export function isDocumentId(value: unknown): value is DocumentId {
  return typeof value === "string" && (DOCUMENT_IDS as readonly string[]).includes(value);
}

export interface CasePacketDocStatus {
  id: DocumentId;
  file: string;
  type: string;
  description: string;
  accept: string;
  source: "uploaded" | "sample";
  uploadedAt: string | null;
}
