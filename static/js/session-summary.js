(function () {
    'use strict';

    const PREVIEW_SUMMARY = {
        profit: '+633.32 USD',
        trades: 6,
        won: 5,
        lost: 1
    };
    let overlay = null;
    let focusBeforeOpen = null;
    let activeSession = null;

    function parseMoney(value) {
        const text = String(value).replace(/[−–]/g, '-').trim();
        const amountMatch = text.replace(/,/g, '').match(/[+-]?\d+(?:\.\d+)?/);
        const currencyMatch = text.match(/\b([A-Z]{3})\b/);
        const amount = amountMatch ? Number(amountMatch[0]) : NaN;
        if (!Number.isFinite(amount) || !currencyMatch) {
            throw new Error('The session summary could not read the profit amount or currency.');
        }
        return { amount: amount, currency: currencyMatch[1] };
    }

    function normalizeStats(stats) {
        if (!stats || typeof stats !== 'object') {
            throw new Error('Session statistics are unavailable.');
        }
        const normalized = {
            trades: Number(stats.trades),
            won: Number(stats.won),
            lost: Number(stats.lost),
            profit: Number(stats.profit),
            currency: String(stats.currency || '')
        };
        if (![normalized.trades, normalized.won, normalized.lost].every(Number.isSafeInteger) ||
            normalized.trades < 0 || normalized.won < 0 || normalized.lost < 0 ||
            normalized.won + normalized.lost !== normalized.trades ||
            !Number.isFinite(normalized.profit) ||
            !/^[A-Z]{3}$/.test(normalized.currency)) {
            throw new Error('Session statistics are incomplete or inconsistent.');
        }
        return normalized;
    }

    function calculateDelta(start, end) {
        const before = normalizeStats(start);
        const after = normalizeStats(end);
        if (before.currency !== after.currency) {
            throw new Error('The account currency changed during the session.');
        }

        const trades = after.trades - before.trades;
        const won = after.won - before.won;
        const lost = after.lost - before.lost;
        const profit = Number((after.profit - before.profit).toFixed(2));
        if (trades < 0 || won < 0 || lost < 0 || won + lost !== trades) {
            throw new Error('Session statistics changed unexpectedly while the bot was stopping.');
        }

        return {
            profit: (profit > 0 ? '+' : '') + profit.toFixed(2) + ' ' + after.currency,
            trades: trades,
            won: won,
            lost: lost,
            winRate: (trades ? Math.round(won / trades * 100) : 0) + '%'
        };
    }

    function normalizeSummary(summary) {
        if (!summary || typeof summary !== 'object') {
            throw new Error('Session summary data was not provided.');
        }

        const profit = typeof summary.profit === 'number'
            ? { amount: summary.profit, currency: String(summary.currency || 'USD') }
            : parseMoney(summary.profit);
        return calculateDelta(
            { trades: 0, won: 0, lost: 0, profit: 0, currency: profit.currency },
            {
                trades: summary.trades,
                won: summary.won,
                lost: summary.lost,
                profit: profit.amount,
                currency: profit.currency
            }
        );
    }

    function createSummary(summary) {
        overlay = document.createElement('div');
        overlay.className = 'session-summary-overlay';
        overlay.setAttribute('role', 'dialog');
        overlay.setAttribute('aria-modal', 'true');
        overlay.setAttribute('aria-labelledby', 'session-summary-title');
        overlay.innerHTML =
            '<div class="session-summary-card">' +
                '<div class="session-summary-check" aria-hidden="true">&#10003;</div>' +
                '<p class="session-summary-label">Bot stopped</p>' +
                '<h1 class="session-summary-title" id="session-summary-title">Session profit</h1>' +
                '<p class="session-summary-subtitle">Trading session has ended.</p>' +
                '<p class="session-summary-profit"></p>' +
                '<div class="session-summary-stats">' +
                    '<div class="session-summary-stat"><span class="session-summary-stat-label">Trades</span><span class="session-summary-stat-value"></span></div>' +
                    '<div class="session-summary-stat"><span class="session-summary-stat-label">Won</span><span class="session-summary-stat-value session-summary-stat-value--won"></span></div>' +
                    '<div class="session-summary-stat"><span class="session-summary-stat-label">Lost</span><span class="session-summary-stat-value session-summary-stat-value--lost"></span></div>' +
                    '<div class="session-summary-stat"><span class="session-summary-stat-label">Win rate</span><span class="session-summary-stat-value session-summary-stat-value--rate"></span></div>' +
                '</div>' +
                '<button class="session-summary-continue" type="button">Continue</button>' +
            '</div>';

        overlay.querySelector('.session-summary-profit').textContent = summary.profit;
        const statValues = overlay.querySelectorAll('.session-summary-stat-value');
        statValues[0].textContent = summary.trades;
        statValues[1].textContent = summary.won;
        statValues[2].textContent = summary.lost;
        statValues[3].textContent = summary.winRate;
        overlay.querySelector('.session-summary-continue').addEventListener('click', closeSummary);
        overlay.addEventListener('click', function (event) {
            if (event.target === overlay) closeSummary();
        });

        focusBeforeOpen = document.activeElement;
        document.body.appendChild(overlay);
        overlay.querySelector('.session-summary-continue').focus();
    }

    function closeSummary() {
        if (!overlay) return;
        overlay.remove();
        overlay = null;
        const target = focusBeforeOpen;
        focusBeforeOpen = null;
        if (target && document.contains(target) && typeof target.focus === 'function') target.focus();
    }

    function showSummary(summary) {
        let normalized;
        try {
            normalized = normalizeSummary(summary);
        } catch (error) {
            console.error('Unable to display the session summary.', error);
            return false;
        }
        closeSummary();
        createSummary(normalized);
        return true;
    }

    function readSessionStats(readState) {
        const state = readState();
        const stats = state.statistics;
        return normalizeStats({
            trades: stats.number_of_runs,
            won: stats.won_contracts,
            lost: stats.lost_contracts,
            profit: stats.total_profit,
            currency: state.currency
        });
    }

    function startSession(readState) {
        try {
            const paper = window.NaoPaperTrading;
            const paperLoginId = paper && typeof paper.activePaperAccountId === 'function'
                ? paper.activePaperAccountId()
                : null;
            if (paperLoginId) {
                activeSession = {
                    paper: paper,
                    paperToken: paper.beginPaperSession(paperLoginId),
                    finishing: false
                };
                return;
            }
            activeSession = { readState: readState, baseline: readSessionStats(readState), finishing: false };
        } catch (error) {
            activeSession = null;
            console.error('Unable to capture statistics at bot start.', error);
        }
    }

    function finishSession() {
        const session = activeSession;
        if (!session || session.finishing) return;
        session.finishing = true;

        if (session.paperToken) {
            setTimeout(function () {
                if (activeSession !== session) return;
                try {
                    const summary = session.paper.endPaperSession(session.paperToken);
                    if (showSummary(summary) && activeSession === session) activeSession = null;
                } catch (error) {
                    activeSession = null;
                    console.error('Unable to calculate the completed paper trading session summary.', error);
                }
            }, 200);
            return;
        }

        function display(attempt) {
            if (activeSession !== session) return;
            try {
                const summary = calculateDelta(session.baseline, readSessionStats(session.readState));
                if (showSummary(summary) && activeSession === session) activeSession = null;
            } catch (error) {
                if (attempt < 4) {
                    setTimeout(function () { display(attempt + 1); }, 200);
                    return;
                }
                console.error('Unable to calculate the completed session summary.', error);
            }
        }
        setTimeout(function () { display(0); }, 200);
    }

    function shouldSuppressBotAlert(message) {
        return !!activeSession && !activeSession.finishing &&
            message === 'Target reached (TP or SL). Bot stopped!';
    }

    window.NaoTradersSessionSummary = {
        show: showSummary,
        close: closeSummary,
        calculateDelta: calculateDelta,
        start: startSession,
        finish: finishSession,
        shouldSuppressBotAlert: shouldSuppressBotAlert
    };

    document.addEventListener('keydown', function (event) {
        if (event.key === 'Escape') closeSummary();
    });

    const params = new URLSearchParams(window.location.search);
    if (params.get('sessionSummary') === '1') {
        const showPreview = function () { showSummary(PREVIEW_SUMMARY); };
        if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', showPreview);
        } else {
            showPreview();
        }
    }
})();
