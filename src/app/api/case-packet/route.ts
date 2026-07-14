import {
  CasePacketValidationError,
  clearAllUploadedDocuments,
  clearUploadedDocument,
  getCasePacketStatus,
  isDocumentId,
  saveUploadedDocument,
} from "@/lib/data";

export async function GET() {
  return Response.json({ documents: getCasePacketStatus() });
}

export async function POST(req: Request) {
  const formData = await req.formData();
  const documentId = formData.get("documentId");
  const file = formData.get("file");

  if (!isDocumentId(documentId)) {
    return Response.json(
      { error: `Invalid documentId: ${String(documentId)}` },
      { status: 400 },
    );
  }
  if (!(file instanceof File)) {
    return Response.json({ error: "No file provided." }, { status: 400 });
  }

  const content = await file.text();

  try {
    saveUploadedDocument(documentId, content);
  } catch (err) {
    if (err instanceof CasePacketValidationError) {
      return Response.json({ error: err.message }, { status: 422 });
    }
    throw err;
  }

  return Response.json({ documents: getCasePacketStatus() });
}

export async function DELETE(req: Request) {
  const { searchParams } = new URL(req.url);
  const documentId = searchParams.get("documentId");

  if (documentId === null) {
    clearAllUploadedDocuments();
  } else if (isDocumentId(documentId)) {
    clearUploadedDocument(documentId);
  } else {
    return Response.json(
      { error: `Invalid documentId: ${documentId}` },
      { status: 400 },
    );
  }

  return Response.json({ documents: getCasePacketStatus() });
}
