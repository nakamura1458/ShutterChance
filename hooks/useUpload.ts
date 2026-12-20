"use client";

import { useCallback, useState } from "react";

import { checkPhotoUploadLimit } from "@/actions/event.actions";
import { uploadPhoto } from "@/services/photo-upload.service";
import { compressImage, createPhotoThumbnail } from "@/lib/image/compress-image";
import { readPhotoMetadata } from "@/lib/image/photo-metadata";
import type { PhotoMetadata } from "@/lib/image/photo-metadata";
import { supabase } from "@/lib/supabase/client";

type UseUploadProps = {
  eventId: string;
  eventToken: string;
};

type UploadParams = {
  guestName: string;
  photos: File[];
};

export type UploadResult = {
  success: boolean;
  uploadedPhotos: File[];
  failedPhotos: File[];
  error: Error | null;
};

export function useUpload({
  eventId,
  eventToken,
}: UseUploadProps) {
  const [loading, setLoading] = useState(false);

  const [error, setError] = useState<Error | null>(
    null,
  );

  const upload = useCallback(
    async ({guestName, photos}: UploadParams): Promise<UploadResult> => {
      // 写真なし
      if (!photos || photos.length === 0) {
        const uploadError = new Error(
          "アップロードする写真がありません。",
        );

        setError(uploadError);

        return {
          success: false,
          uploadedPhotos: [],
          failedPhotos: [],
          error: uploadError,
        };
      }

      setLoading(true);
      setError(null);

      try {
        // アップロード枚数チェック
        const limit =
          await checkPhotoUploadLimit(eventId, photos.length);

        // 上限超過
        if (!limit.allowed) {
          const message =
            limit.remaining === 0
              ? "このイベントの写真保存上限に達しています。"
              : `あと${limit.remaining}枚までアップロードできます。`;

          const uploadError = new Error(message);

          setError(uploadError);

          return {
            success: false,
            uploadedPhotos: [],
            failedPhotos: photos,
            error: uploadError,
          };
        }

        // 圧縮前の元ファイルからメタデータを取得
        const metadata = await Promise.all(
          photos.map((file) => readPhotoMetadata(file)),
        );

        // このアップロード操作用のバッチを1回だけ作成
        const { data: batches, error: batchError } =
          await supabase.rpc("create_upload_batch", {
            p_event_id: eventId,
            p_event_token: eventToken,
            p_guest_name: guestName,
          });

        let uploadMetadata:
          | (PhotoMetadata & {
              uploadBatchId: string;
              selectionOrder: number;
            })[]
          | undefined;

        if (
          batchError &&
          !batchError.message.includes("UPLOAD_BATCH_MODE_DISABLED")
        ) {
          throw batchError;
        }

        if (!batchError) {
          const uploadBatchId = Array.isArray(batches)
            ? batches[0]?.batch_id
            : batches?.batch_id;

          if (!uploadBatchId) {
            throw new Error("アップロードバッチを作成できませんでした。");
          }

          // DBのselection_orderは撮影時刻が古い順に割り当てる
          const chronologicalIndexes = metadata
            .map((_, index) => index)
            .sort((a, b) => {
              const captureTimeDifference =
                metadata[a].captureTimeMs - metadata[b].captureTimeMs;

              if (captureTimeDifference !== 0) {
                return captureTimeDifference;
              }

              const nameA = metadata[a].originalFileName;
              const nameB = metadata[b].originalFileName;

              if (nameA < nameB) return -1;
              if (nameA > nameB) return 1;
              return a - b;
            });
          const selectionOrderByOriginalIndex: number[] = [];
          chronologicalIndexes.forEach(
            (originalIndex, chronologicalSelectionOrder) => {
              selectionOrderByOriginalIndex[originalIndex] =
                chronologicalSelectionOrder;
            },
          );

          uploadMetadata = metadata.map((item, originalSelectionOrder) => ({
            ...item,
            uploadBatchId,
            selectionOrder:
              selectionOrderByOriginalIndex[originalSelectionOrder],
          }));
        }

        // DBの順序は撮影時刻順、ストレージ転送は並列で行う
        const results = await Promise.allSettled(
          photos.map(async (file, selectionOrder) => {
            const compressedFile = await compressImage(file);
            const thumbnailFile = await createPhotoThumbnail(compressedFile);

            await uploadPhoto(
              eventId,
              eventToken,
              guestName,
              compressedFile,
              thumbnailFile,
              uploadMetadata?.[selectionOrder],
            );

            return file;
          }),
        );

        // 成功 / 失敗を分離
        const uploadedPhotos: File[] = [];
        const failedPhotos: File[] = [];

        results.forEach((result, index) => {
          const file = photos[index];

          if (result.status === "fulfilled") {
            uploadedPhotos.push(file);
          } else {
            failedPhotos.push(file);

            console.error(
              "写真アップロード失敗:",
              file.name,
              result.reason,
            );
          }
        });

        // 全失敗
        if (uploadedPhotos.length === 0) {
          const uploadError = new Error(
            "写真のアップロードに失敗しました。",
          );

          setError(uploadError);

          return {
            success: false,
            uploadedPhotos: [],
            failedPhotos,
            error: uploadError,
          };
        }

        // 一部失敗
        if (failedPhotos.length > 0) {
          const uploadError = new Error(
            `${uploadedPhotos.length}枚の写真をアップロードしましたが、${failedPhotos.length}枚のアップロードに失敗しました。`,
          );

          setError(uploadError);

          return {
            success: false,
            uploadedPhotos,
            failedPhotos,
            error: uploadError,
          };
        }

        // 完全成功
        return {
          success: true,
          uploadedPhotos,
          failedPhotos: [],
          error: null,
        };
      } catch (err) {
        const uploadError =
          err instanceof Error
            ? err
            : new Error(
                "画像保存に失敗しました。",
              );

        setError(uploadError);

        return {
          success: false,
          uploadedPhotos: [],
          failedPhotos: photos,
          error: uploadError,
        };
      } finally {
        setLoading(false);
      }
    },
    [eventId, eventToken],
  );

  return {
    state: {
      loading,
      error,
    },

    actions: {
      upload,
    },
  };
}
