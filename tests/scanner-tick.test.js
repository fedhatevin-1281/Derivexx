const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const bundle = fs.readFileSync(path.join(__dirname, '..', 'static', 'js', 'index.8211b674.js'), 'utf8');
const start = bundle.indexOf('function BinaryBotPrivateTickAnalysis() {');
const end = bundle.indexOf('var BinaryBotPrivateLimitations', start);
assert.notEqual(start, -1, 'bot tick-analysis function is present');
assert.notEqual(end, -1, 'bot tick-analysis function boundary is present');
const tickAnalysis = bundle.slice(start, end).trim();

function runTickAnalysis(ticks) {
    let tickIndex = 0;
    let analysisRuns = 0;
    const context = {
        Bot: {
            getLastTick() {
                return ticks[Math.min(tickIndex++, ticks.length - 1)];
            }
        },
        sleep() {},
        BinaryBotPrivateLastTickTime: 0,
        BinaryBotPrivateTickAnalysisList: [() => { analysisRuns++; }],
        BinaryBotPrivateRun(callback) { callback(); }
    };
    vm.runInNewContext(`${tickAnalysis}; BinaryBotPrivateTickAnalysis();`, context);
    return { analysisRuns, lastTickTime: context.BinaryBotPrivateLastTickTime };
}

test('tick analysis safely waits for the first available market tick', () => {
    assert.deepEqual(runTickAnalysis([undefined]), { analysisRuns: 0, lastTickTime: 0 });
});

test('tick analysis skips a tick without an epoch', () => {
    assert.deepEqual(runTickAnalysis([{}]), { analysisRuns: 0, lastTickTime: 0 });
});

test('tick analysis runs when the market tick with an epoch is available', () => {
    assert.deepEqual(runTickAnalysis([{ epoch: 123 }]), { analysisRuns: 1, lastTickTime: 123 });
});
