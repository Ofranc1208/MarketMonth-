import { NextResponse } from "next/server";

import { importYouTubeShortSavedSceneStill } from "@/brain/channels/youtube-short/youtube-short-service";

import { requireProductionAuthContext } from "../auth-context";

export const runtime = "nodejs";

const MAX_IMAGE_UPLOAD_BYTES = 12 * 1024 * 1024;
const MAX_VIDEO_UPLOAD_BYTES = 80 * 1024 * 1024;

function isVideoUpload(file: File): boolean {
  const mime = (file.type || "").trim().toLowerCase();
  if (mime === "video/mp4" || mime === "application/mp4") return true;
  return file.name.toLowerCase().endsWith(".mp4");
}

/**
 * POST — operator still or 9:16 MP4 import for one saved YouTube Short scene.
 * Multipart: atomId, sceneId, optional formatId, file.
 * Does not call Gemini or H3/Veo.
 */
export async function POST(request: Request) {
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return NextResponse.json(
      {
        ok: false,
        error: "Expected multipart form data",
        code: "short_import.invalid_request",
      },
      { status: 400 }
    );
  }

  const atomId = String(form.get("atomId") ?? "").trim();
  const sceneId = String(form.get("sceneId") ?? "").trim();
  const formatIdRaw = form.get("formatId");
  const formatId =
    typeof formatIdRaw === "string" && formatIdRaw.trim()
      ? formatIdRaw.trim()
      : undefined;
  const file = form.get("file");

  if (!atomId || !sceneId) {
    return NextResponse.json(
      {
        ok: false,
        error: "atomId and sceneId are required",
        code: "short_import.invalid_request",
      },
      { status: 400 }
    );
  }

  if (!(file instanceof File)) {
    return NextResponse.json(
      {
        ok: false,
        error: "file is required",
        code: "short_import.invalid_request",
      },
      { status: 400 }
    );
  }

  const maxBytes = isVideoUpload(file)
    ? MAX_VIDEO_UPLOAD_BYTES
    : MAX_IMAGE_UPLOAD_BYTES;
  if (file.size > maxBytes) {
    return NextResponse.json(
      {
        ok: false,
        error: isVideoUpload(file)
          ? "Video file is too large (80 MB max)"
          : "Image file is too large (12 MB max)",
        code: "short_import.invalid_bytes",
      },
      { status: 422 }
    );
  }

  const auth = await requireProductionAuthContext({
    request,
    atomId,
    rateLimitAction: "brain.content.production.import_scene_still",
  });
  if (!auth.ok) {
    return auth.response;
  }

  const bytes = Buffer.from(await file.arrayBuffer());
  const outcome = await importYouTubeShortSavedSceneStill({
    atomId,
    sceneId,
    formatId,
    companyIdHint: auth.companyId,
    bytes,
    mimeType: file.type || "application/octet-stream",
  });

  if (!outcome.ok) {
    return NextResponse.json(
      {
        ok: false,
        error: outcome.error,
        code: outcome.code,
        bundle: outcome.bundle,
      },
      { status: outcome.status }
    );
  }

  return NextResponse.json({
    ok: true,
    atomId: outcome.atom.atom_id,
    sceneId: outcome.sceneId,
    render: outcome.render,
    ...(outcome.video ? { video: outcome.video } : {}),
    bundle: outcome.bundle,
    message: outcome.message,
  });
}
