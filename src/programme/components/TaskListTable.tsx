import { useRef, useState } from "react";
import type { Task } from "gantt-task-react";
import type { NewTaskDependency, ProgrammeTask } from "@/types";
import { parseShortcodes, formatShortcodes } from "../utils/predecessorShortcode";

// Column widths — must match TaskListHeader
export const COL_NUM = 44;
export const COL_PRED = 90;
export const COL_NAME = 310;
export const COL_DAYS = 56;
export const COL_START = 90;
export const COL_FINISH = 90;
export const COL_ACTIONS = 56;
export const LIST_WIDTH =
  COL_NUM + COL_PRED + COL_NAME + COL_DAYS + COL_START + COL_FINISH + COL_ACTIONS;

const GRID = `${COL_NUM}px ${COL_PRED}px ${COL_NAME}px ${COL_DAYS}px ${COL_START}px ${COL_FINISH}px ${COL_ACTIONS}px`;

function todayStr() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}
function fmtDate(iso: string) {
  if (!iso) return "";
  const [y, m, d] = iso.split("-");
  return `${d}/${m}/${y}`;
}

const MS_PER_DAY = 86_400_000;
// Parse YYYY-MM-DD as a UTC midnight to keep duration maths timezone-safe.
function isoToUTC(iso: string): number | null {
  const parts = iso.split("-").map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return null;
  const [y, m, d] = parts;
  return Date.UTC(y, m - 1, d);
}
function utcToIso(ms: number): string {
  const dt = new Date(ms);
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const d = String(dt.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}
// Inclusive duration: a task that starts and ends on the same day is 1 day.
function durationDays(start: string, end: string): number | null {
  const s = isoToUTC(start);
  const e = isoToUTC(end);
  if (s === null || e === null) return null;
  return Math.round((e - s) / MS_PER_DAY) + 1;
}
// Finish date that lands `days` (inclusive) after the start date.
function endFromDuration(start: string, days: number): string | null {
  const s = isoToUTC(start);
  if (s === null) return null;
  return utcToIso(s + (Math.max(1, days) - 1) * MS_PER_DAY);
}

const cellStyle: React.CSSProperties = {
  display: "flex",
  alignItems: "center",
  overflow: "hidden",
  padding: "0 4px",
  borderRight: "1px solid var(--color-border, #e8e8e8)",
  height: "100%",
  boxSizing: "border-box",
};

interface Props {
  rowHeight: number;
  rowWidth: string;
  tasks: Task[];
  selectedTaskId: string;
  setSelectedTask: (id: string) => void;
  onExpanderClick: (task: Task) => void;
  programmeTaskMap: Map<number, ProgrammeTask>;
  supplierMap: Map<number, string>;
  headingsWithChildren: Set<number>;
  rowNumberMap: Map<number, number>;
  onDoubleClick: (task: ProgrammeTask) => void;
  onDelete: (id: number) => void;
  onCreateTask: (name: string, startDate: string, endDate: string) => Promise<void>;
  onUpdateField: (id: number, field: "name" | "startDate" | "endDate", value: string) => Promise<void>;
  onAddDependency: (dep: NewTaskDependency) => Promise<unknown>;
  onDeleteDependency: (id: number, taskId: number) => Promise<void>;
  // Drag reorder
  onDragReorder: (draggedId: number, targetId: number, position: "before" | "after") => Promise<void>;
}

interface EditingCell {
  id: number;
  field: "name" | "startDate" | "endDate" | "predecessor" | "duration";
}

export function TaskListTable({
  rowHeight,
  tasks,
  selectedTaskId,
  setSelectedTask,
  onExpanderClick,
  programmeTaskMap,
  headingsWithChildren,
  rowNumberMap,
  onDoubleClick,
  onDelete,
  onCreateTask,
  onUpdateField,
  onAddDependency,
  onDeleteDependency,
  onDragReorder,
}: Props) {
  const [editingCell, setEditingCell] = useState<EditingCell | null>(null);
  const [editValue, setEditValue] = useState("");
  const [draggedId, setDraggedId] = useState<number | null>(null);
  const [dropTarget, setDropTarget] = useState<{ id: number; pos: "before" | "after" } | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const draggedIdRef = useRef<number | null>(null);
  // New task row state
  const [newName, setNewName] = useState("");
  const [newStart, setNewStart] = useState(todayStr());
  const [newFinish, setNewFinish] = useState(todayStr());
  const [newDays, setNewDays] = useState("1");
  const [creating, setCreating] = useState(false);
  const newNameRef = useRef<HTMLInputElement>(null);

  // Build inverse map: rowNum → task id
  const rowNumToId = new Map<number, number>();
  rowNumberMap.forEach((num, id) => rowNumToId.set(num, id));

  function startEdit(id: number, field: EditingCell["field"], initial: string) {
    setEditingCell({ id, field });
    setEditValue(initial);
  }

  async function commitEdit(pt: ProgrammeTask) {
    if (!editingCell || editingCell.id !== pt.id) return;
    const { field } = editingCell;
    setEditingCell(null);

    if (field === "predecessor") {
      await commitPredecessor(pt, editValue);
      return;
    }
    if (field === "duration") {
      const days = Math.round(Number(editValue));
      if (!Number.isFinite(days) || days < 1) return;
      const newEnd = endFromDuration(pt.startDate, days);
      if (newEnd && newEnd !== pt.endDate) {
        await onUpdateField(pt.id, "endDate", newEnd);
      }
      return;
    }
    if (field === "name" && editValue.trim() && editValue !== pt.name) {
      await onUpdateField(pt.id, "name", editValue.trim());
    }
    if (field === "startDate" && editValue && editValue !== pt.startDate) {
      await onUpdateField(pt.id, "startDate", editValue);
    }
    if (field === "endDate" && editValue && editValue !== pt.endDate) {
      await onUpdateField(pt.id, "endDate", editValue);
    }
  }

  async function commitPredecessor(pt: ProgrammeTask, raw: string) {
    const parsed = parseShortcodes(raw);
    const existing = pt.dependencies;

    // Determine which to add and remove
    const toAdd = parsed.filter(
      (p) => !existing.some(
        (d) => rowNumberMap.get(d.dependsOnId) === p.rowNum && d.dependencyType === p.type
      )
    );
    const toRemove = existing.filter(
      (d) => !parsed.some(
        (p) => rowNumberMap.get(d.dependsOnId) === p.rowNum && d.dependencyType === p.type
      )
    );

    for (const d of toRemove) {
      await onDeleteDependency(d.id, pt.id);
    }
    for (const p of toAdd) {
      const dependsOnId = rowNumToId.get(p.rowNum);
      if (!dependsOnId || dependsOnId === pt.id) continue;
      await onAddDependency({
        taskId: pt.id,
        dependsOnId,
        lagDays: 1,
        dependencyType: p.type,
      } as NewTaskDependency);
    }
  }

  function predShortcode(pt: ProgrammeTask): string {
    if (!pt.dependencies.length) return "";
    return formatShortcodes(pt.dependencies, rowNumberMap);
  }

  async function handleCreateTask() {
    if (!newName.trim() || creating) return;
    setCreating(true);
    try {
      await onCreateTask(newName.trim(), newStart, newFinish);
      setNewName("");
      setNewStart(todayStr());
      setNewFinish(todayStr());
      setNewDays("1");
      newNameRef.current?.focus();
    } finally {
      setCreating(false);
    }
  }

  // Keep the new-row's start / days / finish fields mutually consistent.
  function handleNewStart(value: string) {
    setNewStart(value);
    const days = Math.round(Number(newDays));
    if (Number.isFinite(days) && days >= 1) {
      const end = endFromDuration(value, days);
      if (end) setNewFinish(end);
    }
  }
  function handleNewDays(value: string) {
    setNewDays(value);
    const days = Math.round(Number(value));
    if (Number.isFinite(days) && days >= 1) {
      const end = endFromDuration(newStart, days);
      if (end) setNewFinish(end);
    }
  }
  function handleNewFinish(value: string) {
    setNewFinish(value);
    const d = durationDays(newStart, value);
    if (d !== null && d >= 1) setNewDays(String(d));
  }

  function handleNewRowKey(e: React.KeyboardEvent) {
    if (e.key === "Enter") {
      e.preventDefault();
      void handleCreateTask();
    }
  }

  // ─── Drag reorder ────────────────────────────────────────────────────────
  // ─── Pointer-based reorder ───────────────────────────────────────────────
  // Native HTML5 drag-and-drop is unreliable in WKWebView (Tauri's macOS
  // webview), so we drive reordering with mouse events from a grip handle.
  // Rows are a uniform `rowHeight`, so the target row is derived from the
  // pointer's Y offset within the list container.
  function targetFromY(clientY: number): { id: number; pos: "before" | "after" } | null {
    const el = listRef.current;
    if (!el || tasks.length === 0) return null;
    const rect = el.getBoundingClientRect();
    const rel = clientY - rect.top;
    let idx = Math.floor(rel / rowHeight);
    if (idx < 0) idx = 0;
    if (idx > tasks.length - 1) idx = tasks.length - 1;
    const task = tasks[idx];
    if (!task) return null;
    const within = rel - idx * rowHeight;
    return { id: Number(task.id), pos: within < rowHeight / 2 ? "before" : "after" };
  }

  function startReorder(e: React.MouseEvent, id: number) {
    e.preventDefault();
    e.stopPropagation();
    setDraggedId(id);
    draggedIdRef.current = id;

    const onMove = (ev: MouseEvent) => {
      const t = targetFromY(ev.clientY);
      setDropTarget(t && t.id !== id ? t : null);
    };
    const onUp = (ev: MouseEvent) => {
      document.removeEventListener("mousemove", onMove);
      document.removeEventListener("mouseup", onUp);
      const dragged = draggedIdRef.current;
      const t = targetFromY(ev.clientY);
      draggedIdRef.current = null;
      setDraggedId(null);
      setDropTarget(null);
      if (dragged !== null && t && t.id !== dragged) {
        void onDragReorder(dragged, t.id, t.pos);
      }
    };
    document.addEventListener("mousemove", onMove);
    document.addEventListener("mouseup", onUp);
  }

  return (
    // gantt-task-react's wrapper calls preventDefault() on every keydown (for arrow-key
    // scrolling), which blocks typing into our cell inputs. Stop keydown here so it never
    // reaches that handler — typing then works normally.
    <div ref={listRef} style={{ userSelect: "none" }} onKeyDown={(e) => e.stopPropagation()}>
      {tasks.map((task) => {
        const pt = programmeTaskMap.get(Number(task.id));
        if (!pt) return null;
        const isSelected = task.id === selectedTaskId;
        const isProject = task.type === "project";
        const hasChildren = headingsWithChildren.has(Number(task.id));
        const indentLevel = task.project ? 1 : 0;
        const rowNum = rowNumberMap.get(pt.id);
        const isDragging = draggedId === pt.id;
        const isDropTarget = dropTarget?.id === pt.id;

        const nameStyle: React.CSSProperties = {
          // Headings render bold by default so section rows stand out.
          fontWeight: isProject || pt.isBold ? "bold" : undefined,
          fontStyle: pt.isItalic ? "italic" : undefined,
          textDecoration: pt.isUnderline ? "underline" : undefined,
          fontSize: isProject ? 13 : 12,
        };

        return (
          <div
            key={task.id}
            onClick={() => setSelectedTask(task.id)}
            style={{
              height: rowHeight,
              width: `${LIST_WIDTH}px`,
              display: "grid",
              gridTemplateColumns: GRID,
              alignItems: "center",
              background: isDragging
                ? "var(--color-drag-ghost, #e8f0fe)"
                : isSelected
                ? "var(--color-selected, #f0f7ff)"
                : isProject
                ? "var(--color-surface-alt, #f1f3f5)"
                : "var(--color-surface, #fff)",
              borderBottom: "1px solid var(--color-border, #e8e8e8)",
              borderTop: isDropTarget
                ? dropTarget?.pos === "before"
                  ? "2px solid var(--color-primary, #2563eb)"
                  : "1px solid var(--color-border, #e8e8e8)"
                : undefined,
              boxSizing: "border-box",
              cursor: "pointer",
              opacity: isDragging ? 0.4 : 1,
            }}
          >
            {/* # — doubles as the drag-to-reorder grip */}
            <div
              title="Drag to reorder"
              onMouseDown={(e) => startReorder(e, pt.id)}
              style={{ ...cellStyle, justifyContent: "center", color: "var(--color-muted, #888)", fontSize: 11, cursor: "grab", gap: 3 }}
            >
              <span style={{ color: "var(--color-muted, #bbb)", fontSize: 10, lineHeight: 1 }}>⠿</span>
              {rowNum}
            </div>

            {/* Predecessor */}
            <div
              style={{ ...cellStyle, cursor: "text" }}
              onClick={(e) => {
                e.stopPropagation();
                startEdit(pt.id, "predecessor", predShortcode(pt));
              }}
            >
              {editingCell?.id === pt.id && editingCell.field === "predecessor" ? (
                <input
                  autoFocus
                  value={editValue}
                  onChange={(e) => setEditValue(e.target.value)}
                  onBlur={() => void commitEdit(pt)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") { e.preventDefault(); void commitEdit(pt); }
                    if (e.key === "Escape") setEditingCell(null);
                  }}
                  onClick={(e) => e.stopPropagation()}
                  style={{ width: "100%", border: "none", outline: "1px solid var(--color-primary, #2563eb)", fontSize: 12, background: "transparent", padding: "0 2px" }}
                />
              ) : (
                <span style={{ fontSize: 12, color: "#555" }}>{predShortcode(pt)}</span>
              )}
            </div>

            {/* Task Name */}
            <div
              style={{ ...cellStyle, paddingLeft: 4 + indentLevel * 16, gap: 4 }}
              onDoubleClick={(e) => { e.stopPropagation(); onDoubleClick(pt); }}
            >
              {/* Expander */}
              {isProject && hasChildren ? (
                <button
                  type="button"
                  onClick={(e) => { e.stopPropagation(); onExpanderClick(task); }}
                  style={{ background: "none", border: "none", cursor: "pointer", padding: "0 2px", color: "var(--color-muted, #888)", flexShrink: 0, lineHeight: 1 }}
                >
                  {task.hideChildren ? "▶" : "▼"}
                </button>
              ) : (
                <span style={{ width: 16, flexShrink: 0 }} />
              )}

              {/* Editable name */}
              {editingCell?.id === pt.id && editingCell.field === "name" ? (
                <input
                  autoFocus
                  value={editValue}
                  onChange={(e) => setEditValue(e.target.value)}
                  onBlur={() => void commitEdit(pt)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") { e.preventDefault(); void commitEdit(pt); }
                    if (e.key === "Escape") setEditingCell(null);
                  }}
                  onClick={(e) => e.stopPropagation()}
                  style={{ flex: 1, border: "none", outline: "1px solid var(--color-primary, #2563eb)", fontSize: nameStyle.fontSize, fontWeight: nameStyle.fontWeight as string, fontStyle: nameStyle.fontStyle, background: "transparent", padding: "0 2px" }}
                />
              ) : (
                <span
                  style={{ ...nameStyle, flex: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}
                  title={task.name}
                  onClick={(e) => {
                    // single click selects row; double-click handled by parent div
                    e.stopPropagation();
                    setSelectedTask(task.id);
                  }}
                >
                  {task.name}
                </span>
              )}
            </div>

            {/* Days (duration) — editing it shifts the finish date */}
            <div
              style={{ ...cellStyle, cursor: "text", justifyContent: "center" }}
              onClick={(e) => {
                e.stopPropagation();
                startEdit(pt.id, "duration", String(durationDays(pt.startDate, pt.endDate) ?? ""));
              }}
            >
              {editingCell?.id === pt.id && editingCell.field === "duration" ? (
                <input
                  type="number"
                  min={1}
                  autoFocus
                  value={editValue}
                  onChange={(e) => setEditValue(e.target.value)}
                  onBlur={() => void commitEdit(pt)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") { e.preventDefault(); void commitEdit(pt); }
                    if (e.key === "Escape") setEditingCell(null);
                  }}
                  onClick={(e) => e.stopPropagation()}
                  style={{ width: "100%", border: "none", outline: "1px solid var(--color-primary, #2563eb)", fontSize: 12, background: "transparent", textAlign: "center" }}
                />
              ) : (
                <span style={{ fontSize: 12 }}>{durationDays(pt.startDate, pt.endDate) ?? ""}</span>
              )}
            </div>

            {/* Start Date */}
            <div
              style={{ ...cellStyle, cursor: "text" }}
              onClick={(e) => { e.stopPropagation(); startEdit(pt.id, "startDate", pt.startDate); }}
            >
              {editingCell?.id === pt.id && editingCell.field === "startDate" ? (
                <input
                  type="date"
                  autoFocus
                  value={editValue}
                  onChange={(e) => setEditValue(e.target.value)}
                  onBlur={() => void commitEdit(pt)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") { e.preventDefault(); void commitEdit(pt); }
                    if (e.key === "Escape") setEditingCell(null);
                  }}
                  onClick={(e) => e.stopPropagation()}
                  style={{ width: "100%", border: "none", outline: "none", fontSize: 11, background: "transparent" }}
                />
              ) : (
                <span style={{ fontSize: 12 }}>{fmtDate(pt.startDate)}</span>
              )}
            </div>

            {/* Finish Date */}
            <div
              style={{ ...cellStyle, cursor: "text" }}
              onClick={(e) => { e.stopPropagation(); startEdit(pt.id, "endDate", pt.endDate); }}
            >
              {editingCell?.id === pt.id && editingCell.field === "endDate" ? (
                <input
                  type="date"
                  autoFocus
                  value={editValue}
                  onChange={(e) => setEditValue(e.target.value)}
                  onBlur={() => void commitEdit(pt)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") { e.preventDefault(); void commitEdit(pt); }
                    if (e.key === "Escape") setEditingCell(null);
                  }}
                  onClick={(e) => e.stopPropagation()}
                  style={{ width: "100%", border: "none", outline: "none", fontSize: 11, background: "transparent" }}
                />
              ) : (
                <span style={{ fontSize: 12 }}>{fmtDate(pt.endDate)}</span>
              )}
            </div>

            {/* Actions */}
            <div
              style={{ ...cellStyle, justifyContent: "center", gap: 2 }}
              onClick={(e) => e.stopPropagation()}
            >
              <button
                type="button"
                title="Delete"
                onClick={() => onDelete(pt.id)}
                style={{ background: "none", border: "none", cursor: "pointer", padding: "2px 4px", color: "var(--color-danger, #e53935)", fontSize: 12 }}
              >
                ✕
              </button>
            </div>
          </div>
        );
      })}

      {/* New task inline creation row */}
      <div
        style={{
          height: rowHeight,
          width: `${LIST_WIDTH}px`,
          display: "grid",
          gridTemplateColumns: GRID,
          alignItems: "center",
          borderBottom: "1px solid var(--color-border, #e8e8e8)",
          background: "var(--color-surface, #fff)",
          opacity: creating ? 0.5 : 1,
          boxSizing: "border-box",
        }}
      >
        {/* # */}
        <div style={{ ...cellStyle, justifyContent: "center" }} />

        {/* Predecessor (empty for new row) */}
        <div style={cellStyle} />

        {/* Name input */}
        <div style={{ ...cellStyle, paddingLeft: 24 }}>
          <input
            ref={newNameRef}
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            onKeyDown={handleNewRowKey}
            placeholder="New task…"
            disabled={creating}
            style={{
              flex: 1,
              border: "none",
              outline: "none",
              fontSize: 12,
              background: "transparent",
              color: newName ? "inherit" : "var(--color-muted, #aaa)",
            }}
          />
        </div>

        {/* Days */}
        <div style={{ ...cellStyle, justifyContent: "center" }}>
          <input
            type="number"
            min={1}
            value={newDays}
            onChange={(e) => handleNewDays(e.target.value)}
            onKeyDown={handleNewRowKey}
            style={{ width: "100%", border: "none", outline: "none", fontSize: 12, background: "transparent", textAlign: "center" }}
          />
        </div>

        {/* Start date */}
        <div style={cellStyle}>
          <input
            type="date"
            value={newStart}
            onChange={(e) => handleNewStart(e.target.value)}
            onKeyDown={handleNewRowKey}
            style={{ width: "100%", border: "none", outline: "none", fontSize: 11, background: "transparent" }}
          />
        </div>

        {/* Finish date */}
        <div style={cellStyle}>
          <input
            type="date"
            value={newFinish}
            onChange={(e) => handleNewFinish(e.target.value)}
            onKeyDown={handleNewRowKey}
            style={{ width: "100%", border: "none", outline: "none", fontSize: 11, background: "transparent" }}
          />
        </div>

        <div style={cellStyle} />
      </div>
    </div>
  );
}
