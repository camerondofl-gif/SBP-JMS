import { useState } from 'react';
import { purchaseOrdersApi } from '../api';
import type { PurchaseOrder } from '@/types';

export function usePOSend() {
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);

  async function sendPO(po: PurchaseOrder): Promise<boolean> {
    setSending(true);
    setSendError(null);
    try {
      await purchaseOrdersApi.sendEmail(po.id);
      await purchaseOrdersApi.update(po.id, {
        jobId: po.jobId,
        supplierId: po.supplierId,
        status: 'issued',
        issuedDate: po.issuedDate,
        notes: po.notes,
        supplierInvoiceRef: po.supplierInvoiceRef,
      });
      return true;
    } catch (err) {
      setSendError(String(err));
      return false;
    } finally {
      setSending(false);
    }
  }

  function clearSendError() {
    setSendError(null);
  }

  return { sendPO, sending, sendError, clearSendError };
}
