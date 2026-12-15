import { CalendarClock, LockKeyhole } from 'lucide-react';
import '../../styles/upcoming-capabilities.css';

// Roadmap previews only: no API requests, permissions, mutations or simulated results.
const roadmap = {
  '/app': [['Workforce planning','Scenario-based headcount and capacity planning.'],['Executive briefings','Scheduled leadership summaries across workforce modules.']],
  '/app/friction-radar': [['Predictive risk signals','Early-warning patterns with evidence and human review.'],['Intervention effectiveness','Longitudinal intervention outcome comparisons.']],
  '/app/action-centre': [['Workflow designer','Configurable approval sequences and human-reviewed automations.'],['Scheduled automation','Policy-based recurring operational workflows.']],
  '/app/employees': [['Skills intelligence','Skills inventory and workforce capability mapping.'],['Succession planning','Role readiness and internal mobility planning.'],['Organisation design','Reporting structure and workforce scenario visualisation.']],
  '/app/onboarding': [['Journey designer','Configurable onboarding templates by role and location.'],['Provisioning integrations','Coordinated account and equipment provisioning.'],['Onboarding effectiveness','Long-term cohort and readiness analysis.']],
  '/app/recruitment': [['Career site and application portal','Branded job listings and candidate self-service.'],['Interview scorecards','Structured panel feedback and evaluation rubrics.'],['Offer management','Approval-controlled offers and digital acceptance.'],['Talent pools','Consent-based candidate relationship management.']],
  '/app/goals': [['360-degree feedback','Structured peer, manager and self-review cycles.'],['Performance calibration','Controlled review calibration and moderation.'],['Development plans','Individual learning and career development journeys.']],
  '/app/hr-operations': [['Attendance & Leave','Leave policies, attendance records and approvals.'],['Compliance & Policies','Policy acknowledgement and compliance calendar.'],['POSH Compliance','Restricted, confidential compliance workflows.'],['Employee service automation','Configurable service workflows and knowledge base.']],
  '/app/analytics': [['Pulse & Surveys','Confidential employee feedback and engagement trends.'],['Custom report builder','Permission-aware workforce reports and exports.'],['Workforce forecasting','Scenario-based workforce projections.']],
  '/app/impact': [['Impact report scheduling','Recurring evidence-based executive reports.'],['Financial system integrations','Validated cost inputs and outcome attribution.']],
  '/app/admin': [['Enterprise identity','Single sign-on and managed identity provisioning.'],['Custom access policies','Fine-grained permission administration.'],['Integration management','Controlled external integration configuration.']],
};
export function UpcomingCapabilities({pathname,role}){
  // Staff-only product roadmap. Existing role and route authorization remain in AppShell.
  if(!['hr','admin'].includes(role))return null;
  const features=roadmap[pathname];
  if(!features)return null;
  return <section className="surface-card upcoming-capabilities" aria-label="Upcoming capabilities">
    <header className="upcoming-header"><div><div className="upcoming-kicker"><CalendarClock size={15} aria-hidden="true"/> PRODUCT ROADMAP</div><h2>Upcoming capabilities</h2><p>Planned enhancements for future releases. Your existing workspace remains available.</p></div></header>
    <div className="upcoming-grid">{features.map(([title,description])=><article className="upcoming-feature" key={title}><div className="upcoming-title"><h3>{title}</h3><span className="upcoming-status"><LockKeyhole size={12} aria-hidden="true"/> Coming Soon</span></div><p>{description}</p></article>)}</div>
  </section>;
}
