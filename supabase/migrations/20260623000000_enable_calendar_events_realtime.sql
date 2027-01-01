-- Ensure contact timelines refresh when linked calendar events change.
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_publication_tables
        WHERE pubname = 'supabase_realtime'
          AND schemaname = 'public'
          AND tablename = 'people_calendar_events'
    ) THEN
        ALTER PUBLICATION supabase_realtime ADD TABLE people_calendar_events;
    END IF;
END $$;

ALTER TABLE people_calendar_events REPLICA IDENTITY FULL;
