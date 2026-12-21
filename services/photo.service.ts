import { createClient } from "@/lib/supabase/server";
import { getSignedDownloadUrl } from "@/lib/storage/r2-storage.service";
import type { PhotoListItem } from "@/types/photo";

export type PhotoSortOrder =
  | "newest"
  | "oldest"
  | "likes";

type SupabaseClient = Awaited<
  ReturnType<typeof createClient>
>;

// イベントの保存先を取得
async function getStorageProvider(
  supabase: SupabaseClient,
  eventId: string,
) {
  const { data, error } = await supabase
    .from("events")
    .select("storage_provider")
    .eq("id", eventId)
    .single();

  if (error) {
    throw error;
  }

  // 既存イベントとの互換性を考慮
  return data.storage_provider ?? "supabase";
}

// 写真の表示URLを生成
async function getPhotoImageUrl(
  supabase: SupabaseClient,
  storageProvider: string,
  storagePath: string,
) {
  if (storageProvider === "r2") {
    return getSignedDownloadUrl({
      key: storagePath,
      expiresIn: 3600,
    });
  }

  return supabase.storage
    .from("events")
    .getPublicUrl(storagePath)
    .data.publicUrl;
}

type OrderedPhotoRow = {
  id: string;
  guest_name: string | null;
  storage_path: string;
  thumbnail_path?: string | null;
  created_at: string;
};

async function getAllPhotosInOrder(
  supabase: SupabaseClient,
  eventId: string,
  sort: PhotoSortOrder = "newest",
  guestNames: string[] = [],
): Promise<OrderedPhotoRow[]> {
  const pageSize = 60;
  const photos: OrderedPhotoRow[] = [];
  let page = 1;

  while (true) {
    const { data, error } = await supabase.rpc(
      "get_event_photos",
      {
        p_event_id: eventId,
        p_page: page,
        p_page_size: pageSize,
        p_sort: sort,
        p_guest_names: guestNames,
      },
    );

    if (error) {
      throw error;
    }

    const pagePhotos = (data ?? []) as OrderedPhotoRow[];
    photos.push(...pagePhotos);

    if (pagePhotos.length < pageSize) {
      return photos;
    }

    page += 1;
  }
}

// ========================================
// 写真範囲取得
// ========================================

const PHOTO_BATCH_SIZE = 30;
const EVENT_PREVIEW_SIZE = 12;

export async function getPhotosRange(
  eventId: string,
  offset: number,
  limit: number,
  sort: PhotoSortOrder = "newest",
  guestNames: string[] = [],
  batchSize = PHOTO_BATCH_SIZE,
): Promise<PhotoListItem[]> {
  const supabase = await createClient();
  const segments: { page: number; start: number; count: number }[] = [];
  let currentOffset = offset;
  let remaining = limit;

  while (remaining > 0) {
    const page = Math.floor(currentOffset / batchSize) + 1;
    const start = currentOffset % batchSize;
    const count = Math.min(remaining, batchSize - start);
    segments.push({ page, start, count });
    currentOffset += count;
    remaining -= count;
  }

  const [storageProvider, results] = await Promise.all([
    getStorageProvider(supabase, eventId),
    Promise.all(segments.map((segment) =>
      supabase.rpc("get_event_photos", {
        p_event_id: eventId,
        p_page: segment.page,
        p_page_size: batchSize,
        p_sort: sort,
        p_guest_names: guestNames,
      }),
    )),
  ]);

  const rows: (OrderedPhotoRow & { like_count?: number | string })[] = [];
  results.forEach((result, index) => {
    if (result.error) throw result.error;
    const segment = segments[index];
    rows.push(...((result.data ?? []) as typeof rows).slice(
      segment.start,
      segment.start + segment.count,
    ));
  });

  return Promise.all(rows.map(async (photo) => ({
    id: photo.id,
    guest_name: photo.guest_name,
    image_url: await getPhotoImageUrl(supabase, storageProvider, photo.storage_path),
    thumbnail_url: photo.thumbnail_path
      ? await getPhotoImageUrl(supabase, storageProvider, photo.thumbnail_path)
      : undefined,
    created_at: photo.created_at,
    like_count: Number(photo.like_count ?? 0),
  })));
}

export async function getPhotosPreview(
  eventId: string,
): Promise<{ photos: PhotoListItem[]; totalCount: number }> {
  const supabase = await createClient();
  const [photos, countResult] = await Promise.all([
    getPhotosRange(eventId, 0, EVENT_PREVIEW_SIZE, "newest", [], EVENT_PREVIEW_SIZE),
    supabase.from("photos").select("id", { count: "exact", head: true }).eq("event_id", eventId),
  ]);

  if (countResult.error) throw countResult.error;
  return { photos, totalCount: countResult.count ?? 0 };
}

// イベントトップとアップロード後のプレビュー用
export async function getPhotos(eventId: string): Promise<PhotoListItem[]> {
  return getPhotosRange(eventId, 0, EVENT_PREVIEW_SIZE, "newest", [], EVENT_PREVIEW_SIZE);
}

// ========================================
// 写真一覧取得
// ページング・並び替え対応
// ========================================
export async function getPhotosPaginated(
  eventId: string,
  page: number,
  pageSize: number = 60,
  sort: PhotoSortOrder = "newest",
  guestNames: string[] = []
){
  const supabase = await createClient();

  const [storageProviderResult, photosResult, countResult] = await Promise.all([
    getStorageProvider(supabase, eventId),
    supabase.rpc("get_event_photos", {
      p_event_id: eventId,
      p_page: page,
      p_page_size: pageSize,
      p_sort: sort,
      p_guest_names: guestNames,
    }),
    supabase.from("photos").select("id", { count: "exact", head: true }).eq("event_id", eventId),
  ]);
  const storageProvider = storageProviderResult;
  const { data, error } = photosResult;

  if (error) {
    throw error;
  }

  const photos: PhotoListItem[] = await Promise.all(
    (data ?? []).map(async (photo: {
      id: string;
      guest_name: string | null;
      storage_path: string;
      thumbnail_path?: string | null;
      created_at: string;
      like_count: number | string;
    }) => ({
      id: photo.id,
      guest_name: photo.guest_name,
      image_url: await getPhotoImageUrl(
        supabase,
        storageProvider,
        photo.storage_path,
      ),
      thumbnail_url: photo.thumbnail_path
        ? await getPhotoImageUrl(
            supabase,
            storageProvider,
            photo.thumbnail_path,
          )
        : undefined,
      created_at: photo.created_at,
      like_count: Number(photo.like_count ?? 0),
    })),
  );

  const { count, error: countError } = countResult;
  if (countError) {
    throw countError;
  }

  return {
    photos,
    totalCount: count ?? 0,
  };
}


// ========================================
// ゲスト別写真枚数取得
// ========================================

export async function getGuestPhotoCounts(
  eventId: string
): Promise<Record<string, number>> {
  const supabase = await createClient();

  const { data, error } = await supabase.rpc(
    "get_event_photo_guest_counts",
    {
      p_event_id: eventId,
    }
  );

  if (error) {
    throw error;
  }

  const counts: Record<string, number> = {};

  (data ?? []).forEach(
    (row: {
      guest_name: string;
      photo_count: number | string;
    }) => {
      counts[row.guest_name] = Number(
        row.photo_count
      );
    }
  );

  return counts;
}


// ========================================
// 一括保存用 写真一覧取得
// フィルター条件に一致する写真を全件取得
// ========================================

export async function getPhotosForBulkDownload(
  eventId: string,
  guestNames: string[] = [],
  sort: PhotoSortOrder = "newest",
) {
  const supabase = await createClient();

  return getAllPhotosInOrder(
    supabase,
    eventId,
    sort,
    guestNames,
  );
}
