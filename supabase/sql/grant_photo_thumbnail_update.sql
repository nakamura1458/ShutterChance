-- Allow the server-side service role to persist generated R2 thumbnail paths.
-- Keep the grant limited to the thumbnail_path column.
GRANT UPDATE (thumbnail_path)
ON TABLE public.photos
TO service_role;
