'use client';

import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useClientData } from '@/contexts/ClientDataContext';
import { REACTIVATION_RATE } from '@/lib/analytics';
import { Search, Plus } from 'lucide-react';

const pageTitles: Record<string, { title: string; subtitle?: string }> = {
  '/dashboard': { title: 'Command Overview' },
  '/dashboard/consultant': { title: 'Recovery Advisor' },
  '/dashboard/clients': { title: 'Trade Accounts' },
  '/dashboard/campaigns': { title: 'Campaigns' },
  '/dashboard/suppression': { title: 'Suppression List' },
  '/dashboard/reviews': { title: 'Review Booster' },
  '/dashboard/settings': { title: 'Settings' },
};

export default function TopBar() {
  const pathname = usePathname();
  const router = useRouter();
  const { user } = useAuth();
  const { stats } = useClientData();
  const [search, setSearch] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchResults, setSearchResults] = useState<string[]>([]);
  const page = pageTitles[pathname] ?? { title: 'Command Overview' };

  // ⌘K / Ctrl+K focuses search
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        document.getElementById('global-search')?.focus();
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, []);

  // Live client-side search over company / SKU / rep from shared data
  const { clients } = useClientData();
  useEffect(() => {
    if (search.trim().length < 2) {
      setSearchResults([]);
      return;
    }
    const q = search.trim().toLowerCase();
    const matches = clients
      .filter(c =>
        (c.company_name ?? c.name ?? '').toLowerCase().includes(q) ||
        (c.last_sku_or_category ?? '').toLowerCase().includes(q) ||
        (c.rep_name ?? '').toLowerCase().includes(q)
      )
      .slice(0, 6)
      .map(c => c.company_name ?? c.name);
    setSearchResults(matches);
  }, [search, clients]);

  const pipeline = stats.recoverableRevenue;

  return (
    <header className="sticky top-0 z-30 h-[60px] bg-white border-b border-[#E3E0D8] flex items-center gap-4 px-4 lg:px-6 flex-shrink-0">
      {/* Breadcrumb / title */}
      <div className="flex items-center gap-1.5 min-w-0 flex-shrink-0">
        <span className="micro-label text-[#5C646D] hidden sm:inline">Trade Ops</span>
        <span className="text-[#E3E0D8] hidden sm:inline">/</span>
        <h1 className="font-display font-bold text-[15px] text-[#14191F] tracking-tight truncate">{page.title}</h1>
      </div>

      {/* Global search */}
      <div className="relative flex-1 max-w-md hidden md:block">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-[#8A94A0]" />
        <input
          id="global-search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          onFocus={() => setSearchOpen(true)}
          onBlur={() => setTimeout(() => setSearchOpen(false), 150)}
          placeholder="Search company, SKU or rep…"
          className="w-full h-8 pl-9 pr-12 rounded-md border border-[#E3E0D8] bg-[#F6F5F2] text-[13px] text-[#14191F] placeholder:text-[#8A94A0] focus:outline-none focus:ring-2 focus:ring-copper-500/40 focus:border-copper-400 focus:bg-white transition-colors"
        />
        <kbd className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[10px] font-medium text-[#8A94A0] bg-white border border-[#E3E0D8] rounded px-1.5 py-0.5 hidden lg:block">
          ⌘K
        </kbd>
        {searchOpen && searchResults.length > 0 && (
          <div className="absolute top-full mt-1.5 w-full rounded-lg bg-white border border-[#E3E0D8] shadow-lg py-1 z-40">
            {searchResults.map((name, i) => (
              <button
                key={i}
                onMouseDown={() => {
                  router.push('/dashboard/clients');
                  setSearch('');
                }}
                className="w-full text-left px-3 py-2 text-[13px] text-[#14191F] hover:bg-[#F6F5F2] flex items-center gap-2"
              >
                <Search className="w-3 h-3 text-[#8A94A0]" />
                {name}
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="flex items-center gap-3 ml-auto flex-shrink-0">
        {/* Pipeline readout */}
        <div className="hidden sm:flex items-center gap-2 px-3 py-1.5 rounded-md bg-[#F6F5F2] border border-[#E3E0D8]">
          <span className="w-1.5 h-1.5 rounded-full bg-ochre-DEFAULT" />
          <div className="leading-tight">
            <div className="micro-label text-[#5C646D]">Est. recovery</div>
            <div className="ledger-nums text-[12px] font-semibold text-[#14191F]">
              £{pipeline.toLocaleString('en-GB', { maximumFractionDigits: 0 })}
              <span className="font-normal text-[#8A94A0]"> est. {Math.round(REACTIVATION_RATE * 100)}%</span>
            </div>
          </div>
        </div>

        {/* Primary action */}
        <button
          onClick={() => {
            if (pathname === '/dashboard/campaigns') {
              window.dispatchEvent(new CustomEvent('popbackai:new-run'));
            } else {
              router.push('/dashboard/campaigns');
            }
          }}
          className="h-8 px-3 rounded-md bg-copper-600 hover:bg-copper-700 text-white text-[13px] font-semibold flex items-center gap-1.5 transition-colors"
        >
          <Plus className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">New Reactivation Run</span>
          <span className="sm:hidden">New Run</span>
        </button>

        {/* Rep avatar */}
        <div className="w-8 h-8 rounded-md bg-copper-100 border border-copper-200 flex items-center justify-center text-copper-700 text-[11px] font-bold">
          {user?.email?.[0]?.toUpperCase() ?? 'R'}
        </div>
      </div>
    </header>
  );
}
