CREATE OR REPLACE FUNCTION public.get_event_photos(
  p_event_id uuid,
  p_page integer DEFAULT 1,
  p_page_size integer DEFAULT 60,
  p_sort text DEFAULT 'newest'::text,
  p_guest_names text[] DEFAULT '{}'::text[]
)
RETURNS TABLE(
  id uuid,
  event_id uuid,
  guest_name text,
  storage_path text,
  file_name text,
  original_file_name text,
  thumbnail_path text,
  file_size bigint,
  mime_type text,
  created_at timestamp with time zone,
  like_count bigint
)
LANGUAGE sql
STABLE
AS $function$
  SELECT
    p.id,
    p.event_id,
    p.guest_name,
    p.storage_path,
    p.file_name,
    p.original_file_name,
    p.thumbnail_path,
    p.file_size,
    p.mime_type,
    p.created_at,
    count(pl.id) AS like_count
  FROM public.photos p
  LEFT JOIN public.photo_likes pl
    ON pl.photo_id = p.id
  LEFT JOIN public.upload_batches ub
    ON ub.id = p.upload_batch_id
  LEFT JOIN public.events e
    ON e.id = p.event_id
  WHERE p.event_id = p_event_id
    AND (
      cardinality(p_guest_names) = 0
      OR p.guest_name = ANY(p_guest_names)
    )
  GROUP BY
    p.id,
    p.event_id,
    p.guest_name,
    p.storage_path,
    p.file_name,
    p.original_file_name,
    p.thumbnail_path,
    p.file_size,
    p.mime_type,
    p.created_at,
    p.capture_time_ms,
    p.selection_order,
    ub.batch_order,
    e.photo_sort_mode
  ORDER BY
    -- 既存legacyイベントの旧順序
    CASE
      WHEN coalesce(e.photo_sort_mode, 'legacy') <> 'upload_batch'
        AND p_sort = 'oldest'
      THEN extract(epoch FROM p.created_at)
    END ASC,
    CASE
      WHEN coalesce(e.photo_sort_mode, 'legacy') <> 'upload_batch'
        AND p_sort = 'newest'
      THEN extract(epoch FROM p.created_at)
    END DESC,
    CASE
      WHEN coalesce(e.photo_sort_mode, 'legacy') <> 'upload_batch'
        AND p_sort = 'likes'
      THEN count(pl.id)
    END DESC,

    -- upload_batchイベントの並び
    CASE
      WHEN e.photo_sort_mode = 'upload_batch'
        AND p_sort = 'likes'
      THEN count(pl.id)
    END DESC,
    CASE
      WHEN e.photo_sort_mode = 'upload_batch'
        AND p_sort IN ('newest', 'likes')
      THEN ub.batch_order
    END DESC,
    CASE
      WHEN e.photo_sort_mode = 'upload_batch'
        AND p_sort = 'oldest'
      THEN ub.batch_order
    END ASC,
    CASE
      WHEN e.photo_sort_mode = 'upload_batch'
        AND p_sort = 'newest'
      THEN p.capture_time_ms
    END DESC NULLS LAST,
    CASE
      WHEN e.photo_sort_mode = 'upload_batch'
        AND p_sort IN ('oldest', 'likes')
      THEN p.capture_time_ms
    END ASC NULLS LAST,
    CASE
      WHEN e.photo_sort_mode = 'upload_batch'
      THEN p.original_file_name
    END ASC NULLS LAST,
    CASE
      WHEN e.photo_sort_mode = 'upload_batch'
      THEN p.selection_order
    END ASC NULLS LAST,
    p.created_at DESC
  OFFSET ((p_page - 1) * p_page_size)
  LIMIT p_page_size;
$function$;
