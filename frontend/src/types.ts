export type Role =
  | "SUPER_ADMIN"
  | "STATE_ADMIN"
  | "DISTRICT_ADMIN"
  | "MUNICIPAL_ADMIN"
  | "DEPARTMENT_HEAD"
  | "OFFICER"
  | "CITIZEN";

export type ComplaintStatus =
  | "PENDING"
  | "UNDER_REVIEW"
  | "IN_PROGRESS"
  | "RESOLVED"
  | "REJECTED"
  | "CLOSED"
  | "DISPUTED"
  | "REOPENED";

export type Priority = "LOW" | "MEDIUM" | "HIGH" | "URGENT";

export type SessionUser = {
  id: string;
  fullName: string;
  email: string;
  phone?: string;
  role: Role;
};

export type Complaint = {
  id: string;
  title: string;
  description: string;
  status: ComplaintStatus;
  priority: Priority;
  createdAt: string;
  updatedAt: string;
  resolvedAt?: string | null;
  closedAt?: string | null;
  department?: { id: string; name: string; municipalityId?: string | null };
  createdBy?: { id: string; fullName: string; email: string };
  assignedOfficer?: { id: string; fullName: string; email: string } | null;
};

export type Page<T> = {
  items: T[];
  pagination: { page: number; pageSize: number; total: number; totalPages: number };
};

export type Department = {
  id: string;
  name: string;
  description?: string | null;
  municipality: {
    id: string;
    name: string;
    district: { id: string; name: string; state: { id: string; name: string; code: string } };
  };
};

export type HistoryItem = {
  id: string;
  status: ComplaintStatus;
  reason?: string | null;
  resolutionNote?: string | null;
  createdAt: string;
};

export type GovernmentUser = {
  id: string;
  fullName: string;
  email: string;
  role: Role;
  isActive: boolean;
};

export type Notification = {
  id: string;
  complaintId?: string | null;
  title: string;
  message: string;
  isRead: boolean;
  createdAt: string;
};
