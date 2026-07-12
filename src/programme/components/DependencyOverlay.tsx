import { useEffect, useMemo, useRef, useState } from "react";
import type { ProgrammeTask, NewTaskDependency } from "@/types";
import type { ViewMode } from "gantt-task-react";
import { LIST_WIDTH } from "./TaskListTable";

const ROW_HEIGHT = 40;
const HEADER_HEIGHT = 50;

interface BarLayout {
  id: number;
  rightEdge: number;  // x of bar's right end (relative to bars area, i.e. left origin = 0 after list)
  leftEdge: number;   // x of bar's left start
  midY: number;       // centre y of the row
}

function dayMs() { return 86400000; }

function ganttChartStart(tasks: ProgrammeTask[], viewMode: ViewMode): Date {
  if (!tasks.length) return new Date();
  const minMs = Math.min(...tasks.map((t) => new Date(t.startDate + "T00:00:00").getTime()));
  const min = new Date(minMs);
  switch (String(viewMode)) {
    case "Week": {
      const d = new Date(min);
      d.setDate(d.getDate() - d.getDay() - 7);
      return d;
    }
    case "Month": {
      return new Date(min.getFullYear(), min.getMonth() - 1, 1);
    }
    default: { // Day
      const d = new Date(min);
      d.setDate(d.getDate() - 1);
      return d;
    }
  }
}

function msPerPx(viewMode: ViewMode, colW: number): number {
  switch (String(viewMode)) {
    case "Week": return (7 * dayMs()) / colW;
    case "Month": return (30.44 * dayMs()) / colW;
    default: return dayMs() / colW;
  }
}

function computeLayouts(tasks: ProgrammeTask[], chartStart: Date, msPx: number): BarLayout[] {
  return tasks.map((t, i) => {
    const start = new Date(t.startDate + "T00:00:00").getTime();
    // +1 day so the right edge matches the bar's inclusive finish (see GanttChart toGanttTask).
    const end = new Date(t.endDate + "T00:00:00").getTime() + dayMs();
    const leftEdge = (start - chartStart.getTime()) / msPx;
    const rightEdge = (end - chartStart.getTime()) / msPx;
    const midY = HEADER_HEIGHT + i * ROW_HEIGHT + ROW_HEIGHT / 2;
    return { id: t.id, leftEdge, rightEdge, midY };
  });
}

interface Props {
  visibleTasks: ProgrammeTask[];
  viewMode: ViewMode;
  columnWidth: number;
  containerHeight: number;
  hoveredEndId: number | null;        // passed from parent's mousemove detection
  onAddDependency: (dep: NewTaskDependency) => Promise<unknown>;
  onHoverEndChange: (id: number | null) => void;
}

export function DependencyOverlay({
  visibleTasks,
  viewMode,
  columnWidth,
  containerHeight,
  hoveredEndId,
  onAddDependency,
  onHoverEndChange,
}: Props) {
  const [drawing, setDrawing] = useState<{ fromId: number; fromX: number; fromY: number } | null>(null);
  const [mousePos, setMousePos] = useState({ x: 0, y: 0 });
  const [hoveredStartId, setHoveredStartId] = useState<number | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);

  const msPx = msPerPx(viewMode, columnWidth);
  const chartStart = ganttChartStart(visibleTasks, viewMode);
  const layouts = useMemo(
    () => computeLayouts(visibleTasks, chartStart, msPx),
    [visibleTasks, chartStart, msPx]
  );
  const layoutMap = useMemo(() => new Map(layouts.map((l) => [l.id, l])), [layouts]);

  // Cancel drawing on ESC
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") { setDrawing(null); setHoveredStartId(null); onHoverEndChange(null); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onHoverEndChange]);

  const getSvgPos = (e: React.MouseEvent<SVGSVGElement>) => {
    const r = svgRef.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };

  const findNearStart = (x: number, y: number): number | null => {
    for (const l of layouts) {
      if (l.id === drawing?.fromId) continue;
      if (Math.abs(x - l.leftEdge) < 16 && Math.abs(y - l.midY) < 16) return l.id;
    }
    return null;
  };

  const handleMouseMove = (e: React.MouseEvent<SVGSVGElement>) => {
    if (!drawing) return;
    const { x, y } = getSvgPos(e);
    setMousePos({ x, y });
    setHoveredStartId(findNearStart(x, y));
  };

  const handleMouseDown = (e: React.MouseEvent<SVGSVGElement>) => {
    if (hoveredEndId === null) return;
    e.preventDefault();
    const l = layoutMap.get(hoveredEndId);
    if (!l) return;
    setDrawing({ fromId: hoveredEndId, fromX: l.rightEdge, fromY: l.midY });
    setMousePos({ x: l.rightEdge, y: l.midY });
  };

  const handleMouseUp = async (e: React.MouseEvent<SVGSVGElement>) => {
    if (!drawing) return;
    e.preventDefault();
    const { x, y } = getSvgPos(e);
    const targetId = findNearStart(x, y);
    if (targetId) {
      await onAddDependency({ taskId: targetId, dependsOnId: drawing.fromId, lagDays: 1, dependencyType: "FS" });
    }
    setDrawing(null);
    setHoveredStartId(null);
    onHoverEndChange(null);
  };

  const handleMouseLeave = () => {
    if (drawing) return; // keep drawing if pointer briefly leaves SVG
    setHoveredStartId(null);
  };

  const fromLayout = drawing ? layoutMap.get(drawing.fromId) : null;
  const isActive = hoveredEndId !== null || drawing !== null;

  return (
    <svg
      ref={svgRef}
      style={{
        position: "absolute",
        top: 0,
        left: LIST_WIDTH,
        width: `calc(100% - ${LIST_WIDTH}px)`,
        height: containerHeight,
        pointerEvents: isActive ? "all" : "none",
        cursor: drawing ? "crosshair" : hoveredEndId !== null ? "crosshair" : "default",
        zIndex: 20,
        overflow: "visible",
      }}
      onMouseMove={handleMouseMove}
      onMouseDown={handleMouseDown}
      onMouseUp={(e) => void handleMouseUp(e)}
      onMouseLeave={handleMouseLeave}
    >
      <defs>
        <marker id="dep-arrow" markerWidth={8} markerHeight={6} refX={8} refY={3} orient="auto">
          <polygon points="0 0, 8 3, 0 6" fill="#2563eb" />
        </marker>
      </defs>

      {/* End handles (right side of bars) — shown when hovering near that end */}
      {layouts.map((l) => {
        const show = hoveredEndId === l.id || drawing?.fromId === l.id;
        if (!show) return null;
        return (
          <circle
            key={`end-${l.id}`}
            cx={l.rightEdge}
            cy={l.midY}
            r={7}
            fill={drawing?.fromId === l.id ? "#2563eb" : "#60a5fa"}
            stroke="white"
            strokeWidth={2}
            style={{ pointerEvents: "none" }}
          />
        );
      })}

      {/* Start handles (left side of bars) — shown while drawing to indicate drop targets */}
      {drawing &&
        layouts
          .filter((l) => l.id !== drawing.fromId)
          .map((l) => (
            <circle
              key={`start-${l.id}`}
              cx={l.leftEdge}
              cy={l.midY}
              r={7}
              fill={hoveredStartId === l.id ? "#16a34a" : "#86efac"}
              stroke="white"
              strokeWidth={2}
              style={{ pointerEvents: "none" }}
            />
          ))}

      {/* Line being drawn */}
      {drawing && fromLayout && (
        <line
          x1={fromLayout.rightEdge}
          y1={fromLayout.midY}
          x2={mousePos.x}
          y2={mousePos.y}
          stroke="#2563eb"
          strokeWidth={2}
          strokeDasharray="5 3"
          markerEnd="url(#dep-arrow)"
          style={{ pointerEvents: "none" }}
        />
      )}

      {/* Tooltip hint when hovering an end handle */}
      {hoveredEndId !== null && !drawing && (() => {
        const l = layoutMap.get(hoveredEndId);
        if (!l) return null;
        return (
          <text x={l.rightEdge + 10} y={l.midY + 4} fontSize={11} fill="#2563eb" style={{ pointerEvents: "none" }}>
            drag to connect
          </text>
        );
      })()}
    </svg>
  );
}
