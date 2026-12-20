type Props = { organizerMode?: boolean };

export default function PhotoListLoading({ organizerMode = false }: Props) {
  return (
    <main className="min-h-screen bg-gray-50" aria-busy="true" aria-label="写真一覧を読み込み中">
      <header className="sticky top-0 z-20 border-b border-gray-200/80 bg-gray-50/90">
        <div className="mx-auto flex h-16 max-w-6xl items-center px-4">
          <div className="h-4 w-32 animate-pulse rounded bg-gray-200" />
        </div>
      </header>
      <div className="mx-auto max-w-6xl space-y-8 px-4 py-8">
        <section className="space-y-3 py-4">
          <div className="h-8 w-44 animate-pulse rounded bg-gray-200" />
          <div className="h-4 w-56 animate-pulse rounded bg-gray-200" />
          {organizerMode && <div className="h-14 w-full animate-pulse rounded-xl bg-white" />}
        </section>
        <div className="grid grid-cols-3 gap-1 sm:gap-2">
          {Array.from({ length: 18 }, (_, index) => (
            <div key={index} className="aspect-square animate-pulse rounded-sm bg-gray-200" />
          ))}
        </div>
      </div>
    </main>
  );
}
