import { useCallback, useEffect, useState, type FormEvent } from "react";
import { api } from "../../api";
import type { Complaint, ComplaintStatus, HistoryItem, Page } from "../../types";
import { StatusPill } from "../../components/StatusPill";

const nextStep: Partial<Record<ComplaintStatus, ComplaintStatus>> = {
  PENDING: "UNDER_REVIEW",
  REOPENED: "UNDER_REVIEW",
  UNDER_REVIEW: "IN_PROGRESS",
  IN_PROGRESS: "RESOLVED",
};

export function OfficerDashboard() {
  const [complaints, setComplaints] = useState<Complaint[]>([]);
  const [selected, setSelected] = useState<Complaint | null>(null);
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [resolutionNote, setResolutionNote] = useState("");
  const [reopenReason, setReopenReason] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const page = await api<Page<Complaint>>("/complaints/assigned?page=1&pageSize=100");
      setComplaints(page.items);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to load assigned complaints.");
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function open(complaint: Complaint) {
    setSelected(complaint);
    setError("");
    try {
      const [detail, statusHistory] = await Promise.all([
        api<Complaint>(`/complaints/${complaint.id}`),
        api<Page<HistoryItem>>(`/complaints/${complaint.id}/history?page=1&pageSize=100`),
      ]);
      setSelected(detail);
      setHistory(statusHistory.items);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to load complaint details.");
    }
  }

  async function updateStatus(status: ComplaintStatus) {
    if (!selected) return;
    setBusy(true);
    setError("");
    try {
      await api(`/complaints/${selected.id}/status`, {
        method: "PATCH",
        body: JSON.stringify({ status, ...(status === "RESOLVED" ? { resolutionNote } : {}) }),
      });
      setNotice(`Complaint moved to ${status.replaceAll("_", " ").toLowerCase()}.`);
      setResolutionNote("");
      await load();
      await open({ ...selected, status });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to update complaint status.");
    } finally {
      setBusy(false);
    }
  }

  async function reopen(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected) return;
    setBusy(true);
    setError("");
    try {
      await api(`/complaints/${selected.id}/reopen`, {
        method: "PATCH",
        body: JSON.stringify({ reason: reopenReason }),
      });
      setNotice("Complaint reopened for review.");
      setReopenReason("");
      await load();
      await open({ ...selected, status: "REOPENED" });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to reopen complaint.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="workspace">
      <div className="page-heading">
        <div>
          <p className="eyebrow">Officer workspace</p>
          <h1>Assigned to me</h1>
          <p className="muted">Review reports, record progress, and note completed work.</p>
        </div>
        <button className="button subtle" onClick={() => void load()} type="button">
          Refresh queue
        </button>
      </div>
      {error && <p className="notice error">{error}</p>}
      {notice && <p className="notice success">{notice}</p>}
      <section className="content-grid officer-grid">
        <div className="panel">
          <div className="panel-heading">
            <div>
              <h2>Work queue</h2>
              <p className="muted small">Only complaints assigned to your account appear here.</p>
            </div>
            <span className="count-badge">{complaints.length}</span>
          </div>
          {complaints.length === 0 ? (
            <div className="empty-state">
              <strong>Queue is clear</strong>
              <p className="muted">New assignments will show here.</p>
            </div>
          ) : (
            <div className="complaint-list">
              {complaints.map((complaint) => (
                <button
                  className={`complaint-row ${selected?.id === complaint.id ? "selected" : ""}`}
                  key={complaint.id}
                  onClick={() => void open(complaint)}
                  type="button"
                >
                  <span className="row-main">
                    <strong>{complaint.title}</strong>
                    <small>
                      {complaint.department?.name ?? "Department"} · {complaint.priority} priority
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
                  <p className="eyebrow">Case details</p>
                  <h2>{selected.title}</h2>
                </div>
                <StatusPill status={selected.status} />
              </div>
              <p className="detail-description">{selected.description}</p>
              <div className="detail-meta">
                <span>
                  <small>Submitted by</small>
                  <strong>{selected.createdBy?.fullName ?? "Citizen"}</strong>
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
              <h3 className="subheading">Status history</h3>
              <ol className="timeline">
                {history.map((item) => (
                  <li key={item.id}>
                    <span className="timeline-dot" />
                    <div>
                      <strong>{item.status.replaceAll("_", " ")}</strong>
                      <small>
                        {new Intl.DateTimeFormat(undefined, { dateStyle: "medium" }).format(
                          new Date(item.createdAt)
                        )}
                      </small>
                      {item.reason && <p>{item.reason}</p>}
                      {item.resolutionNote && <p>{item.resolutionNote}</p>}
                    </div>
                  </li>
                ))}
              </ol>
              {nextStep[selected.status] && (
                <div className="action-box">
                  <strong>Update progress</strong>
                  {nextStep[selected.status] === "RESOLVED" && (
                    <label>
                      Resolution note
                      <input
                        minLength={10}
                        maxLength={1000}
                        onChange={(event) => setResolutionNote(event.target.value)}
                        placeholder="Describe the work completed"
                        value={resolutionNote}
                      />
                    </label>
                  )}
                  <button
                    className="button primary"
                    disabled={
                      busy ||
                      (nextStep[selected.status] === "RESOLVED" &&
                        resolutionNote.trim().length < 10)
                    }
                    onClick={() => void updateStatus(nextStep[selected.status]!)}
                    type="button"
                  >
                    Move to {nextStep[selected.status]?.replaceAll("_", " ").toLowerCase()}
                  </button>
                </div>
              )}
              {selected.status === "DISPUTED" && (
                <form className="action-box" onSubmit={(event) => void reopen(event)}>
                  <strong>Reopen for another review</strong>
                  <label>
                    Reason
                    <input
                      minLength={10}
                      maxLength={1000}
                      onChange={(event) => setReopenReason(event.target.value)}
                      required
                      value={reopenReason}
                    />
                  </label>
                  <button className="button primary" disabled={busy} type="submit">
                    Reopen complaint
                  </button>
                </form>
              )}
            </>
          ) : (
            <div className="empty-state">
              <strong>Select a complaint</strong>
              <p className="muted">Choose an item from your queue to review its details.</p>
            </div>
          )}
        </div>
      </section>
    </main>
  );
}
