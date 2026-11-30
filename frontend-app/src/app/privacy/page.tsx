import Link from "next/link";
import "../landing.css";

export const metadata = { title: "Privacy Policy — HumaveliOS" };

export default function PrivacyPage() {
  return (
    <div className="mkt-page">
      <main className="mkt-wrap" style={{ padding: "56px 0", maxWidth: "780px" }}>
        <Link href="/" style={{ color: "#6ee7b7", textDecoration: "none", fontSize: "14px" }}>
          ← Back to HumaveliOS
        </Link>
        <h1 style={{ marginTop: "18px" }}>Privacy Policy</h1>
        <p style={{ color: "#94a3b8" }}>Effective Date: November 2026</p>
        <p>
          HumaveliOS processes employee, candidate, and workspace administrator records solely on behalf of customer organizations to provide people operations, onboarding, and workforce analytics services.
        </p>
        <h2>Data We Process</h2>
        <p style={{ color: "#94a3b8" }}>
          Account credentials (stored as cryptographic hashes), employee directory details, recruitment pipeline records, performance goals, and administrative audit logs.
        </p>
        <h2>Access &amp; Security</h2>
        <p style={{ color: "#94a3b8" }}>
          Access is restricted by role-based permissions (Admin, HR, Manager, Employee) and transmitted over encrypted HTTPS connections. Contact contact.lagout@gmail.com for data export or deletion inquiries.
        </p>
      </main>
    </div>
  );
}
