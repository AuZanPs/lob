import { Link } from 'react-router';
import { Wordmark } from './Brand';

const COLUMNS = [
  {
    title: 'Product',
    links: [
      { to: '/pricing', label: 'Pricing' },
      { to: '/#players', label: 'For players' },
      { to: '/#faq', label: 'Questions' },
      { to: '/c/demo-padel', label: 'Example club page' },
    ],
  },
  {
    title: 'Account',
    links: [
      { to: '/start', label: 'Start free trial' },
      { to: '/sign-in', label: 'Sign in' },
      { to: '/me', label: 'My games' },
    ],
  },
  {
    title: 'Legal',
    links: [
      { to: '/terms', label: 'Terms' },
      { to: '/privacy', label: 'Privacy' },
      { to: '/refunds', label: 'Refunds' },
    ],
  },
] as const;

export function SiteFooter({ slim = false }: { slim?: boolean }) {
  const year = new Date().getFullYear();
  if (slim) {
    return (
      <footer className="site-footer site-footer--slim">
        <div className="site-footer__inner site-footer__row">
          <Link to="/" className="site-footer__by">
            Booking page by <Wordmark size={16} />
          </Link>
          <nav className="site-footer__nav" aria-label="Legal">
            <Link className="site-footer__link" to="/terms">
              Terms
            </Link>
            <Link className="site-footer__link" to="/privacy">
              Privacy
            </Link>
            <Link className="site-footer__link" to="/refunds">
              Refunds
            </Link>
          </nav>
        </div>
      </footer>
    );
  }
  return (
    <footer className="site-footer">
      <div className="site-footer__inner">
        <div className="site-footer__grid">
          <div className="site-footer__brand">
            <Wordmark size={22} />
            <p className="site-footer__tag">Booking pages for padel and pickleball clubs in Indonesia.</p>
          </div>
          {COLUMNS.map((col) => (
            <nav key={col.title} className="site-footer__col" aria-label={col.title}>
              <p className="site-footer__title">{col.title}</p>
              {col.links.map((l) => (
                <Link key={l.to} className="site-footer__link" to={l.to}>
                  {l.label}
                </Link>
              ))}
            </nav>
          ))}
        </div>
        <p className="site-footer__note">
          © {year} Lob. Prices in rupiah. Players pay each club directly through the club’s own Midtrans
          account.
        </p>
      </div>
    </footer>
  );
}
