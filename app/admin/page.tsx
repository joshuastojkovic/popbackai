'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/contexts/AuthContext';
import { Button } from '@/components/ui/button';
import { useToast } from '@/hooks/use-toast';
import {
  ShieldAlert,
  Copy,
  Check,
  Mail,
  RefreshCw,
  Package,
  ThumbsUp,
  ThumbsDown,
  Clock,
} from 'lucide-react';

const ADMIN_EMAIL = 'joshuastojkovic@gmail.com';

type AccessRequest = {
  id: string;
  name: string;
  work_email: string;
  company: string;
  approx_accounts: number | null;
  status: string;
  created_at: string;
};

type ProfileRow = {
  id: string;
  email: string | null;
  full_name: string | null;
  business_name: string | null;
  can_bulk_send: boolean | null;
  created_at: string;
};

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

function StatusBadge({ status }: { status: string }) {
  const map: Record<string, string> = {
    pending: 'bg-[#FEF6EC] text-[#9A5B13]',
    approved: 'bg-[#ECFDF3] text-[#067647]',
    declined: 'bg-[#FEF3F2] text-[#B42318]',
  };
  return (
    <span className={`inline-flex px-2 py-0.5 rounded text-[11px] font-medium ${map[status] ?? 'bg-slate-100 text-slate-600'}`}>
      {status}
    </span>
  );
}

export default function AdminPage() {
  const { user, loading: authLoading } = useAuth();
  const { toast } = useToast();
  const [requests, setRequests] = useState<AccessRequest[]>([]);
  const [profiles, setProfiles] = useState<ProfileRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [invitingId, setInvitingId] = useState<string | null>(null);

  const isAdmin = user?.email?.toLowerCase() === ADMIN_EMAIL;

  const fetchData = useCallback(async () => {
    setLoading(true);
    const [reqRes, profRes] = await Promise.all([
      supabase.from('access_requests').select('*').order('created_at', { ascending: false }),
      supabase.from('profiles').select('id, email, full_name, business_name, can_bulk_send, created_at').order('created_at', { ascending: false }),
    ]);
    if (reqRes.error) {
      toast({ title: 'Could not load access requests', description: reqRes.error.message, variant: 'destructive' });
    }
    if (profRes.error) {
      toast({ title: 'Could not load profiles', description: profRes.error.message, variant: 'destructive' });
    }
    setRequests((reqRes.data as AccessRequest[]) ?? []);
    setProfiles((profRes.data as ProfileRow[]) ?? []);
    setLoading(false);
  }, [toast]);

  useEffect(() => {
    if (isAdmin) fetchData();
  }, [isAdmin, fetchData]);

  const copyEmail = (email: string, id: string) => {
    navigator.clipboard.writeText(email);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1500);
  };

  const setStatus = async (req: AccessRequest, status: 'approved' | 'declined') => {
    setUpdatingId(req.id);
    const { error } = await supabase.from('access_requests').update({ status }).eq('id', req.id);
    setUpdatingId(null);
    if (error) {
      toast({ title: 'Update failed', description: error.message, variant: 'destructive' });
      return;
    }
    setRequests((prev) => prev.map((r) => (r.id === req.id ? { ...r, status } : r)));
    if (status === 'approved') sendInvite(req.work_email, req.id, true);
  };

  const sendInvite = async (email: string, id: string, silent = false) => {
    setInvitingId(id);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session?.access_token) {
        toast({ title: 'Session expired', description: 'Sign in again to send invites.', variant: 'destructive' });
        setInvitingId(null);
        return;
      }
      const res = await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/functions/v1/invite-user`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({ email }),
      });
      const result = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (!silent) toast({ title: 'Invite not sent', description: result.error ?? 'Unknown error.', variant: 'destructive' });
        else toast({ title: 'Request approved — invite not sent', description: result.error ?? 'Unknown error.', variant: 'destructive' });
      } else {
        toast({ title: 'Invite sent', description: `An invite email is on its way to ${email}. They'll click the link and set their own password.` });
      }
    } catch {
      toast({ title: 'Invite not sent', description: 'Could not reach the invite service. Try again.', variant: 'destructive' });
    }
    setInvitingId(null);
  };

  const toggleBulkSend = async (p: ProfileRow) => {
    setTogglingId(p.id);
    const next = !(p.can_bulk_send === true);
    const { error } = await supabase.from('profiles').update({ can_bulk_send: next }).eq('id', p.id);
    setTogglingId(null);
    if (error) {
      toast({ title: 'Update failed', description: error.message, variant: 'destructive' });
      return;
    }
    setProfiles((prev) => prev.map((x) => (x.id === p.id ? { ...x, can_bulk_send: next } : x)));
  };

  if (authLoading) {
    return (
      <div className="min-h-screen bg-[#F6F5F2] flex items-center justify-center">
        <RefreshCw className="w-6 h-6 animate-spin text-copper-600" />
      </div>
    );
  }

  if (!isAdmin) {
    return (
      <div className="min-h-screen bg-[#F6F5F2] flex items-center justify-center p-4">
        <div className="text-center bg-white rounded-[10px] border border-[#E3E0D8] p-10 max-w-sm">
          <div className="w-12 h-12 rounded-full bg-[#FEF3F2] flex items-center justify-center mx-auto mb-4">
            <ShieldAlert className="w-6 h-6 text-[#B42318]" />
          </div>
          <h1 className="font-display font-bold text-[#14191F] mb-1">Restricted area</h1>
          <p className="text-sm text-[#5C646D] mb-6">
            {user
              ? 'This page is only available to the platform administrator.'
              : 'Sign in with the administrator account to use this page.'}
          </p>
          <Link href={user ? '/dashboard' : '/login'}>
            <Button className="bg-copper-600 hover:bg-copper-700 text-white font-semibold h-9 rounded-md text-[13px]">
              {user ? 'Back to workspace' : 'Sign in'}
            </Button>
          </Link>
        </div>
      </div>
    );
  }

  const pendingCount = requests.filter((r) => r.status === 'pending').length;

  return (
    <div className="min-h-screen bg-[#F6F5F2]">
      <header className="sticky top-0 z-40 h-14 bg-[#F6F5F2]/95 backdrop-blur border-b border-[#E3E0D8]">
        <div className="max-w-6xl mx-auto h-full px-6 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-7 h-7 rounded-md bg-copper-600 flex items-center justify-center">
              <Package className="w-3.5 h-3.5 text-white" strokeWidth={2.25} />
            </div>
            <span className="font-display font-bold text-[15px] text-[#14191F] tracking-tight">PopBackAI</span>
            <span className="micro-label text-[#5C646D] bg-white border border-[#E3E0D8] rounded px-2 py-1">Admin</span>
          </div>
          <div className="flex items-center gap-3">
            <span className="ledger-nums text-[12px] text-[#8A94A0]">{pendingCount} pending</span>
            <button
              onClick={fetchData}
              className="h-8 px-3 rounded-md border border-[#E3E0D8] bg-white text-[12px] font-semibold text-[#14191F] hover:bg-[#F6F5F2] transition-colors flex items-center gap-1.5"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
            <Link href="/dashboard">
              <Button variant="ghost" className="text-[#14191F] font-medium h-8 rounded-md text-[13px] hover:bg-[#F1EFEA]">
                Workspace
              </Button>
            </Link>
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-6 py-8 space-y-10">
        {/* ── Access requests ── */}
        <section>
          <div className="flex items-baseline justify-between mb-4">
            <h2 className="font-display text-lg font-bold text-[#14191F] tracking-[-0.025em]">Early access requests</h2>
            <span className="micro-label text-[#8A94A0]">{requests.length} total</span>
          </div>
          <div className="rounded-[10px] border border-[#E3E0D8] bg-white shadow-[0_1px_2px_rgba(20,25,31,0.04)] overflow-x-auto">
            <table className="w-full text-left">
              <thead>
                <tr className="border-b border-[#E3E0D8] bg-[#F6F5F2]/60">
                  <th className="px-4 py-2.5 micro-label text-[#5C646D]">Name</th>
                  <th className="px-4 py-2.5 micro-label text-[#5C646D]">Work email</th>
                  <th className="px-4 py-2.5 micro-label text-[#5C646D]">Company</th>
                  <th className="px-4 py-2.5 micro-label text-[#5C646D]">Accounts</th>
                  <th className="px-4 py-2.5 micro-label text-[#5C646D]">Status</th>
                  <th className="px-4 py-2.5 micro-label text-[#5C646D]">Requested</th>
                  <th className="px-4 py-2.5 micro-label text-[#5C646D] text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1EFEA]">
                {loading ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-10 text-center text-sm text-[#8A94A0]">
                      <RefreshCw className="w-5 h-5 animate-spin mx-auto mb-2 text-copper-400" />
                      Loading requests...
                    </td>
                  </tr>
                ) : requests.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-10 text-center text-sm text-[#8A94A0]">
                      No early access requests yet.
                    </td>
                  </tr>
                ) : (
                  requests.map((r) => (
                    <tr key={r.id} className="hover:bg-[#F6F5F2]/40 transition-colors">
                      <td className="px-4 py-3 text-[13px] font-medium text-[#14191F]">{r.name}</td>
                      <td className="px-4 py-3 mono text-[12px] text-[#5C646D]">{r.work_email}</td>
                      <td className="px-4 py-3 text-[13px] text-[#14191F]">{r.company}</td>
                      <td className="px-4 py-3 ledger-nums text-[13px] text-[#14191F]">{r.approx_accounts ?? '—'}</td>
                      <td className="px-4 py-3">
                        <StatusBadge status={r.status} />
                      </td>
                      <td className="px-4 py-3 text-[12px] text-[#8A94A0]">{formatDate(r.created_at)}</td>
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            onClick={() => copyEmail(r.work_email, r.id)}
                            title="Copy email address"
                            className="h-7 px-2 rounded border border-[#E3E0D8] bg-white text-[#5C646D] hover:bg-[#F6F5F2] transition-colors flex items-center gap-1 text-[11px] font-medium"
                          >
                            {copiedId === r.id ? <Check className="w-3 h-3 text-[#067647]" /> : <Copy className="w-3 h-3" />}
                            {copiedId === r.id ? 'Copied' : 'Copy email'}
                          </button>
                          {r.status === 'approved' ? (
                            <button
                              onClick={() => sendInvite(r.work_email, r.id)}
                              disabled={invitingId === r.id}
                              title="Resend production invite"
                              className="h-7 px-2 rounded border border-[#D9E4F0] bg-[#F3F7FB] text-[#315B82] hover:bg-[#E5EEF7] transition-colors flex items-center gap-1 text-[11px] font-semibold disabled:opacity-50"
                            >
                              {invitingId === r.id ? (
                                <><RefreshCw className="w-3 h-3 animate-spin" /> Sending...</>
                              ) : (
                                <><Mail className="w-3 h-3" /> Resend invite</>
                              )}
                            </button>
                          ) : (
                            <button
                              onClick={() => setStatus(r, 'approved')}
                              disabled={updatingId === r.id || invitingId === r.id}
                              title="Approve and email an invite"
                              className="h-7 px-2 rounded border border-[#D3E8DC] bg-[#ECFDF3] text-[#067647] hover:bg-[#D3E8DC] transition-colors flex items-center gap-1 text-[11px] font-semibold disabled:opacity-50"
                            >
                              {invitingId === r.id ? (
                                <><RefreshCw className="w-3 h-3 animate-spin" /> Inviting...</>
                              ) : (
                                <><ThumbsUp className="w-3 h-3" /> Approve</>
                              )}
                            </button>
                          )}
                          <button
                            onClick={() => setStatus(r, 'declined')}
                            disabled={updatingId === r.id}
                            title="Decline"
                            className="h-7 px-2 rounded border border-[#F2CFCA] bg-[#FEF3F2] text-[#B42318] hover:bg-[#F2CFCA] transition-colors flex items-center gap-1 text-[11px] font-semibold disabled:opacity-50"
                          >
                            <ThumbsDown className="w-3 h-3" /> Decline
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>

        {/* ── Profiles / bulk send ── */}
        <section>
          <div className="flex items-baseline justify-between mb-4">
            <h2 className="font-display text-lg font-bold text-[#14191F] tracking-[-0.025em]">Accounts &amp; bulk sending</h2>
            <span className="micro-label text-[#8A94A0]">{profiles.filter((p) => p.can_bulk_send === true).length} of {profiles.length} enabled</span>
          </div>
          <div className="rounded-[10px] border border-[#E3E0D8] bg-white shadow-[0_1px_2px_rgba(20,25,31,0.04)] overflow-x-auto">
            <table className="w-full text-left">
              <thead>
                <tr className="border-b border-[#E3E0D8] bg-[#F6F5F2]/60">
                  <th className="px-4 py-2.5 micro-label text-[#5C646D]">Email</th>
                  <th className="px-4 py-2.5 micro-label text-[#5C646D]">Name</th>
                  <th className="px-4 py-2.5 micro-label text-[#5C646D]">Business</th>
                  <th className="px-4 py-2.5 micro-label text-[#5C646D]">Joined</th>
                  <th className="px-4 py-2.5 micro-label text-[#5C646D] text-right">Bulk send</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1EFEA]">
                {loading ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-10 text-center text-sm text-[#8A94A0]">
                      <RefreshCw className="w-5 h-5 animate-spin mx-auto mb-2 text-copper-400" />
                      Loading accounts...
                    </td>
                  </tr>
                ) : profiles.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-10 text-center text-sm text-[#8A94A0]">
                      No user accounts yet.
                    </td>
                  </tr>
                ) : (
                  profiles.map((p) => (
                    <tr key={p.id} className="hover:bg-[#F6F5F2]/40 transition-colors">
                      <td className="px-4 py-3 mono text-[12px] text-[#14191F]">{p.email ?? '—'}</td>
                      <td className="px-4 py-3 text-[13px] text-[#14191F]">{p.full_name ?? '—'}</td>
                      <td className="px-4 py-3 text-[13px] text-[#5C646D]">{p.business_name ?? '—'}</td>
                      <td className="px-4 py-3 text-[12px] text-[#8A94A0]">{formatDate(p.created_at)}</td>
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-end gap-2">
                          <span className="text-[11px] font-medium text-[#8A94A0] hidden sm:inline">
                            {p.can_bulk_send === true ? 'Enabled' : 'Disabled'}
                          </span>
                          <button
                            role="switch"
                            aria-checked={p.can_bulk_send === true}
                            onClick={() => toggleBulkSend(p)}
                            disabled={togglingId === p.id}
                            className={`relative w-10 h-[22px] rounded-full transition-colors duration-150 flex-shrink-0 ${
                              p.can_bulk_send === true ? 'bg-[#067647]' : 'bg-[#D5D2C9]'
                            } ${togglingId === p.id ? 'opacity-50' : ''}`}
                          >
                            <span
                              className={`absolute top-[3px] w-4 h-4 rounded-full bg-white shadow transition-all duration-150 ${
                                p.can_bulk_send === true ? 'left-[21px]' : 'left-[3px]'
                              }`}
                            />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          <p className="text-[12px] text-[#8A94A0] mt-3 flex items-center gap-1.5">
            <Clock className="w-3.5 h-3.5" />
            Bulk sending takes effect immediately — the user can launch campaigns on their next attempt.
          </p>
        </section>
      </main>
    </div>
  );
}
