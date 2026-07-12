import { useState } from "react";
import { Modal } from "@/shared/components/Modal";
import type { ProgrammeVersion } from "@/types";

interface Props {
  jobId: number;
  existingVersion?: ProgrammeVersion | null;
  nextDisplayOrder: number;
  onSave: (name: string, description: string | null, displayOrder: number) => Promise<void>;
  onClose: () => void;
}

export function VersionModal({
  jobId: _jobId,
  existingVersion,
  nextDisplayOrder,
  onSave,
  onClose,
}: Props) {
  const [name, setName] = useState(existingVersion?.name ?? "");
  const [description, setDescription] = useState(existingVersion?.description ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setSaving(true);
    setError(null);
    try {
      await onSave(
        name.trim(),
        description.trim() || null,
        existingVersion?.displayOrder ?? nextDisplayOrder
      );
      onClose();
    } catch (err) {
      setError(String(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      title={existingVersion ? "Rename Version" : "New Version"}
      onClose={onClose}
      footer={
        <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
          <button className="btn btn-secondary" onClick={onClose} disabled={saving}>
            Cancel
          </button>
          <button className="btn btn-primary" onClick={handleSubmit} disabled={saving || !name.trim()}>
            {saving ? "Saving…" : existingVersion ? "Save" : "Create"}
          </button>
        </div>
      }
    >
      <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: 16 }}>
        {error && <div className="error-banner">{error}</div>}
        <div className="form-group">
          <label className="form-label">Version name *</label>
          <input
            className="form-input"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Rev A, Tender Programme"
            autoFocus
          />
        </div>
        <div className="form-group">
          <label className="form-label">Description</label>
          <input
            className="form-input"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Optional notes about this version"
          />
        </div>
      </form>
    </Modal>
  );
}
