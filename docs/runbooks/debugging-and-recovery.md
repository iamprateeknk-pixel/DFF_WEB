# Debugging & Operational Recovery Runbook

Source: V1.3 Annex 08.  
**Golden Rule:** Never manually mark a payment or shipment as "succeeded" or "shipped" to clear an error. Use the admin exception queue and provider reconciliation.

## Read-Only First Diagnostics
```bash
docker compose ps
docker compose logs --tail=100 postgres redis
curl -s http://localhost:9000/health
curl -s http://localhost:9000/ready
```

## Incident Playbooks

| Scenario | First Checks | Safe Recovery Action |
|---|---|---|
| Checkout returns `unknown` | Inspect `request_id`, Shiprocket timeout/status, `courier_policy.version`, and quote expiry. | Retry serviceability safely. Keep cart intact and block payment until verified `serviceable`. |
| Payment uncertain / browser closed | Look up `payment_attempt` and `razorpay_order_id` / `razorpay_payment_id` against Razorpay API. | Replay validated `inbox_event`. If captured after reservation expiry, route to recovery/refund queue. Never double-charge. |
| AWB assignment uncertain | Query Shiprocket for existing order/shipment before retrying. | Reuse existing AWB if created; never create duplicate parcels. Escalate to exception queue if no enabled courier is eligible. |
| Tracking timeline stale | Check webhook signature logs, `inbox_event` dedup keys, and last reconciliation poll timestamp. | Trigger bounded provider poll; preserve latest verified status; mark stale if overdue. |
| Stock mismatch | Compare `stock_balance`, active reservations, and Logic ERP/Invexa sync cursor. | Freeze affected SKU if needed; reconcile via ledger movement. Never run raw SQL stock edits. |
| CMS publish failure / bad content | Validate block schema and R2 asset references. | Roll back `publish_pointer` to last-known-good `page_version` and purge public CDN cache only. |
| Worker / queue lag | Check `/ready`, PostgreSQL/Redis health, and dead-letter queue depth. | Restart worker safely and replay durable `outbox_event` rows within retry budget. |
