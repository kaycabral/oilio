INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('org-logos', 'org-logos', true, 262144, ARRAY['image/png', 'image/jpeg', 'image/webp'])
ON CONFLICT (id) DO UPDATE SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

CREATE POLICY org_logos_insert ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'org-logos' AND private.can((storage.foldername(name))[1], 'canManageOperators'));

CREATE POLICY org_logos_update ON storage.objects FOR UPDATE TO authenticated
  USING (bucket_id = 'org-logos' AND private.can((storage.foldername(name))[1], 'canManageOperators'))
  WITH CHECK (bucket_id = 'org-logos' AND private.can((storage.foldername(name))[1], 'canManageOperators'));

CREATE POLICY org_logos_delete ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'org-logos' AND private.can((storage.foldername(name))[1], 'canManageOperators'));

CREATE POLICY org_logos_select ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'org-logos' AND private.can((storage.foldername(name))[1], 'canManageOperators'));
