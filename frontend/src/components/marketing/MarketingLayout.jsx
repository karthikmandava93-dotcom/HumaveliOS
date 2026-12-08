import { Outlet } from 'react-router-dom';
import { Navbar } from './Navbar';
import { Footer } from './Footer';

export function MarketingLayout() {
  return (
    <div className="marketing-shell">
      <a href="#main-content" className="skip-link">
        Skip to content
      </a>
      <Navbar />
      <main id="main-content" className="marketing-main">
        <Outlet />
      </main>
      <Footer />
    </div>
  );
}
