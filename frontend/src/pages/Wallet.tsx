import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ShoppingCart, ArrowDownLeft, ArrowUpRight, RotateCcw, Gift, Receipt } from 'lucide-react';
import { api } from '../lib/api';
import type { Transaction } from '../lib/types';
import { useBalance } from '../lib/hooks';
import { Empty, ErrorBox, PageHeader, Pager, Skeleton, TableSkeleton, cx } from '../components/ui';
import { dateTime, int, num, tzs } from '../lib/format';
import { PRICE_TZS } from '../lib/sms';

const TX_ICON = { topup: ArrowDownLeft, charge: ArrowUpRight, refund: RotateCcw, bonus: Gift } as const;
const TX_LABEL = { topup: 'Top-up', charge: 'SMS sent', refund: 'Refund', bonus: 'Bonus' } as const;

export default function Wallet() {
  const bal = useBalance();
  const [page, setPage] = useState(1);
  const tx = useQuery({ queryKey: ['transactions', page], queryFn: () => api.page<Transaction[]>('/transactions', { page, per_page: 30 }) });
  const rows = tx.data?.data || [];
  const price = bal.data?.price_per_sms_tzs || PRICE_TZS;

  return (
    <div className="animate-rise">
      <PageHeader title="Wallet" subtitle={`Pay only for what you send. TZS ${price} per SMS.`} />
      <div className="grid md:grid-cols-[1.3fr_1fr] gap-4 mb-6">
        <div className="rounded-3xl bg-ink text-white p-6 sm:p-7 relative overflow-hidden">
          <div className="absolute -right-10 -top-10 h-44 w-44 rounded-full border-[18px] border-white/[0.04]" aria-hidden />
          <div className="text-white/60">Balance</div>
          {bal.isLoading ? <Skeleton className="h-12 w-52 mt-2 bg-white/10" /> : <div className="mt-1 text-[44px] sm:text-[52px] font-black tabular-nums tracking-tight leading-none">{tzs(bal.data?.balance_tzs)}</div>}
          <div className="mt-3 text-white/60">Enough for about <b className="text-white">{int(Math.floor(num(bal.data?.balance_tzs) / price))}</b> SMS</div>
          <Link to="/app/buy" className="btn btn-lg btn-accent mt-6"><ShoppingCart className="h-5 w-5" />Buy SMS</Link>
        </div>
        <div className="panel p-6">
          <h2 className="font-bold">How buying SMS works</h2>
          <ol className="mt-3 space-y-2.5 text-[15px] text-ink-700">
            <li className="flex gap-3"><span className="h-6 w-6 rounded-full bg-brand-50 text-brand-700 text-[13px] font-bold grid place-items-center shrink-0">1</span>Pick a package: 500, 2,000, 10,000 SMS or any amount.</li>
            <li className="flex gap-3"><span className="h-6 w-6 rounded-full bg-brand-50 text-brand-700 text-[13px] font-bold grid place-items-center shrink-0">2</span>Pay with M-Pesa, Airtel Money, Mixx by Yas, HaloPesa, T-Pesa or card. Approve on your phone with your PIN.</li>
            <li className="flex gap-3"><span className="h-6 w-6 rounded-full bg-brand-50 text-brand-700 text-[13px] font-bold grid place-items-center shrink-0">3</span>Your SMS are ready in seconds.</li>
          </ol>
        </div>
      </div>

      <div className="panel overflow-hidden">
        <div className="px-5 py-4 border-b border-line"><h2 className="font-bold text-lg">Transactions</h2></div>
        {tx.isLoading ? <TableSkeleton /> : tx.isError ? <ErrorBox error={tx.error} onRetry={() => tx.refetch()} /> : !rows.length ? (
          <Empty icon={<Receipt className="h-6 w-6" />} title="No transactions yet" body="SMS purchases and charges will show here." />
        ) : (
          <ul className="divide-y divide-line">
            {rows.map((t) => {
              const Icon = TX_ICON[t.type] || Receipt;
              const plus = num(t.amount_tzs) > 0 && t.type !== 'charge';
              return (
                <li key={t.id} className="flex items-center gap-4 px-5 py-3.5">
                  <span className={cx('h-10 w-10 rounded-xl grid place-items-center shrink-0', plus ? 'bg-ok/10 text-ok' : 'bg-ink/5 text-ink-500')}><Icon className="h-[18px] w-[18px]" /></span>
                  <div className="flex-1 min-w-0">
                    <div className="font-semibold truncate">{t.description || TX_LABEL[t.type]}</div>
                    <div className="text-[13px] text-ink-500">{TX_LABEL[t.type]} · {dateTime(t.created_at)}{t.status && t.status !== 'completed' ? ` · ${t.status}` : ''}</div>
                  </div>
                  <div className="text-right">
                    <div className={cx('font-bold tabular-nums', plus ? 'text-ok' : 'text-ink')}>{plus ? '+' : '−'}{tzs(Math.abs(num(t.amount_tzs)))}</div>
                    <div className="text-[12px] text-ink-400 tabular-nums">Bal {tzs(t.balance_after)}</div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        <Pager page={page} perPage={30} total={tx.data?.meta?.total} onPage={setPage} />
      </div>
    </div>
  );
}
