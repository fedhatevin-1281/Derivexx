const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const { configureBundle, getClientId } = require('../scripts/configure-deriv-oauth');

const bundle = fs.readFileSync(
    path.join(__dirname, '..', 'static', 'js', 'index.8211b674.js'),
    'utf8'
);

test('configured client is returned and stored by the shipped OAuth module', () => {
    const clientId = 'test_client_123';
    const configured = configureBundle(bundle, clientId);
    const moduleCode = configured.match(/17126\(e,t,i\)\{(.*?)\},62035\(e,t,i\)/s);
    assert.ok(moduleCode);

    const saved = [];
    const exports = {};
    const requireModule = () => ({ SL: 'oauth_client_id' });
    requireModule.d = (target, definitions) => {
        Object.defineProperty(target, 'b', { get: definitions.b });
    };
    const storage = { setItem: (key, value) => saved.push([key, value]) };
    vm.runInNewContext(`(function(e,t,i){${moduleCode[1]}})`, {
        window: {},
        sessionStorage: storage,
        localStorage: storage
    })({}, exports, requireModule);

    assert.equal(exports.b(), clientId);
    assert.deepEqual(saved, [['oauth_client_id', clientId], ['oauth_client_id', clientId]]);
});

test('bundle configuration rejects missing or ambiguous injection points', () => {
    assert.throws(() => configureBundle('missing', 'test_client'), /found 0/);
    assert.throws(() => configureBundle(bundle + bundle, 'test_client'), /found 2/);
});

test('Vercel App ID variables accept either name and reject invalid or conflicting values', () => {
    assert.equal(getClientId({}), null);
    assert.equal(getClientId({ VITE_DERIV_APP_ID: 'new_id' }), 'new_id');
    assert.equal(getClientId({ NEXT_PUBLIC_DERIV_APP_ID: 'new_id' }), 'new_id');
    assert.equal(getClientId({ VITE_DERIV_APP_ID: 'new_id', NEXT_PUBLIC_DERIV_APP_ID: 'new_id' }), 'new_id');
    assert.throws(() => getClientId({ VITE_DERIV_APP_ID: '' }), /non-empty/);
    assert.throws(() => getClientId({ VITE_DERIV_APP_ID: 'invalid id' }), /non-empty/);
    assert.throws(() => getClientId({ VITE_DERIV_APP_ID: 'first', NEXT_PUBLIC_DERIV_APP_ID: 'second' }), /must match/);
});
