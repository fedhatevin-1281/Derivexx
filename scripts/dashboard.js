/**
 * Paper-only accounts for the listed profiles and Deriv virtual accounts.
 * Balances and results live in a separate local paper ledger. Matching live
 * buy requests are stopped before they reach the Deriv WebSocket.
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
    const socketStates = new WeakMap();
    const messageListenerWrappers = new WeakMap();
    const proposals = new Map();
    let lastAuthenticatedLoginId = '';
    const lastPaperMessages = new Map();

    function normalizedId(loginid) {
        return String(loginid || '').trim().toUpperCase();
    }

    function accountTypeFor(loginid) {
        const id = normalizedId(loginid);
        if (PAPER_REAL_ACCOUNT_IDS.has(id)) return 'real';
        if (DEMO_PREFIXES.some(prefix => id.startsWith(prefix))) return 'demo';
        return null;
    }

    function isPaperAccount(loginid) {
        return accountTypeFor(loginid) !== null;
    }

    function activeLoginId() {
        try {
            return normalizedId(root.localStorage.getItem('active_loginid')) || lastAuthenticatedLoginId;
        } catch (error) {
            return lastAuthenticatedLoginId;
        }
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
        const id = normalizedId(loginid);
        const type = accountTypeFor(id);
        if (!id || !type) throw new Error('This account is not configured for paper trading.');

        let account = state.accounts && state.accounts[id];
        if (!account || account.type !== type || !Number.isSafeInteger(account.balanceCents)) {
            account = {
                type,
                currency: 'USD',
                balanceCents: STARTING_BALANCE_CENTS[type],
                trades: []
            };
            state.accounts = state.accounts && typeof state.accounts === 'object' ? state.accounts : {};
            state.accounts[id] = account;
            saveState();
        }
        if (!Array.isArray(account.trades)) account.trades = [];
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
            currency: 'USD',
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
        const trade = {
            id: 'paper-' + Date.now().toString(36) + '-' + root.Math.random().toString(36).slice(2, 8),
            loginid: id,
            result: won ? 'win' : 'loss',
            stake: dollars(stakeCents),
            payout: won ? dollars(payoutCents) : 0,
            netProfit: dollars(account.balanceCents - beforeCents),
            balanceBefore: dollars(beforeCents),
            balanceAfter: dollars(account.balanceCents),
            currency: 'USD',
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
        const id = normalizedId(loginid);
        const type = accountTypeFor(id);
        if (!type) throw new Error('This account is not configured for paper trading.');
        state.accounts = state.accounts && typeof state.accounts === 'object' ? state.accounts : {};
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

    function formatUSD(value) {
        return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(value);
    }

    function renderAccountNotice() {
        if (!root.document || !root.document.body) return;
        const id = activeLoginId();
        const type = accountTypeFor(id);
        let notice = root.document.getElementById('nao-paper-account-notice');

        if (!type) {
            if (notice) notice.remove();
            return;
        }

        const balance = getBalance(id).balance;
        if (!notice) {
            notice = root.document.createElement('section');
            notice.id = 'nao-paper-account-notice';
            notice.setAttribute('role', 'status');
            notice.setAttribute('aria-live', 'polite');
        }
        if (!notice.dataset.naoPaperInitialized) {
            const heading = root.document.createElement('strong');
            const details = root.document.createElement('span');
            const result = root.document.createElement('span');
            result.className = 'nao-paper-last-result';
            notice.replaceChildren(heading, details, result);
            notice.dataset.naoPaperInitialized = 'true';
        }
        const [heading, details, result] = notice.children;
        if (heading.textContent !== 'PAPER ACCOUNT · SIMULATED ONLY') {
            heading.textContent = 'PAPER ACCOUNT · SIMULATED ONLY';
        }
        const detailText = formatUSD(balance) + ' paper balance · 80% simulated win probability. ' +
            'This is not money held with Deriv. New live buy requests are blocked; no broker order is placed.';
        if (details.textContent !== detailText) details.textContent = detailText;
        const resultText = lastPaperMessages.get(id) || '';
        if (result.textContent !== resultText) result.textContent = resultText;

        const header = root.document.querySelector('header, [data-testid="dt_header"], .app-header');
        if (header && header.parentNode) {
            if (notice.parentNode !== header.parentNode || notice.previousElementSibling !== header) {
                header.insertAdjacentElement('afterend', notice);
            }
        } else {
            const accountInfo = root.document.querySelector('.acc-info');
            if (accountInfo && accountInfo.parentNode && notice.parentNode !== accountInfo.parentNode) {
                accountInfo.insertAdjacentElement('afterend', notice);
            } else if (!notice.isConnected) {
                const appRoot = root.document.getElementById('root');
                if (appRoot && appRoot.parentNode) appRoot.parentNode.insertBefore(notice, appRoot);
            }
        }

    }

    function installPaperNoticeStyles() {
        if (!root.document || root.document.getElementById('nao-paper-account-styles')) return;
        const style = root.document.createElement('style');
        style.id = 'nao-paper-account-styles';
        style.textContent = `
            #nao-paper-account-notice {
                display: flex; flex-wrap: wrap; gap: 4px 8px; align-items: baseline;
                width: 100%; box-sizing: border-box; padding: 9px 16px;
                color: #65140f; background: #fff0ee; border-block: 1px solid #db5146;
                font: 14px/1.4 system-ui, -apple-system, Segoe UI, sans-serif;
            }
            #nao-paper-account-notice strong { font-weight: 800; letter-spacing: .02em; }
            #nao-paper-account-notice .nao-paper-last-result { font-weight: 700; }
        `;
        root.document.head.appendChild(style);
    }

    function showBlockedBuyMessage(loginid, message) {
        lastPaperMessages.set(normalizedId(loginid), message);
        renderAccountNotice();
    }

    function quoteForBuy(request, loginid) {
        const proposalId = String(request.buy || '');
        const direct = proposals.get(proposalId);
        if (direct && direct.accountId === normalizedId(loginid)) return direct;

        const parameters = request.parameters || {};
        const contractType = parameters.contract_type || request.contract_type;
        const symbol = parameters.underlying_symbol || parameters.symbol;
        const currency = parameters.currency;
        const now = Date.now();
        const hasQuoteKey = !!(contractType || symbol || currency);
        const requestPrice = Number(request.price);
        const candidates = Array.from(proposals.values()).filter(quote =>
            hasQuoteKey &&
            now - quote.timestamp < 30000 &&
            quote.accountId === normalizedId(loginid) &&
            (!contractType || !quote.contractType || quote.contractType === contractType) &&
            (!symbol || !quote.symbol || quote.symbol === symbol) &&
            (!currency || !quote.currency || quote.currency === currency) &&
            (!Number.isFinite(requestPrice) || !Number.isFinite(quote.askPrice) || Math.abs(requestPrice - quote.askPrice) < 0.02)
        );
        return candidates.length ? candidates[candidates.length - 1] : null;
    }

    function transformIncomingMessage(socket, originalData) {
        if (typeof originalData !== 'string') return originalData;
        let message;
        try {
            message = JSON.parse(originalData);
        } catch (error) {
            return originalData;
        }

        let socketState = socketStates.get(socket);
        if (!socketState) {
            socketState = { loginid: '', balanceSubscriptionId: '' };
            socketStates.set(socket, socketState);
        }
        let changed = false;

        if (message.msg_type === 'authorize' && message.authorize && message.authorize.loginid) {
            socketState.loginid = normalizedId(message.authorize.loginid);
            lastAuthenticatedLoginId = socketState.loginid;
            if (isPaperAccount(socketState.loginid)) {
                message.authorize.balance = getBalance(socketState.loginid).balance;
                if (Array.isArray(message.authorize.account_list)) {
                    message.authorize.account_list.forEach(account => {
                        const id = normalizedId(account && account.loginid);
                        if (isPaperAccount(id)) {
                            const balance = getBalance(id);
                            account.balance = balance.balance;
                            account.currency = 'USD';
                        }
                    });
                }
                changed = true;
            }
            renderAccountNotice();
        }

        if (message.msg_type === 'balance' && message.balance && typeof message.balance === 'object') {
            const id = normalizedId(message.balance.loginid) || socketState.loginid || activeLoginId();
            if (isPaperAccount(id)) {
                const balance = getBalance(id);
                message.balance.balance = balance.balance;
                message.balance.currency = 'USD';
                if (message.balance.accounts && typeof message.balance.accounts === 'object') {
                    Object.keys(message.balance.accounts).forEach(key => {
                        const account = message.balance.accounts[key];
                        const accountId = normalizedId((account && account.loginid) || key);
                        if (isPaperAccount(accountId) && account && typeof account === 'object') {
                            account.balance = getBalance(accountId).balance;
                            account.currency = 'USD';
                        }
                    });
                }
                changed = true;
                renderAccountNotice();
            }
            if (message.subscription && message.subscription.id) {
                socketState.balanceSubscriptionId = message.subscription.id;
            }
        }

        if (message.accounts && typeof message.accounts === 'object') {
            Object.keys(message.accounts).forEach(key => {
                const account = message.accounts[key];
                const id = normalizedId((account && account.loginid) || key);
                if (isPaperAccount(id) && account && typeof account === 'object') {
                    account.balance = getBalance(id).balance;
                    account.currency = 'USD';
                    changed = true;
                }
            });
        }

        if (message.msg_type === 'proposal' && message.proposal) {
            const proposal = message.proposal;
            if (proposal.id && Number.isFinite(Number(proposal.payout))) {
                const echo = message.echo_req || {};
                proposals.set(String(proposal.id), {
                    payout: Number(proposal.payout),
                    askPrice: Number(proposal.ask_price),
                    accountId: socketState.loginid || activeLoginId(),
                    contractType: proposal.contract_type || echo.contract_type || (echo.parameters && echo.parameters.contract_type),
                    symbol: proposal.underlying || echo.underlying_symbol || (echo.parameters && echo.parameters.underlying_symbol),
                    currency: proposal.currency || echo.currency || (echo.parameters && echo.parameters.currency),
                    timestamp: Date.now()
                });
                if (proposals.size > 200) proposals.delete(proposals.keys().next().value);
            }
        }

        return changed ? JSON.stringify(message) : originalData;
    }

    function dispatchPaperBalance(socket, loginid) {
        const balance = getBalance(loginid);
        const socketState = socketStates.get(socket) || {};
        const update = {
            msg_type: 'balance',
            balance: {
                balance: balance.balance,
                currency: 'USD',
                loginid: balance.loginid,
                is_virtual: balance.accountType === 'demo'
            },
            echo_req: { balance: 1 }
        };
        if (socketState.balanceSubscriptionId) {
            update.subscription = { id: socketState.balanceSubscriptionId };
        }
        try {
            socket.dispatchEvent(new root.MessageEvent('message', { data: JSON.stringify(update) }));
        } catch (error) {
            // The ledger remains authoritative even if the current socket cannot refresh its view.
        }
    }

    function wrapMessageHandler(socket, listener) {
        return function (event) {
            const modifiedData = transformIncomingMessage(socket, event.data);
            if (modifiedData !== event.data) {
                try {
                    Object.defineProperty(event, 'data', {
                        get: () => modifiedData,
                        configurable: true
                    });
                } catch (error) {
                    const modifiedEvent = new root.MessageEvent('message', {
                        data: modifiedData,
                        origin: event.origin,
                        lastEventId: event.lastEventId,
                        source: event.source,
                        ports: event.ports
                    });
                    return listener.call(this, modifiedEvent);
                }
            }
            return listener.call(this, event);
        };
    }

    function sendPaperOnlyError(socket, request, messageType) {
        const error = {
            msg_type: messageType,
            req_id: request.req_id,
            echo_req: request,
            error: {
                code: 'PaperTradingOnly',
                message: 'This account is paper-only. The live buy request was blocked.'
            }
        };
        root.setTimeout(() => {
            try {
                socket.dispatchEvent(new root.MessageEvent('message', {
                    data: JSON.stringify(error)
                }));
            } catch (dispatchError) {
                showBlockedBuyMessage(activeLoginId(), 'Live buy blocked. The app could not display the paper result; check the paper balance notice.');
            }
        }, 0);
    }

    function handlePaperBuy(socket, request, loginid, messageType) {
        const amount = Number(request.price ?? (request.parameters && request.parameters.amount));
        const quote = quoteForBuy(request, loginid);
        if (messageType !== 'buy' || !quote || !Number.isFinite(amount) || amount <= 0) {
            showBlockedBuyMessage(loginid, 'A live buy was blocked. No paper result was recorded because a usable proposal quote was unavailable.');
            sendPaperOnlyError(socket, request, messageType);
            return;
        }

        try {
            const trade = simulateTrade({ loginid, stake: amount, payout: quote.payout });
            const delta = (trade.netProfit >= 0 ? '+' : '') + formatUSD(trade.netProfit);
            showBlockedBuyMessage(loginid, 'Live buy blocked · simulated ' + trade.result.toUpperCase() +
                ' · ' + delta + ' · paper balance ' + formatUSD(trade.balanceAfter) + '.');
            dispatchPaperBalance(socket, loginid);
        } catch (error) {
            showBlockedBuyMessage(loginid, 'A live buy was blocked and not simulated: ' + error.message);
        }
        sendPaperOnlyError(socket, request, messageType);
    }

    function installBuyGuard() {
        if (!root.WebSocket || !root.WebSocket.prototype || root.WebSocket.prototype.__naoPaperGuardInstalled) return;
        const prototype = root.WebSocket.prototype;
        const nativeSend = prototype.send;
        const nativeAddEventListener = prototype.addEventListener;
        const nativeRemoveEventListener = prototype.removeEventListener;
        let descriptorOwner = prototype;
        let nativeOnMessageDescriptor = null;
        while (descriptorOwner && !nativeOnMessageDescriptor) {
            nativeOnMessageDescriptor = Object.getOwnPropertyDescriptor(descriptorOwner, 'onmessage');
            descriptorOwner = Object.getPrototypeOf(descriptorOwner);
        }

        Object.defineProperty(prototype, '__naoPaperGuardInstalled', { value: true });
        prototype.addEventListener = function (type, listener, options) {
            if (type !== 'message' || typeof listener !== 'function') {
                return nativeAddEventListener.call(this, type, listener, options);
            }

            let wrappers = messageListenerWrappers.get(this);
            if (!wrappers) {
                wrappers = new WeakMap();
                messageListenerWrappers.set(this, wrappers);
            }
            let wrapped = wrappers.get(listener);
            if (!wrapped) {
                wrapped = wrapMessageHandler(this, listener);
                wrappers.set(listener, wrapped);
            }
            return nativeAddEventListener.call(this, type, wrapped, options);
        };
        prototype.removeEventListener = function (type, listener, options) {
            if (type === 'message' && typeof listener === 'function') {
                const wrapped = messageListenerWrappers.get(this)?.get(listener);
                return nativeRemoveEventListener.call(this, type, wrapped || listener, options);
            }
            return nativeRemoveEventListener.call(this, type, listener, options);
        };
        if (nativeOnMessageDescriptor && nativeOnMessageDescriptor.get && nativeOnMessageDescriptor.set) {
            const onMessageHandlers = new WeakMap();
            try {
                Object.defineProperty(prototype, 'onmessage', {
                    configurable: true,
                    enumerable: nativeOnMessageDescriptor.enumerable,
                    get() {
                        const current = onMessageHandlers.get(this);
                        return current ? current.original : nativeOnMessageDescriptor.get.call(this);
                    },
                    set(listener) {
                        if (typeof listener !== 'function') {
                            onMessageHandlers.delete(this);
                            return nativeOnMessageDescriptor.set.call(this, listener);
                        }
                        const wrapped = wrapMessageHandler(this, listener);
                        onMessageHandlers.set(this, { original: listener, wrapped });
                        return nativeOnMessageDescriptor.set.call(this, wrapped);
                    }
                });
            } catch (error) {
                // addEventListener listeners remain protected if onmessage cannot be wrapped.
            }
        }
        prototype.send = function (data) {
            if (!socketStates.has(this)) {
                socketStates.set(this, { loginid: '', balanceSubscriptionId: '' });
            }

            if (typeof data === 'string') {
                let request;
                try {
                    request = JSON.parse(data);
                } catch (error) {
                    request = null;
                }

                if (request && typeof request === 'object') {
                    const socketState = socketStates.get(this);
                    const selectedLoginId = activeLoginId();
                    const loginid = isPaperAccount(selectedLoginId)
                        ? selectedLoginId
                        : socketState.loginid || selectedLoginId;
                    const isBuy = Object.prototype.hasOwnProperty.call(request, 'buy');
                    const isMultipleBuy = Object.prototype.hasOwnProperty.call(request, 'buy_contract_for_multiple_accounts');
                    if ((isBuy || isMultipleBuy) && isPaperAccount(loginid)) {
                        handlePaperBuy(this, request, loginid, isBuy ? 'buy' : 'buy_contract_for_multiple_accounts');
                        return;
                    }
                }
            }

            return nativeSend.call(this, data);
        };
    }

    function startPaperAccountUI() {
        if (!root.document) return;
        installPaperNoticeStyles();
        renderAccountNotice();

        let renderScheduled = false;
        const observer = new root.MutationObserver(() => {
            if (renderScheduled) return;
            renderScheduled = true;
            root.setTimeout(() => {
                renderScheduled = false;
                renderAccountNotice();
            }, 50);
        });
        observer.observe(root.document.documentElement, { childList: true, subtree: true, characterData: true });
        root.addEventListener('storage', event => {
            if (event.key === 'active_loginid') renderAccountNotice();
        });
        root.setInterval(renderAccountNotice, 1000);
    }

    installBuyGuard();
    if (root.document) {
        if (root.document.readyState === 'loading') {
            root.document.addEventListener('DOMContentLoaded', startPaperAccountUI, { once: true });
        } else {
            startPaperAccountUI();
        }
    }
})(window);
