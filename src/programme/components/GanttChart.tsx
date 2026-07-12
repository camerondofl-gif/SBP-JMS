import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Gantt, ViewMode } from "gantt-task-react";
import type { Task } from "gantt-task-react";
import "gantt-task-react/dist/index.css";
import type { NewProgrammeTask, NewTaskDependency, ProgrammeTask, Supplier } from "@/types";
import { TaskListTable, LIST_WIDTH, COL_NUM, COL_PRED, COL_NAME, COL_DAYS, COL_START, COL_FINISH, COL_ACTIONS } from "./TaskListTable";
import { TaskModal } from "./TaskModal";
import { DependencyOverlay } from "./DependencyOverlay";
import { ProgrammeTimelineOverlay } from "./ProgrammeTimelineOverlay";

const DEFAULT_BAR_COLOR = "#4F81BD";
const GRID = `${COL_NUM}px ${COL_PRED}px ${COL_NAME}px ${COL_DAYS}px ${COL_START}px ${COL_FINISH}px ${COL_ACTIONS}px`;

const BASE_COL_WIDTHS: Record<string, number> = {
  Hour: 60,
  QuarterDay: 60,
  HalfDay: 60,
  Day: 40,   // wider so dates don't overlap
  Week: 120,
  Month: 200,
  Year: 400,
};

function fmtLocalDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function toGanttTask(pt: ProgrammeTask, allTasks: ProgrammeTask[]): Task {
  const isHeading = pt.taskType === "heading";
  const parentTask = pt.parentId ? allTasks.find((t) => t.id === pt.parentId) : null;

  // Guard against bad data: gantt-task-react sizes its date grid from the max
  // END date, then looks up each bar's START within that grid. An invalid date,
  // or a START that falls after the END (and thus past the grid), makes its
  // coordinate lookup return -1 and crash on `dates[-1].getTime()`, blanking the
  // whole page. Normalise so every bar is valid and start <= end.
  const startMs = Date.parse(pt.startDate + "T00:00:00");
  const endMs = Date.parse(pt.endDate + "T00:00:00");
  const safeStart = Number.isNaN(startMs) ? Date.now() : startMs;
  const safeEnd = Number.isNaN(endMs) ? safeStart : endMs;
  const start = new Date(safeStart);
  // The finish date is inclusive (the task occupies that whole day), but
  // gantt-task-react draws the bar's right edge at the START of the end date —
  // making a bar look like it ends a day early. Render through the end of the
  // finish day by pushing the bar end forward one day. handleDateChange reverses
  // this when persisting a drag/resize.
  const end = new Date(Math.max(safeStart, safeEnd) + 86400000);

  return {
    id: String(pt.id),
    name: pt.name,
    type: isHeading ? "project" : "task",
    start,
    end,
    progress: 0,
    project: parentTask ? String(parentTask.id) : undefined,
    dependencies: pt.dependencies.map((d) => String(d.dependsOnId)),
    hideChildren: pt.collapsed,
    styles: isHeading
      ? undefined
      : {
          backgroundColor: pt.barColor ?? DEFAULT_BAR_COLOR,
          backgroundSelectedColor: (pt.barColor ?? DEFAULT_BAR_COLOR) + "cc",
        },
  };
}

function toTaskPayload(pt: ProgrammeTask): NewProgrammeTask {
  return {
    versionId: pt.versionId,
    name: pt.name,
    taskType: pt.taskType,
    startDate: pt.startDate,
    endDate: pt.endDate,
    barColor: pt.barColor,
    isBold: pt.isBold,
    isItalic: pt.isItalic,
    isUnderline: pt.isUnderline,
    supplierId: pt.supplierId,
    parentId: pt.parentId,
    displayOrder: pt.displayOrder,
    collapsed: pt.collapsed,
  };
}

interface Props {
  tasks: ProgrammeTask[];
  versionId: number;
  suppliers: Supplier[];
  onUpdateTask: (id: number, task: NewProgrammeTask) => Promise<void>;
  onCreateTask: (task: NewProgrammeTask) => Promise<void>;
  onDeleteTask: (id: number) => Promise<void>;
  onAddDependency: (dep: NewTaskDependency) => Promise<unknown>;
  onUpdateDependency: (id: number, lagDays: number, taskId: number, dependencyType?: string) => Promise<void>;
  onDeleteDependency: (id: number, taskId: number) => Promise<void>;
  onReorderTask: (draggedId: number, targetId: number, position: "before" | "after") => Promise<void>;
}

export function GanttChart({
  tasks,
  versionId,
  suppliers,
  onUpdateTask,
  onCreateTask,
  onDeleteTask,
  onAddDependency,
  onUpdateDependency,
  onDeleteDependency,
  onReorderTask,
}: Props) {
  const [viewMode, setViewMode] = useState<ViewMode>(ViewMode.Day);
  const [zoomLevel, setZoomLevel] = useState(1);
  const [editingTaskId, setEditingTaskId] = useState<number | null>(null);
  const [deletingTaskId, setDeletingTaskId] = useState<number | null>(null);
  const [localCollapsed, setLocalCollapsed] = useState<Map<number, boolean>>(new Map());
  const [selectedTaskId, setSelectedTaskId] = useState<string>("");
  // Dependency drawing: tracks which task's bar-end the pointer is near
  const [depHoverEnd, setDepHoverEnd] = useState<number | null>(null);
  const ganttWrapperRef = useRef<HTMLDivElement>(null);
  // Horizontal scroll of the library's timeline, mirrored for the custom header.
  const [scrollLeft, setScrollLeft] = useState(0);
  const isDayView = viewMode === ViewMode.Day;

  const supplierMap = useMemo(() => new Map(suppliers.map((s) => [s.id, s.name])), [suppliers]);
  const programmeTaskMap = useMemo(() => new Map(tasks.map((t) => [t.id, t])), [tasks]);
  const editingTask = editingTaskId ? (programmeTaskMap.get(editingTaskId) ?? null) : null;

  const effectiveTasks = useMemo(
    () => tasks.map((t) => ({
      ...t,
      collapsed: localCollapsed.has(t.id) ? localCollapsed.get(t.id)! : t.collapsed,
    })),
    [tasks, localCollapsed]
  );

  const headingsWithChildren = useMemo(() => {
    const set = new Set<number>();
    effectiveTasks.forEach((t) => { if (t.parentId !== null) set.add(t.parentId); });
    return set;
  }, [effectiveTasks]);

  const sortedTasks = useMemo(
    () => [...effectiveTasks].sort((a, b) => a.displayOrder - b.displayOrder || a.id - b.id),
    [effectiveTasks]
  );

  const rowNumberMap = useMemo(() => {
    const map = new Map<number, number>();
    sortedTasks.forEach((t, i) => map.set(t.id, i + 1));
    return map;
  }, [sortedTasks]);

  // gantt-task-react's own collapse handling (removeHiddenTasks/getChildren)
  // conflates a task's `dependencies` (predecessor links, used only for drawing
  // arrows) with structural children: hiding a collapsed heading's descendants
  // also hides any unrelated task elsewhere that lists one of those descendants
  // as a predecessor. Avoid that entirely by only ever handing the library the
  // already-visible tasks — our own parentId/collapsed walk (`visibleTasks`,
  // below) is the single source of truth for what should be hidden.
  const visibleTasks = useMemo(() => sortedTasks.filter((t) => {
    if (t.parentId === null) return true;
    const parent = programmeTaskMap.get(t.parentId);
    if (!parent) return true;
    const c = localCollapsed.has(parent.id) ? localCollapsed.get(parent.id)! : parent.collapsed;
    return !c;
  }), [sortedTasks, programmeTaskMap, localCollapsed]);

  const ganttTasks = useMemo(
    () => visibleTasks.map((pt) => toGanttTask(pt, effectiveTasks)),
    [visibleTasks, effectiveTasks]
  );

  const columnWidth = Math.round((BASE_COL_WIDTHS[viewMode] ?? 40) * zoomLevel);

  // ─── Stable TaskListTable wrapper ──────────────────────────────────────────
  // gantt-task-react treats the TaskListTable prop as a component TYPE.
  // If it's an inline function it remounts on every render and resets local state.
  // Fix: create a stable component once via useMemo(() => ..., []) and read
  // fresh values through a ref.
  const stablePropsRef = useRef({
    programmeTaskMap,
    supplierMap,
    headingsWithChildren,
    rowNumberMap,
    onDoubleClick: (_pt: ProgrammeTask) => {},
    onDelete: (_id: number) => {},
    onCreateTask: async (_name: string, _start: string, _end: string) => {},
    onUpdateField: async (_id: number, _field: "name" | "startDate" | "endDate", _value: string) => {},
    onAddDependency: onAddDependency as (dep: NewTaskDependency) => Promise<unknown>,
    onDeleteDependency: onDeleteDependency as (id: number, taskId: number) => Promise<void>,
    onDragReorder: onReorderTask as (draggedId: number, targetId: number, pos: "before" | "after") => Promise<void>,
  });

  const handleEdit = useCallback((pt: ProgrammeTask) => setEditingTaskId(pt.id), []);
  const handleDelete = (id: number) => setDeletingTaskId(id);

  const handleUpdateField = useCallback(async (id: number, field: "name" | "startDate" | "endDate", value: string) => {
    const pt = programmeTaskMap.get(id);
    if (!pt) return;
    await onUpdateTask(id, { ...toTaskPayload(pt), [field]: value });
  }, [programmeTaskMap, onUpdateTask]);

  const handleCreateTaskInline = useCallback(async (name: string, startDate: string, endDate: string) => {
    const maxOrder = tasks.length > 0 ? Math.max(...tasks.map((t) => t.displayOrder)) + 1 : 0;
    await onCreateTask({
      versionId, name, taskType: "task", startDate, endDate,
      barColor: null, isBold: false, isItalic: false, isUnderline: false,
      supplierId: null, parentId: null, displayOrder: maxOrder, collapsed: false,
    });
  }, [tasks, onCreateTask, versionId]);

  // Always keep ref current so the stable wrapper gets latest values
  stablePropsRef.current = {
    programmeTaskMap, supplierMap, headingsWithChildren, rowNumberMap,
    onDoubleClick: handleEdit, onDelete: handleDelete,
    onCreateTask: handleCreateTaskInline, onUpdateField: handleUpdateField,
    onAddDependency, onDeleteDependency, onDragReorder: onReorderTask,
  };

  // Stable component — created ONCE, never remounts
  const StableTaskListTable = useMemo(() => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return function TaskListTableWrapper(props: any) {
      const p = stablePropsRef.current;
      return (
        <TaskListTable
          {...props}
          programmeTaskMap={p.programmeTaskMap}
          supplierMap={p.supplierMap}
          headingsWithChildren={p.headingsWithChildren}
          rowNumberMap={p.rowNumberMap}
          onDoubleClick={p.onDoubleClick}
          onDelete={p.onDelete}
          onCreateTask={p.onCreateTask}
          onUpdateField={p.onUpdateField}
          onAddDependency={p.onAddDependency}
          onDeleteDependency={p.onDeleteDependency}
          onDragReorder={p.onDragReorder}
        />
      );
    };
  }, []); // ← intentionally empty: component identity must never change

  // ─── Sync custom header to the library's horizontal scroll ───────────────────
  // The library scrolls `div[dir="ltr"]` (overflow:hidden) via scrollLeft, which
  // fires scroll events. We mirror that into state so the custom Day header tracks it.
  useEffect(() => {
    const wrapper = ganttWrapperRef.current;
    if (!wrapper) return;
    const container = wrapper.querySelector('div[dir="ltr"]') as HTMLElement | null;
    if (!container) return;
    const onScroll = () => setScrollLeft(container.scrollLeft);
    onScroll(); // initial
    container.addEventListener("scroll", onScroll, { passive: true });
    return () => container.removeEventListener("scroll", onScroll);
  }, [ganttTasks.length, viewMode, columnWidth]);

  // ─── Keyboard shortcuts ─────────────────────────────────────────────────────
  const tasksRef = useRef(tasks);
  tasksRef.current = tasks;
  const selectedIdRef = useRef(selectedTaskId);
  selectedIdRef.current = selectedTaskId;
  const programmeTaskMapRef = useRef(programmeTaskMap);
  programmeTaskMapRef.current = programmeTaskMap;

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey)) return;

      const allTasks = tasksRef.current;
      const selId = Number(selectedIdRef.current);
      const sorted = [...allTasks].sort((a, b) => a.displayOrder - b.displayOrder || a.id - b.id);
      const selIdx = sorted.findIndex((t) => t.id === selId);
      const sel = sorted[selIdx];

      // Cmd+. indent
      if (e.key === "." && !e.shiftKey) {
        e.preventDefault();
        if (!sel || selIdx === 0) return;
        const above = sorted[selIdx - 1];
        const updates: Promise<void>[] = [];
        let newParentId: number;
        if (above.taskType === "heading") {
          // Indent directly under the heading above.
          newParentId = above.id;
        } else if (above.parentId !== null) {
          // The row above is itself a sub-item — join its heading as a sibling.
          newParentId = above.parentId;
        } else {
          // The row above is a plain top-level task — promote it to a heading.
          newParentId = above.id;
          updates.push(onUpdateTask(above.id, { ...toTaskPayload(above), taskType: "heading", isBold: true, isUnderline: true }));
        }
        updates.push(onUpdateTask(sel.id, { ...toTaskPayload(sel), parentId: newParentId }));
        Promise.all(updates).catch(console.error);
        return;
      }

      // Cmd+, outdent
      if (e.key === ",") {
        e.preventDefault();
        if (!sel || sel.parentId === null) return;
        const parent = programmeTaskMapRef.current.get(sel.parentId);
        void onUpdateTask(sel.id, { ...toTaskPayload(sel), parentId: parent?.parentId ?? null });
        return;
      }

      // Cmd+N — new task below selected; Cmd+Shift+N — new task above selected.
      // When the selected row is a heading the new task becomes its child; when it's
      // a sub-item it stays a sibling.
      if (e.key === "n" || e.key === "N") {
        e.preventDefault();
        const today = fmtLocalDate(new Date());
        const parentId = sel ? (sel.taskType === "heading" ? sel.id : sel.parentId) : null;
        const offset = e.shiftKey ? -0.5 : 0.5; // shift = above, otherwise below
        void onCreateTask({
          versionId, name: "New Task", taskType: "task", startDate: today, endDate: today,
          barColor: null, isBold: false, isItalic: false, isUnderline: false,
          supplierId: null, parentId,
          displayOrder: sel ? sel.displayOrder + offset : 0, collapsed: false,
        });
        return;
      }

      // Cmd+Shift+H — new heading above selected (Cmd+H is OS-reserved on Mac to hide window)
      if (e.shiftKey && (e.key === "H" || e.key === "h")) {
        e.preventDefault();
        const today = fmtLocalDate(new Date());
        void onCreateTask({
          versionId, name: "New Heading", taskType: "heading", startDate: today, endDate: today,
          barColor: null, isBold: true, isItalic: false, isUnderline: true,
          supplierId: null, parentId: null,
          displayOrder: sel ? sel.displayOrder - 0.5 : 0, collapsed: false,
        });
        return;
      }
    };

    document.addEventListener("keydown", handler);
    return () => document.removeEventListener("keydown", handler);
  }, [onUpdateTask, onCreateTask, versionId]);

  // ─── Handlers ───────────────────────────────────────────────────────────────
  const handleDateChange = async (ganttTask: Task) => {
    const pt = programmeTaskMap.get(Number(ganttTask.id));
    if (!pt) return;
    // Reverse the +1 day applied in toGanttTask so the stored finish date stays
    // inclusive. Format from local components to avoid an off-by-one from UTC.
    const inclusiveEnd = new Date(ganttTask.end.getTime() - 86400000);
    await onUpdateTask(pt.id, {
      ...toTaskPayload(pt),
      startDate: fmtLocalDate(ganttTask.start),
      endDate: fmtLocalDate(inclusiveEnd),
    });
  };

  const handleExpanderClick = (ganttTask: Task) => {
    const id = Number(ganttTask.id);
    const pt = programmeTaskMap.get(id);
    if (!pt) return;
    const current = localCollapsed.has(id) ? localCollapsed.get(id)! : pt.collapsed;
    setLocalCollapsed((prev) => new Map(prev).set(id, !current));
    onUpdateTask(id, { ...toTaskPayload(pt), collapsed: !current }).catch(console.error);
  };

  const handleSaveEdit = async (newTask: NewProgrammeTask) => {
    if (!editingTask) return;
    await onUpdateTask(editingTask.id, newTask);
    setEditingTaskId(null);
  };

  const confirmDeleteTask = async () => {
    if (deletingTaskId === null) return;
    await onDeleteTask(deletingTaskId);
    setDeletingTaskId(null);
  };

  // ─── Dependency drawing hover detection ──────────────────────────────────────
  // Detect proximity via mousemove on the wrapper (not the overlay SVG) to avoid
  // blocking gantt-task-react's own bar interactions.
  const handleWrapperMouseMove = useCallback((e: React.MouseEvent<HTMLDivElement>) => {
    const wrapper = ganttWrapperRef.current;
    if (!wrapper) return;
    const rect = wrapper.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    // Only look right of list panel
    if (x < LIST_WIDTH) { setDepHoverEnd(null); return; }

    // Compute bar end positions on the fly
    const msPerDay = 86400000;
    if (!visibleTasks.length) return;
    const minStart = Math.min(...visibleTasks.map((t) => new Date(t.startDate + "T00:00:00").getTime()));
    const chartStart = minStart - msPerDay;

    const HIT = 16; // px radius around bar end handle
    for (let i = 0; i < visibleTasks.length; i++) {
      const t = visibleTasks[i];
      // +1 day to match the bar's inclusive right edge (see toGanttTask).
      const endMs = new Date(t.endDate + "T00:00:00").getTime() + msPerDay;
      const bx = LIST_WIDTH + (endMs - chartStart) / msPerDay * columnWidth;
      const by = 50 + i * 40 + 20; // header (50) + row offset + centre
      if (Math.abs(x - bx) < HIT && Math.abs(y - by) < HIT) {
        setDepHoverEnd(t.id);
        return;
      }
    }
    setDepHoverEnd(null);
  }, [visibleTasks, columnWidth]);

  // ─── Render ─────────────────────────────────────────────────────────────────

  const commonListTableProps = {
    rowHeight: 40,
    rowWidth: `${LIST_WIDTH}px`,
    tasks: [] as Task[],
    selectedTaskId,
    setSelectedTask: setSelectedTaskId,
    onExpanderClick: handleExpanderClick,
    programmeTaskMap,
    supplierMap,
    headingsWithChildren,
    rowNumberMap,
    onDoubleClick: handleEdit,
    onDelete: handleDelete,
    onCreateTask: handleCreateTaskInline,
    onUpdateField: handleUpdateField,
    onAddDependency,
    onDeleteDependency,
    onDragReorder: onReorderTask,
  };

  return (
    <>
      <ViewZoomControls viewMode={viewMode} setViewMode={setViewMode} zoomLevel={zoomLevel} setZoomLevel={setZoomLevel} />

      {ganttTasks.length === 0 ? (
        /* Empty state: just show the creation row, no message */
        <div style={{ borderTop: "1px solid var(--color-border, #e8e8e8)" }}>
          <TaskListTable {...commonListTableProps} />
        </div>
      ) : (
        <div
          ref={ganttWrapperRef}
          className={`gantt-wrapper${isDayView ? " custom-day-header" : ""}`}
          style={{ position: "relative" }}
          onMouseMove={handleWrapperMouseMove}
          onMouseLeave={() => setDepHoverEnd(null)}
        >
          {isDayView && (
            <ProgrammeTimelineOverlay
              tasks={visibleTasks}
              columnWidth={columnWidth}
              scrollLeft={scrollLeft}
              bodyHeight={visibleTasks.length * 40}
            />
          )}
          <DependencyOverlay
            visibleTasks={visibleTasks}
            viewMode={viewMode}
            columnWidth={columnWidth}
            containerHeight={50 + visibleTasks.length * 40 + 40}
            hoveredEndId={depHoverEnd}
            onAddDependency={onAddDependency}
            onHoverEndChange={setDepHoverEnd}
          />

          <Gantt
            tasks={ganttTasks}
            viewMode={viewMode}
            onDateChange={handleDateChange}
            onExpanderClick={handleExpanderClick}
            onSelect={(task, isSelected) => setSelectedTaskId(isSelected ? task.id : "")}
            TooltipContent={() => null}
            listCellWidth={`${LIST_WIDTH}px`}
            rowHeight={40}
            columnWidth={columnWidth}
            TaskListTable={StableTaskListTable}
            TaskListHeader={() => (
              <div
                style={{
                  height: 50,
                  width: `${LIST_WIDTH}px`,
                  display: "grid",
                  gridTemplateColumns: GRID,
                  alignItems: "center",
                  borderBottom: "2px solid var(--color-border, #e8e8e8)",
                  background: "var(--color-surface, #fafafa)",
                  boxSizing: "border-box",
                }}
              >
                {(["#", "Predecessor", "Task Name", "Days", "Start", "Finish", ""] as const).map((label, i) => (
                  <div
                    key={i}
                    style={{
                      fontWeight: 600, fontSize: 12, color: "var(--color-muted, #666)",
                      padding: "0 4px", borderRight: "1px solid var(--color-border, #e8e8e8)",
                      height: "100%", display: "flex", alignItems: "center",
                      justifyContent: label === "#" || label === "Days" ? "center" : undefined,
                      boxSizing: "border-box", overflow: "hidden", whiteSpace: "nowrap",
                    }}
                  >
                    {label}
                  </div>
                ))}
              </div>
            )}
          />
        </div>
      )}

      {editingTask && (
        <TaskModal
          versionId={versionId}
          task={editingTask}
          allTasks={tasks}
          nextDisplayOrder={0}
          onSave={handleSaveEdit}
          onAddDependency={onAddDependency}
          onUpdateDependency={onUpdateDependency}
          onDeleteDependency={onDeleteDependency}
          onClose={() => setEditingTaskId(null)}
        />
      )}

      {deletingTaskId !== null && (
        <div
          style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.4)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 1000 }}
          onClick={() => setDeletingTaskId(null)}
        >
          <div
            style={{ background: "var(--color-surface, #fff)", borderRadius: 8, padding: 24, minWidth: 300, boxShadow: "0 8px 32px rgba(0,0,0,0.18)" }}
            onClick={(e) => e.stopPropagation()}
          >
            <p style={{ margin: "0 0 16px", fontWeight: 500 }}>Delete this task?</p>
            <p style={{ margin: "0 0 20px", fontSize: 13, color: "var(--color-muted)" }}>This action cannot be undone.</p>
            <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
              <button className="btn btn-secondary" onClick={() => setDeletingTaskId(null)}>Cancel</button>
              <button className="btn btn-danger" onClick={confirmDeleteTask}>Delete</button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

// ─── View/Zoom controls ───────────────────────────────────────────────────────

function ViewZoomControls({
  viewMode, setViewMode, zoomLevel, setZoomLevel,
}: {
  viewMode: ViewMode;
  setViewMode: (m: ViewMode) => void;
  zoomLevel: number;
  setZoomLevel: (z: number) => void;
}) {
  return (
    <div className="gantt-view-controls" style={{ display: "flex", gap: 8, marginBottom: 12, alignItems: "center" }}>
      {([ViewMode.Day, ViewMode.Week, ViewMode.Month] as ViewMode[]).map((m) => (
        <button
          key={m}
          type="button"
          className={`btn ${viewMode === m ? "btn-primary" : "btn-secondary"}`}
          style={{ padding: "4px 10px", fontSize: 12 }}
          onClick={() => setViewMode(m)}
        >
          {m}
        </button>
      ))}
      <div style={{ width: 1, height: 20, background: "var(--color-border, #ddd)", margin: "0 4px" }} />
      <button type="button" className="btn btn-secondary" style={{ padding: "4px 10px", fontSize: 12 }} onClick={() => setZoomLevel(Math.max(0.25, parseFloat((zoomLevel * 0.8).toFixed(2))))} title="Zoom out">−</button>
      <span style={{ fontSize: 12, minWidth: 40, textAlign: "center", color: "var(--color-muted, #666)" }}>{Math.round(zoomLevel * 100)}%</span>
      <button type="button" className="btn btn-secondary" style={{ padding: "4px 10px", fontSize: 12 }} onClick={() => setZoomLevel(Math.min(4, parseFloat((zoomLevel * 1.25).toFixed(2))))} title="Zoom in">+</button>
    </div>
  );
}
