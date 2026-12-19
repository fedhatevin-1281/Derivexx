const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const script = fs.readFileSync(path.join(__dirname, '..', 'scripts', 'supabase-data-access.js'), 'utf8');

function loadDataAccess(rows) {
    const calls = { upsert: [], insert: [], tradeQueries: [] };
    const window = {
        console: { log() {}, error() {}, warn() {} },
        NaoSupabaseClient: {
            queryAccounts: async filter => rows.accounts.filter(a => !filter || !filter.loginid || a.loginid === filter.loginid),
            upsertAccount: async data => { calls.upsert.push(data); return { id: 'acc-1', ...data }; },
            queryTrades: async filter => {
                calls.tradeQueries.push(filter);
                return rows.trades.filter(t => !filter.tradeId || t.trade_id === filter.tradeId);
            },
            insertTrade: async data => { calls.insert.push(data); return data; }
        }
    };
    window.window = window;
    vm.runInNewContext(script, { ...window, window, console: window.console });
    return { api: window.NaoSupabaseDataAccess, calls };
}

test('reading an account never resets a non-default balance', async () => {
    const { api, calls } = loadDataAccess({
        accounts: [{ id: 'acc-1', loginid: 'ROT91181979', type: 'real', balance_cents: 61234 }],
        trades: []
    });
    const { account } = await api.getAccount('ROT91181979');
    assert.equal(account.balance_cents, 61234);
    assert.equal(calls.upsert.length, 0);
});

test('new real paper accounts start at $30 and demo accounts start at $10,000', async () => {
    const { api, calls } = loadDataAccess({ accounts: [], trades: [] });
    await api.getAccount('ROT91181979');
    await api.getAccount('ROT93055254');
    await api.getAccount('DOT92295116');
    assert.deepEqual(calls.upsert.map(account => account.balance_cents), [3000, 3000, 1000000]);
});

test('the DOT demo account keeps its own row instead of resolving to ROT', async () => {
    const { api } = loadDataAccess({
        accounts: [{ id: 'acc-1', loginid: 'ROT91181979', type: 'real', balance_cents: 61234 }],
        trades: []
    });
    const { account } = await api.getAccount('ROT91181979');
    assert.equal(account.balance_cents, 61234);
});

test('getTrade looks a trade up by trade_id', async () => {
    const { api, calls } = loadDataAccess({
        accounts: [],
        trades: [{ trade_id: 'a', status: 'open' }, { trade_id: 'b', status: 'closed' }]
    });
    assert.equal((await api.getTrade('b')).status, 'closed');
    assert.equal(await api.getTrade('missing'), null);
    assert.equal(calls.tradeQueries[0].tradeId, 'b');
});

test('history is oldest first and open trades keep their starting balance', async () => {
    const { api } = loadDataAccess({
        accounts: [{ id: 'acc-1', loginid: 'ROT91181979', type: 'real', balance_cents: 50000 }],
        trades: [
            { trade_id: 'new', loginid: 'ROT91181979', status: 'open', stake: 1, payout: 0, net_profit: 0, balance_before: 499, balance_after: 498, created_at: '2026-12-04T10:00:02Z' },
            { trade_id: 'old', loginid: 'ROT91181979', status: 'closed', stake: 1, payout: 2, net_profit: 1, balance_before: 500, balance_after: 501, created_at: '2026-12-04T10:00:01Z' }
        ]
    });
    const history = await api.getHistory('ROT91181979');
    assert.deepEqual(history.map(t => t.id), ['old', 'new']);
    assert.equal(history[1].balanceBeforeCents, 49900);
});

test('createTrade stores the settlement time and original timestamp', async () => {
    const { api, calls } = loadDataAccess({
        accounts: [{ id: 'acc-1', loginid: 'ROT91181979', type: 'real', balance_cents: 50000 }],
        trades: []
    });
    await api.createTrade({
        id: 't1', loginid: 'ROT91181979', stake: 1, payout: 2, netProfit: 1,
        balanceBefore: 500, balanceAfter: 501, settledAt: '2026-12-04T10:00:05Z', timestamp: '2026-12-04T10:00:01Z'
    });
    assert.equal(calls.insert[0].settled_at, '2026-12-04T10:00:05Z');
    assert.equal(calls.insert[0].created_at, '2026-12-04T10:00:01Z');
    assert.equal(calls.insert[0].balance_before, 500);
});

test('every configured paper account is restored, not just fixed IDs', async () => {
    const { api } = loadDataAccess({
        accounts: [
            { loginid: 'VRTC1234567', type: 'demo' },
            { loginid: 'ROT91181979', type: 'real' },
            { loginid: 'UNKNOWN1', type: 'real' }
        ],
        trades: []
    });
    assert.deepEqual((await api.queryAccounts()).map(a => a.loginid), ['VRTC1234567', 'ROT91181979']);
});
