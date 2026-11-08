-- Run in Supabase Dashboard > SQL Editor to enable admin edits to existing orders.
do $$
declare
  check_name text;
begin
  for check_name in
    select conname
      from pg_catalog.pg_constraint
     where conrelid = 'public.order_notification_queue'::regclass
       and contype = 'c'
       and pg_catalog.pg_get_constraintdef(oid) ilike '%event_type%'
  loop
    execute pg_catalog.format('alter table public.order_notification_queue drop constraint %I', check_name);
  end loop;
end;
$$;
alter table public.order_notification_queue
  add constraint order_notification_queue_event_type_check
  check (event_type in ('processing_started', 'expiry_reminder', 'order_completed', 'order_cancelled', 'admin_order_update'));

create or replace function public.start_campaign_order_timer()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  duration_days integer;
begin
  if new.status = 'processing' and old.status is distinct from new.status then
    if coalesce(new.details->>'days', '') !~ '^[0-9]{1,3}$' then
      raise exception 'Cannot start processing: this order has no valid duration.' using errcode = '22023';
    end if;
    duration_days := (new.details->>'days')::integer;
    if duration_days < 1 or duration_days > 365 then
      raise exception 'Cannot start processing: order duration must be between 1 and 365 days.' using errcode = '22023';
    end if;
    new.processing_started_at := clock_timestamp();
    new.completion_at := new.processing_started_at + duration_days * interval '1 day';
    new.expiry_reminder_sent_at := null;
    new.completed_at := null;
  elsif new.status = 'partial' and old.status is distinct from new.status then
    new.completion_at := null;
    new.completed_at := null;
  elsif new.status = 'completed' and old.status is distinct from new.status then
    new.completed_at := coalesce(new.completed_at, clock_timestamp());
  end if;
  return new;
end;
$$;
drop trigger if exists orders_start_duration_timer on public.orders;
create trigger orders_start_duration_timer
  before update of status on public.orders
  for each row execute function public.start_campaign_order_timer();
update public.orders set completion_at = null, completed_at = null where status = 'partial';

drop function if exists public.admin_update_order(uuid, text, text, jsonb);
drop function if exists public.admin_update_order(uuid, text, text, jsonb, text);
drop function if exists public.admin_update_order(uuid, text, text, jsonb, text, text);
create or replace function public.admin_update_order(
  p_order_id uuid,
  p_customer_phone text,
  p_ad_whatsapp text,
  p_details jsonb,
  p_customer_message text,
  p_status text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  phone_input text := pg_catalog.btrim(coalesce(p_customer_phone, ''));
  phone_digits text;
  normalized_phone text;
  recipient_whatsapp text := pg_catalog.btrim(coalesce(p_ad_whatsapp, ''));
  customer_message text := pg_catalog.btrim(coalesce(p_customer_message, ''));
  updated_details jsonb := p_details;
  order_row public.orders%rowtype;
  duration_days integer;
  daily_budget numeric;
begin
  if coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '') <> 'site_admin' then
    raise exception 'Site admin access is required.' using errcode = '42501';
  end if;
  if p_order_id is null or p_details is null or pg_catalog.jsonb_typeof(p_details) <> 'object' then
    raise exception 'A valid order and campaign details object are required.' using errcode = '22023';
  end if;
  if pg_catalog.length(customer_message) < 1 or pg_catalog.length(customer_message) > 2000 then
    raise exception 'Enter a customer message between 1 and 2000 characters.' using errcode = '22023';
  end if;
  if p_status is not null and p_status <> 'partial' then
    raise exception 'This update only supports the Partial status.' using errcode = '22023';
  end if;
  phone_digits := pg_catalog.regexp_replace(phone_input, '[^0-9]', '', 'g');
  if phone_input like '00%' then
    phone_digits := pg_catalog.substr(phone_digits, 3);
  elsif pg_catalog.left(phone_digits, 1) = '0' then
    phone_digits := '880' || pg_catalog.substr(phone_digits, 2);
  elsif pg_catalog.left(phone_digits, 3) <> '880' and pg_catalog.length(phone_digits) <= 10 then
    phone_digits := '880' || phone_digits;
  end if;
  if phone_digits !~ '^[1-9][0-9]{7,14}$' then
    raise exception 'Enter a valid customer WhatsApp number.' using errcode = '22023';
  end if;
  if pg_catalog.length(recipient_whatsapp) > 24 then
    raise exception 'Ad recipient WhatsApp number is too long.' using errcode = '22023';
  end if;
  if updated_details ? 'days' then
    if coalesce(updated_details->>'days', '') !~ '^[0-9]{1,3}$' then
      raise exception 'Duration must be a whole number between 1 and 365 days.' using errcode = '22023';
    end if;
    duration_days := (updated_details->>'days')::integer;
    if duration_days < 1 or duration_days > 365 then
      raise exception 'Duration must be between 1 and 365 days.' using errcode = '22023';
    end if;
  end if;
  if updated_details ? 'dailyBudgetUsd' then
    if coalesce(updated_details->>'dailyBudgetUsd', '') !~ '^[0-9]+(\.[0-9]{1,2})?$' then
      raise exception 'Enter a valid daily budget with up to two decimal places.' using errcode = '22023';
    end if;
    daily_budget := (updated_details->>'dailyBudgetUsd')::numeric;
    if daily_budget < 2 or daily_budget > 1000 then
      raise exception 'Daily boost budget must be between $2.00 and $1,000.00 USD.' using errcode = '22023';
    end if;
  end if;
  if daily_budget is not null and duration_days is not null then
    updated_details := pg_catalog.jsonb_set(updated_details, '{totalBudgetUsd}', pg_catalog.to_jsonb(daily_budget * duration_days), true);
  end if;

  update public.orders o
     set customer_phone = '+' || phone_digits,
         ad_whatsapp = recipient_whatsapp,
         details = updated_details,
         status = coalesce(p_status, o.status),
         completion_at = case
           when p_status = 'partial' then null
           when o.status = 'processing' and duration_days is not null and o.processing_started_at is not null
             then o.processing_started_at + duration_days * interval '1 day'
           else o.completion_at
         end
   where o.id = p_order_id
   returning o.* into order_row;
  if not found then
    raise exception 'Order not found.' using errcode = 'P0002';
  end if;
  insert into public.order_notification_queue (order_id, event_type, message)
  values (order_row.id, 'admin_order_update', customer_message)
  on conflict (order_id, event_type) do update
    set message = excluded.message,
        queued_at = clock_timestamp(),
        next_attempt_at = clock_timestamp(),
        attempt_count = 0,
        request_id = null,
        request_sent_at = null,
        delivered_at = null,
        last_error = null;
  return pg_catalog.to_jsonb(order_row);
end;
$$;

revoke all on function public.admin_update_order(uuid, text, text, jsonb, text, text) from public, anon;
grant execute on function public.admin_update_order(uuid, text, text, jsonb, text, text) to authenticated;
