-- Run this in Supabase Dashboard > SQL Editor to update the live Make
-- notification trigger after setup.sql was already applied. This version keeps
-- offline-order message selections and includes the target video link.

create or replace function public.offline_order_notification_enabled(p_details jsonb, p_event text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select case
    when coalesce(p_details->>'source', '') <> 'admin_offline' then true
    when p_details ? 'offlineNotificationEvents' then coalesce((p_details->'offlineNotificationEvents') ? p_event, false)
    else true
  end;
$$;

create or replace function public.notify_make_new_order()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  make_webhook_url text;
  customer_digits text;
  customer_phone_digits text;
  author_phone_digits text;
  send_customer_message boolean;
  send_author_message boolean;
begin
  send_customer_message := public.offline_order_notification_enabled(new.details, 'new_order_customer');
  send_author_message := public.offline_order_notification_enabled(new.details, 'new_order_author');
  if not send_customer_message and not send_author_message then
    return new;
  end if;

  select secret.decrypted_secret
    into make_webhook_url
    from vault.decrypted_secrets as secret
   where secret.name = 'make_order_webhook_url'
   limit 1;

  if make_webhook_url is null or make_webhook_url = '' then
    raise warning 'Order notification skipped: make_order_webhook_url is not configured in Supabase Vault.';
    return new;
  end if;

  select nullif(pg_catalog.btrim(settings ->> 'author_phone'), '')
    into author_phone_digits
    from public.site_settings
   where id = 1;
  author_phone_digits := pg_catalog.regexp_replace(
    coalesce(author_phone_digits, '+8801843161825'), '[^0-9]', '', 'g'
  );

  customer_digits := pg_catalog.regexp_replace(new.customer_phone, '[^0-9]', '', 'g');
  customer_phone_digits := case
    when pg_catalog.left(pg_catalog.btrim(new.customer_phone), 1) = '+' then customer_digits
    when customer_digits like '880%' then customer_digits
    when customer_digits like '0%' then '880' || pg_catalog.substr(customer_digits, 2)
    else '880' || customer_digits
  end;

  perform net.http_post(
    url := make_webhook_url,
    body := pg_catalog.jsonb_build_object(
      'event', 'new_order',
      'event_id', new.id,
      'order_id', new.order_number,
      'customer_phone', customer_phone_digits,
      'author_phone', author_phone_digits,
      'send_customer_message', send_customer_message,
      'send_author_message', send_author_message,
      'customer_message', case when send_customer_message then
        E'✅ আপনার অর্ডার সফলভাবে সাবমিট হয়েছে!\n\n🆔 Order ID: ' || new.order_number ||
        case when nullif(pg_catalog.btrim(new.details->>'postLink'), '') is not null then E'\n🔗 Boost Video Link: ' || (new.details->>'postLink') else '' end ||
        E'\n\n📦 অর্ডারের লাইভ আপডেট দেখতে ভিজিট করুন:\nhttps://smmcaptain.xyz/track\n\nকোনো কিছু জানার থাকলে বা অন্য কোনো সহযোগিতার জন্য মেসেজ দিন।\n\nধন্যবাদ ❤️'
        else null end,
      'author_message', case when send_author_message then E'Congrats, New Order Submitted\nOrder ID: ' || new.order_number || E'\nhttps://smmcaptain.xyz/admin/orders.html' else null end,
      'track_url', 'https://smmcaptain.xyz/track'
    ),
    headers := pg_catalog.jsonb_build_object('Content-Type', 'application/json'),
    timeout_milliseconds := 5000
  );

  return new;
exception when others then
  -- Keep order creation working if an external notification service is down.
  raise warning 'Order % saved, but its Make notification could not be queued: %', new.order_number, sqlerrm;
  return new;
end;
$$;

-- All three checks should return true before testing a fresh order.
select
  pg_get_functiondef('public.notify_make_new_order()'::regprocedure) like '%customer_phone_digits%' as phone_is_digits_only,
  pg_get_functiondef('public.notify_make_new_order()'::regprocedure) like '%customer_message%' as customer_message_installed,
  pg_get_functiondef('public.notify_make_new_order()'::regprocedure) like '%author_message%' as author_message_installed;
