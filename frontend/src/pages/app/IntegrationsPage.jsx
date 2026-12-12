import { useEffect, useState } from 'react';
import { Activity, CheckCircle2, Mail, MessageCircle, Plug, RefreshCw, Upload } from 'lucide-react';
import { PageHeader, StatusBadge } from '../../components/workspace/WorkspaceUI';
import { apiRequest } from '../../lib/api';

export function IntegrationsPage() {
  const [health, setHealth] = useState(null);
  const [checking, setChecking] = useState(true);

  const checkHealth = async () => {
    setChecking(true);
    try {
      const res = await apiRequest('/health/ready', { auth: false });
      setHealth(res);
    } catch {
      setHealth({ status: 'unavailable', database: 'error' });
    } finally {
      setChecking(false);
    }
  };

  useEffect(() => {
    checkHealth();
  }, []);

  const cards = [
    {
      id: 'api',
      title: 'FastAPI & PostgreSQL Core',
      desc: 'Primary REST API service and relational persistence layer.',
      icon: Activity,
      status: health?.status === 'ready' ? 'Connected' : checking ? 'Checking...' : 'Unavailable',
      tone: health?.status === 'ready' ? 'success' : checking ? 'info' : 'danger',
      detail: health?.database ? `Database status: ${health.database}` : 'Live readiness endpoint /health/ready',
    },
    {
      id: 'ats-csv',
      title: 'ATS Bulk CSV Importer',
      desc: 'Validated candidate ingestion pipeline supporting up to 500 records per batch.',
      icon: Upload,
      status: 'Active',
      tone: 'success',
      detail: 'Available inside Recruitment & ATS',
    },
    {
      id: 'smtp',
      title: 'SMTP Mail Dispatch',
      desc: 'Automated password-reset tokens and demo request notifications via configured SMTP.',
      icon: Mail,
      status: 'Configured via Env',
      tone: 'info',
      detail: 'Controlled by SMTP_HOST / SMTP_PORT / SMTP_USER backend settings',
    },
    {
      id: 'whatsapp',
      title: 'WhatsApp Sales & Support',
      desc: 'Direct WhatsApp contact launcher (+91 95058 84612) across public and workspace portals.',
      icon: MessageCircle,
      status: 'Active',
      tone: 'success',
      detail: 'Corner contact panel + Demo Request direct link',
    },
  ];

  return (
    <>
      <PageHeader
        title="Integrations"
        count={cards.length}
        subtitle="Connected operational services, API readiness and external communication channels."
        actions={
          <button type="button" className="btn btn-secondary btn-sm" onClick={checkHealth} disabled={checking}>
            <RefreshCw size={13} />
            <span>Test Readiness</span>
          </button>
        }
      />

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '1rem' }}>
        {cards.map((c) => {
          const Icon = c.icon;
          return (
            <div key={c.id} className="surface-card" style={{ padding: '1.25rem 1.35rem', display: 'grid', gap: '0.8rem' }}>
              <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '0.75rem' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                  <span className="ws-icon-btn" aria-hidden="true">
                    <Icon size={15} color="var(--brand-primary)" />
                  </span>
                  <h2 style={{ fontSize: '0.98rem', fontWeight: 600 }}>{c.title}</h2>
                </div>
                <StatusBadge label={c.status} tone={c.tone} />
              </div>
              <p style={{ fontSize: '0.84rem', color: 'var(--text-secondary)', lineHeight: 1.55 }}>{c.desc}</p>
              <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                <CheckCircle2 size={12} color="var(--signal-amber)" />
                <span>{c.detail}</span>
              </div>
            </div>
          );
        })}
      </div>

      <div className="surface-card" style={{ padding: '1.2rem 1.35rem', display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
        <Plug size={16} color="var(--brand-primary)" />
        <span style={{ fontSize: '0.84rem', color: 'var(--text-secondary)' }}>
          All integration endpoints respect role-based authorization and audit logging policies configured on the FastAPI backend.
        </span>
      </div>
    </>
  );
}
