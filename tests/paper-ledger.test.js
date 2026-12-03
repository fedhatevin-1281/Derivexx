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

test('the shared DOT demo account uses the ROT paper ledger', () => {
    const paper = loadDashboard();
    assert.equal(paper.getBalance('ROT91181979').balance, 500);
    assert.equal(paper.getBalance('DOT92295116').balance, 500);

    paper.simulateTrade({ loginid: 'DOT92295116', stake: 10, payout: 20 });
    const rot = paper.getBalance('ROT91181979').balance;
    assert.notEqual(rot, 500);
    assert.equal(paper.getBalance('DOT92295116').balance, rot);
});

test('other demo accounts keep their own $10,000 ledger', () => {
    const paper = loadDashboard();
    assert.equal(paper.getBalance('DOT11111111').balance, 10000);
});
