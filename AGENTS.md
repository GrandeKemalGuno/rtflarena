<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `add_connector` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

## Project rules

- Access is custom, not Cloud Auth: `login` in `src/lib/bet.functions.ts` handles member registration (own password hashed with PBKDF2 + the owner's invite code), member sign-in and the owner's admin code, and keeps the player in an encrypted session cookie. Why: members have only a name, no email.
- All tables have RLS on with no policies; every read/write goes through gated server functions using the service-role client loaded inside the handler. Why: nothing may be readable without the code.
- Balance changes (placing, settling, cancelling coupons, owner granting points) happen only inside the SQL functions `place_coupon`, `settle_match`, `remove_match`, `add_points`. Why: they must be atomic and never double-pay.
- Market keys and win rules live only in `src/lib/markets.ts`; the server passes `winningKeys()` to `settle_match`. Why: one source of truth, covered by tests.
- Team logos uploaded in Yönetim are resized in the browser and stored as small data URLs on the team row; logos the agent adds for well-known clubs are CDN assets (pointers in `src/assets/teams/`) with the asset URL stored in the same `logo` column. Why: uploads stay behind the gate without a storage bucket, while public club crests need no gating.
- One-account-per-device is enforced in `login` with a second long-lived encrypted cookie (`rtfl-device`) that survives logout; the admin code bypasses it. Why: there are no real accounts to tie a member to.
- Cancelling a match (FFT) goes through the SQL function `cancel_match`, which sets `matches.cancelled` and voids pending selections; "open" checks must test `cancelled` as well as `home_score`. Why: refunds stay atomic and a cancelled match can never take predictions.
