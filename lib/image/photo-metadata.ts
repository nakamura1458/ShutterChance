"use client";

import { parse } from "exifr";

export type PhotoMetadata = {
  originalFileName: string;
  captureTimeMs: number;
  captureTimeSource: "exif" | "file_last_modified";
  originalFileLastModifiedMs: number;
};

function parseExifDateTime(value: unknown): number | null {
  if (typeof value !== "string") {
    return null;
  }

  const match = value.match(
    /^(\d{4}):(\d{2}):(\d{2})[ T](\d{2}):(\d{2}):(\d{2})(?:\.(\d+))?$/,
  );

  if (!match) {
    return null;
  }

  const [, year, month, day, hour, minute, second, fraction = ""] = match;
  const milliseconds = Number(fraction.padEnd(3, "0").slice(0, 3));
  const timestamp = Date.UTC(
    Number(year),
    Number(month) - 1,
    Number(day),
    Number(hour),
    Number(minute),
    Number(second),
    milliseconds,
  );

  return Number.isFinite(timestamp) ? timestamp : null;
}

/**
 * Reads ordering metadata from the original, uncompressed file.
 * EXIF timestamps have no timezone, so their components are consistently
 * interpreted as UTC for comparison across all uploads.
 */
export async function readPhotoMetadata(
  file: File,
): Promise<PhotoMetadata> {
  const originalFileLastModifiedMs = file.lastModified;

  try {
    const exif = await parse(file, {
      pick: ["DateTimeOriginal"],
      reviveValues: false,
    });
    const captureTimeMs = parseExifDateTime(exif?.DateTimeOriginal);

    if (captureTimeMs !== null) {
      return {
        originalFileName: file.name,
        captureTimeMs,
        captureTimeSource: "exif",
        originalFileLastModifiedMs,
      };
    }
  } catch {
    // Malformed or unsupported EXIF should not block an upload.
  }

  return {
    originalFileName: file.name,
    captureTimeMs: originalFileLastModifiedMs,
    captureTimeSource: "file_last_modified",
    originalFileLastModifiedMs,
  };
}
