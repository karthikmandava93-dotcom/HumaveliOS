import { useEffect, useRef, useState } from 'react';
import { ArrowUpRight, X } from 'lucide-react';
import { buildWhatsAppUrl } from '../../lib/whatsapp';

const CONTACT_TOPICS = [
  {
    id: 'demo',
    label: 'Request a Demo',
    message: 'Hi HumaveliOS team, I would like to request a product demo.',
  },
  {
    id: 'services',
    label: 'Services & Solutions',
    message: 'Hi HumaveliOS team, I would like to learn more about your services and solutions.',
  },
  {
    id: 'pricing',
    label: 'Product & Pricing',
    message: 'Hi HumaveliOS team, I have a question about HumaveliOS product features and pricing.',
  },
  {
    id: 'support',
    label: 'Technical Support',
    message: 'Hi HumaveliOS team, I need technical support with my workspace.',
  },
  {
    id: 'general',
    label: 'General Enquiries',
    message: 'Hi HumaveliOS team, I have a general enquiry.',
  },
];

function WhatsAppIcon({ size = 22 }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.75.46 3.45 1.32 4.95L2.05 22l5.25-1.38c1.45.79 3.08 1.21 4.74 1.21 5.46 0 9.91-4.45 9.91-9.91C21.95 6.45 17.5 2 12.04 2Zm5.76 14.08c-.24.68-1.42 1.3-1.97 1.38-.52.08-1.18.11-1.9-.12-.44-.14-1-.33-1.72-.64-3.03-1.31-5.01-4.37-5.16-4.57-.15-.2-1.23-1.64-1.23-3.13 0-1.49.78-2.22 1.06-2.52.28-.3.6-.38.8-.38.2 0 .4 0 .58.01.19.01.44-.07.68.52.24.6.83 2.04.9 2.19.08.15.13.33.03.53-.1.2-.15.33-.3.5-.15.18-.32.39-.45.52-.15.15-.31.32-.13.62.18.3.78 1.29 1.68 2.09 1.15 1.03 2.13 1.35 2.43 1.5.3.15.48.13.65-.08.18-.2.75-.87.95-1.17.2-.3.4-.25.68-.15.28.1 1.75.83 2.05.98.3.15.5.23.58.35.07.13.07.73-.17 1.41Z"
        fill="currentColor"
      />
    </svg>
  );
}

export function WhatsAppContactWidget() {
  const [open, setOpen] = useState(false);
  const containerRef = useRef(null);

  useEffect(() => {
    if (!open) return;

    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        setOpen(false);
      }
    };

    const handleClickOutside = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setOpen(false);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [open]);

  return (
    <div ref={containerRef} className="wa-widget">
      {open && (
        <div
          className="wa-panel"
          role="dialog"
          aria-label="WhatsApp Sales & Support"
        >
          <div className="wa-panel-header">
            <div>
              <div className="wa-panel-brand">HumaveliOS</div>
              <div className="wa-panel-sub">Sales &amp; Support</div>
            </div>
            <button
              type="button"
              className="wa-panel-close"
              onClick={() => setOpen(false)}
              aria-label="Close WhatsApp contact panel"
            >
              <X size={16} />
            </button>
          </div>

          <div className="wa-panel-body">
            <div className="wa-panel-greeting">Hi there! 👋</div>
            <p className="wa-panel-prompt">How can we help you today?</p>

            <div className="wa-topic-list">
              {CONTACT_TOPICS.map((topic) => (
                <a
                  key={topic.id}
                  href={buildWhatsAppUrl(topic.message)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="wa-topic-link"
                  onClick={() => setOpen(false)}
                >
                  <span>{topic.label}</span>
                  <ArrowUpRight size={15} aria-hidden="true" className="wa-topic-arrow" />
                </a>
              ))}
            </div>

            <div className="wa-panel-footer">
              Connect directly through WhatsApp.
            </div>
          </div>
        </div>
      )}

      <button
        type="button"
        className="wa-launcher"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-label={open ? 'Close WhatsApp contact options' : 'Contact HumaveliOS on WhatsApp'}
        title="Chat on WhatsApp (+91 95058 84612)"
      >
        {open ? <X size={20} aria-hidden="true" /> : <WhatsAppIcon size={23} />}
      </button>
    </div>
  );
}
