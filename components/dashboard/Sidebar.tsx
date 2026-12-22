'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/lib/supabase';
import {
  LayoutDashboard,
  Users,
  Repeat,
  Settings,
  Zap,
  LogOut,
  Menu,
  X,
  ShieldBan,
  Package,
} from 'lucide-react';
import { cn } from '@/lib/utils';

const navItems = [
  { href: '/dashboard', label: 'Command Overview', icon: LayoutDashboard },
  { href: '/dashboard/consultant', label: 'Recovery Advisor', icon: Zap },
  { href: '/dashboard/clients', label: 'Trade Accounts', icon: Users },
  { href: '/dashboard/campaigns', label: 'Campaigns', icon: Repeat },
  { href: '/dashboard/suppression', label: 'Suppression List', icon: ShieldBan },
  { href: '/dashboard/settings', label: 'Settings', icon: Settings },
];

function BrandMark({ className }: { className?: string }) {
  return (
    <div className={cn('w-8 h-8 rounded-md bg-copper-600 flex items-center justify-center flex-shrink-0', className)}>
      <Package className="w-4 h-4 text-white" strokeWidth={2.25} />
    </div>
  );
}

export default function Sidebar() {
  const pathname = usePathname();
  const router = useRouter();
  const { profile, signOut, user } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [suppressedCount, setSuppressedCount] = useState<number | null>(null);

  useEffect(() => {
    if (!user) return;
    let active = true;
    const load = async () => {
      const { count } = await supabase
        .from('suppressed_emails')
        .select('*', { count: 'exact', head: true })
        .eq('user_id', user.id);
      if (active) setSuppressedCount(count ?? 0);
    };
    load();
    return () => { active = false; };
  }, [user, pathname]);

  const isActive = (href: string) =>
    href === '/dashboard' ? pathname === href : pathname.startsWith(href);

  const handleSignOut = async () => {
    await signOut();
    router.push('/');
  };

  const SidebarContent = () => (
    <div className="flex flex-col h-full bg-[#14191F]">
      {/* Brand */}
      <div className="flex items-center gap-2.5 h-[60px] px-4 border-b border-[#1F2730] flex-shrink-0">
        <BrandMark />
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-white font-display font-bold text-[15px] tracking-tight truncate">PopBackAI</span>
          <span className="text-[9px] font-semibold tracking-[0.08em] text-[#C8CFD6] bg-[#1F2730] border border-[#2A3440] rounded px-1.5 py-0.5 flex-shrink-0">
            TRADE OPS
          </span>
        </div>
        <button
          onClick={() => setMobileOpen(false)}
          className="ml-auto text-white/50 hover:text-white lg:hidden"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Nav */}
      <nav className="flex-1 px-2 py-3 space-y-0.5 overflow-y-auto">
        {navItems.map((item) => {
          const active = isActive(item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={() => setMobileOpen(false)}
              className={cn(
                'relative flex items-center gap-2.5 px-3 py-2 rounded-md text-[13px] transition-colors duration-100 group',
                active
                  ? 'bg-[#1F2730] text-white font-medium'
                  : 'text-[#C8CFD6] hover:bg-[#1F2730]/60 hover:text-white',
              )}
            >
              {active && (
                <span className="absolute left-0 top-1 bottom-1 w-0.5 rounded-full bg-copper-500" />
              )}
              <item.icon className={cn('w-4 h-4 flex-shrink-0', active ? 'text-copper-400' : 'text-[#8A94A0] group-hover:text-[#C8CFD6]')} />
              <span className="truncate">{item.label}</span>
              {item.href === '/dashboard/suppression' && suppressedCount !== null && suppressedCount > 0 && (
                <span className="ml-auto ledger-nums text-[10px] text-[#C8CFD6] bg-[#1F2730] border border-[#2A3440] rounded px-1.5">
                  {suppressedCount}
                </span>
              )}
            </Link>
          );
        })}
      </nav>

      {/* Workspace card */}
      <div className="px-2 pb-3 flex-shrink-0">
        <div className="rounded-lg bg-[#1F2730] border border-[#2A3440] p-3">
          <div className="micro-label text-[#8A94A0] mb-1.5">Workspace</div>
          <div className="flex items-center gap-2.5">
            <div className="w-7 h-7 rounded-md bg-copper-600/90 flex items-center justify-center text-white text-[11px] font-bold flex-shrink-0">
              {profile?.business_name?.[0]?.toUpperCase() ?? profile?.full_name?.[0]?.toUpperCase() ?? user?.email?.[0]?.toUpperCase() ?? 'W'}
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-[12px] font-medium text-white truncate leading-tight">
                {profile?.business_name ?? 'Your organisation'}
              </div>
              <div className="text-[11px] text-[#8A94A0] truncate leading-tight mt-0.5">
                {profile?.full_name || user?.email || ''}
              </div>
            </div>
          </div>
          <button
            onClick={handleSignOut}
            className="mt-2.5 w-full flex items-center gap-2 px-2 py-1.5 rounded-md text-[12px] text-[#8A94A0] hover:text-white hover:bg-[#2A3440] transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign out
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <>
      {/* Mobile toggle */}
      <button
        onClick={() => setMobileOpen(true)}
        className="lg:hidden fixed top-3.5 left-3.5 z-40 w-9 h-9 rounded-md bg-[#14191F] text-white flex items-center justify-center shadow-md"
      >
        <Menu className="w-4 h-4" />
      </button>

      {/* Mobile overlay */}
      {mobileOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex">
          <div className="absolute inset-0 bg-black/50" onClick={() => setMobileOpen(false)} />
          <div className="relative w-64 flex flex-col">
            <SidebarContent />
          </div>
        </div>
      )}

      {/* Desktop sidebar */}
      <aside className="hidden lg:flex flex-col w-[240px] flex-shrink-0">
        <SidebarContent />
      </aside>
    </>
  );
}
