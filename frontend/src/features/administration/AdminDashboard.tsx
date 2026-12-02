import { useCallback, useEffect, useState } from "react";
import { api } from "../../api";
import type { Complaint, GovernmentUser, Page, Priority, Role, SessionUser } from "../../types";
import { StatusPill } from "../../components/StatusPill";

const priorities: Priority[] = ["LOW", "MEDIUM", "HIGH", "URGENT"];

export function AdminDashboard({ user }: { user: SessionUser }) {
  const [complaints, setComplaints] = useState<Complaint[]>([]);
  const [officers, setOfficers] = useState<GovernmentUser[]>([]);
  const [selected, setSelected] = useState<Complaint | null>(null);
  const [officerId, setOfficerId] = useState("");
  const [priority, setPriority] = useState<Priority>("MEDIUM");
  const [rejectReason, setRejectReason] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setError("");
    try {
      const query = new URLSearchParams({ page: "1", pageSize: "100" });
      if (statusFilter) query.set("status", statusFilter);
      const [queue, staff] = await Promise.all([
        api<Page<Complaint>>(`/complaints/managed?${query.toString()}`),
        api<Page<GovernmentUser>>(
          "/administration/users?role=OFFICER&isActive=true&page=1&pageSize=100"
        ),
      ]);
      setComplaints(queue.items);
      setOfficers(staff.items);
      setSelected((current) =>
        current ? (queue.items.find((item) => item.id === current.id) ?? null) : null
      );
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Unable to load the administration workspace."
      );
    }
  }, [statusFilter]);

  useEffect(() => {
    void load();
  }, [load]);

  async function mutate(path: string, method: string, body?: object, success = "Changes saved.") {
    if (!selected) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await api(`/complaints/${selected.id}${path}`, {
        method,
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
      setNotice(success);
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to update this complaint.");
    } finally {
      setBusy(false);
    }
  }

  const activeCount = complaints.filter(
    (item) => !["CLOSED", "REJECTED"].includes(item.status)
  ).length;

  return (
    <main className="workspace">
      <div className="page-heading">
        <div>
          <p className="eyebrow">{user.role.replaceAll("_", " ")}</p>
          <h1>Complaint management</h1>
          <p className="muted">Review and route reports in your administrative scope.</p>
        </div>
        <button className="button subtle" onClick={() => void load()} type="button">
          Refresh queue
        </button>
      </div>
      {error && <p className="notice error">{error}</p>}
      {notice && <p className="notice success">{notice}</p>}
      <section className="stat-grid">
        <article className="stat-card">
          <span className="stat-label">In this view</span>
          <strong>{complaints.length}</strong>
        </article>
        <article className="stat-card">
          <span className="stat-label">Active</span>
          <strong>{activeCount}</strong>
        </article>
        <article className="stat-card">
          <span className="stat-label">Available officers</span>
          <strong>{officers.length}</strong>
        </article>
      </section>
      <section className="content-grid admin-grid">
        <div className="panel">
          <div className="panel-heading">
            <div>
              <h2>Complaint queue</h2>
              <p className="muted small">The API limits results to your scope.</p>
            </div>
            <select
              aria-label="Filter by status"
              className="compact-select"
              onChange={(event) => setStatusFilter(event.target.value)}
              value={statusFilter}
            >
              <option value="">All statuses</option>
              {[
                "PENDING",
                "UNDER_REVIEW",
                "IN_PROGRESS",
                "RESOLVED",
                "DISPUTED",
                "REOPENED",
                "REJECTED",
                "CLOSED",
              ].map((value) => (
                <option key={value} value={value}>
                  {value.replaceAll("_", " ")}
                </option>
              ))}
            </select>
          </div>
          {complaints.length === 0 ? (
            <div className="empty-state">
              <strong>No complaints found</strong>
              <p className="muted">There are no reports matching this filter.</p>
            </div>
          ) : (
            <div className="complaint-list">
              {complaints.map((complaint) => (
                <button
                  className={`complaint-row ${selected?.id === complaint.id ? "selected" : ""}`}
                  key={complaint.id}
                  onClick={() => {
                    setSelected(complaint);
                    setOfficerId(complaint.assignedOfficer?.id ?? "");
                    setPriority(complaint.priority);
                  }}
                  type="button"
                >
                  <span className="row-main">
                    <strong>{complaint.title}</strong>
                    <small>
                      {complaint.department?.name ?? "Department"} ·{" "}
                      {complaint.createdBy?.fullName ?? "Citizen"}
                    </small>
                  </span>
                  <StatusPill status={complaint.status} />
                </button>
              ))}
            </div>
          )}
        </div>
        <div className="panel">
          {selected ? (
            <>
              <div className="panel-heading">
                <div>
                  <p className="eyebrow">Complaint details</p>
                  <h2>{selected.title}</h2>
                </div>
                <StatusPill status={selected.status} />
              </div>
              <p className="detail-description">{selected.description}</p>
              <div className="detail-meta">
                <span>
                  <small>Citizen</small>
                  <strong>{selected.createdBy?.fullName ?? "—"}</strong>
                </span>
                <span>
                  <small>Department</small>
                  <strong>{selected.department?.name ?? "—"}</strong>
                </span>
                <span>
                  <small>Priority</small>
                  <strong>{selected.priority}</strong>
                </span>
              </div>
              {!["CLOSED", "REJECTED"].includes(selected.status) && (
                <div className="admin-actions">
                  <div className="action-box">
                    <strong>Assign officer</strong>
                    <label>
                      Officer
                      <select
                        onChange={(event) => setOfficerId(event.target.value)}
                        value={officerId}
                      >
                        <option value="">Choose an officer</option>
                        {officers.map((officer) => (
                          <option key={officer.id} value={officer.id}>
                            {officer.fullName} · {officer.email}
                          </option>
                        ))}
                      </select>
                    </label>
                    <button
                      className="button primary"
                      disabled={busy || !officerId}
                      onClick={() =>
                        void mutate("/assign", "PATCH", { officerId }, "Complaint assigned.")
                      }
                      type="button"
                    >
                      Assign complaint
                    </button>
                  </div>
                  <div className="action-box">
                    <strong>Change priority</strong>
                    <label>
                      Priority
                      <select
                        onChange={(event) => setPriority(event.target.value as Priority)}
                        value={priority}
                      >
                        {priorities.map((value) => (
                          <option key={value} value={value}>
                            {value}
                          </option>
                        ))}
                      </select>
                    </label>
                    <button
                      className="button secondary"
                      disabled={busy || priority === selected.priority}
                      onClick={() =>
                        void mutate("/priority", "PATCH", { priority }, "Priority updated.")
                      }
                      type="button"
                    >
                      Save priority
                    </button>
                  </div>
                  {selected.status === "RESOLVED" && (
                    <div className="action-box">
                      <strong>Close resolved complaint</strong>
                      <p className="muted small">Closing completes this complaint cycle.</p>
                      <button
                        className="button secondary"
                        disabled={busy}
                        onClick={() =>
                          void mutate("/close", "PATCH", undefined, "Complaint closed.")
                        }
                        type="button"
                      >
                        Close complaint
                      </button>
                    </div>
                  )}
                  {!["RESOLVED", "DISPUTED"].includes(selected.status) && (
                    <div className="action-box">
                      <strong>Reject complaint</strong>
                      <label>
                        Reason
                        <input
                          minLength={10}
                          maxLength={1000}
                          onChange={(event) => setRejectReason(event.target.value)}
                          placeholder="Explain why it cannot be actioned"
                          value={rejectReason}
                        />
                      </label>
                      <button
                        className="button danger"
                        disabled={busy || rejectReason.trim().length < 10}
                        onClick={() =>
                          void mutate(
                            "/reject",
                            "PATCH",
                            { reason: rejectReason },
                            "Complaint rejected."
                          )
                        }
                        type="button"
                      >
                        Reject complaint
                      </button>
                    </div>
                  )}
                </div>
              )}
              {selected.assignedOfficer && (
                <p className="assigned-line">
                  Currently assigned to {selected.assignedOfficer.fullName}
                </p>
              )}
            </>
          ) : (
            <div className="empty-state">
              <strong>Select a complaint</strong>
              <p className="muted">Choose an item from the queue to manage it.</p>
            </div>
          )}
        </div>
      </section>
    </main>
  );
}

export function isAdministrator(role: Role) {
  return role !== "CITIZEN" && role !== "OFFICER";
}
