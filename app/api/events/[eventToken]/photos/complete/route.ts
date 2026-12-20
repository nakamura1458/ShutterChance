import { NextResponse } from "next/server";

import { createAdminClient } from "@/lib/supabase/admin";
import {
  deleteObject,
  headObject,
} from "@/lib/storage/r2-storage.service";

type Props = {
  params: Promise<{
    eventToken: string;
  }>;
};

export async function POST(
  request: Request,
  { params }: Props,
) {
  let storagePath: string | null = null;

  try {
    const { eventToken } = await params;
    const body = await request.json();

    storagePath =
      typeof body.storagePath === "string"
        ? body.storagePath
        : null;

    const guestName =
      typeof body.guestName === "string"
        ? body.guestName.trim()
        : "";

    const originalFileName =
      typeof body.originalFileName === "string"
        ? body.originalFileName
        : "";
    const thumbnailPath = typeof body.thumbnailPath === "string" ? body.thumbnailPath : null;
    const uploadBatchId =
      typeof body.uploadBatchId === "string"
        ? body.uploadBatchId
        : "";
    const captureTimeMs = body.captureTimeMs;
    const captureTimeSource = body.captureTimeSource;
    const originalFileLastModifiedMs =
      body.originalFileLastModifiedMs;
    const selectionOrder = body.selectionOrder;

    const hasBatchMetadata = Boolean(uploadBatchId);
    const validBatchMetadata =
      !hasBatchMetadata ||
      (Number.isSafeInteger(captureTimeMs) &&
        ["exif", "file_last_modified"].includes(captureTimeSource) &&
        Number.isSafeInteger(originalFileLastModifiedMs) &&
        Number.isInteger(selectionOrder) &&
        selectionOrder >= 0);

    if (
      !storagePath ||
      !originalFileName ||
      !validBatchMetadata ||
      !storagePath.startsWith(
        `events/${eventToken}/`,
      )
    ) {
      return NextResponse.json(
        {
          success: false,
          error: "Invalid upload information",
        },
        { status: 400 },
      );
    }
    if (thumbnailPath && thumbnailPath !== storagePath.replace(/\.jpg$/i, "_thumb.jpg")) {
      return NextResponse.json({ success: false, error: "Invalid thumbnail path" }, { status: 400 });
    }

    const supabaseAdmin = createAdminClient();

    // イベント確認
    const { data: event, error: eventError } =
      await supabaseAdmin
        .from("events")
        .select("id, storage_provider, photo_sort_mode")
        .eq("event_token", eventToken)
        .maybeSingle();

    if (eventError || !event) {
      return NextResponse.json(
        {
          success: false,
          error: "Event not found",
        },
        { status: 404 },
      );
    }

    if (event.storage_provider !== "r2") {
      return NextResponse.json(
        {
          success: false,
          error: "This event does not use R2 storage",
        },
        { status: 400 },
      );
    }

    // R2上のオブジェクト確認
    const object = await headObject(storagePath);

    if (!object) {
      return NextResponse.json(
        {
          success: false,
          error: "Uploaded photo not found",
        },
        { status: 400 },
      );
    }
    const thumbnailObject = thumbnailPath ? await headObject(thumbnailPath) : null;

    // 写真情報をDBへ登録
    const fileName = storagePath.split("/").pop();

    if (!fileName) {
      return NextResponse.json(
        {
          success: false,
          error: "Invalid storage path",
        },
        { status: 400 },
      );
    }

    const { data, error } = hasBatchMetadata
      ? await supabaseAdmin.rpc("insert_photo_with_metadata", {
          p_event_id: event.id,
          p_event_token: eventToken,
          p_guest_name: guestName,
          p_storage_path: storagePath,
          p_file_name: fileName,
          p_original_file_name: originalFileName,
          p_file_size: object.contentLength,
          p_mime_type: object.contentType ?? "image/jpeg",
          p_upload_batch_id: uploadBatchId,
          p_capture_time_ms: captureTimeMs,
          p_capture_time_source: captureTimeSource,
          p_original_file_last_modified_ms:
            originalFileLastModifiedMs,
          p_selection_order: selectionOrder,
        })
      : await supabaseAdmin.rpc("insert_photo_with_limit", {
          p_event_id: event.id,
          p_event_token: eventToken,
          p_guest_name: guestName,
          p_storage_path: storagePath,
          p_file_name: fileName,
          p_original_file_name: originalFileName,
          p_file_size: object.contentLength,
          p_mime_type: object.contentType ?? "image/jpeg",
        });

    if (error) {
      // DB登録失敗時はR2上の写真を削除
      await deleteObject(storagePath);
      storagePath = null;

      console.error("photos insert error:", error);

      return NextResponse.json(
        {
          success: false,
          error: error.message,
        },
        { status: 400 },
      );
    }

    if (thumbnailPath && thumbnailObject && data?.id) {
      const { error: thumbnailUpdateError } = await supabaseAdmin.from("photos").update({ thumbnail_path: thumbnailPath }).eq("id", data.id).eq("event_id", event.id);
      if (thumbnailUpdateError) console.warn("Thumbnail path update failed:", thumbnailUpdateError.message);
    }

    return NextResponse.json({
      success: true,
      photo: data,
    });
  } catch (error) {
    console.error("upload complete error:", error);

    return NextResponse.json(
      {
        success: false,
        error: "Failed to complete photo upload",
      },
      { status: 500 },
    );
  }
}
