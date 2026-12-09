import { jsonError, jsonOk } from "@/lib/http";
import { pingRedis } from "@/lib/redis";
import { deleteShareStorage } from "@/lib/storage";
import { deleteUploadingShare } from "@/lib/shares";
import { isValidToken } from "@/lib/tokens";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type RouteContext = {
  params: Promise<{ token: string }>;
};

export async function DELETE(_request: Request, context: RouteContext) {
  const { token } = await context.params;
  if (!isValidToken(token)) {
    return jsonError("Invalid token.", 400);
  }
  if (!(await pingRedis())) {
    return jsonError("Storage service unavailable.", 503);
  }

  const deleted = await deleteUploadingShare(token);
  if (!deleted) {
    return jsonError("This share can no longer be discarded.", 409);
  }

  await deleteShareStorage(token);
  return jsonOk({ deleted: true });
}
