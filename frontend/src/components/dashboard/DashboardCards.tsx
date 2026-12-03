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

  // Eine Karte: links die große Zahl der heutigen Einlässe, rechts davon durch eine Linie getrennt
  // die kleineren Zähler (Woche, Monat, Kennzeichen)
  const [today, ...others] = cards;

  return (
    <div className="flex flex-col gap-4 rounded-xl border border-slate-200 bg-white px-6 py-4 md:flex-row md:items-center md:gap-8">
      <div className="flex items-center gap-4 md:flex-shrink-0">
        <div className={cn('flex h-12 w-12 items-center justify-center rounded-xl', today.bg)}>
          <today.icon className={cn('h-6 w-6', today.color)} />
        </div>
        <div>
          <p className="text-xs font-medium text-slate-500">{today.label}</p>
          <p className={cn('text-5xl font-bold leading-none tabular-nums', today.color)}>{today.value}</p>
          {today.sub && <p className="mt-1 text-xs text-slate-400">{today.sub}</p>}
        </div>
      </div>

      <dl className="grid flex-1 grid-cols-2 gap-x-6 gap-y-3 border-t border-slate-100 pt-4 sm:grid-cols-4 md:border-l md:border-t-0 md:pl-8 md:pt-0">
        {others.map(({ label, value, icon: Icon, color }) => (
          <div key={label}>
            <dt className="flex items-center gap-1.5 text-[11px] text-slate-500">
              <Icon className={cn('h-3.5 w-3.5', color)} />
              {label}
            </dt>
            <dd className="mt-0.5 text-lg font-semibold tabular-nums text-slate-800">{value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
