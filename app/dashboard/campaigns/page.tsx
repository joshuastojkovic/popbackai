'use client';

import { useState, useEffect, useCallback } from 'react';
import { supabase } from '@/lib/supabase';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import {
  Plus,
  Play,
  Pause,
  BarChart3,
  Users,
  TrendingUp,
  Zap,
  ChevronRight,
  ChevronLeft,
  Mail,
  Clock,
  RefreshCw,
  X,
  Check,
  CheckCircle,
  Sparkles,
  Target,
  AlertTriangle,
  Trash2,
  XCircle,
  Archive,
  RotateCcw,
  EyeOff,
  Eye,
  ShieldCheck,
  Send,
  FileText,
} from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { useClientData } from '@/contexts/ClientDataContext';
import { useAuth } from '@/contexts/AuthContext';
import {
  accountDaysSinceOrder,
  accountIsLapsed,
  accountHistoricalValue,
  REACTIVATION_RATE,
} from '@/lib/analytics';

// ── types ────────────────────────────────────────────────────────────────────

type CampaignStatus = 'active' | 'paused' | 'draft' | 'completed' | 'cancelled';
type Channel = 'email' | 'sms';
type Segment = 'lapsed_60' | 'lapsed_90' | 'lapsed_180' | 'lapsed_365' | 'all_lapsed';
type Angle = 'a' | 'b';

type Campaign = {
  id: string;
  name: string;
  status: CampaignStatus;
  channel: Channel;
  target_segment: Segment;
  target_description: string | null;
  message_subject: string | null;
  message_body: string | null;
  recipient_count: number;
  sent: number;
  opened: number;
  converted: number;
  created_at: string;
  launched_at: string | null;
  scheduled_for: string | null;
  deleted_at: string | null;
};

type ClientRow = {
  id: string;
  email: string | null;
  last_order_date?: string | null;
  last_visit_date?: string | null;
  order_frequency_days?: number | null;
  avg_order_value?: number | null;
  last_sku_or_category?: string | null;
};

type AiRecommendation = {
  segment: Segment;
  label: string;
  clientCount: number;
  contactedCount: number;
  estimatedRevenue: string;
  historicalValue: number;
  urgency: 'high' | 'medium' | 'low';
  reason: string;
  suggestedSubject: string;
  suggestedBody: string;
};

// ── shared eligibility (mirrors the edge function and shared selector layer) ──

function accountPassesSegment(client: ClientRow, segment: Segment): boolean {
  const days = accountDaysSinceOrder(client);
  if (days === null) return false;
  if (!accountIsLapsed(client)) return false;
  const min = segment === 'all_lapsed' ? 60 : { lapsed_60: 60, lapsed_90: 90, lapsed_180: 180, lapsed_365: 365 }[segment];
  if (days < min) return false;
  const max = { lapsed_60: 90, lapsed_90: 180, lapsed_180: 365 }[segment as 'lapsed_60' | 'lapsed_90' | 'lapsed_180'];
  if (max !== undefined && days >= max) return false;
  return true;
}

function segmentClients(clients: ClientRow[], segment: Segment, exclude: Set<string>): ClientRow[] {
  return clients.filter(c => !exclude.has(c.id) && accountPassesSegment(c, segment));
}

function countWords(text: string): number {
  return text.trim().split(/\s+/).filter(Boolean).length;
}

function formatPound(n: number): string {
  return `£${n.toLocaleString('en-GB', { maximumFractionDigits: 0 })}`;
}

// ── constants ─────────────────────────────────────────────────────────────────

const SEGMENT_OPTIONS: { value: Segment; label: string }[] = [
  { value: 'lapsed_60',  label: 'Overdue 2–3 months' },
  { value: 'lapsed_90',  label: 'Lapsed 3–6 months' },
  { value: 'lapsed_180', label: 'Lapsed 6–12 months' },
  { value: 'lapsed_365', label: 'Dormant 12+ months' },
  { value: 'all_lapsed', label: 'All lapsed accounts' },
];

const BULK_SEND_BLOCKED_MESSAGE = 'Bulk sending is enabled after account verification—use Send Test Email to Me to preview your drafts.';

const STATUS_CONFIG: Record<CampaignStatus, { label: string; color: string; bg: string; dot: string }> = {
  active:    { label: 'Sent',      color: 'text-emerald-700', bg: 'bg-emerald-50',  dot: 'bg-emerald-500' },
  paused:    { label: 'Paused',    color: 'text-amber-700',   bg: 'bg-amber-50',    dot: 'bg-amber-400' },
  draft:     { label: 'Draft',     color: 'text-slate-600',   bg: 'bg-slate-100',   dot: 'bg-slate-400' },
  completed: { label: 'Completed', color: 'text-copper-700',  bg: 'bg-copper-50',   dot: 'bg-copper-500' },
  cancelled: { label: 'Cancelled', color: 'text-red-700',     bg: 'bg-red-50',      dot: 'bg-red-500' },
};

// ── AI recommendation engine (rule-based on real account data) ─────────────────

function buildRecommendations(clients: ClientRow[], excludeClientIds?: Set<string>): AiRecommendation[] {
  const exclude = excludeClientIds ?? new Set<string>();
  const recs: AiRecommendation[] = [];

  const tierDefs: { segment: Segment; label: string; urgency: 'high' | 'medium' | 'low'; reason: (n: number) => string; subject: string; body: string }[] = [
    {
      segment: 'lapsed_90',
      label: 'Lapsed Win-Back — Angle B',
      urgency: 'high',
      reason: (n) => `${n} accounts are 3–6 months past their reorder window — the stage where a margin or price-lock angle is usually needed to shift the order back.`,
      subject: 'Price lock on your usual range',
      body: 'Hi {{first_name}},\n\nIt has been {{days_since_order}} days since your last order. I can hold your pricing on the usual range for the next order if it helps.\n\nReply with quantities or a delivery date and I will send a quote the same day.\n\n{{rep_name}}',
    },
    {
      segment: 'lapsed_180',
      label: 'Dormant Re-engagement — Angle B',
      urgency: 'medium',
      reason: (n) => `${n} accounts are 6–12 months dormant. A concrete commercial hook (price-lock, margin or lead time) gives the buyer a reason to move the order back.`,
      subject: 'Lead times improved since your last order',
      body: 'Hi {{first_name}},\n\nIt has been {{days_since_order}} days since your last order. Lead times and stock position have improved since then.\n\nIf it is useful I can send an updated price list and current availability for the range you were buying.\n\n{{rep_name}}',
    },
    {
      segment: 'lapsed_60',
      label: 'Early Overdue Nudge — Angle A',
      urgency: 'high',
      reason: (n) => `${n} accounts are just 2–3 months overdue — a short restock check-in now is the highest-conversion opportunity.`,
      subject: 'Restock check-in',
      body: 'Hi {{first_name}},\n\nChecking in — it has been {{days_since_order}} days since your last order. Stock is ready to ship on short notice.\n\nReply with quantities or a delivery date and I will send a quote the same day.\n\n{{rep_name}}',
    },
    {
      segment: 'lapsed_365',
      label: 'Dormant Recovery — Angle A',
      urgency: 'low',
      reason: (n) => `${n} accounts haven't ordered in over a year. One rep-signed re-engagement note is the best chance of recovering the relationship.`,
      subject: 'Checking in on your account',
      body: 'Hi {{first_name}},\n\nIt has been {{days_since_order}} days since your last order. I wanted to check whether the account is still active and whether there is anything we should be quoting for.\n\nHappy to send current availability and pricing.\n\n{{rep_name}}',
    },
  ];

  for (const tier of tierDefs) {
    const matched = segmentClients(clients, tier.segment, exclude);
    if (matched.length === 0) continue;
    const historicalValue = matched.reduce((s, c) => s + accountHistoricalValue(c), 0);
    const contactedCount = clients.filter(c => exclude.has(c.id) && accountPassesSegment(c, tier.segment)).length;
    recs.push({
      segment: tier.segment,
      label: tier.label,
      clientCount: matched.length,
      contactedCount,
      historicalValue,
      estimatedRevenue: formatPound(Math.round(historicalValue * REACTIVATION_RATE)),
      urgency: tier.urgency,
      reason: tier.reason(matched.length),
      suggestedSubject: tier.subject,
      suggestedBody: tier.body,
    });
  }

  const order = { high: 0, medium: 1, low: 2 };
  return recs.sort((a, b) => order[a.urgency] - order[b.urgency]);
}

// ── sub-components ────────────────────────────────────────────────────────────

function UrgencyDot({ urgency }: { urgency: 'high' | 'medium' | 'low' }) {
  const cls = urgency === 'high' ? 'bg-red-500' : urgency === 'medium' ? 'bg-amber-400' : 'bg-copper-400';
  return <span className={`inline-block w-2 h-2 rounded-full ${cls}`} />;
}

function StatusPill({ status }: { status: CampaignStatus }) {
  const config = STATUS_CONFIG[status];
  return (
    <Badge className={`${config.bg} ${config.color} border border-slate-200 text-xs font-semibold`}>
      <span className={`w-1.5 h-1.5 rounded-full ${config.dot} mr-1.5 ${status === 'active' ? 'animate-pulse' : ''}`} />
      {config.label}
    </Badge>
  );
}

// ── 3-stage launch drawer ──────────────────────────────────────────────────────

type CreateModalProps = {
  open: boolean;
  onClose: () => void;
  onCreated: () => void;
  clients: ClientRow[];
  initialRec?: AiRecommendation | null;
  excludeClientIds?: Set<string>;
  senderEmail: string | null;
  canBulkSend: boolean;
};

function LaunchFlow({ open, onClose, onCreated, clients, initialRec, excludeClientIds, senderEmail, canBulkSend }: CreateModalProps) {
  const { toast } = useToast();
  const [step, setStep] = useState<1 | 2 | 3>(initialRec ? 2 : 1);
  const [selectedRec, setSelectedRec] = useState<AiRecommendation | null>(initialRec ?? null);

  const [name, setName] = useState('');
  const [channel] = useState<Channel>('email');
  const [segment, setSegment] = useState<Segment>('lapsed_90');
  const [angle, setAngle] = useState<Angle>('a');
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);

  const recommendations = buildRecommendations(clients, excludeClientIds);
  const recipientCount = segmentClients(clients, segment, excludeClientIds ?? new Set()).length;

  const bodyWords = countWords(body);
  const subjectChars = subject.length;
  const bodyHasExclamation = /!/.test(body);
  const bodyHasBuzzword = /circle back|hope this finds you well|miss you|synergy|unlock/i.test(body);

  const reset = useCallback(() => {
    setStep(initialRec ? 2 : 1);
    setSelectedRec(initialRec ?? null);
    setName('');
    setSegment('lapsed_90');
    setAngle('a');
    setSubject('');
    setBody('');
    setError('');
  }, [initialRec]);

  useEffect(() => {
    if (!open) reset();
  }, [open, reset]);

  const applyRec = (rec: AiRecommendation) => {
    setSelectedRec(rec);
    setName(rec.label);
    setSegment(rec.segment);
    setSubject(rec.suggestedSubject);
    setBody(rec.suggestedBody);
    setStep(2);
  };

  const handleTestSend = async () => {
    setTesting(true);
    setError('');
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session?.user) {
        setError('Your session has expired. Please sign in again.');
        setTesting(false);
        return;
      }
      const res = await fetch(
        `${process.env.NEXT_PUBLIC_SUPABASE_URL}/functions/v1/send-campaign`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${session.access_token}`,
          },
          body: JSON.stringify({
            testSend: true,
            subject,
            body,
          }),
        }
      );
      const result = await res.json();
      if (!res.ok) {
        toast({ title: 'Test email failed', description: result.error ?? 'Unknown error from the email provider.', variant: 'destructive' });
      } else {
        toast({ title: 'Test email sent', description: `A rendered preview was sent to ${result.to}. Check your inbox before launching.` });
      }
    } catch {
      toast({ title: 'Test email failed', description: 'Could not reach the email service. Try again.', variant: 'destructive' });
    }
    setTesting(false);
  };

  const handleSave = async (launch: boolean) => {
    if (!name.trim()) { setError('Campaign name is required.'); setStep(3); return; }
    if (launch && !canBulkSend) {
      setError(BULK_SEND_BLOCKED_MESSAGE);
      setStep(3);
      return;
    }
    setSaving(true);
    setError('');

    const { data: { session } } = await supabase.auth.getSession();
    if (!session?.user) {
      setError('Your session has expired. Please sign in again.');
      setSaving(false);
      return;
    }

    const segmentOption = SEGMENT_OPTIONS.find(s => s.value === segment);
    const campaignData = {
      user_id: session.user.id,
      name: name.trim(),
      status: launch ? 'active' : 'draft',
      channel,
      target_segment: segment,
      target_description: segmentOption?.label ?? segment,
      message_subject: subject.trim() || null,
      message_body: body.trim() || null,
      recipient_count: recipientCount,
      launched_at: launch ? new Date().toISOString() : null,
    };
    const { data: inserted, error: err } = await supabase.from('campaigns').insert(campaignData).select('id').single();

    if (err || !inserted) {
      setError(err?.message ?? 'Could not save the campaign. Please try again.');
      setSaving(false);
      return;
    }

    if (launch) {
      const res = await fetch(
        `${process.env.NEXT_PUBLIC_SUPABASE_URL}/functions/v1/send-campaign`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${session.access_token}`,
          },
          body: JSON.stringify({ campaignId: inserted.id, angle }),
        }
      );
      const result = await res.json();
      if (!res.ok) {
        setError(result.error ?? 'Campaign saved but emails could not be sent. Check your email provider settings.');
        setSaving(false);
        onCreated();
        return;
      }
      if (result.sent === 0 && result.message) {
        toast({ title: 'No emails sent', description: result.message, variant: 'destructive' });
      } else if (result.failed > 0) {
        toast({
          title: `Sent ${result.sent} of ${result.total}`,
          description: `${result.failed} failed${result.skipped > 0 ? `, ${result.skipped} skipped (do-not-contact)` : ''}. First failure: ${result.errors?.[0] ?? 'unknown'}`,
          variant: 'destructive',
        });
      } else {
        toast({
          title: 'Campaign launched',
          description: `${result.sent} emails sent.${result.skipped > 0 ? ` ${result.skipped} skipped on the do-not-contact list.` : ''}`,
        });
      }
    }

    onCreated();
    onClose();
    setSaving(false);
  };

  const steps = [
    { n: 1 as const, label: 'Select Cohort' },
    { n: 2 as const, label: 'Inspect Drafts' },
    { n: 3 as const, label: 'Dry-Run & Send' },
  ];

  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto p-0">
        <DialogHeader className="px-6 pt-6 pb-0">
          <DialogTitle className="text-lg font-bold text-slate-900">New Reactivation Campaign</DialogTitle>
          <DialogDescription className="text-sm text-slate-500 mt-0.5">
            {step === 1 && 'Pick a lapsed cohort and the draft angle to send.'}
            {step === 2 && 'Inspect and edit the rendered message. Keep it under 80 words.'}
            {step === 3 && 'Run the pre-launch checks, send a test, then launch.'}
          </DialogDescription>

          {/* Stepper */}
          <div className="flex items-center gap-2 mt-4">
            {steps.map((s, i) => (
              <div key={s.n} className="flex items-center gap-2 flex-1">
                <button
                  onClick={() => s.n < step && setStep(s.n)}
                  className={`flex items-center gap-2 text-xs font-semibold ${s.n === step ? 'text-copper-700' : s.n < step ? 'text-emerald-600 cursor-pointer' : 'text-slate-300'}`}
                >
                  <span className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] border ${
                    s.n === step ? 'bg-copper-600 text-white border-copper-600' : s.n < step ? 'bg-emerald-50 text-emerald-600 border-emerald-200' : 'bg-slate-50 text-slate-300 border-slate-200'
                  }`}>
                    {s.n < step ? <Check className="w-3 h-3" /> : s.n}
                  </span>
                  <span className="hidden sm:inline">{s.label}</span>
                </button>
                {i < steps.length - 1 && <div className={`h-px flex-1 ${s.n < step ? 'bg-emerald-200' : 'bg-slate-100'}`} />}
              </div>
            ))}
          </div>
        </DialogHeader>

        <div className="px-6 pb-6 pt-4 space-y-4">
          {/* ── STEP 1: cohort + angle ── */}
          {step === 1 && (
            <>
              {recommendations.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-12 text-center">
                  <div className="w-14 h-14 rounded-2xl bg-slate-100 flex items-center justify-center mb-4">
                    <Users className="w-7 h-7 text-slate-300" />
                  </div>
                  <h3 className="font-bold text-slate-700 mb-1">No lapsed cohorts</h3>
                  <p className="text-sm text-slate-400 max-w-xs">
                    Import your trade accounts first and recommendations will appear based on their order history.
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {recommendations.map((rec) => (
                    <button
                      key={rec.segment}
                      onClick={() => applyRec(rec)}
                      className="w-full text-left p-4 rounded-xl border border-slate-200 hover:border-copper-300 hover:bg-copper-50/40 transition-all group"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-start gap-3 flex-1 min-w-0">
                          <div className="w-9 h-9 rounded-lg bg-copper-100 flex items-center justify-center flex-shrink-0 mt-0.5">
                            <Sparkles className="w-5 h-5 text-copper-600" />
                          </div>
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2 flex-wrap mb-1">
                              <span className="font-bold text-slate-900 text-sm">{rec.label}</span>
                              <UrgencyDot urgency={rec.urgency} />
                              <span className="text-xs text-slate-400">{rec.urgency} priority</span>
                            </div>
                            <p className="text-xs text-slate-500 leading-relaxed">{rec.reason}</p>
                            <div className="flex items-center gap-4 mt-2">
                              <span className="text-xs font-semibold text-slate-700 tabular-nums">
                                <span className="text-copper-600">{rec.clientCount}</span> accounts
                              </span>
                              {rec.contactedCount > 0 && (
                                <span className="text-xs font-semibold text-emerald-600 flex items-center gap-1 tabular-nums">
                                  <Check className="w-3 h-3" />
                                  <span className="tabular-nums">{rec.contactedCount}</span> already contacted
                                </span>
                              )}
                              <span className="text-xs font-semibold text-emerald-700 tabular-nums">
                                ~{rec.estimatedRevenue} pipeline <span className="font-normal text-slate-400">(10%)</span>
                              </span>
                            </div>
                          </div>
                        </div>
                        <ChevronRight className="w-4 h-4 text-slate-300 group-hover:text-copper-500 transition-colors flex-shrink-0 mt-1" />
                      </div>
                    </button>
                  ))}
                </div>
              )}

              <div className="pt-2 border-t border-slate-100 flex items-center justify-between">
                <span className="text-xs text-slate-400 tabular-nums">
                  Based on {clients.length} trade accounts
                </span>
                <button
                  onClick={() => { setSelectedRec(null); setName(''); setSubject(''); setBody(''); setStep(2); }}
                  className="text-sm text-copper-600 hover:text-copper-700 font-medium"
                >
                  Build manually instead
                </button>
              </div>
            </>
          )}

          {/* ── STEP 2: message inspector ── */}
          {step === 2 && (
            <>
              {selectedRec && (
                <div className="flex items-start gap-3 p-3.5 rounded-xl bg-copper-50 border border-copper-100">
                  <Sparkles className="w-4 h-4 text-copper-600 flex-shrink-0 mt-0.5" />
                  <p className="text-xs text-copper-800 font-medium flex-1">
                    The advisor pre-filled this draft from real account data — edit anything before launch.
                  </p>
                  <button onClick={() => setStep(1)} className="text-slate-400 hover:text-slate-600">
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              {/* Angle selector */}
              <div>
                <Label className="text-xs font-semibold text-slate-700 mb-1.5 block">Draft angle</Label>
                <div className="grid grid-cols-2 gap-2">
                  {([
                    { id: 'a' as Angle, title: 'Angle A — Restock check-in', desc: 'Operational: last SKU, stock ready, days overdue' },
                    { id: 'b' as Angle, title: 'Angle B — Commercial hook', desc: 'Margin / price-lock / lead-time reason to return' },
                  ]).map(a => (
                    <button
                      key={a.id}
                      onClick={() => setAngle(a.id)}
                      className={`text-left p-3 rounded-lg border text-xs transition-all ${
                        angle === a.id
                          ? 'border-copper-400 bg-copper-50 ring-1 ring-copper-300'
                          : 'border-slate-200 bg-white hover:border-slate-300'
                      }`}
                    >
                      <div className="font-semibold text-slate-800 mb-0.5">{a.title}</div>
                      <div className="text-slate-500 leading-relaxed">{a.desc}</div>
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <Label className="text-xs font-semibold text-slate-700 mb-1.5 block">Campaign name</Label>
                  <Input
                    value={name}
                    onChange={e => setName(e.target.value)}
                    placeholder="e.g. Lapsed Win-Back — Angle B"
                    className="h-10 border-slate-200"
                  />
                </div>
                <div>
                  <Label className="text-xs font-semibold text-slate-700 mb-1.5 block">Target cohort</Label>
                  <select
                    value={segment}
                    onChange={e => setSegment(e.target.value as Segment)}
                    className="w-full h-10 px-3 rounded-lg border border-slate-200 bg-white text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-copper-500"
                  >
                    {SEGMENT_OPTIONS.map(s => (
                      <option key={s.value} value={s.value}>{s.label}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className={`flex items-center gap-2 px-3.5 py-2.5 rounded-lg text-sm tabular-nums ${
                recipientCount > 0 ? 'bg-emerald-50 border border-emerald-100' : 'bg-amber-50 border border-amber-100'
              }`}>
                <Target className={`w-4 h-4 flex-shrink-0 ${recipientCount > 0 ? 'text-emerald-600' : 'text-amber-500'}`} />
                {recipientCount > 0 ? (
                  <span className="text-emerald-800 font-medium">
                    <strong>{recipientCount}</strong> accounts match this cohort
                  </span>
                ) : (
                  <span className="text-amber-700">No lapsed accounts match this cohort yet — import your trade accounts first.</span>
                )}
              </div>

              <div>
                <Label className="text-xs font-semibold text-slate-700 mb-1.5 block">Email subject</Label>
                <Input
                  value={subject}
                  onChange={e => setSubject(e.target.value)}
                  placeholder="e.g. Restock check-in"
                  className="h-10 border-slate-200"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <Label className="text-xs font-semibold text-slate-700">Message body</Label>
                  <span className={`text-xs font-semibold tabular-nums ${bodyWords > 80 ? 'text-red-600' : 'text-slate-400'}`}>
                    {bodyWords} / 80 words
                  </span>
                </div>
                <Textarea
                  value={body}
                  onChange={e => setBody(e.target.value)}
                  placeholder="Write your message... Use {{first_name}}, {{company_name}}, {{last_order}} and {{days_since_order}} to personalise."
                  rows={8}
                  className={`border-slate-200 resize-none text-sm ${bodyWords > 80 ? 'border-red-300 focus:ring-red-300' : ''}`}
                />
                <p className="text-xs text-slate-400 mt-1">
                  Tags {'{{first_name}}'}, {'{{company_name}}'}, {'{{last_order}}'}, {'{{rep_name}}'} and {'{{days_since_order}}'} are replaced automatically when sending.
                </p>
              </div>

              <div className="flex items-center justify-between pt-2 border-t border-slate-100">
                <button onClick={() => setStep(1)} className="text-sm text-slate-500 hover:text-slate-700 flex items-center gap-1">
                  <ChevronLeft className="w-4 h-4" /> Back
                </button>
                <Button
                  size="sm"
                  onClick={() => setStep(3)}
                  className="bg-copper-600 hover:bg-copper-700 text-white font-semibold text-xs h-9 gap-1.5"
                >
                  Continue to guardrails <ChevronRight className="w-3.5 h-3.5" />
                </Button>
              </div>
            </>
          )}

          {/* ── STEP 3: guardrails & launch ── */}
          {step === 3 && (
            <>
              <div className="space-y-2">
                <div className="text-xs font-semibold text-slate-700 uppercase tracking-wide mb-2">Pre-launch checks</div>

                <div className={`flex items-center gap-3 p-3 rounded-lg border ${bodyWords <= 80 ? 'border-emerald-100 bg-emerald-50' : 'border-red-100 bg-red-50'}`}>
                  {bodyWords <= 80 ? <CheckCircle className="w-4 h-4 text-emerald-600 flex-shrink-0" /> : <AlertTriangle className="w-4 h-4 text-red-500 flex-shrink-0" />}
                  <div className="text-xs flex-1">
                    <div className={`font-semibold ${bodyWords <= 80 ? 'text-emerald-800' : 'text-red-700'}`}>Word count</div>
                    <div className={`${bodyWords <= 80 ? 'text-emerald-700' : 'text-red-600'} tabular-nums`}>{bodyWords} words — limit 80.</div>
                  </div>
                  {bodyWords > 80 && <Button variant="outline" size="sm" className="h-7 text-xs" onClick={() => setStep(2)}>Fix</Button>}
                </div>

                <div className={`flex items-center gap-3 p-3 rounded-lg border ${!bodyHasExclamation && !bodyHasBuzzword ? 'border-emerald-100 bg-emerald-50' : 'border-amber-100 bg-amber-50'}`}>
                  {!bodyHasExclamation && !bodyHasBuzzword ? <CheckCircle className="w-4 h-4 text-emerald-600 flex-shrink-0" /> : <AlertTriangle className="w-4 h-4 text-amber-500 flex-shrink-0" />}
                  <div className="text-xs flex-1">
                    <div className={`font-semibold ${!bodyHasExclamation && !bodyHasBuzzword ? 'text-emerald-800' : 'text-amber-800'}`}>Tone check</div>
                    <div className={`${!bodyHasExclamation && !bodyHasBuzzword ? 'text-emerald-700' : 'text-amber-700'}`}>
                      {!bodyHasExclamation && !bodyHasBuzzword ? 'No exclamation marks, no filler phrases.' : 'Found exclamation marks or filler phrases ("miss you", "unlock" etc.) — wholesale drafts read better without them.'}
                    </div>
                  </div>
                  {(bodyHasExclamation || bodyHasBuzzword) && <Button variant="outline" size="sm" className="h-7 text-xs" onClick={() => setStep(2)}>Fix</Button>}
                </div>

                <div className={`flex items-center gap-3 p-3 rounded-lg border ${subjectChars > 0 ? 'border-emerald-100 bg-emerald-50' : 'border-red-100 bg-red-50'}`}>
                  {subjectChars > 0 ? <CheckCircle className="w-4 h-4 text-emerald-600 flex-shrink-0" /> : <AlertTriangle className="w-4 h-4 text-red-500 flex-shrink-0" />}
                  <div className="text-xs flex-1">
                    <div className={`font-semibold ${subjectChars > 0 ? 'text-emerald-800' : 'text-red-700'}`}>Subject line</div>
                    <div className={`${subjectChars > 0 ? 'text-emerald-700' : 'text-red-600'} tabular-nums`}>{subjectChars} characters</div>
                  </div>
                  {subjectChars === 0 && <Button variant="outline" size="sm" className="h-7 text-xs" onClick={() => setStep(2)}>Fix</Button>}
                </div>

                <div className={`flex items-center gap-3 p-3 rounded-lg border ${recipientCount > 0 ? 'border-emerald-100 bg-emerald-50' : 'border-amber-100 bg-amber-50'}`}>
                  {recipientCount > 0 ? <CheckCircle className="w-4 h-4 text-emerald-600 flex-shrink-0" /> : <AlertTriangle className="w-4 h-4 text-amber-500 flex-shrink-0" />}
                  <div className="text-xs flex-1">
                    <div className={`font-semibold ${recipientCount > 0 ? 'text-emerald-800' : 'text-amber-800'}`}>Recipients & suppression</div>
                    <div className={`${recipientCount > 0 ? 'text-emerald-700' : 'text-amber-700'} tabular-nums`}>
                      {recipientCount} accounts will receive this. Addresses on the do-not-contact list are skipped automatically at launch.
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-3 p-3 rounded-lg border border-slate-100 bg-slate-50">
                  <ShieldCheck className="w-4 h-4 text-slate-500 flex-shrink-0" />
                  <div className="text-xs flex-1">
                    <div className="font-semibold text-slate-700">Dry-run test email</div>
                    <div className="text-slate-500">
                      {senderEmail ? `Sends one rendered copy to ${senderEmail} before you commit the batch.` : 'Sign-in session provides the test recipient.'}
                    </div>
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={handleTestSend}
                    disabled={testing}
                    className="h-8 text-xs gap-1.5"
                  >
                    {testing ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                    {testing ? 'Sending...' : 'Send test to me'}
                  </Button>
                </div>
              </div>

              {!canBulkSend && (
                <div className="flex items-start gap-2 p-3 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 text-xs">
                  <AlertTriangle className="w-3.5 h-3.5 flex-shrink-0 mt-0.5" />
                  {BULK_SEND_BLOCKED_MESSAGE}
                </div>
              )}

              {error && (
                <div className="flex items-center gap-2 p-3 rounded-lg bg-red-50 border border-red-100 text-red-700 text-xs">
                  <AlertTriangle className="w-3.5 h-3.5 flex-shrink-0" />
                  {error}
                </div>
              )}

              <div className="flex items-center justify-between pt-3 border-t border-slate-100">
                <button onClick={() => setStep(2)} className="text-sm text-slate-500 hover:text-slate-700 flex items-center gap-1">
                  <ChevronLeft className="w-4 h-4" /> Back
                </button>
                <div className="flex items-center gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => handleSave(false)}
                    disabled={saving}
                    className="border-slate-200 text-slate-700 text-xs h-9"
                  >
                    <FileText className="w-3.5 h-3.5 mr-1.5" /> Save as draft
                  </Button>
                  <Button
                    size="sm"
                    onClick={() => setConfirmOpen(true)}
                    disabled={saving || recipientCount === 0 || bodyWords > 80 || !canBulkSend}
                    title={canBulkSend ? undefined : BULK_SEND_BLOCKED_MESSAGE}
                    className="bg-copper-600 hover:bg-copper-700 text-white font-semibold text-xs h-9 gap-1.5"
                  >
                    {saving ? (
                      <><RefreshCw className="w-3.5 h-3.5 animate-spin" /> Launching...</>
                    ) : (
                      <><Play className="w-3.5 h-3.5" /> Launch batch</>
                    )}
                  </Button>
                </div>
              </div>
            </>
          )}
        </div>

        {/* Batch confirmation */}
        <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Launch to {recipientCount} accounts?</AlertDialogTitle>
              <AlertDialogDescription>
                {recipientCount} lapsed accounts in “{SEGMENT_OPTIONS.find(s => s.value === segment)?.label}” will receive the {angle === 'a' ? 'Angle A' : 'Angle B'} draft. Do-not-contact addresses are skipped automatically and reported. This cannot be undone.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel disabled={saving}>Cancel</AlertDialogCancel>
              <AlertDialogAction
                onClick={() => { setConfirmOpen(false); handleSave(true); }}
                disabled={saving}
                className="bg-copper-600 hover:bg-copper-700 text-white"
              >
                {saving ? 'Launching...' : 'Confirm launch'}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </DialogContent>
    </Dialog>
  );
}

// ── main page ─────────────────────────────────────────────────────────────────

export default function CampaignsPage() {
  const { toast } = useToast();
  const { user, profile } = useAuth();
  const canBulkSend = profile?.can_bulk_send === true;
  const { campaigns: contextCampaigns, refreshCampaigns, refreshClients, contactedClientIds } = useClientData();
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [clients, setClients] = useState<ClientRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);
  const [launchRec, setLaunchRec] = useState<AiRecommendation | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Campaign | null>(null);
  const [showDeleted, setShowDeleted] = useState(false);

  const fetchData = useCallback(async () => {
    setLoading(true);

    const { data: sentCampaigns } = await supabase
      .from('campaigns')
      .select('id')
      .gt('sent', 0);

    if (sentCampaigns) {
      await Promise.all(
        sentCampaigns.map((c) => supabase.rpc('recompute_campaign_conversions', { campaign_id: c.id }))
      );
    }

    const [campaignRes, clientRes] = await Promise.all([
      supabase.from('campaigns').select('*').order('created_at', { ascending: false }),
      supabase.from('clients').select('id, email, last_visit_date, last_order_date, order_frequency_days, avg_order_value, last_sku_or_category'),
    ]);
    if (!campaignRes.error && campaignRes.data) setCampaigns(campaignRes.data as Campaign[]);
    if (!clientRes.error && clientRes.data) setClients(clientRes.data);
    setLoading(false);
    refreshCampaigns();
    refreshClients();
  }, [refreshCampaigns, refreshClients]);

  useEffect(() => {
    fetchData();
    const interval = setInterval(fetchData, 30000);
    return () => clearInterval(interval);
  }, [fetchData]);

  // Top bar "New Reactivation Run" button opens this launcher
  useEffect(() => {
    const handler = () => { setLaunchRec(null); setShowCreate(true); };
    window.addEventListener('popbackai:new-run', handler);
    return () => window.removeEventListener('popbackai:new-run', handler);
  }, []);

  const handleCancelCampaign = async (c: Campaign) => {
    await supabase.from('campaigns').update({ status: 'cancelled' }).eq('id', c.id);
    setCampaigns(prev => prev.map(x => x.id === c.id ? { ...x, status: 'cancelled' } : x));
    refreshCampaigns();
  };

  const handleDeleteCampaign = async (c: Campaign) => {
    await supabase.from('campaigns').update({ deleted_at: new Date().toISOString() }).eq('id', c.id);
    setCampaigns(prev => prev.map(x => x.id === c.id ? { ...x, deleted_at: new Date().toISOString() } : x));
    setDeleteTarget(null);
    refreshCampaigns();
  };

  const handleRestoreCampaign = async (c: Campaign) => {
    await supabase.from('campaigns').update({ deleted_at: null }).eq('id', c.id);
    setCampaigns(prev => prev.map(x => x.id === c.id ? { ...x, deleted_at: null } : x));
    refreshCampaigns();
  };

  const handleStatusToggle = async (c: Campaign) => {
    if (c.status === 'draft') {
      if (!canBulkSend) {
        toast({ title: 'Bulk sending unavailable', description: BULK_SEND_BLOCKED_MESSAGE, variant: 'destructive' });
        return;
      }
      await supabase.from('campaigns').update({ status: 'active', launched_at: new Date().toISOString() }).eq('id', c.id);
      setCampaigns(prev => prev.map(x => x.id === c.id ? { ...x, status: 'active', launched_at: new Date().toISOString() } : x));
      const { data: { session } } = await supabase.auth.getSession();
      const res = await fetch(
        `${process.env.NEXT_PUBLIC_SUPABASE_URL}/functions/v1/send-campaign`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${session?.access_token ?? ''}`,
          },
          body: JSON.stringify({ campaignId: c.id }),
        }
      );
      const result = await res.json().catch(() => ({}));
      if (!res.ok) {
        await supabase.from('campaigns').update({ status: 'draft', launched_at: null }).eq('id', c.id);
        setCampaigns(prev => prev.map(x => x.id === c.id ? { ...x, status: 'draft' as CampaignStatus, launched_at: null } : x));
        toast({ title: 'Campaign launch failed', description: result.error ?? 'Please try again.', variant: 'destructive' });
        return;
      }
      if (result.failed > 0) {
        toast({
          title: `Sent ${result.sent} of ${result.total}`,
          description: `${result.failed} failed${result.skipped > 0 ? `, ${result.skipped} skipped (do-not-contact)` : ''}. ${result.errors?.[0] ?? ''}`,
          variant: 'destructive',
        });
      } else {
        toast({ title: 'Campaign sent', description: `${result.sent} emails delivered.${result.skipped > 0 ? ` ${result.skipped} skipped (do-not-contact).` : ''}` });
      }
      fetchData();
      return;
    }
    const newStatus = c.status === 'active' ? 'paused' : 'active';
    await supabase.from('campaigns').update({ status: newStatus }).eq('id', c.id);
    setCampaigns(prev => prev.map(x => x.id === c.id ? { ...x, status: newStatus } : x));
    refreshCampaigns();
  };

  const recommendations = buildRecommendations(clients, contactedClientIds);
  const topRec = recommendations[0] ?? null;

  const visibleCampaigns = campaigns.filter(c => showDeleted ? true : !c.deleted_at);
  const activeCampaignsList = campaigns.filter(c => !c.deleted_at);
  const totalSent = activeCampaignsList.reduce((s, c) => s + c.sent, 0);
  const totalOpened = activeCampaignsList.reduce((s, c) => s + Math.min(c.opened, c.sent), 0);
  const totalConverted = activeCampaignsList.reduce((s, c) => s + c.converted, 0);
  const activeCampaigns = activeCampaignsList.filter(c => c.status === 'active').length;
  const deletedCount = campaigns.filter(c => c.deleted_at).length;

  const summaryStats = [
    { label: 'Active Campaigns', value: String(activeCampaigns), icon: Play },
    { label: 'Total Sent', value: String(totalSent), icon: Mail },
    { label: 'Total Opened', value: String(totalOpened), icon: BarChart3 },
    { label: 'Accounts Re-engaged', value: String(totalConverted), icon: TrendingUp },
  ];

  return (
    <div className="p-6 lg:p-8 space-y-6 max-w-screen-xl">

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Reactivation Campaigns</h2>
          <p className="text-sm text-slate-500 mt-0.5">Launch rep-signed win-back campaigns to lapsed trade accounts</p>
        </div>
        <Button
          onClick={() => { setLaunchRec(null); setShowCreate(true); }}
          className="bg-copper-600 hover:bg-copper-700 text-white font-semibold self-start sm:self-auto gap-1.5"
        >
          <Plus className="w-4 h-4" />
          New Campaign
        </Button>
      </div>

      {/* Summary stats */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {summaryStats.map((stat) => (
          <Card key={stat.label} className="border-slate-200 shadow-sm">
            <CardContent className="p-5">
              <div className="w-9 h-9 rounded-lg bg-copper-50 flex items-center justify-center mb-3">
                <stat.icon className="w-5 h-5 text-copper-600" />
              </div>
              <div className="text-2xl font-bold text-slate-900 tabular-nums">{stat.value}</div>
              <div className="text-xs text-slate-500 mt-0.5">{stat.label}</div>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* AI recommendation banner */}
      {topRec && (
        <div className="bg-gradient-to-r from-copper-50 to-copper-100/40 border border-copper-100 rounded-2xl p-5 flex items-start gap-4">
          <div className="w-10 h-10 rounded-xl bg-copper-600 flex items-center justify-center flex-shrink-0">
            <Zap className="w-5 h-5 text-white" />
          </div>
          <div className="flex-1">
            <div className="font-bold text-slate-900 text-sm mb-1">AI Recommendation</div>
            <p className="text-sm text-slate-600">{topRec.reason} Estimated recoverable pipeline <strong className="tabular-nums">{topRec.estimatedRevenue}</strong> <span className="text-slate-400 text-xs">(10% reactivation on {formatPound(topRec.historicalValue)} historical value)</span>.</p>
            {topRec.contactedCount > 0 && (
              <p className="text-xs text-emerald-600 mt-1 flex items-center gap-1">
                <Check className="w-3 h-3" />
                <span className="tabular-nums">{topRec.contactedCount}</span> accounts in this cohort already contacted — excluded from this recommendation.
              </p>
            )}
          </div>
          <Button
            size="sm"
            onClick={() => { setLaunchRec(topRec); setShowCreate(true); }}
            className="bg-copper-600 hover:bg-copper-700 text-white font-semibold flex-shrink-0 gap-1"
          >
            Launch now
            <ChevronRight className="w-3.5 h-3.5" />
          </Button>
        </div>
      )}

      {/* All caught up banner */}
      {!topRec && !loading && clients.length > 0 && (
        <div className="bg-gradient-to-r from-emerald-50 to-green-50 border border-emerald-100 rounded-2xl p-5 flex items-start gap-4">
          <div className="w-10 h-10 rounded-xl bg-emerald-600 flex items-center justify-center flex-shrink-0">
            <CheckCircle className="w-5 h-5 text-white" />
          </div>
          <div className="flex-1">
            <div className="font-bold text-slate-900 text-sm mb-1">All lapsed cohorts contacted</div>
            <p className="text-sm text-slate-600">You've reached out to every lapsed account cohort. New recommendations appear as more accounts slip past their reorder window — check back after a few weeks.</p>
          </div>
        </div>
      )}

      {/* Show archived toggle */}
      {deletedCount > 0 && !loading && (
        <div className="flex items-center justify-end">
          <button
            onClick={() => setShowDeleted(!showDeleted)}
            className="flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-800 transition-colors"
          >
            {showDeleted ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
            {showDeleted ? 'Hide archived' : `Show archived (${deletedCount})`}
          </button>
        </div>
      )}

      {/* Campaigns list */}
      {loading ? (
        <div className="flex flex-col items-center justify-center py-20 text-slate-400">
          <RefreshCw className="w-6 h-6 animate-spin mb-3 text-copper-400" />
          <p className="text-sm">Loading campaigns...</p>
        </div>
      ) : visibleCampaigns.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-20 text-center px-8">
          <div className="w-16 h-16 rounded-2xl bg-slate-100 flex items-center justify-center mb-4">
            <Mail className="w-8 h-8 text-slate-300" />
          </div>
          <h3 className="text-base font-bold text-slate-700 mb-1">No campaigns yet</h3>
          <p className="text-sm text-slate-400 max-w-xs mb-5">
            Create your first reactivation campaign to start winning back lapsed trade accounts.
          </p>
          <Button
            onClick={() => { setLaunchRec(null); setShowCreate(true); }}
            className="bg-copper-600 hover:bg-copper-700 text-white font-semibold gap-1.5"
            size="sm"
          >
            <Plus className="w-4 h-4" /> New Campaign
          </Button>
        </div>
      ) : (
        <div className="space-y-4">
          {visibleCampaigns.map((c) => {
            const isDeleted = !!c.deleted_at;
            const openRate = c.sent > 0 ? Math.min(100, Math.round((c.opened / c.sent) * 100)) : 0;
            const convRate = c.sent > 0 ? Math.min(100, Math.round((c.converted / c.sent) * 100)) : 0;

            return (
              <Card key={c.id} className="border-slate-200 shadow-sm hover:shadow-md transition-shadow">
                <CardContent className="p-5">
                  <div className="flex items-start justify-between gap-4">
                    <div className="flex items-start gap-3 flex-1 min-w-0">
                      <div className={`w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0 ${
                        c.status === 'active' ? 'bg-emerald-50' : c.status === 'paused' ? 'bg-amber-50' : 'bg-slate-100'
                      }`}>
                        <Mail className={`w-5 h-5 ${c.status === 'active' ? 'text-emerald-600' : 'text-slate-500'}`} />
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-bold text-slate-900 text-sm">{c.name}</span>
                          <StatusPill status={c.status} />
                        </div>
                        <p className="text-xs text-slate-400 mt-0.5 truncate">{c.target_description ?? c.target_segment}</p>
                        <div className="flex items-center gap-3 mt-1 flex-wrap">
                          <div className="flex items-center gap-1 text-xs text-slate-400 tabular-nums">
                            <Users className="w-3 h-3" />
                            {c.recipient_count} recipients
                          </div>
                          {c.launched_at && (
                            <div className="flex items-center gap-1 text-xs text-slate-400">
                              <Clock className="w-3 h-3" />
                              Launched {new Date(c.launched_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}
                            </div>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Stats */}
                    <div className="hidden sm:flex items-center gap-6 flex-shrink-0">
                      <div className="text-center">
                        <div className="text-sm font-bold text-slate-900 tabular-nums">{c.sent}</div>
                        <div className="text-xs text-slate-400">Sent</div>
                      </div>
                      <div className="text-center">
                        <div className="text-sm font-bold text-slate-900 tabular-nums">{openRate}%</div>
                        <div className="text-xs text-slate-400">Opened</div>
                      </div>
                      <div className="text-center">
                        <div className="text-sm font-bold text-emerald-600 tabular-nums">{convRate}%</div>
                        <div className="text-xs text-slate-400">Re-engaged</div>
                      </div>
                    </div>

                    {/* Actions */}
                    <div className="flex items-center gap-2 flex-shrink-0">
                      {isDeleted ? (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => handleRestoreCampaign(c)}
                          className="border-copper-200 text-copper-600 hover:bg-copper-50 h-8 text-xs"
                        >
                          <RotateCcw className="w-3 h-3 mr-1" /> Restore
                        </Button>
                      ) : (
                      <>
                      {c.status === 'active' && (
                        <Button variant="outline" size="sm" onClick={() => handleStatusToggle(c)} className="border-slate-200 text-slate-600 h-8 text-xs">
                          <Pause className="w-3 h-3 mr-1" /> Pause
                        </Button>
                      )}
                      {c.status === 'paused' && (
                        <Button size="sm" onClick={() => handleStatusToggle(c)} className="bg-emerald-600 hover:bg-emerald-700 text-white h-8 text-xs">
                          <Play className="w-3 h-3 mr-1" /> Resume
                        </Button>
                      )}
                      {c.status === 'draft' && (
                        <Button size="sm" onClick={() => handleStatusToggle(c)} className="bg-copper-600 hover:bg-copper-700 text-white h-8 text-xs">
                          <Play className="w-3 h-3 mr-1" /> Launch
                        </Button>
                      )}
                      {(c.status === 'active' || c.status === 'paused') && (
                        <Button variant="outline" size="sm" onClick={() => handleCancelCampaign(c)} className="border-red-200 text-red-600 hover:bg-red-50 h-8 text-xs">
                          <XCircle className="w-3 h-3 mr-1" /> Cancel
                        </Button>
                      )}
                      {(c.status === 'paused' || c.status === 'cancelled' || c.status === 'draft' || c.status === 'completed') && (
                        <Button variant="outline" size="sm" onClick={() => setDeleteTarget(c)} className="border-slate-200 text-slate-500 hover:text-red-600 hover:border-red-200 hover:bg-red-50 h-8 text-xs">
                          <Archive className="w-3 h-3 mr-1" /> Archive
                        </Button>
                      )}
                      </>
                      )}
                    </div>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      <LaunchFlow
        open={showCreate}
        onClose={() => { setShowCreate(false); setLaunchRec(null); }}
        onCreated={fetchData}
        clients={clients}
        initialRec={launchRec}
        excludeClientIds={contactedClientIds}
        senderEmail={user?.email ?? null}
        canBulkSend={canBulkSend}
      />

      <AlertDialog open={!!deleteTarget} onOpenChange={(open) => !open && setDeleteTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Archive campaign?</AlertDialogTitle>
            <AlertDialogDescription>
              "{deleteTarget?.name}" will be moved to your archived campaigns. You can restore it anytime. Its data will still be included in your dashboard analytics.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => deleteTarget && handleDeleteCampaign(deleteTarget)}
              className="bg-slate-900 hover:bg-slate-800 text-white"
            >
              Archive
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
