import { useState } from "react";
import { api, clearSession, readSession } from "./api";
import { AppHeader } from "./components/AppHeader";
import { AuthScreen } from "./components/AuthScreen";
import { CitizenDashboard } from "./features/citizen/CitizenDashboard";
import { AdminDashboard, isAdministrator } from "./features/administration/AdminDashboard";
import { OfficerDashboard } from "./features/officer/OfficerDashboard";
import type { Role, SessionUser } from "./types";

const initialUser = readSession() as SessionUser | null;

export default function App() {
  const [user, setUser] = useState<SessionUser | null>(initialUser);

  async function logout() {
    try {
      const refreshToken = sessionStorage.getItem("prism.refreshToken");
      if (refreshToken) {
        await api("/auth/logout", {
          method: "POST",
          body: JSON.stringify({ refreshToken }),
        });
      }
    } catch {
      // Clear this browser session even if the API is unavailable.
    }
    clearSession();
    setUser(null);
  }

  if (!user) return <AuthScreen onLogin={setUser} />;

  const role = user.role as Role;
  return (
    <div className="app-shell">
      <AppHeader user={user} onLogout={() => void logout()} />
      {role === "CITIZEN" ? (
        <CitizenDashboard user={user} />
      ) : role === "OFFICER" ? (
        <OfficerDashboard />
      ) : isAdministrator(role) ? (
        <AdminDashboard user={user} />
      ) : (
        <main className="workspace">
          <p className="notice error">This account role is not supported.</p>
        </main>
      )}
      <footer className="app-footer">
        <span>PRISM</span>
        <span>Public Response &amp; Issue Service Management</span>
      </footer>
    </div>
  );
}
