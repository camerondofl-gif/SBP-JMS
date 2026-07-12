import { useEffect, useRef, useState } from "react";
import { useParams } from "react-router-dom";
import { suppliersApi } from "@/suppliers/api";
import type { NewProgrammeTask, ProgrammeVersion, Supplier } from "@/types";
import { useProgramme } from "../hooks/useProgramme";
import { useProgrammeVersions } from "../hooks/useProgrammeVersions";
import { GanttChart } from "./GanttChart";
import { TaskModal } from "./TaskModal";
import { VersionModal } from "./VersionModal";
import { ToastContainer } from "@/shared/components/Toast";

type VersionMenuAction = "rename" | "duplicate" | "delete";

export function ProgrammePage() {
  const { id } = useParams<{ id: string }>();
  const jobId = Number(id);

  const { versions, loading: versionsLoading, createVersion, updateVersion, deleteVersion, duplicateVersion } =
    useProgrammeVersions(jobId);

  const [activeVersionId, setActiveVersionId] = useState<number | null>(null);
  const [versionMenu, setVersionMenu] = useState<number | null>(null);
  const [confirmDeleteVersionId, setConfirmDeleteVersionId] = useState<number | null>(null);
  const [showVersionModal, setShowVersionModal] = useState(false);
  const [editingVersion, setEditingVersion] = useState<ProgrammeVersion | null>(null);
  const [showTaskModal, setShowTaskModal] = useState(false);
  const [newTaskType, setNewTaskType] = useState<"task" | "heading">("task");
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);

  const menuRef = useRef<HTMLDivElement>(null);

  // Auto-select first version
  useEffect(() => {
    if (versions.length > 0 && !activeVersionId) {
      setActiveVersionId(versions[0].id);
    }
    if (activeVersionId && !versions.find((v) => v.id === activeVersionId)) {
      setActiveVersionId(versions[0]?.id ?? null);
    }
  }, [versions, activeVersionId]);

  useEffect(() => {
    suppliersApi.list().then(setSuppliers).catch(() => {});
  }, []);

  // Close version menu on outside click
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setVersionMenu(null);
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  const { tasks, loading: tasksLoading, createTask, updateTask, deleteTask, addDependency, updateDependency, deleteDependency, reorderTask, exportPdf, exportExcel } =
    useProgramme(activeVersionId);

  const handleVersionAction = async (action: VersionMenuAction, versionId: number) => {
    const version = versions.find((v) => v.id === versionId);
    if (!version) return;

    if (action === "rename") {
      setVersionMenu(null);
      setEditingVersion(version);
      setShowVersionModal(true);
    } else if (action === "duplicate") {
      setVersionMenu(null);
      const duped = await duplicateVersion(versionId, version.name + " (copy)");
      setActiveVersionId(duped.id);
    } else if (action === "delete") {
      setConfirmDeleteVersionId(versionId);
    }
  };

  const confirmDeleteVersion = async (versionId: number) => {
    setConfirmDeleteVersionId(null);
    setVersionMenu(null);
    await deleteVersion(versionId);
  };

  const handleVersionSave = async (name: string, description: string | null, displayOrder: number) => {
    if (editingVersion) {
      await updateVersion(editingVersion.id, { jobId, name, description, displayOrder });
    } else {
      const created = await createVersion({ jobId, name, description, displayOrder });
      setActiveVersionId(created.id);
    }
    setEditingVersion(null);
  };

  const nextDisplayOrder = tasks.length > 0 ? Math.max(...tasks.map((t) => t.displayOrder)) + 1 : 0;

  const handleCreateTask = async (task: NewProgrammeTask) => {
    await createTask(task);
  };

  const handleUpdateTask = async (id: number, task: NewProgrammeTask) => {
    await updateTask(id, task);
  };

  const handleReorderTask = async (draggedId: number, targetId: number, position: "before" | "after") => {
    await reorderTask(draggedId, targetId, position);
  };

  if (versionsLoading) {
    return <div className="page-body" style={{ padding: 32, color: "var(--color-muted)" }}>Loading…</div>;
  }

  return (
    <div className="page-body programme-page">
      {/* Page header */}
      <div className="page-header">
        <h1 className="page-title">Programme</h1>
        <div style={{ display: "flex", gap: 8 }}>
          {activeVersionId && (
            <>
              <button
                className="btn btn-secondary"
                style={{ fontSize: 13 }}
                onClick={() => {
                  setNewTaskType("heading");
                  setShowTaskModal(true);
                }}
              >
                + Heading
              </button>
              <button
                className="btn btn-secondary"
                style={{ fontSize: 13 }}
                onClick={() => {
                  setNewTaskType("task");
                  setShowTaskModal(true);
                }}
              >
                + Task
              </button>
              <button
                className="btn btn-secondary"
                style={{ fontSize: 13 }}
                onClick={exportPdf}
                title="Print / Save as PDF"
              >
                PDF
              </button>
              <button
                className="btn btn-secondary"
                style={{ fontSize: 13 }}
                onClick={exportExcel}
                title="Export Gantt to Excel"
              >
                Excel
              </button>
            </>
          )}
          <button
            className="btn btn-primary"
            style={{ fontSize: 13 }}
            onClick={() => {
              setEditingVersion(null);
              setShowVersionModal(true);
            }}
          >
            + Version
          </button>
        </div>
      </div>

      {/* Version tabs */}
      {versions.length > 0 && (
        <div className="programme-version-tabs" ref={menuRef}>
          {versions.map((v) => (
            <div key={v.id} style={{ position: "relative", display: "inline-flex" }}>
              <button
                className={`programme-tab ${activeVersionId === v.id ? "programme-tab--active" : ""}`}
                onClick={() => setActiveVersionId(v.id)}
              >
                {v.name}
              </button>
              <button
                className="programme-tab-menu-btn"
                title="Version options"
                onClick={(e) => {
                  e.stopPropagation();
                  setVersionMenu(versionMenu === v.id ? null : v.id);
                }}
              >
                ⋯
              </button>
              {versionMenu === v.id && (
                <div className="dropdown-menu" style={{ top: "100%", left: 0, zIndex: 10, minWidth: 180 }}>
                  {confirmDeleteVersionId === v.id ? (
                    <div style={{ padding: "10px 12px" }}>
                      <p style={{ margin: "0 0 10px", fontSize: 13, fontWeight: 500 }}>
                        Delete "{v.name}"?
                      </p>
                      <p style={{ margin: "0 0 10px", fontSize: 12, color: "var(--color-muted)" }}>
                        All tasks will be lost.
                      </p>
                      <div style={{ display: "flex", gap: 6 }}>
                        <button
                          className="btn btn-danger"
                          style={{ fontSize: 12, padding: "4px 10px" }}
                          onClick={() => confirmDeleteVersion(v.id)}
                        >
                          Delete
                        </button>
                        <button
                          className="btn btn-secondary"
                          style={{ fontSize: 12, padding: "4px 10px" }}
                          onClick={() => { setConfirmDeleteVersionId(null); setVersionMenu(null); }}
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  ) : (
                    <>
                      <button className="dropdown-item" onClick={() => handleVersionAction("rename", v.id)}>
                        Rename
                      </button>
                      <button className="dropdown-item" onClick={() => handleVersionAction("duplicate", v.id)}>
                        Duplicate
                      </button>
                      <button
                        className="dropdown-item dropdown-item--danger"
                        onClick={() => handleVersionAction("delete", v.id)}
                      >
                        Delete
                      </button>
                    </>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Gantt content */}
      <div className="programme-gantt-area">
        {versions.length === 0 ? (
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              height: 300,
              color: "var(--color-muted, #888)",
              gap: 12,
            }}
          >
            <p style={{ margin: 0 }}>No programme versions yet.</p>
            <button
              className="btn btn-primary"
              onClick={() => {
                setEditingVersion(null);
                setShowVersionModal(true);
              }}
            >
              Create first version
            </button>
          </div>
        ) : tasksLoading ? (
          <div style={{ padding: 32, color: "var(--color-muted)" }}>Loading tasks…</div>
        ) : activeVersionId ? (
          <GanttChart
            tasks={tasks}
            versionId={activeVersionId}
            suppliers={suppliers}
            onUpdateTask={handleUpdateTask}
            onCreateTask={handleCreateTask}
            onDeleteTask={deleteTask}
            onAddDependency={addDependency}
            onUpdateDependency={updateDependency}
            onDeleteDependency={deleteDependency}
            onReorderTask={handleReorderTask}
          />
        ) : null}
      </div>

      {/* Task create modal */}
      {showTaskModal && activeVersionId && (
        <TaskModal
          versionId={activeVersionId}
          task={null}
          allTasks={tasks}
          nextDisplayOrder={nextDisplayOrder}
          onSave={async (task) => {
            const isHeading = newTaskType === "heading";
            await handleCreateTask({
              ...task,
              taskType: newTaskType,
              // Auto-format top-level headings: bold + underline
              isBold: isHeading ? true : task.isBold,
              isUnderline: isHeading ? true : task.isUnderline,
            });
            setShowTaskModal(false);
          }}
          onAddDependency={addDependency}
          onUpdateDependency={updateDependency}
          onDeleteDependency={deleteDependency}
          onClose={() => setShowTaskModal(false)}
        />
      )}

      <ToastContainer />

      {/* Version modal */}
      {showVersionModal && (
        <VersionModal
          jobId={jobId}
          existingVersion={editingVersion}
          nextDisplayOrder={versions.length}
          onSave={handleVersionSave}
          onClose={() => {
            setShowVersionModal(false);
            setEditingVersion(null);
          }}
        />
      )}
    </div>
  );
}
