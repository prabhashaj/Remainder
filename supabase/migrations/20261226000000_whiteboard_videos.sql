-- Private Whiteboard Videos & Render Cache Schema
-- Strictly per-user RLS + private storage buckets served only via signed URLs

CREATE TABLE IF NOT EXISTS public.whiteboard_videos (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  topic TEXT NOT NULL,
  title TEXT NOT NULL,
  duration_sec INTEGER NOT NULL DEFAULT 30,
  tone TEXT NOT NULL DEFAULT 'clear',
  language TEXT NOT NULL DEFAULT 'en',
  voice TEXT NOT NULL DEFAULT 'en-US-AndrewNeural',
  storyboard_json JSONB NOT NULL,
  flagged_claims JSONB NOT NULL DEFAULT '[]'::jsonb,
  render_hash TEXT,
  status TEXT NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft', 'queued', 'rendering', 'ready', 'failed')),
  progress INTEGER NOT NULL DEFAULT 0 CHECK (progress >= 0 AND progress <= 100),
  storage_path TEXT,
  duration_seconds INTEGER,
  error_message TEXT,
  attempt_count INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_whiteboard_videos_user_created
  ON public.whiteboard_videos(user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_whiteboard_videos_user_render_hash
  ON public.whiteboard_videos(user_id, render_hash)
  WHERE status = 'ready';

ALTER TABLE public.whiteboard_videos ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "whiteboard_videos_owner_all" ON public.whiteboard_videos;
CREATE POLICY "whiteboard_videos_owner_all"
  ON public.whiteboard_videos
  FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- Private storage bucket for rendered MP4s (never public)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'whiteboard-videos',
  'whiteboard-videos',
  false,
  157286400,
  ARRAY['video/mp4']
)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "whiteboard_videos_storage_owner_select" ON storage.objects;
CREATE POLICY "whiteboard_videos_storage_owner_select"
  ON storage.objects FOR SELECT
  USING (
    bucket_id = 'whiteboard-videos'
    AND auth.uid()::text = (storage.foldername(name))[1]
  );

DROP POLICY IF EXISTS "whiteboard_videos_storage_owner_insert" ON storage.objects;
CREATE POLICY "whiteboard_videos_storage_owner_insert"
  ON storage.objects FOR INSERT
  WITH CHECK (
    bucket_id = 'whiteboard-videos'
    AND auth.uid()::text = (storage.foldername(name))[1]
  );

DROP POLICY IF EXISTS "whiteboard_videos_storage_owner_update" ON storage.objects;
CREATE POLICY "whiteboard_videos_storage_owner_update"
  ON storage.objects FOR UPDATE
  USING (
    bucket_id = 'whiteboard-videos'
    AND auth.uid()::text = (storage.foldername(name))[1]
  );

DROP POLICY IF EXISTS "whiteboard_videos_storage_owner_delete" ON storage.objects;
CREATE POLICY "whiteboard_videos_storage_owner_delete"
  ON storage.objects FOR DELETE
  USING (
    bucket_id = 'whiteboard-videos'
    AND auth.uid()::text = (storage.foldername(name))[1]
  );
