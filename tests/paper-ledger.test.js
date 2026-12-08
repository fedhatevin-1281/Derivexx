const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const script = fs.readFileSync(path.join(__dirname, '..', 'scripts', 'dashboard.js'), 'utf8');

function loadDashboard() {
    const store = new Map();
    const window = {
        localStorage: {
            getItem: key => (store.has(key) ? store.get(key) : null),
            setItem: (key, value) => store.set(key, String(value)),
            removeItem: key => store.delete(key)
        },
        Math,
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
