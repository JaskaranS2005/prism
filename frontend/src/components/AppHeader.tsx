import { displayRole } from "./AuthScreen";
import type { SessionUser } from "../types";

export function AppHeader({ user, onLogout }: { user: SessionUser; onLogout: () => void }) {
  return (
    <header className="app-header">
      <a className="brand" href="#dashboard" aria-label="PRISM dashboard">
        <span className="brand-mark">P</span>
        <span>PRISM</span>
      </a>
      <div className="header-account">
        <div className="account-copy">
          <strong>{user.fullName}</strong>
          <span>{displayRole(user.role)}</span>
        </div>
        <button className="button subtle" onClick={onLogout} type="button">
          Sign out
        </button>
      </div>
    </header>
  );
}
