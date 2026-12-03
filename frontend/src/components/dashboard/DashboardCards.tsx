import { useQuery } from '@tanstack/react-query';
import { statsApi } from '@/api/stats';
import { Users, ScanLine, PenLine, FlaskConical, CreditCard } from 'lucide-react';
import { cn } from '@/utils/cn';

export function DashboardCards() {
  const { data } = useQuery({
    queryKey: ['dashboard'],
    queryFn: statsApi.dashboard,
    refetchInterval: 30_000,
  });

  if (!data) return null;

  const cards = [
    {
      label: 'Heute gesamt',
      value: data.today.total,
      sub: `${data.today.scans} Scan · ${data.today.manual} Manuell`,
      icon: Users,
      color: 'text-blue-600',
      bg: 'bg-blue-50',
    },
    {
      label: 'Diese Woche',
      value: data.weekTotal,
      icon: ScanLine,
      color: 'text-violet-600',
      bg: 'bg-violet-50',
    },
    {
      label: 'Dieser Monat',
      value: data.monthTotal,
      icon: PenLine,
      color: 'text-emerald-600',
      bg: 'bg-emerald-50',
    },
    {
      label: 'Schnupper aktiv',
      value: data.trialActive,
      icon: FlaskConical,
      color: 'text-teal-600',
      bg: 'bg-teal-50',
    },
    {
      label: 'Ausweis nötig',
      value: data.newCardsNeeded,
      icon: CreditCard,
      color: 'text-amber-600',
      bg: 'bg-amber-50',
    },
  ];

  // Nur die heutigen Einlässe stehen groß da; Woche, Monat und die Kennzeichen-Zähler sind kompakt daneben
  const [today, ...others] = cards;

  return (
    <div className="flex flex-col gap-3 md:flex-row md:items-center">
      <div className="rounded-xl border border-slate-200 bg-white px-5 py-4 md:w-64 md:flex-shrink-0">
        <div className={cn('mb-2 inline-flex rounded-lg p-2', today.bg)}>
          <today.icon className={cn('h-4 w-4', today.color)} />
        </div>
        <p className={cn('text-4xl font-bold leading-none tabular-nums', today.color)}>{today.value}</p>
        <p className="mt-1.5 text-xs font-medium text-slate-600">{today.label}</p>
        {today.sub && <p className="text-xs text-slate-400">{today.sub}</p>}
      </div>

      <div className="grid flex-1 grid-cols-2 gap-2 sm:grid-cols-4">
        {others.map(({ label, value, icon: Icon, color, bg }) => (
          <div key={label} className="flex items-center gap-2.5 rounded-lg border border-slate-200 bg-white px-3 py-2">
            <div className={cn('flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-md', bg)}>
              <Icon className={cn('h-3.5 w-3.5', color)} />
            </div>
            <div className="min-w-0">
              <p className={cn('text-base font-semibold leading-tight tabular-nums', color)}>{value}</p>
              <p className="truncate text-[11px] leading-tight text-slate-500">{label}</p>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
