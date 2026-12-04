/**
 * Supabase Client Module
 * Initializes and manages Supabase connection for paper trading
 */

(function (root) {
    'use strict';

    // Supabase Project Credentials
    const SUPABASE_URL = 'https://qnbqirxwgyktnpdmofvi.supabase.co';
    const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InFuYnFpcnh3Z3lrdG5wZG1vZnZpIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTU3Nzg5MDEsImV4cCI6MjExMTM1NDkwMX0.LbipHTzskLPG2og8FxRNvzVgXZCZ3cSkC13K8kGuR8w';

    let supabase = null;
    let isConnected = false;

    /**
     * Initialize Supabase client
     * Must be called before any database operations
     */
    async function initializeSupabase() {
        try {
            if (supabase) return supabase;

            // Check if @supabase/supabase-js is loaded
            if (!root.supabase || !root.supabase.createClient) {
                console.warn('[Supabase] Library not loaded yet, deferring initialization');
                return null;
            }

            supabase = root.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
            isConnected = true;
            console.log('[Supabase] Client initialized successfully');
            return supabase;
        } catch (error) {
            console.error('[Supabase] Initialization failed:', error.message);
            isConnected = false;
            return null;
        }
    }

    /**
     * Get Supabase client instance
     * Automatically initializes if not already done
     */
    async function getClient() {
        if (supabase) return supabase;
        return await initializeSupabase();
    }

    /**
     * Check if connected to Supabase
     */
    function checkConnection() {
        return isConnected && supabase !== null;
    }

    /**
     * Query accounts table
     */
    async function queryAccounts(filter) {
        try {
            const client = await getClient();
            if (!client) throw new Error('Supabase client not initialized');

            let query = client.from('accounts').select('*');

            if (filter) {
                if (filter.loginid) {
                    query = query.eq('loginid', String(filter.loginid).trim().toUpperCase());
                }
                if (filter.type) {
                    query = query.eq('type', filter.type);
                }
            }

            const { data, error } = await query;
            if (error) throw error;
            return data || [];
        } catch (error) {
            console.error('[Supabase] Query accounts failed:', error.message);
            throw error;
        }
    }

    /**
     * Insert or update account
     */
    async function upsertAccount(accountData) {
        try {
            const client = await getClient();
            if (!client) throw new Error('Supabase client not initialized');

            const { data, error } = await client
                .from('accounts')
                .upsert(accountData, { onConflict: 'loginid' })
                .select();

            if (error) throw error;
            return data && data.length > 0 ? data[0] : null;
        } catch (error) {
            console.error('[Supabase] Upsert account failed:', error.message);
            throw error;
        }
    }

    /**
     * Query trades table
     */
    async function queryTrades(filter) {
        try {
            const client = await getClient();
            if (!client) throw new Error('Supabase client not initialized');

            let query = client.from('trades').select('*');

            if (filter) {
                if (filter.accountId) {
                    query = query.eq('account_id', filter.accountId);
                }
                if (filter.loginid) {
                    query = query.eq('loginid', String(filter.loginid).trim().toUpperCase());
                }
                if (filter.tradeId) {
                    query = query.eq('trade_id', String(filter.tradeId));
                }
                if (filter.status) {
                    query = query.eq('status', filter.status);
                }
                if (filter.limit) {
                    query = query.order('created_at', { ascending: false }).limit(filter.limit);
                }
            }

            const { data, error } = await query;
            if (error) throw error;
            return data || [];
        } catch (error) {
            console.error('[Supabase] Query trades failed:', error.message);
            throw error;
        }
    }

    /**
     * Insert trade record
     */
    async function insertTrade(tradeData) {
        try {
            const client = await getClient();
            if (!client) throw new Error('Supabase client not initialized');

            const { data, error } = await client
                .from('trades')
                .insert([tradeData])
                .select();

            if (error) throw error;
            return data && data.length > 0 ? data[0] : null;
        } catch (error) {
            console.error('[Supabase] Insert trade failed:', error.message);
            throw error;
        }
    }

    /**
     * Update trade record
     */
    async function updateTrade(tradeId, updateData) {
        try {
            const client = await getClient();
            if (!client) throw new Error('Supabase client not initialized');

            const { data, error } = await client
                .from('trades')
                .update(updateData)
                .eq('trade_id', tradeId)
                .select();

            if (error) throw error;
            return data && data.length > 0 ? data[0] : null;
        } catch (error) {
            console.error('[Supabase] Update trade failed:', error.message);
            throw error;
        }
    }

    /**
     * Insert balance history record
     */
    async function insertBalanceHistory(historyData) {
        try {
            const client = await getClient();
            if (!client) throw new Error('Supabase client not initialized');

            const { data, error } = await client
                .from('balance_history')
                .insert([historyData])
                .select();

            if (error) throw error;
            return data && data.length > 0 ? data[0] : null;
        } catch (error) {
            console.error('[Supabase] Insert balance history failed:', error.message);
            throw error;
        }
    }

    // Export module
    root.NaoSupabaseClient = Object.freeze({
        initialize: initializeSupabase,
        getClient,
        checkConnection,
        queryAccounts,
        upsertAccount,
        queryTrades,
        insertTrade,
        updateTrade,
        insertBalanceHistory
    });

    // Auto-initialize when document is ready
    if (root.document && root.document.readyState === 'loading') {
        root.document.addEventListener('DOMContentLoaded', () => {
            if (typeof root.supabase !== 'undefined') {
                initializeSupabase().catch(err => 
                    console.warn('[Supabase] Auto-init failed:', err.message)
                );
            }
        });
    } else if (typeof root.supabase !== 'undefined') {
        initializeSupabase().catch(err => 
            console.warn('[Supabase] Auto-init failed:', err.message)
        );
    }

})(typeof window !== 'undefined' ? window : global);
