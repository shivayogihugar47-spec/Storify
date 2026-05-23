-- Enable trigram extension first (needed for fast name search)
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- Share link analytics
ALTER TABLE public.share_links
  ADD COLUMN IF NOT EXISTS view_count integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS download_count integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS last_viewed_at timestamptz,
  ADD COLUMN IF NOT EXISTS name text;

-- File comments table
CREATE TABLE IF NOT EXISTS public.file_comments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  file_id uuid NOT NULL,
  owner_id uuid NOT NULL,
  author_id uuid NOT NULL,
  author_name text,
  body text NOT NULL,
  parent_id uuid REFERENCES public.file_comments(id) ON DELETE CASCADE,
  resolved boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.file_comments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "fc_owner_select" ON public.file_comments;
DROP POLICY IF EXISTS "fc_owner_insert" ON public.file_comments;
DROP POLICY IF EXISTS "fc_owner_update" ON public.file_comments;
DROP POLICY IF EXISTS "fc_owner_delete" ON public.file_comments;

CREATE POLICY "fc_owner_select" ON public.file_comments
  FOR SELECT USING (auth.uid() = owner_id);
CREATE POLICY "fc_owner_insert" ON public.file_comments
  FOR INSERT WITH CHECK (auth.uid() = owner_id AND auth.uid() = author_id);
CREATE POLICY "fc_owner_update" ON public.file_comments
  FOR UPDATE USING (auth.uid() = owner_id);
CREATE POLICY "fc_owner_delete" ON public.file_comments
  FOR DELETE USING (auth.uid() = owner_id);

DROP TRIGGER IF EXISTS tg_file_comments_updated ON public.file_comments;
CREATE TRIGGER tg_file_comments_updated
  BEFORE UPDATE ON public.file_comments
  FOR EACH ROW EXECUTE FUNCTION public.tg_set_updated_at();

-- Performance indexes
CREATE INDEX IF NOT EXISTS idx_files_owner_folder ON public.files(owner_id, folder_id) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_files_owner_updated ON public.files(owner_id, updated_at DESC) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_files_owner_starred ON public.files(owner_id) WHERE starred = true AND deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_files_tags ON public.files USING GIN(tags);
CREATE INDEX IF NOT EXISTS idx_files_name_trgm ON public.files USING GIN(name gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_folders_owner_parent ON public.folders(owner_id, parent_id) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_activity_owner_created ON public.activity(owner_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_file_versions_file ON public.file_versions(file_id, version_number DESC);
CREATE INDEX IF NOT EXISTS idx_share_links_token ON public.share_links(token);
CREATE INDEX IF NOT EXISTS idx_file_comments_file ON public.file_comments(file_id, created_at DESC);