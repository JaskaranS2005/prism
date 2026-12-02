import type { ComplaintStatus } from "../types";

const statusLabels: Record<ComplaintStatus, string> = {
  PENDING: "Pending",
  UNDER_REVIEW: "Under review",
  IN_PROGRESS: "In progress",
  RESOLVED: "Resolved",
  REJECTED: "Rejected",
  CLOSED: "Closed",
  DISPUTED: "Disputed",
  REOPENED: "Reopened",
};

export function StatusPill({ status }: { status: ComplaintStatus }) {
  return (
    <span className={`status-pill status-${status.toLowerCase()}`}>{statusLabels[status]}</span>
  );
}
