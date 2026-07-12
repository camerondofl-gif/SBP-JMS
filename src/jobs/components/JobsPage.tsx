import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useJobs } from '../hooks/useJobs';
import { JobForm } from './JobForm';
import { Modal } from '@/shared/components/Modal';
import { StatusBadge } from '@/shared/components/StatusBadge';
import { useRecentlyVisited } from '@/dashboard/hooks/useRecentlyVisited';
import type { Job, NewJob, JobStatus } from '@/types';

const statusFilterOptions: { value: string; label: string }[] = [
  { value: '', label: 'All Statuses' },
  { value: 'planning', label: 'Planning' },
  { value: 'active', label: 'Active' },
  { value: 'on_hold', label: 'On Hold' },
  { value: 'complete', label: 'Complete' },
  { value: 'cancelled', label: 'Cancelled' },
];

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

export function JobsPage() {
  const navigate = useNavigate();
  const { jobs, loading, error, createJob, updateJob, deleteJob } = useJobs();
  const { recordVisit } = useRecentlyVisited();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [showModal, setShowModal] = useState(false);
  const [editingJob, setEditingJob] = useState<Job | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [deletingJob, setDeletingJob] = useState<Job | null>(null);

  const filtered = jobs.filter((j) => {
    const matchesSearch =
      !search ||
      j.jobNumber.toLowerCase().includes(search.toLowerCase()) ||
      j.name.toLowerCase().includes(search.toLowerCase()) ||
      j.clientName.toLowerCase().includes(search.toLowerCase());
    const matchesStatus = !statusFilter || j.status === statusFilter;
    return matchesSearch && matchesStatus;
  });

  const handleCreate = async (job: NewJob) => {
    setSaving(true);
    setSaveError(null);
    try {
      await createJob(job);
      setShowModal(false);
    } catch (e: unknown) {
      setSaveError(String(e));
    } finally {
      setSaving(false);
    }
  };

  const handleEdit = async (job: NewJob) => {
    if (!editingJob) return;
    setSaving(true);
    try {
      await updateJob(editingJob.id, job);
      setEditingJob(null);
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteConfirm = async () => {
    if (!deletingJob) return;
    await deleteJob(deletingJob.id);
    setDeletingJob(null);
  };

  const handleRowClick = (job: Job) => {
    recordVisit({
      type: 'job',
      id: String(job.id),
      label: job.name,
      path: `/jobs/${job.id}`,
    });
    void navigate(`/jobs/${job.id}`);
  };

  return (
    <>
      <div className="page-header">
        <h1 className="page-title">Jobs</h1>
        <button className="btn btn-primary" onClick={() => setShowModal(true)}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
            <line x1="12" y1="5" x2="12" y2="19" />
            <line x1="5" y1="12" x2="19" y2="12" />
          </svg>
          New Job
        </button>
      </div>
      <div className="page-body">
        {error && <div className="error-msg">{error}</div>}
        <div className="table-container">
          <div className="table-toolbar">
            <input
              className="search-input"
              placeholder="Search jobs…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <select
              className="filter-select"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
            >
              {statusFilterOptions.map((opt) => (
                <option key={opt.value} value={opt.value}>{opt.label}</option>
              ))}
            </select>
          </div>
          {loading ? (
            <div className="loading">Loading jobs…</div>
          ) : (
            <table>
              <thead>
                <tr>
                  <th>Job #</th>
                  <th>Name</th>
                  <th>Client</th>
                  <th>Status</th>
                  <th>Start Date</th>
                  <th style={{ width: 80 }}></th>
                </tr>
              </thead>
              <tbody>
                {filtered.length === 0 ? (
                  <tr>
                    <td colSpan={6}>
                      <div className="empty-state">
                        <p>{search || statusFilter ? 'No jobs match your filters.' : 'No jobs yet. Create your first job above.'}</p>
                      </div>
                    </td>
                  </tr>
                ) : (
                  filtered.map((job) => (
                    <tr
                      key={job.id}
                      className="clickable"
                      onClick={() => handleRowClick(job)}
                    >
                      <td style={{ fontWeight: 600, color: '#0f172a' }}>{job.jobNumber}</td>
                      <td>{job.name}</td>
                      <td style={{ color: '#64748b' }}>{job.clientName}</td>
                      <td><StatusBadge status={job.status as JobStatus} /></td>
                      <td style={{ color: '#64748b' }}>{job.startDate ?? '—'}</td>
                      <td onClick={(e) => e.stopPropagation()}>
                        <div className="row-actions">
                          <button
                            className="btn btn-ghost btn-sm"
                            title="Edit"
                            onClick={() => setEditingJob(job)}
                          >
                            <EditIcon />
                          </button>
                          <button
                            className="btn btn-ghost btn-sm"
                            title="Delete"
                            style={{ color: '#ef4444' }}
                            onClick={() => setDeletingJob(job)}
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
        <Modal title="New Job" onClose={() => { setShowModal(false); setSaveError(null); }}>
          {saveError && <div className="error-msg" style={{ marginBottom: 16 }}>{saveError}</div>}
          <JobForm
            onSubmit={handleCreate}
            onCancel={() => { setShowModal(false); setSaveError(null); }}
            isLoading={saving}
          />
        </Modal>
      )}

      {editingJob && (
        <Modal title="Edit Job" onClose={() => setEditingJob(null)}>
          <JobForm
            initialValues={editingJob}
            onSubmit={handleEdit}
            onCancel={() => setEditingJob(null)}
            isLoading={saving}
          />
        </Modal>
      )}

      {deletingJob && (
        <Modal
          title="Delete Job"
          onClose={() => setDeletingJob(null)}
          footer={
            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
              <button className="btn btn-ghost" onClick={() => setDeletingJob(null)}>Cancel</button>
              <button className="btn btn-danger" onClick={() => { void handleDeleteConfirm(); }}>Delete</button>
            </div>
          }
        >
          <p>Delete job <strong>{deletingJob.jobNumber} — {deletingJob.name}</strong>?</p>
          <p style={{ color: '#64748b', marginTop: 8 }}>This will permanently remove the job and all associated purchase orders, budgets, and documents. This cannot be undone.</p>
        </Modal>
      )}
    </>
  );
}
