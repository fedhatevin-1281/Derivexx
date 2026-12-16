const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const script = fs.readFileSync(path.join(__dirname, '..', 'scripts', 'dashboard.js'), 'utf8');

function loadDashboard(options = {}) {
    const store = new Map(Object.entries(options.storage || {}));
    const math = Object.create(Math);
    let randomIndex = 0;
    math.random = options.randomValues
        ? () => options.randomValues[randomIndex++]
        : Math.random.bind(Math);
    const window = {
        localStorage: {
            getItem: key => (store.has(key) ? store.get(key) : null),
            setItem: (key, value) => store.set(key, String(value)),
            removeItem: key => store.delete(key)
        },
        Math: math,
        setTimeout,
        clearTimeout,
        setInterval: () => 0,
        addEventListener() {}
    };
    window.window = window;
    vm.runInNewContext(script, window);
    return window.NaoPaperTrading;
}

test('real paper accounts start at $30 and demo accounts start at $10,000', () => {
    const paper = loadDashboard();
    assert.equal(paper.getBalance('ROT91181979').balance, 30);
    assert.equal(paper.getBalance('DOT92295116').balance, 10000);

    paper.simulateTrade({ loginid: 'ROT91181979', stake: 10, payout: 20 });
    assert.notEqual(paper.getBalance('ROT91181979').balance, 30);
    assert.equal(paper.getBalance('DOT92295116').balance, 10000);
});

test('demo accounts start with $10,000 and reset to $10,000', () => {
    const paper = loadDashboard();
    assert.equal(paper.getBalance('DOT11111111').balance, 10000);
    paper.simulateTrade({ loginid: 'DOT11111111', stake: 10, payout: 20 });
    assert.equal(paper.resetAccount('DOT11111111').balance, 10000);
});

test('paper win rate reflects settled outcomes and stays account-specific', () => {
    const paper = loadDashboard({ randomValues: [0.2, 0.1, 0.9, 0.1, 0.3, 0.1] });
    paper.simulateTrade({ loginid: 'ROT91181979', stake: 1, payout: 2 });
    paper.simulateTrade({ loginid: 'ROT91181979', stake: 1, payout: 2 });
    paper.simulateTrade({ loginid: 'DOT92295116', stake: 1, payout: 2 });

    assert.deepEqual(
        JSON.parse(JSON.stringify(paper.getStats('ROT91181979'))),
        { trades: 2, won: 1, lost: 1, winRate: 50 }
    );
    assert.deepEqual(
        JSON.parse(JSON.stringify(paper.getStats('DOT92295116'))),
        { trades: 1, won: 1, lost: 0, winRate: 100 }
    );
});

test('paper win rate ignores unsettled trades and is unavailable before the first result', () => {
    const storage = {
        nao_paper_trading_v1: JSON.stringify({
            accounts: {
                ROT91181979: {
                    type: 'real',
                    currency: 'USD',
                    balanceCents: 3000,
                    trades: [
                        { id: 'win', status: 'closed', result: 'win' },
                        { id: 'loss', status: 'closed', result: 'loss' },
                        { id: 'open', status: 'open', modelResult: 'win' }
                    ]
                },
                DOT92295116: {
                    type: 'demo',
                    currency: 'USD',
                    balanceCents: 1000000,
                    trades: [{ id: 'open-only', status: 'open', modelResult: 'loss' }]
                }
            }
        })
    };
    const paper = loadDashboard({ storage });

    assert.deepEqual(
        JSON.parse(JSON.stringify(paper.getStats('ROT91181979'))),
        { trades: 2, won: 1, lost: 1, winRate: 50 }
    );
    assert.deepEqual(
        JSON.parse(JSON.stringify(paper.getStats('DOT92295116'))),
        { trades: 0, won: 0, lost: 0, winRate: null }
    );
});
