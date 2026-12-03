import { countSms, sanitizeSms, normalizeTzPhone, SMS_SEGMENT_CHARS } from './smsText';

export const PRICE_TZS = 18;
export const PER_SMS = SMS_SEGMENT_CHARS;

/**
 * How a message will be sent and billed. Only plain letters (ASCII) are delivered;
 * every other character is changed or removed first. Parts = ceil(length / 160) on that cleaned text.
 */
export interface SegmentInfo {
  /** the text exactly as it will be delivered */
  sent: string;
  length: number;
  /** 0 for an empty message, else ceil(length / 160) */
  segments: number;
  perSegment: number;
  remaining: number;
  /** characters that will be changed or dropped */
  changed: number;
  /** characters with no plain equivalent that will be dropped (emoji, symbols) */
  removed: string[];
}

export function analyse(text: string): SegmentInfo {
  const c = countSms(text);
  const empty = c.length === 0;
  return {
    sent: c.text, length: c.length, segments: empty ? 0 : c.segments, perSegment: SMS_SEGMENT_CHARS,
    remaining: empty ? SMS_SEGMENT_CHARS : c.remaining, changed: c.changed, removed: c.removed.slice(0, 8),
  };
}

export const SAMPLE_CONTACT: Record<string, string> = {
  first_name: 'Amina', last_name: 'Mushi', student_name: 'Neema', class: 'Form 4', balance: '150,000', date: '12 Nov',
};

export function render(body: string, vars: Record<string, string | undefined | null> = SAMPLE_CONTACT) {
  return body.replace(/\{\{\s*([^{}]+?)\s*\}\}/g, (m, k: string) => (k in vars ? (vars[k] ?? '').toString() : /^[a-zA-Z0-9_]+$/.test(k) ? '' : m));
}

export const TAGS = [
  { tag: '{{first_name}}', label: 'First name' },
  { tag: '{{last_name}}', label: 'Last name' },
];

/** Normalise TZ phone numbers to E.164. Returns null if invalid. (Shared with the backend.) */
export function normalisePhone(raw: string): string | null {
  return normalizeTzPhone(raw);
}

export { sanitizeSms, countSms, cleanPhoneCell, pickRowPhone, renderRow, extractTags, sampleRewrite } from './smsText';
export type { TextFix, PhoneCell, WriteAction } from './smsText';

/** Info for the one-tap "Use plain letters" fix, or null when the text is already plain. */
export function textSuggestion(text: string, recipients = 1) {
  const fix = sanitizeSms(text);
  if (!fix.changed) return null;
  const before = analyse(render(text));
  const after = analyse(render(fix.text));
  return { ...fix, before, after, recipients: Math.max(recipients, 1) };
}

export function splitPhones(input: string) {
  const parts = input.split(/[\n,;]+/).map((p) => p.trim()).filter(Boolean);
  const valid: string[] = [];
  const invalid: string[] = [];
  parts.forEach((p) => {
    const n = normalisePhone(p);
    if (n) { if (!valid.includes(n)) valid.push(n); } else invalid.push(p);
  });
  return { valid, invalid };
}
