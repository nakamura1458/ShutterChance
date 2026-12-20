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
// 写真一覧取得
// イベントトップ用
// ========================================

export async function getPhotos(
  eventId: string
): Promise<PhotoListItem[]> {
  const supabase = await createClient();

  const [storageProvider, photos] = await Promise.all([
    getStorageProvider(supabase, eventId),
    getAllPhotosInOrder(supabase, eventId),
  ]);

  return Promise.all(
    photos.map(async (photo) => ({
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
      like_count: 0,
    })),
  );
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
