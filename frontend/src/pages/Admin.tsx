import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Activity, Coins, RefreshCw, BadgeCheck, Check, X, AlertTriangle } from 'lucide-react';
import { api, errMsg } from '../lib/api';
import type { AdminSenderId, SenderSync, UpstreamStatus } from '../lib/types';
import { ago, int } from '../lib/format';
import { Button, Empty, ErrorBox, PageHeader, Skeleton, StatusBadge, TableSkeleton, cx } from '../components/ui';
import { useToast } from '../components/Toast';

const ROUTE_LABEL = { smpp: 'SMPP link', http: 'HTTP API', log: 'Log only (no real SMS)' } as const;
const LINK = {
  ok: { l: 'Connected', c: 'bg-ok/10 text-ok' },
  down: { l: 'Down', c: 'bg-bad/10 text-bad' },
  unknown: { l: 'No report yet', c: 'bg-ink/5 text-ink-500' },
} as const;

/** Bermi staff only. The upstream SMS route, its balance and sender-name sync. */
export default function Admin() {
  const qc = useQueryClient();
  const toast = useToast();
  const st = useQuery({ queryKey: ['admin-upstream'], queryFn: () => api.get<UpstreamStatus>('/admin/upstream'), refetchInterval: 30_000 });
  const pending = useQuery({ queryKey: ['admin-senders', 'pending'], queryFn: () => api.get<AdminSenderId[]>('/admin/sender-ids', { status: 'pending', per_page: 100 }) });

  const sync = useMutation({
    mutationFn: () => api.post<SenderSync>('/admin/upstream/sync-senders'),
    onSuccess: (r) => {
      if (r.ok) toast.success(`Synced. ${r.updated} updated, ${r.registered} re-sent.`); else toast.error(`Sync failed: ${r.error ?? 'unknown error'}`);
      ['admin-upstream', 'admin-senders', 'sender-ids'].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
    },
    onError: (e) => toast.error(errMsg(e)),
  });
  const decide = useMutation({
    mutationFn: ({ id, action }: { id: string; action: 'approve' | 'reject' }) => api.post(`/admin/sender-ids/${id}/${action}`),
    onSuccess: () => ['admin-upstream', 'admin-senders'].forEach((k) => qc.invalidateQueries({ queryKey: [k] })),
    onError: (e) => toast.error(errMsg(e)),
  });

  const d = st.data;
  const link = d ? LINK[d.upstream] ?? LINK.unknown : null;
  const last = d?.sender_sync;

  return (
    <div className="animate-rise">
      <PageHeader title="Admin" subtitle="SMS route, upstream balance and sender-name approvals." />
      {st.isError ? <ErrorBox error={st.error} onRetry={() => st.refetch()} /> : (
        <div className="grid md:grid-cols-3 gap-4">
          <div className="panel p-5">
            <div className="flex items-center gap-2 text-ink-500 text-sm"><Activity className="h-4 w-4" />SMS route</div>
            {!d ? <Skeleton className="h-8 w-40 mt-2" /> : <>
              <div className="mt-2 text-xl font-bold">{ROUTE_LABEL[d.route] ?? d.route}</div>
              <span className={cx('chip mt-2', link!.c)} data-testid="link-status">{link!.l}</span>
              <p className="mt-2 text-[13px] text-ink-500">Default sender: <b className="font-mono">{d.default_sender_id}</b>{d.api_configured ? '' : ' · API key not set'}</p>
            </>}
          </div>
          <div className="panel p-5">
            <div className="flex items-center gap-2 text-ink-500 text-sm"><Coins className="h-4 w-4" />Upstream balance</div>
            {!d ? <Skeleton className="h-8 w-32 mt-2" /> : d.balance.available ? (
              <div className="mt-2 text-[28px] font-black tabular-nums" data-testid="upstream-balance">{int(d.balance.credits)} <span className="text-base font-semibold text-ink-500">credits</span></div>
            ) : (
              <>
                <div className="mt-2 text-xl font-bold text-ink-500" data-testid="upstream-balance">Pending</div>
                <p className="mt-1 text-[13px] text-ink-500">The balance check is not connected yet. Check the supplier portal for now.</p>
              </>
            )}
          </div>
          <div className="panel p-5">
            <div className="flex items-center gap-2 text-ink-500 text-sm"><BadgeCheck className="h-4 w-4" />Sender-name sync</div>
            {!d ? <Skeleton className="h-8 w-32 mt-2" /> : <>
              <div className="mt-2 text-[15px]">
                {last ? <>Last run <b>{ago(last.at)}</b>{last.ok ? <span className="text-ok"> · OK</span> : <span className="text-bad"> · failed</span>}</> : 'Never run'}
              </div>
              {last && !last.ok && last.error && <p className="mt-1 text-[13px] text-bad break-words">{last.error}</p>}
              <p className="mt-1 text-[13px] text-ink-500">Runs every 10 minutes. {int(d.sender_counts.pending ?? 0)} waiting · {int(d.sender_counts.approved ?? 0)} approved · {int(d.sender_counts.rejected ?? 0)} rejected</p>
            </>}
            <Button size="sm" className="mt-3" loading={sync.isPending} icon={<RefreshCw className="h-4 w-4" />} onClick={() => sync.mutate()}>Sync now</Button>
          </div>
        </div>
      )}

      {!!d?.sender_errors?.length && (
        <section className="panel mt-6 overflow-hidden">
          <div className="px-5 py-4 border-b border-line font-bold flex items-center gap-2"><AlertTriangle className="h-4 w-4 text-amber-700" />Sender names that need a look</div>
          <ul className="divide-y divide-line">
            {d.sender_errors.map((e) => (
              <li key={e.id} className="px-5 py-3 text-[14px]"><b className="font-mono">{e.name}</b> · {e.account_name}<div className="text-ink-500 break-words">{e.sync_error}</div></li>
            ))}
          </ul>
        </section>
      )}

      <section className="panel mt-6 overflow-hidden">
        <div className="px-5 py-4 border-b border-line font-bold">Sender names waiting</div>
        {pending.isLoading ? <TableSkeleton rows={2} /> : pending.isError ? <ErrorBox error={pending.error} onRetry={() => pending.refetch()} /> : !(pending.data || []).length ? (
          <Empty icon={<BadgeCheck className="h-6 w-6" />} title="Nothing waiting" body="New requests appear here and are checked against the networks on every sync." />
        ) : (
          <ul className="divide-y divide-line">
            {(pending.data || []).map((s) => (
              <li key={s.id} className="flex flex-wrap sm:flex-nowrap items-center gap-3 px-5 py-3.5">
                <div className="flex-1 min-w-0">
                  <div className="font-bold font-mono">{s.name} <span className="font-sans font-normal text-ink-500">· {s.account_name}</span></div>
                  <div className="text-[13px] text-ink-500 truncate">{s.purpose || 'No purpose given'}</div>
                  {s.sync_error && <div className="text-[13px] text-bad break-words">{s.sync_error}</div>}
                </div>
                <StatusBadge status={s.status} label={s.upstream_status ? `Upstream: ${s.upstream_status}` : 'Not sent yet'} />
                <Button size="sm" variant="outline" icon={<Check className="h-4 w-4" />} onClick={() => decide.mutate({ id: s.id, action: 'approve' })}>Approve</Button>
                <Button size="sm" variant="ghost" icon={<X className="h-4 w-4" />} onClick={() => decide.mutate({ id: s.id, action: 'reject' })}>Reject</Button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
