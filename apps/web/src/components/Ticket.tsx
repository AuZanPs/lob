/**
 * The printed match ticket on thermal paper. With `print`, the paper feeds
 * down out of the slot part by part, ink and paper travelling together like a
 * real receipt printer. Under reduced motion it is simply there.
 */
import { motion, useReducedMotion } from 'motion/react';
import type { ReactNode } from 'react';
import { LobMark } from './icons';

export type TicketLine = { title: string; sub?: string; value?: string; tag?: string; strongTag?: boolean };

const PRINT_DURATION = 1.6;
const PRINT_STEPS = 8;

/** Eight short eased beats: a faint stepper rhythm without a stop-start jolt. */
function feed(progress: number) {
  if (progress <= 0) return 0;
  if (progress >= 1) return 1;
  const scaled = progress * PRINT_STEPS;
  const stepIndex = Math.min(PRINT_STEPS - 1, Math.floor(scaled));
  const stepFrac = scaled - stepIndex;
  const last = stepIndex === PRINT_STEPS - 1;
  const t = Math.min(1, stepFrac / (last ? 1 : 0.88));
  const eased = last ? 1 - Math.pow(1 - t, 3) : 0.5 - Math.cos(Math.PI * t) / 2;
  return (stepIndex + eased) / PRINT_STEPS;
}

export function Ticket({
  caption,
  title,
  meta,
  head = ['No', 'Item', 'Rp'],
  lines,
  totals,
  note,
  stamp,
  thanks = 'See you on court.',
  foot = 'Lob · Booked direct with the club',
  print = false,
  inView = false,
  className,
  children,
}: {
  caption: string;
  title: string;
  meta: string[];
  head?: [string, string, string];
  lines: TicketLine[];
  totals: [string, string][];
  note?: string;
  stamp?: string;
  thanks?: string;
  foot?: string;
  /** Feed the paper out when it mounts (or scrolls into view with `inView`). */
  print?: boolean;
  inView?: boolean;
  className?: string;
  children?: ReactNode;
}) {
  const reduce = useReducedMotion();
  const animate = print && !reduce;
  const motionProps = animate
    ? inView
      ? {
          initial: { y: '-100%' },
          whileInView: { y: '0%' },
          viewport: { once: true, amount: 0.35 },
        }
      : { initial: { y: '-100%' }, animate: { y: '0%' } }
    : {};
  const lastTotal = totals.length - 1;

  return (
    <div className={`ticket-wrap ${className ?? ''}`}>
      <div className="ticket-feed">
        <motion.figure
          className="ticket"
          style={animate ? { willChange: 'transform' } : undefined}
          transition={{ duration: PRINT_DURATION, ease: feed }}
          {...motionProps}
        >
          <figcaption className="sr-only">{caption}</figcaption>
          <p className="ticket__brand">
            <LobMark size={26} />
            Lob
          </p>
          <p className="ticket__title">{title}</p>
          {meta.map((line, i) => (
            <p key={`${i}-${line}`} className="ticket__meta">
              {line}
            </p>
          ))}
          <hr className="ticket__rule" />
          <p className="ticket__head" aria-hidden="true">
            <span>{head[0]}</span>
            <span>{head[1]}</span>
            <span>{head[2]}</span>
          </p>
          <hr className="ticket__rule" />
          <ol className="ticket__lines">
            {lines.map((line, i) => (
              <li key={`${i}-${line.title}`}>
                <span className="ticket__qty">{String(i + 1).padStart(2, '0')}</span>
                <span className="ticket__item">
                  <span className="ticket__name">{line.title}</span>
                  {line.sub ? <span className="ticket__sub"> · {line.sub}</span> : null}
                </span>
                <span className="ticket__value">
                  <span>{line.value ?? ''}</span>
                  {line.tag ? (
                    <span className="ticket__tag" data-strong={line.strongTag ? 'true' : undefined}>
                      {line.tag}
                    </span>
                  ) : null}
                </span>
              </li>
            ))}
          </ol>
          <hr className="ticket__rule" />
          <dl className="ticket__totals">
            {totals.map(([label, value], i) => (
              <div key={label} className={i === lastTotal ? 'ticket__grand' : undefined}>
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
          {note ? <p className="ticket__note">{note}</p> : null}
          {stamp ? <span className="ticket__stamp">{stamp}</span> : null}
          {children}
          <hr className="ticket__rule" />
          <p className="ticket__thanks">{thanks}</p>
          <span className="ticket__barcode" aria-hidden="true" />
          <p className="ticket__foot">{foot}</p>
        </motion.figure>
      </div>
    </div>
  );
}
