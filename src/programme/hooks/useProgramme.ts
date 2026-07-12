import { useCallback, useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { toPng } from "html-to-image";
import jsPDF from "jspdf";
import { programmeTasksApi, taskDependenciesApi } from "../api";
import { toast } from "@/shared/components/Toast";
import type {
  BulkTaskUpdate,
  NewProgrammeTask,
  NewTaskDependency,
  ProgrammeTask,
} from "../../types";

// ─── Export helpers ───────────────────────────────────────────────────────────

// Copy each SVG shape's computed `fill`/`stroke` onto the element as a
// presentation attribute so html-to-image (which loses class-based SVG paint,
// including `:nth-child` row striping) renders the grid in colour instead of
// the default black. Returns a function that restores the original attributes.
function inlineSvgPaint(root: HTMLElement): () => void {
  const shapes = root.querySelectorAll<SVGElement>(
    "svg rect, svg path, svg line, svg polygon, svg circle, svg text, svg tspan"
  );
  const restorers: Array<() => void> = [];
  shapes.forEach((el) => {
    const cs = getComputedStyle(el);
    (["fill", "stroke"] as const).forEach((prop) => {
      const value = cs.getPropertyValue(prop);
      if (!value || value === "none") return;
      const prev = el.getAttribute(prop);
      el.setAttribute(prop, value);
      restorers.push(() =>
        prev === null ? el.removeAttribute(prop) : el.setAttribute(prop, prev)
      );
    });
  });
  return () => restorers.forEach((fn) => fn());
}

// ─── Date helpers ─────────────────────────────────────────────────────────────

function parseDate(s: string): Date {
  return new Date(s + "T00:00:00");
}

function formatDate(d: Date): string {
  // Format from LOCAL components to round-trip with parseDate (which builds a
  // local midnight). Using toISOString() here converts to UTC and rolls the date
  // back a day for positive-offset timezones (e.g. AEST), so a cascaded finish+1
  // would land back on the predecessor's finish date.
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function addDays(d: Date, days: number): Date {
  const result = new Date(d);
  result.setDate(result.getDate() + days);
  return result;
}

function diffDays(start: Date, end: Date): number {
  return Math.round((end.getTime() - start.getTime()) / 86400000);
}

// ─── Cascade logic ────────────────────────────────────────────────────────────

function requiredStartForDep(
  dep: { lagDays: number; dependencyType: string },
  pred: ProgrammeTask,
  taskDuration: number
): Date {
  switch (dep.dependencyType) {
    case "SS":
      return addDays(parseDate(pred.startDate), dep.lagDays);
    case "FF": {
      const requiredEnd = addDays(parseDate(pred.endDate), dep.lagDays);
      return addDays(requiredEnd, -taskDuration);
    }
    case "SF": {
      // Successor finishes when predecessor starts → start = pred.start + lag - duration
      const requiredEnd = addDays(parseDate(pred.startDate), dep.lagDays);
      return addDays(requiredEnd, -taskDuration);
    }
    case "FS":
    default:
      return addDays(parseDate(pred.endDate), dep.lagDays);
  }
}

function cascadeTaskDates(
  tasks: ProgrammeTask[],
  changedId: number
): ProgrammeTask[] {
  const taskMap = new Map(tasks.map((t) => [t.id, { ...t }]));

  // Build downstream adjacency: predecessor → tasks that depend on it
  const downstream = new Map<number, number[]>();
  for (const t of tasks) {
    for (const dep of t.dependencies) {
      if (!downstream.has(dep.dependsOnId)) downstream.set(dep.dependsOnId, []);
      downstream.get(dep.dependsOnId)!.push(t.id);
    }
  }

  // BFS from changed task
  const queue: number[] = downstream.get(changedId) ?? [];
  const visited = new Set<number>([changedId]);

  while (queue.length > 0) {
    const id = queue.shift()!;
    if (visited.has(id)) continue;
    visited.add(id);

    const task = taskMap.get(id);
    if (!task) continue;

    const duration = diffDays(parseDate(task.startDate), parseDate(task.endDate));
    let latestStart: Date | null = null;

    for (const dep of task.dependencies) {
      const pred = taskMap.get(dep.dependsOnId);
      if (!pred) continue;
      const required = requiredStartForDep(dep, pred, duration);
      if (!latestStart || required > latestStart) latestStart = required;
    }

    if (latestStart) {
      const current = parseDate(task.startDate);
      // Snap exactly to the binding constraint (move earlier or later), so all
      // dependency types — FS/SS/FF/SF — reschedule the task's start and finish.
      if (latestStart.getTime() !== current.getTime()) {
        task.startDate = formatDate(latestStart);
        task.endDate = formatDate(addDays(latestStart, duration));
      }
    }

    for (const childId of downstream.get(id) ?? []) {
      if (!visited.has(childId)) queue.push(childId);
    }
  }

  return tasks.map((t) => taskMap.get(t.id) ?? t);
}

// ─── Heading date auto-compute ────────────────────────────────────────────────

function updateHeadingDates(tasks: ProgrammeTask[]): ProgrammeTask[] {
  const taskMap = new Map(tasks.map((t) => [t.id, { ...t }]));

  for (const task of tasks) {
    if (task.taskType !== "heading") continue;
    const children = tasks.filter((t) => t.parentId === task.id);
    if (children.length === 0) continue;

    const minStart = children.reduce(
      (min, t) => (t.startDate < min ? t.startDate : min),
      children[0].startDate
    );
    const maxEnd = children.reduce(
      (max, t) => (t.endDate > max ? t.endDate : max),
      children[0].endDate
    );

    const heading = taskMap.get(task.id)!;
    heading.startDate = minStart;
    heading.endDate = maxEnd;
  }

  return tasks.map((t) => taskMap.get(t.id) ?? t);
}

// ─── Shared bulk-update builder ───────────────────────────────────────────────

function toTaskPayload(t: ProgrammeTask): NewProgrammeTask {
  return {
    versionId: t.versionId,
    name: t.name,
    taskType: t.taskType,
    startDate: t.startDate,
    endDate: t.endDate,
    barColor: t.barColor,
    isBold: t.isBold,
    isItalic: t.isItalic,
    isUnderline: t.isUnderline,
    supplierId: t.supplierId,
    parentId: t.parentId,
    displayOrder: t.displayOrder,
    collapsed: t.collapsed,
  };
}

// Enforce the start <= end invariant at the single write chokepoint. ISO
// "YYYY-MM-DD" strings compare chronologically, so a plain string compare is
// safe. A bar whose start falls after its end crashes gantt-task-react's grid
// coordinate lookup (dates[-1].getTime()), so we never persist that state.
function normalizeTaskDates<T extends { startDate: string; endDate: string }>(task: T): T {
  return task.endDate < task.startDate ? { ...task, endDate: task.startDate } : task;
}

function buildBulkUpdates(
  original: ProgrammeTask[],
  updated: ProgrammeTask[],
  excludeId?: number
): BulkTaskUpdate[] {
  return updated
    .filter((t) => {
      if (excludeId !== undefined && t.id === excludeId) return false;
      const orig = original.find((o) => o.id === t.id);
      return orig && (orig.startDate !== t.startDate || orig.endDate !== t.endDate);
    })
    .map((t) => ({ id: t.id, task: toTaskPayload(t) }));
}

// ─── Hook ─────────────────────────────────────────────────────────────────────

export function useProgramme(versionId: number | null) {
  const [tasks, setTasks] = useState<ProgrammeTask[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchTasks = useCallback(async () => {
    if (!versionId) return;
    try {
      setLoading(true);
      setError(null);
      const data = await programmeTasksApi.list(versionId);
      setTasks(data);
    } catch (e) {
      setError(String(e));
    } finally {
      setLoading(false);
    }
  }, [versionId]);

  useEffect(() => {
    fetchTasks();
  }, [fetchTasks]);

  const createTask = useCallback(
    async (task: NewProgrammeTask) => {
      const created = await programmeTasksApi.create(normalizeTaskDates(task));
      const next = [...tasks, created];
      const withHeadings = updateHeadingDates(next);
      setTasks(withHeadings);

      const bulk = buildBulkUpdates(next, withHeadings);
      if (bulk.length > 0) await programmeTasksApi.bulkUpdate(bulk);

      return created;
    },
    [tasks]
  );

  const updateTask = useCallback(
    async (id: number, task: NewProgrammeTask) => {
      const updated = await programmeTasksApi.update(id, normalizeTaskDates(task));
      const withUpdate = tasks.map((t) => (t.id === id ? updated : t));
      const cascaded = cascadeTaskDates(withUpdate, id);
      const withHeadings = updateHeadingDates(cascaded);
      setTasks(withHeadings);

      const bulk = buildBulkUpdates(tasks, withHeadings, id);
      if (bulk.length > 0) await programmeTasksApi.bulkUpdate(bulk);

      return updated;
    },
    [tasks]
  );

  const deleteTask = useCallback(
    async (id: number) => {
      await programmeTasksApi.delete(id);
      const next = tasks.filter((t) => t.id !== id);
      const withHeadings = updateHeadingDates(next);
      setTasks(withHeadings);

      const bulk = buildBulkUpdates(next, withHeadings);
      if (bulk.length > 0) await programmeTasksApi.bulkUpdate(bulk);
    },
    [tasks]
  );

  const addDependency = useCallback(
    async (dep: NewTaskDependency) => {
      const created = await taskDependenciesApi.add(dep);
      const withDep = tasks.map((t) =>
        t.id === dep.taskId
          ? { ...t, dependencies: [...t.dependencies, created] }
          : t
      );
      const cascaded = cascadeTaskDates(withDep, dep.dependsOnId);
      const withHeadings = updateHeadingDates(cascaded);
      setTasks(withHeadings);

      const bulk = buildBulkUpdates(tasks, withHeadings);
      if (bulk.length > 0) await programmeTasksApi.bulkUpdate(bulk);

      return created;
    },
    [tasks]
  );

  const updateDependency = useCallback(
    async (id: number, lagDays: number, taskId: number, dependencyType: string = "FS") => {
      const updated = await taskDependenciesApi.update(id, lagDays, dependencyType);
      const withDep = tasks.map((t) =>
        t.id === taskId
          ? { ...t, dependencies: t.dependencies.map((d) => (d.id === id ? updated : d)) }
          : t
      );
      // Cascade from the predecessor so the task itself (a downstream node of its
      // predecessor) is rescheduled to honour the new lag, then everything below it.
      const cascaded = cascadeTaskDates(withDep, updated.dependsOnId);
      const withHeadings = updateHeadingDates(cascaded);
      setTasks(withHeadings);

      const bulk = buildBulkUpdates(tasks, withHeadings);
      if (bulk.length > 0) await programmeTasksApi.bulkUpdate(bulk);
    },
    [tasks]
  );

  const deleteDependency = useCallback(
    async (id: number, taskId: number) => {
      await taskDependenciesApi.delete(id);
      const next = tasks.map((t) =>
        t.id === taskId
          ? { ...t, dependencies: t.dependencies.filter((d) => d.id !== id) }
          : t
      );
      const withHeadings = updateHeadingDates(next);
      setTasks(withHeadings);

      const bulk = buildBulkUpdates(next, withHeadings);
      if (bulk.length > 0) await programmeTasksApi.bulkUpdate(bulk);
    },
    [tasks]
  );

  const reorderTask = useCallback(
    async (draggedId: number, targetId: number, position: "before" | "after") => {
      const sorted = [...tasks].sort((a, b) => a.displayOrder - b.displayOrder || a.id - b.id);
      const dragged = sorted.find((t) => t.id === draggedId);
      if (!dragged) return;

      // A heading moves as a unit, carrying its child rows; a task moves alone.
      const blockIds = new Set<number>([draggedId]);
      if (dragged.taskType === "heading") {
        for (const t of sorted) if (t.parentId === draggedId) blockIds.add(t.id);
      }
      // Can't drop a heading inside its own subtree.
      if (blockIds.has(targetId)) return;

      const block = sorted.filter((t) => blockIds.has(t.id));
      const without = sorted.filter((t) => !blockIds.has(t.id));
      const targetIdx = without.findIndex((t) => t.id === targetId);
      if (targetIdx === -1) return;
      const insertIdx = position === "before" ? targetIdx : targetIdx + 1;
      without.splice(insertIdx, 0, ...block);

      // Re-evaluate a moved task's heading membership from the row it now sits
      // under: dropped under a heading or one of its children → join that heading;
      // dropped under a plain top-level task (or at the very top) → detach.
      let newParentId = dragged.parentId;
      if (dragged.taskType !== "heading") {
        const k = without.findIndex((t) => t.id === draggedId);
        const above = k > 0 ? without[k - 1] : null;
        newParentId = !above
          ? null
          : above.taskType === "heading"
          ? above.id
          : above.parentId; // sub-item → its heading; top-level task → null
      }

      // Assign clean integer display orders + the re-evaluated parent, then
      // refresh heading date ranges (a heading may have gained/lost a child).
      const reordered = updateHeadingDates(
        without.map((t, i) => ({
          ...t,
          displayOrder: i,
          parentId: t.id === draggedId ? newParentId : t.parentId,
        }))
      );
      setTasks((prev) => prev.map((t) => {
        const r = reordered.find((r) => r.id === t.id);
        return r ? { ...t, displayOrder: r.displayOrder, parentId: r.parentId, startDate: r.startDate, endDate: r.endDate } : t;
      }));

      const bulk = reordered.map((t) => ({ id: t.id, task: toTaskPayload(t) }));
      await programmeTasksApi.bulkUpdate(bulk);
    },
    [tasks]
  );

  // window.print() does nothing in Tauri's WKWebView, so we capture the Gantt to
  // a PNG, build a PDF client-side, and hand the bytes to Rust to save on the
  // Desktop and open it (matching the PO/Budget export convention).
  const exportPdf = useCallback(async () => {
    const el = document.querySelector(".gantt-wrapper") as HTMLElement | null;
    if (!el) {
      toast("Nothing to export yet", "error");
      return;
    }
    toast("Generating PDF…", "info");
    // gantt-task-react fills its calendar/grid SVG shapes via CSS classes
    // (incl. `:nth-child(even)` for alternating rows). html-to-image doesn't
    // carry those class-based rules into the clone, so the shapes fall back to
    // the SVG default fill (black). Snapshot the live computed fill/stroke onto
    // each shape as a presentation attribute before capture, then restore.
    const restoreSvg = inlineSvgPaint(el);
    try {
      const width = el.scrollWidth;
      const height = el.scrollHeight;
      const dataUrl = await toPng(el, {
        backgroundColor: "#ffffff",
        pixelRatio: 2,
        width,
        height,
        style: { overflow: "visible" },
      });

      const orientation = width >= height ? "landscape" : "portrait";
      const pdf = new jsPDF({ orientation, unit: "px", format: [width, height] });
      pdf.addImage(dataUrl, "PNG", 0, 0, width, height);
      const bytes = Array.from(new Uint8Array(pdf.output("arraybuffer")));

      const fileName = `Programme ${new Date().toISOString().slice(0, 10)}.pdf`;
      const path = await invoke<string>("save_programme_export", { bytes, fileName });
      toast(`PDF saved to ${path}`, "success");
    } catch (e) {
      toast(`Export failed: ${String(e)}`, "error");
    } finally {
      restoreSvg();
    }
  }, []);

  // Build a Gantt-style Excel grid in Rust (coloured bar cells across a date
  // axis) and save it to the Desktop, mirroring the budget Excel export.
  const exportExcel = useCallback(async () => {
    if (!versionId) {
      toast("No programme version selected", "error");
      return;
    }
    if (tasks.length === 0) {
      toast("Nothing to export yet", "error");
      return;
    }
    toast("Generating Excel…", "info");
    try {
      const path = await invoke<string>("export_programme_to_excel", { versionId });
      toast(`Excel saved to ${path}`, "success");
    } catch (e) {
      toast(`Export failed: ${String(e)}`, "error");
    }
  }, [versionId, tasks.length]);

  return {
    tasks,
    loading,
    error,
    createTask,
    updateTask,
    deleteTask,
    addDependency,
    updateDependency,
    deleteDependency,
    reorderTask,
    exportPdf,
    exportExcel,
    refetch: fetchTasks,
  };
}
