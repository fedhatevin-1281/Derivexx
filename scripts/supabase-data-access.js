/**
 * Supabase Data Access Layer
 * Provides high-level functions for paper trading data operations
 * Abstracts away database details from business logic
 */

(function (root) {
    'use strict';

    // Wait for Supabase client to be available
    function getSupabaseClient() {
        if (!root.NaoSupabaseClient) {
            throw new Error('Supabase client not loaded. Include supabase-client.js first.');
        }
        return root.NaoSupabaseClient;
    }

    /**
     * Account type determination
     */
    const PAPER_REAL_ACCOUNT_IDS = new Set([
        'ROT91160344',
        'ROT91181979',
        'ROT90099577',
        'ROT92069282',
        'ROT92069641',
        'CR3441449',
        'CR7865817'
    ]);
    const DEMO_PREFIXES = ['VR', 'DEM', 'DOT'];
    const STARTING_BALANCE_CENTS = { real: 50000, demo: 1000000 };

    function normalizedId(loginid) {
        return String(loginid || '').trim().toUpperCase();
    }

    function accountTypeFor(loginid) {
        const id = normalizedId(loginid);
        if (PAPER_REAL_ACCOUNT_IDS.has(id)) return 'real';
        if (DEMO_PREFIXES.some(prefix => id.startsWith(prefix))) return 'demo';
        return null;
    }

    /**
     * Get or create account in Supabase
     * Returns: { id: UUID, account: { loginid, type, balance_cents, ... } }
     */
    async function getAccount(loginid) {
        try {
            const sbClient = getSupabaseClient();
            const id = normalizedId(loginid);
            const type = accountTypeFor(id);

            if (!id || !type) {
                throw new Error('This account is not configured for paper trading.');
            }

            // Query existing account
            let accounts = await sbClient.queryAccounts({ loginid: id });

            if (accounts.length === 0) {
                // Create new account
                const newAccount = {
                    loginid: id,
                    type: type,
                    balance_cents: STARTING_BALANCE_CENTS[type],
                    currency: 'USD'
                };

                const created = await sbClient.upsertAccount(newAccount);
                if (!created) throw new Error('Failed to create account');

                console.log('[DataAccess] Account created:', id, 'Type:', type);
                return { id: created.id, account: created };
            }

            const account = accounts[0];

            // Validate account state (Fix #1 from previous issue)
            if (!account.trades || (account.trades && account.trades.length === 0)) {
                if (account.balance_cents !== STARTING_BALANCE_CENTS[type]) {
                    // Reset balance if no trades and balance is incorrect
                    const updated = await sbClient.upsertAccount({
                        ...account,
                        balance_cents: STARTING_BALANCE_CENTS[type],
                        currency: 'USD'
                    });
                    console.log('[DataAccess] Account balance reset for:', id);
                    return { id: updated.id, account: updated };
                }
            }

            return { id: account.id, account: account };
        } catch (error) {
            console.error('[DataAccess] getAccount failed:', error.message);
            throw error;
        }
    }

    /**
     * Get account balance
     */
    async function getBalance(loginid) {
        try {
            const { id, account } = await getAccount(loginid);
            return {
                mode: 'paper',
                loginid: account.loginid,
                accountType: account.type,
                currency: 'USD',
                balance: Number((account.balance_cents / 100).toFixed(2))
            };
        } catch (error) {
            console.error('[DataAccess] getBalance failed:', error.message);
            throw error;
        }
    }

    /**
     * Get account trade history
     */
    async function getHistory(loginid) {
        try {
            const { id, account } = await getAccount(loginid);
            const sbClient = getSupabaseClient();

            // Fetch trades from Supabase
            let trades = await sbClient.queryTrades({
                loginid: account.loginid,
                limit: 100
            });

            // Sort by created_at descending
            trades = trades.sort((a, b) => 
                new Date(b.created_at) - new Date(a.created_at)
            );

            // Map to expected format
            return trades.map(trade => ({
                id: trade.trade_id,
                loginid: trade.loginid,
                result: trade.result,
                status: trade.status,
                stake: Number(trade.stake),
                payout: Number(trade.payout),
                netProfit: Number(trade.net_profit),
                balanceBefore: Number(trade.balance_before),
                balanceAfter: Number(trade.balance_after),
                currency: 'USD',
                simulated: true,
                timestamp: trade.created_at,
                settledAt: trade.settled_at,
                modelResult: trade.model_result,
                potentialPayoutCents: trade.potential_payout_cents,
                settlementAt: trade.settlement_at
            }));
        } catch (error) {
            console.error('[DataAccess] getHistory failed:', error.message);
            throw error;
        }
    }

    /**
     * Get specific trade by ID
     */
    async function getTrade(tradeId) {
        try {
            const sbClient = getSupabaseClient();
            const trades = await sbClient.queryTrades({ tradeId });
            return trades.length > 0 ? trades[0] : null;
        } catch (error) {
            console.error('[DataAccess] getTrade failed:', error.message);
            throw error;
        }
    }

    /**
     * Create new trade record in Supabase
     */
    async function createTrade(tradeData) {
        try {
            const sbClient = getSupabaseClient();
            const { id: accountId, account } = await getAccount(tradeData.loginid);

            const tradeRecord = {
                account_id: accountId,
                loginid: account.loginid,
                trade_id: tradeData.id,
                result: tradeData.result || null,
                status: tradeData.status || 'closed',
                stake: parseFloat(tradeData.stake),
                payout: parseFloat(tradeData.payout),
                net_profit: parseFloat(tradeData.netProfit),
                balance_before: parseFloat(tradeData.balanceBefore),
                balance_after: parseFloat(tradeData.balanceAfter),
                model_result: tradeData.modelResult || null,
                potential_payout_cents: tradeData.potentialPayoutCents || null,
                settlement_at: tradeData.settlementAt || null
            };

            const created = await sbClient.insertTrade(tradeRecord);
            console.log('[DataAccess] Trade created:', tradeData.id);
            return created;
        } catch (error) {
            console.error('[DataAccess] createTrade failed:', error.message);
            throw error;
        }
    }

    /**
     * Update trade record
     */
    async function updateTrade(tradeId, updateData) {
        try {
            const sbClient = getSupabaseClient();

            const updateRecord = {};
            if (updateData.result !== undefined) updateRecord.result = updateData.result;
            if (updateData.status !== undefined) updateRecord.status = updateData.status;
            if (updateData.payout !== undefined) updateRecord.payout = parseFloat(updateData.payout);
            if (updateData.netProfit !== undefined) updateRecord.net_profit = parseFloat(updateData.netProfit);
            if (updateData.balanceAfter !== undefined) updateRecord.balance_after = parseFloat(updateData.balanceAfter);
            if (updateData.settledAt !== undefined) updateRecord.settled_at = updateData.settledAt;
            if (updateData.modelResult !== undefined) updateRecord.model_result = updateData.modelResult;

            const updated = await sbClient.updateTrade(tradeId, updateRecord);
            console.log('[DataAccess] Trade updated:', tradeId);
            return updated;
        } catch (error) {
            console.error('[DataAccess] updateTrade failed:', error.message);
            throw error;
        }
    }

    /**
     * Update account balance
     */
    async function updateBalance(loginid, newBalanceCents) {
        try {
            const { id, account } = await getAccount(loginid);
            const sbClient = getSupabaseClient();

            const updated = await sbClient.upsertAccount({
                ...account,
                balance_cents: newBalanceCents
            });

            // Record in balance history
            await sbClient.insertBalanceHistory({
                account_id: id,
                loginid: account.loginid,
                previous_balance: Number((account.balance_cents / 100).toFixed(2)),
                new_balance: Number((newBalanceCents / 100).toFixed(2)),
                event_type: 'trade'
            });

            console.log('[DataAccess] Balance updated for', loginid, ':', newBalanceCents);
            return updated;
        } catch (error) {
            console.error('[DataAccess] updateBalance failed:', error.message);
            throw error;
        }
    }

    /**
     * Query all paper accounts from Supabase
     */
    async function queryAccounts() {
        try {
            const sbClient = getSupabaseClient();
            const allAccounts = await sbClient.queryAccounts();
            
            // Filter to only configured paper accounts
            const configured = new Set([
                ...PAPER_REAL_ACCOUNT_IDS,
                ...DEMO_PREFIXES.flatMap(prefix => 
                    ['1', '2', '3', '4', '5'].map(n => prefix + n)
                )
            ]);
            
            return allAccounts.filter(acc => 
                configured.has(normalizedId(acc.loginid))
            );
        } catch (error) {
            console.error('[DataAccess] queryAccounts failed:', error.message);
            return [];
        }
    }

    /**
     * Reset account to starting balance
     */
    async function resetAccount(loginid) {
        try {
            const sbClient = getSupabaseClient();
            const { id, account } = await getAccount(loginid);

            const reset = {
                ...account,
                balance_cents: STARTING_BALANCE_CENTS[account.type]
            };

            const updated = await sbClient.upsertAccount(reset);

            // Delete all trades for this account
            const client = await sbClient.getClient();
            if (client) {
                const { error } = await client
                    .from('trades')
                    .delete()
                    .eq('account_id', id);
                
                if (error) console.warn('[DataAccess] Error deleting trades:', error.message);
            }

            console.log('[DataAccess] Account reset:', loginid);
            return await getBalance(loginid);
        } catch (error) {
            console.error('[DataAccess] resetAccount failed:', error.message);
            throw error;
        }
    }

    // Export module
    root.NaoSupabaseDataAccess = Object.freeze({
        getAccount,
        getBalance,
        getHistory,
        getTrade,
        createTrade,
        updateTrade,
        updateBalance,
        resetAccount,
        queryAccounts,
        PAPER_REAL_ACCOUNT_IDS,
        DEMO_PREFIXES,
        STARTING_BALANCE_CENTS,
        normalizedId,
        accountTypeFor
    });

})(typeof window !== 'undefined' ? window : global);
