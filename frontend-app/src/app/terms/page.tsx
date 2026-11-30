import Link from "next/link";
import "../landing.css";

export const metadata = { title: "Terms of Service — HumaveliOS" };

export default function TermsPage() {
  return (
    <div className="mkt-page">
      <main className="mkt-wrap" style={{ padding: "56px 0", maxWidth: "780px" }}>
        <Link href="/" style={{ color: "#6ee7b7", textDecoration: "none", fontSize: "14px" }}>
          ← Back to HumaveliOS
        </Link>
        <h1 style={{ marginTop: "18px" }}>Terms of Service</h1>
        <p style={{ color: "#94a3b8" }}>Effective Date: November 2026</p>
        <p>
          By accessing HumaveliOS, you agree to use the platform only for authorized organizational HR and operational workflows in compliance with applicable employment and data-protection laws.
        </p>
        <h2>Customer Data Ownership</h2>
        <p style={{ color: "#94a3b8" }}>
          Customer organizations retain full ownership of all employee, candidate, and operational records entered into HumaveliOS.
        </p>
        <h2>Account Responsibilities</h2>
        <p style={{ color: "#94a3b8" }}>
          Workspace administrators are responsible for assigning appropriate user roles and safeguarding login credentials. Contact contact.lagout@gmail.com with questions.
        </p>
      </main>
    </div>
  );
}
