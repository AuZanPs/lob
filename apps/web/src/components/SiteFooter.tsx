import { Link } from 'react-router';
import { Wordmark } from './Brand';

export function SiteFooter({ slim = false }: { slim?: boolean }) {
  const year = new Date().getFullYear();
  if (slim) {
    return (
      <footer className="site-footer site-footer--slim">
        <div className="site-footer__inner">
          <Link to="/" className="site-footer__by">
            Booking page by <Wordmark size={16} />
          </Link>
        </div>
      </footer>
    );
  }
  return (
    <footer className="site-footer">
      <div className="site-footer__inner">
        <div className="site-footer__row">
          <Wordmark size={20} />
          <nav className="site-footer__nav" aria-label="Footer">
            <Link className="site-footer__link" to="/#pricing">
              Pricing
            </Link>
            <Link className="site-footer__link" to="/#players">
              For players
            </Link>
            <Link className="site-footer__link" to="/#faq">
              Questions
            </Link>
            <Link className="site-footer__link" to="/sign-in">
              Sign in
            </Link>
            <Link className="site-footer__link" to="/start">
              Start free trial
            </Link>
          </nav>
        </div>
        <p className="site-footer__note">
          © {year} Lob. Booking pages for padel and pickleball clubs in Indonesia. Prices in rupiah.
        </p>
      </div>
    </footer>
  );
}
