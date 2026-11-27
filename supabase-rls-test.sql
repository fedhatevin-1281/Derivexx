-- TEST 1: Verify RLS Status
SELECT 
  schemaname,
  tablename,
  rowsecurity,
  (SELECT COUNT(*) FROM pg_policies WHERE pg_policies.tablename = pg_tables.tablename) as policy_count
FROM pg_tables
WHERE schemaname = 'public'
AND tablename IN ('accounts', 'trades', 'balance_history')
ORDER BY tablename;

-- TEST 2: List all policies and their details
SELECT
  schemaname,
  tablename,
  policyname,
  permissive,
  roles,
  CASE qual WHEN 'true' THEN 'UNRESTRICTED' ELSE qual END as qual,
  CASE with_check WHEN 'true' THEN 'UNRESTRICTED' ELSE with_check END as with_check
FROM pg_policies
WHERE schemaname = 'public'
AND tablename IN ('accounts', 'trades', 'balance_history')
ORDER BY tablename, policyname;

-- TEST 3: Try a simple query as anonymous user to see exact error
SELECT * FROM public.accounts LIMIT 1;
