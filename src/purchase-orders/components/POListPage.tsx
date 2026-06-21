import { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { jobsApi } from '@/jobs/api';
import { usePurchaseOrders } from '../hooks/usePurchaseOrders';
import { useSuppliers } from '@/suppliers/hooks/useSuppliers';
import { POForm } from './POForm';
import { Modal } from '@/shared/components/Modal';
import { JobContextBanner } from '@/shared/components/JobContextBanner';
import { StatusBadge } from '@/shared/components/StatusBadge';
import { formatCurrency } from '@/shared/components/CurrencyCell';
import type { Job, NewPurchaseOrder } from '@/types';

function EyeIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
}

export function POListPage() {
  const { id } = useParams<{ id: string }>();
  const jobId = parseInt(id!, 10);
  const navigate = useNavigate();

  const [job, setJob] = useState<Job | null>(null);
  const [jobError, setJobError] = useState<string | null>(null);
  const { pos, loading, error, createPO } = usePurchaseOrders(jobId);
  const { suppliers } = useSuppliers();
  const [showModal, setShowModal] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    jobsApi.get(jobId)
      .then(setJob)
      .catch((e: unknown) => setJobError(String(e)));
  }, [jobId]);

  const supplierName = (supplierId: number | null) => {
    if (!supplierId) return '—';
    return suppliers.find((s) => s.id === supplierId)?.name ?? `Supplier #${supplierId}`;
  };

  const handleCreate = async (po: NewPurchaseOrder) => {
    setSaving(true);
    try {
      const created = await createPO(po);
      setShowModal(false);
      void navigate(`/jobs/${jobId}/purchase-orders/${created.id}`);
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      {job && <JobContextBanner job={job} />}
      {jobError && <div className="error-msg" style={{ margin: '12px 32px 0' }}>{jobError}</div>}
      <div className="page-header">
        <h1 className="page-title">Purchase Orders</h1>
        <button className="btn btn-primary" onClick={() => setShowModal(true)}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
            <line x1="12" y1="5" x2="12" y2="19" />
            <line x1="5" y1="12" x2="19" y2="12" />
          </svg>
          New PO
        </button>
      </div>
      <div className="page-body">
        {error && <div className="error-msg">{error}</div>}
        <div className="table-container">
          {loading ? (
            <div className="loading">Loading purchase orders…</div>
          ) : (
            <table>
              <thead>
                <tr>
                  <th>PO #</th>
                  <th>Supplier</th>
                  <th>Status</th>
                  <th>Issued Date</th>
                  <th style={{ textAlign: 'right' }}>Total</th>
                  <th style={{ width: 60 }}></th>
                </tr>
              </thead>
              <tbody>
                {pos.length === 0 ? (
                  <tr>
                    <td colSpan={6}>
                      <div className="empty-state">
                        <p>No purchase orders yet. Create your first PO above.</p>
                      </div>
                    </td>
                  </tr>
                ) : (
                  pos.map((po) => (
                    <tr
                      key={po.id}
                      className="clickable"
                      onClick={() => void navigate(`/jobs/${jobId}/purchase-orders/${po.id}`)}
                    >
                      <td style={{ fontWeight: 600, color: '#0f172a' }}>{po.poNumber}</td>
                      <td>{supplierName(po.supplierId)}</td>
                      <td><StatusBadge status={po.status} /></td>
                      <td style={{ color: '#64748b' }}>{po.issuedDate ?? '—'}</td>
                      <td className="currency">{formatCurrency(po.totalAmount)}</td>
                      <td onClick={(e) => e.stopPropagation()}>
                        <div className="row-actions">
                          <button
                            className="btn btn-ghost btn-sm"
                            title="View"
                            onClick={() => void navigate(`/jobs/${jobId}/purchase-orders/${po.id}`)}
                          >
                            <EyeIcon />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {showModal && (
        <Modal title="New Purchase Order" onClose={() => setShowModal(false)}>
          <POForm
            jobId={jobId}
            onSubmit={handleCreate}
            onCancel={() => setShowModal(false)}
            isLoading={saving}
          />
        </Modal>
      )}
    </>
  );
}
