import type { JobStatus, POStatus } from '@/types';

interface Props {
  status: JobStatus | POStatus;
}

const labels: Record<string, string> = {
  planning: 'Planning',
  active: 'Active',
  on_hold: 'On Hold',
  complete: 'Complete',
  cancelled: 'Cancelled',
  draft: 'Draft',
  issued: 'Issued',
  partially_received: 'Part Received',
  received: 'Received',
};

export function StatusBadge({ status }: Props) {
  return <span className={`badge badge-${status}`}>{labels[status] ?? status}</span>;
}
