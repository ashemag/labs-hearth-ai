-- A list with stages is a funnel. People in it with no stage have not started yet.

CREATE TABLE public.rolodex_list_stages (
    id SERIAL PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    list_id INTEGER NOT NULL REFERENCES public.rolodex_lists(id) ON DELETE CASCADE,
    name TEXT NOT NULL CHECK (btrim(name) <> ''),
    position INTEGER NOT NULL,
    target INTEGER CHECK (target > 0),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (id, list_id)
);

CREATE INDEX idx_rolodex_list_stages_user_id ON public.rolodex_list_stages(user_id);
CREATE INDEX idx_rolodex_list_stages_list_id ON public.rolodex_list_stages(list_id, position);

ALTER TABLE public.rolodex_list_stages ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view their own list stages" ON public.rolodex_list_stages
    FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "Users can insert their own list stages" ON public.rolodex_list_stages
    FOR INSERT TO authenticated WITH CHECK (
        auth.uid() = user_id
        AND EXISTS (
            SELECT 1 FROM public.rolodex_lists
            WHERE rolodex_lists.id = rolodex_list_stages.list_id
              AND rolodex_lists.user_id = auth.uid()
        )
    );
CREATE POLICY "Users can update their own list stages" ON public.rolodex_list_stages
    FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (
        auth.uid() = user_id
        AND EXISTS (
            SELECT 1 FROM public.rolodex_lists
            WHERE rolodex_lists.id = rolodex_list_stages.list_id
              AND rolodex_lists.user_id = auth.uid()
        )
    );
CREATE POLICY "Users can delete their own list stages" ON public.rolodex_list_stages
    FOR DELETE TO authenticated USING (auth.uid() = user_id);

-- The two-column key keeps a person's stage inside the list they are in.
ALTER TABLE public.rolodex_list_members
    ADD COLUMN stage_id INTEGER,
    ADD CONSTRAINT rolodex_list_members_stage_fkey
        FOREIGN KEY (stage_id, list_id)
        REFERENCES public.rolodex_list_stages(id, list_id)
        ON DELETE SET NULL (stage_id);

CREATE INDEX idx_rolodex_list_members_stage_id ON public.rolodex_list_members(stage_id);

-- Members could only be added and removed before, so they had no update policy.
CREATE POLICY "Users can update their own list members" ON public.rolodex_list_members
    FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (
        auth.uid() = user_id
        AND EXISTS (
            SELECT 1 FROM public.rolodex_lists
            WHERE rolodex_lists.id = rolodex_list_members.list_id
              AND rolodex_lists.user_id = auth.uid()
        )
        AND EXISTS (
            SELECT 1 FROM public.people
            WHERE people.id = rolodex_list_members.people_id
              AND people.user_id = auth.uid()
        )
    );

-- Replaces a list's stages in one transaction. p_stages is an ordered array of
-- {id?, name, target?}. People in a removed stage move back to the closest
-- earlier stage that is kept, or to no stage.
CREATE FUNCTION public.save_rolodex_list_stages(p_list_id INTEGER, p_stages JSONB)
RETURNS VOID
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
    kept_ids INTEGER[];
BEGIN
    -- Locks the list, and tells other open pages to reload it.
    UPDATE public.rolodex_lists SET updated_at = NOW()
    WHERE id = p_list_id AND user_id = auth.uid();
    IF NOT FOUND THEN
        RAISE EXCEPTION 'List not found' USING ERRCODE = 'P0002';
    END IF;

    SELECT COALESCE(array_agg((stage->>'id')::INTEGER), '{}') INTO kept_ids
    FROM jsonb_array_elements(p_stages) AS stage
    WHERE stage->>'id' IS NOT NULL;

    IF (
        SELECT COUNT(*) FROM public.rolodex_list_stages
        WHERE list_id = p_list_id AND id = ANY(kept_ids)
    ) <> cardinality(kept_ids) THEN
        RAISE EXCEPTION 'Stage not found' USING ERRCODE = 'P0002';
    END IF;

    UPDATE public.rolodex_list_members AS member
    SET stage_id = (
        SELECT earlier.id FROM public.rolodex_list_stages AS earlier
        WHERE earlier.list_id = p_list_id
          AND earlier.id = ANY(kept_ids)
          AND earlier.position < removed.position
        ORDER BY earlier.position DESC
        LIMIT 1
    )
    FROM public.rolodex_list_stages AS removed
    WHERE member.stage_id = removed.id
      AND removed.list_id = p_list_id
      AND removed.id <> ALL(kept_ids);

    DELETE FROM public.rolodex_list_stages
    WHERE list_id = p_list_id AND id <> ALL(kept_ids);

    UPDATE public.rolodex_list_stages AS existing
    SET name = btrim(input.stage->>'name'),
        target = (input.stage->>'target')::INTEGER,
        position = input.ordinality
    FROM jsonb_array_elements(p_stages) WITH ORDINALITY AS input(stage, ordinality)
    WHERE existing.list_id = p_list_id
      AND existing.id = (input.stage->>'id')::INTEGER;

    INSERT INTO public.rolodex_list_stages (user_id, list_id, name, target, position)
    SELECT auth.uid(), p_list_id, btrim(input.stage->>'name'), (input.stage->>'target')::INTEGER, input.ordinality
    FROM jsonb_array_elements(p_stages) WITH ORDINALITY AS input(stage, ordinality)
    WHERE input.stage->>'id' IS NULL
    ORDER BY input.ordinality;
END;
$$;

REVOKE ALL ON FUNCTION public.save_rolodex_list_stages(INTEGER, JSONB) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_rolodex_list_stages(INTEGER, JSONB) TO authenticated;
