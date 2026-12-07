const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const xml = fs.readFileSync(path.join(root, 'xml', 'dollarprinter_original.xml'), 'utf8');
const bundle = fs.readFileSync(path.join(root, 'static', 'js', 'async', '94.351b72d7.js'), 'utf8');
const start = bundle.indexOf('let lO="freebots:xml:"');
const end = bundle.indexOf(';var lH=', start);
assert.ok(start !== -1 && end !== -1, 'bot cache implementation is present');

function createLoader() {
    const calls = [];
    const storage = new Map([
        ['freebots:xml:dollarprinter_original.xml', 'old dollarprinter'],
        ['freebots:xml:magic_recovery_bot.xml', 'cached magic recovery']
    ]);
    const context = {
        lR: () => ({
            getItem: async key => storage.get(key),
            setItem: async (key, value) => storage.set(key, value)
        }),
        lL: () => ({ decompressFromUTF16: value => value, compressToUTF16: value => value }),
        fetch: async (url, options) => {
            calls.push({ url, options });
            return { ok: true, text: async () => 'updated dollarprinter' };
        },
        console
    };
    vm.runInNewContext(`${bundle.slice(start, end)}; globalThis.loadBot = l$;`, context);
    return { loadBot: context.loadBot, calls };
}

test('Dollarprinter bypasses an older persistent and browser cache', async () => {
    const { loadBot, calls } = createLoader();
    assert.equal(await loadBot('dollarprinter_original.xml'), 'updated dollarprinter');
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, '/xml/dollarprinter_original.xml');
    assert.equal(calls[0].options.cache, 'no-store');
    assert.equal(await loadBot('dollarprinter_original.xml'), 'updated dollarprinter');
    assert.equal(calls.length, 1);
});

test('Magic Recovery still uses its existing cached XML', async () => {
    const { loadBot, calls } = createLoader();
    assert.equal(await loadBot('magic_recovery_bot.xml'), 'cached magic recovery');
    assert.equal(calls.length, 0);
});

test('both Dollarprinter templates match and contain unique Blockly IDs', () => {
    assert.equal(fs.readFileSync(path.join(root, 'xml', 'localhost', 'dollarprinter_original.xml'), 'utf8'), xml);
    const ids = [...xml.matchAll(/<(?:block|shadow)\b[^>]*\bid="([^"]+)"/g)].map(match => match[1]);
    assert.ok(ids.length > 0);
    assert.equal(new Set(ids).size, ids.length);
});
