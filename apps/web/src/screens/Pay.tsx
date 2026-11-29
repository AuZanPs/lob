import { formatIdr, type MockPayment, type PaymentStatusDto } from '@lob/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router';
import { Badge, Button, ButtonLink, Spinner } from '../components/Button';
import { AlertIcon, CheckCircleIcon, InfoIcon } from '../components/icons';
import { ErrorState, PageSkeleton } from '../components/States';
import { api, errorMessage } from '../lib/api';
import { qk } from '../lib/query';
import { Title } from '../components/Title';


/** Paths stay in the app; anything else is a full navigation. */
function useGo() {
  const navigate = useNavigate();
  return (to: string) => {
    if (to.startsWith('/') && !to.startsWith('//')) navigate(to, { replace: true });
    else window.location.assign(to);
  };
}

export function PayTest() {
  const { orderId = '' } = useParams();
  const go = useGo();
  const qc = useQueryClient();
  const payment = useQuery({
    queryKey: qk.mockPayment(orderId),
    queryFn: () => api<MockPayment>(`/api/payments/test/${encodeURIComponent(orderId)}`),
  });
  const decide = useMutation({
    mutationFn: (result: 'paid' | 'failed') =>
      api<MockPayment>(`/api/payments/test/${encodeURIComponent(orderId)}`, {
        method: 'POST',
        body: { result },
      }),
    onSuccess: async (p) => {
      qc.setQueryData(qk.mockPayment(orderId), p);
      await qc.invalidateQueries({ predicate: (q) => q.queryKey[0] !== 'payment' });
      go(p.returnTo);
    },
  });

  return (
    <div className="page page--form">
      <Title>Test payment · Lob</Title>
      {payment.isPending ? (
        <PageSkeleton rows={2} />
      ) : payment.isError ? (
        <ErrorState error={payment.error} onRetry={() => void payment.refetch()} />
      ) : (
        <div className="grid gap-5 pt-6">
          <div className="banner banner--warn" role="note">
            <InfoIcon />
            <span className="banner__body">
              <strong>Test mode, no money moves.</strong> The club has not connected Midtrans yet.
              Approve or fail this payment to see what happens next.
            </span>
          </div>
          <section className="pay-card" aria-labelledby="pay-title">
            <div className="flex items-center justify-between gap-3">
              <h1 id="pay-title" className="section-title">
                Payment
              </h1>
              <Badge tone={payment.data.status === 'paid' ? 'success' : payment.data.status === 'failed' ? 'error' : 'neutral'}>
                {payment.data.status === 'paid' ? 'Paid' : payment.data.status === 'failed' ? 'Failed' : 'Waiting'}
              </Badge>
            </div>
            <p className="pay-card__amount">{formatIdr(payment.data.amountIdr)}</p>
            <p className="muted">{payment.data.description}</p>
            <p className="text-sm text-muted tabular">Order {payment.data.orderId}</p>
            {decide.isError ? (
              <p className="form-error" role="alert">
                {errorMessage(decide.error)}
              </p>
            ) : null}
            {payment.data.status === 'pending' ? (
              <div className="grid gap-2 sm:grid-cols-2">
                <Button
                  variant="primary"
                  size="lg"
                  pending={decide.isPending && decide.variables === 'paid'}
                  disabled={decide.isPending}
                  onClick={() => decide.mutate('paid')}
                >
                  Approve payment
                </Button>
                <Button
                  variant="outline"
                  size="lg"
                  pending={decide.isPending && decide.variables === 'failed'}
                  disabled={decide.isPending}
                  onClick={() => decide.mutate('failed')}
                >
                  Fail payment
                </Button>
              </div>
            ) : (
              <Button variant="primary" size="lg" onClick={() => go(payment.data.returnTo)}>
                Continue
              </Button>
            )}
          </section>
        </div>
      )}
    </div>
  );
}

const POLL_MS = 1500;
const POLL_LIMIT_MS = 30_000;

export function PayReturn() {
  const [params] = useSearchParams();
  const orderId = params.get('order_id') ?? '';
  const go = useGo();
  const qc = useQueryClient();
  const started = useRef(Date.now());
  const [timedOut, setTimedOut] = useState(false);

  const status = useQuery({
    queryKey: qk.paymentStatus(orderId),
    queryFn: () => api<PaymentStatusDto>(`/api/payments/status/${encodeURIComponent(orderId)}`),
    enabled: Boolean(orderId),
    refetchInterval: (q) => {
      if (q.state.data && q.state.data.status !== 'pending') return false;
      if (Date.now() - started.current > POLL_LIMIT_MS) return false;
      return POLL_MS;
    },
  });

  const s = status.data?.status;
  const returnTo = status.data?.returnTo;

  useEffect(() => {
    const id = window.setTimeout(() => setTimedOut(true), POLL_LIMIT_MS);
    return () => window.clearTimeout(id);
  }, []);

  // Still pending after the polling window: carry on to the booking, which
  // updates itself once the payment lands.
  useEffect(() => {
    if (!timedOut || !returnTo || s === 'paid' || s === 'failed') return;
    const id = window.setTimeout(() => go(returnTo), 4000);
    return () => window.clearTimeout(id);
  }, [timedOut, returnTo, s]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!returnTo || (s !== 'paid' && s !== 'failed')) return;
    void qc.invalidateQueries({ predicate: (q) => q.queryKey[0] !== 'payment' });
    const id = window.setTimeout(() => go(returnTo), s === 'paid' ? 1200 : 2400);
    return () => window.clearTimeout(id);
    // A one-shot redirect once the status settles; `go` is recreated each render.
  }, [s, returnTo]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!orderId) {
    return (
      <div className="page page--form">
        <ErrorState title="No payment to check" error={new Error('This link is missing its order number.')} />
        <ButtonLink to="/me" variant="primary">
          Go to my games
        </ButtonLink>
      </div>
    );
  }

  return (
    <div className="page page--form">
      <Title>Payment · Lob</Title>
      <section className="pay-card mt-6" aria-live="polite" aria-busy={!s || s === 'pending'}>
        {status.isError ? (
          <ErrorState error={status.error} onRetry={() => void status.refetch()} retrying={status.isFetching} />
        ) : s === 'paid' ? (
          <>
            <CheckCircleIcon size={36} className="text-success" />
            <h1 className="section-title">Payment received</h1>
            <p className="muted">Taking you back to your booking.</p>
          </>
        ) : s === 'failed' ? (
          <>
            <AlertIcon size={36} className="text-error" />
            <h1 className="section-title">The payment did not go through</h1>
            <p className="muted">Nothing was charged. You can try again from your booking.</p>
            {returnTo ? (
              <Button variant="primary" onClick={() => go(returnTo)}>
                Back to booking
              </Button>
            ) : null}
          </>
        ) : timedOut ? (
          <>
            <InfoIcon size={36} />
            <h1 className="section-title">Still waiting for the bank</h1>
            <p className="muted">
              Some payments take a few minutes to confirm. Taking you back now; your booking updates by
              itself once the payment lands.
            </p>
            {returnTo ? (
              <Button variant="primary" onClick={() => go(returnTo)}>
                Continue
              </Button>
            ) : null}
          </>
        ) : (
          <>
            <Spinner size={32} label="Checking payment" />
            <h1 className="section-title">Checking your payment</h1>
            <p className="muted">This usually takes a few seconds.</p>
          </>
        )}
      </section>
    </div>
  );
}
