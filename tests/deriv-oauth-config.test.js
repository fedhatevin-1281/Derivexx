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

test('OAuth callback uses the canonical Derivexx URL for apex and www domains', () => {
    const configured = configureBundle(bundle, 'test_client_123');
    const moduleCode = configured.match(/62035\(e,t,i\)\{(.*?)\},\d+\(e,t,i\)/s);
    assert.ok(moduleCode);

    function getRedirectUri(hostname, origin) {
        const exports = {};
        const requireModule = () => ({});
        requireModule.d = (target, definitions) => {
            for (const [key, getter] of Object.entries(definitions)) {
                Object.defineProperty(target, key, { get: getter });
            }
        };
        vm.runInNewContext(`(function(e,t,i){${moduleCode[1]}})`, {
            window: { location: { hostname, origin } }
        })({}, exports, requireModule);
        return exports.xW();
    }

    assert.equal(getRedirectUri('derivexx.com', 'https://derivexx.com'), 'https://derivexx.com/callback');
    assert.equal(getRedirectUri('www.derivexx.com', 'https://www.derivexx.com'), 'https://derivexx.com/callback');
    assert.equal(getRedirectUri('localhost', 'http://localhost:3000'), 'http://localhost:3000/callback');
});

test('OAuth callback is canonicalized without an App ID build override and is idempotent', () => {
    const firstBuild = configureBundle(bundle);
    const secondBuild = configureBundle(firstBuild);
    assert.equal(secondBuild, firstBuild);
    assert.match(firstBuild, /https:\/\/derivexx\.com\/callback/);
    assert.doesNotMatch(firstBuild, /georgetowndigitsflow\.pro/);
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
