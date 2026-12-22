# Project memory

## Product intent & audience

- PopbackAI: SaaS for B2B wholesale/distribution reps to win back lapsed trade customers via AI-generated reactivation email campaigns.
- Core flows: Trade Accounts (CSV import of customer data), campaign/reactivation pack generation, client management, admin approval/invite workflow, sidebar-navigated dashboard + landing page.
- Users are field sales reps with rep-attributed accounts and rep-signed email drafts; admin manages access requests and sends invites.

## Brand personality & voice

- Practical, sales-focused tooling; email drafts are short (<80 words), personable, rep-signed.
- Two draft angles per account: A = restock check-in referencing last SKU + overdue days; B = margin/price-lock/lead-time angle.

## Visual design & UX direction

- Stack: Next.js, Tailwind CSS, shadcn/ui, lucide-react icons, Supabase auth.
- Sidebar-navigated app shell; landing page + dashboard. Key surfaces: summary banners (e.g. "Recovered Revenue Potential"), account tables with Lapsed/Overdue flags, per-rep splits, AI Consultant recovery strategies, Campaigns page with AI Recommendation banner + win-back suggestions and "All caught up" empty state.
- `/admin` lists access requests; approved rows get a dedicated **Resend invite** action alongside approval controls.

## Decisions, constraints & rationale

- Production domain is `https://popbackai.com`; it is the canonical URL for auth flows. Never use `window.location.origin` or localhost in server-side redirects.
- Invite flow: Edge Function calls `supabase.auth.admin.inviteUserByEmail` with hardcoded `redirectTo: https://popbackai.com/login`. Supabase Auth config sets Site URL to the production domain and allows `https://popbackai.com/**` so invites don't fall back to localhost:3000.
- Login page reads Supabase's invite token from the URL hash before showing password setup; old invite emails still contain stale localhost links — admins use Resend invite for those users.
- Campaign eligibility runs twice — on CSV upload and again server-side at draft generation — so results can't drift.
- Lapse criteria: `days_since_last_order > order_frequency_days` (per-account cycle column); fallback rule 60+ days when no frequency column. Same check drives the "overdue" flag used in email prompts ("X days past your usual reorder window").
- Only lapsed/overdue accounts enter the reactivation pack; drafts reference the account's last SKU/category. Suppression via a recipients/"already contacted" table (checked before recommending).
- CSV parser auto-detects columns from headers; expected fields include company, last_order_date, order_frequency_days, historical order value, rep, last SKU/category.
- Business metric convention: est. recovery pipeline = 10% of historical order value of eligible accounts.
- Legacy schema (barber/salon-style: visit date, spend, preferred service, staff) still underlies screens; a loader normalizes wholesale fields into it: company→client name, last order date→visit date, avg order value→spend, last SKU→preferred service, rep→staff.
- Shared data layer serves Dashboard, AI Consultant, and Campaigns; some pages also run their own client queries against wholesale fields.
- Email sending uses wholesale order fields + the shared lapse rule (not legacy visit date, which is empty for wholesale accounts); personalization fills company/contact name, last SKU/category, rep name, days since last order; legacy `{{first_name}}`/`{{last_service}}` tags still work. Review Booster email also reads wholesale fields.
- Email delivery via Resend; send errors return the specific address + Resend reason. Resend test/free tier only delivers to the account owner's email until a sending domain is verified; `.example` test CSV addresses report "sent" but can't be delivered.
- Data loading surfaces explicit errors on failure rather than failing silently.
- After fixes, a hard refresh (Ctrl+Shift+R) may be needed to clear stale client bundles. Transient file-watcher error can appear during builds; re-running resolves it.

## Open questions & assumptions

- User's real dataset is ~12 imported accounts; assumed ~£15k historical value / ~£1.5k recovery estimate for the 10-account test CSV — figures are data-driven, not hardcoded.
- Whether eligibility thresholds (60-day fallback, 10% recovery rate) should become user-configurable is unresolved.
- Whether/when the user will verify a sending domain in Resend for real deliverability — pending.
- Auth handled via Supabase (incl. admin invite workflow); email via Resend; no credentials, keys, or tokens stored in this memory.