'use client';

import { useState, useEffect, useCallback, useMemo } from 'react';
import { supabase } from '@/lib/supabase';
import {
  parseCSV,
  loadSampleCSV,
  daysSinceOrder,
  isAccountLapsed,
  accountStatus,
  monthsSince,
  MAPPING_PRESETS,
  LAPSED_THRESHOLD_DAYS,
  ParsedAccount,
  ParseResult,
} from '@/lib/csvParser';
import CSVDropZone from '@/components/dashboard/CSVDropZone';
import { useClientData } from '@/contexts/ClientDataContext';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription,
} from '@/components/ui/dialog';
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import {
  Search,
  Building2,
  Users,
  Trash2,
  ChevronUp,
  ChevronDown,
  ChevronsUpDown,
  AlertTriangle,
  CheckCircle,
  X,
  Mail,
  Calendar,
  Download,
  RefreshCw,
  Pencil,
  ChevronLeft,
  ChevronRight,
  Sparkles,
  FileDown,
  Copy,
  Info,
  Wand2,
  TrendingUp,
  Clock,
  Package,
} from 'lucide-react';

type Account = {
  id: string;
  name: string;
  company_name: string | null;
  contact_name: string | null;
  email: string | null;
  last_order_date: string | null;
  last_sku_or_category: string | null;
  avg_order_value: number | null;
  order_frequency_days: number | null;
  rep_name: string | null;
  subject_a: string | null;
  body_a: string | null;
  subject_b: string | null;
  body_b: string | null;
  days_since_last_order: number | null;
  is_overdue: boolean;
  created_at: string;
};

type SortField = 'company' | 'last_order_date' | 'value';
type SortDir = 'asc' | 'desc';
type StatusFilter = 'all' | 'lapsed' | 'overdue' | 'active';

type Angle = 'a' | 'b';

const PAGE_SIZE = 25;

const STATUS_CONFIG = {
  lapsed: {
    label: 'Lapsed',
    color: 'text-red-700',
    bg: 'bg-red-50',
    border: 'border-red-200',
    dot: 'bg-red-500',
  },
  overdue: {
    label: 'Overdue',
    color: 'text-amber-700',
    bg: 'bg-amber-50',
    border: 'border-amber-200',
    dot: 'bg-amber-500',
  },
  active: {
    label: 'Active',
    color: 'text-emerald-700',
    bg: 'bg-emerald-50',
    border: 'border-emerald-200',
    dot: 'bg-emerald-500',
  },
  unknown: {
    label: 'No date',
    color: 'text-gray-500',
    bg: 'bg-gray-100',
    border: 'border-gray-200',
    dot: 'bg-gray-400',
  },
} as const;

function formatDate(iso: string | null) {
  if (!iso) return '—';
  return new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

function formatDaysAgo(days: number | null) {
  if (days === null) return null;
  if (days === 0) return 'Today';
  if (days < 60) return `${days}d ago`;
  const m = monthsSince(days);
  return `${m} mo ago`;
}

function SortIcon({ field, active, dir }: { field: string; active: boolean; dir: SortDir }) {
  if (!active) return <ChevronsUpDown className="w-3.5 h-3.5 text-gray-300" />;
  return dir === 'asc'
    ? <ChevronUp className="w-3.5 h-3.5 text-copper-600" />
    : <ChevronDown className="w-3.5 h-3.5 text-copper-600" />;
}

type ExportRow = {
  email: string | null;
  contact_name: string | null;
  company_name: string | null;
  rep_name: string | null;
  subject_a: string | null;
  body_a: string | null;
  subject_b: string | null;
  body_b: string | null;
  last_order_date: string | null;
  last_sku_or_category: string | null;
};

function buildExportCSV(rows: ExportRow[]): string {
  const headers = ['email', 'contact_name', 'company_name', 'rep_name', 'subject_a', 'body_a', 'subject_b', 'body_b', 'last_order_date', 'last_sku_or_category'];
  const escape = (v: string | null) => {
    const s = v ?? '';
    return s.includes(',') || s.includes('"') || s.includes('\n') ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines = rows.map((r) =>
    [r.email, r.contact_name, r.company_name, r.rep_name, r.subject_a, r.body_a, r.subject_b, r.body_b, r.last_order_date, r.last_sku_or_category].map(escape).join(',')
  );
  return [headers.join(','), ...lines].join('\n');
}

function downloadCSV(csv: string, filename: string) {
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

// Convert an empty/whitespace string to null for optional numeric/date columns
function orNull<T>(raw: string | undefined | null, convert: (v: string) => T | null): T | null {
  const v = (raw ?? '').trim();
  if (!v) return null;
  return convert(v);
}

function toNumberOrNull(raw: string | undefined | null): number | null {
  return orNull(raw, (v) => {
    const cleaned = v.replace(/[^0-9.]/g, '');
    if (!cleaned) return null;
    const n = parseFloat(cleaned);
    return isNaN(n) ? null : n;
  });
}

function toDateOrNull(raw: string | undefined | null): string | null {
  return orNull(raw, (v) => {
    const d = new Date(v);
    return isNaN(d.getTime()) ? null : d.toISOString().split('T')[0];
  });
}

function toIntOrNull(raw: string | undefined | null): number | null {
  const n = toNumberOrNull(raw);
  return n === null ? null : Math.round(n);
}

export default function TradeAccountListPage() {
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [parseResult, setParseResult] = useState<ParseResult | null>(null);
  const [pendingAccounts, setPendingAccounts] = useState<ParsedAccount[]>([]);
  const [importError, setImportError] = useState('');
  const [importSuccess, setImportSuccess] = useState<{ count: number } | null>(null);
  const [importExpanded, setImportExpanded] = useState(true);
  const [fetchError, setFetchError] = useState('');

  // generation state
  const [generating, setGenerating] = useState(false);
  const [generateError, setGenerateError] = useState('');
  const [angle, setAngle] = useState<Angle>('a');

  // editing state
  const [editing, setEditing] = useState<{ id: string; field: 'subject_a' | 'body_a' | 'subject_b' | 'body_b'; value: string } | null>(null);

  // table state
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [sortField, setSortField] = useState<SortField>('last_order_date');
  const [sortDir, setSortDir] = useState<SortDir>('asc');
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [page, setPage] = useState(0);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // detail drawer state
  const [detailAccount, setDetailAccount] = useState<Account | null>(null);
  const [detailAngle, setDetailAngle] = useState<Angle>('a');
  const [detailEditing, setDetailEditing] = useState(false);
  const [detailDraft, setDetailDraft] = useState({ subject: '', body: '' });

  const { refreshClients } = useClientData();

  // ── data fetching ──────────────────────────────────────────────────────

  const fetchAccounts = useCallback(async () => {
    setLoading(true);
    setFetchError('');

    let countQuery = supabase.from('clients').select('*', { count: 'exact', head: true });
    let dataQuery = supabase.from('clients').select('*');

    if (statusFilter === 'lapsed') {
      const cutoff = new Date(Date.now() - LAPSED_THRESHOLD_DAYS * 86400000).toISOString().split('T')[0];
      countQuery = countQuery.lte('last_order_date', cutoff);
      dataQuery = dataQuery.lte('last_order_date', cutoff);
    } else if (statusFilter === 'overdue') {
      countQuery = countQuery.eq('is_overdue', true);
      dataQuery = dataQuery.eq('is_overdue', true);
    } else if (statusFilter === 'active') {
      const cutoff = new Date(Date.now() - LAPSED_THRESHOLD_DAYS * 86400000).toISOString().split('T')[0];
      countQuery = countQuery.gte('last_order_date', cutoff);
      dataQuery = dataQuery.gte('last_order_date', cutoff);
    }

    if (search.trim()) {
      const s = `%${search.trim()}%`;
      countQuery = countQuery.or(`company_name.ilike.${s},name.ilike.${s},contact_name.ilike.${s},email.ilike.${s}`);
      dataQuery = dataQuery.or(`company_name.ilike.${s},name.ilike.${s},contact_name.ilike.${s},email.ilike.${s}`);
    }

    const sortCol = sortField === 'company' ? 'company_name' : sortField;
    dataQuery = dataQuery.order(sortCol, { ascending: sortDir === 'asc', nullsFirst: false });
    dataQuery = dataQuery.range(page * PAGE_SIZE, (page + 1) * PAGE_SIZE - 1);

    const [countRes, dataRes] = await Promise.all([countQuery, dataQuery]);

    if (countRes.count !== null) setTotalCount(countRes.count);
    if (dataRes.error) {
      setFetchError(dataRes.error.message);
      setAccounts([]);
    } else if (dataRes.data) {
      setAccounts(dataRes.data as Account[]);
    }
    setLoading(false);
  }, [statusFilter, search, sortField, sortDir, page]);

  useEffect(() => {
    fetchAccounts();
  }, [fetchAccounts]);

  useEffect(() => {
    setPage(0);
  }, [statusFilter, search]);

  // ── CSV handling ───────────────────────────────────────────────────────

  const handleFileParsed = (text: string, _filename: string) => {
    const result = parseCSV(text);
    setParseResult(result);
    setPendingAccounts(result.accounts);
    setImportError('');
    setImportSuccess(null);
  };

  const handleLoadSample = () => {
    const result = loadSampleCSV();
    setParseResult(result);
    setPendingAccounts(result.accounts);
    setImportError('');
    setImportSuccess(null);
  };

  const handleConfirmImport = async () => {
    if (pendingAccounts.length === 0) return;
    setSaving(true);
    setImportError('');

    const rows = pendingAccounts.map((a) => ({
      name: a.company_name, // legacy NOT NULL column — mirrors company_name
      company_name: a.company_name,
      contact_name: a.contact_name || 'team',
      email: a.email || null,
      last_order_date: a.last_order_date,
      last_sku_or_category: a.last_sku_or_category,
      avg_order_value: a.avg_order_value,
      order_frequency_days: a.order_frequency_days,
      rep_name: a.rep_name,
      source: 'csv',
    }));

    const CHUNK = 500;
    let inserted = 0;
    for (let i = 0; i < rows.length; i += CHUNK) {
      const { error } = await supabase.from('clients').insert(rows.slice(i, i + CHUNK));
      if (error) {
        setImportError('Some records could not be saved: ' + error.message);
        setSaving(false);
        return;
      }
      inserted += Math.min(CHUNK, rows.length - i);
    }

    setImportSuccess({ count: inserted });
    setPendingAccounts([]);
    setParseResult(null);
    await fetchAccounts();
    refreshClients();
    setSaving(false);
  };

  const handleCancelImport = () => {
    setPendingAccounts([]);
    setParseResult(null);
  };

  // ── revenue potential banner ───────────────────────────────────────────

  const potential = useMemo(() => {
    const lapsedAccounts = pendingAccounts.filter((a) => {
      const d = daysSinceOrder(a.last_order_date);
      return isAccountLapsed(d, a.order_frequency_days);
    });
    const totalHistoricValue = pendingAccounts.reduce((sum, a) => sum + (a.avg_order_value ?? 0), 0);
    const daysList = pendingAccounts
      .map((a) => daysSinceOrder(a.last_order_date))
      .filter((d): d is number => d !== null);
    const avgMonths = daysList.length > 0
      ? monthsSince(Math.round(daysList.reduce((s, d) => s + d, 0) / daysList.length))
      : null;

    return {
      lapsedCount: lapsedAccounts.length,
      totalCount: pendingAccounts.length,
      hasValueData: pendingAccounts.some((a) => a.avg_order_value !== null),
      totalHistoricValue,
      estPipeline: totalHistoricValue * 0.1,
      avgMonths,
    };
  }, [pendingAccounts]);

  // ── generate reactivation pack ─────────────────────────────────────────

  const handleGenerate = async () => {
    setGenerating(true);
    setGenerateError('');

    const { data: { session } } = await supabase.auth.getSession();
    if (!session) {
      setGenerateError('Your session expired — please sign in again.');
      setGenerating(false);
      return;
    }

    const ids = accounts.map((a) => a.id);
    try {
      const res = await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/functions/v1/generate-reactivation`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${session.access_token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ accountIds: ids }),
      });

      const json = await res.json();
      if (!res.ok || json.error) {
        throw new Error(json.error ?? `Generation failed (${res.status})`);
      }

      const failedCount = Array.isArray(json.failed) ? json.failed.length : 0;
      await fetchAccounts();
      refreshClients();
      setImportExpanded(false);
      if (failedCount > 0) {
        setGenerateError(`${json.drafts?.length ?? 0} of ${ids.length} drafts generated. ${failedCount} row${failedCount !== 1 ? 's' : ''} failed to save — try again for those.`);
      }
    } catch (err) {
      setGenerateError(err instanceof Error ? err.message : 'Could not generate drafts. Please try again.');
    }
    setGenerating(false);
  };

  // ── inline draft editing ───────────────────────────────────────────────

  const commitEdit = async () => {
    if (!editing) return;
    const { id, field, value } = editing;
    setEditing(null);
    const { error } = await supabase.from('clients').update({ [field]: value }).eq('id', id);
    if (!error) {
      setAccounts((prev) => prev.map((a) => (a.id === id ? { ...a, [field]: value } : a)));
    }
  };

  const copyDraft = (a: Account, ang: Angle) => {
    const subject = ang === 'a' ? a.subject_a : a.subject_b;
    const body = ang === 'a' ? a.body_a : a.body_b;
    navigator.clipboard.writeText(`Subject: ${subject ?? ''}\n\n${body ?? ''}`);
    setCopiedId(a.id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  // ── delete / export ────────────────────────────────────────────────────

  const handleDeleteSelected = async () => {
    if (selected.size === 0) return;
    const ids = Array.from(selected);
    const { error } = await supabase.from('clients').delete().in('id', ids);
    if (!error) {
      setAccounts((prev) => prev.filter((a) => !ids.includes(a.id)));
      setTotalCount((prev) => Math.max(0, prev - ids.length));
      setSelected(new Set());
      refreshClients();
    }
  };

  const handleExportCSV = async () => {
    const { data, error } = await supabase
      .from('clients')
      .select('email, contact_name, company_name, rep_name, subject_a, body_a, subject_b, body_b, last_order_date, last_sku_or_category')
      .order('created_at', { ascending: false });

    if (error || !data) return;
    const csv = buildExportCSV(data as ExportRow[]);
    downloadCSV(csv, `popbackai-reactivation-pack-${new Date().toISOString().split('T')[0]}.csv`);
  };

  // ── detail drawer ──────────────────────────────────────────────────────

  const openDetail = (a: Account) => {
    setDetailAccount(a);
    setDetailAngle(angle);
    setDetailEditing(false);
    setDetailDraft({
      subject: (angle === 'a' ? a.subject_a : a.subject_b) ?? '',
      body: (angle === 'a' ? a.body_a : a.body_b) ?? '',
    });
  };

  const saveDetail = async () => {
    if (!detailAccount) return;
    const field = detailAngle === 'a' ? { s: 'subject_a', b: 'body_a' } : { s: 'subject_b', b: 'body_b' };
    const { error } = await supabase
      .from('clients')
      .update({ [field.s]: detailDraft.subject, [field.b]: detailDraft.body })
      .eq('id', detailAccount.id);
    if (!error) {
      const updated = accounts.map((a) =>
        a.id === detailAccount.id
          ? { ...a, [field.s]: detailDraft.subject, [field.b]: detailDraft.body }
          : a
      );
      setAccounts(updated);
      setDetailAccount((prev) =>
        prev ? { ...prev, [field.s]: detailDraft.subject, [field.b]: detailDraft.body } : prev
      );
      setDetailEditing(false);
    }
  };

  // ── derived ────────────────────────────────────────────────────────────

  const enriched = accounts.map((a) => ({
    ...a,
    days: a.days_since_last_order ?? daysSinceOrder(a.last_order_date),
  }));

  const statusOf = (a: (typeof enriched)[number]) => {
    const d = daysSinceOrder(a.last_order_date);
    if (a.is_overdue && a.order_frequency_days) return 'overdue' as const;
    return accountStatus(d, a.order_frequency_days);
  };

  const hasAnyDrafts = enriched.some((a) => a.subject_a || a.subject_b);
  const allSelected = enriched.length > 0 && enriched.every((a) => selected.has(a.id));
  const toggleSelectAll = () => {
    if (allSelected) {
      setSelected((s) => { const next = new Set(s); enriched.forEach((a) => next.delete(a.id)); return next; });
    } else {
      setSelected((s) => { const next = new Set(s); enriched.forEach((a) => next.add(a.id)); return next; });
    }
  };

  const totalPages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE));

  const toggleSort = (field: SortField) => {
    if (sortField === field) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortDir('asc');
    }
  };

  return (
    <div className="p-6 lg:p-8 space-y-6 max-w-screen-xl">

      {/* Page header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-gray-900">Trade Accounts</h2>
          <p className="text-sm text-gray-500 mt-0.5">
            {loading ? 'Loading...' : `${totalCount} total accounts`}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {selected.size > 0 && (
            <Button
              variant="outline"
              size="sm"
              onClick={handleDeleteSelected}
              className="border-red-200 text-red-600 hover:bg-red-50 gap-1.5"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Delete {selected.size} selected
            </Button>
          )}
          {hasAnyDrafts && (
            <Button
              variant="outline"
              size="sm"
              onClick={handleExportCSV}
              className="border-gray-200 text-gray-600 hover:bg-gray-50 gap-1.5"
            >
              <Download className="w-4 h-4" />
              Export CSV
            </Button>
          )}
          <Button
            size="sm"
            onClick={() => { setImportExpanded((v) => !v); setParseResult(null); setPendingAccounts([]); }}
            className="bg-copper-600 hover:bg-copper-700 text-white font-semibold gap-1.5"
          >
            <Package className="w-4 h-4" />
            {importExpanded ? 'Hide import' : 'Import CSV'}
            <ChevronDown className={`w-3.5 h-3.5 transition-transform duration-200 ${importExpanded ? 'rotate-180' : ''}`} />
          </Button>
        </div>
      </div>

      {/* Import success toast */}
      {importSuccess && (
        <div className="flex items-center gap-3 p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm font-medium">
          <CheckCircle className="w-5 h-5 text-emerald-600 flex-shrink-0" />
          <span>{importSuccess.count} trade accounts imported successfully.</span>
          <button onClick={() => setImportSuccess(null)} className="ml-auto text-emerald-400 hover:text-emerald-700">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Import panel */}
      <div className={`grid transition-all duration-300 ease-in-out ${importExpanded ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'}`}>
        <div className="overflow-hidden">
        <Card className="border-copper-100 shadow-sm">
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between">
              <div>
                <CardTitle className="text-base font-bold text-gray-900">Import Lapsed Trade Accounts</CardTitle>
                <p className="text-xs text-gray-400 mt-0.5">
                  Upload your lapsed wholesale customer CSV from QuickBooks, Sage, NetSuite, Unleashed, Cin7, or Shopify B2B
                </p>
              </div>
              <button onClick={() => { setImportExpanded(false); setParseResult(null); setPendingAccounts([]); }}
                className="text-gray-400 hover:text-gray-600">
                <ChevronUp className="w-4 h-4" />
              </button>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">

            {/* Column presets */}
            <div>
              <div className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">Column mapping preset</div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {MAPPING_PRESETS.map((p) => (
                  <div key={p.id} className="p-3 rounded-xl bg-gray-50 border border-gray-100">
                    <div className="text-xs font-bold text-gray-800 mb-0.5">{p.label}</div>
                    <div className="text-xs text-gray-400 leading-relaxed">{p.description}</div>
                  </div>
                ))}
              </div>
              <p className="text-xs text-gray-400 mt-2 flex items-center gap-1">
                <Info className="w-3 h-3" />
                Columns are auto-detected from your file's headers — no manual mapping needed. Required: Company Name, Contact Name, Last Order Date.
              </p>
            </div>

            <CSVDropZone onFileParsed={handleFileParsed} disabled={saving} />

            {/* Sample CSV */}
            <div className="flex items-center justify-between p-3 rounded-xl bg-gray-50 border border-gray-100">
              <div className="text-xs text-gray-500">
                No file handy? Load 6 sample B2B distributor accounts to try the tool instantly.
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={handleLoadSample}
                disabled={saving}
                className="border-gray-200 text-gray-700 text-xs h-8 gap-1.5 flex-shrink-0"
              >
                <FileDown className="w-3.5 h-3.5" />
                Load Sample Wholesale CSV
              </Button>
            </div>

            {/* Trust badge */}
            <div className="flex items-center gap-2 p-3 rounded-lg bg-emerald-50 border border-emerald-100">
              <CheckCircle className="w-3.5 h-3.5 text-emerald-600 flex-shrink-0" />
              <span className="text-xs text-emerald-700 font-medium">
                Emails are kept under 80 words—no marketing fluff, no hype.
              </span>
            </div>

            {/* Recovered revenue potential banner */}
            {parseResult && pendingAccounts.length > 0 && (
              <div className="rounded-xl border border-copper-200 bg-gradient-to-r from-copper-50 to-indigo-50 p-5">
                <div className="flex items-center gap-2 mb-4">
                  <TrendingUp className="w-4 h-4 text-copper-600" />
                  <span className="text-sm font-bold text-gray-900">Recovered Revenue Potential</span>
                  <Badge className="ml-auto bg-copper-100 text-copper-700 border border-copper-200 text-xs font-semibold">
                    Preview — before spending credits
                  </Badge>
                </div>
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                  <div>
                    <div className="text-2xl font-bold text-gray-900">{potential.lapsedCount}</div>
                    <div className="text-xs text-gray-500 mt-0.5">
                      Lapsed accounts detected
                      <span className="block text-gray-400">60+ days or overdue</span>
                    </div>
                  </div>
                  <div>
                    <div className="text-2xl font-bold text-gray-900">
                      {potential.hasValueData
                        ? `£${potential.totalHistoricValue.toLocaleString(undefined, { maximumFractionDigits: 0 })}`
                        : '—'}
                    </div>
                    <div className="text-xs text-gray-500 mt-0.5">
                      Historical order value
                      <span className="block text-gray-400">
                        {potential.hasValueData ? 'avg order value sum' : 'no value column mapped'}
                      </span>
                    </div>
                  </div>
                  <div>
                    <div className="text-2xl font-bold text-emerald-700">
                      {potential.hasValueData
                        ? `£${potential.estPipeline.toLocaleString(undefined, { maximumFractionDigits: 0 })}`
                        : '—'}
                    </div>
                    <div className="text-xs text-gray-500 mt-0.5">
                      Est. Recoverable Pipeline
                      <span className="block text-emerald-600 font-medium">Est. 10% recovery</span>
                    </div>
                  </div>
                  <div>
                    <div className="text-2xl font-bold text-gray-900">
                      {potential.avgMonths !== null ? `${potential.avgMonths}` : '—'}
                    </div>
                    <div className="text-xs text-gray-500 mt-0.5">
                      Average months
                      <span className="block text-gray-400">since last order</span>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* Parse results / warnings */}
            {parseResult && (
              <div className="space-y-3">
                {parseResult.warnings.length > 0 && (
                  <div className="space-y-1.5">
                    {parseResult.warnings.map((w, i) => (
                      <div key={i} className="flex items-start gap-2 p-3 rounded-lg bg-amber-50 border border-amber-100 text-amber-800 text-xs">
                        <AlertTriangle className="w-3.5 h-3.5 flex-shrink-0 mt-0.5 text-amber-500" />
                        <span>{w}</span>
                      </div>
                    ))}
                  </div>
                )}

                <div className="flex items-center justify-between p-4 rounded-xl bg-copper-50 border border-copper-100">
                  <div className="flex items-center gap-3">
                    <div className="w-9 h-9 rounded-lg bg-copper-100 flex items-center justify-center">
                      <Building2 className="w-5 h-5 text-copper-600" />
                    </div>
                    <div>
                      <div className="text-sm font-bold text-gray-900">
                        {parseResult.accounts.length} trade accounts ready to import
                      </div>
                      <div className="text-xs text-gray-500">
                        {parseResult.totalRows} rows parsed
                        {parseResult.skippedRows > 0 && ` · ${parseResult.skippedRows} skipped (no company name)`}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <Button variant="outline" size="sm" onClick={handleCancelImport} className="border-gray-200 text-xs h-8">
                      Cancel
                    </Button>
                    <Button
                      size="sm"
                      onClick={handleConfirmImport}
                      disabled={saving || parseResult.accounts.length === 0}
                      className="bg-copper-600 hover:bg-copper-700 text-white font-semibold text-xs h-8 gap-1.5"
                    >
                      {saving
                        ? <><RefreshCw className="w-3.5 h-3.5 animate-spin" /> Saving...</>
                        : <><CheckCircle className="w-3.5 h-3.5" /> Import accounts</>
                      }
                    </Button>
                  </div>
                </div>

                {/* Preview table */}
                {pendingAccounts.length > 0 && (
                  <div className="rounded-xl border border-gray-100 overflow-hidden">
                    <div className="bg-gray-50 px-4 py-2.5 border-b border-gray-100">
                      <span className="text-xs font-semibold text-gray-500 uppercase tracking-wide">
                        Preview — first {Math.min(5, pendingAccounts.length)} of {pendingAccounts.length} accounts
                      </span>
                    </div>
                    <div className="divide-y divide-gray-50">
                      {pendingAccounts.slice(0, 5).map((a, i) => {
                        const d = daysSinceOrder(a.last_order_date);
                        const st = accountStatus(d, a.order_frequency_days);
                        const cfg = STATUS_CONFIG[st];
                        return (
                          <div key={i} className="flex items-center gap-3 px-4 py-2.5">
                            <div className="w-7 h-7 rounded-full bg-copper-100 flex items-center justify-center text-copper-700 text-xs font-bold flex-shrink-0">
                              {a.company_name[0]?.toUpperCase()}
                            </div>
                            <div className="flex-1 min-w-0">
                              <div className="text-sm font-semibold text-gray-900 truncate">{a.company_name}</div>
                              <div className="text-xs text-gray-400 truncate">
                                {a.contact_name} · {a.last_sku_or_category ?? 'No SKU data'}
                              </div>
                            </div>
                            <div className="text-xs text-gray-400 hidden sm:block">{formatDate(a.last_order_date)}</div>
                            <Badge className={`${cfg.bg} ${cfg.color} border ${cfg.border} text-xs font-semibold`}>
                              <span className={`w-1.5 h-1.5 rounded-full ${cfg.dot} mr-1.5 inline-block`} />
                              {cfg.label}
                            </Badge>
                          </div>
                        );
                      })}
                      {pendingAccounts.length > 5 && (
                        <div className="px-4 py-2.5 text-xs text-gray-400 text-center">
                          + {pendingAccounts.length - 5} more accounts
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}

            {importError && (
              <div className="flex items-start gap-2 p-3 rounded-lg bg-red-50 border border-red-100 text-red-700 text-sm">
                <AlertTriangle className="w-4 h-4 flex-shrink-0 mt-0.5" />
                <span>{importError}</span>
              </div>
            )}
          </CardContent>
        </Card>
        </div>
      </div>

      {/* Fetch error banner */}
      {fetchError && (
        <div className="flex items-start gap-2 p-3 rounded-lg bg-red-50 border border-red-100 text-red-700 text-sm">
          <AlertTriangle className="w-4 h-4 flex-shrink-0 mt-0.5" />
          <span>Could not load trade accounts: {fetchError}</span>
        </div>
      )}

      {/* Generate Reactivation Pack CTA */}
      {totalCount > 0 && !importExpanded && (
        <div className="bg-gradient-to-r from-slate-900 to-slate-800 rounded-2xl p-6 text-white relative overflow-hidden">
          <div className="absolute top-0 right-0 w-56 h-56 bg-copper-500/10 rounded-full -translate-y-1/3 translate-x-1/4 pointer-events-none" />
          <div className="relative flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-4">
              <div className="w-12 h-12 rounded-xl bg-copper-600 flex items-center justify-center flex-shrink-0">
                <Sparkles className="w-6 h-6 text-white" />
              </div>
              <div>
                <h3 className="font-bold text-lg mb-1">Generate Reactivation Pack</h3>
                <p className="text-gray-400 text-sm max-w-md">
                  Write short, SKU-aware check-in drafts for {totalCount} trade accounts — two angles per account, ready for Instantly, Smartlead, HubSpot, or Outlook/Gmail.
                </p>
              </div>
            </div>
            <Button
              onClick={handleGenerate}
              disabled={generating || accounts.length === 0}
              className="bg-copper-600 hover:bg-copper-700 text-white font-semibold gap-2 flex-shrink-0"
            >
              {generating
                ? <><RefreshCw className="w-4 h-4 animate-spin" /> Writing drafts...</>
                : <><Wand2 className="w-4 h-4" /> Generate Reactivation Pack</>}
            </Button>
          </div>
          {generateError && (
            <div className="relative mt-4 flex items-start gap-2 p-3 rounded-lg bg-red-500/10 border border-red-400/30 text-red-200 text-sm">
              <AlertTriangle className="w-4 h-4 flex-shrink-0 mt-0.5" />
              <span>{generateError}</span>
            </div>
          )}
        </div>
      )}

      {/* Status filter pills */}
      <div className="flex flex-wrap gap-2">
        {([
          { key: 'all', label: 'All accounts', icon: Building2, count: totalCount },
          { key: 'lapsed', label: 'Lapsed 60+ days', icon: Clock },
          { key: 'overdue', label: 'Overdue', icon: AlertTriangle },
          { key: 'active', label: 'Active', icon: CheckCircle },
        ] as const).map(({ key, label, icon: Icon }) => (
          <button
            key={key}
            onClick={() => setStatusFilter(key)}
            className={`flex items-center gap-2 px-3.5 py-2 rounded-xl border text-sm font-medium transition-all ${
              statusFilter === key
                ? 'bg-copper-600 text-white border-copper-600 shadow-sm'
                : 'bg-white text-gray-600 border-gray-200 hover:border-gray-300 hover:bg-gray-50'
            }`}
          >
            <Icon className="w-3.5 h-3.5" />
            {label}
          </button>
        ))}
      </div>

      {/* Search + angle toggle */}
      <div className="flex flex-col sm:flex-row gap-3 sm:items-center">
        <div className="relative flex-1">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
          <Input
            placeholder="Search by company, contact or email..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-10 h-10 border-gray-200 bg-white"
          />
          {search && (
            <button onClick={() => setSearch('')} className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600">
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
        {hasAnyDrafts && (
          <div className="flex items-center gap-2 flex-shrink-0">
            <span className="text-xs text-gray-400 font-medium">Draft angle</span>
            <div className="flex rounded-xl border border-gray-200 overflow-hidden">
              {(['a', 'b'] as Angle[]).map((ang) => (
                <button
                  key={ang}
                  onClick={() => setAngle(ang)}
                  className={`px-4 py-2 text-xs font-semibold transition-all ${
                    angle === ang ? 'bg-copper-600 text-white' : 'bg-white text-gray-600 hover:bg-gray-50'
                  }`}
                >
                  Angle {ang.toUpperCase()}
                  <span className="ml-1.5 font-normal text-[10px] opacity-70">
                    {ang === 'a' ? 'Restock' : 'Margin'}
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Data table */}
      <Card className="border-gray-100 shadow-sm overflow-hidden">
        {loading ? (
          <div className="flex flex-col items-center justify-center py-20 text-gray-400">
            <RefreshCw className="w-6 h-6 animate-spin mb-3 text-copper-400" />
            <p className="text-sm">Loading your trade accounts...</p>
          </div>
        ) : totalCount === 0 ? (
          <div className="flex flex-col items-center justify-center py-20 text-center px-8">
            <div className="w-16 h-16 rounded-2xl bg-gray-100 flex items-center justify-center mb-4">
              <Building2 className="w-8 h-8 text-gray-300" />
            </div>
            <h3 className="text-base font-bold text-gray-700 mb-1">No trade accounts yet</h3>
            <p className="text-sm text-gray-400 max-w-xs mb-5">
              Import your lapsed wholesale customer CSV from QuickBooks, Sage, NetSuite, Unleashed, Cin7, or Shopify B2B — or load the sample data to try it out.
            </p>
            <Button
              onClick={() => { setImportExpanded(true); }}
              className="bg-copper-600 hover:bg-copper-700 text-white font-semibold gap-1.5"
              size="sm"
            >
              <Package className="w-4 h-4" /> Import CSV
            </Button>
          </div>
        ) : enriched.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16 text-gray-400 text-sm">
            <Search className="w-6 h-6 mb-2 text-gray-300" />
            No trade accounts match your search or filter.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="bg-gray-50 border-b border-gray-100">
                  <th className="w-10 px-4 py-3">
                    <input
                      type="checkbox"
                      checked={allSelected}
                      onChange={toggleSelectAll}
                      className="w-4 h-4 rounded border-gray-300 text-copper-600 cursor-pointer"
                    />
                  </th>
                  <th className="text-left px-4 py-3">
                    <button
                      onClick={() => toggleSort('company')}
                      className="flex items-center gap-1.5 text-xs font-semibold text-gray-500 uppercase tracking-wide hover:text-gray-800 transition-colors"
                    >
                      Company <SortIcon field="company" active={sortField === 'company'} dir={sortDir} />
                    </button>
                  </th>
                  <th className="text-left px-4 py-3 hidden md:table-cell">
                    <span className="text-xs font-semibold text-gray-500 uppercase tracking-wide">Contact</span>
                  </th>
                  <th className="text-left px-4 py-3">
                    <button
                      onClick={() => toggleSort('last_order_date')}
                      className="flex items-center gap-1.5 text-xs font-semibold text-gray-500 uppercase tracking-wide hover:text-gray-800 transition-colors"
                    >
                      Last Order <SortIcon field="last_order_date" active={sortField === 'last_order_date'} dir={sortDir} />
                    </button>
                  </th>
                  <th className="text-left px-4 py-3 hidden lg:table-cell">
                    <span className="text-xs font-semibold text-gray-500 uppercase tracking-wide">Last SKU / Category</span>
                  </th>
                  <th className="text-left px-4 py-3 hidden lg:table-cell">
                    <button
                      onClick={() => toggleSort('value')}
                      className="flex items-center gap-1.5 text-xs font-semibold text-gray-500 uppercase tracking-wide hover:text-gray-800 transition-colors"
                    >
                      Est. Value <SortIcon field="value" active={sortField === 'value'} dir={sortDir} />
                    </button>
                  </th>
                  <th className="text-left px-4 py-3 hidden xl:table-cell">
                    <span className="text-xs font-semibold text-gray-500 uppercase tracking-wide">Rep</span>
                  </th>
                  <th className="text-left px-4 py-3">
                    <span className="text-xs font-semibold text-gray-500 uppercase tracking-wide">Draft</span>
                  </th>
                  <th className="w-10 px-4 py-3"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50">
                {enriched.map((a) => {
                  const st = statusOf(a);
                  const cfg = STATUS_CONFIG[st];
                  const subject = angle === 'a' ? a.subject_a : a.subject_b;
                  const body = angle === 'a' ? a.body_a : a.body_b;
                  const isSelected = selected.has(a.id);
                  return (
                    <tr
                      key={a.id}
                      className={`group transition-colors ${isSelected ? 'bg-copper-50/50' : 'hover:bg-gray-50/50'}`}
                    >
                      <td className="px-4 py-3.5">
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => {
                            setSelected((s) => {
                              const next = new Set(s);
                              isSelected ? next.delete(a.id) : next.add(a.id);
                              return next;
                            });
                          }}
                          className="w-4 h-4 rounded border-gray-300 text-copper-600 cursor-pointer"
                        />
                      </td>
                      <td className="px-4 py-3.5 cursor-pointer" onClick={() => openDetail(a)}>
                        <div className="flex items-center gap-3">
                          <div className="w-8 h-8 rounded-lg bg-copper-100 flex items-center justify-center text-copper-700 text-xs font-bold flex-shrink-0">
                            {(a.company_name ?? a.name)[0]?.toUpperCase()}
                          </div>
                          <div>
                            <div className="font-semibold text-gray-900 text-sm">{a.company_name ?? a.name}</div>
                            <div className="md:hidden text-xs text-gray-400 mt-0.5">
                              {a.contact_name ?? 'No contact'}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3.5 hidden md:table-cell cursor-pointer" onClick={() => openDetail(a)}>
                        <div className="space-y-0.5">
                          {a.contact_name && (
                            <div className="text-xs text-gray-700 font-medium">{a.contact_name}</div>
                          )}
                          {a.email && (
                            <div className="flex items-center gap-1.5 text-xs text-gray-500">
                              <Mail className="w-3 h-3 text-gray-400 flex-shrink-0" />
                              <span className="truncate max-w-[180px]">{a.email}</span>
                            </div>
                          )}
                          {!a.contact_name && !a.email && <span className="text-xs text-gray-300">—</span>}
                        </div>
                      </td>
                      <td className="px-4 py-3.5 cursor-pointer" onClick={() => openDetail(a)}>
                        <div className="flex items-center gap-1.5 text-sm text-gray-600">
                          <Calendar className="w-3.5 h-3.5 text-gray-400 flex-shrink-0" />
                          <span>{formatDate(a.last_order_date)}</span>
                        </div>
                        <div className="flex items-center gap-1.5 mt-0.5 ml-5">
                          {a.days !== null && (
                            <span className="text-xs text-gray-400">{formatDaysAgo(a.days)}</span>
                          )}
                          {st !== 'unknown' && (
                            <Badge className={`${cfg.bg} ${cfg.color} border ${cfg.border} text-[10px] font-semibold px-1.5 py-0`}>
                              {cfg.label}
                            </Badge>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3.5 hidden lg:table-cell cursor-pointer" onClick={() => openDetail(a)}>
                        {a.last_sku_or_category ? (
                          <span className="text-xs text-gray-600">{a.last_sku_or_category}</span>
                        ) : (
                          <span className="text-xs text-gray-300">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3.5 hidden lg:table-cell cursor-pointer" onClick={() => openDetail(a)}>
                        {a.avg_order_value != null && a.avg_order_value > 0 ? (
                          <span className="text-xs font-semibold text-emerald-600">
                            £{a.avg_order_value.toLocaleString(undefined, { maximumFractionDigits: 0 })}
                          </span>
                        ) : (
                          <span className="text-xs text-gray-300">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3.5 hidden xl:table-cell cursor-pointer" onClick={() => openDetail(a)}>
                        {a.rep_name ? (
                          <span className="text-xs text-gray-600">{a.rep_name}</span>
                        ) : (
                          <span className="text-xs text-gray-300">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3.5 max-w-xs">
                        {subject || body ? (
                          <div
                            className="cursor-pointer"
                            onClick={() => openDetail(a)}
                          >
                            <div className="text-xs font-semibold text-gray-800 truncate">
                              {angle === 'a' ? 'A · ' : 'B · '}{subject ?? '(no subject)'}
                            </div>
                            <div className="text-xs text-gray-400 line-clamp-2 leading-relaxed mt-0.5">
                              {body?.split('\n').filter(Boolean)[1] ?? body ?? ''}
                            </div>
                          </div>
                        ) : (
                          <span className="text-xs text-gray-300 italic">Not generated</span>
                        )}
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="flex items-center gap-1">
                          {hasAnyDrafts && (subject || body) && (
                            <button
                              onClick={(e) => { e.stopPropagation(); copyDraft(a, angle); }}
                              className="text-gray-300 hover:text-copper-600 transition-colors p-1 rounded"
                              title="Copy Draft"
                            >
                              {copiedId === a.id
                                ? <CheckCircle className="w-3.5 h-3.5 text-emerald-500" />
                                : <Copy className="w-3.5 h-3.5" />}
                            </button>
                          )}
                          <button
                            onClick={(e) => { e.stopPropagation(); openDetail(a); }}
                            className="text-gray-300 hover:text-copper-600 transition-colors p-1 rounded"
                            title="View & edit draft"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>

            {/* Table footer with pagination */}
            <div className="px-4 py-3 border-t border-gray-50 flex items-center justify-between bg-gray-50/50">
              <span className="text-xs text-gray-400">
                Showing {page * PAGE_SIZE + 1}–{Math.min((page + 1) * PAGE_SIZE, totalCount)} of {totalCount} accounts
                {selected.size > 0 && ` · ${selected.size} selected`}
              </span>
              <div className="flex items-center gap-1">
                <button
                  onClick={() => setPage((p) => Math.max(0, p - 1))}
                  disabled={page === 0}
                  className="p-1.5 rounded-lg text-gray-400 hover:text-gray-700 hover:bg-gray-100 disabled:opacity-30 disabled:cursor-not-allowed transition-all"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <span className="text-xs text-gray-500 px-2">
                  Page {page + 1} of {totalPages}
                </span>
                <button
                  onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
                  disabled={page >= totalPages - 1}
                  className="p-1.5 rounded-lg text-gray-400 hover:text-gray-700 hover:bg-gray-100 disabled:opacity-30 disabled:cursor-not-allowed transition-all"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>
        )}
      </Card>

      {/* Detail drawer with inline draft editing */}
      <Sheet open={!!detailAccount} onOpenChange={(v) => !v && setDetailAccount(null)}>
        <SheetContent className="w-full sm:max-w-lg overflow-y-auto">
          <SheetHeader>
            <SheetTitle className="text-lg font-bold text-gray-900">
              {detailAccount?.company_name ?? detailAccount?.name}
            </SheetTitle>
          </SheetHeader>
          {detailAccount && (() => {
            const d = daysSinceOrder(detailAccount.last_order_date) ?? detailAccount.days_since_last_order;
            const st = detailAccount.is_overdue && detailAccount.order_frequency_days ? 'overdue' : accountStatus(d, detailAccount.order_frequency_days);
            const cfg = STATUS_CONFIG[st];
            const subject = detailAngle === 'a' ? detailAccount.subject_a : detailAccount.subject_b;
            const body = detailAngle === 'a' ? detailAccount.body_a : detailAccount.body_b;
            return (
              <div className="space-y-6 mt-6">
                {/* Account facts */}
                <div className="grid grid-cols-2 gap-3">
                  {[
                    { label: 'Contact', value: detailAccount.contact_name ?? '—' },
                    { label: 'Email', value: detailAccount.email ?? '—' },
                    { label: 'Last Order', value: `${formatDate(detailAccount.last_order_date)}${d !== null ? ` · ${formatDaysAgo(d)}` : ''}` },
                    { label: 'Status', value: cfg.label },
                    { label: 'Last SKU / Category', value: detailAccount.last_sku_or_category ?? '—' },
                    { label: 'Est. Value', value: detailAccount.avg_order_value != null ? `£${detailAccount.avg_order_value.toLocaleString(undefined, { maximumFractionDigits: 0 })}` : '—' },
                    { label: 'Rep', value: detailAccount.rep_name ?? '—' },
                    { label: 'Order Frequency', value: detailAccount.order_frequency_days ? `${detailAccount.order_frequency_days} days` : '—' },
                  ].map((f) => (
                    <div key={f.label} className="p-3 rounded-xl bg-gray-50 border border-gray-100">
                      <div className="text-[10px] font-semibold text-gray-400 uppercase tracking-wide mb-0.5">{f.label}</div>
                      <div className="text-sm text-gray-800 truncate" title={String(f.value)}>{f.value}</div>
                    </div>
                  ))}
                </div>

                {/* Draft */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-semibold text-gray-500 uppercase tracking-wide">Reactivation Draft</h4>
                    <div className="flex rounded-lg border border-gray-200 overflow-hidden">
                      {(['a', 'b'] as Angle[]).map((ang) => (
                        <button
                          key={ang}
                          onClick={() => {
                            setDetailAngle(ang);
                            setDetailEditing(false);
                            setDetailDraft({
                              subject: (ang === 'a' ? detailAccount.subject_a : detailAccount.subject_b) ?? '',
                              body: (ang === 'a' ? detailAccount.body_a : detailAccount.body_b) ?? '',
                            });
                          }}
                          className={`px-3 py-1.5 text-xs font-semibold transition-all ${
                            detailAngle === ang ? 'bg-copper-600 text-white' : 'bg-white text-gray-600 hover:bg-gray-50'
                          }`}
                        >
                          {ang === 'a' ? 'Angle A' : 'Angle B'}
                        </button>
                      ))}
                    </div>
                  </div>

                  {subject || body ? (
                    detailEditing ? (
                      <div className="space-y-3">
                        <Input
                          value={detailDraft.subject}
                          onChange={(e) => setDetailDraft((p) => ({ ...p, subject: e.target.value }))}
                          placeholder="Subject line"
                          className="h-10 border-gray-200"
                        />
                        <textarea
                          value={detailDraft.body}
                          onChange={(e) => setDetailDraft((p) => ({ ...p, body: e.target.value }))}
                          rows={10}
                          className="w-full rounded-lg border border-gray-200 bg-white p-3 text-sm text-gray-700 leading-relaxed focus:outline-none focus:ring-2 focus:ring-copper-500 resize-none"
                        />
                        <div className="flex items-center gap-2">
                          <Button size="sm" onClick={saveDetail} className="bg-copper-600 hover:bg-copper-700 text-white text-xs h-8">
                            Save draft
                          </Button>
                          <Button variant="outline" size="sm" onClick={() => setDetailEditing(false)} className="border-gray-200 text-xs h-8">
                            Cancel
                          </Button>
                          <span className="text-xs text-gray-400 ml-auto">
                            {detailDraft.body.split(/\s+/).filter(Boolean).length} words
                          </span>
                        </div>
                      </div>
                    ) : (
                      <div className="rounded-xl border border-gray-100 bg-gray-50 p-4">
                        <div className="mb-3 pb-3 border-b border-gray-100">
                          <div className="text-xs text-gray-400 mb-0.5">Subject</div>
                          <div className="text-sm font-semibold text-gray-800">{subject}</div>
                        </div>
                        <div className="text-sm text-gray-700 whitespace-pre-wrap leading-relaxed">{body}</div>
                        <div className="flex items-center gap-2 mt-4 pt-3 border-t border-gray-100">
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => copyDraft(detailAccount, detailAngle)}
                            className="border-gray-200 text-gray-700 text-xs h-8 gap-1.5"
                          >
                            <Copy className="w-3.5 h-3.5" /> Copy Draft
                          </Button>
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => {
                              setDetailDraft({ subject: subject ?? '', body: body ?? '' });
                              setDetailEditing(true);
                            }}
                            className="border-gray-200 text-gray-700 text-xs h-8 gap-1.5"
                          >
                            <Pencil className="w-3.5 h-3.5" /> Edit
                          </Button>
                          <span className="text-xs text-gray-400 ml-auto">
                            {(body ?? '').split(/\s+/).filter(Boolean).length} words
                          </span>
                        </div>
                      </div>
                    )
                  ) : (
                    <div className="rounded-xl border border-dashed border-gray-200 p-6 text-center">
                      <p className="text-sm text-gray-400 mb-3">No {detailAngle === 'a' ? 'Angle A' : 'Angle B'} draft generated yet for this account.</p>
                      <Button size="sm" onClick={handleGenerate} disabled={generating} className="bg-copper-600 hover:bg-copper-700 text-white text-xs gap-1.5">
                        {generating ? <><RefreshCw className="w-3.5 h-3.5 animate-spin" /> Writing...</> : <><Sparkles className="w-3.5 h-3.5" /> Generate Reactivation Pack</>}
                      </Button>
                    </div>
                  )}
                </div>
              </div>
            );
          })()}
        </SheetContent>
      </Sheet>
    </div>
  );
}
