import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { headObject } from "@/lib/storage/r2-storage.service";

type Props = { params: Promise<{ eventToken: string }> };

export async function POST(request: Request, { params }: Props) {
  try {
    const { eventToken } = await params;
    const { photoId, thumbnailPath } = await request.json();
    if (typeof photoId !== "string" || typeof thumbnailPath !== "string" || !thumbnailPath.startsWith(`events/${eventToken}/`)) {
      return NextResponse.json({ success: false, error: "Invalid thumbnail information" }, { status: 400 });
    }
    const admin = createAdminClient();
    const { data: event, error: eventError } = await admin.from("events").select("id, storage_provider").eq("event_token", eventToken).maybeSingle();
    if (eventError || !event) return NextResponse.json({ success: false, error: "Event not found" }, { status: 404 });
    const { data: photo, error: photoError } = await admin.from("photos").select("storage_path").eq("id", photoId).eq("event_id", event.id).maybeSingle();
    if (photoError || !photo) return NextResponse.json({ success: false, error: "Photo not found" }, { status: 404 });
    const expectedPath = photo.storage_path.replace(/\.jpg$/i, "_thumb.jpg");
    if (thumbnailPath !== expectedPath) return NextResponse.json({ success: false, error: "Thumbnail path does not match photo" }, { status: 400 });
    if (event.storage_provider === "r2") {
      if (!(await headObject(thumbnailPath))) return NextResponse.json({ success: false, error: "Thumbnail file not found" }, { status: 404 });
    } else {
      const { data: thumbnail, error: storageError } = await admin.storage.from("events").download(thumbnailPath);
      if (storageError || !thumbnail) return NextResponse.json({ success: false, error: "Thumbnail file not found" }, { status: 404 });
    }
    const { error } = await admin.from("photos").update({ thumbnail_path: thumbnailPath }).eq("id", photoId).eq("event_id", event.id);
    if (error) throw error;
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("thumbnail path update failed:", error);
    return NextResponse.json({ success: false, error: "Failed to save thumbnail path" }, { status: 500 });
  }
}
