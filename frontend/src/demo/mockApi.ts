// Demo mode: an in-browser stand-in for the Bermi Connect API.
// Seeded from a snapshot of a real run against the backend (demo school data).
// Changes live in memory for the session only. Enabled only when VITE_DEMO=1.
import snapshot from './snapshot.json';
import { analyse, countSms, normalisePhone, sampleRewrite, PRICE_TZS, type WriteAction } from '../lib/sms';

/* eslint-disable @typescript-eslint/no-explicit-any */
type Row = Record<string, any>;
const db: Record<string, any> = JSON.parse(JSON.stringify(snapshot));
const msgsByCampaign: Record<string, Row[]> = db.campaign_messages;
const detail: Record<string, Row> = db.campaign_detail;
const now = () => new Date().toISOString();
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2) + Date.now());
const account = () => db['/me'].account as Row;

function err(status: number, code: string, message: string) {
  return { status, body: { error: { code, message } } };
}
function ok(data: unknown, status = 200, meta?: unknown) {
  return { status, body: meta ? { data, meta } : { data } };
}
function paged(rows: Row[], q: URLSearchParams) {
  const page = Math.max(1, Number(q.get('page') || 1));
  const per = Math.min(200, Number(q.get('per_page') || 50));
  return ok(rows.slice((page - 1) * per, page * per), 200, { page, per_page: per, total: rows.length });
}
function render(body: string, c: Row) {
  return body.replace(/\{\{\s*(\w+)\s*\}\}/g, (_, k) => String(c[k] ?? c.fields?.[k] ?? ''));
}
function charge(amount: number, description: string, type = 'charge') {
  const a = account();
  a.balance_tzs = Number(a.balance_tzs) + (type === 'charge' ? -amount : amount);
  db['/transactions'].unshift({ id: uid(), type, status: 'completed', amount_tzs: type === 'charge' ? -amount : amount, balance_after: a.balance_tzs, description, reference: null, method: null, created_at: now() });
  db['/balance'].balance_tzs = a.balance_tzs;
  db['/account/stats'].balance_tzs = a.balance_tzs;
}
function senderOk(name: string) {
  return name === 'BERMI' || db['/sender-ids'].some((s: Row) => s.name === name && s.status === 'approved');
}
function recordDaily(sent: number, delivered: number, failed: number) {
  const st = db['/account/stats'];
  const today = now().slice(0, 10);
  let d = st.daily.find((x: Row) => x.date === today);
  if (!d) { d = { date: today, sent: 0, delivered: 0, failed: 0 }; st.daily.push(d); }
  d.sent += sent; d.delivered += delivered; d.failed += failed;
  st.sent_today += sent; st.sent_30d += sent;
}
// Simulate delivery receipts: ~92% delivered after a short delay.
function deliverLater(rows: Row[], onDone?: () => void) {
  setTimeout(() => {
    let dl = 0; let fl = 0;
    rows.forEach((m, i) => {
      const fail = i % 12 === 11;
      m.status = fail ? 'failed' : 'delivered';
      m.delivered_at = fail ? null : now();
      m.error_code = fail ? 'UNDELIV' : null;
      if (fail) { fl++; charge(Number(m.cost_tzs), `Refund: message to ${m.to_phone} failed`, 'refund'); } else dl++;
    });
    recordDaily(0, dl, fl);
    onDone?.();
  }, 2500);
}
function makeMessages(list: { to: string; body: string; contact?: Row }[], sender: string, campaign_id: string | null) {
  return list.map(({ to, body }) => {
    const a = analyse(body);
    return { id: uid(), campaign_id, batch_id: uid(), to, to_phone: to, sender_id: sender, body, segments: a.segments, encoding: 'GSM7', status: 'sent', provider_message_id: uid().slice(0, 16), error_code: null, cost_tzs: a.segments * PRICE_TZS, reference: null, created_at: now(), sent_at: now(), delivered_at: null };
  });
}
function groupMembers(ids: string[]) {
  const seen = new Set<string>();
  return db['/contacts'].filter((c: Row) => !c.opted_out && (c.group_ids || []).some((g: string) => ids.includes(g)) && !seen.has(c.phone) && seen.add(c.phone));
}
function refreshGroupCounts() {
  db['/groups'].forEach((g: Row) => { g.contact_count = db['/contacts'].filter((c: Row) => (c.group_ids || []).includes(g.id)).length; });
  db['/account/stats'].contacts_total = db['/contacts'].length;
}
function launch(c: Row) {
  const members = groupMembers(c.group_ids || []);
  const msgs = makeMessages(members.map((m: Row) => ({ to: m.phone, body: render(c.body, m) })), c.sender_id, c.id);
  const cost = msgs.reduce((s, m) => s + m.cost_tzs, 0);
  if (cost > Number(account().balance_tzs)) return err(402, 'insufficient_balance', 'Not enough balance for this campaign.');
  charge(cost, `Campaign: ${c.name}`);
  Object.assign(c, { status: 'sending', total_recipients: msgs.length, sent_count: msgs.length, delivered_count: 0, failed_count: 0, cost_tzs: cost, started_at: now() });
  msgsByCampaign[c.id] = msgs;
  db['/sms'].unshift(...msgs);
  recordDaily(msgs.length, 0, 0);
  deliverLater(msgs, () => {
    const dl = msgs.filter((m) => m.status === 'delivered').length;
    Object.assign(c, { status: 'completed', delivered_count: dl, failed_count: msgs.length - dl, cost_tzs: cost - (msgs.length - dl) * PRICE_TZS, completed_at: now() });
  });
  return ok(c, 202);
}
function crud(list: Row[], method: string, id: string | undefined, body: Row, q: URLSearchParams, make: (b: Row) => Row) {
  if (!id && method === 'GET') return paged(list, q);
  if (!id && method === 'POST') { const r = make(body); list.unshift(r); return ok(r, 201); }
  const r = list.find((x) => x.id === id);
  if (!r) return err(404, 'not_found', 'Not found.');
  if (method === 'GET') return ok(r);
  if (method === 'PATCH' || method === 'PUT') { Object.assign(r, body); return ok(r); }
  if (method === 'DELETE') { list.splice(list.indexOf(r), 1); return { status: 204, body: null }; }
  return err(405, 'method_not_allowed', 'Not supported in the demo.');
}

function route(method: string, path: string, q: URLSearchParams, body: Row): { status: number; body: unknown } {
  const p = path.split('/').filter(Boolean);
  const [r0, r1, r2, r3] = p;

  if (r0 === 'auth') return ok({ token: 'demo', user: db['/me'].user, account: account() });
  if (r0 === 'me') { if (method === 'PATCH') Object.assign(db['/me'].user, { name: body.name ?? db['/me'].user.name }); return ok(db['/me']); }
  if (r0 === 'account' && r1 === 'stats') return ok(db['/account/stats']);
  if (r0 === 'balance') return ok(db['/balance']);

  if (r0 === 'sms' && r1 === 'send' && method === 'POST') {
    const raw: string[] = Array.isArray(body.to) ? body.to : String(body.to || '').split(/[,\s]+/).filter(Boolean);
    const phones = [...new Set(raw.map((x) => normalisePhone(x)))];
    if (!phones.length || phones.includes(null)) return err(400, 'validation_error', 'One or more phone numbers are invalid.');
    const sender = body.sender_id || 'BERMI';
    if (!senderOk(sender)) return err(422, 'sender_not_approved', 'That sender name is not approved yet.');
    const msgs = makeMessages(phones.map((to) => ({ to: to as string, body: String(body.message || '') })), sender, null);
    const total = msgs.reduce((s, m) => s + m.cost_tzs, 0);
    if (total > Number(account().balance_tzs)) return err(402, 'insufficient_balance', 'Not enough balance. Top up your wallet.');
    charge(total, `SMS to ${msgs.length} number${msgs.length > 1 ? 's' : ''}`);
    db['/sms'].unshift(...msgs);
    recordDaily(msgs.length, 0, 0);
    deliverLater(msgs);
    return ok({ batch_id: msgs[0].batch_id, messages: msgs.map((m) => ({ id: m.id, to: m.to, status: 'queued', segments: m.segments, cost_tzs: m.cost_tzs })), total_cost_tzs: total }, 202);
  }
  if (r0 === 'sms') {
    let rows: Row[] = db['/sms'];
    const st = q.get('status'); const qq = q.get('q');
    if (st) rows = rows.filter((m) => m.status === st);
    if (qq) rows = rows.filter((m) => m.to_phone.includes(qq) || m.body.toLowerCase().includes(qq.toLowerCase()));
    if (r1) { const m = db['/sms'].find((x: Row) => x.id === r1); return m ? ok(m) : err(404, 'not_found', 'Message not found.'); }
    return paged(rows, q);
  }

  if (r0 === 'campaigns' && r1 === 'from-file' && method === 'POST') return fromFile(body);
  if (r0 === 'campaigns') {
    const list: Row[] = db['/campaigns'];
    if (r1 === 'estimate') {
      const members = groupMembers(body.group_ids || []);
      const segs = members.reduce((s: number, m: Row) => s + analyse(render(String(body.body || ''), m)).segments, 0);
      const a = analyse(String(body.body || ''));
      return ok({ recipients: members.length, segments: segs, cost_tzs: segs * PRICE_TZS, segments_per_message: a.segments, encoding: 'GSM7' });
    }
    if (r1 && r2 === 'messages') {
      let rows = msgsByCampaign[r1] || [];
      if (q.get('status')) rows = rows.filter((m) => m.status === q.get('status'));
      return paged(rows, q);
    }
    if (r1 && r2) {
      const c = list.find((x) => x.id === r1);
      if (!c) return err(404, 'not_found', 'Campaign not found.');
      if (r2 === 'cancel') { c.status = 'cancelled'; return ok(c); }
      if (r2 === 'send') {
        if (body.scheduled_at) { Object.assign(c, { status: 'scheduled', scheduled_at: body.scheduled_at, total_recipients: groupMembers(c.group_ids).length }); return ok(c, 202); }
        return launch(c);
      }
    }
    if (r1 && method === 'GET') { const c = list.find((x) => x.id === r1); return c ? ok({ ...detail[r1], ...c }) : err(404, 'not_found', 'Campaign not found.'); }
    if (!r1 && method === 'GET' && q.get('status')) return paged(list.filter((c) => c.status === q.get('status')), q);
    return crud(list, method, r1, body, q, (b) => ({ id: uid(), status: 'draft', total_recipients: groupMembers(b.group_ids || []).length, sent_count: 0, delivered_count: 0, failed_count: 0, cost_tzs: 0, created_at: now(), scheduled_at: null, ...b }));
  }

  if (r0 === 'contacts') {
    const list: Row[] = db['/contacts'];
    if (r1 === 'import') return err(400, 'demo_only', 'CSV import needs the real backend. Try adding a contact by hand instead.');
    if (!r1 && method === 'GET') {
      let rows = list; const qq = (q.get('q') || '').toLowerCase(); const g = q.get('group_id');
      if (qq) rows = rows.filter((c) => `${c.first_name} ${c.last_name} ${c.phone}`.toLowerCase().includes(qq));
      if (g) rows = rows.filter((c) => (c.group_ids || []).includes(g));
      return paged(rows, q);
    }
    if (!r1 && method === 'POST') {
      const phone = normalisePhone(String(body.phone || ''));
      if (!phone) return err(400, 'validation_error', 'Enter a valid Tanzanian phone number.');
      if (list.some((c) => c.phone === phone)) return err(409, 'conflict', 'A contact with this number already exists.');
    }
    const res = crud(list, method, r1, { ...body, ...(body.phone ? { phone: normalisePhone(body.phone) } : {}) }, q, (b) => ({ id: uid(), fields: {}, opted_out: false, group_ids: [], created_at: now(), ...b }));
    refreshGroupCounts();
    return res;
  }

  if (r0 === 'groups') {
    const list: Row[] = db['/groups'];
    if (r1 && r2 === 'contacts') {
      if (method === 'POST') (body.contact_ids || []).forEach((cid: string) => { const c = db['/contacts'].find((x: Row) => x.id === cid); if (c && !c.group_ids.includes(r1)) c.group_ids.push(r1); });
      if (method === 'DELETE' && r3) { const c = db['/contacts'].find((x: Row) => x.id === r3); if (c) c.group_ids = c.group_ids.filter((g: string) => g !== r1); }
      refreshGroupCounts();
      return ok({ ok: true });
    }
    return crud(list, method, r1, body, q, (b) => ({ id: uid(), contact_count: 0, created_at: now(), ...b }));
  }

  if (r0 === 'templates') return crud(db['/templates'], method, r1, body, q, (b) => ({ id: uid(), created_at: now(), ...b }));
  if (r0 === 'ai' && r1 === 'write' && method === 'POST') {
    const action = String(body.action || 'write') as WriteAction;
    if (action === 'write' && !String(body.prompt || '').trim()) return err(400, 'validation_error', 'Tell us what the message should say.');
    const text = sampleRewrite(action, String(body.text || ''), String(body.prompt || ''));
    const c = countSms(text);
    return ok({ text, length: c.length, segments: c.segments, encoding: 'GSM7', warnings: c.segments > 1 ? ['Still longer than one SMS.'] : [], demo: true });
  }

  if (r0 === 'sender-ids' && !r1 && method === 'POST') {
    const name = String(body.name || '').trim().toUpperCase();
    if (!/^[A-Z0-9 .\-&]{3,11}$/.test(name) || !/[A-Z]/.test(name)) return err(400, 'validation_error', 'Sender ID must be 3-11 characters.');
    if (name === 'BERMI') return err(409, 'conflict', 'BERMI is always available');
    if (db['/sender-ids'].some((x: Row) => x.name === name)) return err(409, 'conflict', `Sender ID "${name}" was already requested`);
    const r = { id: uid(), name, purpose: body.purpose ?? null, sample_message: body.sample_message ?? null, status: 'pending', synced_at: now(), created_at: now() };
    db['/sender-ids'].unshift(r);
    return ok(r, 201);
  }
  if (r0 === 'sender-ids') return crud(db['/sender-ids'], method, r1, body, q, (b) => ({ id: uid(), status: 'pending', created_at: now(), ...b, name: String(b.name || '').toUpperCase() }));

  if (r0 === 'api-keys') {
    const list: Row[] = db['/api-keys'];
    if (method === 'POST') {
      const mode = body.mode === 'test' ? 'test' : 'live';
      const key = `bc_${mode}_${'demo'}${uid().replace(/-/g, '').slice(0, 28)}`;
      const r = { id: uid(), name: body.name || 'New key', prefix: key.slice(0, 12), mode, last_used_at: null, revoked_at: null, created_at: now() };
      list.unshift(r);
      return ok({ ...r, key }, 201);
    }
    if (method === 'DELETE') { const r = list.find((x) => x.id === r1); if (r) r.revoked_at = now(); return { status: 204, body: null }; }
    return paged(list, q);
  }

  if (r0 === 'webhooks') {
    if (r2 === 'test') return ok({ ok: true, status: 200, duration_ms: 142, response_body: 'OK (demo)' });
    if (method === 'POST') { const r = { id: uid(), active: true, created_at: now(), events: [], ...body, secret: 'whsec_demo' + uid().replace(/-/g, '').slice(0, 24) }; db['/webhooks'].unshift(r); return ok(r, 201); }
    return crud(db['/webhooks'], method, r1, body, q, (b) => b);
  }

  if (r0 === 'wallet' && r1 !== 'topup') return wallet(method, r1, r2, body);
  if (r0 === 'admin') return admin(method, r1, r2, r3);
  if (r0 === 'health') return ok({ ok: true, db: true, redis: true, upstream: 'ok' });

  if (r0 === 'transactions') return paged(db['/transactions'], q);
  if (r0 === 'wallet' && r1 === 'topup') {
    const amt = Number(body.amount_tzs || 0);
    if (amt < 1000) return err(400, 'validation_error', 'The minimum top-up is TZS 1,000.');
    charge(amt, `Top-up via ${body.method || 'manual'} (demo)`, 'topup');
    return ok({ status: 'completed', transaction: db['/transactions'][0], balance_tzs: account().balance_tzs, sandbox: true }, 201);
  }
  return err(404, 'not_found', `The demo doesn't cover ${method} /${path}.`);
}

/* ---------------------------------------------------------------- Send from Excel */
function fromFile(body: Row) {
  const rows: Row[] = Array.isArray(body.rows) ? body.rows : [];
  if (!rows.length) return err(400, 'validation_error', 'No rows to send.');
  const bad = rows.filter((r) => !normalisePhone(String(r.to || '')));
  if (bad.length) return err(400, 'validation_error', `${bad.length} row(s) have an invalid phone number`);
  const sender = body.sender_id || 'BERMI';
  if (!senderOk(sender)) return err(422, 'sender_not_approved', 'That sender name is not approved yet.');
  const id = uid();
  const msgs: Row[] = makeMessages(rows.map((r) => ({ to: normalisePhone(String(r.to)) as string, body: String(r.message || '') })), sender, id);
  msgs.forEach((m, i) => { m.reference = rows[i].ref ?? null; m.row_ref = rows[i].ref ?? null; });
  const cost = msgs.reduce((x, m) => x + m.cost_tzs, 0);
  if (cost > Number(account().balance_tzs)) return err(402, 'insufficient_balance', 'Not enough balance. Buy SMS first.');
  let contacts: Row | undefined;
  if (body.save_contacts?.group_name) {
    const gname = String(body.save_contacts.group_name);
    let g = db['/groups'].find((x: Row) => x.name.toLowerCase() === gname.toLowerCase());
    if (!g) { g = { id: uid(), name: gname, description: 'Saved from Send from Excel', contact_count: 0, created_at: now() }; db['/groups'].unshift(g); }
    let created = 0; let updated = 0;
    msgs.forEach((m, i) => {
      const ex = db['/contacts'].find((c: Row) => c.phone === m.to_phone);
      const nameCol = body.save_contacts.name_column;
      const full = nameCol ? String(rows[i].fields?.[nameCol] ?? '') : '';
      if (ex) { updated++; if (!ex.group_ids.includes(g.id)) ex.group_ids.push(g.id); }
      else { created++; db['/contacts'].unshift({ id: uid(), phone: m.to_phone, first_name: full.split(' ')[0] || null, last_name: full.split(' ').slice(1).join(' ') || null, fields: rows[i].fields || {}, opted_out: false, group_ids: [g.id], created_at: now() }); }
    });
    refreshGroupCounts();
    contacts = { group_name: g.name, created, updated };
  }
  const c: Row = { id, name: body.name || 'Send from Excel', body: body.template || '', template: body.template || '', source: 'file', sender_id: sender, group_ids: [], status: 'sending', total_recipients: msgs.length, sent_count: msgs.length, delivered_count: 0, failed_count: 0, cost_tzs: cost, created_at: now(), started_at: now(), scheduled_at: null };
  charge(cost, `Send from Excel: ${c.name}`);
  db['/campaigns'].unshift(c);
  msgsByCampaign[id] = msgs;
  db['/sms'].unshift(...msgs);
  recordDaily(msgs.length, 0, 0);
  deliverLater(msgs, () => {
    const dl = msgs.filter((m) => m.status === 'delivered').length;
    const refunded = msgs.filter((m) => m.status === 'failed').reduce((x, m) => x + m.cost_tzs, 0);
    Object.assign(c, { status: 'completed', delivered_count: dl, failed_count: msgs.length - dl, cost_tzs: cost - refunded, completed_at: now() });
  });
  return ok({ id, messages: msgs.length, total_cost_tzs: cost, ...(contacts ? { contacts } : {}) }, 202);
}

/* ---------------------------------------------------------------- Buy SMS (sandbox behaviour, like the real API) */
const METHODS = [
  { id: 'mpesa', label: 'M-Pesa', kind: 'mobile' }, { id: 'airtel', label: 'Airtel Money', kind: 'mobile' },
  { id: 'mixx', label: 'Mixx by Yas', kind: 'mobile' }, { id: 'halopesa', label: 'HaloPesa', kind: 'mobile' },
  { id: 'tpesa', label: 'T-Pesa', kind: 'mobile' }, { id: 'card', label: 'Visa / Mastercard', kind: 'card' },
];
const quote = (sms: number) => ({ sms, price_per_sms_tzs: PRICE_TZS, amount_tzs: sms * PRICE_TZS, credit_tzs: sms * PRICE_TZS, bonus_tzs: 0 });
const payments: Row[] = [];
const CONFIRM_MS = 4000;
function settle(p: Row) {
  if (p.status !== 'pending' || Date.now() - new Date(p.created_at).getTime() < CONFIRM_MS) return;
  if (String(p.phone || '').endsWith('0000')) { Object.assign(p, { status: 'failed', failure_reason: 'Payment declined (sandbox test number)', completed_at: now() }); return; }
  Object.assign(p, { status: 'completed', completed_at: now() });
  charge(p.amount_tzs, `Bought ${p.sms_count.toLocaleString('en-US')} SMS via ${p.method}`, 'topup');
}
function wallet(method: string, r1: string | undefined, r2: string | undefined, body: Row) {
  if (r1 === 'packages') return ok({ price_per_sms_tzs: PRICE_TZS, min_sms: 100, tiers: [{ min_sms: 1, price_tzs: PRICE_TZS }], packages: [500, 2000, 10000].map(quote), methods: METHODS, sandbox: true });
  if (r1 === 'quote') return ok(quote(Math.floor(Number(body.sms) || 0)));
  if (r1 === 'buy' && method === 'POST') {
    const sms = Number(body.sms);
    if (!Number.isInteger(sms) || sms < 100 || sms > 2_000_000) return err(400, 'validation_error', 'Buy between 100 and 2,000,000 SMS');
    const m = METHODS.find((x) => x.id === body.method);
    if (!m) return err(400, 'validation_error', 'Pick a payment method.');
    const phone = body.phone ? normalisePhone(String(body.phone)) : null;
    if (body.phone && !phone) return err(400, 'validation_error', 'Enter a valid Tanzanian mobile number, like 0754 123 456');
    if (m.kind === 'mobile' && !phone) return err(400, 'validation_error', 'Enter the mobile money number that will approve the payment');
    const q = quote(sms);
    const ref = `BC-${Date.now().toString(36).toUpperCase()}-DEMO`;
    const p: Row = { id: uid(), reference: ref, sandbox: true, method: m.id, phone, sms_count: sms, amount_tzs: q.amount_tzs, credit_tzs: q.credit_tzs, status: 'pending', checkout_url: null,
      instructions: m.kind === 'mobile' ? `Check your phone ${phone}: approve the payment of TZS ${q.amount_tzs.toLocaleString('en-US')} and enter your PIN. (Demo: approves itself in a few seconds.)` : 'Demo card payment approved.',
      failure_reason: null, created_at: now(), completed_at: null };
    payments.unshift(p);
    if (m.kind === 'card') { p.created_at = new Date(0).toISOString(); settle(p); p.created_at = now(); }
    return ok({ ...p, balance_tzs: account().balance_tzs }, 201);
  }
  if (r1 === 'payments' && r2) {
    const p = payments.find((x) => x.id === r2);
    if (!p) return err(404, 'not_found', 'Payment not found');
    settle(p);
    return ok({ ...p, balance_tzs: account().balance_tzs });
  }
  if (r1 === 'payments') { payments.forEach(settle); return ok(payments.slice(0, 20)); }
  return err(404, 'not_found', 'Not found.');
}

/* ---------------------------------------------------------------- Admin */
let lastSync: Row | null = null;
function admin(method: string, r1: string | undefined, r2: string | undefined, r3: string | undefined) {
  const senders: Row[] = db['/sender-ids'];
  const counts = senders.reduce((m: Row, x) => { m[x.status] = (m[x.status] || 0) + 1; return m; }, {});
  if (r1 === 'upstream' && r2 === 'sync-senders' && method === 'POST') {
    // Demo: pretend the networks approved every pending name older than 10 seconds.
    let updated = 0;
    senders.forEach((x) => { if (x.status === 'pending' && Date.now() - new Date(x.created_at).getTime() > 10_000) { x.status = 'approved'; updated++; } x.synced_at = now(); });
    lastSync = { at: now(), ok: true, upstream: senders.length, updated, registered: 0 };
    return ok(lastSync);
  }
  if (r1 === 'upstream' && r2 === 'balance') return ok({ available: false, note: 'Upstream balance API not documented yet (adapter pending).' });
  if (r1 === 'upstream') return ok({ route: 'smpp', upstream: 'ok', api_configured: true, default_sender_id: 'BERMI', balance: { available: false, note: 'Upstream balance API not documented yet (adapter pending).' }, sender_sync: lastSync, sender_counts: counts, sender_errors: [] });
  if (r1 === 'sender-ids' && r2 && r3 && method === 'POST') {
    const x = senders.find((s) => s.id === r2);
    if (!x) return err(404, 'not_found', 'Sender ID not found');
    x.status = r3 === 'approve' ? 'approved' : 'rejected';
    return ok(x);
  }
  if (r1 === 'sender-ids') return ok(senders.filter((x) => x.status === 'pending').map((x) => ({ ...x, upstream_status: 'requested', sync_error: null, account_id: account().id, account_name: account().name })));
  return err(404, 'not_found', 'Not found.');
}

export function installDemoApi(apiUrl: string) {
  const real = window.fetch.bind(window);
  window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    if (!url.startsWith(apiUrl)) return real(input, init);
    const u = new URL(url);
    const path = u.pathname.replace(new URL(apiUrl).pathname, '');
    let body: Row = {};
    if (typeof init?.body === 'string') { try { body = JSON.parse(init.body); } catch { body = {}; } }
    await new Promise((r) => setTimeout(r, 180 + Math.random() * 220));
    const res = route((init?.method || 'GET').toUpperCase(), path, u.searchParams, body);
    return new Response(res.body === null ? null : JSON.stringify(res.body), { status: res.status, headers: { 'Content-Type': 'application/json' } });
  };
}
