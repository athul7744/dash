-- Encrypted text, such as locked notes, and the keys that open it.
-- Safe to run twice. Then add this to the `user_metadata` stream in PowerSync:
--   - SELECT * FROM encryption_keys WHERE encryption_keys.user_id = auth.user_id()
-- and this to `user_content`:
--   - SELECT * FROM encrypted_items WHERE encrypted_items.user_id = auth.user_id()

-- Keys that encrypt items, each encrypted under the user's password. The server
-- never sees the password or a key it could use.
CREATE TABLE IF NOT EXISTS public.encryption_keys (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  purpose TEXT NOT NULL,
  wrapped_key TEXT NOT NULL,
  kdf TEXT NOT NULL, -- JSON, kept as text so it comes back exactly as written
  version INTEGER NOT NULL,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

-- The encrypted text of an item, such as a locked note. `item_id` has no foreign
-- key: the app deletes these with their item. A key that still has text can't be
-- deleted, since nothing else opens that text; deleting the user deletes both.
CREATE TABLE IF NOT EXISTS public.encrypted_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  item_type TEXT NOT NULL,
  item_id UUID NOT NULL,
  key_id UUID NOT NULL REFERENCES public.encryption_keys(id) ON DELETE NO ACTION,
  version INTEGER NOT NULL,
  data TEXT NOT NULL,
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_encryption_keys_user ON public.encryption_keys (user_id);
CREATE INDEX IF NOT EXISTS idx_encrypted_items_item ON public.encrypted_items (user_id, item_type, item_id);
CREATE INDEX IF NOT EXISTS idx_encrypted_items_key ON public.encrypted_items (key_id);

ALTER TABLE public.encryption_keys ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Users can CRUD own encryption_keys" ON public.encryption_keys;
CREATE POLICY "Users can CRUD own encryption_keys" ON public.encryption_keys
  FOR ALL TO authenticated USING ((SELECT auth.uid()) = user_id) WITH CHECK ((SELECT auth.uid()) = user_id);

ALTER TABLE public.encrypted_items ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Users can CRUD own encrypted_items" ON public.encrypted_items;
CREATE POLICY "Users can CRUD own encrypted_items" ON public.encrypted_items
  FOR ALL TO authenticated USING ((SELECT auth.uid()) = user_id) WITH CHECK ((SELECT auth.uid()) = user_id);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.encryption_keys, public.encrypted_items TO authenticated;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'powersync' AND schemaname = 'public' AND tablename = 'encryption_keys') THEN
    ALTER PUBLICATION powersync ADD TABLE public.encryption_keys;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'powersync' AND schemaname = 'public' AND tablename = 'encrypted_items') THEN
    ALTER PUBLICATION powersync ADD TABLE public.encrypted_items;
  END IF;
END $$;
