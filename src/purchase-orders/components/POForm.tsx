import { useState } from 'react';
import { useSuppliers } from '@/suppliers/hooks/useSuppliers';
import type { NewPurchaseOrder, POStatus } from '@/types';

interface Props {
  jobId: number;
  initialValues?: Partial<NewPurchaseOrder>;
  onSubmit: (po: NewPurchaseOrder) => Promise<void>;
  onCancel: () => void;
  isLoading?: boolean;
}

const statusOptions: { value: POStatus; label: string }[] = [
  { value: 'draft', label: 'Draft' },
  { value: 'issued', label: 'Issued' },
  { value: 'partially_received', label: 'Partially Received' },
  { value: 'received', label: 'Received' },
  { value: 'cancelled', label: 'Cancelled' },
];

export function POForm({ jobId, initialValues, onSubmit, onCancel, isLoading }: Props) {
  const { suppliers } = useSuppliers();
  const [values, setValues] = useState<NewPurchaseOrder>({
    jobId,
    supplierId: initialValues?.supplierId ?? null,
    status: initialValues?.status ?? 'draft',
    issuedDate: initialValues?.issuedDate ?? null,
    notes: initialValues?.notes ?? null,
    supplierInvoiceRef: initialValues?.supplierInvoiceRef ?? null,
  });

  const handleChange = (field: keyof NewPurchaseOrder, value: string | number | null) => {
    setValues((prev) => ({ ...prev, [field]: value }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await onSubmit(values);
  };

  return (
    <form onSubmit={(e) => { void handleSubmit(e); }}>
      <div className="form-group">
        <label className="form-label">Status</label>
        <select
          className="form-select"
          value={values.status}
          onChange={(e) => handleChange('status', e.target.value as POStatus)}
        >
          {statusOptions.map((opt) => (
            <option key={opt.value} value={opt.value}>{opt.label}</option>
          ))}
        </select>
      </div>
      <div className="form-group">
        <label className="form-label">Supplier</label>
        <select
          className="form-select"
          value={values.supplierId ?? ''}
          onChange={(e) => handleChange('supplierId', e.target.value ? parseInt(e.target.value, 10) : null)}
        >
          <option value="">No supplier</option>
          {suppliers.map((s) => (
            <option key={s.id} value={s.id}>{s.name}</option>
          ))}
        </select>
      </div>
      <div className="form-group">
        <label className="form-label">Issued Date</label>
        <input
          className="form-input"
          type="date"
          value={values.issuedDate ?? ''}
          onChange={(e) => handleChange('issuedDate', e.target.value || null)}
        />
      </div>
      <div className="form-group">
        <label className="form-label">Notes</label>
        <textarea
          className="form-textarea"
          value={values.notes ?? ''}
          onChange={(e) => handleChange('notes', e.target.value || null)}
          placeholder="Optional notes…"
        />
      </div>
      <div className="modal-footer" style={{ padding: 0, marginTop: 4, border: 'none' }}>
        <button type="button" className="btn btn-secondary" onClick={onCancel}>
          Cancel
        </button>
        <button type="submit" className="btn btn-primary" disabled={isLoading}>
          {isLoading ? 'Saving…' : 'Save PO'}
        </button>
      </div>
    </form>
  );
}
