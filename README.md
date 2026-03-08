# Solana Staking Tracker

Live staking yield tracker across Marinade, BlazeStake, and Helius pools with 5-year compound projections, price scenario analysis, and automated health monitoring via Telegram.

## What It Does

- **Live SOL Price** — CoinGecko API, server-side (no CORS), cached 60s
- **Pool APY Monitoring** — Marinade + BlazeStake APIs fetched server-side, Helius via StakeWiz network stats
- **Pool Health Alerts** — Cron job every 6 hours checks all pools; Telegram alert if anything looks off
- **5-Year Projection** — Compound staking calculator with adjustable price growth assumptions
- **Price Scenarios** — Portfolio value grid at $25–$1000 SOL

## Project Structure

```
solana-tracker/
├── app/
│   ├── api/
│   │   ├── sol-price/route.js      ← CoinGecko price (server-side)
│   │   ├── pools/
│   │   │   ├── marinade/route.js    ← Marinade APY
│   │   │   ├── blazestake/route.js  ← BlazeStake APY
│   │   │   └── helius/route.js      ← Helius/validator APY
│   │   └── health/route.js          ← Cron health check + Telegram alerts
│   ├── components/
│   │   └── SolanaTracker.jsx        ← Main dashboard component
│   ├── globals.css
│   ├── layout.js
│   └── page.js
├── vercel.json                      ← Cron schedule config
├── .env.example                     ← Env var template
└── package.json
```

---

## Deploy to Vercel — Step by Step

### Step 1: Create a GitHub repo

```bash
cd solana-tracker
git init
git add .
git commit -m "Initial commit: Solana staking tracker"
```

Create a new repo on GitHub (e.g., `solana-staking-tracker`), then:

```bash
git remote add origin https://github.com/YOUR_USERNAME/solana-staking-tracker.git
git branch -M main
git push -u origin main
```

### Step 2: Import to Vercel

1. Go to [vercel.com/new](https://vercel.com/new)
2. Click **Import Git Repository**
3. Select your `solana-staking-tracker` repo
4. Framework: **Next.js** (auto-detected)
5. Click **Deploy**

It'll build and deploy in ~60 seconds. You'll get a URL like `solana-staking-tracker-xxx.vercel.app`.

### Step 3: Add Environment Variables

In your Vercel dashboard → Project → **Settings** → **Environment Variables**, add:

| Variable | Value | Required? |
|---|---|---|
| `TELEGRAM_BOT_TOKEN` | Your bot token (same one used by MaxClaw) | Optional |
| `TELEGRAM_CHAT_ID` | Your Telegram chat ID | Optional |
| `COINGECKO_API_KEY` | CoinGecko Pro key (free tier works without) | Optional |
| `CRON_SECRET` | Any random string for cron auth | Recommended |

**Important:** If you add/change env vars, redeploy for them to take effect (Settings → Deployments → Redeploy).

### Step 4: Verify Cron Jobs

The `vercel.json` configures a cron job that hits `/api/health` every 6 hours. This:
- Checks all pool APIs
- Verifies SOL price feed
- Sends Telegram alert if anything is wrong
- Sends a daily summary at midnight UTC

To test it manually, visit: `https://your-app.vercel.app/api/health`

You should see JSON with pool status data.

### Step 5: Test the API Routes

Visit these in your browser to confirm they're working:

- `https://your-app.vercel.app/api/sol-price` — should return SOL price
- `https://your-app.vercel.app/api/pools/marinade` — should return Marinade APY
- `https://your-app.vercel.app/api/pools/blazestake` — should return BlazeStake APY  
- `https://your-app.vercel.app/api/pools/helius` — should return Helius/network APY

---

## Local Development

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

To test with env vars locally, create `.env.local`:

```
TELEGRAM_BOT_TOKEN=your_token
TELEGRAM_CHAT_ID=your_chat_id
```

---

## Telegram Bot Setup (if not already done)

If you already have the bot token from your VIX dashboard / MaxClaw setup, use that same token. Just make sure the `TELEGRAM_CHAT_ID` matches where you want alerts.

If setting up fresh:
1. Message @BotFather on Telegram → `/newbot`
2. Copy the token → add as `TELEGRAM_BOT_TOKEN`
3. Send a message to your bot, then visit:
   `https://api.telegram.org/bot<TOKEN>/getUpdates`
4. Find your `chat.id` → add as `TELEGRAM_CHAT_ID`

**Remember:** This token is shared with MaxClaw. If you rotate it, update both Vercel projects.

---

## Notes

- Pool APIs occasionally change endpoints — if a pool shows "MANUAL" status, check the API route for that pool and update the URL
- CoinGecko free tier has rate limits (~10-30 calls/min); the 60s server cache handles this
- The cron job runs on Vercel's hobby plan (which supports crons on Pro plan; hobby plan runs daily only). If you need 6-hour intervals, you'll need Vercel Pro or use an external cron service like cron-job.org to hit `/api/health`
