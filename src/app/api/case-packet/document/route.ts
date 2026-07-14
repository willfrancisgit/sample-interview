import { isDocumentId, readDocumentContent } from "@/lib/data";

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const documentId = searchParams.get("documentId");

  if (!isDocumentId(documentId)) {
    return Response.json(
      { error: `Invalid documentId: ${String(documentId)}` },
      { status: 400 },
    );
  }

  const { meta, content, json } = readDocumentContent(documentId);
  return Response.json({
    documentId,
    type: meta.type,
    content,
    json,
  });
}
