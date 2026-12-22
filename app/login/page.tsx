'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/lib/supabase';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import { Zap, Eye, EyeOff, AlertCircle, CheckCircle, Mail, RefreshCw } from 'lucide-react';

export default function LoginPage() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [resetOpen, setResetOpen] = useState(false);
  const [resetEmail, setResetEmail] = useState('');
  const [resetSending, setResetSending] = useState(false);
  const [resetSent, setResetSent] = useState(false);
  const [resetError, setResetError] = useState('');
  const [inviteMode, setInviteMode] = useState(false);
  const [invitePassword, setInvitePassword] = useState('');
  const [inviteConfirm, setInviteConfirm] = useState('');
  const [inviteSaving, setInviteSaving] = useState(false);
  const [inviteDone, setInviteDone] = useState(false);
  const [inviteError, setInviteError] = useState('');
  const [inviteChecking, setInviteChecking] = useState(false);
  const [inviteLinkError, setInviteLinkError] = useState('');
  const { signIn } = useAuth();
  const router = useRouter();

  // Consume the invite token from the query string, then show the password form.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const tokenHash = params.get('token_hash');
    const type = params.get('type');
    if (!tokenHash || type !== 'invite') return;

    let mounted = true;
    setInviteChecking(true);

    (async () => {
      const { error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type: 'invite' });
      if (!mounted) return;
      setInviteChecking(false);
      if (error) {
        setInviteLinkError(
          'This invite link is invalid, expired, or has already been used. Ask the administrator to resend the invite.'
        );
        window.history.replaceState({}, '', '/login');
        return;
      }
      setInviteMode(true);
      window.history.replaceState({}, '', '/login');
    })();

    return () => {
      mounted = false;
    };
  }, []);

  const handleInviteSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setInviteError('');
    if (invitePassword.length < 8) {
      setInviteError('Choose a password of at least 8 characters.');
      return;
    }
    if (invitePassword !== inviteConfirm) {
      setInviteError('The two passwords do not match.');
      return;
    }
    setInviteSaving(true);
    const { error } = await supabase.auth.updateUser({ password: invitePassword });
    setInviteSaving(false);
    if (error) {
      setInviteError('Could not save your password. The link may have expired — ask us to resend the invite.');
      return;
    }
    setInviteDone(true);
    setTimeout(() => router.push('/dashboard'), 1200);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    const { error } = await signIn(email, password);
    if (error) {
      setError('Invalid email or password. Please try again.');
      setLoading(false);
    } else {
      router.push('/dashboard');
    }
  };

  const handleResetPassword = async () => {
    if (!resetEmail.trim()) {
      setResetError('Please enter your email address.');
      return;
    }
    setResetSending(true);
    setResetError('');
    const { error } = await supabase.auth.resetPasswordForEmail(resetEmail.trim(), {
      redirectTo: `${window.location.origin}/login?reset=done`,
    });
    setResetSending(false);
    if (error) {
      setResetError('Could not send reset email. Please try again.');
    } else {
      setResetSent(true);
    }
  };

  return (
    <div className="min-h-screen bg-gray-50 flex items-center justify-center p-4">
      <div className="w-full max-w-md">
        <div className="text-center mb-8">
          <Link href="/" className="inline-flex items-center gap-2 mb-6">
            <div className="w-9 h-9 rounded-xl bg-copper-600 flex items-center justify-center">
              <Zap className="w-5 h-5 text-white" />
            </div>
            <span className="text-2xl font-bold text-gray-900">PopbackAI</span>
          </Link>
          {inviteMode ? (
            <>
              <h1 className="text-2xl font-bold text-gray-900">Create your password</h1>
              <p className="text-gray-500 mt-1">Choose a password to finish setting up your account</p>
            </>
          ) : (
            <>
              <h1 className="text-2xl font-bold text-gray-900">Welcome back</h1>
              <p className="text-gray-500 mt-1">Sign in to your account</p>
            </>
          )}
        </div>

        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-8">
          {inviteChecking ? (
            <div className="flex flex-col items-center text-center py-6">
              <div className="w-14 h-14 rounded-full bg-copper-50 flex items-center justify-center mb-4">
                <RefreshCw className="w-6 h-6 animate-spin text-copper-600" />
              </div>
              <h3 className="font-bold text-gray-900 mb-1">Verifying your invite...</h3>
              <p className="text-sm text-gray-500">This will only take a moment.</p>
            </div>
          ) : inviteLinkError ? (
            <div className="flex flex-col items-center text-center py-6">
              <div className="w-14 h-14 rounded-full bg-red-50 flex items-center justify-center mb-4">
                <AlertCircle className="w-7 h-7 text-red-600" />
              </div>
              <h3 className="font-bold text-gray-900 mb-1">Invite link problem</h3>
              <p className="text-sm text-gray-500">{inviteLinkError}</p>
            </div>
          ) : inviteMode ? (
            inviteDone ? (
              <div className="flex flex-col items-center text-center py-6">
                <div className="w-14 h-14 rounded-full bg-emerald-100 flex items-center justify-center mb-4">
                  <CheckCircle className="w-7 h-7 text-emerald-600" />
                </div>
                <h3 className="font-bold text-gray-900 mb-1">You&apos;re all set</h3>
                <p className="text-sm text-gray-500">Taking you to your workspace...</p>
              </div>
            ) : (
              <form onSubmit={handleInviteSubmit} className="space-y-5">
                {inviteError && (
                  <div className="flex items-center gap-2 p-3 rounded-lg bg-red-50 border border-red-100 text-red-700 text-sm">
                    <AlertCircle className="w-4 h-4 flex-shrink-0" />
                    <span>{inviteError}</span>
                  </div>
                )}
                <div className="space-y-1.5">
                  <Label htmlFor="new-password" className="text-gray-700 font-medium">New password</Label>
                  <Input
                    id="new-password"
                    type="password"
                    placeholder="At least 8 characters"
                    value={invitePassword}
                    onChange={(e) => setInvitePassword(e.target.value)}
                    required
                    className="h-11 border-gray-200 focus:border-copper-500 focus:ring-copper-500"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="confirm-password" className="text-gray-700 font-medium">Confirm password</Label>
                  <Input
                    id="confirm-password"
                    type="password"
                    placeholder="Repeat your password"
                    value={inviteConfirm}
                    onChange={(e) => setInviteConfirm(e.target.value)}
                    required
                    className="h-11 border-gray-200 focus:border-copper-500 focus:ring-copper-500"
                  />
                </div>
                <Button
                  type="submit"
                  disabled={inviteSaving}
                  className="w-full h-11 bg-copper-600 hover:bg-copper-700 text-white font-semibold"
                >
                  {inviteSaving ? 'Saving...' : 'Create account'}
                </Button>
              </form>
            )
          ) : (
          <>
          {error && (
            <div className="flex items-center gap-2 p-3 rounded-lg bg-red-50 border border-red-100 text-red-700 text-sm mb-6">
              <AlertCircle className="w-4 h-4 flex-shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-5">
            <div className="space-y-1.5">
              <Label htmlFor="email" className="text-gray-700 font-medium">Email address</Label>
              <Input
                id="email"
                type="email"
                placeholder="you@yourdistribution.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                className="h-11 border-gray-200 focus:border-copper-500 focus:ring-copper-500"
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label htmlFor="password" className="text-gray-700 font-medium">Password</Label>
                <button
                  type="button"
                  onClick={() => { setResetEmail(email); setResetOpen(true); setResetSent(false); setResetError(''); }}
                  className="text-xs text-copper-600 hover:text-copper-700 font-medium"
                >
                  Forgot password?
                </button>
              </div>
              <div className="relative">
                <Input
                  id="password"
                  type={showPassword ? 'text' : 'password'}
                  placeholder="Enter your password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  className="h-11 border-gray-200 focus:border-copper-500 focus:ring-copper-500 pr-10"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <Button
              type="submit"
              disabled={loading}
              className="w-full h-11 bg-copper-600 hover:bg-copper-700 text-white font-semibold"
            >
              {loading ? 'Signing in...' : 'Sign in'}
            </Button>
          </form>
          </>
          )}
        </div>

        {!inviteMode && (
        <p className="text-center text-sm text-[#5C646D] mt-6">
          Invited beta user?{' '}
          <Link href="/login" className="text-copper-600 hover:text-copper-700 font-medium">
            Sign in
          </Link>
        </p>
        )}
      </div>

      <Dialog open={resetOpen} onOpenChange={(v) => !v && setResetOpen(false)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-lg font-bold text-gray-900">Reset your password</DialogTitle>
            <DialogDescription>
              Enter your email address and we'll send you a link to reset your password.
            </DialogDescription>
          </DialogHeader>

          {resetSent ? (
            <div className="flex flex-col items-center text-center py-6">
              <div className="w-14 h-14 rounded-full bg-emerald-100 flex items-center justify-center mb-4">
                <CheckCircle className="w-7 h-7 text-emerald-600" />
              </div>
              <h3 className="font-bold text-gray-900 mb-1">Check your email</h3>
              <p className="text-sm text-gray-500 max-w-xs">
                We've sent a password reset link to <strong>{resetEmail}</strong>. Click the link in the email to set a new password.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="space-y-1.5">
                <Label className="text-gray-700 font-medium text-sm">Email address</Label>
                <div className="relative">
                  <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                  <Input
                    type="email"
                    placeholder="you@yourdistribution.com"
                    value={resetEmail}
                    onChange={(e) => setResetEmail(e.target.value)}
                    className="h-10 pl-10 border-gray-200"
                    onKeyDown={(e) => e.key === 'Enter' && handleResetPassword()}
                  />
                </div>
              </div>
              {resetError && (
                <div className="flex items-center gap-2 p-3 rounded-lg bg-red-50 border border-red-100 text-red-700 text-sm">
                  <AlertCircle className="w-4 h-4 flex-shrink-0" />
                  <span>{resetError}</span>
                </div>
              )}
            </div>
          )}

          <DialogFooter>
            {resetSent ? (
              <Button onClick={() => setResetOpen(false)} className="bg-copper-600 hover:bg-copper-700 text-white w-full">
                Close
              </Button>
            ) : (
              <div className="flex gap-2 w-full">
                <Button variant="outline" onClick={() => setResetOpen(false)} className="flex-1">
                  Cancel
                </Button>
                <Button
                  onClick={handleResetPassword}
                  disabled={resetSending}
                  className="bg-copper-600 hover:bg-copper-700 text-white flex-1"
                >
                  {resetSending ? 'Sending...' : 'Send reset link'}
                </Button>
              </div>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
