import { formatIdr, type RefundRow } from '@lob/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Badge, Button } from '../../components/Button';
import { ConfirmDialog } from '../../components/Dialog';
import { InfoIcon, RefundIcon } from '../../components/icons';
import { EmptyState, ErrorState, Skeleton } from '../../components/States';
import { Title } from '../../components/Title';
import { useToast } from '../../components/Toast';
import { api, errorMessage, isApiError } from '../../lib/api';
import { stampDate } from '../../lib/format';
import { qk } from '../../lib/query';
import { adminPath, useAdmin } from './AdminLayout';

const REASON: Record<RefundRow['reason'], string> = {
  cancelled: 'Game cancelled',
  seat_lost: 'Seat went to someone else',
  duplicate: 'Paid twice',
};

type Filter = 'due' | 'refunded';

export function Refunds() {
  const { clubId, club } = useAdmin();
  const qc = useQueryClient();
  const toast = useToast();
  const [filter, setFilter] = useState<Filter>('due');
  const [confirm, setConfirm] = useState<RefundRow | null>(null);
  const key = [...qk.admin.all(clubId), 'refunds'] as const;

  const refunds = useQuery({
    queryKey: key,
    queryFn: () => api<RefundRow[]>(adminPath(clubId, '/refunds')),
  });

  const mark = useMutation({
    mutationFn: (orderId: string) =>
      api<RefundRow>(adminPath(clubId, `/refunds/${encodeURIComponent(orderId)}/mark-refunded`), {
        method: 'POST',
      }),
    onSuccess: (row) => {
      qc.setQueryData<RefundRow[]>(key, (list) => list?.map((r) => (r.orderId === row.orderId ? row : r)));
      void qc.invalidateQueries({ queryKey: [...qk.admin.all(clubId), 'overview'] });
      setConfirm(null);
      toast.show(`Marked ${formatIdr(row.amountIdr)} as refunded.`);
    },
    onError: (err) => {
      if (isApiError(err, 'not_due')) {
        void qc.invalidateQueries({ queryKey: key });
        setConfirm(null);
        toast.show('That refund was already marked as sent.', 'info');
      }
    },
  });

  // An older server has no refunds endpoint yet: say so plainly.
  const missing = refunds.isError && isApiError(refunds.error) && refunds.error.status === 404;
  const rows = refunds.data ?? [];
  const due = rows.filter((r) => r.status === 'due');
  const done = rows.filter((r) => r.status === 'refunded');
  const list = filter === 'due' ? due : done;
  const dueTotal = due.reduce((sum, r) => sum + r.amountIdr, 0);

  return (
    <div className="grid gap-8">
      <Title>{`Refunds · ${club.name}`}</Title>
      <div className="admin-head">
        <div>
          <h1 className="page-title">Refunds</h1>
          <p className="page-sub">
            Payments your club owes back to players. Send each one from your Midtrans dashboard, then mark it
            refunded here.
          </p>
        </div>
      </div>

      {refunds.isPending ? (
        <div className="grid gap-4" role="status" aria-label="Loading refunds">
          <Skeleton className="h-11 w-64" />
          <Skeleton className="h-[220px] w-full" />
        </div>
      ) : missing ? (
        <EmptyState boxed icon={<InfoIcon />}>
          Refund tracking is not switched on for this club yet. Paid seats on cancelled games will show here
          once it is.
        </EmptyState>
      ) : refunds.isError ? (
        <ErrorState error={refunds.error} onRetry={() => void refunds.refetch()} retrying={refunds.isFetching} />
      ) : (
        <section className="admin-section" aria-labelledby="refunds-list">
          <h2 id="refunds-list" className="sr-only">
            {filter === 'due' ? 'Refunds to send' : 'Refunds sent'}
          </h2>
          <div className="admin-section__head">
            <div className="segmented" role="group" aria-label="Show">
              <button
                type="button"
                className="segmented__item"
                aria-pressed={filter === 'due'}
                onClick={() => setFilter('due')}
              >
                To send <span className="tabular">{due.length}</span>
              </button>
              <button
                type="button"
                className="segmented__item"
                aria-pressed={filter === 'refunded'}
                onClick={() => setFilter('refunded')}
              >
                Sent <span className="tabular">{done.length}</span>
              </button>
            </div>
            {filter === 'due' && due.length ? (
              <p className="text-sm text-muted">
                Still to send: <strong className="tabular text-ink">{formatIdr(dueTotal)}</strong>
              </p>
            ) : null}
          </div>

          {list.length === 0 ? (
            <EmptyState boxed icon={<RefundIcon />}>
              {filter === 'due'
                ? 'Nothing to refund. When a paid game is cancelled, its seats appear here.'
                : 'No refunds marked as sent yet.'}
            </EmptyState>
          ) : (
            <div className="card table-wrap">
              <table className="table table--stack">
                <thead>
                  <tr>
                    <th scope="col">Player</th>
                    <th scope="col">For</th>
                    <th scope="col">Paid</th>
                    <th scope="col" className="num">
                      Amount
                    </th>
                    <th scope="col">{filter === 'due' ? 'Status' : 'Sent'}</th>
                    <th scope="col">
                      <span className="sr-only">Action</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {list.map((r) => (
                    <tr key={r.orderId}>
                      <td className="table__lead">
                        <span className="font-semibold">{r.playerName ?? 'Player'}</span>
                        {r.playerEmail ? <span className="table__sub">{r.playerEmail}</span> : null}
                      </td>
                      <td data-label="For">
                        <span className="grid">
                          <span>{r.description}</span>
                          <span className="table__sub">
                            {REASON[r.reason] ?? 'Refund'} · <span className="tabular">Order {r.orderId}</span>
                          </span>
                        </span>
                      </td>
                      <td data-label="Paid" className="tabular whitespace-nowrap">
                        {r.paidAt ? stampDate(r.paidAt, club.utcOffsetMin) : '–'}
                      </td>
                      <td data-label="Amount" className="num font-semibold">
                        {formatIdr(r.amountIdr)}
                      </td>
                      <td data-label={filter === 'due' ? 'Status' : 'Sent'}>
                        {r.status === 'due' ? (
                          <Badge tone="warn">To send</Badge>
                        ) : (
                          <span className="tabular whitespace-nowrap">
                            {r.refundedAt ? stampDate(r.refundedAt, club.utcOffsetMin) : 'Sent'}
                          </span>
                        )}
                      </td>
                      <td className="end">
                        {r.status === 'due' ? (
                          <Button size="sm" variant="outline" onClick={() => setConfirm(r)}>
                            Mark refunded
                          </Button>
                        ) : null}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <p className="banner">
            <InfoIcon />
            <span className="banner__body">
              Lob never moves money. In the Midtrans dashboard, open Transactions, find the order id and
              choose Refund. Marking it here only records that you did.
            </span>
          </p>
        </section>
      )}

      <ConfirmDialog
        open={Boolean(confirm)}
        onClose={() => {
          setConfirm(null);
          mark.reset();
        }}
        onConfirm={() => confirm && mark.mutate(confirm.orderId)}
        title="Mark this refund as sent?"
        description={
          confirm
            ? `${formatIdr(confirm.amountIdr)} to ${confirm.playerName ?? 'the player'}. Do this only after you have refunded order ${confirm.orderId} in Midtrans.`
            : undefined
        }
        confirmLabel="Mark refunded"
        cancelLabel="Not yet"
        danger={false}
        pending={mark.isPending}
        error={mark.isError && !isApiError(mark.error, 'not_due') ? errorMessage(mark.error) : null}
      />
    </div>
  );
}
