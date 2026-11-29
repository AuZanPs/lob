import type { ReactNode } from 'react';
import { Link, NavLink } from 'react-router';
import { Title } from '../components/Title';

const UPDATED = '29 November 2026';
const CONTACT = 'hello@lob.example';

function LegalPage({ title, lede, children }: { title: string; lede: string; children: ReactNode }) {
  return (
    <div className="page">
      <Title>{`${title} · Lob`}</Title>
      <div className="legal">
        <nav className="legal-nav" aria-label="Legal">
          <NavLink to="/terms">
            Terms
          </NavLink>
          <NavLink to="/privacy">Privacy</NavLink>
          <NavLink to="/refunds">Refunds</NavLink>
        </nav>
        <article className="prose">
          <header className="grid gap-2">
            <h1 className="page-title">{title}</h1>
            <p className="prose__meta">Last updated {UPDATED}</p>
          </header>
          <p className="page-sub">{lede}</p>
          {children}
          <h2>Questions</h2>
          <p>
            Questions: <a href={`mailto:${CONTACT}`}>{CONTACT}</a>
          </p>
        </article>
      </div>
    </div>
  );
}

export function TermsPage() {
  return (
    <LegalPage
      title="Terms of service"
      lede="These terms cover using Lob: as a player who books courts, and as a club that runs its booking page on Lob."
    >
      <h2>What Lob is</h2>
      <p>
        Lob is software that gives padel and pickleball clubs a booking page. Clubs list their courts, prices
        and open matches. Players book and pay the club. Lob is not a party to the booking between a player
        and a club, and does not run any court.
      </p>
      <h2>Your account</h2>
      <ul>
        <li>Give a real name and an email you can read. Keep your password to yourself.</li>
        <li>You are responsible for what happens under your account.</li>
        <li>One person per account. Clubs can add staff with their own accounts.</li>
      </ul>
      <h2>Booking as a player</h2>
      <ul>
        <li>
          A booking is between you and the club. The club sets its prices, its opening hours, how long an
          unpaid booking is held and how late you can cancel. You see these before you pay.
        </li>
        <li>
          When you split a court, each player pays their own seat. A held booking that the host does not pay
          for in time is released.
        </li>
        <li>Questions about a game, a court or a refund go to the club. Its contact details are on its page.</li>
      </ul>
      <h2>Running a club on Lob</h2>
      <ul>
        <li>
          You are responsible for your club’s page: the courts, prices, rules and anything you write on it,
          and for honouring the bookings it takes.
        </li>
        <li>
          Players pay you through your own Midtrans account. Your agreement with Midtrans, and its fees, are
          between you and Midtrans.
        </li>
        <li>
          You decide and send refunds to your players. Lob shows you which payments are owed back; see the{' '}
          <Link to="/refunds">refund policy</Link>.
        </li>
        <li>
          Lob’s own plans are paid in advance for the months you choose. When a plan ends, your page stays up
          but stops taking new bookings until you renew.
        </li>
      </ul>
      <h2>Fair use</h2>
      <p>
        Do not use Lob to break the law, to mislead players, to send spam, or to get into accounts or data
        that are not yours. Do not try to overload or take apart the service. We may suspend an account that
        does.
      </p>
      <h2>Availability</h2>
      <p>
        We work to keep Lob running and your data safe, but the service is provided as it is. We are not
        liable for losses from downtime, from a payment provider, or from a booking between a player and a
        club, as far as the law allows.
      </p>
      <h2>Changes</h2>
      <p>
        We may update these terms. If a change matters, we tell clubs in the admin and by email before it
        applies. The date at the top shows the latest version.
      </p>
      <h2>Law</h2>
      <p>These terms are governed by the laws of the Republic of Indonesia.</p>
    </LegalPage>
  );
}

export function PrivacyPage() {
  return (
    <LegalPage
      title="Privacy policy"
      lede="What Lob collects, why, who sees it, and what you can ask us to do with it."
    >
      <h2>What we collect</h2>
      <ul>
        <li>Your account: name, email, and a password stored only as a hash.</li>
        <li>What you add to your profile: phone number, playing level and main sport.</li>
        <li>Your bookings, seats, memberships and the payment status of each.</li>
        <li>For clubs: club details, courts, prices, staff, and Midtrans keys, stored encrypted.</li>
        <li>Basic technical data needed to run and protect the service, such as IP address for rate limits.</li>
      </ul>
      <p>
        We never see or store card numbers or e-wallet details. Payments are made on Midtrans’ pages.
      </p>
      <h2>Why we use it</h2>
      <ul>
        <li>To run bookings, payments, invites and open matches.</li>
        <li>To send account email, such as confirming your address or resetting your password.</li>
        <li>To keep Lob secure and stop abuse.</li>
      </ul>
      <p>We do not sell personal data, and we do not use it for advertising.</p>
      <h2>Who sees it</h2>
      <ul>
        <li>
          The club you book with sees your name, email, phone if you gave one, level, and what you booked and
          paid there.
        </li>
        <li>Players in the same game or open match see your name and level.</li>
        <li>
          Midtrans processes payments for each club, and Cloudflare hosts Lob. They handle data only to provide
          their service.
        </li>
      </ul>
      <h2>How long we keep it</h2>
      <p>
        While your account is open. Booking and payment records may be kept longer where a club needs them
        for its accounts or where the law requires.
      </p>
      <h2>Your choices</h2>
      <p>
        You can change your profile at any time. You can ask us for a copy of your data, to correct it, or to
        delete your account, by writing to the address below.
      </p>
      <h2>Cookies</h2>
      <p>
        Lob uses one essential cookie to keep you signed in, and stores your light or dark choice in your
        browser. No tracking or advertising cookies.
      </p>
    </LegalPage>
  );
}

export function RefundsPage() {
  return (
    <LegalPage
      title="Refund policy"
      lede="There are two kinds of payment on Lob, and each has its own refund rules."
    >
      <h2>Player payments: handled by each club</h2>
      <p>
        When you book a court, take a seat or buy a membership, you pay the club directly, through the club’s
        own Midtrans account. Lob never holds that money, so Lob cannot refund it.
      </p>
      <ul>
        <li>
          Each club sets its own cancellation window. It is shown on the club’s page and when you pay.
        </li>
        <li>
          If a game is cancelled, or a payment arrives after your seat went to someone else, the club sees the
          refund it owes you in its admin and sends it back from its Midtrans dashboard.
        </li>
        <li>
          How long the money takes to reach you depends on Midtrans and on how you paid. Ask the club if you
          have not received it.
        </li>
      </ul>
      <h2>Club subscriptions: paid to Lob</h2>
      <ul>
        <li>
          Plans are paid in advance for one or twelve months and do not renew by themselves. To stop, simply
          do not renew.
        </li>
        <li>A period that has started is not refunded, in full or in part.</li>
        <li>
          If you were charged twice, charged the wrong amount, or charged by mistake, write to us within 30
          days and we refund the difference to the method you paid with.
        </li>
        <li>
          If Lob is unavailable for a long stretch through our fault, we add the lost days to your plan.
        </li>
      </ul>
    </LegalPage>
  );
}
