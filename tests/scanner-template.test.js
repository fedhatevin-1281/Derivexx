const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const template = fs.readFileSync(path.join(__dirname, '..', 'xml', 'AI SIGNAL SCANNER.xml'), 'utf8');

test('AI scanner template includes every value its loader customizes', () => {
    for (const name of [
        'Stake',
        'Martangle',
        'Number of Wins',
        'Stop Loss',
        'Use Martingale',
        'Initial Prediction',
        'Recovery Prediction',
        'No. of Digits to check'
    ]) {
        assert.ok(template.includes(`>${name}</variable>`), `variable ${name} is declared`);
        assert.ok(template.includes(`>${name}</field>`), `variable ${name} is used by a block`);
    }
});

test('AI scanner template has unique Blockly block and shadow IDs', () => {
    const ids = [...template.matchAll(/<(?:block|shadow)\b[^>]*\bid="([^"]+)"/g)].map(match => match[1]);
    assert.ok(ids.length > 0);
    assert.equal(new Set(ids).size, ids.length);
});
