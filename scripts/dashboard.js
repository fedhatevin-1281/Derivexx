/**
 * Isolated paper-trading ledger.
 * This module never changes live account balances, trade messages, or UI text.
 * Use window.NaoPaperTrading to read and simulate paper trades.
 */
(function (root) {
    'use strict';

    const STORAGE_KEY = 'nao_paper_trading_v1';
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
    const WIN_PROBABILITY = 0.8;
    const HISTORY_LIMIT = 100;

    function accountTypeFor(loginid) {
        const id = String(loginid || '').trim().toUpperCase();
        if (PAPER_REAL_ACCOUNT_IDS.has(id)) return 'real';
        if (DEMO_PREFIXES.some(prefix => id.startsWith(prefix))) return 'demo';
        throw new Error('This account is not configured for paper trading.');
    }

    function readState() {
        try {
            const saved = JSON.parse(root.localStorage.getItem(STORAGE_KEY) || '{}');
            return saved && typeof saved === 'object' && !Array.isArray(saved) ? saved : {};
        } catch (error) {
            return {};
        }
    }

    let state = readState();

    function saveState() {
        root.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    }

    function getAccount(loginid) {
        const id = String(loginid || '').trim().toUpperCase();
        if (!id) throw new Error('Provide an account ID for paper trading.');
        const type = accountTypeFor(id);
        let account = state.accounts && state.accounts[id];

        if (!account || account.type !== type || !Number.isSafeInteger(account.balanceCents)) {
            account = {
                type,
                currency: 'USD',
                balanceCents: STARTING_BALANCE_CENTS[type],
                trades: []
            };
            state.accounts = state.accounts || {};
            state.accounts[id] = account;
            saveState();
        }

        return { id, account };
    }

    function dollars(cents) {
        return Number((cents / 100).toFixed(2));
    }

    function toCents(value, name) {
        const amount = Number(value);
        if (!Number.isFinite(amount) || amount <= 0) {
            throw new Error(name + ' must be a positive USD amount.');
        }
        const cents = Math.round(amount * 100);
        if (!Number.isSafeInteger(cents) || cents <= 0) {
            throw new Error(name + ' is outside the supported range.');
        }
        return cents;
    }

    function getBalance(loginid) {
        const { id, account } = getAccount(loginid);
        return {
            mode: 'paper',
            loginid: id,
            accountType: account.type,
            currency: account.currency,
            balance: dollars(account.balanceCents)
        };
    }

    function simulateTrade(options) {
        if (!options || typeof options !== 'object') {
            throw new Error('Provide a paper-trade configuration.');
        }
        const { id, account } = getAccount(options.loginid);
        const stakeCents = toCents(options.stake, 'Stake');
        const payoutCents = toCents(options.payout, 'Payout');

        if (payoutCents < stakeCents) {
            throw new Error('Payout must be at least the stake (gross return on a win).');
        }
        if (stakeCents > account.balanceCents) {
            throw new Error('The paper account does not have enough balance for this stake.');
        }

        const won = root.Math.random() < WIN_PROBABILITY;
        const beforeCents = account.balanceCents;
        account.balanceCents = beforeCents - stakeCents + (won ? payoutCents : 0);
        const netProfitCents = account.balanceCents - beforeCents;
        const trade = {
            id: 'paper-' + Date.now().toString(36) + '-' + root.Math.random().toString(36).slice(2, 8),
            loginid: id,
            result: won ? 'win' : 'loss',
            stake: dollars(stakeCents),
            payout: won ? dollars(payoutCents) : 0,
            netProfit: dollars(netProfitCents),
            balanceBefore: dollars(beforeCents),
            balanceAfter: dollars(account.balanceCents),
            currency: account.currency,
            simulated: true,
            timestamp: new Date().toISOString()
        };

        account.trades.push(trade);
        if (account.trades.length > HISTORY_LIMIT) {
            account.trades.splice(0, account.trades.length - HISTORY_LIMIT);
        }
        saveState();

        return { ...trade, mode: 'paper', winProbability: WIN_PROBABILITY };
    }

    function getHistory(loginid) {
        const { account } = getAccount(loginid);
        return account.trades.map(trade => ({ ...trade }));
    }

    function resetAccount(loginid) {
        const id = String(loginid || '').trim().toUpperCase();
        const type = accountTypeFor(id);
        state.accounts = state.accounts || {};
        state.accounts[id] = {
            type,
            currency: 'USD',
            balanceCents: STARTING_BALANCE_CENTS[type],
            trades: []
        };
        saveState();
        return getBalance(id);
    }

    root.NaoPaperTrading = Object.freeze({
        mode: 'paper',
        winProbability: WIN_PROBABILITY,
        getBalance,
        simulateTrade,
        getHistory,
        resetAccount
    });
})(window);
