export const SUGGESTION_KINDS = ['Result', 'Finding', 'Milestone', 'Media'] as const;
export type SuggestionKind = (typeof SUGGESTION_KINDS)[number];

export const MAX_ROWS = 200;

export type IndicatorRef = { level: 'output' | 'outcome'; id: number };

export type IncomingSource = {
  author: string | null;
  date: string | null;
  subject: string | null;
  link: string | null;
};

export type IncomingRow = {
  kind: SuggestionKind;
  description: string;
  value: number | null;
  qualifier: string | null;
  unit: string | null;
  period: string | null;
  /** Row date, else the email date, else today. */
  date: string;
  source_sentence: string;
  project_id: number | null;
  indicator: IndicatorRef | null;
};

export type IncomingPayload = { source: IncomingSource; rows: IncomingRow[] };

export type ParseResult =
  | { ok: true; payload: IncomingPayload }
  | { ok: false; errors: string[] };

type Json = Record<string, unknown>;
const isObject = (v: unknown): v is Json =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

export function isCalendarDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().startsWith(value);
}

/** Accepts a finite number >= 0 or a numeric string such as "1,777". */
export function parseValue(raw: unknown): number | null | undefined {
  if (raw === null || raw === undefined) return null;
  const value =
    typeof raw === 'string' && /^\s*\d[\d,]*(\.\d+)?\s*$/.test(raw)
      ? Number(raw.replace(/,/g, ''))
      : raw;
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    return undefined;
  }
  return value;
}

function isHttpUrl(value: string) {
  try {
    const { protocol } = new URL(value);
    return protocol === 'http:' || protocol === 'https:';
  } catch {
    return false;
  }
}

const todayIso = (now: Date) => now.toISOString().slice(0, 10);

export function parseIncomingPayload(
  json: unknown,
  now: Date = new Date(),
): ParseResult {
  const errors: string[] = [];
  if (!isObject(json)) {
    return { ok: false, errors: ['The body must be a JSON object.'] };
  }

  const optionalText = (obj: Json, key: string, where: string) => {
    const v = obj[key];
    if (v === undefined || v === null || v === '') return null;
    if (typeof v !== 'string') {
      errors.push(`${where}.${key} must be text.`);
      return null;
    }
    return v.trim() || null;
  };
  const optionalDate = (obj: Json, key: string, where: string) => {
    const v = obj[key];
    if (v === undefined || v === null) return null;
    if (!isCalendarDate(v)) {
      errors.push(`${where}.${key} must be a real date as YYYY-MM-DD.`);
      return null;
    }
    return v;
  };

  const src = json.source === undefined ? {} : json.source;
  let source: IncomingSource = { author: null, date: null, subject: null, link: null };
  if (!isObject(src)) {
    errors.push('source must be an object.');
  } else {
    const link = optionalText(src, 'link', 'source');
    if (link && !isHttpUrl(link)) errors.push('source.link must be an http or https address.');
    source = {
      author: optionalText(src, 'author', 'source'),
      date: optionalDate(src, 'date', 'source'),
      subject: optionalText(src, 'subject', 'source'),
      link,
    };
  }

  const rawRows = json.rows;
  if (!Array.isArray(rawRows) || rawRows.length === 0) {
    errors.push('rows must be a non-empty list.');
    return { ok: false, errors };
  }
  if (rawRows.length > MAX_ROWS) {
    errors.push(`rows must have at most ${MAX_ROWS} items.`);
    return { ok: false, errors };
  }

  const rows: IncomingRow[] = [];
  rawRows.forEach((raw, i) => {
    const where = `rows[${i}]`;
    if (!isObject(raw)) {
      errors.push(`${where} must be an object.`);
      return;
    }
    const kind = SUGGESTION_KINDS.find((k) => k === raw.kind);
    if (!kind) errors.push(`${where}.kind must be one of ${SUGGESTION_KINDS.join(', ')}.`);

    const description = optionalText(raw, 'description', where);
    if (!description) errors.push(`${where}.description is required.`);
    const sentence = optionalText(raw, 'source_sentence', where);
    if (!sentence) errors.push(`${where}.source_sentence is required.`);

    const value = parseValue(raw.value);
    if (value === undefined) {
      errors.push(`${where}.value must be a finite number of zero or more.`);
    }

    const date = optionalDate(raw, 'date', where) ?? source.date ?? todayIso(now);

    let projectId: number | null = null;
    if (raw.project_id !== undefined && raw.project_id !== null) {
      if (Number.isInteger(raw.project_id) && (raw.project_id as number) > 0) {
        projectId = raw.project_id as number;
      } else {
        errors.push(`${where}.project_id must be a positive whole number.`);
      }
    }

    let indicator: IndicatorRef | null = null;
    const ind = raw.indicator;
    if (ind !== undefined && ind !== null) {
      if (
        isObject(ind) &&
        (ind.level === 'output' || ind.level === 'outcome') &&
        Number.isInteger(ind.id) &&
        (ind.id as number) > 0
      ) {
        indicator = { level: ind.level, id: ind.id as number };
      } else {
        errors.push(`${where}.indicator must be { level: 'output' | 'outcome', id: number }.`);
      }
    }

    if (kind && description && sentence && value !== undefined) {
      rows.push({
        kind,
        description,
        value,
        qualifier: optionalText(raw, 'qualifier', where),
        unit: optionalText(raw, 'unit', where),
        period: optionalText(raw, 'period', where),
        date,
        source_sentence: sentence,
        project_id: projectId,
        indicator,
      });
    }
  });

  return errors.length ? { ok: false, errors } : { ok: true, payload: { source, rows } };
}
