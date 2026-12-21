"use client";

import { useEffect, useState } from "react";
import { ArrowUp } from "lucide-react";

export default function ScrollToTopButton() {
  const [isVisible, setIsVisible] = useState(false);

  useEffect(() => {
    const updateVisibility = () => setIsVisible(window.scrollY > 400);
    updateVisibility();
    window.addEventListener("scroll", updateVisibility, { passive: true });
    return () => window.removeEventListener("scroll", updateVisibility);
  }, []);

  if (!isVisible) return null;

  return (
    <button
      type="button"
      aria-label="画面最上部へ戻る"
      title="画面最上部へ戻る"
      onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
      className="fixed bottom-5 right-4 z-40 flex h-11 w-11 items-center justify-center rounded-full bg-black text-white shadow-lg transition hover:bg-zinc-800 active:scale-95 sm:bottom-8 sm:right-8"
    >
      <ArrowUp className="h-5 w-5" aria-hidden="true" />
    </button>
  );
}
