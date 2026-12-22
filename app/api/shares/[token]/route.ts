import { handleDiscardShare } from "@/lib/api/shares";

export const dynamic = "force-dynamic";

type RouteContext = {
  params: Promise<{ token: string }>;
};

export async function DELETE(request: Request, context: RouteContext) {
  const { token } = await context.params;
  return handleDiscardShare(request, token);
}
