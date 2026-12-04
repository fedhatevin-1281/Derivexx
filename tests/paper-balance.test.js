const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const bundle = fs.readFileSync(path.join(__dirname, '..', 'static', 'js', 'index.8211b674.js'), 'utf8');
const match = bundle.match(/"setAllAccountsBalance",(e=>\{.*?this\.all_accounts_balance=e\})\)/);

function setAllAccountsBalance(balances, paperLayer) {
    const store = { account_list: [], all_accounts_balance: null };
    const context = {
        y: {
            z6: [{ loginid: 'ROT91181979', demoAccountId: 'DOT92295116', subtract: 8000 }],
            eL: value => Math.max(0, Number(value))
        },
        f: { qv: () => 0 },
        window: paperLayer ? { NaoPaperTrading: paperLayer } : {}
    };
    vm.runInNewContext(`(function () { return ${match[1]}; })`, context).call(store)(balances);
    return store.all_accounts_balance.accounts;
}

const paperLayer = {
    isPaperAccount: id => id === 'ROT91181979' || id.startsWith('DOT'),
    getBalance: id => ({ balance: id === 'ROT91181979' ? 500 : 10000 })
};

test('the bundle patch is found', () => {
    assert.ok(match);
});

test('paper ROT balance is not derived from the paper demo balance', () => {
    const accounts = setAllAccountsBalance({
        accounts: {
            DOT92295116: { loginid: 'DOT92295116', balance: 10000 },
            ROT91181979: { loginid: 'ROT91181979', balance: 500 }
        }
    }, paperLayer);
    assert.equal(accounts.ROT91181979.balance, 500);
    assert.equal(accounts.DOT92295116.balance, 10000);
});

test('without the paper layer the demo-based ROT balance is unchanged', () => {
    const accounts = setAllAccountsBalance({
        accounts: { DOT92295116: { loginid: 'DOT92295116', balance: 10000 } }
    });
    assert.equal(accounts.ROT91181979.balance, 2000);
});

test('the bundle no longer ties ROT91181979 to the DOT demo account', () => {
    assert.ok(!bundle.includes('demoAccountId:\"DOT92295116\"'));
    assert.ok(bundle.includes('s=[],o=\"ROT91181979\";'));
});
