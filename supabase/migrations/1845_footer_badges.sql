-- The marketing footer's "Featured on" badges (ARCHITECTURE §10「页脚徽章」, Owner 2026-12-11):
-- directories list Shotviva for free in return for a badge linking back. They live here, not in
-- code, so adding, removing or correcting one (a directory's entry slug only known after
-- submitting) is an admin save, not a deploy. Fields only, never pasted HTML: the footer renders
-- every badge from the same markup. Private: RLS on, no client role can read or write; the server
-- reads the enabled rows through the service role and caches them.

create table public.footer_badges (
  id uuid primary key default gen_random_uuid(),
  -- The directory's name, for the admin list only.
  name text not null check (char_length(name) between 1 and 60),
  -- An https URL without userinfo or backslash (the same rule as site_announcements.link_url).
  link_url text not null check (
    char_length(link_url) <= 500
    and strpos(link_url, chr(92)) = 0
    and link_url ~ '^https://[^\s/?#@]+([/?#]\S*)?$'
  ),
  -- The rel the directory's own code carries, if any; directories check it.
  rel text check (
    rel is null
    or rel ~ '^(noopener|noreferrer|nofollow|sponsored|ugc)( (noopener|noreferrer|nofollow|sponsored|ugc))*$'
  ),
  -- Null: a text link reading alt_text. Hotlinked from the directory, as its code does.
  image_url text check (
    image_url is null
    or (char_length(image_url) <= 500
        and strpos(image_url, chr(92)) = 0
        and image_url ~ '^https://[^\s/?#@]+([/?#]\S*)?$')
  ),
  -- The image's own size, so the browser keeps its box before it loads (no layout shift).
  image_width smallint check (image_width between 1 and 1000),
  image_height smallint check (image_height between 1 and 1000),
  alt_text text not null check (char_length(alt_text) between 1 and 120),
  sort_order integer not null default 0,
  is_enabled boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles (id) on delete set null,
  constraint footer_badges_image_size check (
    (image_url is null and image_width is null and image_height is null)
    or (image_url is not null and image_width is not null and image_height is not null)
  )
);

-- The footer read: enabled rows in order. The admin list reads the whole (small) table.
create index footer_badges_enabled_order_idx on public.footer_badges (sort_order, created_at) where is_enabled;

create trigger footer_badges_set_updated_at
  before update on public.footer_badges
  for each row execute function public.set_updated_at();

alter table public.footer_badges enable row level security;

revoke all on public.footer_badges from anon, authenticated;
grant select, insert, update, delete on public.footer_badges to service_role;

-- The first batch (Owner 2026-12-11, g-shotviva#183/#190), each in the directory's own code.
-- neeed's entry slug is the expected one; the admin corrects it once the entry exists.
insert into public.footer_badges (name, link_url, rel, image_url, image_width, image_height, alt_text, sort_order) values
  ('Twelve.tools', 'https://twelve.tools', null, 'https://twelve.tools/badge0-white.svg', 200, 54, 'Featured on Twelve Tools', 10),
  ('ToolPilot', 'https://www.toolpilot.ai', null, 'https://www.toolpilot.ai/cdn/shop/files/tp-b-h.svg?v=1694516793', 200, 55, 'Featured on ToolPilot.ai', 20),
  ('ShowMeBest', 'https://showmebest.ai', null, 'https://showmebest.ai/badge/feature-badge-white.webp', 220, 60, 'Featured on ShowMeBestAI', 30),
  ('neeed.directory', 'https://neeed.directory/products/shotviva?utm_source=shotviva', 'noopener', 'https://neeed.directory/badges/neeed-badge-light.svg', 139, 44, 'Featured on neeed.directory', 40),
  ('Postmake', 'https://postmake.io/submit', 'noopener', 'https://postmake.io/postmake_badge_light.png', 240, 76, 'Featured on the Postmake directory', 50);
