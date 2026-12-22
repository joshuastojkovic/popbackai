'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';
import { useClientData } from '@/contexts/ClientDataContext';
import {
  accountDaysSinceOrder,
  accountHistoricalValue,
  accountIsLapsed,
  accountIsOverdue,
  accountDisplayName,
  totalHistoricalValue,
  countWords,
  REACTIVATION_RATE,
} from '@/lib/analytics';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import {
  Users,
  TrendingUp,
  ChevronRight,
  UploadCloud,
  AlertTriangle,
  Sparkles,
  ArrowRight,
  Clock,
  Copy,
  Check,
  Download,
  Send,
  ChevronDown,
} from 'lucide-react';

type LedgerRow = {
  id: string;
  company: string;
  contact: string | null;
  rep: string | null;
  sku: string | null;
  days: number | null;
  value: number;
  status: 'overdue' | 'lapsed' | 'active' | 'unknown';
  subjectA: string | null;
  bodyA: string | null;
  subjectB: string | null;
  bodyB: string | null;
};

const LEDGER_PAGE_SIZE = 12;

function statusStyle(status: LedgerRow['status']) {
  switch (status) {
    case 'overdue':
      return { label: 'Overdue', cls: 'bg-[#FEF3F2] text-[#B42318]' };
    case 'lapsed':
      return { label: 'Lapsed 60d+', cls: 'bg-[#FEF6EC] text-[#9A5B13]' };
    case 'active':
      return { label: 'In cycle', cls: 'bg-[#ECFDF3] text-[#067647]' };
    default:
      return { label: 'No date', cls: 'bg-[#F1EFEA] text-[#5C646D]' };
  }
}

function KpiTile({
  label, value, sub, icon: Icon, tone,
}: {
  label: string;
  value: string;
  sub: string;
  icon: typeof Users;
  tone: 'copper' | 'ochre' | 'forest' | 'stone';
}) {
  const tones = {
    copper: 'bg-copper-50 text-copper-600',
    ochre: 'bg-[#FEF6EC] text-[#9A5B13]',
    forest: 'bg-[#ECFDF3] text-[#067647]',
    stone: 'bg-[#F1EFEA] text-[#5C646D]',
  };
  return (
    <div className="bg-white border border-[#E3E0D8] rounded-[10px] p-4">
      <div className="flex items-center justify-between mb-3">
        <span className="micro-label text-[#5C646D]">{label}</span>
        <div className={`w-6 h-6 rounded-md flex items-center justify-center ${tones[tone]}`}>
          <Icon className="w-3.5 h-3.5" />
        </div>
      </div>
      <div className="ledger-nums text-[22px] font-bold text-[#14191F] leading-none">{value}</div>
      <div className="text-[11px] text-[#8A94A0] mt-1.5">{sub}</div>
    </div>
  );
}

export default function DashboardPage() {
  const { profile } = useAuth();
  const router = useRouter();
  const { clients, segments, stats, loading, refresh } = useClientData();
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [drawerAngle, setDrawerAngle] = useState<'a' | 'b'>('a');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [ledgerPage, setLedgerPage] = useState(0);

  const isEmpty = stats.totalClients === 0;

  // Lapsed-first ledger rows
  const ledgerRows: LedgerRow[] = useMemo(() => {
    return clients
      .map((c) => {
        const days = accountDaysSinceOrder(c);
        const freq = c.order_frequency_days ?? null;
        let status: LedgerRow['status'] = 'unknown';
        if (days !== null) {
          if (accountIsOverdue(c)) status = 'overdue';
          else if (accountIsLapsed(c)) status = 'lapsed';
          else status = 'active';
        }
        return {
          id: c.id,
          company: accountDisplayName(c),
          contact: c.contact_name ?? null,
          rep: c.rep_name ?? null,
          sku: c.last_sku_or_category ?? null,
          days,
          value: accountHistoricalValue(c),
          status,
          subjectA: c.subject_a ?? null,
          bodyA: c.body_a ?? null,
          subjectB: c.subject_b ?? null,
          bodyB: c.body_b ?? null,
        };
      })
      .sort((a, b) => {
        const rank = { overdue: 0, lapsed: 1, unknown: 2, active: 3 };
        if (rank[a.status] !== rank[b.status]) return rank[a.status] - rank[b.status];
        return (b.days ?? -1) - (a.days ?? -1);
      });
  }, [clients]);

  const lapsedRows = ledgerRows.filter((r) => r.status === 'overdue' || r.status === 'lapsed');
  const pageRows = lapsedRows.slice(ledgerPage * LEDGER_PAGE_SIZE, (ledgerPage + 1) * LEDGER_PAGE_SIZE);
  const totalLedgerPages = Math.max(1, Math.ceil(lapsedRows.length / LEDGER_PAGE_SIZE));

  const historical = totalHistoricalValue(clients);
  const avgMonthsIdle = useMemo(() => {
    const days = clients.map((c) => accountDaysSinceOrder(c)).filter((d): d is number => d !== null);
    if (days.length === 0) return null;
    return (days.reduce((s, d) => s + d, 0) / days.length / 30.4).toFixed(1);
  }, [clients]);

  const copyDraft = (row: LedgerRow) => {
    const subject = drawerAngle === 'a' ? row.subjectA : row.subjectB;
    const body = drawerAngle === 'a' ? row.bodyA : row.bodyB;
    navigator.clipboard.writeText(`Subject: ${subject ?? ''}\n\n${body ?? ''}`);
    setCopiedId(row.id);
    setTimeout(() => setCopiedId(null), 1500);
  };

  const handleExportCSV = () => {
    const headers = ['company', 'contact', 'email', 'rep', 'last_sku', 'last_order_date', 'historical_value', 'status'];
    const escape = (v: string) => (v.includes(',') || v.includes('"') ? `"${v.replace(/"/g, '""')}"` : v);
    const lines = lapsedRows.map((r) =>
      [r.company, r.contact ?? '', r.rep ?? '', r.sku ?? '', '', String(r.value), r.status].map(escape).join(',')
    );
    const csv = [headers.join(','), ...lines].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `lapsed-accounts-${new Date().toISOString().split('T')[0]}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="p-4 lg:p-6 space-y-5 max-w-screen-2xl">
      {/* Empty state */}
      {isEmpty && !loading ? (
        <div className="rounded-[10px] border border-[#E3E0D8] bg-white p-12 flex flex-col items-center text-center">
          <div className="w-12 h-12 rounded-[10px] bg-copper-50 flex items-center justify-center mb-4">
            <UploadCloud className="w-6 h-6 text-copper-600" />
          </div>
          <h3 className="font-display font-bold text-[#14191F] mb-1">Import your trade accounts to get started</h3>
          <p className="text-sm text-[#5C646D] max-w-sm mb-6">
            Export a CSV from QuickBooks, Sage, NetSuite, Unleashed, Cin7 or Shopify B2B and drop it in. PopbackAI flags every lapsed account and drafts the reactivation emails.
          </p>
          <Link href="/dashboard/clients">
            <Button className="bg-copper-600 hover:bg-copper-700 text-white font-semibold rounded-md gap-2">
              <UploadCloud className="w-4 h-4" />
              Import Account CSV
            </Button>
          </Link>
        </div>
      ) : (
        <>
          {/* ── Top strip: KPI tiles ── */}
          <div className="grid grid-cols-2 xl:grid-cols-4 gap-4">
            <KpiTile label="Lapsed Accounts" value={loading ? '—' : stats.atRiskClients.toLocaleString()} sub="Overdue or past reorder window" icon={AlertTriangle} tone="ochre" />
            <KpiTile label="Historical Spend" value={loading ? '—' : `£${historical.toLocaleString()}`} sub="Order value across tracked accounts" icon={Users} tone="stone" />
            <KpiTile label={`Est. ${Math.round(REACTIVATION_RATE * 100)}% Recovery`} value={loading ? '—' : `£${stats.recoverableRevenue.toLocaleString()}`} sub="Reactivation assumption on lapsed value" icon={TrendingUp} tone="copper" />
            <KpiTile label="Avg. Months Idle" value={loading || avgMonthsIdle === null ? '—' : avgMonthsIdle} sub="Mean days since last order" icon={Clock} tone="forest" />
          </div>

          {/* ── Main split: 8-col ledger + 4-col rail ── */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
            {/* Ledger */}
            <div className="xl:col-span-8 bg-white border border-[#E3E0D8] rounded-[10px] overflow-hidden">
              <div className="flex items-center justify-between px-4 py-3 border-b border-[#E3E0D8]">
                <div>
                  <h3 className="font-display text-[14px] font-bold text-[#14191F]">Trade Accounts Ledger</h3>
                  <p className="text-[11px] text-[#8A94A0] mt-0.5">
                    {lapsedRows.length} lapsed / overdue of {stats.totalClients} tracked accounts
                  </p>
                </div>
                <Link href="/dashboard/clients" className="text-[12px] font-medium text-copper-600 hover:text-copper-700 flex items-center gap-1">
                  All accounts <ArrowRight className="w-3 h-3" />
                </Link>
              </div>

              {loading ? (
                <div className="py-16 flex items-center justify-center">
                  <div className="w-5 h-5 border-2 border-copper-600 border-t-transparent rounded-full animate-spin" />
                </div>
              ) : lapsedRows.length === 0 ? (
                <div className="py-14 text-center">
                  <Sparkles className="w-6 h-6 text-[#C8CFD6] mx-auto mb-2" />
                  <p className="text-sm font-medium text-[#14191F]">All accounts in reorder cycle</p>
                  <p className="text-xs text-[#8A94A0] mt-1">No lapsed accounts to chase right now.</p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full">
                    <thead>
                      <tr className="bg-[#F6F5F2] border-b border-[#E3E0D8]">
                        <th className="text-left px-4 py-2 micro-label text-[#5C646D]">Company</th>
                        <th className="text-left px-4 py-2 micro-label text-[#5C646D] hidden md:table-cell">Last SKU</th>
                        <th className="text-left px-4 py-2 micro-label text-[#5C646D]">Days idle</th>
                        <th className="text-left px-4 py-2 micro-label text-[#5C646D] hidden lg:table-cell">Hist. value</th>
                        <th className="text-left px-4 py-2 micro-label text-[#5C646D]">Status</th>
                        <th className="w-8" />
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#F1EFEA]">
                      {pageRows.map((row) => {
                        const st = statusStyle(row.status);
                        const expanded = expandedId === row.id;
                        const drafts = [row.subjectA, row.bodyA, row.subjectB, row.bodyB].some(Boolean);
                        return (
                          <>
                            <tr
                              key={row.id}
                              onClick={() => { setExpandedId(expanded ? null : row.id); setDrawerAngle('a'); }}
                              className={`cursor-pointer transition-colors ${expanded ? 'bg-copper-50/40' : 'hover:bg-[#F6F5F2]/70'}`}
                            >
                              <td className="px-4 py-2.5">
                                <div className="text-[13px] font-medium text-[#14191F] truncate max-w-[200px]">{row.company}</div>
                                <div className="text-[11px] text-[#8A94A0] truncate max-w-[200px]">{row.contact ?? row.rep ?? ''}</div>
                              </td>
                              <td className="px-4 py-2.5 hidden md:table-cell mono text-[12px] text-[#5C646D] truncate max-w-[140px]">
                                {row.sku ?? '—'}
                              </td>
                              <td className="px-4 py-2.5 ledger-nums text-[13px] text-[#14191F]">
                                {row.days !== null ? row.days : '—'}
                              </td>
                              <td className="px-4 py-2.5 ledger-nums text-[13px] text-[#14191F] hidden lg:table-cell">
                                {row.value > 0 ? `£${row.value.toLocaleString()}` : '—'}
                              </td>
                              <td className="px-4 py-2.5">
                                <span className={`inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium ${st.cls}`}>
                                  {st.label}
                                </span>
                              </td>
                              <td className="px-2 py-2.5">
                                <ChevronDown className={`w-3.5 h-3.5 text-[#8A94A0] transition-transform ${expanded ? 'rotate-180' : ''}`} />
                              </td>
                            </tr>
                            {expanded && (
                              <tr key={`${row.id}-drawer`} className="bg-[#F6F5F2]/50">
                                <td colSpan={6} className="px-4 py-4">
                                  <div className="rounded-lg bg-white border border-[#E3E0D8] p-4">
                                    <div className="flex items-center justify-between mb-3">
                                      {/* Angle A/B segmented control */}
                                      <div className="flex rounded-md border border-[#E3E0D8] overflow-hidden bg-[#F6F5F2] p-0.5">
                                        {(['a', 'b'] as const).map((ang) => (
                                          <button
                                            key={ang}
                                            onClick={(e) => { e.stopPropagation(); setDrawerAngle(ang); }}
                                            className={`px-3 py-1 text-[12px] font-semibold rounded transition-all duration-150 ${
                                              drawerAngle === ang
                                                ? 'bg-white text-[#14191F] shadow-sm ring-1 ring-[#E3E0D8]'
                                                : 'text-[#8A94A0] hover:text-[#5C646D]'
                                            }`}
                                          >
                                            {ang === 'a' ? 'Angle A · Restock' : 'Angle B · Margin'}
                                          </button>
                                        ))}
                                      </div>
                                      <div className="flex items-center gap-3">
                                        {drafts && (
                                          <>
                                            <span className={`text-[11px] font-medium tabular-nums ${
                                              countWords((drawerAngle === 'a' ? row.bodyA : row.bodyB) ?? '') <= 80
                                                ? 'text-[#067647]'
                                                : 'text-[#B42318]'
                                            }`}>
                                              {countWords((drawerAngle === 'a' ? row.bodyA : row.bodyB) ?? '')} / 80 words
                                            </span>
                                            <button
                                              onClick={(e) => { e.stopPropagation(); copyDraft(row); }}
                                              className="flex items-center gap-1 text-[12px] font-medium text-copper-600 hover:text-copper-700"
                                            >
                                              {copiedId === row.id ? <Check className="w-3.5 h-3.5 text-[#067647]" /> : <Copy className="w-3.5 h-3.5" />}
                                              {copiedId === row.id ? 'Copied' : 'Copy'}
                                            </button>
                                          </>
                                        )}
                                      </div>
                                    </div>
                                    {drafts ? (
                                      <div>
                                        <div className="text-[12px] font-semibold text-[#14191F] mb-1">
                                          Subject: {(drawerAngle === 'a' ? row.subjectA : row.subjectB) ?? '(no subject)'}
                                        </div>
                                        <p className="text-[13px] text-[#5C646D] whitespace-pre-wrap leading-relaxed">
                                          {(drawerAngle === 'a' ? row.bodyA : row.bodyB) ?? ''}
                                        </p>
                                      </div>
                                    ) : (
                                      <div className="text-[13px] text-[#8A94A0] flex items-center gap-2">
                                        <Sparkles className="w-3.5 h-3.5" />
                                        No drafts generated for this account yet — run the reactivation pack from Trade Accounts.
                                      </div>
                                    )}
                                  </div>
                                </td>
                              </tr>
                            )}
                          </>
                        );
                      })}
                    </tbody>
                  </table>
                  {totalLedgerPages > 1 && (
                    <div className="px-4 py-2.5 border-t border-[#E3E0D8] flex items-center justify-between bg-[#F6F5F2]/50">
                      <span className="ledger-nums text-[11px] text-[#8A94A0]">
                        {ledgerPage * LEDGER_PAGE_SIZE + 1}–{Math.min((ledgerPage + 1) * LEDGER_PAGE_SIZE, lapsedRows.length)} of {lapsedRows.length}
                      </span>
                      <div className="flex items-center gap-1">
                        <button
                          onClick={() => setLedgerPage((p) => Math.max(0, p - 1))}
                          disabled={ledgerPage === 0}
                          className="px-2 py-1 rounded text-[12px] text-[#5C646D] hover:bg-[#F1EFEA] disabled:opacity-30"
                        >
                          Prev
                        </button>
                        <span className="ledger-nums text-[11px] text-[#8A94A0] px-2">
                          {ledgerPage + 1} / {totalLedgerPages}
                        </span>
                        <button
                          onClick={() => setLedgerPage((p) => Math.min(totalLedgerPages - 1, p + 1))}
                          disabled={ledgerPage >= totalLedgerPages - 1}
                          className="px-2 py-1 rounded text-[12px] text-[#5C646D] hover:bg-[#F1EFEA] disabled:opacity-30"
                        >
                          Next
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Right rail: Next Action Queue */}
            <div className="xl:col-span-4 space-y-4">
              {/* Advisor summary */}
              <div className="bg-white border border-[#E3E0D8] rounded-[10px] p-4">
                <div className="flex items-center gap-2 mb-3">
                  <div className="w-7 h-7 rounded-md bg-copper-50 flex items-center justify-center">
                    <Sparkles className="w-4 h-4 text-copper-600" />
                  </div>
                  <h3 className="font-display text-[14px] font-bold text-[#14191F]">Next Action Queue</h3>
                </div>
                {loading ? (
                  <div className="h-20" />
                ) : segments.filter((s) => s.tier !== 'active').length === 0 ? (
                  <p className="text-[13px] text-[#8A94A0]">All accounts in reorder cycle. Nothing to chase.</p>
                ) : (
                  <div className="space-y-2">
                    {segments.filter((s) => s.tier !== 'active').slice(0, 3).map((seg) => (
                      <div key={seg.tier} className="flex items-center justify-between p-2.5 rounded-md bg-[#F6F5F2] border border-[#E3E0D8]">
                        <div className="min-w-0">
                          <div className="text-[12px] font-semibold text-[#14191F] truncate">{seg.tier === 'high_value_at_risk' ? 'High-value at risk' : seg.tier === 'slipping_away' ? 'Early overdue' : seg.tier === 'lapsed' ? 'Lapsed win-back' : 'Dormant'}</div>
                          <div className="text-[11px] text-[#8A94A0] tabular-nums">{seg.count} accounts</div>
                        </div>
                        <span className="ledger-nums text-[12px] font-semibold text-[#067647]">
                          £{seg.estimatedRecoverable.toLocaleString()}
                        </span>
                      </div>
                    ))}
                    <Link
                      href="/dashboard/consultant"
                      className="flex items-center justify-center gap-1.5 w-full h-8 rounded-md border border-[#E3E0D8] text-[12px] font-semibold text-[#14191F] hover:bg-[#F6F5F2] transition-colors"
                    >
                      Open Recovery Advisor <ChevronRight className="w-3.5 h-3.5" />
                    </Link>
                  </div>
                )}
              </div>

              {/* Dry-run test send */}
              <div className="bg-white border border-[#E3E0D8] rounded-[10px] p-4">
                <h3 className="font-display text-[14px] font-bold text-[#14191F] mb-1">Dry-Run Test Send</h3>
                <p className="text-[12px] text-[#5C646D] mb-3">
                  Render a live draft against your most-overdue account and mail it to yourself before any launch.
                </p>
                <Button
                  onClick={() => router.push('/dashboard/campaigns')}
                  className="w-full h-8 rounded-md bg-[#14191F] hover:bg-[#1F2730] text-white text-[12px] font-semibold gap-1.5"
                >
                  <Send className="w-3.5 h-3.5" />
                  Open test send
                </Button>
              </div>

              {/* CSV export */}
              <div className="bg-white border border-[#E3E0D8] rounded-[10px] p-4">
                <h3 className="font-display text-[14px] font-bold text-[#14191F] mb-1">Export Ledger</h3>
                <p className="text-[12px] text-[#5C646D] mb-3">
                  Download the lapsed-account ledger with status and historical value for your CRM.
                </p>
                <Button
                  variant="outline"
                  onClick={handleExportCSV}
                  disabled={lapsedRows.length === 0}
                  className="w-full h-8 rounded-md border-[#E3E0D8] text-[12px] font-semibold text-[#14191F] gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" />
                  Export CSV
                </Button>
              </div>
            </div>
          </div>

          {/* Data note */}
          <p className="text-[11px] text-[#8A94A0]">
            Recovery estimates apply a {Math.round(REACTIVATION_RATE * 100)}% reactivation assumption to historical order value.{' '}
            <button onClick={refresh} className="underline hover:text-[#5C646D]">Refresh data</button>
          </p>
        </>
      )}
    </div>
  );
}
