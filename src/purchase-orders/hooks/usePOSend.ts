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
      // Only advance draft -> issued. Resending an already-issued PO (e.g. one
      // that's since moved to partially_received/received) must not regress
      // its status back to issued.
      if (po.status === 'draft') {
        await purchaseOrdersApi.update(po.id, {
          jobId: po.jobId,
          supplierId: po.supplierId,
          status: 'issued',
          issuedDate: po.issuedDate,
          notes: po.notes,
          supplierInvoiceRef: po.supplierInvoiceRef,
        });
      }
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
