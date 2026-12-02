import { useCallback, useEffect, useState, type FormEvent } from "react";
import { api } from "../../api";
import type {
  Complaint,
  Department,
  HistoryItem,
  Notification,
  Page,
  SessionUser,
} from "../../types";
import { StatusPill } from "../../components/StatusPill";

function dateLabel(value: string) {
  return new Intl.DateTimeFormat(undefined, { dateStyle: "medium" }).format(new Date(value));
}

export function CitizenDashboard({ user }: { user: SessionUser }) {
  const [complaints, setComplaints] = useState<Complaint[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [selected, setSelected] = useState<Complaint | null>(null);
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [unread, setUnread] = useState(0);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [showNotifications, setShowNotifications] = useState(false);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [departmentId, setDepartmentId] = useState("");
  const [disputeReason, setDisputeReason] = useState("");

  const load = useCallback(async () => {
    try {
      const [complaintPage, departmentPage, notificationCount] = await Promise.all([
        api<Page<Complaint>>("/complaints/my?page=1&pageSize=100"),
        api<Page<Department>>("/complaints/departments?page=1&pageSize=100"),
        api<{ unreadCount: number }>("/notifications/unread-count"),
      ]);
      setComplaints(complaintPage.items);
      setDepartments(departmentPage.items);
      setUnread(notificationCount.unreadCount);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to load your dashboard.");
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function openComplaint(complaintId: string) {
    setError("");
    try {
      const [complaint, statusHistory] = await Promise.all([
        api<Complaint>(`/complaints/${complaintId}`),
        api<Page<HistoryItem>>(`/complaints/${complaintId}/history?page=1&pageSize=100`),
      ]);
      setSelected(complaint);
      setHistory(statusHistory.items);
      setDisputeReason("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to load complaint details.");
    }
  }

  async function createComplaint(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const complaint = await api<Complaint>("/complaints", {
        method: "POST",
        body: JSON.stringify({ title, description, departmentId }),
      });
      setTitle("");
      setDescription("");
      await load();
      await openComplaint(complaint.id);
      setNotice("Your complaint has been submitted.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to submit your complaint.");
    } finally {
      setBusy(false);
    }
  }

  async function submitDispute(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected) return;
    setBusy(true);
    setError("");
    try {
      await api(`/complaints/${selected.id}/dispute`, {
        method: "POST",
        body: JSON.stringify({ reason: disputeReason }),
      });
      setNotice("Your dispute has been submitted.");
      await load();
      await openComplaint(selected.id);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to submit your dispute.");
    } finally {
      setBusy(false);
    }
  }

  async function toggleNotifications() {
    setShowNotifications((value) => !value);
    if (!showNotifications) {
      try {
        const page = await api<Page<Notification>>("/notifications?page=1&pageSize=10");
        setNotifications(page.items);
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : "Unable to load notifications.");
      }
    }
  }

  async function markRead(notification: Notification) {
    if (!notification.isRead) {
      await api(`/notifications/${notification.id}/read`, { method: "PATCH" });
      setNotifications((items) =>
        items.map((item) => (item.id === notification.id ? { ...item, isRead: true } : item))
      );
      setUnread((count) => Math.max(0, count - 1));
    }
    if (
      notification.complaintId &&
      complaints.some((item) => item.id === notification.complaintId)
    ) {
      void openComplaint(notification.complaintId);
    }
  }

  const openCount = complaints.filter(
    (item) => !["CLOSED", "REJECTED"].includes(item.status)
  ).length;

  return (
    <main className="workspace">
      <div className="page-heading">
        <div>
          <p className="eyebrow">Citizen workspace</p>
          <h1>Hello, {user.fullName.split(" ")[0]}</h1>
          <p className="muted">Raise a concern and keep track of every update.</p>
        </div>
        <div className="notification-wrap">
          <button
            className="button subtle notification-button"
            onClick={() => void toggleNotifications()}
            type="button"
          >
            Notifications <span className="count-badge">{unread}</span>
          </button>
          {showNotifications && (
            <div className="notification-popover">
              <div className="popover-heading">
                <strong>Recent updates</strong>
                <button
                  className="text-button"
                  onClick={() => setShowNotifications(false)}
                  type="button"
                >
                  Close
                </button>
              </div>
              {notifications.length === 0 ? (
                <p className="muted small">You’re all caught up.</p>
              ) : (
                notifications.map((item) => (
                  <button
                    className={`notification-item ${item.isRead ? "read" : ""}`}
                    key={item.id}
                    onClick={() => void markRead(item)}
                    type="button"
                  >
                    <strong>{item.title}</strong>
                    <span>{item.message}</span>
                    <small>{dateLabel(item.createdAt)}</small>
                  </button>
                ))
              )}
            </div>
          )}
        </div>
      </div>

      {error && <p className="notice error">{error}</p>}
      {notice && <p className="notice success">{notice}</p>}

      <section className="stat-grid" aria-label="Complaint summary">
        <article className="stat-card">
          <span className="stat-label">Total complaints</span>
          <strong>{complaints.length}</strong>
        </article>
        <article className="stat-card">
          <span className="stat-label">Being handled</span>
          <strong>{openCount}</strong>
        </article>
        <article className="stat-card">
          <span className="stat-label">Resolved</span>
          <strong>
            {
              complaints.filter((item) => item.status === "RESOLVED" || item.status === "CLOSED")
                .length
            }
          </strong>
        </article>
      </section>

      <div className="content-grid citizen-grid">
        <section className="panel">
          <div className="panel-heading">
            <div>
              <h2>My complaints</h2>
              <p className="muted small">Your submissions and their latest status.</p>
            </div>
            <span className="muted small">{complaints.length} total</span>
          </div>
          {complaints.length === 0 ? (
            <div className="empty-state">
              <strong>No complaints yet</strong>
              <p className="muted">Use the form to send your first report.</p>
            </div>
          ) : (
            <div className="complaint-list">
              {complaints.map((complaint) => (
                <button
                  className={`complaint-row ${selected?.id === complaint.id ? "selected" : ""}`}
                  key={complaint.id}
                  onClick={() => void openComplaint(complaint.id)}
                  type="button"
                >
                  <span className="row-main">
                    <strong>{complaint.title}</strong>
                    <small>
                      {complaint.department?.name ?? "Service department"} ·{" "}
                      {dateLabel(complaint.createdAt)}
                    </small>
                  </span>
                  <StatusPill status={complaint.status} />
                </button>
              ))}
            </div>
          )}
        </section>

        <section className="panel">
          {selected ? (
            <div className="detail-panel">
              <div className="panel-heading">
                <div>
                  <p className="eyebrow">Complaint details</p>
                  <h2>{selected.title}</h2>
                </div>
                <button className="text-button" onClick={() => setSelected(null)} type="button">
                  Close
                </button>
              </div>
              <p className="detail-description">{selected.description}</p>
              <div className="detail-meta">
                <span>
                  <small>Department</small>
                  <strong>{selected.department?.name ?? "—"}</strong>
                </span>
                <span>
                  <small>Priority</small>
                  <strong>{selected.priority}</strong>
                </span>
                <span>
                  <small>Updated</small>
                  <strong>{dateLabel(selected.updatedAt)}</strong>
                </span>
              </div>
              {selected.assignedOfficer && (
                <p className="assigned-line">Assigned to {selected.assignedOfficer.fullName}</p>
              )}
              <h3 className="subheading">Status history</h3>
              <ol className="timeline">
                {history.map((item) => (
                  <li key={item.id}>
                    <span className="timeline-dot" />
                    <div>
                      <strong>{item.status.replaceAll("_", " ")}</strong>
                      <small>{dateLabel(item.createdAt)}</small>
                      {item.reason && <p>{item.reason}</p>}
                      {item.resolutionNote && <p>{item.resolutionNote}</p>}
                    </div>
                  </li>
                ))}
              </ol>
              {selected.status === "RESOLVED" && (
                <form className="inline-action" onSubmit={(event) => void submitDispute(event)}>
                  <label>
                    Not resolved? Tell us why
                    <input
                      minLength={10}
                      maxLength={1000}
                      onChange={(event) => setDisputeReason(event.target.value)}
                      placeholder="Describe what still needs attention"
                      required
                      value={disputeReason}
                    />
                  </label>
                  <button className="button secondary" disabled={busy} type="submit">
                    Dispute resolution
                  </button>
                </form>
              )}
            </div>
          ) : (
            <form className="form-stack" onSubmit={(event) => void createComplaint(event)}>
              <div>
                <p className="eyebrow">New report</p>
                <h2>Submit a complaint</h2>
                <p className="muted small">Choose the service team that can help.</p>
              </div>
              <label>
                Department
                <select
                  onChange={(event) => setDepartmentId(event.target.value)}
                  required
                  value={departmentId}
                >
                  <option value="">Choose a department</option>
                  {departments.map((department) => (
                    <option key={department.id} value={department.id}>
                      {department.name} · {department.municipality.name},{" "}
                      {department.municipality.district.name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Short title
                <input
                  maxLength={150}
                  minLength={5}
                  onChange={(event) => setTitle(event.target.value)}
                  placeholder="What needs attention?"
                  required
                  value={title}
                />
              </label>
              <label>
                Details
                <textarea
                  maxLength={5000}
                  minLength={20}
                  onChange={(event) => setDescription(event.target.value)}
                  placeholder="Share the location and what happened."
                  required
                  rows={5}
                  value={description}
                />
              </label>
              <button
                className="button primary"
                disabled={busy || departments.length === 0}
                type="submit"
              >
                {busy ? "Submitting…" : "Submit complaint"}
              </button>
              {departments.length === 0 && (
                <p className="muted small">No active departments are available right now.</p>
              )}
            </form>
          )}
        </section>
      </div>
    </main>
  );
}
