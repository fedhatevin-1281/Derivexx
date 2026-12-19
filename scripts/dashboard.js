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
        'ROT93055254',
        'CR3441449',
        'CR7865817'
    ]);
    const DEMO_PREFIXES = ['VR', 'DEM', 'DOT'];
    const STARTING_BALANCE_CENTS = { real: 3000, demo: 1000000 };
    const WIN_PROBABILITY = 0.8;
    const PAYOUT_MULTIPLIER = 2;
    const HISTORY_LIMIT = 100;
    const socketStates = new WeakMap();
    const activeSockets = new Set();
    const messageListenerWrappers = new WeakMap();
    const proposals = new Map();
    const paperContracts = new Map();
    const paperSessions = new Map();
    let lastAuthenticatedLoginId = '';
    const lastPaperMessages = new Map();
    let nextPaperProposalId = Date.now();
    let nextPaperContractId = Date.now() * 100;
    let nextPaperSessionId = 0;

    function rawId(loginid) {
        return String(loginid || '').trim().toUpperCase();
    }

    function normalizedId(loginid) {
        return rawId(loginid);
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

    function activePaperAccountId() {
        const id = activeLoginId();
        return isPaperAccount(id) ? id : null;
    }

    function beginPaperSession(loginid) {
        const id = normalizedId(loginid);
        if (!isPaperAccount(id)) throw new Error('This account is not configured for paper trading.');
        const token = 'paper-session-' + Date.now().toString(36) + '-' + (++nextPaperSessionId);
        paperSessions.set(token, {
            loginid: id,
            pending: new Set(),
            trades: 0,
            won: 0,
            lost: 0,
            profit: 0
        });
        return token;
    }

    function trackPaperSessionTrade(loginid, trade) {
        const id = normalizedId(loginid);
        paperSessions.forEach(session => {
            if (session.loginid === id) session.pending.add(trade.id);
        });
    }

    function recordPaperSessionSettlement(loginid, trade, mustBePending) {
        const id = normalizedId(loginid);
        paperSessions.forEach(session => {
            if (session.loginid !== id) return;
            if (mustBePending && !session.pending.delete(trade.id)) return;
            if (!mustBePending && session.pending.has(trade.id)) return;
            if (trade.result !== 'win' && trade.result !== 'loss') return;

            session.trades += 1;
            if (trade.result === 'win') session.won += 1;
            else session.lost += 1;
            session.profit = Number((session.profit + Number(trade.netProfit || 0)).toFixed(2));
        });
    }

    function endPaperSession(token) {
        const session = paperSessions.get(token);
        if (!session) throw new Error('The paper trading session is unavailable.');
        paperSessions.delete(token);
        return {
            trades: session.trades,
            won: session.won,
            lost: session.lost,
            profit: session.profit,
            currency: 'USD'
        };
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

    // Each tab keeps its own copy of the ledger and saves all of it, so a stale tab could
    // overwrite newer trades made in another tab. Reload whenever another tab changes it.
    if (typeof root.addEventListener === 'function') {
        root.addEventListener('storage', event => {
            if (event && event.key === STORAGE_KEY) state = readState();
        });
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
            // Lets the database sync load saved data for an account first seen after page load
            if (typeof root.NaoPaperAccountCreated === 'function') root.NaoPaperAccountCreated(id);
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
        settleDueTrades(id, account);
        return {
            mode: 'paper',
            loginid: id,
            accountType: account.type,
            currency: 'USD',
            balance: dollars(account.balanceCents)
        };
    }

    function saveTrade(account, trade) {
        account.trades.push(trade);
        if (account.trades.length > HISTORY_LIMIT) {
            account.trades.splice(0, account.trades.length - HISTORY_LIMIT);
        }
        saveState();
    }

    function settleTrade(loginid, tradeId) {
        const { id, account } = getAccount(loginid);
        const trade = account.trades.find(item => item.id === tradeId);
        if (!trade || trade.status !== 'open') return trade || null;
        const beforeSettlement = account.balanceCents;
        const payoutCents = trade.modelResult === 'win' ? trade.potentialPayoutCents : 0;
        account.balanceCents += payoutCents;
        account.updatedAt = Date.now();
        trade.status = 'closed';
        trade.result = trade.modelResult;
        trade.payout = dollars(payoutCents);
        trade.netProfit = dollars(account.balanceCents - trade.balanceBeforeCents);
        trade.balanceAfter = dollars(account.balanceCents);
        trade.settledAt = new Date().toISOString();
        trade.balanceBeforeSettlement = dollars(beforeSettlement);
        delete trade.modelResult;
        delete trade.potentialPayoutCents;
        delete trade.balanceBeforeCents;
        saveState();
        recordPaperSessionSettlement(id, trade, true);
        return { ...trade };
    }

    function settleDueTrades(loginid, account) {
        const now = Date.now();
        let changed = false;
        for (const trade of account.trades) {
            if (trade.status === 'open' && Number(trade.settlementAt) <= now) {
                settleTrade(loginid, trade.id);
                changed = true;
            }
        }
        return changed;
    }

    function openPaperTrade(options) {
        if (!options || typeof options !== 'object') throw new Error('Provide a paper-trade configuration.');
        const { id, account } = getAccount(options.loginid);
        settleDueTrades(id, account);
        const stakeCents = toCents(options.stake, 'Stake');
        const payoutCents = toCents(options.payout, 'Payout');
        if (payoutCents < stakeCents) throw new Error('Payout must be at least the stake (gross return on a win).');
        if (stakeCents > account.balanceCents) throw new Error('The paper account does not have enough balance for this stake.');
        const now = Date.now();
        const beforeCents = account.balanceCents;
        account.balanceCents -= stakeCents;
        account.updatedAt = now;
        const trade = {
            id: 'paper-' + now.toString(36) + '-' + root.Math.random().toString(36).slice(2, 8),
            loginid: id,
            status: 'open',
            modelResult: root.Math.random() < WIN_PROBABILITY ? 'win' : 'loss',
            stake: dollars(stakeCents),
            potentialPayoutCents: payoutCents,
            payout: 0,
            netProfit: 0,
            balanceBeforeCents: beforeCents,
            balanceAfter: dollars(account.balanceCents),
            settlementAt: Number(options.settlementAt) || now,
            currency: 'USD',
            simulated: true,
            timestamp: new Date(now).toISOString()
        };
        saveTrade(account, trade);
        trackPaperSessionTrade(id, trade);
        return { ...trade, mode: 'paper', winProbability: WIN_PROBABILITY };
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
        account.updatedAt = Date.now();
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
        recordPaperSessionSettlement(id, trade, false);
        return { ...trade, mode: 'paper', winProbability: WIN_PROBABILITY };
    }

    function getHistory(loginid) {
        const { id, account } = getAccount(loginid);
        settleDueTrades(id, account);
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
            trades: [],
            updatedAt: Date.now()
        };
        saveState();
        return getBalance(id);
    }

    // Ledgers saved before update times existed fall back to their newest trade time.
    function localUpdatedAt(account) {
        if (!account) return 0;
        if (Number(account.updatedAt)) return Number(account.updatedAt);
        return (Array.isArray(account.trades) ? account.trades : []).reduce((latest, trade) => {
            const time = Date.parse(trade && (trade.settledAt || trade.timestamp)) || 0;
            return Math.max(latest, time);
        }, 0);
    }

    // Merges accounts loaded from the database into the in-memory ledger.
    // The side with the newer update time wins; trades only present locally are kept.
    function mergeRemoteAccounts(remoteAccounts) {
        const changed = [];
        if (!Array.isArray(remoteAccounts)) return changed;
        state.accounts = state.accounts && typeof state.accounts === 'object' ? state.accounts : {};
        remoteAccounts.forEach(remote => {
            if (!remote || typeof remote !== 'object') return;
            const id = normalizedId(remote.loginid);
            const type = accountTypeFor(id);
            if (!type || rawId(remote.loginid) !== id || !Number.isSafeInteger(remote.balanceCents)) return;

            const local = state.accounts[id];
            const remoteUpdatedAt = Number(remote.updatedAt) || 0;
            if (local && local.type === type && localUpdatedAt(local) > remoteUpdatedAt) return;

            const remoteTrades = Array.isArray(remote.trades) ? remote.trades : [];
            const known = new Set(remoteTrades.map(trade => trade.id));
            const localOnly = local && Array.isArray(local.trades)
                ? local.trades.filter(trade => !known.has(trade.id))
                : [];
            state.accounts[id] = {
                type,
                currency: 'USD',
                balanceCents: remote.balanceCents,
                trades: remoteTrades.concat(localOnly).slice(-HISTORY_LIMIT),
                updatedAt: remoteUpdatedAt
            };
            changed.push(id);
        });
        if (changed.length) saveState();
        return changed;
    }

    // Pushes the current ledger balance to every paper socket the app has open.
    function refreshPaperBalances() {
        activeSockets.forEach(socket => {
            const socketState = socketStates.get(socket);
            if (socket.readyState > 1 || !socketState || !isPaperAccount(socketState.loginid)) {
                activeSockets.delete(socket);
                return;
            }
            dispatchPaperBalance(socket, socketState.loginid);
        });
        renderAccountNotice();
    }

    root.NaoPaperTrading = Object.freeze({
        mode: 'paper',
        winProbability: WIN_PROBABILITY,
        activePaperAccountId,
        beginPaperSession,
        endPaperSession,
        getBalance,
        isPaperAccount,
        mergeRemoteAccounts,
        refreshPaperBalances,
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
            'Live buys are blocked. Paper quotes and buys stay local; wins return 2× stake gross. Not money held with Deriv.';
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
                display: none;
            }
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
        if (direct && direct.accountId === normalizedId(loginid) && Date.now() - direct.timestamp < 30000) return direct;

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
            socketState = {
                loginid: '',
                balanceSubscriptionId: '',
                balanceRequestId: null,
                openContractSubscriptionId: '',
                openContractRequestId: null
            };
            socketStates.set(socket, socketState);
        }
        let changed = false;

        if (message.msg_type === 'authorize' && message.authorize && message.authorize.loginid) {
            socketState.rawLoginid = rawId(message.authorize.loginid);
            socketState.loginid = normalizedId(message.authorize.loginid);
            lastAuthenticatedLoginId = socketState.loginid;
            if (isPaperAccount(socketState.loginid)) {
                activeSockets.add(socket);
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
                if (message.req_id !== undefined) socketState.balanceRequestId = message.req_id;
            }
        }

        if (message.msg_type === 'proposal_open_contract' && message.subscription && message.subscription.id) {
            const echo = message.echo_req || {};
            if (!echo.contract_id || paperContracts.has(String(echo.contract_id))) {
                socketState.openContractSubscriptionId = message.subscription.id;
                if (message.req_id !== undefined) socketState.openContractRequestId = message.req_id;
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
                    id: String(proposal.id),
                    payout: Number(proposal.payout),
                    askPrice: Number(proposal.ask_price),
                    accountId: socketState.loginid || activeLoginId(),
                    contractType: proposal.contract_type || echo.contract_type || (echo.parameters && echo.parameters.contract_type),
                    symbol: proposal.underlying || echo.underlying_symbol || (echo.parameters && echo.parameters.underlying_symbol),
                    currency: proposal.currency || echo.currency || (echo.parameters && echo.parameters.currency),
                    duration: Number(proposal.duration ?? echo.duration ?? (echo.parameters && echo.parameters.duration)) || 0,
                    durationUnit: proposal.duration_unit || echo.duration_unit || (echo.parameters && echo.parameters.duration_unit) || 's',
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
        const socketLoginId = socketState.rawLoginid || balance.loginid;
        const accounts = {};
        [balance.loginid, socketLoginId].forEach(id => {
            accounts[id] = {
                balance: balance.balance,
                currency: 'USD',
                loginid: id,
                is_virtual: balance.accountType === 'demo'
            };
        });
        const update = {
            msg_type: 'balance',
            balance: {
                balance: balance.balance,
                currency: 'USD',
                loginid: socketLoginId,
                is_virtual: balance.accountType === 'demo',
                accounts
            },
            echo_req: { balance: 1 }
        };
        if (socketState.balanceRequestId !== undefined && socketState.balanceRequestId !== null) {
            update.req_id = socketState.balanceRequestId;
        }
        if (socketState.balanceSubscriptionId) {
            update.subscription = { id: socketState.balanceSubscriptionId };
        }
        dispatchSyntheticMessage(socket, update);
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

    function sendPaperOnlyError(socket, request, messageType, reason) {
        const error = {
            msg_type: messageType,
            req_id: request.req_id,
            echo_req: request,
            error: {
                code: 'PaperTradingOnly',
                message: reason
                    ? 'Paper-only account: live buy blocked. ' + reason
                    : 'This account is paper-only. The live buy request was blocked.'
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

    function dispatchSyntheticMessage(socket, message) {
        root.setTimeout(() => {
            try {
                socket.dispatchEvent(new root.MessageEvent('message', { data: JSON.stringify(message) }));
            } catch (error) {
                showBlockedBuyMessage(activeLoginId(), 'Paper result saved, but the bot could not receive its simulated contract update.');
            }
        }, 0);
    }

    function failPaperBuy(pending, reason) {
        showBlockedBuyMessage(pending.loginid, 'Live buy blocked. Paper simulation could not continue: ' + reason);
        sendPaperOnlyError(pending.socket, pending.request, pending.messageType || 'buy', reason);
    }

    function makePaperProposal(socket, request, loginid) {
        const amount = Number(request.amount);
        const symbol = request.symbol || request.underlying_symbol || '';
        const basis = request.basis === 'payout' ? 'payout' : 'stake';
        if (!Number.isFinite(amount) || amount <= 0) {
            failPaperBuy({ socket, request, loginid, messageType: 'proposal' }, 'The paper quote had an invalid amount.');
            return;
        }

        const askPrice = Number((basis === 'payout' ? amount / PAYOUT_MULTIPLIER : amount).toFixed(2));
        const payout = Number((basis === 'payout' ? amount : amount * PAYOUT_MULTIPLIER).toFixed(2));
        const proposalId = 'paper-proposal-' + (++nextPaperProposalId);
        const longcode = 'PAPER SIMULATION: ' + request.contract_type + ' on ' + symbol +
            ' with a ' + PAYOUT_MULTIPLIER + 'x gross win payout model';
        const quote = {
            id: proposalId,
            payout,
            askPrice,
            accountId: normalizedId(loginid),
            contractType: request.contract_type || '',
            symbol,
            currency: request.currency || 'USD',
            duration: Number(request.duration) || 0,
            durationUnit: request.duration_unit || 's',
            longcode,
            timestamp: Date.now()
        };
        proposals.set(proposalId, quote);
        if (proposals.size > 200) proposals.delete(proposals.keys().next().value);

        const proposal = {
            id: proposalId,
            ask_price: askPrice,
            payout,
            contract_type: quote.contractType,
            currency: quote.currency,
            underlying: quote.symbol,
            longcode,
            date_start: Math.floor(Date.now() / 1000),
            date_expiry: Math.floor(Date.now() / 1000)
        };
        ['barrier', 'barrier2', 'selected_tick', 'duration', 'duration_unit'].forEach(key => {
            if (request[key] !== undefined) proposal[key] = request[key];
        });

        const response = {
            msg_type: 'proposal',
            req_id: request.req_id,
            echo_req: request,
            proposal,
            passthrough: request.passthrough
        };
        if (request.subscribe) response.subscription = { id: 'paper-proposal-sub-' + proposalId };
        dispatchSyntheticMessage(socket, response);
    }

    function directPaperQuote(request, loginid) {
        const parameters = request.parameters || {};
        const basis = parameters.basis === 'payout' ? 'payout' : 'stake';
        const amount = Number(parameters.amount ?? request.price);
        if (!Number.isFinite(amount) || amount <= 0) return null;
        return {
            payout: Number((basis === 'payout' ? amount : amount * PAYOUT_MULTIPLIER).toFixed(2)),
            askPrice: Number((basis === 'payout' ? amount / PAYOUT_MULTIPLIER : amount).toFixed(2)),
            accountId: normalizedId(loginid),
            contractType: parameters.contract_type || request.contract_type || '',
            symbol: parameters.underlying_symbol || parameters.symbol || request.symbol || '',
            currency: parameters.currency || request.currency || 'USD',
            duration: Number(parameters.duration ?? request.duration) || 0,
            durationUnit: parameters.duration_unit || request.duration_unit || 's',
            longcode: 'PAPER SIMULATION: ' + (parameters.contract_type || request.contract_type || 'contract') +
                ' with a ' + PAYOUT_MULTIPLIER + 'x gross win payout model',
            timestamp: Date.now()
        };
    }

    function dispatchPaperContract(socket, contractState, request) {
        if (!contractState) return;
        if (contractState.contract.is_sold || contractState.contract.is_expired) {
            contractState.settlementDispatched = true;
        }
        const update = {
            msg_type: 'proposal_open_contract',
            proposal_open_contract: contractState.contract
        };
        if (request) {
            update.req_id = request.req_id;
            update.echo_req = request;
            if (request.subscribe) update.subscription = { id: contractState.subscriptionId };
        } else {
            const socketState = socketStates.get(socket) || {};
            if (socketState.openContractRequestId !== undefined && socketState.openContractRequestId !== null) {
                update.req_id = socketState.openContractRequestId;
            }
            update.subscription = {
                id: socketState.openContractSubscriptionId || contractState.subscriptionId
            };
        }
        dispatchSyntheticMessage(socket, update);
    }

    function paperDurationMs(quote, request) {
        const parameters = request.parameters || {};
        const duration = Number(quote.duration ?? parameters.duration ?? request.duration);
        const unit = String(quote.durationUnit || parameters.duration_unit || request.duration_unit || 's').toLowerCase();
        const multipliers = { t: 1000, s: 1000, m: 60000, h: 3600000, d: 86400000 };
        if (!Number.isFinite(duration) || duration <= 0) return 2000;
        return Math.max(1000, Math.min(86400000, Math.ceil(duration * (multipliers[unit] || 1000))));
    }

    function completePaperBuy(socket, request, loginid, quote) {
        const amount = Number(quote.askPrice || request.price || (request.parameters && request.parameters.amount));
        if (!Number.isFinite(quote.payout) || quote.payout <= 0 || !Number.isFinite(amount) || amount <= 0) {
            const pending = { socket, request, loginid };
            failPaperBuy(pending, 'The quote has no usable stake or payout.');
            return;
        }

        try {
            if (quote.id) proposals.delete(quote.id);
            const durationMs = paperDurationMs(quote, request);
            const settlementAt = Date.now() + durationMs;
            const trade = openPaperTrade({ loginid, stake: amount, payout: quote.payout, settlementAt });
            const now = Math.floor(Date.now() / 1000);
            const transactionId = ++nextPaperContractId;
            const contractId = ++nextPaperContractId;
            const contractType = quote.contractType || (request.parameters && request.parameters.contract_type) || request.contract_type || '';
            const symbol = quote.symbol || (request.parameters && (request.parameters.underlying_symbol || request.parameters.symbol)) || '';
            const longcode = 'PAPER SIMULATION: ' + (quote.longcode || 'simulated contract outcome');
            const contract = {
                contract_id: contractId,
                contract_type: contractType,
                underlying: symbol,
                currency: 'USD',
                date_start: now,
                date_expiry: Math.ceil(settlementAt / 1000),
                purchase_time: now,
                sell_time: 0,
                buy_price: amount,
                payout: quote.payout,
                sell_price: 0,
                bid_price: 0,
                profit: 0,
                status: 'open',
                is_sold: false,
                is_expired: false,
                is_valid_to_sell: true,
                is_virtual_trade: false,
                longcode,
                transaction_ids: { buy: transactionId, sell: transactionId }
            };
            const contractState = {
                contract,
                subscriptionId: 'paper-sub-' + contractId,
                settlementDispatched: false
            };
            paperContracts.set(String(contractId), contractState);
            if (paperContracts.size > 100) paperContracts.delete(paperContracts.keys().next().value);

            const buyResponse = {
                msg_type: 'buy',
                req_id: request.req_id,
                echo_req: request,
                buy: {
                    contract_id: contractId,
                    transaction_id: transactionId,
                    buy_price: amount,
                    payout: quote.payout,
                    purchase_time: now,
                    start_time: now,
                    contract_type: contractType,
                    currency: 'USD',
                    underlying: symbol,
                    longcode
                }
            };
            dispatchSyntheticMessage(socket, buyResponse);
            dispatchPaperContract(socket, contractState, request);
            root.setTimeout(() => {
                const settled = settleTrade(loginid, trade.id);
                if (!settled) return;
                const paid = settled.payout;
                contract.sell_price = paid;
                contract.bid_price = paid;
                contract.profit = settled.netProfit;
                contract.status = settled.result === 'win' ? 'won' : 'lost';
                contract.is_sold = true;
                contract.is_expired = true;
                contract.is_valid_to_sell = false;
                contract.sell_time = Math.floor(Date.now() / 1000);
                contract.transaction_ids.sell = ++nextPaperContractId;
                contractState.settlementDispatched = false;
                dispatchPaperContract(socket, contractState);
                const delta = (settled.netProfit >= 0 ? '+' : '') + formatUSD(settled.netProfit);
                showBlockedBuyMessage(loginid, 'PAPER TRADE ' + settled.result.toUpperCase() +
                    ' | ' + delta + ' | paper balance ' + formatUSD(settled.balanceAfter) + '. No broker order was placed.');
                dispatchPaperBalance(socket, loginid);
            }, durationMs);

            showBlockedBuyMessage(loginid, 'PAPER TRADE OPEN | stake ' + formatUSD(trade.stake) +
                ' | settlement in ' + Math.ceil(durationMs / 1000) + 's. No broker order was placed.');
            dispatchPaperBalance(socket, loginid);
        } catch (error) {
            const pending = { socket, request, loginid };
            failPaperBuy(pending, error.message);
        }
    }

    function beginPaperBuy(socket, request, loginid) {
        const quote = quoteForBuy(request, loginid) || directPaperQuote(request, loginid);
        if (!quote) {
            failPaperBuy({ socket, request, loginid }, 'The bot request did not include a valid stake amount.');
            return;
        }
        const ready = root.NaoPaperRestoreReady;
        if (ready && typeof ready.then === 'function') {
            // Let the saved balance load first, but never block a paper trade for long.
            const timeout = new Promise(resolve => root.setTimeout(resolve, 3000));
            Promise.race([ready.catch(() => {}), timeout]).then(() => completePaperBuy(socket, request, loginid, quote));
            return;
        }
        completePaperBuy(socket, request, loginid, quote);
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
                socketStates.set(this, {
                    loginid: '',
                    balanceSubscriptionId: '',
                    balanceRequestId: null,
                    openContractSubscriptionId: '',
                    openContractRequestId: null
                });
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
                    const loginid = isPaperAccount(socketState.loginid)
                        ? socketState.loginid
                        : isPaperAccount(selectedLoginId)
                            ? selectedLoginId
                            : socketState.loginid || selectedLoginId;
                    const isProposal = Object.prototype.hasOwnProperty.call(request, 'proposal');
                    if (request.proposal_open_contract && request.contract_id &&
                        paperContracts.has(String(request.contract_id))) {
                        dispatchPaperContract(this, paperContracts.get(String(request.contract_id)), request);
                        return;
                    }
                    if (isProposal && isPaperAccount(loginid)) {
                        makePaperProposal(this, request, loginid);
                        return;
                    }
                    const isBuy = Object.prototype.hasOwnProperty.call(request, 'buy');
                    const isMultipleBuy = Object.prototype.hasOwnProperty.call(request, 'buy_contract_for_multiple_accounts');
                    if ((isBuy || isMultipleBuy) && isPaperAccount(loginid)) {
                        if (isBuy) {
                            beginPaperBuy(this, request, loginid);
                        } else {
                            failPaperBuy({
                                socket: this,
                                request,
                                loginid,
                                messageType: 'buy_contract_for_multiple_accounts'
                            }, 'Multi-account purchases are not supported by the paper simulator.');
                        }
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
