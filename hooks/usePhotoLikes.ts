"use client";

import { useEffect, useRef, useState } from "react";
import type { PhotoListItem } from "@/types/photo";

type LikeInfo = {
  liked: boolean;
  count: number;
  ready: boolean;
  processing: boolean;
};

function safeCount(value: unknown): number {
  const count = Number(value ?? 0);
  return Number.isFinite(count) ? Math.max(0, Math.trunc(count)) : 0;
}

export function usePhotoLikes(eventToken: string, photos: PhotoListItem[]) {
  const [entries, setEntries] = useState<Record<string, LikeInfo>>({});
  const entriesRef = useRef(entries);
  const postQueue = useRef<Promise<void>>(Promise.resolve());

  function update(key: string, info: LikeInfo) {
    const next = { ...entriesRef.current, [key]: info };
    entriesRef.current = next;
    setEntries(next);
  }

  const keyFor = (id: string) => `${eventToken}:${id}`;
  function getInfo(photo: PhotoListItem): LikeInfo {
    return entries[keyFor(photo.id)] ?? {
      liked: false,
      count: safeCount(photo.like_count),
      ready: false,
      processing: false,
    };
  }

  useEffect(() => {
    let active = true;
    const missing = photos.filter((photo) => !entriesRef.current[`${eventToken}:${photo.id}`]?.ready);
    async function load() {
      for (let i = 0; i < missing.length; i += 60) {
        const batch = missing.slice(i, i + 60);
        try {
          const ids = batch.map((photo) => photo.id).join(",");
          const response = await fetch(`/api/events/${eventToken}/likes?photoIds=${encodeURIComponent(ids)}`, { cache: "no-store" });
          const data = await response.json();
          if (!active || !response.ok || !data.success || !Array.isArray(data.likedIds)) continue;
          const likedIds = new Set<string>(data.likedIds);
          for (const photo of batch) {
            const key = `${eventToken}:${photo.id}`;
            // A click or a newer request may already have updated this photo.
            if (!entriesRef.current[key]) {
              update(key, {
                liked: likedIds.has(photo.id),
                count: safeCount(photo.like_count),
                ready: true,
                processing: false,
              });
            }
          }
        } catch (error) {
          console.error("Like info fetch error:", error);
        }
      }
    }
    void load();
    return () => { active = false; };
  }, [eventToken, photos]);

  async function toggleLike(photo: PhotoListItem) {
    const key = keyFor(photo.id);
    const before = entriesRef.current[key] ?? {
      liked: false,
      count: safeCount(photo.like_count),
      ready: false,
      processing: false,
    };
    if (before.processing) return;
    // Lock synchronously, including while resolving an initial failed fetch.
    update(key, { ...before, processing: true });
    let snapshot = before;
    try {
      if (!snapshot.ready) {
        const response = await fetch(`/api/events/${eventToken}/likes?photoId=${encodeURIComponent(photo.id)}`, { cache: "no-store" });
        const data = await response.json();
        if (!response.ok || !data.success || typeof data.liked !== "boolean") throw new Error("Like info fetch failed");
        snapshot = { liked: data.liked, count: safeCount(data.count), ready: true, processing: false };
      }
      const liked = !snapshot.liked;
      update(key, {
        liked,
        count: safeCount(snapshot.count + (liked ? 1 : -1)),
        ready: true,
        processing: true,
      });
      // Serialize writes so the first response establishes the guest cookie
      // before another photo is liked.
      const post = postQueue.current.then(() => fetch(`/api/events/${eventToken}/likes`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ photoId: photo.id }),
      }));
      postQueue.current = post.then(() => undefined, () => undefined);
      const response = await post;
      const data = await response.json();
      if (!response.ok || !data.success || typeof data.liked !== "boolean") throw new Error("Like update failed");
      const confirmed = {
        liked: data.liked,
        count: safeCount(snapshot.count + (data.liked === snapshot.liked ? 0 : data.liked ? 1 : -1)),
        ready: true,
        processing: true,
      };
      update(key, confirmed);
      // Refresh the count from the database, including other guests' changes.
      try {
        const latest = await fetch(`/api/events/${eventToken}/likes?photoId=${encodeURIComponent(photo.id)}`, { cache: "no-store" });
        const info = await latest.json();
        if (!latest.ok || !info.success || typeof info.liked !== "boolean") throw new Error("Like refresh failed");
        update(key, { liked: info.liked, count: safeCount(info.count), ready: true, processing: false });
      } catch {
        update(key, { ...confirmed, processing: false });
      }
    } catch (error) {
      console.error("Like error:", error);
      update(key, { ...snapshot, processing: true });
      // A lost response can follow a successful write. Read the actual state.
      try {
        const response = await fetch(`/api/events/${eventToken}/likes?photoId=${encodeURIComponent(photo.id)}`, { cache: "no-store" });
        const data = await response.json();
        if (!response.ok || !data.success || typeof data.liked !== "boolean") throw new Error("Like reconciliation failed");
        update(key, { liked: data.liked, count: safeCount(data.count), ready: true, processing: false });
      } catch {
        update(key, { ...snapshot, processing: false });
      }
    }
  }

  return { getInfo, toggleLike };
}
