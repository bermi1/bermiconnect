import { Link } from 'react-router-dom';
import { useMemo, useState } from 'react';
import {
  MessageSquareText, FileSpreadsheet, Users, BadgeCheck, BarChart3, Code2, PhoneCall, Smartphone, CreditCard, Scissors,
  GraduationCap, Store, Landmark, Church, ArrowRight, CheckCheck, AlertTriangle, Send, RotateCcw, ShieldCheck, Sparkles,
} from 'lucide-react';
import { Logo, LogoMark } from '../components/Logo';
import { TextFixHint } from '../components/AiHelp';
import { cx } from '../components/ui';
import { DOCS_URL } from '../lib/api';
import { analyse, cleanPhoneCell, renderRow, PRICE_TZS } from '../lib/sms';
import { useSpring, tiltHandlers } from '../lib/spring';

// HeroVisual paints a CSS phone at once; its 3D scene is a separate chunk loaded when the browser is idle.
import HeroVisual from '../components/landing/HeroVisual';

const H2 = 'text-[30px] sm:text-[44px] font-extrabold tracking-[-0.035em] leading-[1.06] [text-wrap:balance]';
const EYEBROW = 'text-[12px] font-bold uppercase tracking-[0.16em]';
const NETWORKS = ['Vodacom', 'Yas', 'Airtel', 'Halotel', 'TTCL'];
const METHODS = ['M-Pesa', 'Airtel Money', 'Mixx by Yas', 'HaloPesa', 'T-Pesa', 'Card'];
const PACKAGES = [500, 2000, 10000];
const fmt = (n: number) => Math.round(n).toLocaleString('en-US');

/* ---------------------------------------------------------------- spreadsheet to SMS */

type SheetRow = { Jina: string; Simu: string; Matokeo: string };
const SHEET: SheetRow[] = [
  { Jina: 'Neema Mushi', Simu: '0754 123 456', Matokeo: 'Division I' },
  { Jina: 'Juma Ally', Simu: '255713000111', Matokeo: 'Division II' },
  { Jina: 'Zawadi Kileo', Simu: '7.12E+08', Matokeo: 'Division I' },
  { Jina: 'Baraka John', Simu: '0687 555 010', Matokeo: 'Division III' },
];
const SHEET_TEMPLATE = 'Habari mzazi wa {{Jina}}, matokeo ya Form 2: {{Matokeo}}. Asante, SHULEYETU.';

function SheetDemo() {
  const [rows, setRows] = useState(SHEET);
  const [tpl, setTpl] = useState(SHEET_TEMPLATE);
  const [sent, setSent] = useState(0);
  const out = useMemo(() => rows.map((r) => {
    const p = cleanPhoneCell(r.Simu);
    const msg = renderRow(tpl, r);
    return { ...r, phone: p.phone, reason: p.reason, msg, segs: analyse(msg).segments };
  }), [rows, tpl]);
  const ok = out.filter((r) => r.phone);
  const total = ok.reduce((n, r) => n + r.segs, 0) * PRICE_TZS;
  const cost = useSpring(total);
  const edit = (i: number, k: keyof SheetRow, v: string) => { setRows((rs) => rs.map((r, j) => (j === i ? { ...r, [k]: v } : r))); setSent(0); };

  return (
    <div className="grid lg:grid-cols-[1.15fr_1fr] gap-4 items-start" data-testid="sheet-demo">
      <div className="min-w-0 rounded-3xl bg-white border border-line overflow-hidden">
        <div className="flex items-center gap-2 px-4 h-11 border-b border-line text-[13px] text-ink-500">
          <FileSpreadsheet className="h-4 w-4 text-ok" />matokeo-form2.xlsx<span className="ml-auto hidden sm:inline">Try editing a cell</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-[14px] min-w-[460px]">
            <thead className="bg-paper text-ink-500 text-[12px] uppercase tracking-wider">
              <tr><th className="text-left font-semibold px-3 py-2 w-8">#</th><th className="text-left font-semibold px-2 py-2">Jina</th><th className="text-left font-semibold px-2 py-2">Simu</th><th className="text-left font-semibold px-2 py-2">Matokeo</th></tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={i} className="border-t border-line">
                  <td className="px-3 text-ink-400 tabular-nums">{i + 2}</td>
                  {(['Jina', 'Simu', 'Matokeo'] as const).map((k) => (
                    <td key={k} className="px-1 py-1">
                      <input value={r[k]} onChange={(e) => edit(i, k, e.target.value)} aria-label={`${k} row ${i + 2}`}
                        className={cx('w-full h-9 px-2 rounded-lg bg-transparent hover:bg-paper focus:bg-white focus:ring-2 focus:ring-brand/30 outline-none', k === 'Simu' && !out[i].phone && 'text-bad')} />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="border-t border-line p-4">
          <label htmlFor="sheet-tpl" className="text-[13px] font-semibold text-ink-700">Message (tags fill from each row)</label>
          <textarea id="sheet-tpl" rows={2} value={tpl} onChange={(e) => { setTpl(e.target.value); setSent(0); }} className="input mt-1.5 text-[15px]" />
          <div className="mt-2 flex flex-wrap gap-1.5">
            {['{{Jina}}', '{{Matokeo}}'].map((t) => (
              <button key={t} type="button" onClick={() => { setTpl((v) => `${v} ${t}`); setSent(0); }} className="press h-8 px-2.5 rounded-lg border border-dashed border-brand/40 text-brand-700 bg-brand-50/60 text-[13px] font-semibold">+ {t}</button>
            ))}
          </div>
        </div>
      </div>

      <div className="min-w-0 rounded-3xl bg-brand-900 text-white p-4 sm:p-5">
        <div className="flex items-center justify-between text-[13px] text-white/60">
          <span>{ok.length} messages ready{out.length - ok.length ? ` · ${out.length - ok.length} to fix` : ''}</span>
          <span className="font-bold text-amber tabular-nums">TZS {fmt(cost)}</span>
        </div>
        <ul className="mt-3 space-y-2.5">
          {out.map((r, i) => (
            <li key={`${i}-${sent}`} className={cx(sent ? 'animate-pop' : '')} style={sent ? { animationDelay: `${i * 90}ms` } : undefined}>
              <div className="flex justify-between gap-2 text-[12px] text-white/50 mb-1"><span className="truncate">{r.Jina || `Row ${i + 2}`}</span><span className="tabular-nums shrink-0">{r.phone ?? r.Simu}</span></div>
              {r.phone ? (
                <div className="rounded-[18px] rounded-bl-md bg-white text-ink px-3.5 py-2.5 text-[14px] leading-snug break-words">
                  {r.msg}
                  <div className="mt-1 flex items-center justify-between text-[11px] text-ink-400 tabular-nums"><span>{r.segs} SMS</span>{sent > 0 && <span className="text-ok font-semibold inline-flex items-center gap-1"><CheckCheck className="h-3.5 w-3.5" />Delivered</span>}</div>
                </div>
              ) : (
                <div className="rounded-xl border border-amber/40 bg-amber/10 px-3 py-2 text-[13px] text-amber flex gap-2"><AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />{r.reason}</div>
              )}
            </li>
          ))}
        </ul>
        <button type="button" onClick={() => setSent((n) => n + 1)} className="btn btn-md btn-accent w-full mt-4"><Send className="h-4 w-4" />Preview sending</button>
        <p className="mt-2 text-[12px] text-white/45">A preview on this page. Nothing is sent.</p>
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------- AI helper (static illustration) */

const LONG = 'Dear parent, we would like to kindly remind you that the school fees for term three are due this coming Friday. Please make sure that you pay through the school bank account before the deadline. Thank you very much for your cooperation.';
const SHORT = 'Dear parent, term 3 school fees are due this Friday. Please pay through the school bank account. Thank you.';

function ShortenDemo() {
  const [short, setShort] = useState(false);
  const text = short ? SHORT : LONG;
  const a = analyse(text);
  const people = 312;
  const cost = useSpring(a.segments * PRICE_TZS * people);
  return (
    <div className="rounded-3xl border border-white/10 bg-white/[0.04] p-5 sm:p-6" data-testid="shorten-demo">
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm font-semibold text-white/80">{short ? 'After "Shorten to 1 SMS"' : 'Your first draft'}</span>
        <span className="rounded-md bg-white/10 px-2 py-0.5 text-[12px] text-white/60">Example</span>
      </div>
      <p key={String(short)} className="mt-3 min-h-[120px] text-[16px] leading-relaxed text-white/90 animate-rise">{text}</p>
      <div className="mt-4 flex items-center gap-1" aria-hidden>
        {Array.from({ length: a.segments }).map((_, i) => <span key={i} className={cx('h-1.5 flex-1 rounded-full transition-colors', a.segments > 1 ? 'bg-amber' : 'bg-[#7fe0b8]')} />)}
      </div>
      <div className="mt-3 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 text-[14px] tabular-nums text-white/70">
        <span>{a.length} characters · <b className={a.segments > 1 ? 'text-amber' : 'text-[#7fe0b8]'}>{a.segments} SMS</b> each</span>
        <span>For {people} parents: <b className="text-white text-lg">TZS {fmt(cost)}</b></span>
      </div>
      <div className="mt-5 flex flex-wrap gap-2">
        {short
          ? <button type="button" onClick={() => setShort(false)} className="btn btn-md border border-white/20 text-white hover:bg-white/10"><RotateCcw className="h-4 w-4" />Show the draft</button>
          : <button type="button" onClick={() => setShort(true)} className="btn btn-md btn-accent"><Scissors className="h-4 w-4" />Shorten to 1 SMS</button>}
      </div>
      <p className="mt-3 text-[12px] text-white/45">A fixed example to show the idea. In your account, AI help rewrites your own message and you always check it before sending.</p>
    </div>
  );
}

/* ---------------------------------------------------------------- calculator */

function Calculator() {
  const [text, setText] = useState('Karibu! Parents’ meeting this Saturday at 9:00 AM in the school hall.');
  const [people, setPeople] = useState(300);
  const info = analyse(text);
  const total = info.segments * PRICE_TZS * people;
  const shown = useSpring(total);
  return (
    <div className="grid lg:grid-cols-[1.2fr_1fr] gap-4 items-stretch" data-testid="calculator">
      <div className="rounded-3xl bg-white border border-line p-5 sm:p-7 min-w-0">
        <label htmlFor="calc-msg" className="text-sm font-semibold text-ink-700">Type your message</label>
        <textarea id="calc-msg" value={text} onChange={(e) => setText(e.target.value)} rows={4} className="input mt-2 text-base" />
        <TextFixHint value={text} onChange={setText} />
        <label htmlFor="calc-people" className="mt-5 flex justify-between text-sm font-semibold text-ink-700">
          <span>How many people?</span><span className="tabular-nums text-ink">{people.toLocaleString()}</span>
        </label>
        <input id="calc-people" type="range" min={10} max={5000} step={10} value={people} onChange={(e) => setPeople(+e.target.value)} className="mt-3 w-full accent-[#201F5B]" />
      </div>
      <div className="rounded-3xl bg-brand text-white p-6 sm:p-7 flex flex-col min-w-0">
        <div className="text-white/70 text-sm">You would pay</div>
        <div className="mt-1 text-[40px] sm:text-[56px] font-black leading-none tabular-nums tracking-tight" data-testid="calc-total">TZS {fmt(shown)}</div>
        <div className="mt-4 text-[15px] text-white/80 leading-relaxed">
          {info.length} characters = {info.segments} SMS {info.segments === 1 ? 'part' : 'parts'} x TZS {PRICE_TZS} x {people.toLocaleString()} people.
          <span className="block text-white/60 text-[13px] mt-1">Every 160 characters is one SMS. Only plain letters are sent.</span>
        </div>
        <Link to="/register" className="btn btn-lg btn-accent mt-auto self-start">Create free account</Link>
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------- page */

const WAYS = [
  { icon: MessageSquareText, t: 'Quick SMS', d: 'Type a message, paste a few numbers, send.' },
  { icon: FileSpreadsheet, t: 'Send from Excel', d: 'Each row of your sheet gets its own message, like results to every parent.' },
  { icon: Users, t: 'Campaign to a group', d: 'One message to a saved group, now or at a set time.' },
];

const FEATURES: { icon: typeof Send; t: string; d: string; soon?: boolean }[] = [
  { icon: BadgeCheck, t: 'Your own sender name', d: 'Messages arrive from SHULEYETU, not a phone number. Request it in a minute; we handle network approval.' },
  { icon: BarChart3, t: 'Clear reports', d: 'See what was delivered and what failed. Failed messages are refunded. Download as CSV.' },
  { icon: Sparkles, t: 'AI writing help', d: 'Write, shorten to one SMS, translate to Swahili or English. You check it before it goes.' },
  { icon: Code2, t: 'Developer API', d: 'REST API, delivery webhooks, verification codes and SDKs for JavaScript, Python and PHP.' },
  { icon: Smartphone, t: 'Pay with mobile money', d: 'Buy SMS packages with M-Pesa, Airtel Money, Mixx by Yas, HaloPesa, T-Pesa or card.' },
  { icon: PhoneCall, t: 'Voice messages', d: 'Spoken announcements for people who do not read texts.', soon: true },
];

const AUDIENCES = [
  { icon: GraduationCap, t: 'Schools' }, { icon: Store, t: 'Businesses' }, { icon: Landmark, t: 'SACCOs' }, { icon: Church, t: 'Churches' }, { icon: Code2, t: 'Developers' },
];

const CODE = `curl -X POST https://api.bermiconnect.co.tz/v1/sms/send \\
  -H "Authorization: Bearer bc_live_xxxxxxxx" \\
  -H "Content-Type: application/json" \\
  -d '{
    "to": ["0754123456", "+255713000111"],
    "message": "Your Bermi code is 482913",
    "sender_id": "BERMI"
  }'`;

export default function Landing() {
  return (
    <div className="bg-paper text-ink overflow-x-hidden">
      <header className="sticky top-0 z-30 bg-paper/85 backdrop-blur border-b border-line/60">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <Link to="/"><Logo /></Link>
          <nav className="hidden md:flex items-center gap-7 text-[15px] text-ink-700 font-medium">
            <a href="#send" className="hover:text-ink">How it works</a>
            <a href="#ai" className="hover:text-ink">AI help</a>
            <a href="#pricing" className="hover:text-ink">Pricing</a>
            <a href="#developers" className="hover:text-ink">Developers</a>
          </nav>
          <div className="flex items-center gap-2">
            <Link to="/login" className="btn btn-md btn-ghost">Log in</Link>
            <Link to="/register" className="btn btn-md btn-primary hidden sm:inline-flex">Start free</Link>
          </div>
        </div>
      </header>

      {/* Hero */}
      <section className="max-w-6xl mx-auto px-4 sm:px-6 pt-10 sm:pt-16 pb-10 grid lg:grid-cols-[1.05fr_1fr] gap-6 lg:gap-12 items-center">
        <div className="min-w-0 animate-rise">
          <p className={cx(EYEBROW, 'text-brand flex items-center gap-2')}><LogoMark className="h-4 w-5" />Bulk SMS for Tanzania</p>
          <h1 className="mt-5 text-[44px] leading-[0.98] sm:text-[66px] lg:text-[72px] font-black tracking-[-0.045em] [text-wrap:balance]">
            Tuma SMS kwa wote. <span className="text-brand">In minutes.</span>
          </h1>
          <p className="mt-6 text-lg sm:text-xl text-ink-500 max-w-[42ch] leading-relaxed">
            Fee reminders, exam results, offers and codes to every network, from your own sender name. TZS {PRICE_TZS} per SMS. Pay with mobile money.
          </p>
          <div className="mt-8 flex flex-col sm:flex-row gap-3">
            <Link to="/register" className="btn btn-lg btn-primary">Start free <ArrowRight className="h-5 w-5" /></Link>
            <a href="#send" className="btn btn-lg btn-outline">See how it works</a>
          </div>
          <p className="mt-4 text-sm text-ink-500">Free test credit when you sign up. No monthly fee.</p>
        </div>
        <HeroVisual />
      </section>

      {/* Networks */}
      <section className="border-y border-line bg-white">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-5 flex flex-wrap items-center gap-x-8 gap-y-3">
          <span className="text-sm font-semibold text-ink-500">Reaches every network</span>
          {NETWORKS.map((n) => <span key={n} className="text-[17px] font-extrabold tracking-tight text-ink-700">{n}</span>)}
        </div>
      </section>

      {/* Three ways to send + interactive sheet */}
      <section id="send" className="max-w-6xl mx-auto px-4 sm:px-6 py-16 sm:py-20">
        <p className={cx(EYEBROW, 'text-ink-500')}>How it works</p>
        <h2 className={cx(H2, 'mt-3 max-w-[20ch]')}>Three simple ways to send.</h2>
        <div className="mt-8 grid sm:grid-cols-3 gap-3">
          {WAYS.map(({ icon: Icon, t, d }, i) => (
            <div key={t} {...tiltHandlers()} className={cx('tilt rounded-3xl p-5 sm:p-6 border', i === 1 ? 'bg-brand text-white border-brand' : 'bg-white border-line')}>
              <span className={cx('h-12 w-12 rounded-2xl grid place-items-center', i === 1 ? 'bg-amber text-ink' : 'bg-brand-50 text-brand')}><Icon className="h-6 w-6" /></span>
              <h3 className="mt-4 text-xl font-bold tracking-tight">{t}</h3>
              <p className={cx('mt-1 leading-relaxed', i === 1 ? 'text-white/75' : 'text-ink-500')}>{d}</p>
            </div>
          ))}
        </div>
        <div className="mt-10">
          <h3 className="text-xl font-bold">Try it: a results sheet becomes personal SMS</h3>
          <p className="mt-1 text-ink-500 max-w-[60ch]">Numbers in any format are cleaned up. Rows Excel broke are flagged, never guessed.</p>
          <div className="mt-5"><SheetDemo /></div>
        </div>
      </section>

      {/* AI */}
      <section id="ai" className="bg-brand-900 text-white">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-16 sm:py-20 grid lg:grid-cols-[1fr_1.1fr] gap-10 items-center">
          <div className="min-w-0">
            <p className={cx(EYEBROW, 'text-amber')}>AI writing help</p>
            <h2 className={cx(H2, 'mt-3')}>Shorter messages. Smaller bills.</h2>
            <p className="mt-5 text-lg text-white/70 leading-relaxed max-w-[44ch]">
              Every 160 characters is one SMS. AI help trims a long draft to one SMS, translates to Swahili or English, and fixes the tone. You stay in control: nothing is sent until you press Send.
            </p>
          </div>
          <ShortenDemo />
        </div>
      </section>

      {/* Features */}
      <section className="max-w-6xl mx-auto px-4 sm:px-6 py-16 sm:py-20">
        <h2 className={cx(H2, 'max-w-[22ch]')}>Everything you need. Nothing you don’t.</h2>
        <div className="mt-10 grid sm:grid-cols-2 lg:grid-cols-3 gap-px bg-line rounded-3xl overflow-hidden border border-line">
          {FEATURES.map(({ icon: Icon, t, d, soon }) => (
            <div key={t} className="bg-white p-6 sm:p-7">
              <div className="flex items-center justify-between">
                <span className={cx('grid h-11 w-11 place-items-center rounded-xl', soon ? 'bg-brand-50 text-brand' : 'bg-brand text-white')}><Icon className="h-5 w-5" /></span>
                {soon && <span className="rounded-full bg-amber-50 px-2.5 h-6 inline-flex items-center text-[12px] font-semibold text-amber-700">Coming soon</span>}
              </div>
              <h3 className="mt-5 text-lg font-bold tracking-tight">{t}</h3>
              <p className="mt-1.5 text-ink-500 leading-relaxed">{d}</p>
            </div>
          ))}
        </div>
        <div className="mt-10 flex flex-wrap items-center gap-x-6 gap-y-3 text-ink-700">
          <span className="text-sm font-semibold text-ink-500">Made for</span>
          {AUDIENCES.map(({ icon: Icon, t }) => <span key={t} className="inline-flex items-center gap-2 font-semibold"><Icon className="h-5 w-5 text-brand" />{t}</span>)}
        </div>
      </section>

      {/* Pricing */}
      <section id="pricing" className="bg-brand-50 border-y border-line">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-16 sm:py-20">
          <p className={cx(EYEBROW, 'text-brand')}>Pricing</p>
          <h2 className={cx(H2, 'mt-3')}>TZS {PRICE_TZS} per SMS. That is it.</h2>
          <p className="mt-3 text-lg text-ink-500 max-w-[56ch]">No monthly fee. Buy a package or any amount, and failed messages are refunded automatically.</p>
          <div className="mt-8 grid grid-cols-1 sm:grid-cols-3 gap-3">
            {PACKAGES.map((n, i) => (
              <div key={n} {...tiltHandlers(4)} className={cx('tilt rounded-3xl p-5 sm:p-6 border', i === 1 ? 'bg-ink text-white border-ink' : 'bg-white border-line')}>
                <div className="text-[34px] font-black tabular-nums tracking-tight leading-none">{fmt(n)}</div>
                <div className={cx('text-sm', i === 1 ? 'text-white/60' : 'text-ink-500')}>SMS</div>
                <div className="mt-4 text-xl font-bold tabular-nums">TZS {fmt(n * PRICE_TZS)}</div>
              </div>
            ))}
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-2 text-[14px]">
            <span className="text-ink-500 mr-1">Pay with</span>
            {METHODS.map((m) => (
              <span key={m} className="inline-flex items-center gap-1.5 h-8 px-3 rounded-full bg-white border border-line font-semibold">
                {m === 'Card' ? <CreditCard className="h-4 w-4 text-brand" /> : <Smartphone className="h-4 w-4 text-brand" />}{m}
              </span>
            ))}
          </div>
          <div className="mt-10"><Calculator /></div>
        </div>
      </section>

      {/* Developers */}
      <section id="developers" className="bg-ink text-white">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-16 sm:py-20 grid lg:grid-cols-2 gap-10 items-center">
          <div className="min-w-0">
            <p className={cx(EYEBROW, 'text-amber')}>Developers</p>
            <h2 className={cx(H2, 'mt-3')}>Your first SMS from code in five minutes.</h2>
            <p className="mt-4 text-lg text-white/70 leading-relaxed max-w-[46ch]">
              One endpoint, predictable JSON, signed delivery webhooks, verification codes and test keys that never spend money.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link to="/register" className="btn btn-lg btn-accent">Get an API key</Link>
              <a href={DOCS_URL} className="btn btn-lg border border-white/20 text-white hover:bg-white/10">Read the docs</a>
            </div>
          </div>
          <div className="min-w-0 rounded-2xl bg-[#08071C] border border-white/10 overflow-hidden">
            <div className="flex items-center gap-2 px-4 h-10 border-b border-white/10 text-[13px] text-white/50">
              <span className="h-2.5 w-2.5 rounded-full bg-white/15" /><span className="h-2.5 w-2.5 rounded-full bg-white/15" /><span className="h-2.5 w-2.5 rounded-full bg-white/15" />
              <span className="ml-2">send.sh</span>
            </div>
            <pre className="p-5 text-[13px] leading-relaxed font-mono overflow-x-auto text-[#d6d5f2]"><code>{CODE}</code></pre>
            <div className="px-5 pb-5 font-mono text-[13px] text-amber/90 overflow-x-auto">{`-> 202 { "data": { "batch_id": "...", "total_cost_tzs": ${PRICE_TZS * 2} } }`}</div>
          </div>
        </div>
      </section>

      {/* CTA */}
      <section className="max-w-6xl mx-auto px-4 sm:px-6 py-16 sm:py-20 text-center">
        <LogoMark className="h-12 w-14 mx-auto" />
        <h2 className="mt-6 text-[32px] sm:text-[50px] font-black tracking-[-0.04em] leading-tight [text-wrap:balance]">Ongea na wote kwa ujumbe mmoja.</h2>
        <p className="mt-3 text-lg text-ink-500">Reach everyone with one message. Start today.</p>
        <div className="mt-8 flex flex-col sm:flex-row justify-center gap-3">
          <Link to="/register" className="btn btn-lg btn-primary">Create free account <ArrowRight className="h-5 w-5" /></Link>
        </div>
        <p className="mt-4 text-sm text-ink-500 inline-flex items-center gap-1.5"><ShieldCheck className="h-4 w-4" />Built in Dar es Salaam by Bermi Techs</p>
      </section>

      <footer className="border-t border-line">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 flex flex-col sm:flex-row justify-between gap-4 text-sm text-ink-500">
          <div><Logo /><p className="mt-2">Communication Intelligence, a branch of Bermi Techs.</p></div>
          <div className="flex flex-wrap gap-5 items-center">
            <a href={DOCS_URL} className="hover:text-ink">API docs</a>
            <Link to="/login" className="hover:text-ink">Log in</Link>
            <span>© {new Date().getFullYear()} Bermi Techs, Dar es Salaam</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
