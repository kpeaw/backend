# KPEA — Kenya Political Excellence Award

Same stack and flow as KEA and KAM: Express + Supabase backend, Paystack M-Pesa STK Push
payments, plain HTML/CSS/JS frontend, JWT admin auth.

Header tagline: **"2060 Is Here"**
Vote price: KSh 20 per vote, unlimited votes per user.

Categories (seeded in `backend/schema.sql`):
- Best Political Party
- Best Female Inspiring Leader
- Best Young Leader
- Best Aspiring Leader

Nominees are **not** pre-seeded — add real nominees for each category from the admin panel
once it's deployed (Categories exist, but you'll want real names before going live).

## 1. Supabase setup
1. Create a new Supabase project for KPEA (separate from KEA/KAM, per your decision).
2. Open the SQL editor and run `backend/schema.sql`.
3. Grab your Project URL and `service_role` key from Project Settings → API.

## 2. Backend setup (Render)
1. Push the `backend/` folder to a new GitHub repo (e.g. `kpea-backend`).
2. On Render: New → Web Service → connect the repo.
   - Build command: `npm install`
   - Start command: `npm start`
3. Set environment variables (copy from `.env.example`):
   - `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`
   - `PAYSTACK_SECRET_KEY` — your **existing/main** Paystack secret key (no subaccount split, per your decision)
   - `JWT_SECRET` — any long random string
   - `FRONTEND_URL` — your GitHub Pages URL once known
4. After first deploy, create your admin login by running once (Render Shell or locally with the same env vars):
   ```
   node create-admin.js you@example.com yourpassword
   ```
5. Note your live backend URL, e.g. `https://kpea-backend.onrender.com`.

## 3. Frontend setup (GitHub Pages)
1. Push the `frontend/` folder to a new GitHub repo (e.g. `kpea`).
2. Edit `frontend/js/config.js` and set `API_BASE` to your real Render backend URL + `/api`.
3. Enable GitHub Pages on the repo (Settings → Pages → deploy from branch, root of `frontend/` or a `docs/` copy).
4. Your site will be live at `https://YOUR-USERNAME.github.io/kpea/`.

## 4. Paystack webhook (recommended)
In your Paystack dashboard → Settings → API Keys & Webhooks, set the webhook URL to:
`https://kpea-backend.onrender.com/api/vote/webhook`
This makes vote confirmation reliable even if a user closes the tab before polling finishes.

## 5. Add nominees
Log into `/admin/` with the account you created, and add real nominees to each category —
Best Political Party, Best Female Inspiring Leader, Best Young Leader, Best Aspiring Leader.

## Theme
Red / gold / black political palette (`frontend/css/style.css`):
- Background: `#0B0B0F` (near-black)
- Primary: `#C81E3A` (crimson red)
- Accent: `#D4AF37` (gold)
Distinct from KEA's black/gold/green and KAM's violet/orange/magenta.
