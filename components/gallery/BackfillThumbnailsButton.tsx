"use client";

import { useState } from "react";
import { Images } from "lucide-react";

type Props = { eventToken: string; storageProvider: string };

export default function BackfillThumbnailsButton({ eventToken, storageProvider }: Props) {
  const [running, setRunning] = useState(false);
  const [processed, setProcessed] = useState(0);
  const [message, setMessage] = useState("");

  async function handleStart() {
    if (running || storageProvider !== "r2") return;
    if (!window.confirm("このイベントの既存写真について、未作成のサムネイルを順に作成します。続けますか？")) return;
    setRunning(true);
    setProcessed(0);
    setMessage("");
    let totalProcessed = 0;
    try {
      while (true) {
        const response = await fetch(`/api/events/${eventToken}`, { method: "POST" });
        const data = await response.json();
        if (!response.ok || !data.success) throw new Error(data.error ?? "処理に失敗しました。");
        totalProcessed += data.processed;
        setProcessed(totalProcessed);
        if (data.remaining === 0) {
          setMessage(`完了しました。${totalProcessed}枚のサムネイルを作成しました。`);
          break;
        }
        if (data.processed === 0 || data.failed > 0) {
          setMessage(`${totalProcessed}枚を作成しました。残り${data.remaining}枚で失敗がありました。時間をおいて再実行できます。`);
          break;
        }
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "処理に失敗しました。");
    } finally {
      setRunning(false);
    }
  }

  if (storageProvider !== "r2") return null;
  return (
    <div className="flex flex-col items-end gap-1">
      <button type="button" onClick={handleStart} disabled={running} className="inline-flex items-center gap-2 rounded-full border border-gray-200 bg-white px-3 py-2 text-sm font-medium text-gray-700 shadow-sm transition hover:bg-gray-50 disabled:opacity-60">
        <Images className="h-4 w-4" />
        {running ? `作成中 ${processed}枚` : "既存写真のサムネイルを作成"}
      </button>
      {message && <p role="status" className="max-w-sm text-right text-xs text-gray-500">{message}</p>}
    </div>
  );
}
