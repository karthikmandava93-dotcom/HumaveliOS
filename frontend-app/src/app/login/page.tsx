"use client";

import { FormEvent, useEffect, useState } from "react";
import { useRouter } from "next/navigation";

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
      router.replace("/");
    }
  }, [router]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");

    if (!email.trim() || !password) {
      setError("Email and password are required.");
      return;
    }

    setLoading(true);

    try {
      const response = await fetch(`${API_URL}/auth/login`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({
          email: email.trim(),
          password,
        }),
      });

      const data = await response.json().catch(() => null);

      if (!response.ok) {
        throw new Error(
          data && typeof data === "object" && "detail" in data
            ? String(data.detail)
            : "Unable to sign in."
        );
      }

      localStorage.setItem(AUTH_TOKEN_KEY, data.access_token);
      localStorage.setItem(AUTH_USER_KEY, JSON.stringify(data.user));
      router.replace("/");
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
      setRecoveryMessage(data.message || "Reset token generated.");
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
            alt="HumaveliOS — People. Work. Intelligence."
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

            

      <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", marginBottom: "14px" }}>
        <button type="button" onClick={() => { setMode("login"); setError(""); setRecoveryMessage(""); }}>
          Sign In
        </button>
        <button type="button" onClick={() => { setMode("forgot-password"); setError(""); setRecoveryMessage(""); }}>
          Forgot Password
        </button>
        <button type="button" onClick={() => { setMode("reset-password"); setError(""); setRecoveryMessage(""); }}>
          Reset Password
        </button>
        <button type="button" onClick={() => { setMode("forgot-username"); setError(""); setRecoveryMessage(""); }}>
          Forgot Username
        </button>
      </div>

      {recoveryMessage && (
        <div role="status" style={{ marginBottom: "12px", padding: "10px", borderRadius: "8px" }}>
          <div>{recoveryMessage}</div>
          {issuedToken && (
            <div style={{ marginTop: "6px", wordBreak: "break-all" }}>
              <strong>Reset Token:</strong> <code>{issuedToken}</code>
            </div>
          )}
          {foundUsername && (
            <div style={{ marginTop: "6px" }}>
              <strong>Sign-in Username (Email):</strong> <code>{foundUsername}</code>
            </div>
          )}
        </div>
      )}

      {mode === "login" && (
        <form className="humavelios-login-form" onSubmit={handleSubmit}>
          <label>
            <span>Email</span>
            <input
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="admin@yourcompany.com"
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
      `}</style>
    </>
  );
}
