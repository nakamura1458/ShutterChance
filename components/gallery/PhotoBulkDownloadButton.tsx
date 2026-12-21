"use client";

import { useState } from "react";
import { Download } from "lucide-react";

import { downloadBulkPhotos } from "@/lib/utils/downloadBulkPhotos";
import type { PhotoSortOrder } from "@/hooks/usePhotoSort";

type Props = {
  eventToken: string;
  guestNames?: string[];
  sortOrder: PhotoSortOrder;
  photoCount: number;
};

export default function PhotoBulkDownloadButton({
  eventToken,
  guestNames = [],
  sortOrder,
  photoCount,
}: Props) {
  const [isDownloading, setIsDownloading] =
    useState(false);

  async function handleDownload() {
    if (photoCount === 0 || isDownloading) {
      return;
    }

    const confirmed = window.confirm(
      `${photoCount}枚の写真をZIPファイルにまとめて保存します。\n\n処理に少し時間がかかる場合があります。`
    );

    if (!confirmed) {
      return;
    }

    setIsDownloading(true);

    try {
      await downloadBulkPhotos(
        eventToken,
        guestNames,
        sortOrder,
      );
    } finally {
      setIsDownloading(false);
    }
  }

  return (
    <button
      type="button"
      onClick={handleDownload}
      disabled={
        photoCount === 0 ||
        isDownloading
      }
      aria-label={isDownloading ? "写真を保存中" : "写真を一括保存"}
      title={isDownloading ? "保存中..." : "一括保存"}
      className="
        inline-flex
        items-center
        justify-center
        gap-1.5
        rounded-full
        border
        bg-background
        p-2
        text-sm
        font-medium
        shadow-sm
        transition
        active:scale-95
        disabled:cursor-not-allowed
        disabled:opacity-50
        sm:px-3
        sm:py-2
      "
    >
      <Download className="h-4 w-4" />

      <span className="hidden sm:inline">
        {isDownloading
          ? "保存中..."
          : "一括保存"}
      </span>
    </button>
  );
}