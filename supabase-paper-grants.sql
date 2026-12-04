-- Paper trading: allow the browser (anon key) to read and write the paper ledger tables.
-- Run once in the Supabase SQL editor. Safe to re-run.
-- The "permission denied for table" error (42501) is a missing GRANT, which RLS policies cannot fix.

GRANT USAGE ON SCHEMA public TO anon;
GRANT SELECT, INSERT, UPDATE ON public.accounts TO anon;
GRANT SELECT, INSERT, UPDATE ON public.trades TO anon;
GRANT SELECT, INSERT, UPDATE ON public.balance_history TO anon;

ALTER TABLE public.accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.trades ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.balance_history ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "paper_accounts_select" ON public.accounts;
DROP POLICY IF EXISTS "paper_accounts_insert" ON public.accounts;
DROP POLICY IF EXISTS "paper_accounts_update" ON public.accounts;
CREATE POLICY "paper_accounts_select" ON public.accounts FOR SELECT TO anon USING (true);
CREATE POLICY "paper_accounts_insert" ON public.accounts FOR INSERT TO anon WITH CHECK (true);
CREATE POLICY "paper_accounts_update" ON public.accounts FOR UPDATE TO anon USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "paper_trades_select" ON public.trades;
DROP POLICY IF EXISTS "paper_trades_insert" ON public.trades;
DROP POLICY IF EXISTS "paper_trades_update" ON public.trades;
CREATE POLICY "paper_trades_select" ON public.trades FOR SELECT TO anon USING (true);
CREATE POLICY "paper_trades_insert" ON public.trades FOR INSERT TO anon WITH CHECK (true);
CREATE POLICY "paper_trades_update" ON public.trades FOR UPDATE TO anon USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "paper_balance_history_select" ON public.balance_history;
DROP POLICY IF EXISTS "paper_balance_history_insert" ON public.balance_history;
CREATE POLICY "paper_balance_history_select" ON public.balance_history FOR SELECT TO anon USING (true);
CREATE POLICY "paper_balance_history_insert" ON public.balance_history FOR INSERT TO anon WITH CHECK (true);

-- Keep updated_at current on balance changes.
CREATE OR REPLACE FUNCTION public.set_accounts_updated_at()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS accounts_set_updated_at ON public.accounts;
CREATE TRIGGER accounts_set_updated_at
BEFORE UPDATE ON public.accounts
FOR EACH ROW EXECUTE FUNCTION public.set_accounts_updated_at();

-- Check: should list the three tables with the SELECT/INSERT/UPDATE privileges for anon.
SELECT table_name, privilege_type
FROM information_schema.role_table_grants
WHERE grantee = 'anon' AND table_schema = 'public'
  AND table_name IN ('accounts', 'trades', 'balance_history')
ORDER BY table_name, privilege_type;
