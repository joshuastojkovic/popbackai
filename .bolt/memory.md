# Project memory

## Product intent & audience

- PopbackAI: SaaS for B2B wholesale/distribution reps to win back lapsed trade customers via AI-generated reactivation email campaigns.
- Core flows: Trade Accounts (CSV import of customer data), campaign/reactivation pack generation, client management, sidebar-navigated dashboard + landing page.
- Users are field sales reps (e.g. Sarah Jenkins, David Patel, Tom Davies) with rep-attributed accounts and rep-signed email drafts.

## Brand personality & voice

- Practical, sales-focused tooling; email drafts are short (<80 words), personable, rep-signed.
- Two draft angles per account: A = restock check-in referencing last SKU + overdue days; B = margin/price-lock/lead-time angle.

## Visual design & UX direction

- Stack: Next.js, Tailwind CSS, shadcn/ui, lucide-react icons, Supabase auth.
- Dashboard uses sidebar navigation; landing page + app shell pattern.
- Data surfaces: summary banners (e.g. "Recovered Revenue Potential" showing est. 10% recovery pipeline from historical order value), account tables with status flags (Lapsed/Overdue), per-rep splits.

## Decisions, constraints & rationale

- Campaign eligibility runs twice — on CSV upload and again server-side at draft generation — so results can't drift.
- Lapse criteria: `days_since_last_order > order_frequency_days` (per-account cycle column); fallback rule 60+ days when no frequency column. Same check drives the "overdue" flag used in email prompts ("X days past your usual reorder window").
- Only lapsed/overdue accounts enter the reactivation pack; drafts reference the account's last SKU/category.
- CSV parser auto-detects columns from headers; expected fields include company, last_order_date, order_frequency_days, historical order value, rep, last SKU/category.
- Business metric convention: est. recovery pipeline = 10% of historical order value of eligible accounts.

## Open questions & assumptions

- Assumed ~£15k historical value / ~£1.5k recovery estimate for the 10-account test CSV (as of 21 Dec 2026 sample run) — figures are data-driven, not hardcoded.
- Whether eligibility thresholds (60-day fallback, 10% recovery rate) should become user-configurable is unresolved.
- Auth handled via Supabase; no credentials stored in this memory.