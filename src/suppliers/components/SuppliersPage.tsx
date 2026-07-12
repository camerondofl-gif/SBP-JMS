import { useState } from 'react';
import { useSuppliers } from '../hooks/useSuppliers';
import { SupplierForm } from './SupplierForm';
import { Modal } from '@/shared/components/Modal';
import type { Supplier, NewSupplier } from '@/types';

function EditIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
      <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
    </svg>
  );
}

function TrashIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <polyline points="3 6 5 6 21 6" />
      <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
      <path d="M10 11v6M14 11v6" />
      <path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" />
    </svg>
  );
}

export function SuppliersPage() {
  const { suppliers, loading, error, createSupplier, updateSupplier, deleteSupplier } = useSuppliers();
  const [showModal, setShowModal] = useState(false);
  const [editingSupplier, setEditingSupplier] = useState<Supplier | null>(null);
  const [deletingSupplier, setDeletingSupplier] = useState<Supplier | null>(null);
  const [saving, setSaving] = useState(false);

  const handleCreate = async (supplier: NewSupplier) => {
    setSaving(true);
    try {
      await createSupplier(supplier);
      setShowModal(false);
    } finally {
      setSaving(false);
    }
  };

  const handleEdit = async (supplier: NewSupplier) => {
    if (!editingSupplier) return;
    setSaving(true);
    try {
      await updateSupplier(editingSupplier.id, supplier);
      setEditingSupplier(null);
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteConfirm = async () => {
    if (!deletingSupplier) return;
    await deleteSupplier(deletingSupplier.id);
    setDeletingSupplier(null);
  };

  return (
    <>
      <div className="page-header">
        <h1 className="page-title">Suppliers</h1>
        <button className="btn btn-primary" onClick={() => setShowModal(true)}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
            <line x1="12" y1="5" x2="12" y2="19" />
            <line x1="5" y1="12" x2="19" y2="12" />
          </svg>
          New Supplier
        </button>
      </div>
      <div className="page-body">
        {error && <div className="error-msg">{error}</div>}
        <div className="table-container">
          {loading ? (
            <div className="loading">Loading suppliers…</div>
          ) : (
            <table>
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Contact</th>
                  <th>Email</th>
                  <th>Phone</th>
                  <th>ABN</th>
                  <th>Trades</th>
                  <th style={{ width: 80 }}></th>
                </tr>
              </thead>
              <tbody>
                {suppliers.length === 0 ? (
                  <tr>
                    <td colSpan={7}>
                      <div className="empty-state">
                        <p>No suppliers yet. Add your first supplier above.</p>
                      </div>
                    </td>
                  </tr>
                ) : (
                  suppliers.map((s) => (
                    <tr key={s.id}>
                      <td style={{ fontWeight: 600, color: '#0f172a' }}>{s.name}</td>
                      <td style={{ color: '#64748b' }}>{s.contactName ?? '—'}</td>
                      <td style={{ color: '#64748b' }}>{s.email ?? '—'}</td>
                      <td style={{ color: '#64748b' }}>{s.phone ?? '—'}</td>
                      <td style={{ color: '#64748b' }}>{s.abn ?? '—'}</td>
                      <td style={{ color: '#64748b' }}>{s.trades ?? '—'}</td>
                      <td>
                        <div className="row-actions">
                          <button
                            className="btn btn-ghost btn-sm"
                            title="Edit"
                            onClick={() => setEditingSupplier(s)}
                          >
                            <EditIcon />
                          </button>
                          <button
                            className="btn btn-ghost btn-sm"
                            title="Delete"
                            style={{ color: '#ef4444' }}
                            onClick={() => setDeletingSupplier(s)}
                          >
                            <TrashIcon />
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
        <Modal title="New Supplier" onClose={() => setShowModal(false)}>
          <SupplierForm
            onSubmit={handleCreate}
            onCancel={() => setShowModal(false)}
            isLoading={saving}
          />
        </Modal>
      )}

      {editingSupplier && (
        <Modal title="Edit Supplier" onClose={() => setEditingSupplier(null)}>
          <SupplierForm
            initialValues={editingSupplier}
            onSubmit={handleEdit}
            onCancel={() => setEditingSupplier(null)}
            isLoading={saving}
          />
        </Modal>
      )}

      {deletingSupplier && (
        <Modal
          title="Delete Supplier"
          onClose={() => setDeletingSupplier(null)}
          footer={
            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
              <button className="btn btn-ghost" onClick={() => setDeletingSupplier(null)}>Cancel</button>
              <button className="btn btn-danger" onClick={() => { void handleDeleteConfirm(); }}>Delete</button>
            </div>
          }
        >
          <p>Delete supplier <strong>{deletingSupplier.name}</strong>? This cannot be undone.</p>
        </Modal>
      )}
    </>
  );
}
