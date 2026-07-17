import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useSubcontractorSwms } from '../hooks/useSubcontractorSwms';
import { useSubcontractorSwmsSelection } from '../hooks/useSubcontractorSwmsSelection';
import { useSuppliers } from '@/suppliers/hooks/useSuppliers';
import { jobFolderApi } from '../api';
import { Modal } from '@/shared/components/Modal';
import { StatusBadge } from '@/shared/components/StatusBadge';
import type { NewSubcontractorSwms, SubcontractorSwms } from '@/types';

interface Props {
  jobId: number;
}

export function SubcontractorSwmsPanel({ jobId }: Props) {
  const navigate = useNavigate();
  const { subSwms, loading, error, createSubSwms, deleteSubSwms, requestByEmail, bulkRequestByEmail, storeFile } =
    useSubcontractorSwms(jobId);
  const { suppliers } = useSuppliers();
  const { selected, toggle, toggleAll, clear, allSelected } =
    useSubcontractorSwmsSelection(subSwms.map(s => s.id));
  const [infoMessage, setInfoMessage] = useState<string | null>(null);
  const [bulkSending, setBulkSending] = useState(false);

  const [showModal, setShowModal] = useState(false);
  const [saving, setSaving] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [supplierId, setSupplierId] = useState<number | ''>('');
  const [subName, setSubName] = useState('');
  const [deletingSub, setDeletingSub] = useState<SubcontractorSwms | null>(null);

  const displayName = (s: { supplierName: string | null; subcontractorName: string | null }) =>
    s.subcontractorName ?? s.supplierName ?? '—';

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setActionError(null);
    try {
      const sub: NewSubcontractorSwms = {
        jobId,
        supplierId: supplierId === '' ? null : supplierId,
        subcontractorName: subName || null,
        status: 'requested',
        requestedDate: null,
        receivedDate: null,
        notes: null,
      };
      await createSubSwms(sub);
      setShowModal(false);
      setSupplierId('');
      setSubName('');
    } catch (err) {
      setActionError(String(err));
    } finally {
      setSaving(false);
    }
  };

  const run = async (fn: () => Promise<unknown>) => {
    setActionError(null);
    try {
      await fn();
    } catch (err) {
      setActionError(String(err));
    }
  };

  const handleBulkSend = async (followUp: boolean) => {
    setBulkSending(true);
    setActionError(null);
    setInfoMessage(null);
    try {
      const result = await bulkRequestByEmail([...selected], followUp);
      if (result.skipped.length > 0) {
        setInfoMessage(`Skipped (no email on file): ${result.skipped.join(', ')}`);
      }
      clear();
    } catch (err) {
      setActionError(String(err));
    } finally {
      setBulkSending(false);
    }
  };

  return (
    <>
      <div className="page-header" style={{ paddingTop: 0 }}>
        <h2 className="page-title" style={{ fontSize: 18 }}>Subcontractor SWMS</h2>
        <button className="btn btn-secondary" onClick={() => setShowModal(true)}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
            <line x1="12" y1="5" x2="12" y2="19" />
            <line x1="5" y1="12" x2="19" y2="12" />
          </svg>
          Add Subcontractor
        </button>
      </div>
      <div className="page-body">
        {(error ?? actionError) && <div className="error-msg">{error ?? actionError}</div>}
        {infoMessage && (
          <div
            style={{
              padding: '8px 12px', background: '#eff6ff', border: '1px solid #bfdbfe',
              borderRadius: 6, fontSize: 13, color: '#1e40af', marginBottom: 12,
              display: 'flex', justifyContent: 'space-between', alignItems: 'center',
            }}
          >
            <span>{infoMessage}</span>
            <button
              onClick={() => setInfoMessage(null)}
              style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#1e40af', fontSize: 16, lineHeight: 1 }}
            >
              ×
            </button>
          </div>
        )}
        {selected.size > 0 && (
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 12 }}>
            <span style={{ fontSize: 13, color: '#64748b' }}>{selected.size} selected</span>
            <button className="btn btn-secondary btn-sm" disabled={bulkSending} onClick={() => { void handleBulkSend(false); }}>
              Request SWMS
            </button>
            <button className="btn btn-secondary btn-sm" disabled={bulkSending} onClick={() => { void handleBulkSend(true); }}>
              Follow up SWMS
            </button>
          </div>
        )}
        <div className="table-container">
          {loading ? (
            <div className="loading">Loading subcontractor SWMS…</div>
          ) : (
            <table>
              <thead>
                <tr>
                  <th style={{ width: 32 }}>
                    <input type="checkbox" checked={allSelected} onChange={toggleAll} />
                  </th>
                  <th>Subcontractor</th>
                  <th>Status</th>
                  <th>Requested</th>
                  <th>Received</th>
                  <th>File</th>
                  <th style={{ width: 320 }}></th>
                </tr>
              </thead>
              <tbody>
                {subSwms.length === 0 ? (
                  <tr>
                    <td colSpan={7}>
                      <div className="empty-state">
                        <p>No subcontractor SWMS tracked yet. Add a subcontractor to request one.</p>
                      </div>
                    </td>
                  </tr>
                ) : (
                  subSwms.map((sub) => (
                    <tr key={sub.id}>
                      <td>
                        <input
                          type="checkbox"
                          checked={selected.has(sub.id)}
                          onChange={() => toggle(sub.id)}
                        />
                      </td>
                      <td style={{ fontWeight: 600, color: '#0f172a' }}>{displayName(sub)}</td>
                      <td><StatusBadge status={sub.status} /></td>
                      <td style={{ color: '#64748b' }}>{sub.requestedDate ?? '—'}</td>
                      <td style={{ color: '#64748b' }}>{sub.receivedDate ?? '—'}</td>
                      <td>
                        {sub.filePath ? (
                          <button
                            className="btn btn-ghost btn-sm"
                            title={sub.filePath}
                            onClick={() => void run(() => jobFolderApi.openPath(sub.filePath!))}
                          >
                            Open file
                          </button>
                        ) : (
                          <span style={{ color: '#94a3b8' }}>—</span>
                        )}
                      </td>
                      <td>
                        <div className="row-actions">
                          <button
                            className="btn btn-ghost btn-sm"
                            title="Open a pre-filled request email"
                            onClick={() => void run(() => requestByEmail(sub.id))}
                          >
                            Request
                          </button>
                          <button
                            className="btn btn-ghost btn-sm"
                            title="Store the returned SWMS file in the job's Dropbox folder"
                            onClick={() => void run(() => storeFile(sub.id))}
                          >
                            Store file
                          </button>
                          <button
                            className="btn btn-ghost btn-sm"
                            title="Review against the checklist"
                            disabled={!sub.filePath && sub.status === 'requested'}
                            onClick={() => void navigate(`/jobs/${jobId}/swms/subcontractor/${sub.id}/review`)}
                          >
                            Review
                          </button>
                          <button
                            className="btn btn-ghost btn-sm"
                            title="Delete"
                            onClick={() => setDeletingSub(sub)}
                          >
                            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                              <path d="M3 6h18M8 6V4a2 2 0 012-2h4a2 2 0 012 2v2m3 0v14a2 2 0 01-2 2H7a2 2 0 01-2-2V6" />
                            </svg>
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
        <Modal title="Add Subcontractor SWMS" onClose={() => setShowModal(false)}>
          <form onSubmit={(e) => void handleCreate(e)}>
            <div className="form-group">
              <label className="form-label">Supplier</label>
              <select
                className="form-select"
                value={supplierId}
                onChange={(e) => setSupplierId(e.target.value === '' ? '' : parseInt(e.target.value, 10))}
              >
                <option value="">— Not in supplier list —</option>
                {suppliers.map((s) => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </select>
            </div>
            <div className="form-group">
              <label className="form-label">Subcontractor name {supplierId === '' ? '*' : '(override)'}</label>
              <input
                className="form-input"
                value={subName}
                onChange={(e) => setSubName(e.target.value)}
                required={supplierId === ''}
                placeholder="Company or contact name"
              />
            </div>
            <div className="modal-footer">
              <button type="button" className="btn btn-secondary" onClick={() => setShowModal(false)} disabled={saving}>
                Cancel
              </button>
              <button type="submit" className="btn btn-primary" disabled={saving}>
                {saving ? 'Saving…' : 'Add'}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {deletingSub && (
        <Modal
          title="Delete Subcontractor SWMS"
          onClose={() => setDeletingSub(null)}
          footer={
            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
              <button className="btn btn-ghost" onClick={() => setDeletingSub(null)}>Cancel</button>
              <button
                className="btn btn-danger"
                onClick={() => {
                  void run(() => deleteSubSwms(deletingSub.id));
                  setDeletingSub(null);
                }}
              >
                Delete
              </button>
            </div>
          }
        >
          <p>Delete the SWMS record for <strong>{displayName(deletingSub)}</strong>?</p>
        </Modal>
      )}
    </>
  );
}
