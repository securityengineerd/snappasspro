import { handleDownloadFile } from "@/lib/api/shares";

export const dynamic = "force-dynamic";

type RouteContext = {
  params: Promise<{ token: string; index: string }>;
};

export async function GET(request: Request, context: RouteContext) {
  const { token, index } = await context.params;
  return handleDownloadFile(request, token, index);
}
