import { useState } from 'react';
import type { NewJob, JobStatus } from '@/types';

interface Props {
  initialValues?: Partial<NewJob>;
  onSubmit: (job: NewJob) => Promise<void>;
  onCancel: () => void;
  isLoading?: boolean;
}

const statusOptions: { value: JobStatus; label: string }[] = [
  { value: 'planning', label: 'Planning' },
  { value: 'active', label: 'Active' },
  { value: 'on_hold', label: 'On Hold' },
  { value: 'complete', label: 'Complete' },
  { value: 'cancelled', label: 'Cancelled' },
];

export function JobForm({ initialValues, onSubmit, onCancel, isLoading }: Props) {
  const [values, setValues] = useState<NewJob>({
    jobNumber: initialValues?.jobNumber ?? '',
    name: initialValues?.name ?? '',
    clientName: initialValues?.clientName ?? '',
    address: initialValues?.address ?? '',
    status: initialValues?.status ?? 'planning',
    startDate: initialValues?.startDate ?? null,
    endDate: initialValues?.endDate ?? null,
  });

  const handleChange = (field: keyof NewJob, value: string | null) => {
    setValues((prev) => ({ ...prev, [field]: value }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await onSubmit(values);
  };

  return (
    <form onSubmit={(e) => { void handleSubmit(e); }}>
      <div className="form-grid-2">
        <div className="form-group">
          <label className="form-label">Job Number *</label>
          <input
            className="form-input"
            value={values.jobNumber}
            onChange={(e) => handleChange('jobNumber', e.target.value)}
            required
            placeholder="e.g. J-001"
          />
        </div>
        <div className="form-group">
          <label className="form-label">Status</label>
          <select
            className="form-select"
            value={values.status}
            onChange={(e) => handleChange('status', e.target.value)}
          >
            {statusOptions.map((opt) => (
              <option key={opt.value} value={opt.value}>{opt.label}</option>
            ))}
          </select>
        </div>
      </div>
      <div className="form-group">
        <label className="form-label">Job Name *</label>
        <input
          className="form-input"
          value={values.name}
          onChange={(e) => handleChange('name', e.target.value)}
          required
          placeholder="e.g. Commercial Office Fitout"
        />
      </div>
      <div className="form-group">
        <label className="form-label">Client Name *</label>
        <input
          className="form-input"
          value={values.clientName}
          onChange={(e) => handleChange('clientName', e.target.value)}
          required
          placeholder="e.g. Acme Corp"
        />
      </div>
      <div className="form-group">
        <label className="form-label">Address *</label>
        <input
          className="form-input"
          value={values.address}
          onChange={(e) => handleChange('address', e.target.value)}
          required
          placeholder="e.g. 123 Main St, Sydney NSW 2000"
        />
      </div>
      <div className="form-grid-2">
        <div className="form-group">
          <label className="form-label">Start Date</label>
          <input
            className="form-input"
            type="date"
            value={values.startDate ?? ''}
            onChange={(e) => handleChange('startDate', e.target.value || null)}
          />
        </div>
        <div className="form-group">
          <label className="form-label">End Date</label>
          <input
            className="form-input"
            type="date"
            value={values.endDate ?? ''}
            onChange={(e) => handleChange('endDate', e.target.value || null)}
          />
        </div>
      </div>
      <div className="modal-footer" style={{ padding: 0, marginTop: 4, border: 'none' }}>
        <button type="button" className="btn btn-secondary" onClick={onCancel}>
          Cancel
        </button>
        <button type="submit" className="btn btn-primary" disabled={isLoading}>
          {isLoading ? 'Saving…' : 'Save Job'}
        </button>
      </div>
    </form>
  );
}
