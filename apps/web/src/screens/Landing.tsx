import { PLANS, TRIAL_DAYS, formatIdr, formatIdrShort, minutesLabel, splitShares } from '@lob/shared';
import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router';
import { ButtonLink } from '../components/Button';
import {
  ArrowRightIcon,
  CalendarIcon,
  CardIcon,
  GroupIcon,
  QrIcon,
  TagIcon,
  WhatsappIcon,
} from '../components/icons';
import { PeriodToggle, PlanCards, type Months } from '../components/PlanCards';
import { Ticket } from '../components/Ticket';
import { Title } from '../components/Title';

const COURT_HOUR = 350_000;
const MARKET_COMMISSION_PCT = 10;
const MARKET_PLAYER_FEE = 10_000;

/* The hero's day grid: static, made up, and labelled as an example. */
const GRID_START = 17 * 60;
const GRID_ROWS = 8; // 17:00 to 21:00 in half hours
const GRID_COURTS = ['Court 1', 'Court 2', 'Court 3'];
type MockBlock = {
  court: number;
  start: number;
  length: number;
  kind: 'online' | 'match' | 'walkin';
  title: string;
  sub: string;
};
const GRID_BLOCKS: MockBlock[] = [
  { court: 0, start: 0, length: 3, kind: 'online', title: 'Rizky H.', sub: '4 of 4 paid' },
  { court: 0, start: 4, length: 3, kind: 'online', title: 'Dewi S.', sub: '3 of 4 paid' },
  { court: 1, start: 1, length: 3, kind: 'match', title: 'Open match', sub: '3.0 to 4.0 · 2 seats' },
  { court: 1, start: 6, length: 2, kind: 'walkin', title: 'Walk-in', sub: 'Paid at the desk' },
  { court: 2, start: 2, length: 2, kind: 'online', title: 'Andre P.', sub: '2 of 2 paid' },
];

function CourtGridMock() {
  const taken = new Set<string>();
  for (const b of GRID_BLOCKS) for (let r = b.start; r < b.start + b.length; r++) taken.add(`${b.court}:${r}`);
  return (
    <figure className="mock" aria-label="Example of a club's day on Lob: three courts from 17:00 to 21:00">
      <figcaption className="mock__bar">
        <span className="mock__title">Saturday · 3 courts</span>
        <span className="mock__tag">Example</span>
      </figcaption>
      <div
        className="mock__grid"
        style={{ gridTemplateRows: `28px repeat(${GRID_ROWS}, 32px)` }}
        aria-hidden="true"
      >
        <span className="mock__corner" />
        {GRID_COURTS.map((c, i) => (
          <span key={c} className="mock__court" style={{ gridColumn: i + 2, gridRow: 1 }}>
            {c}
          </span>
        ))}
        {Array.from({ length: GRID_ROWS }, (_, r) => (
          <span key={`t${r}`} className="mock__time" style={{ gridColumn: 1, gridRow: r + 2 }}>
            {r % 2 === 0 ? minutesLabel(GRID_START + r * 30) : ''}
          </span>
        ))}
        {GRID_COURTS.flatMap((_, c) =>
          Array.from({ length: GRID_ROWS }, (_, r) =>
            taken.has(`${c}:${r}`) ? null : (
              <span key={`f${c}-${r}`} className="mock__free" style={{ gridColumn: c + 2, gridRow: r + 2 }}>
                {r % 2 === 0 ? formatIdrShort(r >= 4 ? 400_000 : 300_000) : null}
              </span>
            ),
          ),
        )}
        {GRID_BLOCKS.map((b) => (
          <span
            key={`${b.court}-${b.start}`}
            className={`mock__block mock__block--${b.kind}`}
            style={{ gridColumn: b.court + 2, gridRow: `${b.start + 2} / span ${b.length}` }}
          >
            <strong>{b.title}</strong>
            <span>{b.sub}</span>
          </span>
        ))}
      </div>
    </figure>
  );
}

const FACTS = [
  { title: 'No commission', body: 'A flat monthly plan. Every rupiah of the court price is yours.' },
  { title: 'Paid by the seat', body: 'Four players, four QRIS or e-wallet payments. Nobody fronts the court.' },
  { title: 'Straight to your account', body: 'Players pay into your own Midtrans account, not through Lob.' },
];

const FEATURES = [
  {
    Icon: QrIcon,
    title: 'Split pay per seat',
    body: 'Each player pays their own share by QRIS, GoPay, OVO, ShopeePay or bank transfer. Nobody chases the group chat for money.',
  },
  {
    Icon: GroupIcon,
    title: 'Open matches by level',
    body: 'Empty seats become open matches that players at the right level can join, so quiet hours fill instead of getting discounted.',
  },
  {
    Icon: TagIcon,
    title: 'Peak and off-peak pricing',
    body: 'Prices by the half hour, the weekday and the court. A 90-minute game that runs into peak pays peak only for that part.',
  },
  {
    Icon: CardIcon,
    title: 'Memberships with member rates',
    body: 'Sell monthly memberships that take a percentage off every booking and open the calendar further ahead.',
  },
  {
    Icon: CalendarIcon,
    title: 'Walk-ins and court blocks',
    body: 'Add a walk-in paid at the desk, or block a court for coaching or maintenance, from the same day sheet your players book into.',
  },
  {
    Icon: WhatsappIcon,
    title: 'Links made for WhatsApp',
    body: 'Every booking, invite and open match has a link that reads well in a WhatsApp group. Your players already live there.',
  },
];

const FAQ = [
  {
    q: 'Do players need an app?',
    a: 'No. The booking page works in any browser on any phone. Players sign up with an email and pay with the methods they already use.',
  },
  {
    q: 'Who holds the money?',
    a: 'You do. Payments go through your own Midtrans account and settle to your bank on Midtrans’ schedule. Lob never sits between you and your players’ money.',
  },
  {
    q: 'What about AYO or Playtomic?',
    a: 'Keep your listings there if they bring you new players. Send your regulars to your own Lob page, so they stop paying service fees and you stop paying commission on players who already know you.',
  },
  {
    q: 'Can I take walk-ins?',
    a: 'Yes. Add a walk-in or block a court from the day sheet, mark cash paid at the desk, and the slot leaves your booking page at once.',
  },
  {
    q: 'Do you support pickleball?',
    a: 'Yes. Courts can be padel or pickleball, and mixed venues get a sport filter on their booking page.',
  },
  {
    q: 'What happens after the trial?',
    a: `Your ${TRIAL_DAYS}-day trial needs no card. Pick a plan before it ends to keep taking bookings; your page and your data stay either way.`,
  },
];

function useHashScroll() {
  const { hash } = useLocation();
  useEffect(() => {
    if (!hash) return;
    const el = document.getElementById(hash.slice(1));
    if (el) el.scrollIntoView({ block: 'start' });
  }, [hash]);
}

export function Landing() {
  useHashScroll();
  const [months, setMonths] = useState<Months>(1);

  const commission = Math.round((COURT_HOUR * MARKET_COMMISSION_PCT) / 100);
  const lobSplit = splitShares(COURT_HOUR, 4);
  const lobEach = lobSplit[1] ?? 0;
  const lobHost = lobSplit[0] ?? 0;
  const heroSplit = splitShares(400_000 * 1.5, 4);
  const heroEach = heroSplit[1] ?? 0;
  const heroHost = heroSplit[0] ?? 0;
  const extraHourMonthly = Math.round((100_000 * 52) / 12);

  return (
    <div className="landing">
      <Title>Lob · Your courts, booked full</Title>

      <section className="landing-hero" aria-labelledby="hero-title">
        <div className="landing-wrap landing-hero__grid">
          <div className="landing-hero__copy">
            <p className="eyebrow">For padel and pickleball clubs in Indonesia</p>
            <h1 id="hero-title" className="landing-hero__title">
              Your courts, <span className="hl">booked full.</span>
            </h1>
            <p className="landing-hero__lede">
              Your club’s own booking page. Players split the court four ways by QRIS, fill open matches at
              their level, and the money lands in your own Midtrans account. No commission.
            </p>
            <div className="landing-hero__ctas">
              <ButtonLink to="/start" variant="lob" shape="pill" size="xl">
                Start your {TRIAL_DAYS}-day trial
              </ButtonLink>
              <ButtonLink to="/c/demo-padel" variant="outline" shape="pill" size="xl">
                See a club page
                <ArrowRightIcon />
              </ButtonLink>
            </div>
            <p className="landing-hero__fine">
              No card needed. From {formatIdr(PLANS.starter.priceIdr)} a month after the trial.
            </p>
          </div>
          <div className="landing-hero__visual">
            <CourtGridMock />
            <div className="landing-hero__ticket">
              <Ticket
                caption="Example match ticket for a 90-minute game split between four players"
                title="Match ticket · Example"
                meta={['Sat · 19:00–20:30', 'Court 1 · Padel · Peak']}
                head={['No', 'Seat', 'Rp']}
                lines={[
                  { title: 'Dewi (host)', value: formatIdr(heroHost), tag: 'Paid', strongTag: true },
                  { title: 'Bima', value: formatIdr(heroEach), tag: 'Paid', strongTag: true },
                  { title: 'Sari', value: formatIdr(heroEach), tag: 'Paid', strongTag: true },
                  { title: 'Open seat', value: formatIdr(heroEach), tag: 'Open' },
                ]}
                totals={[
                  ['Total', formatIdr(600_000)],
                  ['Club keeps', formatIdr(600_000)],
                ]}
                stamp="Confirmed"
                foot="Lob · Booked direct with the club"
                print
              />
            </div>
          </div>
        </div>
      </section>

      <section className="landing-facts" aria-label="What changes with Lob">
        <ul className="landing-wrap facts">
          {FACTS.map((f) => (
            <li key={f.title} className="fact">
              <strong className="fact__title">{f.title}</strong>
              <span className="fact__body">{f.body}</span>
            </li>
          ))}
        </ul>
      </section>

      <section className="landing-section landing-compare" aria-labelledby="compare-title">
        <div className="landing-wrap">
          <div className="landing-head">
            <p className="eyebrow">Example</p>
            <h2 id="compare-title" className="landing-title">
              Same court, two receipts.
            </h2>
            <p className="landing-lede">
              One court hour at {formatIdr(COURT_HOUR)}, booked by the same four regulars. On a marketplace
              you pay commission on players who already know you. On your own page you keep the full price.
            </p>
          </div>
          <div className="compare">
            <div className="compare__col">
              <p className="compare__label">Through a marketplace</p>
              <Ticket
                caption="Example receipt for a court hour booked through a marketplace"
                title="Court booking · Example"
                meta={['Sat · 19:00–20:00', 'Court 2 · Padel']}
                lines={[
                  { title: 'Court 2', sub: '60 min', value: formatIdr(COURT_HOUR) },
                  { title: 'Player service fee', sub: 'paid by players', value: formatIdr(MARKET_PLAYER_FEE) },
                  {
                    title: `Platform commission ${MARKET_COMMISSION_PCT}%`,
                    sub: 'taken from the club',
                    value: `−${formatIdr(commission)}`,
                  },
                ]}
                totals={[
                  ['Players pay', formatIdr(COURT_HOUR + MARKET_PLAYER_FEE)],
                  ['Club keeps', formatIdr(COURT_HOUR - commission)],
                ]}
                note="Listed next to every other venue nearby"
                thanks="Example figures."
                foot="Commission and fees vary by platform"
                print
                inView
              />
            </div>
            <div className="compare__col">
              <p className="compare__label">
                Through your own Lob page <span className="compare__mark">You keep it all</span>
              </p>
              <Ticket
                caption="Example receipt for the same court hour booked on the club's own Lob page"
                title="Court booking · Example"
                meta={['Sat · 19:00–20:00', 'Court 2 · Padel']}
                lines={[
                  { title: 'Court 2', sub: '60 min', value: formatIdr(COURT_HOUR) },
                  { title: 'Player service fee', value: formatIdr(0) },
                  { title: 'Commission', value: formatIdr(0) },
                  {
                    title: 'Split 4 ways by QRIS',
                    sub: `${formatIdr(lobHost)} + 3 × ${formatIdr(lobEach)}`,
                  },
                ]}
                totals={[
                  ['Players pay', formatIdr(COURT_HOUR)],
                  ['Club keeps', formatIdr(COURT_HOUR)],
                ]}
                note="Listed next to nobody: it is your page"
                thanks="Example figures."
                foot={`Lob · Flat plan from ${formatIdr(PLANS.starter.priceIdr)} a month`}
                print
                inView
              />
            </div>
          </div>
        </div>
      </section>

      <section className="landing-section" aria-labelledby="features-title" id="features">
        <div className="landing-wrap">
          <div className="landing-head">
            <h2 id="features-title" className="landing-title">
              Everything the front desk does, on one page.
            </h2>
          </div>
          <div className="features">
            {FEATURES.map(({ Icon, title, body }) => (
              <article key={title} className="feature">
                <span className="feature__icon">
                  <Icon size={22} />
                </span>
                <h3 className="feature__title">{title}</h3>
                <p className="feature__body">{body}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="landing-section landing-players" id="players" aria-labelledby="players-title">
        <div className="landing-wrap landing-players__grid">
          <div className="grid content-start gap-4">
            <p className="eyebrow">For players</p>
            <h2 id="players-title" className="landing-title">
              Book in the browser. Pay only your seat.
            </h2>
            <p className="landing-lede">Players never install anything. They open the club’s link, from Instagram or a group chat.</p>
          </div>
          <ul className="players-list">
            <li>
              <strong>No app to install.</strong> Open your club’s link, pick a time and pay your share by
              QRIS or e-wallet.
            </li>
            <li>
              <strong>Games at your level.</strong> Set your level once and join the open matches the club
              lists for it.
            </li>
            <li>
              <strong>Friends join from WhatsApp.</strong> Send the invite link to the group; each friend
              takes a seat and pays for it.
            </li>
            <li>
              <strong>A ticket for every game.</strong> Who is in, who has paid, and the court, in one place.
            </li>
          </ul>
        </div>
      </section>

      <section className="landing-section" aria-labelledby="how-title">
        <div className="landing-wrap">
          <div className="landing-head">
            <h2 id="how-title" className="landing-title">
              Live in an afternoon.
            </h2>
          </div>
          <ol className="steps">
            <li className="step">
              <span className="step__n">1</span>
              <h3 className="step__title">Set up your club</h3>
              <p className="step__body">
                Add your courts, opening hours and prices. Peak hours and member rates can come later.
              </p>
            </li>
            <li className="step">
              <span className="step__n">2</span>
              <h3 className="step__title">Connect Midtrans</h3>
              <p className="step__body">
                Paste your Midtrans keys so players pay straight into your account. Until then, test mode
                lets you try every flow.
              </p>
            </li>
            <li className="step">
              <span className="step__n">3</span>
              <h3 className="step__title">Share your link</h3>
              <p className="step__body">
                Put the page in your Instagram bio and your WhatsApp groups. Bookings land on your day sheet
                as they are paid.
              </p>
            </li>
          </ol>
        </div>
      </section>

      <section className="landing-section landing-pricing" id="pricing" aria-labelledby="pricing-title">
        <div className="landing-wrap">
          <div className="landing-head landing-head--row">
            <div className="grid gap-4">
              <h2 id="pricing-title" className="landing-title">
                One flat price. No commission.
              </h2>
              <p className="landing-lede">
                Every plan starts with a {TRIAL_DAYS}-day trial, no card needed. Pay monthly, or for 12 months
                and get 2 months free.
              </p>
            </div>
            <PeriodToggle months={months} onChange={setMonths} />
          </div>
          <PlanCards
            months={months}
            featured="club"
            action={(id) => (
              <ButtonLink to="/start" variant={id === 'club' ? 'primary' : 'outline'} shape="pill" size="lg" block>
                Start free trial
              </ButtonLink>
            )}
          />
          <div className="landing-pricing__foot">
            <p className="landing-example">
              <span className="landing-example__tag">Example</span>
              One extra off-peak hour sold each week at {formatIdr(100_000)} brings in about{' '}
              {formatIdr(extraHourMonthly)} a month, more than Starter costs.
            </p>
            <Link to="/pricing" className="text-link inline-flex min-h-11 items-center gap-1">
              Compare every feature
              <ArrowRightIcon size={18} />
            </Link>
          </div>
        </div>
      </section>

      <section className="landing-section" id="faq" aria-labelledby="faq-title">
        <div className="landing-wrap landing-faq">
          <h2 id="faq-title" className="landing-title">
            Questions clubs ask
          </h2>
          <Faq items={FAQ} />
        </div>
      </section>

      <section className="landing-close" aria-labelledby="close-title">
        <div className="landing-wrap landing-close__inner">
          <p className="landing-close__quote quote">Your regulars already know the way to your club.</p>
          <h2 id="close-title" className="landing-title">
            Give them a page that is yours.
          </h2>
          <ButtonLink to="/start" variant="primary" shape="pill" size="xl">
            Start your {TRIAL_DAYS}-day trial
          </ButtonLink>
        </div>
      </section>
    </div>
  );
}

export function Faq({ items }: { items: { q: string; a: string }[] }) {
  return (
    <div className="faq">
      {items.map((item) => (
        <details key={item.q} className="faq__item">
          <summary className="faq__q">{item.q}</summary>
          <p className="faq__a">{item.a}</p>
        </details>
      ))}
    </div>
  );
}
