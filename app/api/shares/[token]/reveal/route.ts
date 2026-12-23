import { handleRevealShare } from "@/lib/api/shares";

export const dynamic = "force-dynamic";

type RouteContext = {
  params: Promise<{ token: string }>;
};

export async function POST(request: Request, context: RouteContext) {
  const { token } = await context.params;
  return handleRevealShare(request, token);
}
