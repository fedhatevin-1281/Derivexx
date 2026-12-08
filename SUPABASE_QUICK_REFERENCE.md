╔══════════════════════════════════════════════════════════════════════════════╗
║           PAPER ACCOUNT SUPABASE INTEGRATION - QUICK REFERENCE              ║
╚══════════════════════════════════════════════════════════════════════════════╝

OVERVIEW
════════════════════════════════════════════════════════════════════════════════
Paper trading accounts (ROT91160344, ROT91181979, etc.) now automatically sync
trades and balances to a Supabase PostgreSQL database in the background, while
maintaining instant performance via localStorage caching.

ARCHITECTURE
════════════════════════════════════════════════════════════════════════════════

4 Main Modules (in order of initialization):
  1. supabase-client.js           → Low-level Supabase API wrapper
  2. supabase-data-access.js      → Business logic layer
  3. dashboard.js                 → Trading UI (unchanged, uses localStorage)
  4. supabase-sync-hook.js        → Background sync via localStorage patch

HOW IT WORKS
════════════════════════════════════════════════════════════════════════════════

┌─ USER TRADES ──────────────────────────────────────────────────────────────┐
│                                                                              │
│  User clicks "Buy" → dashboard.js saves to localStorage                    │
│       ↓                                                                     │
│  localStorage.setItem() gets INTERCEPTED by sync-hook.js                   │
│       ↓                                                                     │
│  Waits 2 seconds (debounce) to batch rapid trades                          │
│       ↓                                                                     │
│  Reads from localStorage, converts fields to Supabase format               │
│       ↓                                                                     │
│  Checks if paper account (ROT91181979) + gets/creates in DB               │
│       ↓                                                                     │
│  Inserts trade into Supabase trades table with:                            │
│    ├─ account_id (foreign key to accounts table)                           │
│    ├─ loginid: 'ROT91181979'                                              │
│    ├─ trade_id: 'paper-xyz123abc' (unique per trade)                      │
│    ├─ stake, payout, net_profit                                           │
│    ├─ balance_before, balance_after                                       │
│    ├─ result, status, model_result                                        │
│    └─ timestamps (created_at, settlement_at, settled_at)                  │
│       ↓                                                                     │
│  ✓ Trade persisted in Supabase! Dashboard still fast with localStorage    │
│                                                                              │
└────────────────────────────────────────────────────────────────────────────┘

FIELD MAPPING
════════════════════════════════════════════════════════════════════════════════

Dashboard (localStorage)    →    Supabase (PostgreSQL)
─────────────────────────────────────────────────────────────
id                          →    trade_id
stake: "10.00"              →    stake: 10.00
payout: "20.00"             →    payout: 20.00
netProfit: "0"              →    net_profit: 0
balanceBeforeCents: 50000   →    balance_before: 500.00  (÷100)
balanceAfter: "49000.00"    →    balance_after: 49000.00
modelResult: "win"          →    model_result: "win"
status: "open"              →    status: "open"
result: "win"               →    result: "win"
potentialPayoutCents        →    potential_payout_cents
settlementAt: timestamp     →    settlement_at: timestamp
settledAt: null             →    settled_at: null

PAPER ACCOUNTS CONFIGURATION
════════════════════════════════════════════════════════════════════════════════

Real Paper Accounts (Starting balance: $30 = 3000 cents):
  ├─ ROT91160344
  ├─ ROT91181979  ← Used for testing
  ├─ ROT90099577
  ├─ ROT92069282
  ├─ ROT92069641
  ├─ CR3441449
  └─ CR7865817

Demo Accounts (Starting balance: $10,000 = 1000000 cents):
  ├─ VR* (any account starting with VR)
  ├─ DEM* (any account starting with DEM)
  └─ DOT* (any account starting with DOT)

To add more accounts: Edit supabase-data-access.js lines 24-28

SUPABASE SCHEMA
════════════════════════════════════════════════════════════════════════════════

accounts TABLE:
  id              UUID PRIMARY KEY
  loginid         TEXT UNIQUE NOT NULL        (e.g., 'ROT91181979')
  type            TEXT NOT NULL               ('real' or 'demo')
  balance_cents   INTEGER DEFAULT 0           (real start at 3000 = $30; demo at 1000000 = $10,000)
  currency        TEXT DEFAULT 'USD'
  created_at      TIMESTAMP WITH TIME ZONE
  updated_at      TIMESTAMP WITH TIME ZONE    (auto-updated on changes)

trades TABLE:
  id              UUID PRIMARY KEY
  account_id      UUID NOT NULL FOREIGN KEY   (references accounts.id)
  loginid         TEXT NOT NULL
  trade_id        TEXT UNIQUE NOT NULL        (the actual trade ID)
  result          TEXT                        ('win', 'loss', or NULL)
  status          TEXT DEFAULT 'closed'       ('open' or 'closed')
  stake           DECIMAL(14,2)               (in dollars)
  payout          DECIMAL(14,2)               (in dollars)
  net_profit      DECIMAL(14,2)               (in dollars)
  balance_before  DECIMAL(14,2)               (in dollars)
  balance_after   DECIMAL(14,2)               (in dollars)
  model_result    TEXT                        ('win', 'loss', or NULL)
  potential_payout_cents   INTEGER
  settlement_at   BIGINT
  settled_at      TIMESTAMP WITH TIME ZONE
  created_at      TIMESTAMP WITH TIME ZONE

balance_history TABLE:
  id              UUID PRIMARY KEY
  account_id      UUID NOT NULL FOREIGN KEY
  loginid         TEXT NOT NULL
  previous_balance    DECIMAL(14,2)
  new_balance         DECIMAL(14,2)
  trade_id        UUID FOREIGN KEY
  event_type      TEXT                       ('trade_open', 'trade_close', etc)
  notes           TEXT
  created_at      TIMESTAMP WITH TIME ZONE

ROW-LEVEL SECURITY (RLS)
════════════════════════════════════════════════════════════════════════════════

All 3 tables have RLS ENABLED with PERMISSIVE policies:
  ├─ accounts: "Allow anonymous access to accounts"
  ├─ trades: "Allow anonymous access to trades"
  └─ balance_history: "Allow anonymous access to balance_history"

PERMISSIVE policies = allow all read/write operations (no filtering)
This is safe because:
  ├─ Only paper accounts sync (not real Deriv accounts)
  ├─ Database is isolated (no payment info stored)
  └─ Can be tightened later if needed

Policies created by: supabase-rls-definitive-fix.sql

SYNC TIMING
════════════════════════════════════════════════════════════════════════════════

EVENT-DRIVEN SYNC:
  └─ When dashboard.js calls saveState() → localStorage.setItem()
     └─ Waits 2 seconds (SYNC_DEBOUNCE_MS) to batch trades
        └─ Triggers syncAllTradesToSupabase()

AUTO-SYNC TIMER:
  └─ Every 30 seconds (AUTO_SYNC_INTERVAL_MS)
     └─ Full database sync (catches missed trades)

ON PAGE LOAD:
  └─ initializeFromSupabase()
     └─ Fetches latest from database
        └─ Merges with localStorage (DB is source of truth)

DUPLICATE DETECTION:
  └─ Before inserting trade:
     └─ Check if trade_id already exists in Supabase
        └─ If yes: skip (already synced)
        └─ If no: insert

NON-BLOCKING:
  └─ If Supabase unreachable or slow:
     ├─ localStorage keeps working (instant performance)
     ├─ Sync fails silently (logged to console)
     ├─ Retries every 2-30 seconds
     └─ No data loss (everything stays in localStorage until synced)

HOW TO VERIFY IT'S WORKING
════════════════════════════════════════════════════════════════════════════════

METHOD 1: Check Browser Console (if accessible)
  1. Open Developer Tools (F12)
  2. Go to Console tab
  3. Look for logs:
     ✓ [SupabaseSync] File loaded
     ✓ [SupabaseSync] IIFE started
     ✓ [SupabaseSync] Initializing from Supabase...
     ✓ [SupabaseSync] localStorage updated, queuing sync...
     ✓ [SupabaseSync] Created trade...

METHOD 2: Query Supabase Database (Recommended)
  1. Make a test trade (buy/sell)
  2. Wait 3-5 seconds
  3. Go to Supabase SQL Editor
  4. Run query:
     SELECT * FROM trades ORDER BY created_at DESC LIMIT 1;
  5. If trade appears → ✅ SYNCING WORKS
     If no trades → ❌ Debug needed

METHOD 3: Check Accounts Table
  SELECT loginid, type, balance_cents FROM accounts;
  
  Should show your paper accounts with:
  ├─ loginid: 'ROT91181979'
  ├─ type: 'real'
  └─ balance_cents: 50000 (or less if you've traded)

METHOD 4: Count Trades
  SELECT COUNT(*) as total_trades FROM trades;
  SELECT COUNT(*) as total_accounts FROM accounts;

DEBUGGING ISSUES
════════════════════════════════════════════════════════════════════════════════

PROBLEM: Trades appear in localStorage but NOT in Supabase

CHECKLIST:
  ☐ Is the paper account ID in the allowed list?
    └─ PAPER_REAL_ACCOUNT_IDS in supabase-data-access.js:24
  
  ☐ Is Supabase connection working?
    └─ Verify credentials in supabase-client.js (URL + API key)
  
  ☐ Are RLS policies permissive?
    └─ Run: SELECT * FROM pg_policies WHERE tablename IN ('accounts','trades','balance_history');
    └─ Should show PERMISSIVE policies for all tables
  
  ☐ Is localStorage.setItem() being called?
    └─ Check if saveState() is called in dashboard.js
    └─ Verify trades array populated after trading
  
  ☐ Is sync hook loaded?
    └─ Check if supabase-sync-hook.js script tag in index.html
    └─ Verify script loading order (must be AFTER dashboard.js)
  
  ☐ Are field names correct?
    └─ balance_before should be DECIMAL (dollars), not BIGINT (cents)
    └─ Conversion: balanceBeforeCents / 100 = balance_before
  
  ☐ Is account_id populated?
    └─ Foreign key constraint requires valid account_id
    └─ Account must exist before inserting trade

PROBLEM: RLS policy violation errors

SOLUTION:
  1. Go to Supabase SQL Editor
  2. Run: ALTER TABLE public.accounts DISABLE ROW LEVEL SECURITY;
  3. Run: ALTER TABLE public.trades DISABLE ROW LEVEL SECURITY;
  4. Run: ALTER TABLE public.balance_history DISABLE ROW LEVEL SECURITY;
  5. Test if trades sync (should work)
  6. If works: RLS policies need fixing
  7. If still fails: Check other issues above

PROBLEM: "Account not configured for paper trading"

SOLUTION:
  └─ loginid not in PAPER_REAL_ACCOUNT_IDS or DEMO_PREFIXES
  └─ Add loginid to PAPER_REAL_ACCOUNT_IDS in supabase-data-access.js:24
  └─ Redeploy to production

FILES TO MODIFY
════════════════════════════════════════════════════════════════════════════════

supabase-data-access.js (Lines 24-28):
  Add paper account IDs to PAPER_REAL_ACCOUNT_IDS set
  
  Example:
    const PAPER_REAL_ACCOUNT_IDS = new Set([
      'ROT91160344',
      'YOUR_NEW_ACCOUNT_ID',  ← Add here
      ...
    ]);

PRODUCTION DEPLOYMENT
════════════════════════════════════════════════════════════════════════════════

Since naotraders.com is on Vercel:
  1. Code is auto-deployed from GitHub
  2. After commit, Vercel rebuilds in ~30-60 seconds
  3. No manual deployment needed
  4. Changes are live immediately after build completes

To deploy:
  git add .
  git commit -m "Your message"
  git push origin main
  ✓ Vercel auto-deploys

COST IMPLICATIONS
════════════════════════════════════════════════════════════════════════════════

Supabase Pricing:
  ├─ Database: $0.325/GB/month (included up to 500MB)
  ├─ API Calls: Unlimited (included with free tier)
  └─ For paper trading: ~1KB per trade = minimal cost

Estimated monthly cost for 1,000 trades:
  ├─ Storage: ~1MB = $0.0003
  └─ API calls: $0 (unlimited)
  └─ Total: Negligible

NEXT STEPS
════════════════════════════════════════════════════════════════════════════════

1. ✅ Fix start-login.html 404 (Vercel routing config)
2. ✅ Fix field name mappings (commit 2a9ba1a)
3. ✅ Verify RLS policies (supabase-rls-definitive-fix.sql)
4. 🔄 TEST ON PRODUCTION:
   └─ Login to naotraders.com
   └─ Make a trade
   └─ Query Supabase to verify sync
5. 🔄 IF ISSUES:
   └─ Check browser console (if available)
   └─ Check Supabase logs
   └─ Debug with diagnostic script

═══════════════════════════════════════════════════════════════════════════════
