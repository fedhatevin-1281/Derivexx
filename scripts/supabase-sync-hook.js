/**
 * Supabase Sync Hook for Paper Trading
 * 
 * This module patches the existing dashboard.js to sync trades to Supabase
 * while maintaining backwards compatibility with localStorage.
 * 
 * HYBRID APPROACH:
 * - dashboard.js continues to use localStorage (fast, offline-capable)
 * - This hook intercepts and syncs data to Supabase in background
 * - On page load, latest data is fetched from Supabase
 */

console.log('[SupabaseSync] File loaded - executing IIFE');

(function (root) {
    'use strict';

    console.log('[SupabaseSync] IIFE started, root:', typeof root);

    const STORAGE_KEY = 'nao_paper_trading_v1';
    const SUPABASE_SYNC_ENABLED = true;
    const SYNC_DEBOUNCE_MS = 2000; // Wait 2 seconds before syncing
    const AUTO_SYNC_INTERVAL_MS = 30000; // Auto-sync every 30 seconds

    let lastSyncTime = 0;
    let syncTimer = null;
    let pendingSync = false;
    let isInitialized = false;

    /**
     * Get Supabase data access layer
     */
    function getDataAccess() {
        if (!root.NaoSupabaseDataAccess) {
            console.warn('[SupabaseSync] Data access not loaded yet');
            return null;
        }
        return root.NaoSupabaseDataAccess;
    }

    /**
     * Sync all trades from localStorage to Supabase
     * Called periodically to ensure database is up-to-date
     */
    async function syncAllTradesToSupabase() {
        try {
            if (!SUPABASE_SYNC_ENABLED) return;

            const dataAccess = getDataAccess();
            if (!dataAccess) return;

            // Get current state from localStorage
            const storageKey = 'nao_paper_trading_v1';
            const savedState = localStorage.getItem(storageKey);
            if (!savedState) return;

            const state = JSON.parse(savedState);
            if (!state.accounts) return;

            console.log('[SupabaseSync] Starting full sync to Supabase...');

            // Sync each account and its trades
            for (const [loginid, account] of Object.entries(state.accounts)) {
                try {
                    // Ensure account exists in Supabase
                    const sbAccount = await dataAccess.getAccount(loginid);
                    
                    // Update balance if different
                    if (sbAccount.account.balance_cents !== account.balanceCents) {
                        await dataAccess.updateBalance(loginid, account.balanceCents);
                        console.log('[SupabaseSync] Updated balance for', loginid);
                    }

                    // Sync trades
                    if (Array.isArray(account.trades)) {
                        for (const trade of account.trades) {
                            try {
                                // Check if trade already exists in Supabase
                                const existingTrade = await dataAccess.getTrade(trade.id);
                                
                                if (!existingTrade) {
                                    // Convert dashboard trade format to Supabase format
                                    // Dashboard stores stakes in dollars, Supabase expects them as-is
                                    const tradeForSupabase = {
                                        id: trade.id,
                                        loginid: loginid,
                                        result: trade.result || null,
                                        status: trade.status || 'closed',
                                        stake: parseFloat(trade.stake) || 0,
                                        payout: parseFloat(trade.payout) || 0,
                                        netProfit: parseFloat(trade.netProfit) || 0,
                                        balanceBefore: parseFloat(trade.balanceBeforeCents || 0) / 100,
                                        balanceAfter: parseFloat(trade.balanceAfter) || 0,
                                        modelResult: trade.modelResult || null,
                                        potentialPayoutCents: trade.potentialPayoutCents || null,
                                        settlementAt: trade.settlementAt || null,
                                        settledAt: trade.settledAt || null
                                    };
                                    
                                    await dataAccess.createTrade(tradeForSupabase);
                                    console.log('[SupabaseSync] Created trade', trade.id, 'stake=', tradeForSupabase.stake);
                                } else if (trade.status === 'closed' && existingTrade.status === 'open') {
                                    // Trade was settled, update Supabase
                                    await dataAccess.updateTrade(trade.id, {
                                        result: trade.result || null,
                                        status: 'closed',
                                        payout: parseFloat(trade.payout) || 0,
                                        netProfit: parseFloat(trade.netProfit) || 0,
                                        balanceAfter: parseFloat(trade.balanceAfter) || 0,
                                        settledAt: trade.settledAt || null
                                    });
                                    console.log('[SupabaseSync] Updated trade', trade.id);
                                }
                            } catch (err) {
                                console.error('[SupabaseSync] Error syncing trade', trade.id, err.message);
                            }
                        }
                    }
                } catch (err) {
                    console.error('[SupabaseSync] Error syncing account', loginid, err.message);
                }
            }

            lastSyncTime = Date.now();
            console.log('[SupabaseSync] Full sync complete');
        } catch (error) {
            console.error('[SupabaseSync] Sync error:', error.message);
        }
    }

    /**
     * Debounced sync function - waits before syncing to batch changes
     */
    function debouncedSync() {
        if (syncTimer) clearTimeout(syncTimer);

        syncTimer = root.setTimeout(() => {
            if (!pendingSync) {
                pendingSync = true;
                syncAllTradesToSupabase().then(() => {
                    pendingSync = false;
                }).catch(err => {
                    pendingSync = false;
                    console.error('[SupabaseSync] Debounced sync failed:', err.message);
                });
            }
        }, SYNC_DEBOUNCE_MS);
    }

    /**
     * Patch localStorage to trigger sync when trades are saved
     * This is called by dashboard.js when saveState() is invoked
     */
    function setupStorageInterception() {
        if (!root.localStorage) return;

        const originalSetItem = root.localStorage.setItem;
        root.localStorage.setItem = function (key, value) {
            // Call original setItem
            originalSetItem.call(this, key, value);

            // If paper trading state was updated, sync to Supabase
            if (key === STORAGE_KEY && SUPABASE_SYNC_ENABLED) {
                console.log('[SupabaseSync] localStorage updated, queuing sync...');
                debouncedSync();
            }
        };
    }

    /**
     * Load latest data from Supabase on page load
     * This ensures fresh data from database instead of stale localStorage
     */
    async function initializeFromSupabase() {
        try {
            if (!SUPABASE_SYNC_ENABLED) return;

            const dataAccess = getDataAccess();
            if (!dataAccess) {
                console.log('[SupabaseSync] Data access not ready, skipping init');
                return;
            }

            console.log('[SupabaseSync] Initializing from Supabase...');

            // Check if we have localStorage data
            const existing = root.localStorage.getItem(STORAGE_KEY);
            const existingState = existing ? JSON.parse(existing) : null;

            // Try to load from Supabase
            const sbAccounts = await dataAccess.queryAccounts();
            if (sbAccounts && sbAccounts.length > 0) {
                // Build new state from Supabase
                let newState = { accounts: {} };

                for (const sbAccount of sbAccounts) {
                    // Fetch trades for this account
                    const trades = await dataAccess.getHistory(sbAccount.loginid);
                    
                    newState.accounts[sbAccount.loginid] = {
                        type: sbAccount.type,
                        currency: sbAccount.currency || 'USD',
                        balanceCents: sbAccount.balance_cents,
                        trades: trades.map(t => ({
                            id: t.id,
                            loginid: t.loginid,
                            result: t.result,
                            status: t.status,
                            stake: t.stake,
                            payout: t.payout,
                            netProfit: t.netProfit,
                            balanceBefore: t.balanceBefore,
                            balanceAfter: t.balanceAfter,
                            modelResult: t.modelResult,
                            potentialPayoutCents: t.potentialPayoutCents,
                            settlementAt: t.settlementAt,
                            settledAt: t.settledAt,
                            timestamp: t.timestamp,
                            currency: 'USD',
                            simulated: true
                        }))
                    };
                }

                // Update localStorage with fresh data from Supabase
                root.localStorage.setItem(STORAGE_KEY, JSON.stringify(newState));
                console.log('[SupabaseSync] Loaded', Object.keys(newState.accounts).length, 'accounts from Supabase');
            }
        } catch (error) {
            console.warn('[SupabaseSync] Failed to initialize from Supabase:', error.message);
            // Continue with existing localStorage data as fallback
        }
    }

    /**
     * Start periodic sync
     */
    function startAutoSync() {
        if (typeof root.setInterval !== 'function') return;

        root.setInterval(() => {
            syncAllTradesToSupabase().catch(err =>
                console.warn('[SupabaseSync] Auto-sync error:', err.message)
            );
        }, AUTO_SYNC_INTERVAL_MS);

        console.log('[SupabaseSync] Auto-sync started (interval:', AUTO_SYNC_INTERVAL_MS, 'ms)');
    }

    /**
     * Initialize Supabase sync
     */
    async function initialize() {
        if (isInitialized) return;

        try {
            console.log('[SupabaseSync] Initializing...');

            // Setup storage interception
            setupStorageInterception();

            // Load latest from Supabase on startup
            await initializeFromSupabase();

            // Start periodic sync
            startAutoSync();

            isInitialized = true;
            console.log('[SupabaseSync] Initialized successfully');
        } catch (error) {
            console.error('[SupabaseSync] Initialization failed:', error.message);
        }
    }

    // Export module
    root.NaoSupabaseSync = Object.freeze({
        initialize,
        syncAllTradesToSupabase,
        isEnabled: SUPABASE_SYNC_ENABLED
    });

    // Auto-initialize when document is ready
    if (root.document) {
        // Always log that this module is running
        console.log('[SupabaseSync] Module loaded, waiting for DOMContentLoaded');
        
        if (root.document.readyState === 'loading') {
            root.document.addEventListener('DOMContentLoaded', () => {
                console.log('[SupabaseSync] DOMContentLoaded fired, scheduling initialize()');
                root.setTimeout(() => {
                    console.log('[SupabaseSync] Calling initialize()');
                    initialize();
                }, 500);
            });
        } else {
            console.log('[SupabaseSync] Document already loaded, scheduling initialize()');
            root.setTimeout(() => {
                console.log('[SupabaseSync] Calling initialize()');
                initialize();
            }, 500);
        }
    } else {
        console.log('[SupabaseSync] No document object available');
    }

})(typeof window !== 'undefined' ? window : global);
