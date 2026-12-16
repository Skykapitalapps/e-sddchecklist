-- esg_activities — the community engagement log.
--
-- The API route (server/routes/esg-activities.js) and the UI tab (ESG Activities,
-- inside the External Grievances page) are both live and have been since the route
-- was mounted, but this table was never created. The client wraps its fetch in
-- .catch(() => ({ data: [] })), so every call fails silently and the tab shows an
-- empty log rather than an error.
--
-- Creating it turns on two KPIs the lender SMR asks for:
--   Stakeholder engagement activities   (count of rows in the period)
--   Community awareness sessions        (needs `category`, added below)
--
-- Columns match the route's insert payload exactly; `category` is the one addition,
-- so awareness sessions can be separated from consultations, donations and trainings.

create table if not exists public.esg_activities (
  id              bigserial primary key,
  activity_date   date        not null,
  project_id      bigint      references public.grv_projects(id)      on delete set null,
  sub_section_id  bigint      references public.grv_sub_sections(id)  on delete set null,
  community_name  text,
  title           text        not null,
  description     text,
  participants    integer,
  conducted_by    text,
  -- Not in the current route payload. Add it here so the SMR's "Community
  -- awareness sessions delivered" row can be counted separately from the rest;
  -- the route passes unknown body keys through its PATCH allow-list only, so
  -- wire it into the POST payload when you want the form to set it.
  category        text        check (category in (
                    'consultation', 'awareness', 'training', 'donation',
                    'disclosure', 'grievance_outreach', 'other')),
  created_by      text,
  -- Which client the row belongs to; server/workspace.js scopes every query
  -- on it. Without it every workspace saw every other workspace's activities.
  workspace_id    int,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz
);

create index if not exists esg_activities_date_idx     on public.esg_activities (activity_date desc);
create index if not exists esg_activities_project_idx  on public.esg_activities (project_id);
create index if not exists esg_activities_section_idx  on public.esg_activities (sub_section_id);
create index if not exists esg_activities_category_idx on public.esg_activities (category);

-- The server uses the service-role key, which bypasses RLS. Enable it anyway so a
-- future anon/authenticated key cannot read the table by default.
alter table public.esg_activities enable row level security;
