import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { deleteEvent } from "@/services/event.service";
import sharp from "sharp";
import { GetObjectCommand, PutObjectCommand } from "@aws-sdk/client-s3";
import { getR2BucketName, getR2Client } from "@/lib/storage/r2";
import { headObject } from "@/lib/storage/r2-storage.service";

const supabaseAdmin = createAdminClient();

type Props = {
  params: Promise<{
    eventToken: string;
  }>;
};

export const maxDuration = 60;

export async function POST(
  _request: Request,
  { params }: Props,
) {
  try {
    const { eventToken } = await params;
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ success: false, error: "ログインが必要です。" }, { status: 401 });

    const { data: event, error: eventError } = await supabase
      .from("events").select("id, storage_provider").eq("event_token", eventToken).eq("user_id", user.id).maybeSingle();
    if (eventError || !event) return NextResponse.json({ success: false, error: "イベントが見つかりません。" }, { status: 404 });
    if (event.storage_provider !== "r2") return NextResponse.json({ success: false, error: "R2保存イベントのみ対応しています。" }, { status: 400 });

    const admin = createAdminClient();
    const { data: photos, error: photoError } = await admin.from("photos")
      .select("id, storage_path").eq("event_id", event.id).is("thumbnail_path", null)
      .order("created_at", { ascending: true }).limit(10);
    if (photoError) throw photoError;

    const client = getR2Client();
    const bucket = getR2BucketName();
    let processed = 0;
    let failed = 0;
    for (const photo of photos ?? []) {
      try {
        if (!photo.storage_path.startsWith(`events/${eventToken}/`)) throw new Error("Invalid photo path");
        const thumbnailPath = photo.storage_path.replace(/\.jpg$/i, "_thumb.jpg");
        if (!(await headObject(thumbnailPath))) {
          const original = await client.send(new GetObjectCommand({ Bucket: bucket, Key: photo.storage_path }));
          if (!original.Body) throw new Error("Original image is empty");
          const thumbnail = await sharp(Buffer.from(await original.Body.transformToByteArray()))
            .rotate().resize({ width: 640, height: 640, fit: "inside", withoutEnlargement: true })
            .jpeg({ quality: 78 }).toBuffer();
          await client.send(new PutObjectCommand({ Bucket: bucket, Key: thumbnailPath, Body: thumbnail, ContentType: "image/jpeg", CacheControl: "private, max-age=300" }));
        }
        const { error } = await admin.from("photos").update({ thumbnail_path: thumbnailPath }).eq("id", photo.id).eq("event_id", event.id);
        if (error) throw error;
        processed += 1;
      } catch (error) {
        failed += 1;
        console.error("existing photo thumbnail failed", photo.id, error);
      }
    }
    const { count, error: countError } = await admin.from("photos").select("id", { count: "exact", head: true }).eq("event_id", event.id).is("thumbnail_path", null);
    if (countError) throw countError;
    return NextResponse.json({ success: true, processed, failed, remaining: count ?? 0 });
  } catch (error) {
    console.error("thumbnail backfill error", error);
    return NextResponse.json({ success: false, error: "既存写真のサムネイル作成に失敗しました。" }, { status: 500 });
  }
}

export async function DELETE(
  request: Request,
  { params }: Props
) {
  const { eventToken } = await params;

  try {
    // ========================================
    // ログインユーザー確認
    // ========================================

    const supabase = await createClient();

    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json(
        {
          success: false,
          error: "Unauthorized",
        },
        { status: 401 }
      );
    }

    // ========================================
    // イベント取得
    // ========================================

    const { data: event, error: eventError } =
      await supabaseAdmin
        .from("events")
        .select("id, user_id")
        .eq("event_token", eventToken)
        .maybeSingle();

    if (eventError) {
      console.error(
        "event取得エラー:",
        eventError
      );

      return NextResponse.json(
        {
          success: false,
          error: "イベントの取得に失敗しました",
        },
        { status: 500 }
      );
    }

    if (!event) {
      return NextResponse.json(
        {
          success: false,
          error: "イベントが見つかりません",
        },
        { status: 404 }
      );
    }

    // ========================================
    // イベント所有者確認
    // ========================================

    if (event.user_id !== user.id) {
      return NextResponse.json(
        {
          success: false,
          error: "Forbidden",
        },
        { status: 403 }
      );
    }

    // ========================================
    // イベント削除
    // ========================================

    const result = await deleteEvent(event.id);

    return NextResponse.json({
      success: true,
      result,
    });
  } catch (error) {
    console.error(
      "event delete error:",
      error
    );

    return NextResponse.json(
      {
        success: false,
        error: "イベントの削除に失敗しました",
      },
      { status: 500 }
    );
  }
}
