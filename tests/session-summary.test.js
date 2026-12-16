const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const script = fs.readFileSync(
    path.join(__dirname, '..', 'static', 'js', 'session-summary.js'),
    'utf8'
);

class FakeElement {
    constructor(document) {
        this.document = document;
        this.textContent = '';
        this.id = '';
        this.className = '';
        this.listeners = {};
        this.childrenBySelector = new Map();
        this.statValues = [];
    }

    get textContent() {
        return this._textContent;
    }

    set textContent(value) {
        this._textContent = String(value);
    }

    get innerText() {
        return this.textContent;
    }

    set innerHTML(value) {
        this.markup = value;
        this.childrenBySelector.set('.session-summary-profit', new FakeElement(this.document));
        this.childrenBySelector.set('.session-summary-continue', new FakeElement(this.document));
        this.statValues = Array.from({ length: 4 }, () => new FakeElement(this.document));
    }

    querySelector(selector) {
        return this.childrenBySelector.get(selector) || null;
    }

    querySelectorAll(selector) {
        return selector === '.session-summary-stat-value' ? this.statValues : [];
    }

    setAttribute() {}

    addEventListener(type, listener) {
        this.listeners[type] = listener;
    }

    closest(selector) {
        return selector === '#db-animation__run-button' && this.id === 'db-animation__run-button'
            ? this
            : null;
    }

    focus() {}

    remove() {
        this.document.body.children = this.document.body.children.filter((child) => child !== this);
    }
}

function loadSummary(options = {}) {
    const timers = [];
    const document = {
        readyState: options.readyState || 'loading',
        activeElement: null,
        listeners: {},
        body: {
            children: [],
            appendChild(element) {
                this.children.push(element);
            }
        },
        addEventListener(type, listener) {
            this.listeners[type] = this.listeners[type] || [];
            this.listeners[type].push(listener);
        },
        contains(element) {
            return this.body.children.includes(element);
        },
        createElement() {
            return new FakeElement(this);
        },
        querySelector(selector) {
            if (!selector.startsWith('#')) return null;
            return this.body.children.find((element) => element.id === selector.slice(1)) || null;
        },
        querySelectorAll() { return []; }
    };
    const window = {
        location: { search: '' },
        addEventListener() {}
    };
    if (options.paperTrading) window.NaoPaperTrading = options.paperTrading;
    vm.runInNewContext(script, {
        document,
        window,
        URLSearchParams,
        console,
        setTimeout(callback) { timers.push(callback); }
    });
    return {
        api: window.NaoTradersSessionSummary,
        document,
        runTimers() {
            while (timers.length) timers.shift()();
        }
    };
}

test('calculates session-only trade, outcome, and profit deltas', () => {
    const { api } = loadSummary();
    const result = api.calculateDelta(
        { trades: 12, won: 8, lost: 4, profit: 50, currency: 'USD' },
        { trades: 18, won: 12, lost: 6, profit: 83.32, currency: 'USD' }
    );

    assert.deepEqual(JSON.parse(JSON.stringify(result)), {
        profit: '+33.32 USD',
        trades: 6,
        won: 4,
        lost: 2,
        winRate: '67%'
    });
});

test('rejects inconsistent dashboard counters instead of showing misleading totals', () => {
    const { api } = loadSummary();

    assert.throws(
        () => api.calculateDelta(
            { trades: 0, won: 0, lost: 0, profit: 0, currency: 'USD' },
            { trades: 2, won: 1, lost: 0, profit: 5, currency: 'USD' }
        ),
        /incomplete or inconsistent/
    );
});

test('renders supplied session values and closes the compact summary', () => {
    const { api, document } = loadSummary();
    const result = api.calculateDelta(
        { trades: 0, won: 0, lost: 0, profit: 0, currency: 'EUR' },
        { trades: 4, won: 3, lost: 1, profit: -3.5, currency: 'EUR' }
    );

    assert.equal(api.show(result), true);
    const overlay = document.body.children[0];
    assert.equal(overlay.querySelector('.session-summary-profit').textContent, '-3.50 EUR');
    assert.deepEqual(
        overlay.querySelectorAll('.session-summary-stat-value').map((item) => item.textContent),
        ['4', '3', '1', '75%']
    );

    api.close();
    assert.equal(document.body.children.length, 0);
});

test('shipped bot lifecycle captures hidden statistics and waits for engine stop', async () => {
    const { api, document, runTimers } = loadSummary();
    const bundle = fs.readFileSync(path.join(__dirname, '..', 'static', 'js', 'index.8211b674.js'), 'utf8');
    const start = bundle.match(/window\.NaoTradersSessionSummary&&"function"==typeof window\.NaoTradersSessionSummary\.start&&window\.NaoTradersSessionSummary\.start\(\(\)=>\(\{statistics:this\.root_store\.transactions\.statistics,currency:this\.core\.client\.currency\}\)\)/);
    const stop = bundle.match(/async stopBot\(\)\{(.*?)\}async terminateBot\(\)/s);
    assert.ok(start);
    assert.ok(stop);

    const stats = { number_of_runs: 12, won_contracts: 8, lost_contracts: 4, total_profit: 50 };
    const panel = {
        root_store: { transactions: { statistics: stats } },
        core: { client: { currency: 'USD' } }
    };
    const window = { NaoTradersSessionSummary: api };
    vm.runInNewContext(`(function(){${start[0]}})`, { window }).call(panel);

    Object.assign(stats, { number_of_runs: 18, won_contracts: 12, lost_contracts: 6, total_profit: 83.32 });
    let finishEngineStop;
    const engine = {
        interpreter: { stop: () => new Promise((resolve) => { finishEngineStop = resolve; }) },
        symbol: 'test'
    };
    const stopped = vm.runInNewContext(`(async function(){${stop[1]}})`, {
        window,
        c: { R: { is_stopping: false, setIsRunning() {} } },
        eF: () => ({ bot: { tradeEngine: { async watchTicks() {} } } }),
        eX: { iH() {} }
    }).call(engine);
    runTimers();
    assert.equal(document.body.children.length, 0);

    finishEngineStop();
    await stopped;
    runTimers();
    const overlay = document.body.children[0];
    assert.ok(overlay);
    assert.equal(overlay.querySelector('.session-summary-profit').textContent, '+33.32 USD');
    assert.deepEqual(overlay.querySelectorAll('.session-summary-stat-value').map((item) => item.textContent),
        ['6', '4', '2', '67%']);
});

test('paper bot sessions use the same session summary UI', () => {
    let endedToken = null;
    const paperTrading = {
        activePaperAccountId: () => 'ROT91181979',
        beginPaperSession: loginid => {
            assert.equal(loginid, 'ROT91181979');
            return 'paper-session-1';
        },
        endPaperSession: token => {
            endedToken = token;
            return { trades: 3, won: 2, lost: 1, profit: 4.25, currency: 'USD' };
        }
    };
    const { api, document, runTimers } = loadSummary({ paperTrading });
    api.start(() => {
        throw new Error('Paper sessions should use paper trade results.');
    });
    api.finish();
    assert.equal(document.body.children.length, 0);
    runTimers();

    const overlay = document.body.children[0];
    assert.equal(endedToken, 'paper-session-1');
    assert.equal(overlay.querySelector('.session-summary-profit').textContent, '+4.25 USD');
    assert.deepEqual(
        overlay.querySelectorAll('.session-summary-stat-value').map((item) => item.textContent),
        ['3', '2', '1', '67%']
    );
});

test('a later session is not overwritten by an earlier scheduled summary', () => {
    const { api, document, runTimers } = loadSummary();
    const stats = { number_of_runs: 0, won_contracts: 0, lost_contracts: 0, total_profit: 0 };
    const readState = () => ({ statistics: stats, currency: 'USD' });
    api.start(readState);
    api.finish();
    api.start(readState);
    runTimers();
    assert.equal(document.body.children.length, 0);
    api.finish();
    api.finish();
    runTimers();
    assert.equal(document.body.children.length, 1);
});

test('only the Magic Recovery stop alert is bypassed during an active session', () => {
    const { api, document, runTimers } = loadSummary();
    const bundle = fs.readFileSync(path.join(__dirname, '..', 'static', 'js', 'index.8211b674.js'), 'utf8');
    const bridge = bundle.match(/alert:function\(\)\{for\(var e=arguments\.length,t=Array\(e\),i=0;i<e;i\+\+\)t\[i\]=arguments\[i\];return [^}]+\}/);
    assert.ok(bridge);

    const shown = [];
    const window = { NaoTradersSessionSummary: api };
    const bot = vm.runInNewContext(`({${bridge[0]}})`, {
        window,
        alert: (...args) => { shown.push(args); return 'shown'; }
    });
    const message = 'Target reached (TP or SL). Bot stopped!';
    assert.equal(bot.alert(message), 'shown');

    const stats = { number_of_runs: 0, won_contracts: 0, lost_contracts: 0, total_profit: 0 };
    api.start(() => ({ statistics: stats, currency: 'USD' }));
    assert.equal(bot.alert(message), undefined);
    assert.equal(bot.alert('Target reached (TP or SL). Bot stopped! Other warning'), 'shown');
    assert.equal(bot.alert('A different bot notification', 1), 'shown');
    assert.deepEqual(shown, [
        [message],
        ['Target reached (TP or SL). Bot stopped! Other warning'],
        ['A different bot notification', 1]
    ]);

    api.finish();
    runTimers();
    assert.equal(document.body.children.length, 1);
    assert.equal(bot.alert(message), 'shown');

    delete window.NaoTradersSessionSummary;
    assert.equal(bot.alert(message), 'shown');
});
