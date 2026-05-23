-- ============ COMPLETE DATABASE SCHEMA FOR STORIFY15 ============
-- This migration sets up the entire database for a fresh Supabase project

-- ============ ENABLE EXTENSIONS ============
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- ============ TABLES ============

-- Folders
CREATE TABLE public.folders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  parent_id UUID REFERENCES public.folders(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  color TEXT DEFAULT 'indigo',
  starred BOOLEAN NOT NULL DEFAULT false,
  deleted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_folders_owner ON public.folders(owner_id);
CREATE INDEX idx_folders_parent ON public.folders(parent_id);
CREATE INDEX idx_folders_owner_parent ON public.folders(owner_id, parent_id) WHERE deleted_at IS NULL;

-- Files
CREATE TABLE public.files (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  folder_id UUID REFERENCES public.folders(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  mime_type TEXT,
  size BIGINT NOT NULL DEFAULT 0,
  storage_path TEXT NOT NULL,
  current_version INT NOT NULL DEFAULT 1,
  starred BOOLEAN NOT NULL DEFAULT false,
  is_vault BOOLEAN NOT NULL DEFAULT false,
  tags TEXT[] NOT NULL DEFAULT '{}',
  last_accessed_at TIMESTAMPTZ,
  deleted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_files_owner ON public.files(owner_id);
CREATE INDEX idx_files_folder ON public.files(folder_id);
CREATE INDEX idx_files_tags ON public.files USING GIN(tags);
CREATE INDEX idx_files_owner_folder ON public.files(owner_id, folder_id) WHERE deleted_at IS NULL;
CREATE INDEX idx_files_owner_updated ON public.files(owner_id, updated_at DESC) WHERE deleted_at IS NULL;
CREATE INDEX idx_files_owner_starred ON public.files(owner_id) WHERE starred = true AND deleted_at IS NULL;
CREATE INDEX idx_files_name_trgm ON public.files USING GIN(name gin_trgm_ops);

-- File versions (Git-like history)
CREATE TABLE public.file_versions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  file_id UUID NOT NULL REFERENCES public.files(id) ON DELETE CASCADE,
  owner_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  version_number INT NOT NULL,
  storage_path TEXT NOT NULL,
  size BIGINT NOT NULL DEFAULT 0,
  note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_file_versions_file ON public.file_versions(file_id, version_number DESC);

-- File comments table
CREATE TABLE public.file_comments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  file_id UUID NOT NULL,
  owner_id UUID NOT NULL,
  author_id UUID NOT NULL,
  author_name TEXT,
  body TEXT NOT NULL,
  parent_id UUID REFERENCES public.file_comments(id) ON DELETE CASCADE,
  resolved BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_file_comments_file ON public.file_comments(file_id, created_at DESC);

-- Tags
CREATE TABLE public.tags (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  color TEXT NOT NULL DEFAULT 'indigo',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (owner_id, name)
);

-- Share links
CREATE TABLE public.share_links (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  file_id UUID REFERENCES public.files(id) ON DELETE CASCADE,
  folder_id UUID REFERENCES public.folders(id) ON DELETE CASCADE,
  token TEXT NOT NULL UNIQUE,
  password_hash TEXT,
  permission TEXT NOT NULL DEFAULT 'view',
  expires_at TIMESTAMPTZ,
  view_count INTEGER NOT NULL DEFAULT 0,
  download_count INTEGER NOT NULL DEFAULT 0,
  last_viewed_at TIMESTAMPTZ,
  name TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK ((file_id IS NOT NULL) OR (folder_id IS NOT NULL))
);
CREATE INDEX idx_share_links_token ON public.share_links(token);

-- Notes
CREATE TABLE public.notes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  folder_id UUID REFERENCES public.folders(id) ON DELETE SET NULL,
  title TEXT NOT NULL DEFAULT 'Untitled',
  body TEXT NOT NULL DEFAULT '',
  color TEXT DEFAULT 'indigo',
  starred BOOLEAN NOT NULL DEFAULT false,
  deleted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_notes_owner ON public.notes(owner_id);

-- Activity log
CREATE TABLE public.activity (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  action TEXT NOT NULL,
  target_type TEXT NOT NULL,
  target_id UUID,
  metadata JSONB NOT NULL DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_activity_owner ON public.activity(owner_id, created_at DESC);

-- Profiles (for display name + accent color)
CREATE TABLE public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  display_name TEXT,
  accent_color TEXT NOT NULL DEFAULT 'indigo',
  vault_verifier TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Videos table for storing video metadata and YouTube links
CREATE TABLE public.videos (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  folder_id UUID REFERENCES public.folders(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  description TEXT DEFAULT '',
  mime_type TEXT,
  size BIGINT NOT NULL DEFAULT 0,
  duration INT,
  storage_path TEXT,
  youtube_url TEXT,
  thumbnail_url TEXT,
  is_youtube BOOLEAN NOT NULL DEFAULT false,
  starred BOOLEAN NOT NULL DEFAULT false,
  deleted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_videos_owner ON public.videos(owner_id);
CREATE INDEX idx_videos_folder ON public.videos(folder_id);
CREATE INDEX idx_videos_created ON public.videos(owner_id, created_at DESC);

-- Video access logs for tracking views
CREATE TABLE public.video_access (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  video_id UUID NOT NULL REFERENCES public.videos(id) ON DELETE CASCADE,
  owner_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  accessed_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_video_access_video ON public.video_access(video_id);
CREATE INDEX idx_video_access_owner ON public.video_access(owner_id);

-- ============ ENABLE ROW LEVEL SECURITY ============
ALTER TABLE public.folders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.files ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.file_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.file_comments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tags ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.share_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.activity ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.videos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.video_access ENABLE ROW LEVEL SECURITY;

-- ============ ROW LEVEL SECURITY POLICIES ============

-- Folders policies
CREATE POLICY "folders_owner_select" ON public.folders FOR SELECT USING (auth.uid() = owner_id);
CREATE POLICY "folders_owner_insert" ON public.folders FOR INSERT WITH CHECK (auth.uid() = owner_id);
CREATE POLICY "folders_owner_update" ON public.folders FOR UPDATE USING (auth.uid() = owner_id);
CREATE POLICY "folders_owner_delete" ON public.folders FOR DELETE USING (auth.uid() = owner_id);

-- Files policies
CREATE POLICY "files_owner_select" ON public.files FOR SELECT USING (auth.uid() = owner_id);
CREATE POLICY "files_owner_insert" ON public.files FOR INSERT WITH CHECK (auth.uid() = owner_id);
CREATE POLICY "files_owner_update" ON public.files FOR UPDATE USING (auth.uid() = owner_id);
CREATE POLICY "files_owner_delete" ON public.files FOR DELETE USING (auth.uid() = owner_id);

-- File versions policies
CREATE POLICY "fv_owner_select" ON public.file_versions FOR SELECT USING (auth.uid() = owner_id);
CREATE POLICY "fv_owner_insert" ON public.file_versions FOR INSERT WITH CHECK (auth.uid() = owner_id);
CREATE POLICY "fv_owner_delete" ON public.file_versions FOR DELETE USING (auth.uid() = owner_id);

-- File comments policies
CREATE POLICY "fc_owner_select" ON public.file_comments FOR SELECT USING (auth.uid() = owner_id);
CREATE POLICY "fc_owner_insert" ON public.file_comments FOR INSERT WITH CHECK (auth.uid() = owner_id AND auth.uid() = author_id);
CREATE POLICY "fc_owner_update" ON public.file_comments FOR UPDATE USING (auth.uid() = owner_id);
CREATE POLICY "fc_owner_delete" ON public.file_comments FOR DELETE USING (auth.uid() = owner_id);

-- Tags policies
CREATE POLICY "tags_owner_all" ON public.tags FOR ALL USING (auth.uid() = owner_id) WITH CHECK (auth.uid() = owner_id);

-- Share links policies
CREATE POLICY "sl_owner_all" ON public.share_links FOR ALL USING (auth.uid() = owner_id) WITH CHECK (auth.uid() = owner_id);

-- Notes policies
CREATE POLICY "notes_owner_all" ON public.notes FOR ALL USING (auth.uid() = owner_id) WITH CHECK (auth.uid() = owner_id);

-- Activity policies
CREATE POLICY "activity_owner_select" ON public.activity FOR SELECT USING (auth.uid() = owner_id);
CREATE POLICY "activity_owner_insert" ON public.activity FOR INSERT WITH CHECK (auth.uid() = owner_id);

-- Profiles policies
CREATE POLICY "profiles_self_select" ON public.profiles FOR SELECT USING (auth.uid() = id);
CREATE POLICY "profiles_self_insert" ON public.profiles FOR INSERT WITH CHECK (auth.uid() = id);
CREATE POLICY "profiles_self_update" ON public.profiles FOR UPDATE USING (auth.uid() = id);

-- Videos policies
CREATE POLICY "videos_owner_select" ON public.videos FOR SELECT USING (auth.uid() = owner_id);
CREATE POLICY "videos_owner_insert" ON public.videos FOR INSERT WITH CHECK (auth.uid() = owner_id);
CREATE POLICY "videos_owner_update" ON public.videos FOR UPDATE USING (auth.uid() = owner_id);
CREATE POLICY "videos_owner_delete" ON public.videos FOR DELETE USING (auth.uid() = owner_id);

-- Video access policies
CREATE POLICY "va_owner_select" ON public.video_access FOR SELECT USING (auth.uid() = owner_id);
CREATE POLICY "va_owner_insert" ON public.video_access FOR INSERT WITH CHECK (auth.uid() = owner_id);

-- ============ TRIGGERS & FUNCTIONS ============

-- updated_at helper function
CREATE OR REPLACE FUNCTION public.tg_set_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN 
  NEW.updated_at = now(); 
  RETURN NEW; 
END; $$;

-- Triggers for updated_at
CREATE TRIGGER trg_folders_updated BEFORE UPDATE ON public.folders FOR EACH ROW EXECUTE FUNCTION public.tg_set_updated_at();
CREATE TRIGGER trg_files_updated BEFORE UPDATE ON public.files FOR EACH ROW EXECUTE FUNCTION public.tg_set_updated_at();
CREATE TRIGGER trg_notes_updated BEFORE UPDATE ON public.notes FOR EACH ROW EXECUTE FUNCTION public.tg_set_updated_at();
CREATE TRIGGER trg_profiles_updated BEFORE UPDATE ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.tg_set_updated_at();
CREATE TRIGGER tg_file_comments_updated BEFORE UPDATE ON public.file_comments FOR EACH ROW EXECUTE FUNCTION public.tg_set_updated_at();
CREATE TRIGGER trg_videos_updated BEFORE UPDATE ON public.videos FOR EACH ROW EXECUTE FUNCTION public.tg_set_updated_at();

-- Auto-create profile on signup
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO public.profiles (id, display_name)
  VALUES (NEW.id, COALESCE(NEW.raw_user_meta_data->>'display_name', split_part(NEW.email, '@', 1)));
  RETURN NEW;
END; $$;

CREATE TRIGGER on_auth_user_created
AFTER INSERT ON auth.users
FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- ============ STORAGE BUCKET & POLICIES ============

-- Create storage bucket for user files
INSERT INTO storage.buckets (id, name, public) 
VALUES ('user-files', 'user-files', false)
ON CONFLICT DO NOTHING;

-- Storage policies: owner-only based on first folder = user id
CREATE POLICY "storage_owner_select" ON storage.objects FOR SELECT
  USING (bucket_id = 'user-files' AND auth.uid()::text = (storage.foldername(name))[1]);
CREATE POLICY "storage_owner_insert" ON storage.objects FOR INSERT
  WITH CHECK (bucket_id = 'user-files' AND auth.uid()::text = (storage.foldername(name))[1]);
CREATE POLICY "storage_owner_update" ON storage.objects FOR UPDATE
  USING (bucket_id = 'user-files' AND auth.uid()::text = (storage.foldername(name))[1]);
CREATE POLICY "storage_owner_delete" ON storage.objects FOR DELETE
  USING (bucket_id = 'user-files' AND auth.uid()::text = (storage.foldername(name))[1]);
