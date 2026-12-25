"use client";

import { Heart } from "lucide-react";

type Props = {
  liked: boolean;
  count: number;
  processing: boolean;
  onToggle: () => void;
};

export default function LikeButton({ liked, count, processing, onToggle }: Props) {
  function handleLike(event: React.MouseEvent) {
    event.stopPropagation();
    onToggle();
  }

  return (
    <button
      type="button"
      onClick={handleLike}
      disabled={processing}
      aria-label={
        liked
          ? "いいねを取り消す"
          : "いいねする"
      }
      className="
        flex
        items-center
        gap-1
        rounded-full
        bg-white/90
        px-2
        py-1
        text-sm
        font-medium
        shadow-sm
        transition
        active:scale-90
        disabled:opacity-60
      "
    >
      <Heart
        className={`
          h-5
          w-5
          transition
          ${
            liked
              ? "fill-red-500 text-red-500"
              : "text-zinc-700"
          }
        `}
      />

      <span
        className="
          text-zinc-800
        "
      >
        {count}
      </span>
    </button>
  );
}
