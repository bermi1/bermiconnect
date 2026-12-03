import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { BadgeCheck, Plus, Trash2, RefreshCw, Clock, CheckCircle2, XCircle } from 'lucide-react';
import { api, errMsg } from '../lib/api';
import { useSenderIds } from '../lib/hooks';
import type { SenderId } from '../lib/types';
import { Button, ErrorBox, Field, Input, Modal, PageHeader, StatusBadge, TableSkeleton, Textarea, cx } from '../components/ui';
import { useToast } from '../components/Toast';
import { ago, dateOnly } from '../lib/format';

export default function SenderIds() {
  const s = useSenderIds();
  const [open, setOpen] = useState(false);
  const [del, setDel] = useState<SenderId | null>(null);
  const qc = useQueryClient();
  const toast = useToast();
  const remove = useMutation({
    mutationFn: (id: string) => api.del(`/sender-ids/${id}`),
    onSuccess: () => { toast.success('Sender name removed.'); setDel(null); qc.invalidateQueries({ queryKey: ['sender-ids'] }); },
    onError: (e) => toast.error(errMsg(e)),
  });

  return (
    <div className="animate-rise">
      <PageHeader title="Sender names" subtitle="The name people see instead of a phone number, like MLIMANISEC."
        actions={<>
          <Button variant="outline" icon={<RefreshCw className={cx('h-4 w-4', s.isFetching && 'animate-spin')} />} onClick={() => s.refetch()}>Check status</Button>
          <Button icon={<Plus className="h-4 w-4" />} onClick={() => setOpen(true)}>Request a name</Button>
        </>} />
      <div className="panel overflow-hidden">
        {s.isLoading ? <TableSkeleton rows={3} /> : s.isError ? <ErrorBox error={s.error} onRetry={() => s.refetch()} /> : (
          <ul className="divide-y divide-line">
            <li className="flex items-center gap-4 px-5 py-4">
              <div className="h-10 w-10 rounded-xl bg-brand text-white grid place-items-center font-bold">B</div>
              <div className="flex-1 min-w-0"><div className="font-bold font-mono tracking-wide">BERMI</div><div className="text-[13px] text-ink-500">Default — always available</div></div>
              <StatusBadge status="approved" label="Ready to use" />
            </li>
            {(s.data || []).map((x) => (
              <li key={x.id} className="flex flex-wrap sm:flex-nowrap items-center gap-x-4 gap-y-2 px-5 py-4" data-testid="sender-row">
                <div className="h-10 w-10 rounded-xl bg-brand-50 text-brand-700 grid place-items-center font-bold">{x.name[0]}</div>
                <div className="flex-1 min-w-0">
                  <div className="font-bold font-mono tracking-wide">{x.name}</div>
                  <div className="text-[13px] text-ink-500 truncate">{x.purpose || 'No purpose given'} · requested {dateOnly(x.created_at)}</div>
                  <div className="text-[13px] mt-0.5">{STATUS_LINE[x.status]}{x.status === 'pending' && x.synced_at ? <span className="text-ink-400"> · checked {ago(x.synced_at)}</span> : null}</div>
                </div>
                <StatusBadge status={x.status} label={x.status === 'pending' ? 'In review' : undefined} />
                <button onClick={() => setDel(x)} className="h-9 w-9 grid place-items-center rounded-lg hover:bg-bad/10 text-ink-400 hover:text-bad" aria-label="Remove"><Trash2 className="h-4 w-4" /></button>
              </li>
            ))}
          </ul>
        )}
      </div>
      <div className="mt-6 rounded-2xl bg-amber-50 border border-amber/30 p-5 text-[15px] text-ink-700 flex gap-3">
        <BadgeCheck className="h-5 w-5 text-amber-700 shrink-0 mt-0.5" />
        <div>
          <p className="font-semibold">How it works</p>
          <ol className="mt-2 grid sm:grid-cols-3 gap-3">
            <li className="flex gap-2"><Clock className="h-4 w-4 mt-0.5 text-amber-700 shrink-0" />You request a name and tell us what you will send.</li>
            <li className="flex gap-2"><BadgeCheck className="h-4 w-4 mt-0.5 text-amber-700 shrink-0" />The mobile networks review it, usually in 1 to 2 working days.</li>
            <li className="flex gap-2"><CheckCircle2 className="h-4 w-4 mt-0.5 text-ok shrink-0" />Once approved, pick it under "From" when you send.</li>
          </ol>
          <p className="mt-3">Until then, your messages go out as <b>BERMI</b>.</p>
        </div>
      </div>
      {open && <RequestModal onClose={() => setOpen(false)} />}
      <Modal open={!!del} onClose={() => setDel(null)} title="Remove sender name?"
        footer={<><Button variant="ghost" onClick={() => setDel(null)}>Keep</Button><Button variant="danger" loading={remove.isPending} onClick={() => del && remove.mutate(del.id)}>Remove</Button></>}>
        <p className="text-ink-500">You won’t be able to send as {del?.name} anymore.</p>
      </Modal>
    </div>
  );
}

const STATUS_LINE: Record<string, JSX.Element> = {
  pending: <span className="text-amber-700 inline-flex items-center gap-1"><Clock className="h-3.5 w-3.5" />Being reviewed by the networks</span>,
  approved: <span className="text-ok inline-flex items-center gap-1"><CheckCircle2 className="h-3.5 w-3.5" />Approved. Ready to use.</span>,
  rejected: <span className="text-bad inline-flex items-center gap-1"><XCircle className="h-3.5 w-3.5" />Not approved. Try a name closer to your organisation's name.</span>,
};

function RequestModal({ onClose }: { onClose: () => void }) {
  const [name, setName] = useState('');
  const [purpose, setPurpose] = useState('');
  const [sample, setSample] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const qc = useQueryClient();
  const toast = useToast();
  const valid = /^[A-Za-z0-9 .\-&]{3,11}$/.test(name.trim()) && /[A-Za-z]/.test(name);
  const save = useMutation({
    mutationFn: () => {
      if (!valid) throw new Error('Use 3 to 11 letters or numbers (space . - & allowed), with at least one letter.');
      if (!purpose.trim()) throw new Error('Tell us what you will send with this name.');
      return api.post('/sender-ids', { name: name.trim().toUpperCase(), purpose: purpose.trim(), ...(sample.trim() ? { sample_message: sample.trim() } : {}) });
    },
    onSuccess: () => { toast.success('Request sent. We will tell you here when the networks approve it.'); qc.invalidateQueries({ queryKey: ['sender-ids'] }); onClose(); },
    onError: (e) => setErr(errMsg(e)),
  });
  return (
    <Modal open onClose={onClose} title="Request a sender name"
      footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button loading={save.isPending} onClick={() => save.mutate()}>Send request</Button></>}>
      <div className="space-y-4">
        <Field label="Name" hint={`${name.length}/11 · letters and numbers`}><Input aria-label="Sender name" value={name} maxLength={11} onChange={(e) => setName(e.target.value.toUpperCase())} placeholder="MLIMANISEC" className="font-mono tracking-wider" /></Field>
        <Field label="What will you send?"><Textarea rows={3} value={purpose} onChange={(e) => setPurpose(e.target.value)} placeholder="Fee reminders and announcements to parents of Mlimani Secondary School" aria-label="What will you send" /></Field>
        <Field label="Example message (optional)" hint="Networks approve faster when they see a real example."><Textarea rows={2} value={sample} maxLength={480} onChange={(e) => setSample(e.target.value)} placeholder="Habari mzazi, ada ya muhula wa 3 inadaiwa kabla ya Ijumaa. Asante." aria-label="Example message" /></Field>
        {err && <p className="err">{err}</p>}
      </div>
    </Modal>
  );
}
