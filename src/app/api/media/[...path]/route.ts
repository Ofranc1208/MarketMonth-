import { serveLocalMedia } from "@/brain/render/adapters/serve-local-media";
import { ImageConfigError } from "@/brain/render/config/image-provider-config";
import { requireLocalMediaConfig } from "@/brain/render/config/media-storage-config";

export const runtime = "nodejs";

type RouteParams = { params: Promise<{ path: string[] }> };

async function handle(
  request: Request,
  context: RouteParams,
  method: "GET" | "HEAD"
): Promise<Response> {
  try {
    requireLocalMediaConfig();
  } catch (err) {
    if (err instanceof ImageConfigError) {
      return new Response("Local media not configured", { status: 503 });
    }
    return new Response("Local media not configured", { status: 503 });
  }

  const { path: pathSegments } = await context.params;
  if (!pathSegments?.length) {
    return new Response("Not Found", { status: 404 });
  }

  return serveLocalMedia({
    pathSegments,
    method,
    rangeHeader: request.headers.get("range"),
  });
}

/** Stream a local media file (supports HTTP Range). */
export async function GET(
  request: Request,
  context: RouteParams
): Promise<Response> {
  return handle(request, context, "GET");
}

/** Headers-only response for a local media file. */
export async function HEAD(
  request: Request,
  context: RouteParams
): Promise<Response> {
  return handle(request, context, "HEAD");
}
