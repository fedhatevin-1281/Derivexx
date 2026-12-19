-- Fix Supabase RLS Policies for Paper Trading Accounts
-- Only allows access to known paper account loginids

-- Enable RLS on all tables (if not already enabled)
ALTER TABLE public.accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.trades ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.balance_history ENABLE ROW LEVEL SECURITY;

-- Drop existing policies (if any)
DROP POLICY IF EXISTS "allow_paper_accounts_read_accounts" ON public.accounts;
DROP POLICY IF EXISTS "allow_paper_accounts_write_accounts" ON public.accounts;
DROP POLICY IF EXISTS "allow_paper_accounts_read_trades" ON public.trades;
DROP POLICY IF EXISTS "allow_paper_accounts_write_trades" ON public.trades;
DROP POLICY IF EXISTS "allow_paper_accounts_read_balance_history" ON public.balance_history;
DROP POLICY IF EXISTS "allow_paper_accounts_write_balance_history" ON public.balance_history;

-- Create policies for accounts table (restrict to known paper accounts)
CREATE POLICY "allow_paper_accounts_read_accounts" ON public.accounts
  FOR SELECT
  USING (
    loginid IN (
      'ROT91160344', 'ROT91181979', 'ROT90099577', 'ROT92069282', 
      'ROT92069641', 'ROT93055254', 'CR3441449', 'CR7865817'
    )
    OR loginid LIKE 'VR%'
    OR loginid LIKE 'DEM%'
    OR loginid LIKE 'DOT%'
  );

CREATE POLICY "allow_paper_accounts_write_accounts" ON public.accounts
  FOR INSERT
  WITH CHECK (
    loginid IN (
      'ROT91160344', 'ROT91181979', 'ROT90099577', 'ROT92069282', 
      'ROT92069641', 'ROT93055254', 'CR3441449', 'CR7865817'
    )
    OR loginid LIKE 'VR%'
    OR loginid LIKE 'DEM%'
    OR loginid LIKE 'DOT%'
  );

CREATE POLICY "allow_paper_accounts_update_accounts" ON public.accounts
  FOR UPDATE
  USING (
    loginid IN (
      'ROT91160344', 'ROT91181979', 'ROT90099577', 'ROT92069282', 
      'ROT92069641', 'ROT93055254', 'CR3441449', 'CR7865817'
    )
    OR loginid LIKE 'VR%'
    OR loginid LIKE 'DEM%'
    OR loginid LIKE 'DOT%'
  )
  WITH CHECK (
    loginid IN (
      'ROT91160344', 'ROT91181979', 'ROT90099577', 'ROT92069282', 
      'ROT92069641', 'ROT93055254', 'CR3441449', 'CR7865817'
    )
    OR loginid LIKE 'VR%'
    OR loginid LIKE 'DEM%'
    OR loginid LIKE 'DOT%'
  );

-- Create policies for trades table (restrict to known paper accounts)
CREATE POLICY "allow_paper_accounts_read_trades" ON public.trades
  FOR SELECT
  USING (
    loginid IN (
      'ROT91160344', 'ROT91181979', 'ROT90099577', 'ROT92069282', 
      'ROT92069641', 'ROT93055254', 'CR3441449', 'CR7865817'
    )
    OR loginid LIKE 'VR%'
    OR loginid LIKE 'DEM%'
    OR loginid LIKE 'DOT%'
  );

CREATE POLICY "allow_paper_accounts_write_trades" ON public.trades
  FOR INSERT
  WITH CHECK (
    loginid IN (
      'ROT91160344', 'ROT91181979', 'ROT90099577', 'ROT92069282', 
      'ROT92069641', 'ROT93055254', 'CR3441449', 'CR7865817'
    )
    OR loginid LIKE 'VR%'
    OR loginid LIKE 'DEM%'
    OR loginid LIKE 'DOT%'
  );

CREATE POLICY "allow_paper_accounts_update_trades" ON public.trades
  FOR UPDATE
  USING (
    loginid IN (
      'ROT91160344', 'ROT91181979', 'ROT90099577', 'ROT92069282', 
      'ROT92069641', 'ROT93055254', 'CR3441449', 'CR7865817'
    )
    OR loginid LIKE 'VR%'
    OR loginid LIKE 'DEM%'
    OR loginid LIKE 'DOT%'
  )
  WITH CHECK (
    loginid IN (
      'ROT91160344', 'ROT91181979', 'ROT90099577', 'ROT92069282', 
      'ROT92069641', 'ROT93055254', 'CR3441449', 'CR7865817'
    )
    OR loginid LIKE 'VR%'
    OR loginid LIKE 'DEM%'
    OR loginid LIKE 'DOT%'
  );

-- Create policies for balance_history table (restrict to known paper accounts)
CREATE POLICY "allow_paper_accounts_read_balance_history" ON public.balance_history
  FOR SELECT
  USING (
    loginid IN (
      'ROT91160344', 'ROT91181979', 'ROT90099577', 'ROT92069282', 
      'ROT92069641', 'ROT93055254', 'CR3441449', 'CR7865817'
    )
    OR loginid LIKE 'VR%'
    OR loginid LIKE 'DEM%'
    OR loginid LIKE 'DOT%'
  );

CREATE POLICY "allow_paper_accounts_write_balance_history" ON public.balance_history
  FOR INSERT
  WITH CHECK (
    loginid IN (
      'ROT91160344', 'ROT91181979', 'ROT90099577', 'ROT92069282', 
      'ROT92069641', 'ROT93055254', 'CR3441449', 'CR7865817'
    )
    OR loginid LIKE 'VR%'
    OR loginid LIKE 'DEM%'
    OR loginid LIKE 'DOT%'
  );

-- Verify policies are created
SELECT
  schemaname,
  tablename,
  policyname,
  permissive,
  roles,
  qual,
  with_check
FROM pg_policies
WHERE schemaname = 'public'
AND tablename IN ('accounts', 'trades', 'balance_history')
ORDER BY tablename, policyname;
