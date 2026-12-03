import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { format } from 'date-fns';
import { de } from 'date-fns/locale';
import { reportsApi } from '@/api/reports';
import { backupApi } from '@/api/backup';
import { formatDateTime } from '@/utils/dateUtils';
import { showToast } from '@/components/ui/Toast';
import { cn } from '@/utils/cn';
import { useAuth } from '@/context/AuthContext';
import { Landmark, Download, RefreshCw, Database, Eye } from 'lucide-react';
import type { MonthlyReport, ReportFlag } from '@/types';

const FLAG_LABELS: Record<ReportFlag, string> = {
  trainer: 'Übungsleiter',
  new_card: 'Neuer Ausweis',
  trial: 'Schnupper-Training',
  pre_swim: 'Vorschwimmen',
};

export function ReportsPage() {
  const { isAdmin } = useAuth();
  const [tab, setTab] = useState<'finanzamt' | 'backup'>('finanzamt');

  const tabs = [
    { key: 'finanzamt' as const, label: 'Auswertungen', icon: Landmark },
    ...(isAdmin ? [{ key: 'backup' as const, label: 'Sicherung', icon: Database }] : []),
  ];

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <h1 className="text-xl font-semibold text-slate-800">Berichte &amp; Export</h1>

      {tabs.length > 1 && (
        <div className="flex w-fit gap-1 rounded-lg bg-slate-100 p-1">
          {tabs.map(({ key, label, icon: Icon }) => (
            <button
              key={key}
              onClick={() => setTab(key)}
              className={cn(
                'flex items-center gap-2 rounded-md px-4 py-2 text-sm font-medium transition-colors',
                tab === key ? 'bg-white text-slate-800 shadow-sm' : 'text-slate-500 hover:text-slate-700'
              )}
            >
              <Icon className="h-4 w-4" />
              {label}
            </button>
          ))}
        </div>
      )}

      {tab === 'finanzamt' && <FinanzamtTab />}
      {tab === 'backup' && isAdmin && <BackupTab />}
    </div>
  );
}

// Zeile des Parameter-Formulars: links die Bezeichnung, rechts die Einstellung samt Hinweis
function FormRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-x-4 gap-y-2 px-4 py-3 sm:grid-cols-[7rem_1fr] sm:items-center">
      <p className="text-xs font-medium text-slate-500">{label}</p>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">{children}</div>
    </div>
  );
}

function Segmented<T extends string>({
  value,
  onChange,
  options,
}: {
  value: T;
  onChange: (value: T) => void;
  options: { value: T; label: string }[];
}) {
  return (
    <div className="flex gap-1 rounded-lg bg-slate-100 p-1">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          onClick={() => onChange(o.value)}
          className={cn(
            'rounded-md px-3 py-1 text-xs font-medium transition-colors',
            value === o.value ? 'bg-white text-slate-800 shadow-sm' : 'text-slate-500 hover:text-slate-700'
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

// ─── Finanzamt-Berichte Tab ──────────────────────────────────────────────────

function FinanzamtTab() {
  const queryClient = useQueryClient();
  const [scope, setScope] = useState<'month' | 'year' | 'range'>('month');
  const [periodTo, setPeriodTo] = useState('');
  const [countsOnly, setCountsOnly] = useState(false);
  const [period, setPeriod] = useState('');
  const [format, setFormat] = useState<'xlsx' | 'csv' | 'md' | 'pdf'>('xlsx');
  const [flags, setFlags] = useState<ReportFlag[]>([]);
  const [openFolder, setOpenFolder] = useState<string | null>(null);

  const { data: reports = [], isLoading } = useQuery({
    queryKey: ['monthly-reports'],
    queryFn: reportsApi.list,
  });

  const generateMutation = useMutation({
    mutationFn: () => reportsApi.generate(scope, format, flags, period || undefined, scope === 'range' ? periodTo || undefined : undefined, countsOnly),
    onSuccess: () => {
      showToast('success', format === 'xlsx' ? 'Bericht erzeugt (Excel).' : format === 'pdf' ? 'Bericht erzeugt (PDF).' : 'Bericht erzeugt (Ordner mit Dateien).');
      queryClient.invalidateQueries({ queryKey: ['monthly-reports'] });
    },
    onError: (err) =>
      showToast('error', (err as { response?: { data?: { error?: string } } })?.response?.data?.error ?? 'Bericht konnte nicht erzeugt werden.'),
  });

  // Erzeugt den Bericht mit denselben Einstellungen (Zeitraum, Format, Kennzeichen) neu aus den aktuellen Daten
  const refreshMutation = useMutation({
    mutationFn: (r: MonthlyReport) => reportsApi.generate(r.scope, r.format, r.flags, r.period, r.periodTo ?? undefined, r.countsOnly),
    onSuccess: () => {
      showToast('success', 'Bericht aktualisiert.');
      queryClient.invalidateQueries({ queryKey: ['monthly-reports'] });
    },
    onError: () => showToast('error', 'Bericht konnte nicht aktualisiert werden.'),
  });

  async function viewPdf(filename: string) {
    try {
      const blob = await reportsApi.view(filename);
      window.open(URL.createObjectURL(blob), '_blank');
    } catch {
      showToast('error', 'PDF konnte nicht geöffnet werden.');
    }
  }

  async function download(filename: string, file?: string) {
    try {
      const { blob, filename: name } = await reportsApi.download(filename, file);
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = name;
      link.click();
      URL.revokeObjectURL(url);
    } catch {
      showToast('error', 'Download fehlgeschlagen.');
    }
  }

  return (
    <div className="rounded-xl border border-slate-200 bg-white">
      <div className="border-b border-slate-100 px-5 py-4">
        <p className="text-sm font-semibold text-slate-700">Auswertungen erzeugen</p>
        <p className="mt-0.5 text-xs text-slate-400">
          Besucherzahlen als Excel-Datei oder als Ordner mit CSV- bzw. Markdown-Dateien (eine Datei pro Tabellenblatt, beginnend
          mit einer Statistikzeile). Alles liegt im Ordner <span className="font-mono">reports/</span>. Der Monatsbericht zum
          Monatswechsel entsteht automatisch als Excel.
        </p>

        <div className="mt-4 divide-y divide-slate-100 rounded-lg border border-slate-100">
          <FormRow label="Zeitraum">
            <Segmented
              value={scope}
              onChange={(v) => { setScope(v); setPeriod(''); setPeriodTo(''); }}
              options={[
                { value: 'month', label: 'Monat' },
                { value: 'year', label: 'Jahr' },
                { value: 'range', label: 'Von – bis' },
              ]}
            />
            <div className="flex flex-wrap items-center gap-2">
              {scope === 'range' ? (
                <>
                  <input
                    type="month"
                    aria-label="Von Monat"
                    value={period}
                    max={periodTo || undefined}
                    onChange={(e) => setPeriod(e.target.value)}
                    className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-sm text-slate-700 focus:outline-none focus:ring-1 focus:ring-blue-500"
                  />
                  <span className="text-xs text-slate-400">bis</span>
                  <input
                    type="month"
                    aria-label="Bis Monat"
                    value={periodTo}
                    min={period || undefined}
                    onChange={(e) => setPeriodTo(e.target.value)}
                    className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-sm text-slate-700 focus:outline-none focus:ring-1 focus:ring-blue-500"
                  />
                </>
              ) : scope === 'month' ? (
                <input
                  type="month"
                  aria-label="Monat"
                  value={period}
                  onChange={(e) => setPeriod(e.target.value)}
                  className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-sm text-slate-700 focus:outline-none focus:ring-1 focus:ring-blue-500"
                />
              ) : (
                <input
                  type="number"
                  aria-label="Jahr"
                  value={period}
                  onChange={(e) => setPeriod(e.target.value)}
                  placeholder={`${new Date().getFullYear() - 1}`}
                  className="w-24 rounded-lg border border-slate-200 px-2.5 py-1.5 text-sm text-slate-700 focus:outline-none focus:ring-1 focus:ring-blue-500"
                />
              )}
              <span className="text-xs text-slate-400">
                {scope === 'month'
                  ? 'leer = letzter abgeschlossener Monat'
                  : scope === 'year'
                  ? 'leer = Vorjahr'
                  : 'leer = Jahresbeginn bis letzter abgeschlossener Monat'}
              </span>
            </div>
          </FormRow>

          <FormRow label="Format">
            <Segmented
              value={format}
              onChange={setFormat}
              options={[
                { value: 'xlsx', label: 'Excel' },
                { value: 'csv', label: 'CSV' },
                { value: 'md', label: 'Markdown' },
                { value: 'pdf', label: 'PDF' },
              ]}
            />
          </FormRow>

          <FormRow label="Mitglieder">
            <fieldset className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
              <legend className="sr-only">Nur Mitglieder mit diesem Kennzeichen</legend>
              {(Object.keys(FLAG_LABELS) as ReportFlag[]).map((f) => (
                <label key={f} className="flex cursor-pointer items-center gap-1.5 text-sm text-slate-600">
                  <input
                    type="checkbox"
                    checked={flags.includes(f)}
                    onChange={(e) => setFlags((cur) => (e.target.checked ? [...cur, f] : cur.filter((x) => x !== f)))}
                    className="h-4 w-4 rounded border-slate-300"
                  />
                  {FLAG_LABELS[f]}
                </label>
              ))}
            </fieldset>
            <span className="text-xs text-slate-400">
              {flags.length === 0 ? 'Keine Auswahl = alle Mitglieder' : 'Nur Mitglieder mit mindestens einem der gewählten Kennzeichen'}
            </span>
          </FormRow>

          <FormRow label="Inhalt">
            <label className="flex cursor-pointer items-center gap-1.5 text-sm text-slate-600">
              <input
                type="checkbox"
                checked={countsOnly}
                onChange={(e) => setCountsOnly(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300"
              />
              Nur Anzahl pro Scan-Tag
            </label>
            <span className="text-xs text-slate-400">
              {countsOnly ? 'Ohne Namen: pro Scan-Tag die Zahl der Mitglieder' : 'Mit Namen: Mitgliedsnummer, Name, Vorname'}
            </span>
          </FormRow>
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-slate-500">
            <span className="font-medium text-slate-600">Wird erzeugt: </span>
            {[
              scope === 'month' ? `Monat ${period || '(letzter abgeschlossener)'}` : scope === 'year' ? `Jahr ${period || new Date().getFullYear() - 1}` : `${period || 'Jahresbeginn'} bis ${periodTo || 'letzter abgeschlossener Monat'}`,
              format === 'xlsx' ? 'Excel' : format === 'csv' ? 'CSV' : format === 'pdf' ? 'PDF' : 'Markdown',
              flags.length ? flags.map((f) => FLAG_LABELS[f]).join(' + ') : 'alle Mitglieder',
              countsOnly ? 'nur Anzahl' : 'mit Namen',
            ].join(' · ')}
          </p>
          <button
            onClick={() => generateMutation.mutate()}
            disabled={generateMutation.isPending}
            className="flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-blue-700 disabled:opacity-50"
          >
            <RefreshCw className={cn('h-4 w-4', generateMutation.isPending && 'animate-spin')} />
            Jetzt erzeugen
          </button>
        </div>
      </div>

      <p className="border-b border-slate-100 px-5 py-2.5 text-xs font-semibold text-slate-500">Erzeugte Auswertungen</p>

      {isLoading ? (
        <div className="flex justify-center py-12">
          <div className="h-6 w-6 animate-spin rounded-full border-2 border-slate-200 border-t-blue-500" />
        </div>
      ) : reports.length === 0 ? (
        <p className="py-12 text-center text-sm text-slate-400">Noch keine Berichte vorhanden</p>
      ) : (
        <div className="divide-y divide-slate-50">
          {reports.map((r) => (
            <div key={r.filename}>
              <div className="flex items-center gap-4 px-5 py-3">
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-slate-800">
                    {r.scope === 'range' ? `${r.period} bis ${r.periodTo}` : r.period}
                    <span className="ml-2 text-xs font-normal text-slate-400">
                      {r.scope === 'year' ? 'Jahr' : r.scope === 'range' ? 'Zeitraum' : 'Monat'}{r.flags.length ? ` · ${r.flags.map((f) => FLAG_LABELS[f]).join(', ')}` : ''}{r.countsOnly ? ' · nur Anzahl' : ''} · {r.format === 'csv' ? 'CSV' : r.format === 'md' ? 'Markdown' : r.format === 'pdf' ? 'PDF' : 'Excel'}
                    </span>
                  </p>
                  <p className="text-xs text-slate-400">
                    {r.format === 'csv' || r.format === 'md' ? `Ordner ${r.filename}/ · ${r.files.length} Dateien · ` : ''}
                    {(r.sizeBytes / 1024).toFixed(1)} KB
                  </p>
                </div>
                <button
                  onClick={() => refreshMutation.mutate(r)}
                  disabled={refreshMutation.isPending}
                  title="Mit den aktuellen Daten neu erzeugen"
                  className="flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-50 disabled:opacity-50"
                >
                  <RefreshCw
                    className={cn('h-3.5 w-3.5', refreshMutation.isPending && refreshMutation.variables?.filename === r.filename && 'animate-spin')}
                  />
                  Aktualisieren
                </button>
                {r.format === 'xlsx' || r.format === 'pdf' ? (
                  <>
                  {r.format === 'pdf' && (
                    <button
                      onClick={() => viewPdf(r.filename)}
                      title="PDF im Browser ansehen"
                      className="flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-50"
                    >
                      <Eye className="h-3.5 w-3.5" />
                      Ansehen
                    </button>
                  )}
                  <button
                    onClick={() => download(r.filename)}
                    title="Herunterladen"
                    className="flex items-center gap-1.5 rounded p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600 transition-colors"
                  >
                    <Download className="h-4 w-4" />
                  </button>
                  </>
                ) : (
                  <button
                    onClick={() => setOpenFolder(openFolder === r.filename ? null : r.filename)}
                    className="rounded px-2 py-1 text-xs text-slate-500 hover:bg-slate-100"
                  >
                    {openFolder === r.filename ? 'Dateien ausblenden' : 'Dateien anzeigen'}
                  </button>
                )}
              </div>
              {(r.format === 'csv' || r.format === 'md') && openFolder === r.filename && (
                <ul className="bg-slate-50 px-5 py-2">
                  {r.files.map((f) => (
                    <li key={f} className="flex items-center justify-between py-1 text-xs text-slate-600">
                      <span className="font-mono">{f}</span>
                      <button
                        onClick={() => download(r.filename, f)}
                        title="Herunterladen"
                        className="rounded p-1 text-slate-400 hover:bg-slate-200 hover:text-slate-600"
                      >
                        <Download className="h-3.5 w-3.5" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ─── Backup-Sicherung Tab ────────────────────────────────────────────────────

function BackupTab() {
  const queryClient = useQueryClient();

  const { data: backups = [], isLoading } = useQuery({
    queryKey: ['backups'],
    queryFn: backupApi.list,
  });

  const generateMutation = useMutation({
    mutationFn: () => backupApi.generate(),
    onSuccess: () => {
      showToast('success', 'Sicherung erzeugt.');
      queryClient.invalidateQueries({ queryKey: ['backups'] });
    },
    onError: () => showToast('error', 'Sicherung konnte nicht erzeugt werden.'),
  });

  async function download(filename: string) {
    try {
      const { blob, filename: name } = await backupApi.download(filename);
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = name;
      link.click();
      URL.revokeObjectURL(url);
    } catch {
      showToast('error', 'Download fehlgeschlagen.');
    }
  }

  return (
    <div className="rounded-xl border border-slate-200 bg-white">
      <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
        <div>
          <p className="text-sm font-semibold text-slate-700">Zentrale Backup-Sicherung (JSON)</p>
          <p className="text-xs text-slate-400 mt-0.5">
            Strukturierter Datenexport (Mitglieder, Einträge) für den MCP-Import in eine zentrale Sicherungs-DB.
            Kein Ersatz für reguläre <span className="font-mono">pg_dump</span>-Backups, nur manuell erzeugbar.
          </p>
        </div>
        <button
          onClick={() => generateMutation.mutate()}
          disabled={generateMutation.isPending}
          className="flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 transition-colors disabled:opacity-50 flex-shrink-0"
        >
          <RefreshCw className={cn('h-3.5 w-3.5', generateMutation.isPending && 'animate-spin')} />
          Jetzt erzeugen
        </button>
      </div>

      {isLoading ? (
        <div className="flex justify-center py-12">
          <div className="h-6 w-6 animate-spin rounded-full border-2 border-slate-200 border-t-blue-500" />
        </div>
      ) : backups.length === 0 ? (
        <p className="py-12 text-center text-sm text-slate-400">Noch keine Sicherungen vorhanden</p>
      ) : (
        <div className="divide-y divide-slate-50">
          {backups.map((b) => (
            <div key={b.filename} className="flex items-center gap-4 px-5 py-3">
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium text-slate-800 truncate">{b.filename}</p>
                <p className="text-xs text-slate-400">
                  {(b.sizeBytes / 1024).toFixed(1)} KB · {formatDateTime(b.createdAt)}
                </p>
              </div>
              <button
                onClick={() => download(b.filename)}
                title="Herunterladen"
                className="flex items-center gap-1.5 rounded p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600 transition-colors"
              >
                <Download className="h-4 w-4" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
