const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const read = name => fs.readFileSync(path.join(__dirname, '..', 'scripts', name), 'utf8');

function loadPage({ localState, remote, failReads = false }) {
    const store = new Map(Object.entries({ active_loginid: 'ROT91181979' }));
    if (localState) store.set('nao_paper_trading_v1', JSON.stringify(localState));
    const calls = { upsert: [], insertTrade: [], history: [] };
    const listeners = {};
    const quiet = { log() {}, warn() {}, error() {} };

    const context = {
        console: quiet,
        Math,
        Date,
        Promise,
        JSON,
        setTimeout,
        clearTimeout,
        setInterval: () => 0,
        localStorage: {
            getItem: key => (store.has(key) ? store.get(key) : null),
            setItem: (key, value) => store.set(key, String(value)),
            removeItem: key => store.delete(key)
        },
        addEventListener: (type, handler) => { (listeners[type] = listeners[type] || []).push(handler); },
        NaoSupabaseClient: {
            queryAccounts: async filter => {
                if (failReads) throw new Error('network down');
                return remote.accounts.filter(a => !filter || !filter.loginid || a.loginid === filter.loginid);
            },
            queryTrades: async filter => {
                if (failReads) throw new Error('network down');
                return remote.trades.filter(t => !filter.loginid || t.loginid === filter.loginid);
            },
            upsertAccount: async data => { calls.upsert.push(data); return { id: 'acc-1', ...data }; },
            insertTrade: async data => { calls.insertTrade.push(data); return data; },
            insertBalanceHistory: async () => ({}),
            updateTrade: async () => ({})
        }
    };
    context.window = context;
    vm.createContext(context);
    ['dashboard.js', 'supabase-data-access.js', 'supabase-sync-hook.js'].forEach(name => {
        vm.runInContext(read(name), context);
    });
    return { window: context, store, calls, listeners };
}

const remote = () => ({
    accounts: [{ id: 'acc-1', loginid: 'ROT91181979', type: 'real', balance_cents: 61234, updated_at: '2026-12-04T10:00:00Z' }],
    trades: [{
        trade_id: 't1', loginid: 'ROT91181979', status: 'closed', result: 'win', stake: 1, payout: 2,
        net_profit: 1, balance_before: 611.34, balance_after: 612.34, created_at: '2026-12-04T09:59:00Z'
    }]
});

test('a fresh browser loads the saved balance instead of the default', async () => {
    const { window, calls } = loadPage({ remote: remote() });
    await window.NaoPaperRestoreReady;
    assert.equal(window.NaoPaperTrading.getBalance('ROT91181979').balance, 612.34);
    assert.equal(window.NaoPaperTrading.getHistory('ROT91181979').length, 1);
    assert.equal(calls.upsert.length, 0);
});

test('a ledger from before update times keeps its newer trades over an older database row', async () => {
    const localState = {
        accounts: {
            ROT91181979: {
                type: 'real', currency: 'USD', balanceCents: 70000,
                trades: [{ id: 'local-1', status: 'closed', result: 'win', timestamp: '2026-12-04T11:00:00Z', settledAt: '2026-12-04T11:00:05Z' }]
            }
        }
    };
    const { window } = loadPage({ localState, remote: remote() });
    await window.NaoPaperRestoreReady;
    assert.equal(window.NaoPaperTrading.getBalance('ROT91181979').balance, 700);
});

test('nothing is pushed to the database while the saved data cannot be loaded', async () => {
    const { window, calls } = loadPage({ remote: remote(), failReads: true });
    await window.NaoPaperRestoreReady;
    window.NaoPaperTrading.getBalance('ROT91181979');
    await window.NaoSupabaseSync.syncAllTradesToSupabase();
    assert.equal(calls.upsert.length, 0);
    assert.equal(calls.insertTrade.length, 0);
    assert.equal(window.NaoPaperTrading.getBalance('ROT91181979').balance, 500);
});

test('the restored balance is not reset and later trades build on it', async () => {
    const { window } = loadPage({ remote: remote() });
    await window.NaoPaperRestoreReady;
    window.NaoPaperTrading.simulateTrade({ loginid: 'ROT91181979', stake: 10, payout: 20 });
    const balance = window.NaoPaperTrading.getBalance('ROT91181979').balance;
    assert.ok(balance === 602.34 || balance === 622.34);
});

test('the old shared DOT demo row is not merged over the ROT ledger', async () => {
    const data = remote();
    data.accounts.push({ id: 'acc-2', loginid: 'DOT92295116', type: 'demo', balance_cents: 1045050, updated_at: '2026-12-05T10:00:00Z' });
    const { window } = loadPage({ remote: data });
    await window.NaoPaperRestoreReady;
    assert.equal(window.NaoPaperTrading.getBalance('ROT91181979').balance, 612.34);
});

test('a tab reloads the ledger when another tab saves newer trades', async () => {
    const { window, store, listeners } = loadPage({ remote: remote() });
    await window.NaoPaperRestoreReady;
    const newer = JSON.parse(store.get('nao_paper_trading_v1'));
    newer.accounts.ROT91181979.balanceCents = 90000;
    store.set('nao_paper_trading_v1', JSON.stringify(newer));
    listeners.storage.forEach(handler => handler({ key: 'nao_paper_trading_v1' }));
    assert.equal(window.NaoPaperTrading.getBalance('ROT91181979').balance, 900);
});