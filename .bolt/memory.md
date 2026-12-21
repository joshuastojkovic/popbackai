# Project memory

## Product intent & audience

- PopbackAI: SaaS for B2B wholesale/distribution reps to win back lapsed trade customers via AI-generated reactivation email campaigns.
- Core flows: Trade Accounts (CSV import of customer data), campaign/reactivation pack generation, client management, sidebar-navigated dashboard + landing page.
- Users are field sales reps with rep-attributed accounts and rep-signed email drafts.

## Brand personality & voice

- Practical, sales-focused tooling; email drafts are short (<80 words), personable, rep-signed.
- Two draft angles per account: A = restock check-in referencing last SKU + overdue days; B = margin/price-lock/lead-time angle.

## Visual design & UX direction

- Stack: Next.js, Tailwind CSS, shadcn/ui, lucide-react icons, Supabase auth.
- Sidebar-navigated app shell; landing page + dashboard. Key surfaces: summary banners (e.g. "Recovered Revenue Potential"), account tables with Lapsed/Overdue flags, per-rep splits, AI Consultant recovery strategies, Campaigns page with AI Recommendation banner + win-back suggestions and "All caught up" empty state.

## Decisions, constraints & rationale

- Campaign eligibility runs twice — on CSV upload and again server-side at draft generation — so results can't drift.
- Lapse criteria: `days_since_last_order > order_frequency_days` (per-account cycle column); fallback rule 60+ days when no frequency column. Same check drives the "overdue" flag used in email prompts ("X days past your usual reorder window").
- Only lapsed/overdue accounts enter the reactivation pack; drafts reference the account's last SKU/category. Suppression via a recipients/"already contacted" table (checked before recommending).
- CSV parser auto-detects columns from headers; expected fields include company, last_order_date, order_frequency_days, historical order value, rep, last SKU/category.
- Business metric convention: est. recovery pipeline = 10% of historical order value of eligible accounts.
- The app evolved from an earlier legacy schema (barber/salon-style: last visit date, lifetime spend, preferred service, staff). Wholesale fields now live alongside: last order date, average order value, last SKU, rep.
- Shared data layer serves Dashboard, AI Consultant, and Campaigns; some pages (e.g. Campaigns) also run their own client queries against wholesale fields.
- Loader normalizes wholesale fields into the legacy shape every screen reads: company→client name, last order date→visit date, avg order value→spend, last SKU→preferred service, rep→staff. This fixed a bug where Dashboard/AI Consultant computed everything as "active" from empty legacy columns.
- Email sending fixed: the sender had still been selecting recipients by legacy "last visit date" (empty for wholesale accounts → zero sends). Now uses wholesale order fields + the shared lapse rule; personalization fills company/contact name, last SKU/category, rep name, days since last order; legacy `{{first_name}}`/`{{last_service}}` tags still work. Review Booster email also reads wholesale fields.
- Email delivery via Resend; send errors now return the specific address + Resend reason. Note: Resend test/free tier only delivers to the account owner's email until a sending domain is verified, and `.example` test CSV addresses report "sent" but can't be delivered.
- Data loading surfaces explicit errors on failure rather than failing silently.
- After fixes, a hard refresh (Ctrl+Shift+R) may be needed to clear stale client bundles.

## Open questions & assumptions

- Assumed ~£15k historical value / ~£1.5k recovery estimate for the 10-account test CSV (as of 21 Dec 2026 sample run) — figures are data-driven, not hardcoded; user's real dataset is ~12 imported accounts.
- Whether eligibility thresholds (60-day fallback, 10% recovery rate) should become user-configurable is unresolved.
- Whether/when the user will verify a sending domain in Resend for real deliverability — pending.
- Known transient file-watcher error can appear during builds; re-running resolves it.
- Auth handled via Supabase; email via Resend; no credentials or API keys stored in this memory.