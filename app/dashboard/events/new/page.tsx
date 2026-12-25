"use client";

import {
  FormEvent,
  Suspense,
  useEffect,
  useState,
} from "react";

import {
  useRouter,
  useSearchParams,
} from "next/navigation";
import PlanSelector from "@/components/dashboard/PlanSelector";

import {
  createEvent,
  getCurrentUserPermissions,
  getEventPlans,
} from "@/actions/event.actions";

const MAX_EVENT_DURATION_DAYS = 14;

// ----------------------------------------
// 今日の日付を YYYY-MM-DD で取得
// ----------------------------------------
function getTodayDate() {
  const now = new Date();

  const year = now.getFullYear();
  const month = String(
    now.getMonth() + 1,
  ).padStart(2, "0");
  const day = String(
    now.getDate(),
  ).padStart(2, "0");

  return `${year}-${month}-${day}`;
}

// ----------------------------------------
// 開始日から最大終了日を取得
// ----------------------------------------
function getMaxDate(startDate: string) {
  if (!startDate) {
    return "";
  }

  const date = new Date(
    `${startDate}T00:00:00`,
  );

  if (Number.isNaN(date.getTime())) {
    return "";
  }

  date.setDate(
    date.getDate() +
      MAX_EVENT_DURATION_DAYS,
  );

  const year = date.getFullYear();
  const month = String(
    date.getMonth() + 1,
  ).padStart(2, "0");
  const day = String(
    date.getDate(),
  ).padStart(2, "0");

  return `${year}-${month}-${day}`;
}

function NewEventPageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();

  // プラン
  const [plan, setPlan] = useState("standard");

  const [plans, setPlans] = useState<Awaited<ReturnType<typeof getEventPlans>>>([]);

  // 基本情報
  const [name, setName] = useState("");

  // イベント開始日
  const minDate = getTodayDate();
  const [eventStartDate, setEventStartDate] = useState(minDate);

  const [eventDeadline, setEventDeadline] = useState(getMaxDate(minDate));

  // 状態
  const [error, setError] = useState("");

  const [loading, setLoading] = useState(false);

  // 開発者権限
  const [isDeveloper, setIsDeveloper] = useState(false);

  // 日付
  const maxEventDate = getMaxDate(eventStartDate);

  // イベント作成
  async function handleCreateEvent(
    event: FormEvent<HTMLFormElement>,
  ) {
    event.preventDefault();

    setError("");
    setLoading(true);

    // 基本バリデーション
    const trimmedName = name.trim();

    if (!trimmedName) {
      setError(
        "イベント名を入力してください。",
      );
      setLoading(false);
      return;
    }

    if (!plan) {
      setError(
        "料金プランを選択してください。",
      );
      setLoading(false);
      return;
    }

    // イベント開始日
    if (!eventStartDate) {
      setError(
        "イベント開始日を設定してください。",
      );
      setLoading(false);
      return;
    }

    // 今日より前の日付は禁止
    if (eventStartDate < minDate) {
      setError(
        "イベント開始日は今日以降の日付を設定してください。",
      );
      setLoading(false);
      return;
    }

    // イベント終了日
    if (!eventDeadline) {
      setError(
        "イベント終了日を設定してください。",
      );
      setLoading(false);
      return;
    }

    if (eventDeadline) {
      // 開始日より前は禁止
      if (eventDeadline < eventStartDate) {
        setError(
          "イベント終了日は開始日以降の日付を設定してください。",
        );
        setLoading(false);
        return;
      }

      // 最大14日間
      if (maxEventDate && eventDeadline > maxEventDate) {
        setError(
          `イベント期間は最大${MAX_EVENT_DURATION_DAYS}日間です。`,
        );
        setLoading(false);
        return;
      }
    }

    // イベント作成
    try {
      // ----------------------------------------
      // 無料プラン or 開発者
      // → そのままイベント作成
      // ----------------------------------------
      if (plan === "free" || isDeveloper) {
        const result = await createEvent({
          name: trimmedName,
          plan,
          eventStartAt: eventStartDate,
          eventDeadline,
          skipPayment: isDeveloper,
        });

        console.log("選択プラン:", plan);
        console.log("作成イベント:", result.event);

        router.push("/dashboard");
        return;
      }

      // ----------------------------------------
      // 有料プラン
      // → Stripe Checkoutへ
      // → 決済成功後にWebhookでイベント作成
      // ----------------------------------------
      console.log("Stripe Checkout開始");

      const response = await fetch(
        "/api/stripe/checkout",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            name: trimmedName,
            planId: plan,
            eventStartAt: eventStartDate,
            eventDeadline,
          }),
        },
      );

      const checkout = await response.json();

      if (!response.ok || !checkout.url) {
        throw new Error(
          checkout.error ??
            "決済画面の作成に失敗しました。",
        );
      }

      window.location.href = checkout.url;
        } catch (err) {
      console.error(err);

      setError(
        err instanceof Error
          ? err.message
          : "イベントの作成に失敗しました。",
      );

      setLoading(false);
    }
  }

  useEffect(() => {
    const planFromQuery = searchParams.get("plan");

    if (planFromQuery) {
      // URL changes must update the editable selection.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setPlan(planFromQuery);
    }
  }, [searchParams]);

  // ----------------------------------------
  // 開発者権限取得
  // ----------------------------------------
  useEffect(() => {
    async function loadPermissions() {
      try {
        const permissions =
          await getCurrentUserPermissions();

        setIsDeveloper(
          permissions.isDeveloper,
        );
      } catch (error) {
        console.error(
          "権限取得エラー:",
          error,
        );

        setIsDeveloper(false);
      }
    }

    loadPermissions();
  }, []);

  // プラン取得
  useEffect(() => {
    async function loadPlans() {
      try {
        const data = await getEventPlans();

        setPlans(data);
      } catch (error) {
        console.error(error);

        setError(
          error instanceof Error
            ? error.message
            : "イベントプランの取得に失敗しました。",
        );
      }
    }

    loadPlans();
  }, []);

  return (
    <main className="min-h-screen bg-gray-50">
      <div className="mx-auto max-w-2xl px-6 py-10">
        {/* ---------------------------------------- */}
        {/* 戻る */}
        {/* ---------------------------------------- */}

        <button
          type="button"
          onClick={() =>
            router.push(
              "/dashboard",
            )
          }
          className="text-sm text-gray-500 transition hover:text-black"
        >
          ← ダッシュボードに戻る
        </button>

        <div className="mt-8 rounded-2xl bg-white p-8 shadow-sm">
          {/* ---------------------------------------- */}
          {/* Header */}
          {/* ---------------------------------------- */}

          <h1 className="text-2xl font-semibold">
            イベントを作成
          </h1>

          <p className="mt-2 text-sm text-gray-500">
            写真を集めるイベントを作成します。
          </p>

          <form
            onSubmit={
              handleCreateEvent
            }
            className="mt-8 space-y-6"
          >
            {/* ---------------------------------------- */}
            {/* イベント名 */}
            {/* ---------------------------------------- */}

            <div>
              <label
                htmlFor="name"
                className="mb-2 block text-sm font-medium text-gray-900"
              >
                イベント名
              </label>

              <input
                id="name"
                type="text"
                value={name}
                onChange={(event) =>
                  setName(
                    event.target.value,
                  )
                }
                placeholder="例：結婚式"
                required
                className="w-full rounded-xl border border-gray-300 px-4 py-3 outline-none transition focus:border-black"
              />
            </div>

            {/* ---------------------------------------- */}
            {/* 料金プラン */}
            {/* ---------------------------------------- */}

            <PlanSelector
              plans={plans}
              selectedPlan={plan}
              onSelect={setPlan}
            />

            {/* ----------------------------------------
            {/* イベント開始日 */}
            {/* ---------------------------------------- */}
            <div>
              <label
                htmlFor="event-start-date"
                className="mb-2 block text-sm font-medium text-gray-900"
              >
                イベント開始日
              </label>

              <input
                id="event-start-date"
                type="date"
                min={minDate}
                value={eventStartDate}
                onChange={(event) => {
                  const value =event.target.value;

                  setEventStartDate(value);

                  if (value) {
                    setEventDeadline(getMaxDate(value));
                  } else {
                    setEventDeadline("");
                  }
                }}
                required
                className="w-full rounded-xl border border-gray-300 px-4 py-3 outline-none transition focus:border-black"
              />

              <p className="mt-2 text-xs text-gray-400">
                イベントが開催される日を設定してください。イベント開始日は、イベント作成後に変更できません。
              </p>
            </div>

            {/* ---------------------------------------- */}
            {/* イベント終了日 */}
            {/* ---------------------------------------- */}
            <div>
              <label
                htmlFor="event-deadline"
                className="mb-2 block text-sm font-medium text-gray-900"
              >
                イベント終了日
              </label>

              <input
                id="event-deadline"
                type="date"
                min={eventStartDate || minDate}
                max={maxEventDate || undefined}
                value={eventDeadline}
                onChange={(event) => {setEventDeadline(event.target.value)}}
                required
                className="w-full rounded-xl border border-gray-300 px-4 py-3 outline-none transition focus:border-black"
              />

              <p className="mt-2 text-xs text-gray-400">
                イベント期間は最大
                {MAX_EVENT_DURATION_DAYS}
                日間です。
              </p>
            </div>

            {/* ---------------------------------------- */}
            {/* エラー */}
            {/* ---------------------------------------- */}
            {error && (
              <p className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-600">
                {error}
              </p>
            )}

            {/* ---------------------------------------- */}
            {/* 作成ボタン */}
            {/* ---------------------------------------- */}
            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-xl bg-black px-4 py-3 font-medium text-white transition hover:bg-gray-800 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {loading
                ? "作成中..."
                : "イベントを作成"}
            </button>
          </form>
        </div>
      </div>
    </main>
  );
}

export default function NewEventPage() {
  return (
    <Suspense
      fallback={
        <main className="min-h-screen bg-gray-50">
          <div className="mx-auto max-w-2xl px-6 py-10">
            <div className="rounded-2xl bg-white p-8 shadow-sm">
              <p className="text-sm text-gray-500">
                読み込み中...
              </p>
            </div>
          </div>
        </main>
      }
    >
      <NewEventPageContent />
    </Suspense>
  );
}