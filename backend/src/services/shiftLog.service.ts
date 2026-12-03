import sql from '../lib/db.js';
import { parseDay } from '../lib/dateParams.js';

// Schichtprotokoll: freie Protokolle für einen Tag, einen Monat oder ohne Datum, mit zeitgestempelten Einträgen.
export type ShiftLogScope = 'day' | 'month' | 'none';

const MONTH_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/;
export const MAX_TITLE = 120;
export const MAX_TEXT = 2000;

export class ShiftLogError extends Error {
  constructor(message: string, public status = 400) {
    super(message);
  }
}

interface LogRow {
  id: number;
  scope: ShiftLogScope;
  period: string | null;
  title: string;
  created_at: Date;
  updated_at: Date;
  created_by_name: string | null;
  entry_count?: string;
  last_entry_time?: Date | null;
}

function mapLog(r: LogRow) {
  return {
    id: r.id,
    scope: r.scope,
    period: r.period,
    title: r.title,
    createdAt: r.created_at.toISOString(),
    updatedAt: r.updated_at.toISOString(),
    createdBy: r.created_by_name,
    entryCount: r.entry_count !== undefined ? Number(r.entry_count) : undefined,
    lastEntryTime: r.last_entry_time ? r.last_entry_time.toISOString() : null,
  };
}

function cleanTitle(value: unknown): string {
  const title = typeof value === 'string' ? value.trim() : '';
  if (title.length > MAX_TITLE) throw new ShiftLogError(`Der Titel darf höchstens ${MAX_TITLE} Zeichen lang sein.`);
  return title;
}

function cleanText(value: unknown): string {
  const text = typeof value === 'string' ? value.trim() : '';
  if (!text) throw new ShiftLogError('Der Eintrag darf nicht leer sein.');
  if (text.length > MAX_TEXT) throw new ShiftLogError(`Der Eintrag darf höchstens ${MAX_TEXT} Zeichen lang sein.`);
  return text;
}

// Die Uhrzeit kommt vom Browser (wie bei Einlässen); ohne Angabe gilt die Serverzeit
function cleanTime(value: unknown): Date {
  if (value === undefined || value === null || value === '') return new Date();
  const d = new Date(String(value));
  if (isNaN(d.getTime())) throw new ShiftLogError('Ungültige Uhrzeit.');
  return d;
}

const LOG_SELECT = sql`
  SELECT l.id, l.scope, l.period, l.title, l.created_at, l.updated_at,
         NULLIF(TRIM(CONCAT(u.first_name, ' ', u.last_name)), '') AS created_by_name,
         (SELECT COUNT(*) FROM shift_log_entries e WHERE e.log_id = l.id) AS entry_count,
         (SELECT MAX(e.entry_time) FROM shift_log_entries e WHERE e.log_id = l.id) AS last_entry_time
  FROM shift_logs l
  LEFT JOIN users u ON u.id = l.created_by
`;

export async function listLogs(scope?: string, year?: string) {
  const conditions = [];
  if (scope === 'day' || scope === 'month' || scope === 'none') conditions.push(sql`l.scope = ${scope}`);
  if (year && /^\d{4}$/.test(year)) conditions.push(sql`l.period LIKE ${year + '-%'}`);
  const where = conditions.length ? sql`WHERE ${conditions.reduce((a, b) => sql`${a} AND ${b}`)}` : sql``;
  const rows = await sql<LogRow[]>`${LOG_SELECT} ${where} ORDER BY l.period DESC NULLS LAST, l.id DESC`;
  return rows.map(mapLog);
}

export async function getLog(id: number, userId: number, isAdmin: boolean) {
  const [log] = await sql<LogRow[]>`${LOG_SELECT} WHERE l.id = ${id}`;
  if (!log) throw new ShiftLogError('Protokoll nicht gefunden.', 404);

  const entries = await sql<{
    id: number; entry_time: Date; text: string; created_at: Date; edited_at: Date | null;
    created_by: number | null; author: string | null; editor: string | null;
  }[]>`
    SELECT e.id, e.entry_time, e.text, e.created_at, e.edited_at, e.created_by,
           NULLIF(TRIM(CONCAT(u.first_name, ' ', u.last_name)), '') AS author,
           NULLIF(TRIM(CONCAT(ed.first_name, ' ', ed.last_name)), '') AS editor
    FROM shift_log_entries e
    LEFT JOIN users u ON u.id = e.created_by
    LEFT JOIN users ed ON ed.id = e.edited_by
    WHERE e.log_id = ${id}
    ORDER BY e.entry_time, e.id
  `;

  return {
    ...mapLog(log),
    entries: entries.map((e) => ({
      id: e.id,
      entryTime: e.entry_time.toISOString(),
      text: e.text,
      createdAt: e.created_at.toISOString(),
      editedAt: e.edited_at ? e.edited_at.toISOString() : null,
      canDelete: isAdmin || e.created_by === userId,
      author: e.author,
      editedBy: e.editor,
    })),
  };
}

// Tag und Monat gibt es je einmal: existiert das Protokoll schon, wird es zurückgegeben (created = false)
export async function createLog(input: { scope: unknown; period?: unknown; title?: unknown }, userId: number) {
  const scope = input.scope;
  if (scope !== 'day' && scope !== 'month' && scope !== 'none') {
    throw new ShiftLogError('Ungültiger Zeitraum (day, month oder none).');
  }
  let period: string | null = null;
  if (scope === 'day') {
    period = parseDay(input.period) ?? null;
    if (!period) throw new ShiftLogError('Ungültiger Tag (erwartet yyyy-MM-dd).');
  } else if (scope === 'month') {
    period = typeof input.period === 'string' && MONTH_PATTERN.test(input.period) ? input.period : null;
    if (!period) throw new ShiftLogError('Ungültiger Monat (erwartet yyyy-MM).');
  }
  const title = cleanTitle(input.title);

  if (period) {
    const [existing] = await sql<{ id: number }[]>`SELECT id FROM shift_logs WHERE scope = ${scope} AND period = ${period}`;
    if (existing) return { id: existing.id, created: false };
  }
  const [row] = await sql<{ id: number }[]>`
    INSERT INTO shift_logs (scope, period, title, created_by)
    VALUES (${scope}, ${period}, ${title}, ${userId})
    ON CONFLICT DO NOTHING
    RETURNING id
  `;
  if (!row) {
    const [again] = await sql<{ id: number }[]>`SELECT id FROM shift_logs WHERE scope = ${scope} AND period = ${period}`;
    return { id: again.id, created: false };
  }
  return { id: row.id, created: true };
}

export async function updateLogTitle(id: number, title: unknown) {
  const clean = cleanTitle(title);
  const rows = await sql`UPDATE shift_logs SET title = ${clean}, updated_at = now() WHERE id = ${id} RETURNING id`;
  if (rows.length === 0) throw new ShiftLogError('Protokoll nicht gefunden.', 404);
}

export async function deleteLog(id: number) {
  const rows = await sql`DELETE FROM shift_logs WHERE id = ${id} RETURNING id`;
  if (rows.length === 0) throw new ShiftLogError('Protokoll nicht gefunden.', 404);
}

export async function addEntry(logId: number, input: { text: unknown; entryTime?: unknown }, userId: number) {
  const text = cleanText(input.text);
  const time = cleanTime(input.entryTime);
  const [log] = await sql`SELECT id FROM shift_logs WHERE id = ${logId}`;
  if (!log) throw new ShiftLogError('Protokoll nicht gefunden.', 404);
  const [row] = await sql<{ id: number }[]>`
    INSERT INTO shift_log_entries (log_id, entry_time, text, created_by)
    VALUES (${logId}, ${time}, ${text}, ${userId}) RETURNING id
  `;
  await sql`UPDATE shift_logs SET updated_at = now() WHERE id = ${logId}`;
  return row.id;
}

export async function updateEntry(logId: number, entryId: number, input: { text?: unknown; entryTime?: unknown }, userId: number) {
  const [current] = await sql<{ text: string; entry_time: Date }[]>`
    SELECT text, entry_time FROM shift_log_entries WHERE id = ${entryId} AND log_id = ${logId}
  `;
  if (!current) throw new ShiftLogError('Eintrag nicht gefunden.', 404);
  const text = input.text !== undefined ? cleanText(input.text) : current.text;
  const time = input.entryTime !== undefined ? cleanTime(input.entryTime) : current.entry_time;
  await sql`
    UPDATE shift_log_entries SET text = ${text}, entry_time = ${time}, edited_at = now(), edited_by = ${userId}
    WHERE id = ${entryId}
  `;
  await sql`UPDATE shift_logs SET updated_at = now() WHERE id = ${logId}`;
}

// Löschen dürfen Admins und die Person, die den Eintrag verfasst hat
export async function deleteEntry(logId: number, entryId: number, userId: number, isAdmin: boolean) {
  const [entry] = await sql<{ created_by: number | null }[]>`
    SELECT created_by FROM shift_log_entries WHERE id = ${entryId} AND log_id = ${logId}
  `;
  if (!entry) throw new ShiftLogError('Eintrag nicht gefunden.', 404);
  if (!isAdmin && entry.created_by !== userId) {
    throw new ShiftLogError('Nur der Verfasser oder ein Admin darf diesen Eintrag löschen.', 403);
  }
  await sql`DELETE FROM shift_log_entries WHERE id = ${entryId}`;
  await sql`UPDATE shift_logs SET updated_at = now() WHERE id = ${logId}`;
}
