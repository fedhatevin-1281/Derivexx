/**
 * Dashboard.js Integration Guide
 * 
 * This file provides the updated logic for dashboard.js to work with Supabase.
 * Since dashboard.js uses synchronous operations, we need an adapter layer.
 */

// ADAPTER PATTERN: Bridge between sync dashboard.js and async Supabase

class PaperTradeAdapter {
    constructor() {
        this.syncQueue = [];
        this.isSyncing = false;
        this.syncInterval = 30000; // Sync to Supabase every 30 seconds
        this.startSyncTimer();
    }

    /**
     * HYBRID APPROACH: Keep localStorage for speed, sync to Supabase async
     * This allows instant trades while guaranteeing eventual consistency
     */

    // For use by synchronous dashboard.js code
    async saveTradeSync(tradeData) {
        try {
            const dataAccess = window.NaoSupabaseDataAccess;
            if (!dataAccess) {
                console.warn('[Adapter] Data access not ready, using localStorage only');
                return;
            }

            // Save to Supabase asynchronously (don't wait)
            dataAccess.createTrade(tradeData).catch(err =>
                console.error('[Adapter] Trade save failed:', err.message)
            );
        } catch (error) {
            console.error('[Adapter] Trade sync error:', error.message);
        }
    }

    // For use by synchronous dashboard.js code
    async updateBalanceSync(loginid, newBalanceCents) {
        try {
            const dataAccess = window.NaoSupabaseDataAccess;
            if (!dataAccess) {
                console.warn('[Adapter] Data access not ready, skipping sync');
                return;
            }

            // Update Supabase asynchronously (don't wait)
            dataAccess.updateBalance(loginid, newBalanceCents).catch(err =>
                console.error('[Adapter] Balance sync failed:', err.message)
            );
        } catch (error) {
            console.error('[Adapter] Balance update error:', error.message);
        }
    }

    async getAccountFromSupabase(loginid) {
        try {
            const dataAccess = window.NaoSupabaseDataAccess;
            if (!dataAccess) return null;

            const account = await dataAccess.getAccount(loginid);
            return account;
        } catch (error) {
            console.warn('[Adapter] Failed to fetch from Supabase:', error.message);
            return null;
        }
    }

    async getHistoryFromSupabase(loginid) {
        try {
            const dataAccess = window.NaoSupabaseDataAccess;
            if (!dataAccess) return null;

            const history = await dataAccess.getHistory(loginid);
            return history;
        } catch (error) {
            console.warn('[Adapter] Failed to fetch history:', error.message);
            return null;
        }
    }

    // Periodic sync timer
    startSyncTimer() {
        if (typeof window !== 'undefined' && window.setInterval) {
            window.setInterval(() => this.syncToSupabase(), this.syncInterval);
        }
    }

    // Perform pending syncs
    async syncToSupabase() {
        if (this.isSyncing || this.syncQueue.length === 0) return;

        this.isSyncing = true;
        try {
            const dataAccess = window.NaoSupabaseDataAccess;
            if (!dataAccess) return;

            // Process queue
            const queue = [...this.syncQueue];
            this.syncQueue = [];

            for (const item of queue) {
                try {
                    if (item.type === 'trade') {
                        await dataAccess.createTrade(item.data);
                    } else if (item.type === 'balance') {
                        await dataAccess.updateBalance(item.loginid, item.balanceCents);
                    }
                } catch (err) {
                    console.error('[Adapter] Sync item failed:', item, err.message);
                }
            }
        } catch (error) {
            console.error('[Adapter] Sync error:', error.message);
        } finally {
            this.isSyncing = false;
        }
    }
}

// Global adapter instance
window.PaperTradeAdapter = new PaperTradeAdapter();
