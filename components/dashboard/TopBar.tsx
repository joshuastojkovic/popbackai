'use client';

import { usePathname } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';
import { useClientData } from '@/contexts/ClientDataContext';
import { REACTIVATION_RATE } from '@/lib/analytics';

const pageTitles: Record<string, { title: string; subtitle: string }> = {
  '/dashboard': { title: 'Dashboard', subtitle: 'Lapsed account recovery overview' },
  '/dashboard/consultant': { title: 'AI Account Recovery Advisor', subtitle: 'Per-cohort reactivation strategies from your trade account data' },
  '/dashboard/clients': { title: 'Trade Accounts', subtitle: 'Import, review and manage your distributor accounts' },
  '/dashboard/campaigns': { title: 'Reactivation Campaigns', subtitle: 'Launch rep-signed win-back campaigns to lapsed accounts' },
  '/dashboard/reviews': { title: 'Review Booster', subtitle: 'Legacy tool — grow your online reputation' },
  '/dashboard/settings': { title: 'Settings', subtitle: 'Manage your account and preferences' },
};

export default function TopBar() {
  const pathname = usePathname();
  const { profile } = useAuth();
  const { stats } = useClientData();
  const page = pageTitles[pathname] ?? { title: 'Dashboard', subtitle: '' };

  const pipeline = stats.recoverableRevenue;

  return (
    <header className="sticky top-0 z-30 h-16 bg-white/95 backdrop-blur border-b border-slate-200 flex items-center justify-between px-6 lg:px-8 flex-shrink-0">
      <div className="lg:block hidden min-w-0">
        <h1 className="text-lg font-bold text-slate-900 leading-none">{page.title}</h1>
        <p className="text-xs text-slate-400 mt-0.5 truncate">{page.subtitle}</p>
      </div>

      <div className="flex items-center gap-4 lg:gap-6 ml-auto">
        {/* Workspace context */}
        <div className="hidden md:flex items-center gap-2 text-right">
          <div className="leading-tight">
            <div className="text-[10px] uppercase tracking-wide text-slate-400 font-semibold">Distributor</div>
            <div className="text-xs font-semibold text-slate-800 max-w-[160px] truncate">
              {profile?.business_name || 'Your organisation'}
            </div>
          </div>
        </div>

        {/* Lapsed pipeline summary */}
        <div className="hidden sm:flex items-center gap-2 px-3 py-1.5 rounded-lg bg-slate-50 border border-slate-200">
          <span className="w-1.5 h-1.5 rounded-full bg-amber-400" />
          <div className="leading-tight">
            <div className="text-[10px] uppercase tracking-wide text-slate-400 font-semibold">Lapsed pipeline</div>
            <div className="text-xs font-bold text-slate-800 tabular-nums">
              £{pipeline.toLocaleString('en-GB', { maximumFractionDigits: 0 })}
              <span className="font-normal text-slate-400"> est. {Math.round(REACTIVATION_RATE * 100)}%</span>
            </div>
          </div>
        </div>

        <div className="w-8 h-8 rounded-full bg-cobalt-100 flex items-center justify-center text-cobalt-700 text-xs font-bold">
          {profile?.full_name?.[0]?.toUpperCase() ?? profile?.email?.[0]?.toUpperCase() ?? 'U'}
        </div>
      </div>
    </header>
  );
}
