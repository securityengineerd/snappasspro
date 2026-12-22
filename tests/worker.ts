import {
  handleCompleteShare,
  handleCreateShare,
  handleDiscardShare,
  handleDownloadFile,
  handleRevealShare,
  handleUploadChunk,
} from "../lib/api/shares";
import type { AppEnv } from "../lib/cf";

export { ShareDurableObject } from "../durable-objects/share";

function match(pathname: string, pattern: RegExp): RegExpMatchArray | null {
  return pathname.match(pattern);
}

const worker = {
  async fetch(request: Request, env: AppEnv): Promise<Response> {
    const url = new URL(request.url);
    const { pathname } = url;

    if (request.method === "POST" && pathname === "/api/shares") {
      return handleCreateShare(request, env);
    }

    const discard = match(pathname, /^\/api\/shares\/([^/]+)$/);
    if (request.method === "DELETE" && discard?.[1]) {
      return handleDiscardShare(request, discard[1], env);
    }

    const complete = match(pathname, /^\/api\/shares\/([^/]+)\/complete$/);
    if (request.method === "POST" && complete?.[1]) {
      return handleCompleteShare(request, complete[1], env);
    }

    const reveal = match(pathname, /^\/api\/shares\/([^/]+)\/reveal$/);
    if (request.method === "POST" && reveal?.[1]) {
      return handleRevealShare(request, reveal[1], env);
    }

    const chunk = match(pathname, /^\/api\/shares\/([^/]+)\/files\/([^/]+)\/chunks\/([^/]+)$/);
    if (request.method === "PUT" && chunk?.[1] && chunk[2] && chunk[3]) {
      return handleUploadChunk(request, chunk[1], chunk[2], chunk[3], env);
    }

    const download = match(pathname, /^\/api\/shares\/([^/]+)\/files\/([^/]+)$/);
    if (request.method === "GET" && download?.[1] && download[2]) {
      return handleDownloadFile(request, download[1], download[2], env);
    }

    return new Response("Not found", { status: 404 });
  },
};

export default worker;
