"use client";

import { Check } from "lucide-react";

type Props = {
  open: boolean;
  currentPageSize: number;
  onClose: () => void;
  onChange: (pageSize: number) => void;
};

const options = [30, 60, 90, 120, 150];

export default function PhotoPageSizeSheet({
  open,
  currentPageSize,
  onClose,
  onChange,
}: Props) {
  if (!open) {
    return null;
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/40"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-t-2xl bg-white p-5 pb-8 shadow-xl"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="mb-5 flex items-center justify-between">
          <h3 className="text-lg font-bold">
            1ページあたりの表示枚数
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="text-sm font-medium text-muted-foreground active:opacity-60"
          >
            閉じる
          </button>
        </div>

        <div className="space-y-1">
          {options.map((option) => {
            const selected = currentPageSize === option;

            return (
              <button
                key={option}
                type="button"
                aria-pressed={selected}
                onClick={() => onChange(option)}
                className="flex w-full items-center justify-between rounded-xl px-4 py-3.5 text-left transition hover:bg-zinc-50 active:bg-zinc-100"
              >
                <span className={`text-sm ${selected ? "font-semibold text-blue-600" : "text-zinc-900"}`}>
                  {option}枚
                </span>
                {selected && <Check className="h-5 w-5 text-blue-600" />}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
