-- Rendered 1920x1080 Remotion MP4 lesson videos + storage bucket
CREATE TABLE IF NOT EXISTS public.lesson_videos (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    roadmap_item_id UUID NOT NULL UNIQUE REFERENCES public.roadmap_items(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    status TEXT NOT NULL DEFAULT 'queued'
      CHECK (status IN ('queued', 'rendering', 'ready', 'failed')),
    title TEXT,
    video_url TEXT,
    storage_path TEXT,
    duration_seconds INTEGER,
    error_message TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_lesson_videos_item ON public.lesson_videos (roadmap_item_id);

ALTER TABLE public.lesson_videos ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Authenticated users read lesson_videos"
ON public.lesson_videos FOR SELECT
USING (auth.role() = 'authenticated' OR auth.role() = 'service_role');

CREATE POLICY "Users manage own lesson_videos"
ON public.lesson_videos FOR ALL
USING (auth.uid() = user_id OR auth.role() = 'service_role');

-- Public read storage bucket so <video src=...> streams cleanly with range requests
INSERT INTO storage.buckets (id, name, public)
VALUES ('lesson-videos', 'lesson-videos', true)
ON CONFLICT (id) DO UPDATE SET public = true;

CREATE POLICY "Public read lesson-videos bucket"
ON storage.objects FOR SELECT
USING (bucket_id = 'lesson-videos');

CREATE POLICY "Service role manage lesson-videos bucket"
ON storage.objects FOR ALL
USING (bucket_id = 'lesson-videos' AND auth.role() = 'service_role');
