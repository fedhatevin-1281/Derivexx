-- Comprehensive RLS Setup for Paper Trading (FIXED VERSION)
-- This script completely resets RLS policies on all tables

-- Step 1: Disable RLS temporarily to clear everything
ALTER TABLE public.accounts DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.trades DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.balance_history DISABLE ROW LEVEL SECURITY;

-- Step 2: Drop ALL existing policies
DROP POLICY IF EXISTS "allow_paper_accounts_read_accounts" ON public.accounts;
DROP POLICY IF EXISTS "allow_paper_accounts_write_accounts" ON public.accounts;
DROP POLICY IF EXISTS "allow_paper_accounts_update_accounts" ON public.accounts;
DROP POLICY IF EXISTS "allow_paper_accounts_read_trades" ON public.trades;
DROP POLICY IF EXISTS "allow_paper_accounts_write_trades" ON public.trades;
DROP POLICY IF EXISTS "allow_paper_accounts_update_trades" ON public.trades;
DROP POLICY IF EXISTS "allow_paper_accounts_read_balance_history" ON public.balance_history;
DROP POLICY IF EXISTS "allow_paper_accounts_write_balance_history" ON public.balance_history;

-- Drop any other policies that might exist
DROP POLICY IF EXISTS "allow_anonymous_read_accounts" ON public.accounts;
DROP POLICY IF EXISTS "allow_anonymous_write_accounts" ON public.accounts;
DROP POLICY IF EXISTS "allow_anonymous_update_accounts" ON public.accounts;
DROP POLICY IF EXISTS "allow_anonymous_read_trades" ON public.trades;
DROP POLICY IF EXISTS "allow_anonymous_write_trades" ON public.trades;
DROP POLICY IF EXISTS "allow_anonymous_update_trades" ON public.trades;
DROP POLICY IF EXISTS "allow_anonymous_read_balance_history" ON public.balance_history;
DROP POLICY IF EXISTS "allow_anonymous_write_balance_history" ON public.balance_history;

-- Step 3: Re-enable RLS
ALTER TABLE public.accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.trades ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.balance_history ENABLE ROW LEVEL SECURITY;

-- Step 4: Create NEW policies - PERMISSIVE (allow access)

-- ACCOUNTS Table Policies
CREATE POLICY "accounts_read_all" ON public.accounts
  FOR SELECT
  USING (true);

CREATE POLICY "accounts_insert_all" ON public.accounts
  FOR INSERT
  WITH CHECK (true);

CREATE POLICY "accounts_update_all" ON public.accounts
  FOR UPDATE
  USING (true)
  WITH CHECK (true);

CREATE POLICY "accounts_delete_all" ON public.accounts
  FOR DELETE
  USING (true);

-- TRADES Table Policies
CREATE POLICY "trades_read_all" ON public.trades
  FOR SELECT
  USING (true);

CREATE POLICY "trades_insert_all" ON public.trades
  FOR INSERT
  WITH CHECK (true);

CREATE POLICY "trades_update_all" ON public.trades
  FOR UPDATE
  USING (true)
  WITH CHECK (true);

CREATE POLICY "trades_delete_all" ON public.trades
  FOR DELETE
  USING (true);

-- BALANCE_HISTORY Table Policies
CREATE POLICY "balance_history_read_all" ON public.balance_history
  FOR SELECT
  USING (true);

CREATE POLICY "balance_history_insert_all" ON public.balance_history
  FOR INSERT
  WITH CHECK (true);

CREATE POLICY "balance_history_update_all" ON public.balance_history
  FOR UPDATE
  USING (true)
  WITH CHECK (true);

CREATE POLICY "balance_history_delete_all" ON public.balance_history
  FOR DELETE
  USING (true);

-- Step 5: Verify setup
SELECT 
  schemaname,
  tablename,
  rowsecurity,
  policycount
FROM (
  SELECT 
    t.schemaname,
    t.tablename,
    t.rowsecurity,
    COUNT(p.policyname) as policycount
  FROM pg_tables t
  LEFT JOIN pg_policies p ON t.schemaname = p.schemaname AND t.tablename = p.tablename
  WHERE t.schemaname = 'public' AND t.tablename IN ('accounts', 'trades', 'balance_history')
  GROUP BY t.schemaname, t.tablename, t.rowsecurity
) AS verification
ORDER BY tablename;
