-- Global CAG cache for code-generated interactive course reels directed by SKILL.md
CREATE TABLE IF NOT EXISTS public.lesson_reel_cache (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    topic_normalized TEXT NOT NULL,
    subtopic_normalized TEXT NOT NULL,
    focus_normalized TEXT NOT NULL DEFAULT '',
    reel JSONB NOT NULL,
    skill_version TEXT NOT NULL DEFAULT 'course-video-reel@1.0',
    usage_count INTEGER DEFAULT 1,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    CONSTRAINT unique_lesson_reel_cache UNIQUE (topic_normalized, subtopic_normalized, focus_normalized)
);

CREATE INDEX IF NOT EXISTS idx_lesson_reel_cache_lookup
ON public.lesson_reel_cache (topic_normalized, subtopic_normalized, focus_normalized);

ALTER TABLE public.lesson_reel_cache ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Allow public read access to lesson_reel_cache"
ON public.lesson_reel_cache FOR SELECT USING (true);

CREATE POLICY "Allow authenticated insert/update to lesson_reel_cache"
ON public.lesson_reel_cache FOR ALL USING (auth.role() = 'authenticated' OR auth.role() = 'service_role');
