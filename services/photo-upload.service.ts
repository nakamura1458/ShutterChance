
import { supabase } from "@/lib/supabase/client";
import type { PhotoMetadata } from "@/lib/image/photo-metadata";

export type UploadPhotoMetadata = PhotoMetadata & {
  uploadBatchId: string;
  selectionOrder: number;
};

export async function uploadPhoto(
  eventId: string,
  eventToken: string,
  guestName: string,
  file: File,
  thumbnailFile?: File,
  metadata?: UploadPhotoMetadata,
) {
  // ========================================
  // 1. 保存先情報を取得
  // ========================================

  const urlResponse = await fetch(
    `/api/events/${eventToken}/photos/upload-url`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        fileName: file.name,
        contentType: file.type,
      }),
    },
  );

  const urlResult = await urlResponse.json();

  if (!urlResponse.ok || !urlResult.success) {
    throw new Error(
      urlResult.error ?? "保存先の取得に失敗しました。",
    );
  }

  // ========================================
  // 2. Supabase Storage
  // ========================================

  if (urlResult.storageProvider === "supabase") {
    const fileName = `${crypto.randomUUID()}.jpg`;
    const storagePath = `events/${eventToken}/${fileName}`;
    const thumbnailPath = thumbnailFile ? storagePath.replace(/\.jpg$/, "_thumb.jpg") : null;

    const { error: uploadError } = await supabase.storage
      .from("events")
      .upload(storagePath, file, {
        contentType: file.type,
        cacheControl: "300",
      });

    if (uploadError) {
      throw uploadError;
    }
    let thumbnailUploaded = false;
    if (thumbnailFile && thumbnailPath) {
      try {
        const { error: thumbnailError } = await supabase.storage.from("events").upload(thumbnailPath, thumbnailFile, { contentType: "image/jpeg", cacheControl: "300" });
        if (thumbnailError) console.warn("Thumbnail upload failed:", thumbnailError.message);
        else thumbnailUploaded = true;
      } catch (thumbnailError) {
        console.warn("Thumbnail upload failed:", thumbnailError);
      }
    }

    const { data, error } = metadata
      ? await supabase.rpc("insert_photo_with_metadata", {
          p_event_id: eventId,
          p_event_token: eventToken,
          p_guest_name: guestName,
          p_storage_path: storagePath,
          p_file_name: fileName,
          p_original_file_name: metadata.originalFileName,
          p_file_size: file.size,
          p_mime_type: file.type,
          p_upload_batch_id: metadata.uploadBatchId,
          p_capture_time_ms: metadata.captureTimeMs,
          p_capture_time_source: metadata.captureTimeSource,
          p_original_file_last_modified_ms:
            metadata.originalFileLastModifiedMs,
          p_selection_order: metadata.selectionOrder,
        })
      : await supabase.rpc("insert_photo_with_limit", {
          p_event_id: eventId,
          p_event_token: eventToken,
          p_guest_name: guestName,
          p_storage_path: storagePath,
          p_file_name: fileName,
          p_original_file_name: file.name,
          p_file_size: file.size,
          p_mime_type: file.type,
        });

    if (error) {
      await supabase.storage
        .from("events")
        .remove([storagePath, ...(thumbnailUploaded && thumbnailPath ? [thumbnailPath] : [])]);

      throw error;
    }

    if (thumbnailUploaded && thumbnailPath && data?.id) {
      const thumbnailUpdate = await fetch(`/api/events/${eventToken}/photos/thumbnail`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ photoId: data.id, thumbnailPath }) });
      if (!thumbnailUpdate.ok) console.warn("Thumbnail path save failed");
    }

    return data;
  }

  // ========================================
  // 3. R2 Storage
  // ========================================

  if (urlResult.storageProvider !== "r2") {
    throw new Error("不明な保存先です。");
  }

  const { uploadUrl, storagePath, thumbnailPath, thumbnailUploadUrl } = urlResult;

  let uploadResponse: Response;
  try {
    uploadResponse = await fetch(uploadUrl, {
      method: "PUT",
      headers: { "Content-Type": file.type },
      body: file,
    });
  } catch (error) {
    throw new Error(`R2原本アップロードの通信に失敗しました: ${error instanceof Error ? error.message : String(error)}`);
  }

  if (!uploadResponse.ok) {
    throw new Error("R2への写真アップロードに失敗しました。");
  }
  let thumbnailUploaded = false;
  if (thumbnailFile && thumbnailUploadUrl) {
    try {
      const thumbnailResponse = await fetch(thumbnailUploadUrl, { method: "PUT", headers: { "Content-Type": "image/jpeg" }, body: thumbnailFile });
      if (thumbnailResponse.ok) thumbnailUploaded = true;
      else console.warn("R2 thumbnail upload failed:", thumbnailResponse.status);
    } catch (thumbnailError) {
      console.warn("R2 thumbnail upload failed:", thumbnailError);
    }
  }

  // ========================================
  // 4. アップロード完了API
  // ========================================

  const completeResponse = await fetch(
    `/api/events/${eventToken}/photos/complete`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        storagePath,
        thumbnailPath: thumbnailUploaded ? thumbnailPath : null,
        guestName,
        originalFileName: metadata?.originalFileName ?? file.name,
        ...(metadata
          ? {
              uploadBatchId: metadata.uploadBatchId,
              captureTimeMs: metadata.captureTimeMs,
              captureTimeSource: metadata.captureTimeSource,
              originalFileLastModifiedMs:
                metadata.originalFileLastModifiedMs,
              selectionOrder: metadata.selectionOrder,
            }
          : {}),
      }),
    },
  );

  const completeResult = await completeResponse.json();

  if (!completeResponse.ok || !completeResult.success) {
    throw new Error(
      completeResult.error ?? "写真の登録に失敗しました。",
    );
  }

  return completeResult.photo;
}
