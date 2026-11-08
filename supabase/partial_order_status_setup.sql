-- Run in Supabase Dashboard > SQL Editor to enable the Partial order status.
alter table public.orders drop constraint if exists orders_status_workflow_check;
alter table public.orders add constraint orders_status_workflow_check
  check (status in ('pending', 'processing', 'partial', 'completed', 'cancelled'));
