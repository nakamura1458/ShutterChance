"use client";

import { useEffect, useState } from "react";
import {
  useRouter,
  useSearchParams,
} from "next/navigation";
import {
  CheckSquare,
  ChevronDown,
  Grid3X3,
  Square,
} from "lucide-react";

import PhotoCard from "./PhotoCard";
import FullscreenPhotoViewer from "./FullscreenPhotoViewer";

import PhotoFilterButton from "./filter/PhotoFilterButton";
import PhotoFilterSheet from "./filter/PhotoFilterSheet";
import PhotoSelectionBar from "./selection/PhotoSelectionBar";

import { usePhotoFilter } from "@/hooks/usePhotoFilter";
import { usePhotoSelection } from "@/hooks/usePhotoSelection";
import type { PhotoSortOrder } from "@/hooks/usePhotoSort";
import type { PhotoListItem } from "@/types/photo";
import { deletePhotos } from "@/app/dashboard/events/[eventToken]/photos/actions";
import PhotoSortButton from "./sort/PhotoSortButton";
import PhotoSortSheet from "./sort/PhotoSortSheet";
import PhotoPageSizeSheet from "./PhotoPageSizeSheet";
import PhotoBulkDownloadButton from "./PhotoBulkDownloadButton";

type Props = {
  photos: PhotoListItem[];
  showFilter?: boolean;
  eventToken: string;
  guestPhotoCounts?: Record<string, number>;
  totalPhotoCount: number;
  pageSize?: number;
  showPageSizeSelector?: boolean;
  organizerMode?: boolean;
};

export default function PhotoList({
  photos,
  showFilter = false,
  eventToken,
  guestPhotoCounts,
  totalPhotoCount,
  pageSize = 60,
  showPageSizeSelector = false,
  organizerMode = false,
}: Props) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const photosBasePath = organizerMode
    ? `/dashboard/events/${eventToken}/photos`
    : `/e/${eventToken}/photos`;

  const selectedGuestsFromUrl = searchParams.getAll("guest");

  const bulkDownloadGuestNames =
    Array.from(
      new Set(selectedGuestsFromUrl)
    );

  const bulkDownloadPhotoCount =
    bulkDownloadGuestNames.length === 0
      ? totalPhotoCount
      : bulkDownloadGuestNames.reduce(
          (total, guestName) =>
            total +
            (guestPhotoCounts?.[guestName] ?? 0),
          0
        );

  const urlFilterLabel =
    selectedGuestsFromUrl.length === 0
      ? "すべて"
      : selectedGuestsFromUrl.length === 1
        ? selectedGuestsFromUrl[0]
        : `${selectedGuestsFromUrl.length}人選択中`;

  // ========================================
  // Viewer
  // ========================================

  const [currentIndex, setCurrentIndex] =
    useState<number | null>(null);
  const [likedPhotoIds, setLikedPhotoIds] = useState<Set<string>>(() => new Set());

  useEffect(() => {
    let active = true;
    const photoIds = photos.map((photo) => photo.id);
    if (photoIds.length === 0) return;
    fetch(`/api/events/${eventToken}/likes?photoIds=${encodeURIComponent(photoIds.join(","))}`, { cache: "no-store" })
      .then(async (response) => {
        const data = await response.json();
        if (active && response.ok && data.success) setLikedPhotoIds(new Set(data.likedIds ?? []));
      })
      .catch((error) => console.error("Like info fetch error:", error));
    return () => { active = false; };
  }, [eventToken, photos]);

  // ========================================
  // Filter
  // ========================================

  const {
    selectedGuestNames,
    pendingGuestNames,
    filteredPhotos,
    isFilterOpen,
    pendingFilteredPhotoCount,
    openFilter,
    closeFilter,
    toggleGuest,
    selectAllGuests,
  } = usePhotoFilter(
    photos,
    guestPhotoCounts ?? {},
    totalPhotoCount
  );

  const allGuestNames = Object.keys(
    guestPhotoCounts ?? {}
  ).sort((a, b) =>
    a.localeCompare(b, "ja")
  );

  // ========================================
  // Sort
  // ========================================

  const [isSortOpen, setIsSortOpen] =
    useState(false);
  const [isPageSizeOpen, setIsPageSizeOpen] =
    useState(false);

  const sortFromUrl =
    (searchParams.get(
      "sort"
    ) as PhotoSortOrder) ?? "newest";

  const sortedPhotos = photos;

  const sortOrder = sortFromUrl;

  const sortLabel = {
    newest: "新しい順",
    oldest: "古い順",
    likes: "いいね数順",
  }[sortOrder];

  // ========================================
  // Sort change
  // ========================================

  const handleChangeSort = (
    newSort: PhotoSortOrder
  ) => {
    const params = new URLSearchParams();

    // ソート変更時は1ページ目
    params.set("page", "1");

    if (pageSize !== 60) params.set("pageSize", String(pageSize));

    // newestはデフォルトなのでURLに不要
    if (newSort !== "newest") {
      params.set("sort", newSort);
    }

    // 現在のフィルターを維持
    selectedGuestNames.forEach(
      (guestName) => {
        params.append(
          "guest",
          guestName
        );
      }
    );

    // Sheetを閉じる
    setIsSortOpen(false);

    // サーバー側で並び替えた結果を取得
    router.replace(
      `${photosBasePath}?${params.toString()}`,
      { scroll: false }
    );
  };

  // ========================================
  // Filter change
  // ========================================

  const handleApplyFilter = () => {
    const params = new URLSearchParams();

    // ページを1ページ目に戻す
    params.set("page", "1");

    if (pageSize !== 60) params.set("pageSize", String(pageSize));

    // 現在の並び順を維持
    if (sortOrder !== "newest") {
      params.set("sort", sortOrder);
    }

    // 選択したゲストをURLに追加
    pendingGuestNames.forEach(
      (guestName) => {
        params.append(
          "guest",
          guestName
        );
      }
    );

    // フィルター画面を閉じる
    closeFilter();

    // URLを更新
    router.push(
      `${photosBasePath}?${params.toString()}`
    );
  };

  // ========================================
  // Selection
  // ========================================
  const {
    selectionMode,
    selectedIds,
    isSaving,
    toggleSelection,
    enterSelectionMode,
    cancelSelection,
    toggleSelectAll,
    saveSelectedPhotos,
  } = usePhotoSelection(photos);

  const handleBulkDelete = async () => {
    if (selectedIds.length === 0) {
      return;
    }

    const confirmed = window.confirm(
      `${selectedIds.length}枚の写真を削除しますか？\n\n削除した写真は復元できません。`
    );

    if (!confirmed) {
      return;
    }

    const result = await deletePhotos(
      eventToken,
      selectedIds
    );

    if (!result.success) {
      window.alert(
        result.error ??
          "写真の削除に失敗しました。"
      );
      return;
    }

    cancelSelection();
    router.refresh();
  };

  // ========================================
  // Render
  // ========================================

  return (
    <section
      id="photo-list"
      className={`
        space-y-5
        ${selectionMode ? "pb-24" : ""}
      `}
    >
      {/* ======================================
          Header
      ====================================== */}

      <div className="flex items-center justify-between px-1">
        {selectionMode ? (
          <SelectionHeader
            selectedCount={selectedIds.length}
            onCancel={cancelSelection}
            onToggleAll={() =>
              toggleSelectAll(filteredPhotos)
            }
          />
        ) : (
          <NormalHeader
            photoCount={bulkDownloadPhotoCount}
            showFilter={showFilter}
            filterLabel={urlFilterLabel}
            hasFilter={
              selectedGuestsFromUrl.length > 0
            }
            onOpenFilter={() =>
              openFilter(
                selectedGuestsFromUrl
              )
            }
            onEnterSelection={
              enterSelectionMode
            }
            sortOrder={sortOrder}
            sortLabel={sortLabel}
            pageSize={pageSize}
            showPageSizeSelector={showPageSizeSelector}
            onOpenPageSize={() => setIsPageSizeOpen(true)}
            onOpenSort={() =>
              setIsSortOpen(true)
            }
            bulkDownload={
              <PhotoBulkDownloadButton
                eventToken={eventToken}
                guestNames={
                  bulkDownloadGuestNames
                }
                sortOrder={sortOrder}
                photoCount={
                  bulkDownloadPhotoCount
                }
              />
            }
          />
        )}
      </div>

      {/* ======================================
          Photo Grid
      ====================================== */}

      {sortedPhotos.length === 0 ? (
        <EmptyState />
      ) : (
        <div
          className="
            grid
            grid-cols-3
            gap-1
            sm:gap-2
          "
        >
          {sortedPhotos.map(
            (photo, index) => (
              <PhotoCard
                key={photo.id}
                photo={photo}
                likeInfo={{ liked: likedPhotoIds.has(photo.id), count: Number(photo.like_count ?? 0) }}
                eventToken={eventToken}
                selectionMode={selectionMode}
                selected={selectedIds.includes(
                  photo.id
                )}
                onClick={() => {
                  if (selectionMode) {
                    toggleSelection(
                      photo.id
                    );
                    return;
                  }

                  setCurrentIndex(index);
                }}
              />
            )
          )}
        </div>
      )}

      {/* ======================================
          Fullscreen Viewer
      ====================================== */}

      {currentIndex !== null && (
        <FullscreenPhotoViewer
          photos={sortedPhotos}
          currentIndex={currentIndex}
          eventToken={eventToken}
          organizerMode={organizerMode}
          onPrevious={() =>
            setCurrentIndex((prev) =>
              prev !== null && prev > 0
                ? prev - 1
                : prev
            )
          }
          onNext={() =>
            setCurrentIndex((prev) =>
              prev !== null &&
              prev <
                sortedPhotos.length - 1
                ? prev + 1
                : prev
            )
          }
          onClose={() =>
            setCurrentIndex(null)
          }
        />
      )}

      {/* ======================================
          Filter Sheet
      ====================================== */}

      {showFilter && (
        <PhotoFilterSheet
          open={isFilterOpen}
          guestNames={allGuestNames}
          guestPhotoCounts={
            guestPhotoCounts ?? {}
          }
          pendingGuestNames={
            pendingGuestNames
          }
          pendingPhotoCount={
            pendingFilteredPhotoCount
          }
          totalPhotoCount={
            totalPhotoCount
          }
          onClose={closeFilter}
          onToggleGuest={toggleGuest}
          onSelectAll={selectAllGuests}
          onApply={handleApplyFilter}
        />
      )}

      {/* ======================================
          Sort Sheet
      ====================================== */}

      <PhotoSortSheet
        open={isSortOpen}
        currentSort={sortOrder}
        onClose={() =>
          setIsSortOpen(false)
        }
        onChange={handleChangeSort}
      />

      <PhotoPageSizeSheet
        open={isPageSizeOpen}
        currentPageSize={pageSize}
        onClose={() => setIsPageSizeOpen(false)}
        onChange={(value) => {
          const params = new URLSearchParams(searchParams.toString());
          params.set("page", "1");
          if (value === 60) params.delete("pageSize");
          else params.set("pageSize", String(value));
          setIsPageSizeOpen(false);
          router.push(`${photosBasePath}?${params.toString()}`, { scroll: false });
        }}
      />

      {/* ======================================
          Selection Bar
      ====================================== */}
      {selectionMode && (
        <PhotoSelectionBar
          selectedCount={selectedIds.length}
          isSaving={isSaving}
          organizerMode={organizerMode}
          onSave={saveSelectedPhotos}
          onDelete={
            organizerMode
              ? handleBulkDelete
              : undefined
          }
        />
      )}
    </section>
  );
}

// ==========================================
// Normal Header
// ==========================================

type NormalHeaderProps = {
  photoCount: number;
  showFilter: boolean;
  filterLabel: string;
  hasFilter: boolean;
  onOpenFilter: () => void;
  onEnterSelection: () => void;
  sortOrder: PhotoSortOrder;
  sortLabel: string;
  pageSize: number;
  showPageSizeSelector: boolean;
  onOpenPageSize: () => void;
  onOpenSort: () => void;
  bulkDownload: React.ReactNode;
};

function NormalHeader({
  photoCount,
  showFilter,
  filterLabel,
  hasFilter,
  onOpenFilter,
  onEnterSelection,
  sortOrder,
  sortLabel,
  pageSize,
  showPageSizeSelector,
  onOpenPageSize,
  onOpenSort,
  bulkDownload,
}: NormalHeaderProps) {
  return (
    <>
      <h2
        className="
          text-xl
          font-bold
          tracking-tight
        "
      >
        📸 Gallery
      </h2>

      <div
        className="
          flex
          items-center
          gap-2
        "
      >
        {showFilter && (
          <PhotoFilterButton
            label={filterLabel}
            active={hasFilter}
            onClick={onOpenFilter}
          />
        )}

        {showPageSizeSelector && (
          <button
            type="button"
            aria-label={`1ページあたりの表示枚数: ${pageSize}枚`}
            onClick={onOpenPageSize}
            className="inline-flex items-center justify-center gap-1 rounded-full border border-zinc-200 bg-white p-2 text-xs font-medium text-zinc-700 shadow-sm transition hover:bg-zinc-50 active:scale-95 sm:gap-1.5 sm:px-3 sm:py-1.5"
          >
            <Grid3X3 size={16} aria-hidden="true" />
            <span>{pageSize}枚</span>
            <ChevronDown size={12} aria-hidden="true" className="text-muted-foreground" />
          </button>
        )}

        {showFilter && (
          <PhotoSortButton
            label={sortLabel}
            active={
              sortOrder !== "newest"
            }
            onClick={onOpenSort}
          />
        )}

        {hasFilter && (
          <p
            className="
              whitespace-nowrap
              text-sm
              text-muted-foreground
            "
          >
            {photoCount} 枚
          </p>
        )}

        {bulkDownload}

        <button
          type="button"
          onClick={onEnterSelection}
          aria-label="写真を選択"
          title="写真を選択"
          className="
            flex
            items-center
            justify-center
            rounded-full
            p-2
            text-sm
            font-medium
            text-blue-600
            transition
            active:opacity-60
            sm:gap-1
            sm:p-0
          "
        >
          <CheckSquare size={16} />
          <span className="hidden sm:inline">選択</span>
        </button>
      </div>
    </>
  );
}

// ==========================================
// Selection Header
// ==========================================

type SelectionHeaderProps = {
  selectedCount: number;
  onCancel: () => void;
  onToggleAll: () => void;
};

function SelectionHeader({
  selectedCount,
  onCancel,
  onToggleAll,
}: SelectionHeaderProps) {
  return (
    <>
      <button
        type="button"
        onClick={onCancel}
        className="
          text-sm
          font-medium
          text-muted-foreground
          transition
          active:opacity-60
        "
      >
        キャンセル
      </button>

      <p
        className="
          text-sm
          font-semibold
        "
      >
        {selectedCount}枚選択中
      </p>

      <button
        type="button"
        onClick={onToggleAll}
        className="
          flex
          items-center
          gap-1
          text-sm
          font-medium
          text-blue-600
          transition
          active:opacity-60
        "
      >
        {selectedCount > 0 ? (
          <>
            <Square size={16} />
            すべて解除
          </>
        ) : (
          <>
            <CheckSquare size={16} />
            すべて選択
          </>
        )}
      </button>
    </>
  );
}

// ==========================================
// Empty State
// ==========================================

function EmptyState() {
  return (
    <p
      className="
        py-12
        text-center
        text-sm
        text-muted-foreground
      "
    >
      写真がありません
    </p>
  );
}
