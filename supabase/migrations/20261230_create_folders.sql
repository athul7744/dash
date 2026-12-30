-- Folders for notes: a tree by parent_id, and the folder each note is in.
-- Safe to run twice. Then add this to the `user_metadata` stream in PowerSync:
--   - SELECT * FROM folders WHERE folders.user_id = auth.user_id()

CREATE TABLE IF NOT EXISTS public.folders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  color TEXT,
  parent_id UUID REFERENCES public.folders(id) ON DELETE SET NULL,
  sort_rank TEXT,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

ALTER TABLE public.pages ADD COLUMN IF NOT EXISTS folder_id UUID REFERENCES public.folders(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_folders_user ON public.folders (user_id);
CREATE INDEX IF NOT EXISTS idx_folders_parent ON public.folders (parent_id);
CREATE INDEX IF NOT EXISTS idx_pages_folder ON public.pages (folder_id);

ALTER TABLE public.folders ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Users can CRUD own folders" ON public.folders;
CREATE POLICY "Users can CRUD own folders" ON public.folders
  FOR ALL TO authenticated USING ((SELECT auth.uid()) = user_id) WITH CHECK ((SELECT auth.uid()) = user_id);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.folders TO authenticated;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'powersync' AND schemaname = 'public' AND tablename = 'folders') THEN
    ALTER PUBLICATION powersync ADD TABLE public.folders;
  END IF;
END $$;
