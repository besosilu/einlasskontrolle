import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { format } from 'date-fns';
import { CalendarDays, CalendarRange, Check, ClipboardList, Pencil, Plus, Trash2, X } from 'lucide-react';
import { shiftLogsApi } from '@/api/shiftLogs';
import { useAuth } from '@/context/AuthContext';
import { showToast } from '@/components/ui/Toast';
import { cn } from '@/utils/cn';
import { formatDate, formatDateTime, formatMonth, formatTime, todayIso } from '@/utils/dateUtils';
import type { ShiftLogDetail, ShiftLogEntry, ShiftLogScope, ShiftLogSummary } from '@/types';

type Filter = 'all' | ShiftLogScope;

const FILTERS: { value: Filter; label: string }[] = [
  { value: 'all', label: 'Alle' },
  { value: 'day', label: 'Tag' },
  { value: 'month', label: 'Monat' },
  { value: 'none', label: 'Ohne Datum' },
];

const SCOPE_LABEL: Record<ShiftLogScope, string> = { day: 'Tag', month: 'Monat', none: 'Ohne Datum' };

function errorMessage(err: unknown, fallback: string): string {
  return (err as { response?: { data?: { error?: string } } })?.response?.data?.error ?? fallback;
}

// datetime-local arbeitet mit lokaler Zeit ohne Zone: so wie der Browser sie anzeigt
function toLocalInput(date: Date): string {
  return format(date, "yyyy-MM-dd'T'HH:mm");
}

/** Vorgabe für die Uhrzeit eines neuen Eintrags: jetzt; bei einem Tagesprotokoll für einen anderen Tag dieser Tag mit der aktuellen Uhrzeit. */
function defaultTime(log: ShiftLogSummary): string {
  const now = new Date();
  if (log.scope === 'day' && log.period && log.period !== todayIso()) {
    return `${log.period}T${format(now, 'HH:mm')}`;
  }
  return toLocalInput(now);
}

function logLabel(log: ShiftLogSummary): string {
  if (log.scope === 'day' && log.period) return formatDate(log.period);
  if (log.scope === 'month' && log.period) return formatMonth(log.period);
  return log.title || 'Ohne Datum';
}

export function ShiftLogPage() {
  const queryClient = useQueryClient();
  const [filter, setFilter] = useState<Filter>('all');
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [creating, setCreating] = useState(false);

  const { data: logs = [], isLoading } = useQuery({
    queryKey: ['shift-logs', filter],
    queryFn: () => shiftLogsApi.list(filter === 'all' ? undefined : { scope: filter }),
  });

  const createMutation = useMutation({
    mutationFn: shiftLogsApi.create,
    onSuccess: ({ id, created }) => {
      if (!created) showToast('info', 'Dieses Protokoll gibt es schon - es wurde geöffnet.');
      setSelectedId(id);
      setCreating(false);
      queryClient.invalidateQueries({ queryKey: ['shift-logs'] });
    },
    onError: (err) => showToast('error', errorMessage(err, 'Protokoll konnte nicht angelegt werden.')),
  });

  return (
    <div className="mx-auto max-w-6xl space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-800">Schichtprotokoll</h1>
          <p className="text-xs text-slate-400">Notizen mit Uhrzeit pro Tag, Monat oder ohne Datum - bearbeitbar und für alle einsehbar.</p>
        </div>
        <div className="flex gap-2">
          <button
            onClick={() => createMutation.mutate({ scope: 'day', period: todayIso() })}
            className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50"
          >
            <CalendarDays className="h-4 w-4" />
            Protokoll heute
          </button>
          <button
            onClick={() => setCreating((c) => !c)}
            className="flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-2 text-sm font-medium text-white transition-colors hover:bg-blue-700"
          >
            <Plus className="h-4 w-4" />
            Neues Protokoll
          </button>
        </div>
      </div>

      {creating && <NewLogForm onCreate={(data) => createMutation.mutate(data)} onCancel={() => setCreating(false)} busy={createMutation.isPending} />}

      <div className="grid items-start gap-4 lg:grid-cols-[18rem_1fr]">
        <div className="rounded-xl border border-slate-200 bg-white">
          <div className="flex gap-1 border-b border-slate-100 p-2">
            {FILTERS.map((f) => (
              <button
                key={f.value}
                onClick={() => setFilter(f.value)}
                className={cn(
                  'flex-1 rounded-md px-2 py-1 text-xs font-medium transition-colors',
                  filter === f.value ? 'bg-slate-100 text-slate-800' : 'text-slate-500 hover:text-slate-700'
                )}
              >
                {f.label}
              </button>
            ))}
          </div>

          {isLoading ? (
            <p className="py-8 text-center text-xs text-slate-400">Lädt…</p>
          ) : logs.length === 0 ? (
            <p className="px-4 py-8 text-center text-xs text-slate-400">Noch kein Protokoll. Mit „Protokoll heute“ geht es los.</p>
          ) : (
            <ul className="max-h-[calc(100vh-18rem)] divide-y divide-slate-50 overflow-y-auto">
              {logs.map((log) => (
                <li key={log.id}>
                  <button
                    onClick={() => setSelectedId(log.id)}
                    className={cn(
                      'flex w-full items-start gap-3 px-4 py-2.5 text-left transition-colors hover:bg-slate-50',
                      selectedId === log.id && 'bg-blue-50 hover:bg-blue-50'
                    )}
                  >
                    {log.scope === 'month' ? (
                      <CalendarRange className="mt-0.5 h-4 w-4 flex-shrink-0 text-slate-400" />
                    ) : log.scope === 'day' ? (
                      <CalendarDays className="mt-0.5 h-4 w-4 flex-shrink-0 text-slate-400" />
                    ) : (
                      <ClipboardList className="mt-0.5 h-4 w-4 flex-shrink-0 text-slate-400" />
                    )}
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium text-slate-800">{logLabel(log)}</span>
                      <span className="block truncate text-xs text-slate-400">
                        {log.scope !== 'none' && log.title ? `${log.title} · ` : ''}
                        {log.entryCount} {log.entryCount === 1 ? 'Eintrag' : 'Einträge'}
                        {log.lastEntryTime ? ` · zuletzt ${formatDateTime(log.lastEntryTime)}` : ''}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        {selectedId ? (
          <LogDetail key={selectedId} id={selectedId} onDeleted={() => setSelectedId(null)} />
        ) : (
          <div className="rounded-xl border border-dashed border-slate-200 bg-white px-6 py-16 text-center text-sm text-slate-400">
            Wähle links ein Protokoll oder lege ein neues an.
          </div>
        )}
      </div>
    </div>
  );
}

function NewLogForm({
  onCreate,
  onCancel,
  busy,
}: {
  onCreate: (data: { scope: ShiftLogScope; period?: string; title?: string }) => void;
  onCancel: () => void;
  busy: boolean;
}) {
  const [scope, setScope] = useState<ShiftLogScope>('day');
  const [day, setDay] = useState(todayIso());
  const [month, setMonth] = useState(todayIso().slice(0, 7));
  const [title, setTitle] = useState('');

  const period = scope === 'day' ? day : scope === 'month' ? month : undefined;
  const valid = scope === 'none' ? title.trim().length > 0 : !!period;

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (valid) onCreate({ scope, period, title: title.trim() });
      }}
      className="flex flex-wrap items-end gap-3 rounded-xl border border-slate-200 bg-white p-4"
    >
      <div>
        <p className="mb-1 text-xs font-medium text-slate-500">Bezug</p>
        <div className="flex gap-1 rounded-lg bg-slate-100 p-1">
          {(['day', 'month', 'none'] as const).map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setScope(s)}
              className={cn(
                'rounded-md px-3 py-1 text-xs font-medium transition-colors',
                scope === s ? 'bg-white text-slate-800 shadow-sm' : 'text-slate-500 hover:text-slate-700'
              )}
            >
              {SCOPE_LABEL[s]}
            </button>
          ))}
        </div>
      </div>

      {scope !== 'none' && (
        <label className="text-xs font-medium text-slate-500">
          {scope === 'day' ? 'Tag' : 'Monat'}
          <input
            type={scope === 'day' ? 'date' : 'month'}
            value={scope === 'day' ? day : month}
            onChange={(e) => (scope === 'day' ? setDay(e.target.value) : setMonth(e.target.value))}
            className="mt-1 block rounded-lg border border-slate-200 px-2.5 py-1.5 text-sm text-slate-700 focus:outline-none focus:ring-1 focus:ring-blue-500"
          />
        </label>
      )}

      <label className="min-w-[14rem] flex-1 text-xs font-medium text-slate-500">
        Titel {scope === 'none' ? '' : '(optional)'}
        <input
          type="text"
          value={title}
          maxLength={120}
          onChange={(e) => setTitle(e.target.value)}
          placeholder={scope === 'none' ? 'z. B. Besonderheiten Schwimmhalle' : 'z. B. Spätschicht'}
          className="mt-1 block w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-sm text-slate-700 focus:outline-none focus:ring-1 focus:ring-blue-500"
        />
      </label>

      <div className="flex gap-2">
        <button
          type="submit"
          disabled={!valid || busy}
          className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-blue-700 disabled:opacity-50"
        >
          Anlegen
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-600 transition-colors hover:bg-slate-50"
        >
          Abbrechen
        </button>
      </div>
    </form>
  );
}

function LogDetail({ id, onDeleted }: { id: number; onDeleted: () => void }) {
  const queryClient = useQueryClient();
  const { isAdmin } = useAuth();

  const { data: log, isLoading } = useQuery({
    queryKey: ['shift-log', id],
    queryFn: () => shiftLogsApi.get(id),
    refetchInterval: 30_000,
  });

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ['shift-log', id] });
    queryClient.invalidateQueries({ queryKey: ['shift-logs'] });
  };

  const removeMutation = useMutation({
    mutationFn: () => shiftLogsApi.remove(id),
    onSuccess: () => {
      showToast('success', 'Protokoll gelöscht.');
      queryClient.invalidateQueries({ queryKey: ['shift-logs'] });
      onDeleted();
    },
    onError: (err) => showToast('error', errorMessage(err, 'Löschen fehlgeschlagen.')),
  });

  if (isLoading || !log) {
    return <div className="rounded-xl border border-slate-200 bg-white py-16 text-center text-sm text-slate-400">Lädt…</div>;
  }

  return (
    <div className="rounded-xl border border-slate-200 bg-white">
      <LogHeader log={log} onChanged={refresh} />

      {log.entries.length === 0 ? (
        <p className="px-5 py-10 text-center text-sm text-slate-400">Noch keine Einträge. Schreibe unten den ersten.</p>
      ) : (
        <ol className="divide-y divide-slate-50">
          {log.entries.map((entry) => (
            <EntryRow key={entry.id} log={log} entry={entry} onChanged={refresh} />
          ))}
        </ol>
      )}

      <Composer log={log} onAdded={refresh} />

      {isAdmin && (
        <div className="border-t border-slate-100 px-5 py-3 text-right">
          <button
            onClick={() => {
              if (window.confirm('Dieses Protokoll mit allen Einträgen endgültig löschen?')) removeMutation.mutate();
            }}
            className="inline-flex items-center gap-1.5 text-xs text-slate-400 transition-colors hover:text-red-500"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Protokoll löschen
          </button>
        </div>
      )}
    </div>
  );
}

function LogHeader({ log, onChanged }: { log: ShiftLogDetail; onChanged: () => void }) {
  const [title, setTitle] = useState(log.title);
  useEffect(() => setTitle(log.title), [log.title]);

  const renameMutation = useMutation({
    mutationFn: (value: string) => shiftLogsApi.rename(log.id, value),
    onSuccess: onChanged,
    onError: (err) => showToast('error', errorMessage(err, 'Titel konnte nicht gespeichert werden.')),
  });

  const saveTitle = () => {
    const value = title.trim();
    if (value !== log.title) renameMutation.mutate(value);
  };

  return (
    <div className="border-b border-slate-100 px-5 py-4">
      <p className="text-xs text-slate-400">
        {SCOPE_LABEL[log.scope]}
        {log.createdBy ? ` · angelegt von ${log.createdBy}` : ''}
      </p>
      <h2 className="text-lg font-semibold text-slate-800">{logLabel({ ...log, title: log.scope === 'none' ? log.title : '' })}</h2>
      <input
        type="text"
        value={title}
        maxLength={120}
        onChange={(e) => setTitle(e.target.value)}
        onBlur={saveTitle}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur();
        }}
        placeholder="Titel hinzufügen"
        aria-label="Titel des Protokolls"
        className="mt-1 w-full rounded-md border border-transparent px-1 py-0.5 text-sm text-slate-600 placeholder:text-slate-300 hover:border-slate-200 focus:border-slate-300 focus:outline-none"
      />
    </div>
  );
}

function EntryRow({ log, entry, onChanged }: { log: ShiftLogDetail; entry: ShiftLogEntry; onChanged: () => void }) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(entry.text);
  const [time, setTime] = useState(toLocalInput(new Date(entry.entryTime)));

  const saveMutation = useMutation({
    mutationFn: () => shiftLogsApi.updateEntry(log.id, entry.id, { text, entryTime: new Date(time).toISOString() }),
    onSuccess: () => {
      setEditing(false);
      onChanged();
    },
    onError: (err) => showToast('error', errorMessage(err, 'Eintrag konnte nicht gespeichert werden.')),
  });

  const deleteMutation = useMutation({
    mutationFn: () => shiftLogsApi.deleteEntry(log.id, entry.id),
    onSuccess: onChanged,
    onError: (err) => showToast('error', errorMessage(err, 'Eintrag konnte nicht gelöscht werden.')),
  });

  if (editing) {
    return (
      <li className="space-y-2 bg-slate-50 px-5 py-3">
        <input
          type="datetime-local"
          value={time}
          onChange={(e) => setTime(e.target.value)}
          className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-sm text-slate-700 focus:outline-none focus:ring-1 focus:ring-blue-500"
        />
        <textarea
          value={text}
          maxLength={2000}
          rows={3}
          onChange={(e) => setText(e.target.value)}
          className="block w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-800 focus:outline-none focus:ring-1 focus:ring-blue-500"
        />
        <div className="flex gap-2">
          <button
            onClick={() => saveMutation.mutate()}
            disabled={!text.trim() || !time || saveMutation.isPending}
            className="flex items-center gap-1 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50"
          >
            <Check className="h-3.5 w-3.5" />
            Speichern
          </button>
          <button
            onClick={() => {
              setEditing(false);
              setText(entry.text);
              setTime(toLocalInput(new Date(entry.entryTime)));
            }}
            className="flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-white"
          >
            <X className="h-3.5 w-3.5" />
            Abbrechen
          </button>
        </div>
      </li>
    );
  }

  return (
    <li className="group flex gap-4 px-5 py-3">
      <div className="w-14 flex-shrink-0 text-right">
        <p className="text-sm font-semibold tabular-nums text-slate-800">{formatTime(entry.entryTime)}</p>
        {log.scope !== 'day' && <p className="text-[11px] tabular-nums text-slate-400">{formatDate(entry.entryTime)}</p>}
      </div>
      <div className="min-w-0 flex-1">
        <p className="whitespace-pre-wrap break-words text-sm text-slate-800">{entry.text}</p>
        <p className="mt-0.5 text-xs text-slate-400">
          {entry.author ?? 'unbekannt'}
          {entry.editedAt && ` · bearbeitet${entry.editedBy ? ` von ${entry.editedBy}` : ''} ${formatDateTime(entry.editedAt)}`}
        </p>
      </div>
      <div className="flex flex-shrink-0 items-start gap-1 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
        <button
          onClick={() => setEditing(true)}
          title="Eintrag bearbeiten"
          className="rounded p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
        >
          <Pencil className="h-3.5 w-3.5" />
        </button>
        {entry.canDelete && (
          <button
            onClick={() => {
              if (window.confirm('Diesen Eintrag löschen?')) deleteMutation.mutate();
            }}
            title="Eintrag löschen"
            className="rounded p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-500"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        )}
      </div>
    </li>
  );
}

// Neuer Eintrag: Uhrzeit wird automatisch mit dem aktuellen Zeitpunkt vorbelegt und lässt sich anpassen
function Composer({ log, onAdded }: { log: ShiftLogDetail; onAdded: () => void }) {
  const [text, setText] = useState('');
  const [time, setTime] = useState(() => defaultTime(log));

  const addMutation = useMutation({
    mutationFn: () => shiftLogsApi.addEntry(log.id, { text, entryTime: new Date(time).toISOString() }),
    onSuccess: () => {
      setText('');
      setTime(defaultTime(log));
      onAdded();
    },
    onError: (err) => showToast('error', errorMessage(err, 'Eintrag konnte nicht gespeichert werden.')),
  });

  const submit = () => {
    if (text.trim() && time && !addMutation.isPending) addMutation.mutate();
  };

  return (
    <div className="space-y-2 border-t border-slate-100 bg-slate-50/60 px-5 py-4">
      <p className="text-xs font-semibold text-slate-600">Neuer Eintrag</p>
      <textarea
        value={text}
        maxLength={2000}
        rows={3}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) submit();
        }}
        placeholder="Was ist passiert? (Strg+Enter zum Speichern)"
        className="block w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 focus:outline-none focus:ring-1 focus:ring-blue-500"
      />
      <div className="flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-2 text-xs text-slate-500">
          Uhrzeit
          <input
            type="datetime-local"
            value={time}
            onChange={(e) => setTime(e.target.value)}
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm text-slate-700 focus:outline-none focus:ring-1 focus:ring-blue-500"
          />
        </label>
        <button type="button" onClick={() => setTime(defaultTime(log))} className="text-xs text-blue-600 hover:underline">
          Jetzt
        </button>
        <button
          onClick={(e) => {
            submit();
            e.currentTarget.blur();
          }}
          disabled={!text.trim() || !time || addMutation.isPending}
          className="ml-auto flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-blue-700 disabled:opacity-50"
        >
          <Plus className="h-4 w-4" />
          Eintrag hinzufügen
        </button>
      </div>
    </div>
  );
}
