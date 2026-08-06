import type { POFilters } from '../filterPos';
import type { POStatus, Supplier } from '@/types';

interface Props {
  filters: POFilters;
  onChange: (filters: POFilters) => void;
  suppliers: Supplier[];
  lineItemsError: string | null;
}

const statusOptions: { value: POStatus; label: string }[] = [
  { value: 'draft', label: 'Draft' },
  { value: 'issued', label: 'Issued' },
  { value: 'partially_received', label: 'Partially Received' },
  { value: 'received', label: 'Received' },
  { value: 'cancelled', label: 'Cancelled' },
];

export function activeFilterCount(filters: POFilters): number {
  let count = 0;
  if (filters.search.trim()) count += 1;
  if (filters.statuses.length > 0) count += 1;
  if (filters.supplierIds.length > 0) count += 1;
  if (filters.dateFrom || filters.dateTo) count += 1;
  return count;
}

export function POFilterBar({ filters, onChange, suppliers, lineItemsError }: Props) {
  const toggleStatus = (status: POStatus) => {
    const statuses = filters.statuses.includes(status)
      ? filters.statuses.filter((s) => s !== status)
      : [...filters.statuses, status];
    onChange({ ...filters, statuses });
  };

  const toggleSupplier = (supplierId: number) => {
    const supplierIds = filters.supplierIds.includes(supplierId)
      ? filters.supplierIds.filter((id) => id !== supplierId)
      : [...filters.supplierIds, supplierId];
    onChange({ ...filters, supplierIds });
  };

  const clearFilters = () => {
    onChange({ search: '', statuses: [], supplierIds: [], dateFrom: null, dateTo: null });
  };

  return (
    <div className="table-toolbar filter-row">
      <div className="filter-group">
        <label className="filter-group-label">Keyword</label>
        <input
          className="search-input"
          placeholder="PO #, notes, invoice ref, line items…"
          value={filters.search}
          onChange={(e) => onChange({ ...filters, search: e.target.value })}
        />
        {lineItemsError && <div className="filter-inline-error">{lineItemsError}</div>}
      </div>

      <div className="filter-group">
        <label className="filter-group-label">Status</label>
        <div className="filter-checkbox-group">
          {statusOptions.map((opt) => (
            <label key={opt.value} className="filter-checkbox">
              <input
                type="checkbox"
                checked={filters.statuses.includes(opt.value)}
                onChange={() => toggleStatus(opt.value)}
              />
              {opt.label}
            </label>
          ))}
        </div>
      </div>

      <div className="filter-group">
        <label className="filter-group-label">Supplier</label>
        <div className="filter-checkbox-group filter-checkbox-group-scroll">
          {suppliers.map((s) => (
            <label key={s.id} className="filter-checkbox">
              <input
                type="checkbox"
                checked={filters.supplierIds.includes(s.id)}
                onChange={() => toggleSupplier(s.id)}
              />
              {s.name}
            </label>
          ))}
        </div>
      </div>

      <div className="filter-group">
        <label className="filter-group-label">Issued date</label>
        <div className="filter-date-range">
          <input
            className="form-input"
            type="date"
            value={filters.dateFrom ?? ''}
            onChange={(e) => onChange({ ...filters, dateFrom: e.target.value || null })}
          />
          <span>to</span>
          <input
            className="form-input"
            type="date"
            value={filters.dateTo ?? ''}
            onChange={(e) => onChange({ ...filters, dateTo: e.target.value || null })}
          />
        </div>
      </div>

      {activeFilterCount(filters) > 0 && (
        <button className="btn btn-ghost btn-sm" onClick={clearFilters}>
          Clear filters
        </button>
      )}
    </div>
  );
}
