'use client';

import { useEffect, useState, useCallback } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/lib/supabase';
import { ShieldBan, Trash2, Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';

type SuppressedRow = {
  id: string;
  email: string;
  reason: string | null;
  created_at: string;
};

export default function SuppressionPage() {
  const { user } = useAuth();
  const [rows, setRows] = useState<SuppressedRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState('');
  const [addOpen, setAddOpen] = useState(false);
  const [newEmail, setNewEmail] = useState('');
  const [newReason, setNewReason] = useState('opted_out');
  const [saving, setSaving] = useState(false);
  const [actionError, setActionError] = useState('');

  const load = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setFetchError('');
    const { data, error } = await supabase
      .from('suppressed_emails')
      .select('id, email, reason, created_at')
      .order('created_at', { ascending: false });
    if (error) {
      setFetchError(error.message);
      setRows([]);
    } else {
      setRows((data ?? []) as SuppressedRow[]);
    }
    setLoading(false);
  }, [user]);

  useEffect(() => { load(); }, [load]);

  const handleAdd = async () => {
    const email = newEmail.trim().toLowerCase();
    if (!email || !email.includes('@')) {
      setActionError('Enter a valid email address.');
      return;
    }
    setSaving(true);
    setActionError('');
    const { error } = await supabase
      .from('suppressed_emails')
      .insert({ email, reason: newReason });
    setSaving(false);
    if (error) {
      setActionError(error.message);
      return;
    }
    setAddOpen(false);
    setNewEmail('');
    load();
  };

  const handleRemove = async (id: string) => {
    await supabase.from('suppressed_emails').delete().eq('id', id);
    setRows((prev) => prev.filter((r) => r.id !== id));
  };

  return (
    <div className="p-6 lg:p-8 max-w-5xl space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-bold text-[#14191F]">Suppression List</h2>
          <p className="text-sm text-[#5C646D] mt-0.5">
            Do-not-contact addresses. Campaign sends skip these automatically and report the count.
          </p>
        </div>
        <Button
          onClick={() => { setAddOpen(true); setActionError(''); }}
          className="bg-copper-600 hover:bg-copper-700 text-white font-semibold h-9 rounded-md gap-1.5"
        >
          <Plus className="w-4 h-4" />
          Suppress email
        </Button>
      </div>

      {fetchError && (
        <div className="p-3 rounded-md bg-[#FEF3F2] border border-rust/20 text-rust text-sm">
          Could not load the suppression list: {fetchError}
        </div>
      )}

      <div className="bg-white border border-[#E3E0D8] rounded-[10px] overflow-hidden">
        <table className="w-full">
          <thead>
            <tr className="bg-[#F6F5F2] border-b border-[#E3E0D8]">
              <th className="text-left px-4 py-2.5 micro-label text-[#5C646D]">Email address</th>
              <th className="text-left px-4 py-2.5 micro-label text-[#5C646D] hidden sm:table-cell">Reason</th>
              <th className="text-left px-4 py-2.5 micro-label text-[#5C646D] hidden md:table-cell">Added</th>
              <th className="w-12 px-4 py-2.5" />
            </tr>
          </thead>
          <tbody className="divide-y divide-[#F1EFEA]">
            {loading ? (
              <tr><td colSpan={4} className="px-4 py-10 text-center text-sm text-[#8A94A0]">Loading…</td></tr>
            ) : rows.length === 0 ? (
              <tr>
                <td colSpan={4} className="px-4 py-12">
                  <div className="flex flex-col items-center text-center">
                    <div className="w-10 h-10 rounded-lg bg-[#F1EFEA] flex items-center justify-center mb-3">
                      <ShieldBan className="w-5 h-5 text-[#5C646D]" />
                    </div>
                    <p className="text-sm font-medium text-[#14191F]">No suppressed addresses</p>
                    <p className="text-xs text-[#8A94A0] mt-1 max-w-xs">
                      Add opt-outs and bounced addresses here. Any address on this list is excluded from every campaign send.
                    </p>
                  </div>
                </td>
              </tr>
            ) : (
              rows.map((r) => (
                <tr key={r.id} className="hover:bg-[#F6F5F2]/60 transition-colors">
                  <td className="px-4 py-3 mono text-[13px] text-[#14191F]">{r.email}</td>
                  <td className="px-4 py-3 hidden sm:table-cell">
                    <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium bg-[#F1EFEA] text-[#5C646D]">
                      {r.reason === 'bounced' ? 'Bounced' : r.reason === 'unsubscribed' ? 'Unsubscribed' : 'Opted out'}
                    </span>
                  </td>
                  <td className="px-4 py-3 hidden md:table-cell mono text-[12px] text-[#8A94A0]">
                    {new Date(r.created_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}
                  </td>
                  <td className="px-4 py-3">
                    <button
                      onClick={() => handleRemove(r.id)}
                      className="p-1.5 rounded text-[#C8CFD6] hover:text-rust hover:bg-[#FEF3F2] transition-colors"
                      title="Remove from suppression list"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <Dialog open={addOpen} onOpenChange={setAddOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="font-display text-base font-bold text-[#14191F]">Suppress an email address</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <Input
              value={newEmail}
              onChange={(e) => setNewEmail(e.target.value)}
              placeholder="buyer@company.co.uk"
              className="h-9 border-[#E3E0D8] mono text-[13px]"
            />
            <select
              value={newReason}
              onChange={(e) => setNewReason(e.target.value)}
              className="w-full h-9 px-3 rounded-md border border-[#E3E0D8] bg-white text-[13px] text-[#14191F] focus:outline-none focus:ring-2 focus:ring-copper-500/40"
            >
              <option value="opted_out">Opted out</option>
              <option value="unsubscribed">Unsubscribed</option>
              <option value="bounced">Bounced</option>
            </select>
            {actionError && <p className="text-xs text-rust">{actionError}</p>}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setAddOpen(false)} className="border-[#E3E0D8] rounded-md h-9">
              Cancel
            </Button>
            <Button onClick={handleAdd} disabled={saving} className="bg-copper-600 hover:bg-copper-700 text-white rounded-md h-9">
              {saving ? 'Adding…' : 'Add to suppression list'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
