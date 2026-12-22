import handler from "vinext/server/fetch-handler";

export { ShareDurableObject } from "../durable-objects/share";

const worker = {
  fetch(request: Request, env: CloudflareEnv, ctx: ExecutionContext) {
    return handler.fetch(request, env, ctx);
  },
};

export default worker;
