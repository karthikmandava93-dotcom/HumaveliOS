"use client";

import { FormEvent, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { authenticateProvisionedUser } from "@/lib/store";

const API_URL = (
  process.env.NEXT_PUBLIC_API_URL ||
  (process.env.NODE_ENV === "development"
    ? "http://127.0.0.1:8000"
    : "https://peopleos-7c5b.onrender.com")
).replace(/\/+$/, "");

const AUTH_TOKEN_KEY = "peopleos_access_token";
const AUTH_USER_KEY = "peopleos_auth_user";

export default function LoginPage() {
  const router = useRouter();

  useEffect(() => {
    void fetch(`${API_URL}/health`, { cache: "no-store" }).catch(() => {});
  }, []);

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [mode, setMode] = useState<"login" | "forgot-password" | "reset-password" | "forgot-username">("login");
  const [recoveryEmail, setRecoveryEmail] = useState("");
  const [resetToken, setResetToken] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [lookupIdentifier, setLookupIdentifier] = useState("");
  const [recoveryMessage, setRecoveryMessage] = useState("");
  const [issuedToken, setIssuedToken] = useState("");
  const [foundUsername, setFoundUsername] = useState("");
  const [recoveryLoading, setRecoveryLoading] = useState(false);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (localStorage.getItem(AUTH_TOKEN_KEY)) {
      router.replace("/app");
    }
  }, [router]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");

    const identifier = email.trim();
    if (!identifier || !password) {
      setError("Employee ID or email and password are required.");
      return;
    }

    setLoading(true);

    try {
      const provisioned = authenticateProvisionedUser(identifier, password);
      if (provisioned) {
        const initials =
          provisioned.name
            .split(" ")
            .filter(Boolean)
            .slice(0, 2)
            .map((part) => part[0]?.toUpperCase() ?? "")
            .join("") || "HV";

        document.cookie = "humavelios_session=1; Path=/; Max-Age=604800; SameSite=Lax";
        localStorage.setItem(AUTH_TOKEN_KEY, `local-session-${provisioned.id}`);
        localStorage.setItem(
          AUTH_USER_KEY,
          JSON.stringify({
            id: provisioned.id,
            email: provisioned.email,
            name: provisioned.name,
            role: provisioned.role,
            employeeId: provisioned.employeeId,
            avatarInitials: initials,
          })
        );
        window.dispatchEvent(new Event("humavelios:auth-changed"));
        router.replace("/app");
        return;
      }

      const response = await fetch(`${API_URL}/auth/login`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({
          email: identifier,
          employee_id: identifier,
          password,
        }),
      });

      const data = await response.json().catch(() => null);

      if (response.ok && data?.access_token) {
        document.cookie = "humavelios_session=1; Path=/; Max-Age=604800; SameSite=Lax";
        localStorage.setItem(AUTH_TOKEN_KEY, data.access_token);
        localStorage.setItem(AUTH_USER_KEY, JSON.stringify(data.user));
        window.dispatchEvent(new Event("humavelios:auth-changed"));
        router.replace("/app");
        return;
      }

      throw new Error(
        data && typeof data === "object" && "detail" in data
          ? String(data.detail)
          : "Invalid Employee ID/email or password."
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to sign in.");
    } finally {
      setLoading(false);
    }
  }

async function handleForgotPassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setRecoveryMessage("");
    setIssuedToken("");
    setRecoveryLoading(true);
    try {
      const response = await fetch(`${API_URL}/auth/forgot-password`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ email: recoveryEmail.trim() }),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data && typeof data === "object" && "detail" in data ? String(data.detail) : "Unable to request password reset.");
      }
      setRecoveryMessage(data.message || "Please contact your HumaveliOS administrator to reset your password.");
      if (data.reset_token) {
        setIssuedToken(String(data.reset_token));
        setResetToken(String(data.reset_token));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Password reset request failed.");
    } finally {
      setRecoveryLoading(false);
    }
  }

  async function handleResetPassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setRecoveryMessage("");
    setRecoveryLoading(true);
    try {
      const response = await fetch(`${API_URL}/auth/reset-password`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ token: resetToken.trim(), new_password: newPassword }),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data && typeof data === "object" && "detail" in data ? String(data.detail) : "Unable to reset password.");
      }
      setRecoveryMessage(data.message || "Password has been reset successfully.");
      setNewPassword("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Password reset failed.");
    } finally {
      setRecoveryLoading(false);
    }
  }

  async function handleForgotUsername(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setRecoveryMessage("");
    setFoundUsername("");
    setRecoveryLoading(true);
    try {
      const response = await fetch(`${API_URL}/auth/forgot-username`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ identifier: lookupIdentifier.trim() }),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data && typeof data === "object" && "detail" in data ? String(data.detail) : "Unable to look up username.");
      }
      setRecoveryMessage(data.message || "Lookup complete.");
      setFoundUsername(data.username ? String(data.username) : "");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Username lookup failed.");
    } finally {
      setRecoveryLoading(false);
    }
  }

  return (
    <>
      <main className="humavelios-login-page">
        <section className="humavelios-login-visual" aria-label="HumaveliOS">
          <img
            className="humavelios-login-banner"
            src="/humavelios-banner.png"
            alt="HumaveliOS â€” People. Work. Intelligence."
          />
        </section>

        <section className="humavelios-login-side">
          <div className="humavelios-login-card">
            <div className="humavelios-login-logo-wrap">
              <img
                className="humavelios-login-logo"
                src="/humavelios-logo.png"
                alt="HumaveliOS logo"
              />
            </div>

            <div className="humavelios-login-heading">
              <span className="humavelios-login-eyebrow">
                HUMAVELIOS WORKSPACE
              </span>
              <h1>Welcome to HumaveliOS</h1>
              <p className="humavelios-login-tagline">
                People. Work. Intelligence.
              </p>
              <p>
                Sign in to access your HR and People Analytics workspace.
              </p>
            </div>

            {error && (
              <div className="humavelios-login-error" role="alert">
                {error}
              </div>
            )}

            

      {mode !== "login" && (
        <div className="humavelios-recovery-tabs" role="tablist" aria-label="Account recovery options">
          <button
            type="button"
            className={`humavelios-recovery-tab ${mode === "forgot-password" ? "is-active" : ""}`}
            onClick={() => { setMode("forgot-password"); setError(""); setRecoveryMessage(""); }}
          >
            Forgot Password
          </button>
          <button
            type="button"
            className={`humavelios-recovery-tab ${mode === "reset-password" ? "is-active" : ""}`}
            onClick={() => { setMode("reset-password"); setError(""); setRecoveryMessage(""); }}
          >
            Reset Password
          </button>
          <button
            type="button"
            className={`humavelios-recovery-tab ${mode === "forgot-username" ? "is-active" : ""}`}
            onClick={() => { setMode("forgot-username"); setError(""); setRecoveryMessage(""); }}
          >
            Forgot Username
          </button>
          <button
            type="button"
            className="humavelios-recovery-tab"
            onClick={() => { setMode("login"); setError(""); setRecoveryMessage(""); }}
          >
            Back to Sign In
          </button>
        </div>
      )}

      {recoveryMessage && (
        <div className="humavelios-recovery-status" role="status">
          <p className="humavelios-recovery-status-text">{recoveryMessage}</p>
          {issuedToken && (
            <div className="humavelios-recovery-token-box">
              <div className="humavelios-recovery-token-label">Reset Token</div>
              <code className="humavelios-recovery-token-code">{issuedToken}</code>
              <button
                type="button"
                className="humavelios-recovery-inline-cta"
                onClick={() => {
                  if (typeof navigator !== "undefined" && navigator.clipboard) {
                    navigator.clipboard.writeText(issuedToken).catch(() => {});
                  }
                  setResetToken(issuedToken);
                  setMode("reset-password");
                  setError("");
                }}
              >
                Use Token &amp; Reset Password &rarr;
              </button>
            </div>
          )}
          {foundUsername && (
            <div className="humavelios-recovery-token-box">
              <div className="humavelios-recovery-token-label">Sign-in Username (Email)</div>
              <code className="humavelios-recovery-token-code">{foundUsername}</code>
              <button
                type="button"
                className="humavelios-recovery-inline-cta"
                onClick={() => {
                  setEmail(foundUsername);
                  setMode("login");
                  setError("");
                  setRecoveryMessage("");
                }}
              >
                Fill Email &amp; Sign In &rarr;
              </button>
            </div>
          )}
        </div>
      )}

      {mode === "login" && (
        <>
          <form className="humavelios-login-form" onSubmit={handleSubmit}>
            <label>
              <span>Employee ID or Email</span>
              <input
                type="text"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="EMP-1031 or name@company.com"
                required
              />
            </label>
            <label>
              <span>Password</span>
              <input
                type="password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder="Enter your password"
                required
              />
            </label>
            <button type="submit" disabled={loading}>
              {loading ? "Signing in..." : "Sign In"}
            </button>
          </form>
          <div className="humavelios-login-links">
            <button
              type="button"
              className="humavelios-link-btn"
              onClick={() => { setMode("forgot-password"); setError(""); setRecoveryMessage(""); }}
            >
              Forgot password?
            </button>
            <span aria-hidden="true">&middot;</span>
            <button
              type="button"
              className="humavelios-link-btn"
              onClick={() => { setMode("forgot-username"); setError(""); setRecoveryMessage(""); }}
            >
              Forgot username?
            </button>
          </div>
        </>
      )}

      {mode === "forgot-password" && (
        <form className="humavelios-login-form" onSubmit={handleForgotPassword}>
          <label>
            <span>Registered Account Email</span>
            <input
              type="email"
              value={recoveryEmail}
              onChange={(event) => setRecoveryEmail(event.target.value)}
              placeholder="you@company.com"
              required
            />
          </label>
          <button type="submit" disabled={recoveryLoading}>
            {recoveryLoading ? "Requesting Token..." : "Send Reset Token"}
          </button>
        </form>
      )}

      {mode === "reset-password" && (
        <form className="humavelios-login-form" onSubmit={handleResetPassword}>
          <label>
            <span>Reset Token</span>
            <input
              type="text"
              value={resetToken}
              onChange={(event) => setResetToken(event.target.value)}
              placeholder="Paste reset token"
              required
            />
          </label>
          <label>
            <span>New Password (min 8 chars)</span>
            <input
              type="password"
              value={newPassword}
              onChange={(event) => setNewPassword(event.target.value)}
              placeholder="Enter new password"
              minLength={8}
              required
            />
          </label>
          <button type="submit" disabled={recoveryLoading}>
            {recoveryLoading ? "Updating Password..." : "Reset Password"}
          </button>
        </form>
      )}

      {mode === "forgot-username" && (
        <form className="humavelios-login-form" onSubmit={handleForgotUsername}>
          <label>
            <span>Employee ID or Email</span>
            <input
              type="text"
              value={lookupIdentifier}
              onChange={(event) => setLookupIdentifier(event.target.value)}
              placeholder="e.g. EMP-101 or name@company.com"
              required
            />
          </label>
          <button type="submit" disabled={recoveryLoading}>
            {recoveryLoading ? "Looking Up..." : "Find Account Username"}
          </button>
        </form>
      )}

            <p className="humavelios-login-note">
              HumaveliOS access is controlled by the administrator account
              configured on the server.
            </p>
          </div>
        </section>
      </main>

      <style jsx>{`
        .humavelios-login-page {
          min-height: 100vh;
          display: grid;
          grid-template-columns: minmax(0, 1.35fr) minmax(430px, 0.65fr);
          background:
            radial-gradient(circle at 86% 18%, rgba(71, 190, 255, 0.18), transparent 25%),
            radial-gradient(circle at 18% 82%, rgba(124, 58, 237, 0.12), transparent 28%),
            #f7f9fd;
        }

        .humavelios-login-visual {
  min-height: 100vh;
  padding: 28px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: #020b1d;
}

.humavelios-login-banner {
  width: 100%;
  max-width: 1100px;
  height: auto;
  aspect-ratio: 2048 / 768;
  object-fit: contain;
  object-position: center;
  border-radius: 28px;
  display: block;
  box-shadow: 0 30px 80px rgba(2, 11, 29, 0.28);
}

        .humavelios-login-side {
          min-height: 100vh;
          display: flex;
          align-items: center;
          justify-content: center;
          padding: 40px 32px;
        }

        .humavelios-login-card {
          width: min(460px, 100%);
          padding: 36px;
          border: 1px solid rgba(219, 227, 239, 0.95);
          border-radius: 24px;
          background: rgba(255, 255, 255, 0.92);
          box-shadow: 0 24px 70px rgba(15, 23, 42, 0.12);
          backdrop-filter: blur(14px);
        }

        .humavelios-login-logo-wrap {
          width: 70px;
          height: 70px;
          margin-bottom: 24px;
          border-radius: 18px;
          overflow: hidden;
          box-shadow: 0 12px 28px rgba(37, 99, 235, 0.18);
        }

        .humavelios-login-logo {
          width: 100%;
          height: 100%;
          object-fit: cover;
          display: block;
        }

        .humavelios-login-eyebrow {
          display: inline-block;
          margin-bottom: 9px;
          color: #2563eb;
          font-size: 11px;
          font-weight: 800;
          letter-spacing: 0.12em;
        }

        .humavelios-login-heading h1 {
          margin: 0;
          color: #111827;
          font-size: clamp(28px, 3vw, 36px);
          line-height: 1.08;
          letter-spacing: -0.9px;
        }

        .humavelios-login-heading p {
          margin: 8px 0 0;
          color: #64748b;
          font-size: 13px;
          line-height: 1.55;
        }

        .humavelios-login-heading .humavelios-login-tagline {
          color: #2563eb;
          font-weight: 750;
          letter-spacing: 0.01em;
        }

        .humavelios-login-error {
          margin-top: 20px;
          padding: 12px 14px;
          border: 1px solid #fecaca;
          border-radius: 12px;
          background: #fef2f2;
          color: #b91c1c;
          font-size: 12px;
          line-height: 1.45;
        }

        .humavelios-login-form {
          display: grid;
          gap: 16px;
          margin-top: 28px;
        }

        .humavelios-login-form label {
          display: grid;
          gap: 8px;
          color: #334155;
          font-size: 12px;
          font-weight: 750;
        }

        .humavelios-login-form input {
          width: 100%;
          height: 50px;
          box-sizing: border-box;
          padding: 0 15px;
          border: 1px solid #dbe4f0;
          border-radius: 12px;
          outline: none;
          background: #fff;
          color: #172033;
          font-size: 13px;
          transition: border-color 160ms ease, box-shadow 160ms ease;
        }

        .humavelios-login-form input:focus {
          border-color: #60a5fa;
          box-shadow: 0 0 0 4px rgba(37, 99, 235, 0.1);
        }

        .humavelios-login-button {
          height: 52px;
          margin-top: 5px;
          border: 0;
          border-radius: 13px;
          display: flex;
          align-items: center;
          justify-content: center;
          gap: 12px;
          background: linear-gradient(90deg, #2563eb, #1d4ed8);
          color: white;
          font-size: 14px;
          font-weight: 800;
          cursor: pointer;
          box-shadow: 0 14px 28px rgba(37, 99, 235, 0.22);
          transition: transform 160ms ease, box-shadow 160ms ease, opacity 160ms ease;
        }

        .humavelios-login-button:hover:not(:disabled) {
          transform: translateY(-1px);
          box-shadow: 0 18px 34px rgba(37, 99, 235, 0.27);
        }

        .humavelios-login-button:disabled {
          opacity: 0.7;
          cursor: wait;
        }

        .humavelios-login-button span {
          font-size: 19px;
          line-height: 1;
        }

        .humavelios-login-note {
          margin: 20px 0 0;
          color: #94a3b8;
          font-size: 11px;
          line-height: 1.55;
        }

        @media (max-width: 980px) {
  .humavelios-login-page {
    grid-template-columns: 1fr;
  }

  .humavelios-login-visual {
    min-height: auto;
    height: auto;
    padding: 14px;
  }

  .humavelios-login-banner {
    width: 100%;
    max-width: none;
    height: auto;
    aspect-ratio: 2048 / 768;
    object-fit: contain;
    object-position: center;
    border-radius: 22px;
  }

  .humavelios-login-side {
    min-height: auto;
    padding: 24px 16px 36px;
  }

  .humavelios-login-card {
    padding: 28px;
  }
}
        }

        @media (max-width: 560px) {
          .humavelios-login-visual {
            min-height: 30vh;
            height: 30vh;
          }

          .humavelios-login-card {
            padding: 24px 20px;
            border-radius: 20px;
          }

          .humavelios-login-logo-wrap {
            width: 60px;
            height: 60px;
            border-radius: 16px;
          }
        }
      
        .humavelios-login-links {
          display: flex;
          align-items: center;
          justify-content: center;
          gap: 10px;
          margin-top: 14px;
          font-size: 0.85rem;
          color: #64748b;
        }

        .humavelios-link-btn {
          background: none;
          border: none;
          padding: 0;
          color: #2563eb;
          font-size: 0.85rem;
          font-weight: 500;
          cursor: pointer;
          transition: color 0.15s ease;
        }

        .humavelios-link-btn:hover {
          color: #1d4ed8;
          text-decoration: underline;
        }

        .humavelios-recovery-tabs {
          display: grid;
          grid-template-columns: repeat(2, minmax(0, 1fr));
          gap: 6px;
          padding: 5px;
          margin-bottom: 16px;
          background: #f1f5f9;
          border: 1px solid #e2e8f0;
          border-radius: 12px;
        }

        .humavelios-recovery-tab {
          appearance: none;
          border: 1px solid transparent;
          background: transparent;
          color: #475569;
          font-size: 0.8rem;
          font-weight: 600;
          padding: 8px 10px;
          border-radius: 8px;
          cursor: pointer;
          text-align: center;
          transition: all 0.15s ease;
        }

        .humavelios-recovery-tab:hover {
          color: #0f172a;
          background: rgba(255, 255, 255, 0.65);
        }

        .humavelios-recovery-tab.is-active {
          background: #ffffff;
          color: #2563eb;
          border-color: #dbeafe;
          box-shadow: 0 1px 2px rgba(15, 23, 42, 0.06);
        }

        .humavelios-recovery-status {
          margin-bottom: 16px;
          padding: 12px 14px;
          background: #eff6ff;
          border: 1px solid #bfdbfe;
          border-radius: 12px;
          color: #1e3a8a;
          font-size: 0.85rem;
        }

        .humavelios-recovery-status-text {
          margin: 0;
          line-height: 1.45;
        }

        .humavelios-recovery-token-box {
          margin-top: 10px;
          padding: 10px;
          background: #ffffff;
          border: 1px solid #dbeafe;
          border-radius: 8px;
          display: flex;
          flex-direction: column;
          gap: 6px;
        }

        .humavelios-recovery-token-label {
          font-size: 0.72rem;
          font-weight: 700;
          text-transform: uppercase;
          letter-spacing: 0.04em;
          color: #64748b;
        }

        .humavelios-recovery-token-code {
          font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
          font-size: 0.8rem;
          color: #0f172a;
          word-break: break-all;
          background: #f8fafc;
          padding: 6px 8px;
          border-radius: 6px;
          border: 1px solid #e2e8f0;
        }

        .humavelios-recovery-inline-cta {
          align-self: flex-start;
          margin-top: 2px;
          background: #2563eb;
          color: #ffffff;
          border: none;
          border-radius: 7px;
          padding: 6px 11px;
          font-size: 0.78rem;
          font-weight: 600;
          cursor: pointer;
          transition: background 0.15s ease;
        }

        .humavelios-recovery-inline-cta:hover {
          background: #1d4ed8;
        }
      
        .humavelios-login-form button[type="submit"] {
          background: #2563eb;
          color: #ffffff;
          border: none;
          border-radius: 10px;
          padding: 11px 16px;
          font-size: 0.92rem;
          font-weight: 600;
          cursor: pointer;
          transition: background 0.15s ease, opacity 0.15s ease;
        }

        .humavelios-login-form button[type="submit"]:hover:not(:disabled) {
          background: #1d4ed8;
        }

        .humavelios-login-form button[type="submit"]:disabled {
          opacity: 0.65;
          cursor: not-allowed;
        }
      `}</style>
    </>
  );
}


