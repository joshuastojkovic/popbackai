'use client';

import Link from 'next/link';
import { useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { Button } from '@/components/ui/button';
import {
  ArrowRight,
  Check,
  X,
  Upload,
  Sparkles,
  Send,
  Package,
} from 'lucide-react';

const howItWorks = [
  {
    n: '01',
    title: 'Import your ledger',
    desc: 'Drop a CSV from QuickBooks, Sage, NetSuite, Unleashed, Cin7 or Shopify B2B. Columns are auto-detected — company, contact, last order date, last SKU, rep.',
  },
  {
    n: '02',
    title: 'See who is lapsed',
    desc: 'PopbackAI flags every account past its reorder window, splits them into cohorts, and estimates recoverable pipeline at a 10% reactivation assumption.',
  },
  {
    n: '03',
    title: 'Send rep-signed drafts',
    desc: 'Two ready-to-send angles per account — an operational restock check-in and a margin/price-lock hook. Dry-run a test to yourself, then launch.',
  },
];

const comparison = [
  { label: 'Identifying lapsed accounts', manual: 'Manual ERP report + spreadsheet sorting', popback: 'Automatic reorder-window flags per account' },
  { label: 'Writing the email', manual: 'Each rep writes from scratch', popback: 'Two SKU-aware drafts written per account' },
  { label: 'Personalisation', manual: 'Copy-paste name, company, product', popback: 'Merge tags: company, SKU, days idle, rep' },
  { label: 'Guardrails', manual: 'Hope for the best', popback: '80-word cap, tone checks, dry-run test send' },
  { label: 'Do-not-contact safety', manual: 'Usually forgotten', popback: 'Suppression list checked on every send' },
  { label: 'Time per 50 accounts', manual: 'A full rep-day', popback: 'About 5 minutes' },
];

const mockRows = [
  { company: 'Bransgore Building Supplies', sku: 'PLW-2210', days: 94, value: '£4,180', status: 'Lapsed', tone: 'bg-[#FEF6EC] text-[#9A5B13]' },
  { company: 'Harlow Electrical Wholesale', sku: 'CBL-14/2', days: 71, value: '£2,940', status: 'Overdue', tone: 'bg-[#FEF3F2] text-[#B42318]' },
  { company: 'Denton Packaging Co.', sku: 'BOX-K228', days: 132, value: '£6,725', status: 'Lapsed', tone: 'bg-[#FEF6EC] text-[#9A5B13]' },
];

const mockDraftA = {
  subject: 'Restock check-in — PLW-2210',
  body: 'Hi Daniel,\n\nChecking in on your account — it\'s been 94 days since your last order of PLW-2210 plasterboard.\n\nStock is ready to ship on short notice. Reply with quantities or a delivery date and I\'ll send a quote the same day.\n\nSam Turner',
};

export default function LandingPage() {
  const { user } = useAuth();
  const [mockAngle, setMockAngle] = useState<'a' | 'b'>('a');
  const [copied, setCopied] = useState(false);

  const copyMock = () => {
    navigator.clipboard.writeText(`Subject: ${mockDraftA.subject}\n\n${mockDraftA.body}`);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <div className="min-h-screen bg-[#F6F5F2]">
      {/* Nav */}
      <header className="sticky top-0 z-40 h-14 bg-[#F6F5F2]/95 backdrop-blur border-b border-[#E3E0D8]">
        <div className="max-w-6xl mx-auto h-full px-6 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-7 h-7 rounded-md bg-copper-600 flex items-center justify-center">
              <Package className="w-3.5 h-3.5 text-white" strokeWidth={2.25} />
            </div>
            <span className="font-display font-bold text-[15px] text-[#14191F] tracking-tight">PopBackAI</span>
            <span className="text-[9px] font-semibold tracking-[0.08em] text-[#5C646D] bg-white border border-[#E3E0D8] rounded px-1.5 py-0.5">
              TRADE OPS
            </span>
          </div>
          <div className="flex items-center gap-3">
            {user ? (
              <Link href="/dashboard">
                <Button className="bg-copper-600 hover:bg-copper-700 text-white font-semibold h-8 rounded-md text-[13px]">
                  Open workspace
                </Button>
              </Link>
            ) : (
              <>
                <Link href="/login">
                  <Button variant="ghost" className="text-[#14191F] font-medium h-8 rounded-md text-[13px] hover:bg-[#F1EFEA]">
                    Sign in
                  </Button>
                </Link>
                <Link href="/signup">
                  <Button className="bg-copper-600 hover:bg-copper-700 text-white font-semibold h-8 rounded-md text-[13px]">
                    Request early access
                  </Button>
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Hero */}
      <section className="max-w-6xl mx-auto px-6 pt-16 pb-12 lg:pt-24">
        <div className="max-w-3xl">
          <div className="micro-label text-copper-600 mb-4">Wholesale & Distribution Revenue Operations</div>
          <h1 className="font-display text-4xl sm:text-5xl lg:text-[56px] font-bold text-[#14191F] leading-[1.05] tracking-[-0.025em] text-balance">
            Turn dead ERP &amp; QuickBooks accounts into booked reorders.
          </h1>
          <p className="text-base sm:text-lg text-[#5C646D] leading-relaxed mt-6 max-w-2xl">
            PopbackAI reads your trade-account ledger, flags every account past its reorder window, and writes short rep-signed check-in emails that bring the order back. No sequences, no fluff — one operational note that reads like a rep wrote it.
          </p>
          <div className="flex flex-col sm:flex-row items-start sm:items-center gap-3 mt-8">
            <Link href={user ? '/dashboard' : '/signup'}>
              <Button className="bg-copper-600 hover:bg-copper-700 text-white font-semibold h-11 px-6 rounded-md gap-2 text-[14px]">
                Request early access
                <ArrowRight className="w-4 h-4" />
              </Button>
            </Link>
            <Link href={user ? '/dashboard/campaigns' : '/login'}>
              <Button variant="outline" className="border-[#E3E0D8] bg-white text-[#14191F] font-semibold h-11 px-6 rounded-md text-[14px] hover:bg-[#F1EFEA]">
                See a live campaign
              </Button>
            </Link>
          </div>
          <p className="text-[12px] text-[#8A94A0] mt-4 mono">Private beta · Invite only · Works with your existing ERP</p>
        </div>

        {/* Interactive mockup: ledger + draft drawer */}
        <div className="mt-14 rounded-[10px] border border-[#E3E0D8] bg-white shadow-[0_1px_2px_rgba(20,25,31,0.04)] overflow-hidden">
          <div className="flex items-center gap-2 px-4 h-10 border-b border-[#E3E0D8] bg-[#F6F5F2]">
            <span className="w-2.5 h-2.5 rounded-full bg-[#E3E0D8]" />
            <span className="w-2.5 h-2.5 rounded-full bg-[#E3E0D8]" />
            <span className="w-2.5 h-2.5 rounded-full bg-[#E3E0D8]" />
            <span className="micro-label text-[#5C646D] ml-3">Trade Accounts Ledger — Lapsed</span>
            <span className="ml-auto ledger-nums text-[11px] text-[#067647] font-semibold">£1,542 est. recovery</span>
          </div>
          <div className="grid lg:grid-cols-12">
            {/* Ledger half */}
            <div className="lg:col-span-7 border-b lg:border-b-0 lg:border-r border-[#E3E0D8]">
              <table className="w-full text-left">
                <thead>
                  <tr className="border-b border-[#E3E0D8]">
                    <th className="px-4 py-2 micro-label text-[#5C646D]">Company</th>
                    <th className="px-4 py-2 micro-label text-[#5C646D] hidden sm:table-cell">Last SKU</th>
                    <th className="px-4 py-2 micro-label text-[#5C646D]">Days</th>
                    <th className="px-4 py-2 micro-label text-[#5C646D]">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1EFEA]">
                  {mockRows.map((r) => (
                    <tr key={r.company} className="hover:bg-[#F6F5F2]/60 transition-colors">
                      <td className="px-4 py-3 text-[13px] font-medium text-[#14191F]">{r.company}</td>
                      <td className="px-4 py-3 mono text-[12px] text-[#5C646D] hidden sm:table-cell">{r.sku}</td>
                      <td className="px-4 py-3 ledger-nums text-[13px] text-[#14191F]">{r.days}</td>
                      <td className="px-4 py-3">
                        <span className={`inline-flex px-2 py-0.5 rounded text-[11px] font-medium ${r.tone}`}>{r.status}</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="px-4 py-2.5 border-t border-[#E3E0D8] flex items-center justify-between bg-[#F6F5F2]/60">
                <span className="ledger-nums text-[11px] text-[#8A94A0]">1–3 of 38 lapsed accounts</span>
                <span className="text-[11px] text-copper-600 font-medium flex items-center gap-1">
                  Click a row to preview the draft <ArrowRight className="w-3 h-3" />
                </span>
              </div>
            </div>

            {/* Drawer half */}
            <div className="lg:col-span-5 p-4 bg-[#F6F5F2]/40">
              <div className="flex items-center justify-between mb-3">
                <div className="flex rounded-md border border-[#E3E0D8] overflow-hidden bg-white p-0.5">
                  {(['a', 'b'] as const).map((ang) => (
                    <button
                      key={ang}
                      onClick={() => setMockAngle(ang)}
                      className={`px-3 py-1 text-[12px] font-semibold rounded transition-all duration-150 ${
                        mockAngle === ang
                          ? 'bg-copper-600 text-white'
                          : 'text-[#8A94A0] hover:text-[#5C646D]'
                      }`}
                    >
                      {ang === 'a' ? 'Angle A · Restock' : 'Angle B · Margin'}
                    </button>
                  ))}
                </div>
                <span className="ledger-nums text-[11px] font-medium text-[#067647]">58 / 80 words</span>
              </div>
              <div className="rounded-lg bg-white border border-[#E3E0D8] p-4">
                <div className="text-[12px] font-semibold text-[#14191F] mb-2">
                  {mockAngle === 'a' ? mockDraftA.subject : 'Price lock on your next PLW-2210 order'}
                </div>
                <p className="text-[13px] text-[#5C646D] whitespace-pre-wrap leading-relaxed">
                  {mockAngle === 'a'
                    ? mockDraftA.body
                    : 'Hi Daniel,\n\nIt\'s been 94 days since your last PLW-2210 order. I\'ve held last quarter\'s pricing for one more week and can guarantee 3-day lead time on the next drop.\n\nWorth a quick reply if volumes are picking up.\n\nSam Turner'}
                </p>
                <button
                  onClick={copyMock}
                  className="mt-3 w-full h-8 rounded-md border border-[#E3E0D8] bg-white text-[12px] font-semibold text-[#14191F] hover:bg-[#F6F5F2] transition-colors flex items-center justify-center gap-1.5"
                >
                  {copied ? <Check className="w-3.5 h-3.5 text-[#067647]" /> : null}
                  {copied ? 'Copied to clipboard' : 'Copy draft'}
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* How it works */}
      <section className="border-t border-[#E3E0D8] bg-white">
        <div className="max-w-6xl mx-auto px-6 py-16">
          <div className="micro-label text-copper-600 mb-3">How It Works</div>
          <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#14191F] tracking-[-0.025em] mb-10">
            From CSV export to sent campaign in three steps.
          </h2>
          <div className="grid md:grid-cols-3 gap-8">
            {howItWorks.map((step) => (
              <div key={step.n}>
                <div className="ledger-nums text-[13px] font-semibold text-copper-600 border-t-2 border-copper-600 pt-3 mb-3">
                  {step.n}
                </div>
                <h3 className="font-display text-[16px] font-bold text-[#14191F] mb-2">{step.title}</h3>
                <p className="text-[14px] text-[#5C646D] leading-relaxed">{step.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Comparison table */}
      <section className="max-w-6xl mx-auto px-6 py-16">
        <div className="micro-label text-copper-600 mb-3">The Difference</div>
        <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#14191F] tracking-[-0.025em] mb-10">
          Manual rep follow-up vs. PopBackAI.
        </h2>
        <div className="rounded-[10px] border border-[#E3E0D8] bg-white overflow-hidden">
          <table className="w-full text-left">
            <thead>
              <tr className="bg-[#F6F5F2] border-b border-[#E3E0D8]">
                <th className="px-4 py-3 micro-label text-[#5C646D] w-1/3">Task</th>
                <th className="px-4 py-3 micro-label text-[#5C646D] w-1/3">Manual Rep Follow-Up</th>
                <th className="px-4 py-3 micro-label text-copper-700 w-1/3">PopBackAI</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F1EFEA]">
              {comparison.map((row) => (
                <tr key={row.label}>
                  <td className="px-4 py-3.5 text-[13px] font-medium text-[#14191F]">{row.label}</td>
                  <td className="px-4 py-3.5 text-[13px] text-[#8A94A0]">
                    <span className="flex items-start gap-2">
                      <X className="w-3.5 h-3.5 text-[#B42318] mt-0.5 flex-shrink-0" />
                      {row.manual}
                    </span>
                  </td>
                  <td className="px-4 py-3.5 text-[13px] text-[#14191F]">
                    <span className="flex items-start gap-2">
                      <Check className="w-3.5 h-3.5 text-[#067647] mt-0.5 flex-shrink-0" />
                      {row.popback}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Closing CTA */}
      <section className="border-t border-[#E3E0D8] bg-[#14191F]">
        <div className="max-w-6xl mx-auto px-6 py-16 text-center">
          <h2 className="font-display text-2xl sm:text-3xl font-bold text-white tracking-[-0.025em]">
            Your ledger already knows which accounts are going cold.
          </h2>
          <p className="text-[15px] text-[#C8CFD6] mt-3 max-w-xl mx-auto">
            Import it once. PopbackAI tells you who to chase, writes the email, and keeps the do-not-contact list honest.
          </p>
          <Link href={user ? '/dashboard' : '/signup'} className="inline-block mt-8">
            <Button className="bg-copper-600 hover:bg-copper-700 text-white font-semibold h-11 px-8 rounded-md gap-2 text-[14px]">
              Request early access
              <ArrowRight className="w-4 h-4" />
            </Button>
          </Link>
        </div>
      </section>

      {/* Footer */}
      <footer className="bg-[#14191F] border-t border-[#2A3440]">
        <div className="max-w-6xl mx-auto px-6 py-8 flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <div className="w-5 h-5 rounded bg-copper-600 flex items-center justify-center">
              <Package className="w-3 h-3 text-white" strokeWidth={2.25} />
            </div>
            <span className="text-[13px] font-semibold text-white">PopBackAI</span>
            <span className="text-[11px] text-[#8A94A0] ml-2">Trade recovery operations</span>
          </div>
          <div className="flex items-center gap-5 text-[12px] text-[#8A94A0]">
            <Link href="/privacy" className="hover:text-white transition-colors">Privacy</Link>
            <Link href="/terms" className="hover:text-white transition-colors">Terms</Link>
            <Link href="/support" className="hover:text-white transition-colors">Support</Link>
            <Link href="/unsubscribe" className="hover:text-white transition-colors">Unsubscribe</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
