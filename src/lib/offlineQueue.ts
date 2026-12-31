import { supabase } from './supabase';

export interface OfflineInvoicePayload {
  client_idempotency_key: string;
  queued_at: string;
  rpc_args: Record<string, unknown>;
  summary_label: string;
}

const QUEUE_KEY = 'darzidesk_offline_invoices_v1';

export function getOfflineQueue(): OfflineInvoicePayload[] {
  try {
    const raw = localStorage.getItem(QUEUE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function enqueueOfflineInvoice(item: OfflineInvoicePayload): OfflineInvoicePayload[] {
  const current = getOfflineQueue();
  if (current.some((x) => x.client_idempotency_key === item.client_idempotency_key)) {
    return current;
  }
  const next = [...current, item];
  localStorage.setItem(QUEUE_KEY, JSON.stringify(next));
  return next;
}

export function removeOfflineInvoice(idempotencyKey: string): OfflineInvoicePayload[] {
  const next = getOfflineQueue().filter((x) => x.client_idempotency_key !== idempotencyKey);
  localStorage.setItem(QUEUE_KEY, JSON.stringify(next));
  return next;
}

export async function syncOfflineInvoices(): Promise<{
  synced: number;
  failed: number;
  remaining: number;
}> {
  const queue = getOfflineQueue();
  let synced = 0;
  let failed = 0;

  for (const item of queue) {
    try {
      const { error } = await supabase.rpc('create_invoice_atomic', item.rpc_args);
      if (error) {
        failed += 1;
      } else {
        removeOfflineInvoice(item.client_idempotency_key);
        synced += 1;
      }
    } catch {
      failed += 1;
    }
  }

  return {
    synced,
    failed,
    remaining: getOfflineQueue().length,
  };
}
