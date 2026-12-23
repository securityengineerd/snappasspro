import { handleUploadChunk } from "@/lib/api/shares";

export const dynamic = "force-dynamic";

type RouteContext = {
  params: Promise<{ token: string; index: string; chunk: string }>;
};

export async function PUT(request: Request, context: RouteContext) {
  const { token, index, chunk } = await context.params;
  return handleUploadChunk(request, token, index, chunk);
}
