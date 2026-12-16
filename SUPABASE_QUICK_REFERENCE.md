â•”â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•—
â•‘           PAPER ACCOUNT SUPABASE INTEGRATION - QUICK REFERENCE              â•‘
â•šâ•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•

OVERVIEW
â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
Paper trading accounts (ROT91160344, ROT91181979, etc.) now automatically sync
trades and balances to a Supabase PostgreSQL database in the background, while
maintaining instant performance via localStorage caching.

ARCHITECTURE
â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•

4 Main Modules (in order of initialization):
  1. supabase-client.js           â†’ Low-level Supabase API wrapper
  2. supabase-data-access.js      â†’ Business logic layer
  3. dashboard.js                 â†’ Trading UI (unchanged, uses localStorage)
  4. supabase-sync-hook.js        â†’ Background sync via localStorage patch

HOW IT WORKS
â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•

â”Œâ”€ USER TRADES â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”
â”‚                                                                              â”‚
â”‚  User clicks "Buy" â†’ dashboard.js saves to localStorage                    â”‚
â”‚       â†“                                                                     â”‚
â”‚  localStorage.setItem() gets INTERCEPTED by sync-hook.js                   â”‚
â”‚       â†“                                                                     â”‚
â”‚  Waits 2 seconds (debounce) to batch rapid trades                          â”‚
â”‚       â†“                                                                     â”‚
â”‚  Reads from localStorage, converts fields to Supabase format               â”‚
â”‚       â†“                                                                     â”‚
â”‚  Checks if paper account (ROT91181979) + gets/creates in DB               â”‚
â”‚       â†“                                                                     â”‚
â”‚  Inserts trade into Supabase trades table with:                            â”‚
â”‚    â”œâ”€ account_id (foreign key to accounts table)                           â”‚
â”‚    â”œâ”€ loginid: 'ROT91181979'                                              â”‚
â”‚    â”œâ”€ trade_id: 'paper-xyz123abc' (unique per trade)                      â”‚
â”‚    â”œâ”€ stake, payout, net_profit                                           â”‚
â”‚    â”œâ”€ balance_before, balance_after                                       â”‚
â”‚    â”œâ”€ result, status, model_result                                        â”‚
â”‚    â””â”€ timestamps (created_at, settlement_at, settled_at)                  â”‚
â”‚       â†“                                                                     â”‚
â”‚  âœ“ Trade persisted in Supabase! Dashboard still fast with localStorage    â”‚
â”‚                                                                              â”‚
â””â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”˜

FIELD MAPPING
â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•

Dashboard (localStorage)    â†’    Supabase (PostgreSQL)
â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
id                          â†’    trade_id
stake: "10.00"              â†’    stake: 10.00
payout: "20.00"             â†’    payout: 20.00
netProfit: "0"              â†’    net_profit: 0
balanceBeforeCents: 50000   â†’    balance_before: 500.00  (Ã·100)
balanceAfter: "49000.00"    â†’    balance_after: 49000.00
modelResult: "win"          â†’    model_result: "win"
status: "open"              â†’    status: "open"
result: "win"               â†’    result: "win"
potentialPayoutCents        â†’    potential_payout_cents
settlementAt: timestamp     â†’    settlement_at: timestamp
settledAt: null             â†’    settled_at: null

PAPER ACCOUNTS CONFIGURATION
â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•

Real Paper Accounts (Starting balance: $30 = 3000 cents):
  â”œâ”€ ROT91160344
  â”œâ”€ ROT91181979  â† Used for testing
  â”œâ”€ ROT90099577
  â”œâ”€ ROT92069282
  â”œâ”€ ROT92069641
  â”œâ”€ CR3441449
  â””â”€ CR7865817

Demo Accounts (Starting balance: $10,000 = 1000000 cents):
  â”œâ”€ VR* (any account starting with VR)
  â”œâ”€ DEM* (any account starting with DEM)
  â””â”€ DOT* (any account starting with DOT)

To add more accounts: Edit supabase-data-access.js lines 24-28

SUPABASE SCHEMA
â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•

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
â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•

All 3 tables have RLS ENABLED with PERMISSIVE policies:
  â”œâ”€ accounts: "Allow anonymous access to accounts"
  â”œâ”€ trades: "Allow anonymous access to trades"
  â””â”€ balance_history: "Allow anonymous access to balance_history"

PERMISSIVE policies = allow all read/write operations (no filtering)
This is safe because:
  â”œâ”€ Only paper accounts sync (not real Deriv accounts)
  â”œâ”€ Database is isolated (no payment info stored)
  â””â”€ Can be tightened later if needed

Policies created by: supabase-rls-definitive-fix.sql

SYNC TIMING
â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•

EVENT-DRIVEN SYNC:
  â””â”€ When dashboard.js calls saveState() â†’ localStorage.setItem()
     â””â”€ Waits 2 seconds (SYNC_DEBOUNCE_MS) to batch trades
        â””â”€ Triggers syncAllTradesToSupabase()

AUTO-SYNC TIMER:
  â””â”€ Every 30 seconds (AUTO_SYNC_INTERVAL_MS)
     â””â”€ Full database sync (catches missed trades)

ON PAGE LOAD:
  â””â”€ initializeFromSupabase()
     â””â”€ Fetches latest from database
        â””â”€ Merges with localStorage (DB is source of truth)

DUPLICATE DETECTION:
  â””â”€ Before inserting trade:
     â””â”€ Check if trade_id already exists in Supabase
        â””â”€ If yes: skip (already synced)
        â””â”€ If no: insert

NON-BLOCKING:
  â””â”€ If Supabase unreachable or slow:
     â”œâ”€ localStorage keeps working (instant performance)
     â”œâ”€ Sync fails silently (logged to console)
     â”œâ”€ Retries every 2-30 seconds
     â””â”€ No data loss (everything stays in localStorage until synced)

HOW TO VERIFY IT'S WORKING
â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•

METHOD 1: Check Browser Console (if accessible)
  1. Open Developer Tools (F12)
  2. Go to Console tab
  3. Look for logs:
     âœ“ [SupabaseSync] File loaded
     âœ“ [SupabaseSync] IIFE started
     âœ“ [SupabaseSync] Initializing from Supabase...
     âœ“ [SupabaseSync] localStorage updated, queuing sync...
     âœ“ [SupabaseSync] Created trade...

METHOD 2: Query Supabase Database (Recommended)
  1. Make a test trade (buy/sell)
  2. Wait 3-5 seconds
  3. Go to Supabase SQL Editor
  4. Run query:
     SELECT * FROM trades ORDER BY created_at DESC LIMIT 1;
  5. If trade appears â†’ âœ… SYNCING WORKS
     If no trades â†’ âŒ Debug needed

METHOD 3: Check Accounts Table
  SELECT loginid, type, balance_cents FROM accounts;
  
  Should show your paper accounts with:
  â”œâ”€ loginid: 'ROT91181979'
  â”œâ”€ type: 'real'
  â””â”€ balance_cents: 50000 (or less if you've traded)

METHOD 4: Count Trades
  SELECT COUNT(*) as total_trades FROM trades;
  SELECT COUNT(*) as total_accounts FROM accounts;

DEBUGGING ISSUES
â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•

PROBLEM: Trades appear in localStorage but NOT in Supabase

CHECKLIST:
  â˜ Is the paper account ID in the allowed list?
    â””â”€ PAPER_REAL_ACCOUNT_IDS in supabase-data-access.js:24
  
  â˜ Is Supabase connection working?
    â””â”€ Verify credentials in supabase-client.js (URL + API key)
  
  â˜ Are RLS policies permissive?
    â””â”€ Run: SELECT * FROM pg_policies WHERE tablename IN ('accounts','trades','balance_history');
    â””â”€ Should show PERMISSIVE policies for all tables
  
  â˜ Is localStorage.setItem() being called?
    â””â”€ Check if saveState() is called in dashboard.js
    â””â”€ Verify trades array populated after trading
  
  â˜ Is sync hook loaded?
    â””â”€ Check if supabase-sync-hook.js script tag in index.html
    â””â”€ Verify script loading order (must be AFTER dashboard.js)
  
  â˜ Are field names correct?
    â””â”€ balance_before should be DECIMAL (dollars), not BIGINT (cents)
    â””â”€ Conversion: balanceBeforeCents / 100 = balance_before
  
  â˜ Is account_id populated?
    â””â”€ Foreign key constraint requires valid account_id
    â””â”€ Account must exist before inserting trade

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
  â””â”€ loginid not in PAPER_REAL_ACCOUNT_IDS or DEMO_PREFIXES
  â””â”€ Add loginid to PAPER_REAL_ACCOUNT_IDS in supabase-data-access.js:24
  â””â”€ Redeploy to production

FILES TO MODIFY
â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•

supabase-data-access.js (Lines 24-28):
  Add paper account IDs to PAPER_REAL_ACCOUNT_IDS set
  
  Example:
    const PAPER_REAL_ACCOUNT_IDS = new Set([
      'ROT91160344',
      'YOUR_NEW_ACCOUNT_ID',  â† Add here
      ...
    ]);

PRODUCTION DEPLOYMENT
â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•

Since derivexx.com is on Vercel:
  1. Code is auto-deployed from GitHub
  2. After commit, Vercel rebuilds in ~30-60 seconds
  3. No manual deployment needed
  4. Changes are live immediately after build completes

To deploy:
  git add .
  git commit -m "Your message"
  git push origin main
  âœ“ Vercel auto-deploys

COST IMPLICATIONS
â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•

Supabase Pricing:
  â”œâ”€ Database: $0.325/GB/month (included up to 500MB)
  â”œâ”€ API Calls: Unlimited (included with free tier)
  â””â”€ For paper trading: ~1KB per trade = minimal cost

Estimated monthly cost for 1,000 trades:
  â”œâ”€ Storage: ~1MB = $0.0003
  â””â”€ API calls: $0 (unlimited)
  â””â”€ Total: Negligible

NEXT STEPS
â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•

1. âœ… Fix start-login.html 404 (Vercel routing config)
2. âœ… Fix field name mappings (commit 2a9ba1a)
3. âœ… Verify RLS policies (supabase-rls-definitive-fix.sql)
4. 🔄 TEST ON PRODUCTION:
   â””â”€ Login to derivexx.com
   â””â”€ Make a trade
   â””â”€ Query Supabase to verify sync
5. 🔄 IF ISSUES:
   â””â”€ Check browser console (if available)
   â””â”€ Check Supabase logs
   â””â”€ Debug with diagnostic script

â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
