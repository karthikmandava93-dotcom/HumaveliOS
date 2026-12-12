import { useState } from 'react';

const phone = '919505884612';

const options = [
  ['Request a Demo', 'I would like to schedule a product demo.'],
  ['Services & Solutions', 'I would like to explore your services.'],
  ['Product & Pricing', 'I would like to know about product pricing.'],
  ['Technical Support', 'I need technical assistance.'],
  ['General Enquiries', 'I would like to connect with your team.'],
];

export function WhatsAppContact() {
  const [open, setOpen] = useState(false);

  return (
    <div className="wa-contact">
      {open && (
        <section className="wa-panel">
          <header className="wa-header">
            <div>
              <strong>HumaveliOS</strong>
              <small>Sales & Support</small>
            </div>
            <button
              type="button"
              aria-label="Close contact menu"
              onClick={() => setOpen(false)}
            >×</button>
          </header>

          <div className="wa-body">
            <h3>Hi there!</h3>
            <p>How can we help you today?</p>

            {options.map(([label, message]) => (
              <a
                key={label}
                href={`https://wa.me/${phone}?text=${encodeURIComponent('Hi HumaveliOS! ' + message)}`}
                target="_blank"
                rel="noopener noreferrer"
              >
                {label} <span>↗</span>
              </a>
            ))}

            <small>Connect directly through WhatsApp.</small>
          </div>
        </section>
      )}

      <button
        type="button"
        className="wa-trigger"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <svg width="24" height="24" viewBox="0 0 24 24"
          fill="none" stroke="currentColor" strokeWidth="1.8"
          aria-hidden="true">
          <path d="M21 11.5a9 9 0 0 1-13.5 7.8L3 21l1.7-4.5A9 9 0 1 1 21 11.5Z"/>
          <path d="M8 7c-3 3 5 11 8 8l1-2-3-1-1 1-3-3 1-1-1-3Z"/>
        </svg>
        {open ? 'Close chat' : 'Chat with us'}
      </button>
    </div>
  );
}
