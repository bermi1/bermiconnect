import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Smartphone, CreditCard, CheckCircle2, XCircle, ChevronLeft, Receipt, ShieldCheck } from 'lucide-react';
import { api, errMsg } from '../lib/api';
import type { Packages, PayMethod, Payment, Quote } from '../lib/types';
import { useAuth } from '../lib/auth';
import { normalisePhone, PRICE_TZS } from '../lib/sms';
import { dateTime, int, num, tzs } from '../lib/format';
import { Button, ErrorBox, Field, Input, PageHeader, Skeleton, Spinner, StatusBadge, cx } from '../components/ui';

/** Same rule as the server: price by volume tier, wallet credited sms x base price, the difference is a bonus. */
function localQuote(sms: number, p: Packages): Quote {
  const tier = [...p.tiers].sort((a, b) => a.min_sms - b.min_sms).reverse().find((t) => sms >= t.min_sms) ?? { price_tzs: p.price_per_sms_tzs };
  const r2 = (n: number) => Math.round(n * 100) / 100;
  const amount = r2(sms * tier.price_tzs);
  const credit = r2(sms * p.price_per_sms_tzs);
  return { sms, price_per_sms_tzs: tier.price_tzs, amount_tzs: amount, credit_tzs: credit, bonus_tzs: r2(Math.max(0, credit - amount)) };
}

// Small colour mark per method (no third-party logos).
const METHOD_TINT: Record<string, string> = { mpesa: '#D7262E', airtel: '#E4002B', mixx: '#1B3C8C', halopesa: '#F26B21', tpesa: '#0A7F8C', card: '#0E0D2A' };
const METHOD_HINT: Record<string, string> = { mpesa: 'Vodacom', airtel: 'Airtel', mixx: 'Yas (Tigo Pesa)', halopesa: 'Halotel', tpesa: 'TTCL', card: 'Visa / Mastercard' };

type Step = 'choose' | 'waiting' | 'done' | 'failed';
const POLL_MS = 2000;
const GIVE_UP_MS = 3 * 60 * 1000;

export default function BuySms() {
  const pk = useQuery({ queryKey: ['packages'], queryFn: () => api.get<Packages>('/wallet/packages') });
  const history = useQuery({ queryKey: ['payments'], queryFn: () => api.get<Payment[]>('/wallet/payments') });
  const [payment, setPayment] = useState<Payment | null>(null);
  const [step, setStep] = useState<Step>('choose');

  const reset = () => { setPayment(null); setStep('choose'); };

  return (
    <div className="animate-rise max-w-4xl">
      <PageHeader title="Nunua SMS · Buy SMS" subtitle={`Pick a package and pay with mobile money or card. TZS ${pk.data?.price_per_sms_tzs ?? PRICE_TZS} per SMS.`} />
      {pk.isLoading ? <div className="grid gap-3"><Skeleton className="h-28" /><Skeleton className="h-40" /></div>
        : pk.isError ? <ErrorBox error={pk.error} onRetry={() => pk.refetch()} />
        : step === 'choose' ? <Checkout pk={pk.data!} onStarted={(p) => { setPayment(p); setStep(p.status === 'completed' ? 'done' : p.status === 'failed' ? 'failed' : 'waiting'); }} />
        : step === 'waiting' && payment ? <Waiting payment={payment} onDone={(p) => { setPayment(p); setStep(p.status === 'completed' ? 'done' : 'failed'); }} onCancel={reset} />
        : step === 'done' && payment ? <Done payment={payment} onAgain={reset} />
        : payment ? <Failed payment={payment} onAgain={reset} /> : null}

      <section className="panel overflow-hidden mt-8">
        <div className="px-5 py-4 border-b border-line flex items-center justify-between"><h2 className="font-bold text-lg">Recent purchases</h2><Link to="/app/wallet" className="text-sm font-semibold text-brand">Wallet</Link></div>
        {history.isLoading ? <div className="p-5"><Skeleton className="h-10" /></div> : !(history.data || []).length ? (
          <p className="px-5 py-6 text-ink-500 flex gap-2 items-center"><Receipt className="h-4 w-4" />No purchases yet.</p>
        ) : (
          <ul className="divide-y divide-line" data-testid="payments">
            {(history.data || []).slice(0, 8).map((p) => (
              <li key={p.id} className="flex items-center gap-3 px-5 py-3">
                <div className="flex-1 min-w-0">
                  <div className="font-semibold">{int(p.sms_count)} SMS · {tzs(p.amount_tzs)}</div>
                  <div className="text-[13px] text-ink-500 truncate">{methodLabel(pk.data?.methods, p.method)} · {dateTime(p.created_at)} · {p.reference}</div>
                </div>
                <StatusBadge status={p.status} label={p.status === 'pending' ? 'Waiting' : p.status === 'completed' ? 'Paid' : 'Not paid'} />
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

const methodLabel = (m: PayMethod[] | undefined, id: string) => m?.find((x) => x.id === id)?.label ?? id;

function Checkout({ pk, onStarted }: { pk: Packages; onStarted: (p: Payment) => void }) {
  const { account } = useAuth();
  const sizes = pk.packages.map((p) => p.sms);
  const [sms, setSms] = useState<number>(sizes[1] ?? sizes[0] ?? 2000);
  const [custom, setCustom] = useState(false);
  const [customText, setCustomText] = useState('');
  const [method, setMethod] = useState<PayMethod['id']>('mpesa');
  const [phone, setPhone] = useState(account?.phone ? account.phone.replace(/^\+255/, '0') : '');
  const [err, setErr] = useState<string | null>(null);
  const qc = useQueryClient();

  const count = custom ? Math.floor(Number(customText.replace(/[^\d]/g, '')) || 0) : sms;
  const q = useMemo(() => localQuote(count, pk), [count, pk]);
  const m = pk.methods.find((x) => x.id === method);
  const mobile = m?.kind === 'mobile';
  const tooFew = count < pk.min_sms;

  const buy = useMutation({
    mutationFn: () => {
      if (tooFew) throw new Error(`The smallest package is ${int(pk.min_sms)} SMS.`);
      const p = mobile ? normalisePhone(phone) : null;
      if (mobile && !p) throw new Error('Enter the mobile money number that will pay, like 0754 123 456.');
      return api.post<Payment>('/wallet/buy', { sms: count, method, ...(p ? { phone: p } : {}) });
    },
    onSuccess: (p) => {
      qc.invalidateQueries({ queryKey: ['payments'] });
      if (p.checkout_url && p.status === 'pending') { window.location.href = p.checkout_url; return; }
      onStarted(p);
    },
    onError: (e) => setErr(errMsg(e)),
  });

  return (
    <div className="grid lg:grid-cols-[1fr_300px] gap-5 items-start">
      <div className="space-y-5 min-w-0">
        <section className="panel p-5 sm:p-6">
          <h2 className="font-bold text-lg">1. How many SMS?</h2>
          <div className="mt-4 grid grid-cols-2 sm:grid-cols-4 gap-2.5" role="radiogroup" aria-label="Package">
            {pk.packages.map((p) => {
              const on = !custom && sms === p.sms;
              return (
                <button key={p.sms} type="button" role="radio" aria-checked={on} onClick={() => { setCustom(false); setSms(p.sms); setErr(null); }}
                  className={cx('press rounded-2xl border-2 p-3.5 text-left', on ? 'border-brand bg-brand-50' : 'border-line bg-white hover:border-brand/40')}>
                  <div className="text-[22px] font-black tabular-nums tracking-tight">{int(p.sms)}</div>
                  <div className="text-[13px] text-ink-500">SMS</div>
                  <div className="mt-2 font-semibold tabular-nums">{tzs(p.amount_tzs)}</div>
                  {p.bonus_tzs > 0 && <div className="text-[12px] text-ok font-semibold">+{tzs(p.bonus_tzs)} bonus</div>}
                </button>
              );
            })}
            <button type="button" role="radio" aria-checked={custom} onClick={() => { setCustom(true); setErr(null); }}
              className={cx('press rounded-2xl border-2 p-3.5 text-left', custom ? 'border-brand bg-brand-50' : 'border-line bg-white hover:border-brand/40')}>
              <div className="text-[22px] font-black tracking-tight">Other</div>
              <div className="text-[13px] text-ink-500">Any amount</div>
              <div className="mt-2 font-semibold">TZS {pk.price_per_sms_tzs} each</div>
            </button>
          </div>
          {custom && (
            <div className="mt-4 max-w-xs">
              <Field label="Number of SMS" hint={`At least ${int(pk.min_sms)}`}>
                <Input autoFocus inputMode="numeric" value={customText} onChange={(e) => setCustomText(e.target.value)} placeholder="e.g. 3,500" aria-label="Number of SMS" className="text-lg font-semibold tabular-nums" />
              </Field>
            </div>
          )}
        </section>

        <section className="panel p-5 sm:p-6">
          <h2 className="font-bold text-lg">2. Pay with</h2>
          <div className="mt-4 grid grid-cols-2 sm:grid-cols-3 gap-2.5" role="radiogroup" aria-label="Payment method">
            {pk.methods.map((x) => {
              const on = method === x.id;
              const Icon = x.kind === 'card' ? CreditCard : Smartphone;
              return (
                <button key={x.id} type="button" role="radio" aria-checked={on} onClick={() => { setMethod(x.id); setErr(null); }}
                  className={cx('press flex items-center gap-2.5 min-h-[56px] px-3 py-2 rounded-xl border-2 text-left', on ? 'border-brand bg-brand-50' : 'border-line bg-white hover:border-brand/40')}>
                  <span className="h-8 w-8 rounded-lg grid place-items-center text-white shrink-0" style={{ background: METHOD_TINT[x.id] ?? '#201F5B' }}><Icon className="h-4 w-4" /></span>
                  <span className="min-w-0">
                    <span className="block font-semibold text-[14px] leading-tight">{x.id === 'card' ? 'Card' : x.label}</span>
                    <span className="block text-[12px] text-ink-500 truncate">{METHOD_HINT[x.id]}</span>
                  </span>
                </button>
              );
            })}
          </div>
          {mobile ? (
            <div className="mt-5 max-w-sm">
              <Field label={`${m?.label} number`} hint="You will get a prompt on this phone to approve with your PIN.">
                <Input type="tel" inputMode="tel" autoComplete="tel" value={phone} onChange={(e) => { setPhone(e.target.value); setErr(null); }} placeholder="0754 123 456" aria-label="Phone number" />
              </Field>
            </div>
          ) : <p className="mt-4 text-sm text-ink-500">You will pay on a secure card page.</p>}
        </section>
      </div>

      <aside className="panel p-5 lg:sticky lg:top-6">
        <h2 className="font-bold">Summary</h2>
        <dl className="mt-3 space-y-2 text-[15px]">
          <div className="flex justify-between"><dt className="text-ink-500">SMS</dt><dd className="font-semibold tabular-nums">{int(count)}</dd></div>
          <div className="flex justify-between"><dt className="text-ink-500">Price per SMS</dt><dd className="tabular-nums">TZS {q.price_per_sms_tzs}</dd></div>
          {q.bonus_tzs > 0 && <div className="flex justify-between text-ok"><dt>Volume bonus</dt><dd className="tabular-nums">+{tzs(q.bonus_tzs)}</dd></div>}
          <div className="flex justify-between border-t border-line pt-2 text-lg"><dt className="font-bold">You pay</dt><dd className="font-black tabular-nums" data-testid="pay-amount">{tzs(q.amount_tzs)}</dd></div>
        </dl>
        {tooFew && count > 0 && <p className="mt-2 text-[13px] text-amber-700">The smallest package is {int(pk.min_sms)} SMS.</p>}
        {err && <p className="err mt-3" role="alert">{err}</p>}
        <Button size="lg" className="w-full mt-4" loading={buy.isPending} disabled={!count || tooFew} onClick={() => { setErr(null); buy.mutate(); }}>
          Pay {tzs(q.amount_tzs)}
        </Button>
        <p className="mt-3 text-[12px] text-ink-500 flex gap-1.5"><ShieldCheck className="h-3.5 w-3.5 shrink-0 mt-0.5" />SMS are added to your wallet as soon as the payment is confirmed. Failed messages are refunded.</p>
        {pk.sandbox && <p className="mt-2 text-[12px] rounded-lg bg-amber-50 text-amber-700 px-2 py-1.5">Test mode: no real money moves.</p>}
      </aside>
    </div>
  );
}

function Waiting({ payment, onDone, onCancel }: { payment: Payment; onDone: (p: Payment) => void; onCancel: () => void }) {
  const qc = useQueryClient();
  const [started] = useState(() => Date.now());
  const poll = useQuery({
    queryKey: ['payment', payment.id],
    queryFn: () => api.get<Payment>(`/wallet/payments/${payment.id}`),
    refetchInterval: () => (Date.now() - started > GIVE_UP_MS ? false : POLL_MS),
    initialData: payment,
    initialDataUpdatedAt: 0,
  });
  const p = poll.data ?? payment;
  const timedOut = Date.now() - started > GIVE_UP_MS && p.status === 'pending';
  useEffect(() => {
    if (p.status !== 'pending') {
      ['balance', 'transactions', 'stats', 'payments'].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
      onDone(p);
    }
  }, [p, onDone, qc]);

  return (
    <section className="panel p-6 sm:p-10 text-center animate-pop" data-testid="waiting" aria-live="polite">
      <div className="relative mx-auto h-24 w-24">
        <span className="absolute inset-0 rounded-full bg-amber/30 animate-ping" aria-hidden />
        <span className="relative grid h-24 w-24 place-items-center rounded-full bg-brand text-white"><Smartphone className="h-10 w-10" /></span>
      </div>
      <h2 className="mt-6 text-2xl font-extrabold tracking-tight">Approve on your phone</h2>
      <p className="mt-2 text-ink-500 max-w-md mx-auto">
        {p.instructions || <>We sent a payment request of <b className="text-ink">{tzs(p.amount_tzs)}</b> to <b className="text-ink">{p.phone}</b>. Enter your PIN to confirm.</>}
      </p>
      <p className="mt-5 inline-flex items-center gap-2 text-sm text-ink-500">
        {timedOut ? 'Still waiting. If you approved, this page updates when the payment arrives.' : <><Spinner />Waiting for confirmation…</>}
      </p>
      <div className="mt-2 text-[12px] text-ink-400">Reference {p.reference}</div>
      <div className="mt-6 flex justify-center gap-2">
        {timedOut && <Button variant="outline" onClick={() => poll.refetch()}>Check again</Button>}
        <Button variant="ghost" icon={<ChevronLeft className="h-4 w-4" />} onClick={onCancel}>Back</Button>
      </div>
    </section>
  );
}

function Done({ payment, onAgain }: { payment: Payment; onAgain: () => void }) {
  return (
    <section className="panel p-6 sm:p-10 text-center animate-pop" data-testid="paid">
      <CheckCircle2 className="mx-auto h-16 w-16 text-ok" />
      <h2 className="mt-4 text-2xl font-extrabold tracking-tight">Asante! Payment received</h2>
      <p className="mt-2 text-ink-500"><b className="text-ink">{int(payment.sms_count)} SMS</b> ({tzs(payment.credit_tzs)}) added to your wallet.</p>
      {payment.balance_tzs !== undefined && <p className="mt-1 text-ink-500">New balance: <b className="text-ink tabular-nums">{tzs(payment.balance_tzs)}</b> · about {int(Math.floor(num(payment.balance_tzs) / PRICE_TZS))} SMS</p>}
      <div className="mt-6 flex flex-col sm:flex-row justify-center gap-2">
        <Link to="/app/send" className="btn btn-lg btn-primary">Tuma SMS now</Link>
        <Button variant="outline" size="lg" onClick={onAgain}>Buy more</Button>
      </div>
    </section>
  );
}

function Failed({ payment, onAgain }: { payment: Payment; onAgain: () => void }) {
  return (
    <section className="panel p-6 sm:p-10 text-center animate-pop" data-testid="failed">
      <XCircle className="mx-auto h-16 w-16 text-bad" />
      <h2 className="mt-4 text-2xl font-extrabold tracking-tight">Payment not completed</h2>
      <p className="mt-2 text-ink-500">{payment.failure_reason || 'The payment was declined or cancelled.'} No money was taken.</p>
      <Button size="lg" className="mt-6" onClick={onAgain}>Try again</Button>
    </section>
  );
}
