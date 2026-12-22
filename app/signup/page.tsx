'use client';

import { useState } from 'react';
import Link from 'next/link';
import { supabase } from '@/lib/supabase';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Package, AlertCircle, CheckCircle } from 'lucide-react';

export default function EarlyAccessPage() {
  const [form, setForm] = useState({
    name: '',
    workEmail: '',
    company: '',
    approxAccounts: '',
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);

  const handleChange = (field: string, value: string) =>
    setForm((prev) => ({ ...prev, [field]: value }));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const email = form.workEmail.trim();
    if (!email.includes('@')) {
      setError('Enter a valid work email address.');
      return;
    }
    setLoading(true);
    setError('');
    const approx = parseInt(form.approxAccounts.replace(/[^0-9]/g, ''), 10);
    const { error: err } = await supabase.from('access_requests').insert({
      name: form.name.trim(),
      work_email: email.toLowerCase(),
      company: form.company.trim(),
      approx_accounts: Number.isNaN(approx) ? null : approx,
    });
    setLoading(false);
    if (err) {
      setError('Could not submit your request. Please try again.');
      return;
    }
    setSuccess(true);
  };

  return (
    <div className="min-h-screen bg-[#F6F5F2] flex items-center justify-center p-4">
      <div className="w-full max-w-md">
        <div className="text-center mb-8">
          <Link href="/" className="inline-flex items-center gap-2 mb-6">
            <div className="w-9 h-9 rounded-md bg-copper-600 flex items-center justify-center">
              <Package className="w-4.5 h-4.5 text-white" strokeWidth={2.25} />
            </div>
            <span className="text-2xl font-bold text-[#14191F]">PopBackAI</span>
            <span className="text-[9px] font-semibold tracking-[0.08em] text-[#5C646D] bg-white border border-[#E3E0D8] rounded px-1.5 py-0.5">
              TRADE OPS
            </span>
          </Link>
          <h1 className="text-2xl font-bold text-[#14191F]">Request early access</h1>
          <p className="text-[#5C646D] mt-1 text-sm">
            PopBackAI is in private beta for wholesale &amp; distribution teams. We review requests and send invites by email.
          </p>
        </div>

        <div className="bg-white rounded-[10px] border border-[#E3E0D8] p-8">
          {success ? (
            <div className="text-center py-4">
              <div className="w-14 h-14 rounded-full bg-[#ECFDF3] flex items-center justify-center mx-auto mb-4">
                <CheckCircle className="w-7 h-7 text-[#067647]" />
              </div>
              <h2 className="font-bold text-[#14191F] mb-1">Request received</h2>
              <p className="text-sm text-[#5C646D]">
                Thanks — we&apos;ll review your request and email {form.workEmail.trim()} when your invite is ready.
              </p>
            </div>
          ) : (
            <>
              {error && (
                <div className="flex items-center gap-2 p-3 rounded-md bg-[#FEF3F2] border border-rust/20 text-rust text-sm mb-6">
                  <AlertCircle className="w-4 h-4 flex-shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              <form onSubmit={handleSubmit} className="space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="name" className="text-[#14191F] font-medium text-[13px]">Name</Label>
                  <Input
                    id="name"
                    placeholder="Jane Smith"
                    value={form.name}
                    onChange={(e) => handleChange('name', e.target.value)}
                    required
                    className="h-10 border-[#E3E0D8] rounded-md"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="workEmail" className="text-[#14191F] font-medium text-[13px]">Work email</Label>
                  <Input
                    id="workEmail"
                    type="email"
                    placeholder="jane@yourdistribution.com"
                    value={form.workEmail}
                    onChange={(e) => handleChange('workEmail', e.target.value)}
                    required
                    className="h-10 border-[#E3E0D8] rounded-md"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="company" className="text-[#14191F] font-medium text-[13px]">Company</Label>
                  <Input
                    id="company"
                    placeholder="Northern Trade Supplies Ltd"
                    value={form.company}
                    onChange={(e) => handleChange('company', e.target.value)}
                    required
                    className="h-10 border-[#E3E0D8] rounded-md"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="approxAccounts" className="text-[#14191F] font-medium text-[13px]">
                    Approx. trade accounts
                  </Label>
                  <Input
                    id="approxAccounts"
                    inputMode="numeric"
                    placeholder="e.g. 250"
                    value={form.approxAccounts}
                    onChange={(e) => handleChange('approxAccounts', e.target.value)}
                    className="h-10 border-[#E3E0D8] rounded-md ledger-nums"
                  />
                  <p className="text-[11px] text-[#8A94A0]">Rough estimate is fine — helps us size your import.</p>
                </div>

                <Button
                  type="submit"
                  disabled={loading}
                  className="w-full h-10 bg-copper-600 hover:bg-copper-700 text-white font-semibold rounded-md mt-2"
                >
                  {loading ? 'Sending…' : 'Request early access'}
                </Button>
              </form>

              <p className="text-center text-xs text-[#8A94A0] mt-4">
                By requesting access you agree to our{' '}
                <Link href="/terms" className="text-copper-600 hover:underline">Terms</Link> and{' '}
                <Link href="/privacy" className="text-copper-600 hover:underline">Privacy Policy</Link>
              </p>
            </>
          )}
        </div>

        <p className="text-center text-sm text-[#5C646D] mt-6">
          Already invited?{' '}
          <Link href="/login" className="text-copper-600 hover:text-copper-700 font-medium">
            Sign in
          </Link>
        </p>
      </div>
    </div>
  );
}
