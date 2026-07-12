import { useMemo } from "react";
import type { ProgrammeTask } from "@/types";
import { LIST_WIDTH } from "./TaskListTable";

// Mirrors gantt-task-react defaults so the header lines up with the bars exactly.
const HEADER_HEIGHT = 50;
const PRE_STEPS = 1; // gantt-task-react preStepsCount default

const DOW_LETTER = ["S", "M", "T", "W", "T", "F", "S"]; // getDay() 0..6
const MONTH_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function startOfDay(d: Date): Date {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
}
function addDays(d: Date, n: number): Date {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
}

/**
 * Replicates gantt-task-react's `ganttDateRange` + `seedDates` for Day view so
 * every column index here maps to the same x-position the library uses.
 */
function dayDates(tasks: ProgrammeTask[]): Date[] {
  if (!tasks.length) return [];
  let min = startOfDay(new Date(tasks[0].startDate + "T00:00:00"));
  let max = startOfDay(new Date(tasks[0].endDate + "T00:00:00"));
  for (const t of tasks) {
    const s = startOfDay(new Date(t.startDate + "T00:00:00"));
    const e = startOfDay(new Date(t.endDate + "T00:00:00"));
    if (s < min) min = s;
    if (e > max) max = e;
  }
  const start = addDays(min, -PRE_STEPS);
  const end = addDays(max, 19); // library pads Day view end by +19 days
  const dates: Date[] = [new Date(start)];
  let cur = new Date(start);
  while (cur < end) {
    cur = addDays(cur, 1);
    dates.push(new Date(cur));
  }
  return dates;
}

interface WeekGroup {
  startIdx: number;
  span: number;
  label: string;
}

interface Props {
  tasks: ProgrammeTask[];
  columnWidth: number;
  scrollLeft: number;
  bodyHeight: number; // rows * rowHeight, used for weekend strip height
}

/**
 * Custom MS-Project-style timeline header for Day view, rendered over the
 * library's (hidden) calendar. Two tiers: week range on top, single weekday
 * letters below. Also paints light grey strips down weekend columns.
 *
 * Scroll-synced via `scrollLeft` (read from the library's scroll container by
 * the parent) so it tracks horizontal scrolling and zoom.
 */
export function ProgrammeTimelineOverlay({ tasks, columnWidth, scrollLeft, bodyHeight }: Props) {
  const dates = useMemo(() => dayDates(tasks), [tasks]);

  const weekGroups = useMemo<WeekGroup[]>(() => {
    const groups: WeekGroup[] = [];
    dates.forEach((d, i) => {
      // New group at the start, or at each Monday.
      if (i === 0 || d.getDay() === 1) {
        groups.push({ startIdx: i, span: 1, label: "" });
      } else {
        groups[groups.length - 1].span += 1;
      }
    });
    for (const g of groups) {
      const first = dates[g.startIdx];
      const last = dates[g.startIdx + g.span - 1];
      const pad = (n: number) => String(n).padStart(2, "0");
      g.label =
        first.getMonth() === last.getMonth()
          ? `${MONTH_SHORT[first.getMonth()]} ${pad(first.getDate())} – ${pad(last.getDate())}`
          : `${MONTH_SHORT[first.getMonth()]} ${pad(first.getDate())} – ${MONTH_SHORT[last.getMonth()]} ${pad(last.getDate())}`;
    }
    return groups;
  }, [dates]);

  if (!dates.length) return null;

  const svgWidth = dates.length * columnWidth;
  const totalHeight = HEADER_HEIGHT + bodyHeight;

  return (
    <div
      style={{
        position: "absolute",
        top: 0,
        left: LIST_WIDTH,
        right: 0,
        height: totalHeight,
        overflow: "hidden",
        pointerEvents: "none",
        zIndex: 5,
      }}
    >
      <div
        style={{
          position: "absolute",
          top: 0,
          left: 0,
          width: svgWidth,
          height: totalHeight,
          transform: `translateX(${-scrollLeft}px)`,
        }}
      >
        {/* Weekend strips (full height, behind/over bars at low opacity) */}
        {dates.map((d, i) => {
          const we = d.getDay() === 0 || d.getDay() === 6;
          if (!we) return null;
          return (
            <div
              key={`we-${i}`}
              style={{
                position: "absolute",
                left: i * columnWidth,
                top: HEADER_HEIGHT,
                width: columnWidth,
                height: bodyHeight,
                background: "rgba(15,23,42,0.05)",
              }}
            />
          );
        })}

        {/* Header band background */}
        <div
          style={{
            position: "absolute",
            top: 0,
            left: 0,
            width: svgWidth,
            height: HEADER_HEIGHT,
            background: "var(--color-surface, #fafafa)",
            borderBottom: "1px solid var(--color-border, #e8e8e8)",
          }}
        />

        {/* Top tier: week ranges */}
        {weekGroups.map((g, gi) => (
          <div
            key={`g-${gi}`}
            style={{
              position: "absolute",
              left: g.startIdx * columnWidth,
              top: 0,
              width: g.span * columnWidth,
              height: HEADER_HEIGHT / 2,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontSize: 11,
              fontWeight: 600,
              color: "var(--color-text, #333)",
              borderRight: "1px solid var(--color-border, #d8d8d8)",
              borderBottom: "1px solid var(--color-border, #ececec)",
              boxSizing: "border-box",
              overflow: "hidden",
              whiteSpace: "nowrap",
            }}
          >
            {g.span * columnWidth > 52 ? g.label : ""}
          </div>
        ))}

        {/* Bottom tier: single weekday letters */}
        {dates.map((d, i) => {
          const we = d.getDay() === 0 || d.getDay() === 6;
          return (
            <div
              key={`d-${i}`}
              style={{
                position: "absolute",
                left: i * columnWidth,
                top: HEADER_HEIGHT / 2,
                width: columnWidth,
                height: HEADER_HEIGHT / 2,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: 10,
                fontWeight: 500,
                color: we ? "var(--color-muted, #aaa)" : "var(--color-text, #555)",
                background: we ? "rgba(15,23,42,0.03)" : undefined,
                borderRight: "1px solid var(--color-border, #ececec)",
                boxSizing: "border-box",
              }}
            >
              {DOW_LETTER[d.getDay()]}
            </div>
          );
        })}
      </div>
    </div>
  );
}
