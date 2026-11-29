# ExpenseTrack

Expense reporting for a nonprofit: staff log expenses and receipts, group them into reports, approvers review them, and admins track budgets, with AI help for receipts, policy checks and narratives.

Built with Next.js 16 (App Router), Clerk for sign-in, and Convex for the database and backend functions.

## Roles

- **Submitter**: logs their own expenses and receipts and submits expense reports.
- **Approver**: everything a Submitter can do, plus reviews, approves, rejects or returns submitted reports (never their own).
- **Admin**: everything, plus reimbursement, budgets, categories, the audit log and the Users page.

New sign-ups start as inactive Submitters and see a "Waiting for access" screen until an Admin activates them on the Users page.

## Local development

```bash
npm ci
cp .env.example .env.local   # fill in your dev Convex and Clerk values
npx convex dev               # pushes functions and keeps them in sync
npm run dev
```

## Production setup

1. **Clerk:** create a production instance on your own domain, add a JWT template named `convex`, and copy its issuer URL.
2. **Convex:** create a production deployment, then:
   ```bash
   npx convex env set CLERK_JWT_ISSUER_DOMAIN https://clerk.<your-domain> --prod
   npx convex env set OPENROUTER_API_KEY <your-key> --prod
   npx convex env set OPENROUTER_MODEL <model-id> --prod   # optional; defaults to the free Nemotron model
   npx convex deploy
   ```
3. **Vercel:** set the variables in `.env.example` for Production, pointing at the production Convex URL and the `pk_live_`/`sk_live_` Clerk keys.
4. **First admin:** sign in once on the live site, then activate yourself from the CLI:
   ```bash
   npx convex run users:activateAdmin '{"email":"you@example.org"}' --prod
   ```
   After that, manage everyone else from the app.

Demo data: `npx convex run seed:seedDatabase` loads sample users, expenses and budgets. Use it on a dev deployment only, not production.
