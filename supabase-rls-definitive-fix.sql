-- DEFINITIVE RLS POLICY SETUP FOR PAPER TRADING
-- This creates simple permissive policies that allow ALL access

-- Step 1: Disable RLS on all tables temporarily
ALTER TABLE public.accounts DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.trades DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.balance_history DISABLE ROW LEVEL SECURITY;

-- Step 2: Test that we can read without RLS
SELECT COUNT(*) as accounts_count FROM public.accounts;
SELECT COUNT(*) as trades_count FROM public.trades;
SELECT COUNT(*) as balance_history_count FROM public.balance_history;

-- Step 3: Create a test record to verify inserts work
INSERT INTO public.accounts (loginid, type, balance_cents, currency)
VALUES ('TEST_ROT91181979', 'real', 50000, 'USD')
ON CONFLICT (loginid) DO UPDATE SET balance_cents = 50000;

-- Step 4: Re-enable RLS
ALTER TABLE public.accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.trades ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.balance_history ENABLE ROW LEVEL SECURITY;

-- Step 5: DROP ALL existing policies (clean slate)
DROP POLICY IF EXISTS "accounts_read_all" ON public.accounts;
DROP POLICY IF EXISTS "accounts_insert_all" ON public.accounts;
DROP POLICY IF EXISTS "accounts_update_all" ON public.accounts;
DROP POLICY IF EXISTS "accounts_delete_all" ON public.accounts;
DROP POLICY IF EXISTS "trades_read_all" ON public.trades;
DROP POLICY IF EXISTS "trades_insert_all" ON public.trades;
DROP POLICY IF EXISTS "trades_update_all" ON public.trades;
DROP POLICY IF EXISTS "trades_delete_all" ON public.trades;
DROP POLICY IF EXISTS "balance_history_read_all" ON public.balance_history;
DROP POLICY IF EXISTS "balance_history_insert_all" ON public.balance_history;
DROP POLICY IF EXISTS "balance_history_update_all" ON public.balance_history;
DROP POLICY IF EXISTS "balance_history_delete_all" ON public.balance_history;
DROP POLICY IF EXISTS "allow_all" ON public.accounts;
DROP POLICY IF EXISTS "allow_all" ON public.trades;
DROP POLICY IF EXISTS "allow_all" ON public.balance_history;

-- Step 6: Create new SIMPLE PERMISSIVE policies
-- These allow anyone to do anything (permissive=true, no restrictions)

CREATE POLICY "enable_read_for_all" ON public.accounts
  FOR SELECT USING (true);
  
CREATE POLICY "enable_insert_for_all" ON public.accounts
  FOR INSERT WITH CHECK (true);
  
CREATE POLICY "enable_update_for_all" ON public.accounts
  FOR UPDATE USING (true) WITH CHECK (true);

CREATE POLICY "enable_delete_for_all" ON public.accounts
  FOR DELETE USING (true);

---

CREATE POLICY "enable_read_for_all" ON public.trades
  FOR SELECT USING (true);
  
CREATE POLICY "enable_insert_for_all" ON public.trades
  FOR INSERT WITH CHECK (true);
  
CREATE POLICY "enable_update_for_all" ON public.trades
  FOR UPDATE USING (true) WITH CHECK (true);

CREATE POLICY "enable_delete_for_all" ON public.trades
  FOR DELETE USING (true);

---

CREATE POLICY "enable_read_for_all" ON public.balance_history
  FOR SELECT USING (true);
  
CREATE POLICY "enable_insert_for_all" ON public.balance_history
  FOR INSERT WITH CHECK (true);
  
CREATE POLICY "enable_update_for_all" ON public.balance_history
  FOR UPDATE USING (true) WITH CHECK (true);

CREATE POLICY "enable_delete_for_all" ON public.balance_history
  FOR DELETE USING (true);

-- Step 7: VERIFY all policies are in place
SELECT 
  schemaname,
  tablename,
  COUNT(*) as policy_count
FROM pg_policies
WHERE schemaname = 'public'
AND tablename IN ('accounts', 'trades', 'balance_history')
GROUP BY schemaname, tablename
ORDER BY tablename;

-- Step 8: Try to query as anonymous user
SELECT COUNT(*) as test_read FROM public.accounts;

-- Step 9: Show all current policies
SELECT
  tablename,
  policyname,
  permissive,
  qual,
  with_check
FROM pg_policies
WHERE schemaname = 'public'
AND tablename IN ('accounts', 'trades', 'balance_history')
ORDER BY tablename, policyname;
