import { useState } from 'react';
import type { NewSupplier } from '@/types';

interface Props {
  initialValues?: Partial<NewSupplier>;
  onSubmit: (supplier: NewSupplier) => Promise<void>;
  onCancel: () => void;
  isLoading?: boolean;
}

export function SupplierForm({ initialValues, onSubmit, onCancel, isLoading }: Props) {
  const [values, setValues] = useState<NewSupplier>({
    name: initialValues?.name ?? '',
    contactName: initialValues?.contactName ?? null,
    phone: initialValues?.phone ?? null,
    email: initialValues?.email ?? null,
    abn: initialValues?.abn ?? null,
    trades: initialValues?.trades ?? null,
  });

  const handleChange = (field: keyof NewSupplier, value: string | null) => {
    setValues((prev) => ({ ...prev, [field]: value || null }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await onSubmit(values);
  };

  return (
    <form onSubmit={(e) => { void handleSubmit(e); }}>
      <div className="form-group">
        <label className="form-label">Supplier Name *</label>
        <input
          className="form-input"
          value={values.name}
          onChange={(e) => handleChange('name', e.target.value)}
          required
          placeholder="e.g. ABC Electrical"
        />
      </div>
      <div className="form-grid-2">
        <div className="form-group">
          <label className="form-label">Contact Name</label>
          <input
            className="form-input"
            value={values.contactName ?? ''}
            onChange={(e) => handleChange('contactName', e.target.value)}
            placeholder="e.g. John Smith"
          />
        </div>
        <div className="form-group">
          <label className="form-label">Phone</label>
          <input
            className="form-input"
            value={values.phone ?? ''}
            onChange={(e) => handleChange('phone', e.target.value)}
            placeholder="e.g. 02 9000 0000"
          />
        </div>
      </div>
      <div className="form-grid-2">
        <div className="form-group">
          <label className="form-label">Email</label>
          <input
            className="form-input"
            type="email"
            value={values.email ?? ''}
            onChange={(e) => handleChange('email', e.target.value)}
            placeholder="e.g. contact@example.com"
          />
        </div>
        <div className="form-group">
          <label className="form-label">ABN</label>
          <input
            className="form-input"
            value={values.abn ?? ''}
            onChange={(e) => handleChange('abn', e.target.value)}
            placeholder="e.g. 12 345 678 901"
          />
        </div>
      </div>
      <div className="form-group">
        <label className="form-label">Trades</label>
        <input
          className="form-input"
          value={values.trades ?? ''}
          onChange={(e) => handleChange('trades', e.target.value)}
          placeholder="e.g. Electrical, Plumbing"
        />
      </div>
      <div className="modal-footer" style={{ padding: 0, marginTop: 4, border: 'none' }}>
        <button type="button" className="btn btn-secondary" onClick={onCancel}>
          Cancel
        </button>
        <button type="submit" className="btn btn-primary" disabled={isLoading}>
          {isLoading ? 'Saving…' : 'Save Supplier'}
        </button>
      </div>
    </form>
  );
}
