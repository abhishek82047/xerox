-- Scan2Print Migration 0003: Private Storage Bucket & Scheduled Retention Cleanup

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'print-documents',
  'print-documents',
  FALSE,
  52428800, -- 50 MB max bucket-level cap
  ARRAY['application/pdf', 'image/jpeg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO NOTHING;

-- Storage RLS: Only authenticated shop members can read their shop's folder; uploads happen via server-signed URLs
CREATE POLICY "Shop members can read own shop documents"
ON storage.objects FOR SELECT
TO authenticated
USING (
  bucket_id = 'print-documents'
  AND public.is_shop_member((string_to_array(name, '/'))[1]::uuid)
);

CREATE POLICY "Shop members can delete own shop documents"
ON storage.objects FOR DELETE
TO authenticated
USING (
  bucket_id = 'print-documents'
  AND public.is_shop_member((string_to_array(name, '/'))[1]::uuid)
);

-- Retention cleanup function for expired failed/pending files (15-min default or shop-configured)
CREATE OR REPLACE FUNCTION public.cleanup_expired_order_files()
RETURNS INTEGER AS $$
DECLARE
  v_deleted_count INTEGER;
BEGIN
  WITH deleted AS (
    DELETE FROM public.order_files
    WHERE expires_at < NOW()
    RETURNING id
  )
  SELECT COUNT(*) INTO v_deleted_count FROM deleted;

  RETURN v_deleted_count;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;
