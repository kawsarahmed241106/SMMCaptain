# Supabase order setup

## Install or update the database

`supabase/setup.sql` is the consolidated setup file. Run the complete file in Supabase Dashboard → SQL Editor. It applies the base schema, payment-required UddoktaPay flow, order tracking, admin-created offline orders, Processing timers, cancellation reasons, and Make webhook queue. It also updates the old trigger/RPC definitions and removes the temporary expiry-test RPC from earlier installs. The SQL can be rerun to refresh the installed functions and policies; the scheduled order timer is rescheduled by the script.

The Admin orders page shows the total pending ad budget plus the remaining balance of processing orders. Processing balances decrease once per 24 hours from the exact `processing_started_at` timestamp, and the summary includes every paid order regardless of the 100-order display limit. Run the complete setup file after updating the site so the admin summary RPC and processing timer behavior are installed.

One-day orders use the six-hour expiry reminder; longer orders use the 24-hour reminder.

Admins can schedule one or more custom WhatsApp messages on each order. Enter the date and time in Dhaka time (UTC+06:00); the existing 10-second Supabase timer dispatches due messages through the Make `admin_order_update` route. Pending messages can be cancelled from the order card.

To publish the revised Bengali site copy and support-menu defaults, and allow campaign location to be left blank, also run `supabase/update_bengali_site_copy.sql` in SQL Editor.

Before running it, enable Supabase Vault if needed. The script enables `pg_net` and `pg_cron`. Add a Vault secret named `make_order_webhook_url` whose value is your Make custom webhook URL. Keep Green API credentials only in Make, never in SQL or this repository.

For current installations, run the entire updated `setup.sql` once in SQL Editor to add the cancellation-reason field, public tracker field, and notification updates. Offline order entries save the selected automatic WhatsApp message types with each order. Update the Make `new_order` routes to filter on `send_customer_message = true` and `send_author_message = true` so only selected messages are sent. Ensure the Make scenario routes include the `order_cancelled` event after the SQL runs.

## Admin orders and public tracking

Sign in at `/admin/`, then open `/admin/orders.html`. Admin access is enforced with the `site_admin` app-metadata role and orders table RLS. When the status is changed to **Cancelled**, enter a cancellation reason and save it. The public tracker shows that reason on the cancelled order card.

The tracker accepts an order ID or customer phone number. Phone searches return the customer's orders newest first. It returns only public tracking fields and never returns phone numbers or campaign details.

## Green API and Make

The Make webhook receives phone numbers as international digits without `+`: `01570284251` becomes `8801570284251`. Make appends `@c.us` when constructing Green API's `chatId`, such as `8801570284251@c.us`.

Use [`MAKE_GREEN_API_SETUP.md`](MAKE_GREEN_API_SETUP.md) for exact event routes, Green API request URL/body mappings, and troubleshooting. New orders include separate `customer_message` and `author_message` fields. Processing, expiry, completion, and cancellation events include the customer `message` field. Supabase adds the order ID and target video link to the customer message templates when available.

The database queues lifecycle events and retries explicit request failures. A `200 Accepted` response only means Make accepted the webhook; inspect its scenario history and Green API response/message logs for final delivery.

Confirm the automated completion/reminder job is active with:

```sql
select jobid, jobname, schedule, command
from cron.job
where jobname = 'campaign-order-duration-timers';
```
