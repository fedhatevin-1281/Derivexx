/**
 * Isolated paper-trading ledger.
 * It never changes live account balances or trade messages. The only UI it
 * creates is a clearly labeled, isolated paper-trading panel.
 * window.NaoPaperTrading exposes the separate paper ledger.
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
    const PAPER_DEMO_PROFILE = 'NAO-PAPER-DEMO';
    const DEMO_PREFIXES = ['VR', 'DEM', 'DOT'];
    const STARTING_BALANCE_CENTS = { real: 50000, demo: 1000000 };
    const WIN_PROBABILITY = 0.8;
    const HISTORY_LIMIT = 100;

    function accountTypeFor(loginid) {
        const id = String(loginid || '').trim().toUpperCase();
        if (PAPER_REAL_ACCOUNT_IDS.has(id)) return 'real';
        if (id === PAPER_DEMO_PROFILE) return 'demo';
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

    function mountPaperPanel() {
        if (!root.document || root.document.getElementById('nao-paper-trading-panel')) return;

        const style = root.document.createElement('style');
        style.id = 'nao-paper-trading-styles';
        style.textContent = `
            #nao-paper-trading-panel {
                position: fixed; right: 16px; bottom: 16px; z-index: 2147483600;
                width: min(370px, calc(100vw - 32px)); max-height: min(82vh, 720px);
                overflow: auto; box-sizing: border-box; padding: 18px;
                color: #18181b; background: #fff; border: 2px solid #b42318;
                border-radius: 12px; box-shadow: 0 8px 32px rgba(0,0,0,.28);
                font: 14px/1.45 system-ui, -apple-system, Segoe UI, sans-serif;
            }
            #nao-paper-trading-panel * { box-sizing: border-box; }
            #nao-paper-trading-panel h2 { margin: 0 0 8px; font-size: 18px; line-height: 1.25; }
            #nao-paper-trading-panel p { margin: 6px 0 12px; }
            #nao-paper-trading-panel .nao-paper-alert {
                padding: 9px 10px; color: #7a160f; background: #fff1f0;
                border: 1px solid #f3aaa4; border-radius: 7px; font-weight: 700;
            }
            #nao-paper-trading-panel label { display: block; margin: 10px 0 4px; font-weight: 650; }
            #nao-paper-trading-panel select,
            #nao-paper-trading-panel input,
            #nao-paper-trading-panel button {
                width: 100%; min-height: 40px; padding: 8px 10px;
                border: 1px solid #a1a1aa; border-radius: 6px; background: #fff;
                color: #18181b; font: inherit;
            }
            #nao-paper-trading-panel button {
                margin-top: 14px; color: #fff; background: #8b1d16;
                border-color: #8b1d16; font-weight: 700; cursor: pointer;
            }
            #nao-paper-trading-panel button:focus-visible,
            #nao-paper-trading-panel input:focus-visible,
            #nao-paper-trading-panel select:focus-visible { outline: 3px solid #f2a29c; outline-offset: 2px; }
            #nao-paper-trading-panel .nao-paper-balance {
                margin: 12px 0; padding: 10px; background: #f4f4f5; border-radius: 7px;
                font-size: 16px; font-weight: 700;
            }
            #nao-paper-trading-panel .nao-paper-result { min-height: 1.5em; font-weight: 700; }
            #nao-paper-trading-panel .nao-paper-note { color: #52525b; font-size: 12px; }
        `;
        root.document.head.appendChild(style);

        const panel = root.document.createElement('aside');
        panel.id = 'nao-paper-trading-panel';
        panel.setAttribute('role', 'region');
        panel.setAttribute('aria-labelledby', 'nao-paper-title');

        const accountOptions = Array.from(PAPER_REAL_ACCOUNT_IDS)
            .map(id => '<option value="' + id + '">Paper real · ' + id + ' · $500 start</option>')
            .join('');

        panel.innerHTML = `
            <h2 id="nao-paper-title">PAPER TRADING — SIMULATED ONLY</h2>
            <p class="nao-paper-alert">NO REAL MONEY. DOES NOT PLACE BROKER ORDERS OR CHANGE YOUR LIVE ACCOUNT BALANCE.</p>
            <p>Outcomes are generated by an 80% per-trade win probability. This is a model, not a prediction of real trading results.</p>
            <label for="nao-paper-account">Paper profile</label>
            <select id="nao-paper-account">
                ${accountOptions}
                <option value="${PAPER_DEMO_PROFILE}">Paper demo · $10,000 start · not linked to a broker ID</option>
            </select>
            <div class="nao-paper-balance" id="nao-paper-balance" aria-live="polite">Loading paper balance…</div>
            <form id="nao-paper-form">
                <label for="nao-paper-stake">Stake (USD)</label>
                <input id="nao-paper-stake" name="stake" type="number" min="0.01" step="0.01" value="1" required>
                <label for="nao-paper-payout">Total payout on a win (USD, including stake)</label>
                <input id="nao-paper-payout" name="payout" type="number" min="0.01" step="0.01" value="1.80" required>
                <button type="submit">Run paper simulation</button>
            </form>
            <p class="nao-paper-result" id="nao-paper-result" role="status" aria-live="polite"></p>
            <p class="nao-paper-note">Balances and results are stored separately in this browser. Live trading controls above remain independent.</p>
        `;
        root.document.body.appendChild(panel);

        const accountPicker = panel.querySelector('#nao-paper-account');
        const balanceDisplay = panel.querySelector('#nao-paper-balance');
        const resultDisplay = panel.querySelector('#nao-paper-result');
        const form = panel.querySelector('#nao-paper-form');

        function refreshBalance() {
            try {
                const balance = getBalance(accountPicker.value);
                balanceDisplay.textContent = 'PAPER BALANCE · ' + new Intl.NumberFormat('en-US', {
                    style: 'currency', currency: 'USD'
                }).format(balance.balance);
            } catch (error) {
                balanceDisplay.textContent = 'Paper balance unavailable.';
                resultDisplay.textContent = error.message;
            }
        }

        accountPicker.addEventListener('change', () => {
            resultDisplay.textContent = '';
            refreshBalance();
        });

        form.addEventListener('submit', event => {
            event.preventDefault();
            try {
                const trade = simulateTrade({
                    loginid: accountPicker.value,
                    stake: panel.querySelector('#nao-paper-stake').value,
                    payout: panel.querySelector('#nao-paper-payout').value
                });
                const amount = new Intl.NumberFormat('en-US', {
                    style: 'currency', currency: 'USD', signDisplay: 'always'
                }).format(trade.netProfit);
                resultDisplay.textContent = 'SIMULATED ' + trade.result.toUpperCase() + ' · ' +
                    amount + ' · balance ' + new Intl.NumberFormat('en-US', {
                        style: 'currency', currency: 'USD'
                    }).format(trade.balanceAfter);
                refreshBalance();
            } catch (error) {
                resultDisplay.textContent = 'Paper trade not run: ' + error.message;
            }
        });

        refreshBalance();
    }

    if (root.document) {
        if (root.document.readyState === 'loading') {
            root.document.addEventListener('DOMContentLoaded', mountPaperPanel, { once: true });
        } else {
            mountPaperPanel();
        }
    }
})(window);
