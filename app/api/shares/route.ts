import { handleCreateShare } from "@/lib/api/shares";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  return handleCreateShare(request);
}
