const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const { configureBundle, getReferralLink, targets } = require('../scripts/configure-deriv-referral');

const root = path.join(__dirname, '..');
const referralLink = 'https://t.deriv.link/?t=test-referral';

test('both signup actions redirect to the configured link without changing other code', () => {
    for (const target of targets) {
        const bundle = fs.readFileSync(path.join(root, ...target.path), 'utf8');
        const original = [...bundle.matchAll(target.pattern)];
        assert.equal(original.length, 1);
        const configured = configureBundle(bundle, target.pattern, referralLink);
        const changed = [...configured.matchAll(target.pattern)];
        assert.equal(changed.length, 1);
        assert.equal(configured.replace(changed[0][0], original[0][0]), bundle);

        const callback = changed[0][0].match(/\(\)=>\{window\.location\.replace\(.*?\)\}/);
        // The dialog callback also closes its dialog after redirecting.
        const dialogCallback = changed[0][0].match(/\(\)=>\{window\.location\.replace\(.*?\),this\.is_dialog_open=!1\}/);
        const redirects = [];
        const handler = vm.runInNewContext(dialogCallback ? dialogCallback[0] : callback[0], {
            window: { location: { replace: (url) => redirects.push(url) } }
        });
        handler();
        assert.deepEqual(redirects, [referralLink]);
    }
});

test('configuration rejects missing or ambiguous signup actions', () => {
    for (const target of targets) {
        const bundle = fs.readFileSync(path.join(root, ...target.path), 'utf8');
        assert.throws(() => configureBundle('missing', target.pattern, referralLink), /found 0/);
        assert.throws(() => configureBundle(bundle + bundle, target.pattern, referralLink), /found 2/);
    }
});

test('environment overrides .env and invalid links are rejected', () => {
    assert.equal(getReferralLink({}, ''), null);
    assert.equal(getReferralLink({}, `NEXT_PUBLIC_DERIV_REFERRAL_LINK="${referralLink}"`), referralLink);
    assert.equal(getReferralLink({ NEXT_PUBLIC_DERIV_REFERRAL_LINK: referralLink }, 'invalid'), referralLink);
    for (const value of ['', 'not a url', 'http://example.com', 'https://user:password@example.com']) {
        assert.throws(() => getReferralLink({ NEXT_PUBLIC_DERIV_REFERRAL_LINK: value }), /valid HTTPS URL/);
    }
});
