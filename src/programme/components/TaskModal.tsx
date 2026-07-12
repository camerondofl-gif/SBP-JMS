import { useEffect, useState } from "react";
import { Modal } from "@/shared/components/Modal";
import { suppliersApi } from "@/suppliers/api";
import type {
  DependencyType,
  NewProgrammeTask,
  NewTaskDependency,
  ProgrammeTask,
  Supplier,
  TaskDependency,
} from "@/types";

interface Props {
  versionId: number;
  task?: ProgrammeTask | null;
  allTasks: ProgrammeTask[];
  nextDisplayOrder: number;
  onSave: (task: NewProgrammeTask) => Promise<void>;
  onAddDependency: (dep: NewTaskDependency) => Promise<unknown>;
  onUpdateDependency: (id: number, lagDays: number, taskId: number, dependencyType?: string) => Promise<void>;
  onDeleteDependency: (id: number, taskId: number) => Promise<void>;
  onClose: () => void;
}

const DEFAULT_COLORS = [
  "#4F81BD", "#C0504D", "#9BBB59", "#8064A2",
  "#4BACC6", "#F79646", "#1F497D", "#D99694",
];

export function TaskModal({
  versionId,
  task,
  allTasks,
  nextDisplayOrder,
  onSave,
  onAddDependency,
  onUpdateDependency,
  onDeleteDependency,
  onClose,
}: Props) {
  const isEditing = !!task;

  const d = new Date();
  const today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

  const [name, setName] = useState(task?.name ?? "");
  const [taskType, setTaskType] = useState<"task" | "heading">(task?.taskType ?? "task");
  const [startDate, setStartDate] = useState(task?.startDate ?? today);
  const [endDate, setEndDate] = useState(task?.endDate ?? today);
  const [barColor, setBarColor] = useState(task?.barColor ?? DEFAULT_COLORS[0]);
  const [isBold, setIsBold] = useState(task?.isBold ?? false);
  const [isItalic, setIsItalic] = useState(task?.isItalic ?? false);
  const [isUnderline, setIsUnderline] = useState(task?.isUnderline ?? false);
  const [supplierId, setSupplierId] = useState<number | null>(task?.supplierId ?? null);
  const [parentId, setParentId] = useState<number | null>(task?.parentId ?? null);

  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Dependency add state
  const [newDepTaskId, setNewDepTaskId] = useState<number | "">("");
  const [newDepLag, setNewDepLag] = useState(1);
  const [newDepType, setNewDepType] = useState<DependencyType>("FS");
  const [addingDep, setAddingDep] = useState(false);

  useEffect(() => {
    suppliersApi.list().then(setSuppliers).catch(() => {});
  }, []);

  const headings = allTasks.filter((t) => t.taskType === "heading" && t.id !== task?.id);

  // Tasks that can be dependencies (not this task, not already a dep)
  const existingDepIds = new Set(task?.dependencies.map((d) => d.dependsOnId) ?? []);
  const availableDeps = allTasks.filter(
    (t) => t.id !== task?.id && !existingDepIds.has(t.id)
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !startDate || !endDate) return;
    setSaving(true);
    setError(null);
    try {
      await onSave({
        versionId,
        name: name.trim(),
        taskType,
        startDate,
        endDate,
        barColor: taskType === "heading" ? null : barColor,
        isBold,
        isItalic,
        isUnderline,
        supplierId: taskType === "heading" ? null : supplierId,
        parentId,
        displayOrder: task?.displayOrder ?? nextDisplayOrder,
        collapsed: task?.collapsed ?? false,
      });
      onClose();
    } catch (err) {
      setError(String(err));
    } finally {
      setSaving(false);
    }
  };

  const handleAddDep = async () => {
    if (!task || newDepTaskId === "") return;
    setAddingDep(true);
    try {
      await onAddDependency({
        taskId: task.id,
        dependsOnId: Number(newDepTaskId),
        lagDays: newDepLag,
        dependencyType: newDepType,
      });
      setNewDepTaskId("");
      setNewDepLag(0);
      setNewDepType("FS");
    } finally {
      setAddingDep(false);
    }
  };

  const getTaskName = (id: number) => allTasks.find((t) => t.id === id)?.name ?? `Task ${id}`;

  return (
    <Modal
      title={isEditing ? "Edit Task" : "New Task"}
      onClose={onClose}
      footer={
        <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
          <button className="btn btn-secondary" onClick={onClose} disabled={saving}>
            Cancel
          </button>
          <button
            className="btn btn-primary"
            onClick={handleSubmit}
            disabled={saving || !name.trim() || !startDate || !endDate}
          >
            {saving ? "Saving…" : isEditing ? "Save" : "Create"}
          </button>
        </div>
      }
    >
      <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: 16 }}>
        {error && <div className="error-banner">{error}</div>}

        {/* Type toggle */}
        <div className="form-group">
          <label className="form-label">Type</label>
          <div style={{ display: "flex", gap: 8 }}>
            <button
              type="button"
              className={`btn ${taskType === "task" ? "btn-primary" : "btn-secondary"}`}
              onClick={() => setTaskType("task")}
            >
              Task
            </button>
            <button
              type="button"
              className={`btn ${taskType === "heading" ? "btn-primary" : "btn-secondary"}`}
              onClick={() => setTaskType("heading")}
            >
              Heading
            </button>
          </div>
        </div>

        <div className="form-group">
          <label className="form-label">Name *</label>
          <input
            className="form-input"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={taskType === "heading" ? "e.g. Substructure" : "e.g. Excavation"}
            autoFocus
          />
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
          <div className="form-group">
            <label className="form-label">Start date *</label>
            <input
              type="date"
              className="form-input"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
            />
          </div>
          <div className="form-group">
            <label className="form-label">End date *</label>
            <input
              type="date"
              className="form-input"
              value={endDate}
              min={startDate}
              onChange={(e) => setEndDate(e.target.value)}
            />
          </div>
        </div>

        {/* Font formatting */}
        <div className="form-group">
          <label className="form-label">Label style</label>
          <div style={{ display: "flex", gap: 6 }}>
            <button
              type="button"
              className={`btn ${isBold ? "btn-primary" : "btn-secondary"}`}
              style={{ fontWeight: "bold", minWidth: 36 }}
              onClick={() => setIsBold((v) => !v)}
            >
              B
            </button>
            <button
              type="button"
              className={`btn ${isItalic ? "btn-primary" : "btn-secondary"}`}
              style={{ fontStyle: "italic", minWidth: 36 }}
              onClick={() => setIsItalic((v) => !v)}
            >
              I
            </button>
            <button
              type="button"
              className={`btn ${isUnderline ? "btn-primary" : "btn-secondary"}`}
              style={{ textDecoration: "underline", minWidth: 36 }}
              onClick={() => setIsUnderline((v) => !v)}
            >
              U
            </button>
          </div>
        </div>

        {taskType === "task" && (
          <>
            {/* Bar colour */}
            <div className="form-group">
              <label className="form-label">Bar colour</label>
              <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                {DEFAULT_COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setBarColor(c)}
                    style={{
                      width: 28,
                      height: 28,
                      borderRadius: 4,
                      background: c,
                      border: barColor === c ? "3px solid #111" : "2px solid #ccc",
                      cursor: "pointer",
                      padding: 0,
                    }}
                    aria-label={c}
                  />
                ))}
                <input
                  type="color"
                  value={barColor}
                  onChange={(e) => setBarColor(e.target.value)}
                  style={{ width: 36, height: 36, cursor: "pointer", border: "none", padding: 0 }}
                  title="Custom colour"
                />
              </div>
            </div>

            {/* Supplier */}
            <div className="form-group">
              <label className="form-label">Supplier</label>
              <select
                className="form-input"
                value={supplierId ?? ""}
                onChange={(e) => setSupplierId(e.target.value ? Number(e.target.value) : null)}
              >
                <option value="">— None —</option>
                {suppliers.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
          </>
        )}

        {/* Parent heading */}
        {headings.length > 0 && (
          <div className="form-group">
            <label className="form-label">Under heading</label>
            <select
              className="form-input"
              value={parentId ?? ""}
              onChange={(e) => setParentId(e.target.value ? Number(e.target.value) : null)}
            >
              <option value="">— None (top level) —</option>
              {headings.map((h) => (
                <option key={h.id} value={h.id}>
                  {h.name}
                </option>
              ))}
            </select>
          </div>
        )}

        {/* Dependencies — only shown when editing an existing task */}
        {isEditing && task && (
          <div className="form-group">
            <label className="form-label">Dependencies</label>
            {task.dependencies.length === 0 && (
              <p style={{ color: "var(--color-muted)", fontSize: 13, margin: "4px 0 8px" }}>
                No dependencies yet.
              </p>
            )}
            {task.dependencies.map((dep) => (
              <DependencyRow
                key={dep.id}
                dep={dep}
                predecessorName={getTaskName(dep.dependsOnId)}
                onUpdate={(lagDays, dependencyType) => onUpdateDependency(dep.id, lagDays, task.id, dependencyType)}
                onDelete={() => onDeleteDependency(dep.id, task.id)}
              />
            ))}

            {availableDeps.length > 0 && (
              <div style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 8 }}>
                <div style={{ display: "grid", gridTemplateColumns: "1fr auto", gap: 8, alignItems: "center" }}>
                  <select
                    className="form-input"
                    value={newDepTaskId}
                    onChange={(e) => setNewDepTaskId(e.target.value ? Number(e.target.value) : "")}
                  >
                    <option value="">Select predecessor…</option>
                    {availableDeps.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                  <select
                    className="form-input"
                    style={{ width: 80 }}
                    value={newDepType}
                    onChange={(e) => setNewDepType(e.target.value as DependencyType)}
                    title="Dependency type: Finish-to-Start, Start-to-Start, or Finish-to-Finish"
                  >
                    <option value="FS">FS</option>
                    <option value="SS">SS</option>
                    <option value="FF">FF</option>
                  </select>
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "1fr auto", gap: 8, alignItems: "center" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
                    <span style={{ fontSize: 13, whiteSpace: "nowrap" }}>Lag days</span>
                    <input
                      type="number"
                      className="form-input"
                      style={{ width: 80 }}
                      value={newDepLag}
                      onChange={(e) => setNewDepLag(Number(e.target.value))}
                    />
                  </div>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={handleAddDep}
                    disabled={newDepTaskId === "" || addingDep}
                  >
                    + Add
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </form>
    </Modal>
  );
}

// ─── Dependency row sub-component ─────────────────────────────────────────────

const DEP_TYPE_LABELS: Record<string, string> = {
  FS: "Finish → Start",
  SS: "Start → Start",
  FF: "Finish → Finish",
};

function DependencyRow({
  dep,
  predecessorName,
  onUpdate,
  onDelete,
}: {
  dep: TaskDependency;
  predecessorName: string;
  onUpdate: (lagDays: number, dependencyType: string) => Promise<void>;
  onDelete: () => Promise<void>;
}) {
  const [lag, setLag] = useState(dep.lagDays);
  const [depType, setDepType] = useState<DependencyType>(dep.dependencyType ?? "FS");
  const [saving, setSaving] = useState(false);

  const persist = async (newLag: number, newType: DependencyType) => {
    if (newLag === dep.lagDays && newType === dep.dependencyType) return;
    setSaving(true);
    try {
      await onUpdate(newLag, newType);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      style={{
        display: "grid",
        gridTemplateColumns: "1fr auto auto auto",
        gap: 8,
        alignItems: "center",
        padding: "6px 0",
        borderBottom: "1px solid var(--color-border)",
      }}
    >
      <span style={{ fontSize: 13 }}>{predecessorName}</span>
      <select
        className="form-input"
        style={{ width: 80, fontSize: 12 }}
        value={depType}
        disabled={saving}
        onChange={(e) => {
          const t = e.target.value as DependencyType;
          setDepType(t);
          persist(lag, t);
        }}
        title={DEP_TYPE_LABELS[depType]}
      >
        <option value="FS">FS</option>
        <option value="SS">SS</option>
        <option value="FF">FF</option>
      </select>
      <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
        <span style={{ fontSize: 12, color: "var(--color-muted)" }}>Lag</span>
        <input
          type="number"
          className="form-input"
          style={{ width: 64 }}
          value={lag}
          onChange={(e) => setLag(Number(e.target.value))}
          onBlur={() => persist(lag, depType)}
          disabled={saving}
        />
        <span style={{ fontSize: 12, color: "var(--color-muted)" }}>d</span>
      </div>
      <button
        type="button"
        className="btn btn-danger-ghost"
        style={{ padding: "4px 8px", fontSize: 12 }}
        onClick={onDelete}
      >
        Remove
      </button>
    </div>
  );
}
