-- =============================================================================
-- DarziDesk — Security Hardening Migration
-- 1. Pins search_path = public on all 4 trigger functions
-- 2. Revokes EXECUTE from anon/public on all public SECURITY DEFINER functions
--    so unauthenticated callers cannot reach /rest/v1/rpc/*
-- 3. Restricts internal helper functions (handle_new_user, log_audit,
--    next_doc_number) from direct client RPC execution
-- =============================================================================

alter function public.set_updated_at() set search_path = public;
alter function public.prevent_mutation() set search_path = public;
alter function public.guard_stock_ledger_immutable() set search_path = public;
alter function public.guard_measurement_immutable() set search_path = public;

revoke execute on all functions in schema public from public, anon;

-- Grant authenticated execution strictly on client-facing RPCs
grant execute on function
  public.current_user_role(),
  public.is_owner(),
  public.is_owner_or_manager(),
  public.is_sales_or_above(),
  public.is_staff_assigned_to_job(uuid),
  public.list_assignable_staff(),
  public.update_shop_settings(jsonb),
  public.manage_user_role(uuid, text, text, boolean, text),
  public.upsert_tax_rate(uuid, text, integer, text, text, boolean),
  public.clear_demo_data(),
  public.export_backup_snapshot(),
  public.create_product_with_variant(jsonb, jsonb),
  public.upsert_product_variant(uuid, uuid, jsonb),
  public.record_stock_movement(uuid, text, numeric, text, bigint),
  public.create_purchase_order(uuid, date, text, jsonb),
  public.confirm_grn(uuid, uuid, text, text, jsonb),
  public.save_and_post_stock_count(text, jsonb, boolean),
  public.save_measurement_version(uuid, uuid, uuid, text, jsonb, text, jsonb, text),
  public.upsert_measurement_template(uuid, text, text, jsonb, integer),
  public.create_service_order(uuid, text, jsonb),
  public.transition_job_stage(uuid, uuid, text, text, text),
  public.assign_job_staff(uuid, uuid, uuid),
  public.dispatch_to_vendor(uuid, uuid, text, date, bigint, text),
  public.mark_vendor_returned(uuid, bigint),
  public.save_workflow_stage(uuid, text, text, text, integer, boolean, boolean),
  public.create_invoice_atomic(text, uuid, text, bigint, text, jsonb, jsonb, text),
  public.record_invoice_payment(uuid, text, bigint, text, text),
  public.create_refund_credit_note(uuid, bigint, text, text, uuid, numeric)
to authenticated;

-- Explicitly revoke internal helpers from authenticated
revoke execute on function
  public.handle_new_user(),
  public.log_audit(text, text, text, jsonb),
  public.next_doc_number(text, integer)
from authenticated;
