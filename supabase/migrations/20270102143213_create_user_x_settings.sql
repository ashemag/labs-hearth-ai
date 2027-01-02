-- Only the server can access the ciphertext. No browser role gets a policy.
create table public.user_x_settings (
    user_id uuid primary key references auth.users(id) on delete cascade,
    bearer_token_encrypted text not null
);

alter table public.user_x_settings enable row level security;
revoke all on public.user_x_settings from public, anon, authenticated;
grant select, insert, update, delete on public.user_x_settings to service_role;
