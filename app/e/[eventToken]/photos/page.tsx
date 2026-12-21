import Link from "next/link";

import { getEventByToken } from "@/services/event.service";
import {
  getPhotosPaginated,
  getGuestPhotoCounts,
} from "@/services/photo.service";
import PhotoList from "@/components/gallery/PhotoList";
import ScrollToTopButton from "@/components/gallery/ScrollToTopButton";
import { Link as LinkIcon, CircleHelp } from "lucide-react";
import { ArrowLeft } from "lucide-react";


export const dynamic = "force-dynamic";

type Props = {
  params: Promise<{
    eventToken: string;
  }>;
  searchParams: Promise<{
    page?: string;
    pageSize?: string;
    sort?: string;
    guest?: string | string[];
  }>;
};

const DEFAULT_PAGE_SIZE = 60;
const ALLOWED_PAGE_SIZES = [30, 60, 90, 120, 150] as const;

export default async function PhotosPage({
  params,
  searchParams,
}: Props) {
  const { eventToken } = await params;
  const {page: pageParam, pageSize: pageSizeParam, sort: sortParam, guest: guestParam} = await searchParams;

  const page = Math.max(1, Number(pageParam) || 1);
  const requestedPageSize = Number(pageSizeParam);
  const pageSize = ALLOWED_PAGE_SIZES.includes(requestedPageSize as (typeof ALLOWED_PAGE_SIZES)[number])
    ? requestedPageSize
    : DEFAULT_PAGE_SIZE;

  const sort = sortParam === "oldest" || sortParam === "likes"
    ? sortParam
    : "newest";
  
  const guestNames =
    guestParam === undefined
      ? []
      : Array.isArray(guestParam)
        ? guestParam
        : [guestParam];

  const event = await getEventByToken(eventToken);

  const createPageUrl = (targetPage: number) => {
    const params = new URLSearchParams();

    params.set("page", String(targetPage));

    if (pageSize !== DEFAULT_PAGE_SIZE) {
      params.set("pageSize", String(pageSize));
    }

    if (sort !== "newest") {
      params.set("sort", sort);
    }

    guestNames.forEach((guestName) => {
      params.append("guest", guestName);
    });

    return `/e/${eventToken}/photos?${params.toString()}`;
  };

  if (!event) {
    return (
      <main className="mx-auto max-w-6xl px-4 py-8">
        <h1 className="text-2xl font-bold">
          イベントが見つかりません
        </h1>
      </main>
    );
  }

  const [{ photos, totalCount }, guestPhotoCounts] = await Promise.all([
    getPhotosPaginated(event.id, page, pageSize, sort, guestNames),
    getGuestPhotoCounts(event.id),
  ]);

  const totalPages = Math.ceil(totalCount / pageSize);

  const pageNumbers: (number | "ellipsis")[] = [];

  if (totalPages <= 7) {
    for (let i = 1; i <= totalPages; i++) {
      pageNumbers.push(i);
    }
  } else {
    pageNumbers.push(1);

    if (page > 4) {
      pageNumbers.push("ellipsis");
    }

    const start = Math.max(2, page - 1);
    const end = Math.min(
      totalPages - 1,
      page + 1
    );

    for (let i = start; i <= end; i++) {
      pageNumbers.push(i);
    }

    if (page < totalPages - 3) {
      pageNumbers.push("ellipsis");
    }

    pageNumbers.push(totalPages);
  }

  return (
    <main className="min-h-screen bg-gray-50">

      <header className="sticky top-0 z-20 border-b border-zinc-200/80 bg-zinc-50/90 backdrop-blur">
        <div className="mx-auto flex h-15 max-w-2xl items-center px-4">
          <Link
            href={`/e/${eventToken}`}
            className="flex items-center gap-1.5 text-sm font-medium text-zinc-700 transition-colors hover:text-zinc-950"
          >
            <ArrowLeft className="h-4 w-4" />
            イベントに戻る
          </Link>
        </div>
      </header>
      
      <div className="mx-auto max-w-6xl space-y-8 px-4 py-8">

        <section className="py-4">
          <h1 className="text-2xl font-bold">
            写真一覧
          </h1>

          <p className="mt-2 text-sm text-muted-foreground">
            {event.name}
          </p>
        </section>

        {/* Action Buttons */}
        <div className="fixed right-4 top-2 z-40 flex items-center gap-2">
          {/* Guide */}
          <Link
            href={`/e/${eventToken}/guide`}
            aria-label="ShutterChanceの使い方"
            className="inline-flex items-center gap-2 rounded-full bg-white px-4 py-3 text-sm font-medium text-gray-900 shadow-md ring-1 ring-gray-200 transition hover:bg-gray-50 active:scale-95"
          >
            <CircleHelp className="h-4 w-4" />
            <span>使い方</span>
          </Link>

          {/* Share */}
          <Link
            href={`/share/${eventToken}`}
            aria-label="イベントを共有"
            className="inline-flex items-center gap-2 rounded-full bg-black px-4 py-3 text-sm font-medium text-white shadow-md transition hover:bg-gray-800 active:scale-95"
          >
            <LinkIcon className="h-4 w-4" />
            <span>共有</span>
          </Link>
        </div>

        <PhotoList
          photos={photos}
          showFilter
          eventToken={eventToken}
          guestPhotoCounts={guestPhotoCounts}
          totalPhotoCount={totalCount}
          pageSize={pageSize}
          showPageSizeSelector
        />

        {totalPages > 1 && (
          <div className="flex items-center justify-center gap-2">

            {/* 前へ */}
            {page > 1 ? (
              <Link
                href={createPageUrl(page - 1)}
                className="
                  px-3
                  py-2
                  text-sm
                  font-medium
                  text-blue-600
                "
              >
                ← 前へ
              </Link>
            ) : (
              <span
                className="
                  px-3
                  py-2
                  text-sm
                  text-muted-foreground
                "
              >
                ← 前へ
              </span>
            )}

            {/* ページ番号 */}
            {pageNumbers.map((pageNumber, index) => {
              if (pageNumber === "ellipsis") {
                return (
                  <span
                    key={`ellipsis-${index}`}
                    className="
                      flex
                      h-9
                      w-9
                      items-center
                      justify-center
                      text-sm
                      text-muted-foreground
                    "
                  >
                    …
                  </span>
                );
              }

              return (
                <Link
                  key={pageNumber}
                  href={createPageUrl(pageNumber)}
                  className={`
                    flex
                    h-9
                    w-9
                    items-center
                    justify-center
                    rounded-full
                    text-sm
                    font-medium
                    ${
                      pageNumber === page
                        ? "bg-blue-600 text-white"
                        : "text-blue-600 hover:bg-blue-50"
                    }
                  `}
                >
                  {pageNumber}
                </Link>
              );
            })}

            {/* 次へ */}
            {page < totalPages ? (
              <Link
                href={createPageUrl(page + 1)}
                className="
                  px-3
                  py-2
                  text-sm
                  font-medium
                  text-blue-600
                "
              >
                次へ →
              </Link>
            ) : (
              <span
                className="
                  px-3
                  py-2
                  text-sm
                  text-muted-foreground
                "
              >
                次へ →
              </span>
            )}

          </div>
        )}

        <ScrollToTopButton />
      </div>
    </main>
  );
}
