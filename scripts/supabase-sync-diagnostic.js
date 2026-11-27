/**
 * Supabase Sync Diagnostic - Debug why trades aren't syncing
 * This runs AFTER supabase-sync-hook.js and logs all sync activity
 */

(function (root) {
    'use strict';

    console.log('[Diagnostic] Module loaded');

    // Wait for modules to be ready
    setTimeout(() => {
        console.log('[Diagnostic] Checking module availability:');
        console.log('  - NaoSupabaseClient:', typeof root.NaoSupabaseClient);
        console.log('  - NaoSupabaseDataAccess:', typeof root.NaoSupabaseDataAccess);
        console.log('  - NaoSupabaseSync:', typeof root.NaoSupabaseSync);

        // Check localStorage
        const storageKey = 'nao_paper_trading_v1';
        const savedState = root.localStorage.getItem(storageKey);
        
        if (savedState) {
            const state = JSON.parse(savedState);
            console.log('[Diagnostic] localStorage state:');
            console.log('  - Accounts:', Object.keys(state.accounts || {}));
            
            for (const [loginid, account] of Object.entries(state.accounts || {})) {
                console.log(`  - ${loginid}: ${(account.trades || []).length} trades, balance=${account.balanceCents}`);
                
                if (account.trades && account.trades.length > 0) {
                    account.trades.slice(0, 2).forEach((trade, i) => {
                        console.log(`    Trade ${i}: id=${trade.id}, result=${trade.result}, stake=${trade.stake}`);
                    });
                }
            }
        } else {
            console.log('[Diagnostic] No localStorage state found');
        }

        // Test one sync operation
        console.log('[Diagnostic] Testing sync...');
        
        if (root.NaoSupabaseSync) {
            root.NaoSupabaseSync.syncAllTradesToSupabase().then(() => {
                console.log('[Diagnostic] Sync completed');
                
                // Check Supabase after sync
                setTimeout(async () => {
                    if (root.NaoSupabaseDataAccess) {
                        try {
                            const accounts = await root.NaoSupabaseDataAccess.queryAccounts();
                            console.log('[Diagnostic] After sync - Supabase has', accounts.length, 'accounts');
                            
                            for (const account of accounts) {
                                const history = await root.NaoSupabaseDataAccess.getHistory(account.loginid);
                                console.log(`  - ${account.loginid}: ${history.length} trades in DB, balance=${account.balance_cents}`);
                            }
                        } catch (err) {
                            console.error('[Diagnostic] Failed to query after sync:', err.message);
                        }
                    }
                }, 1000);
            }).catch(err => {
                console.error('[Diagnostic] Sync failed:', err.message);
            });
        }
    }, 2000);

})
