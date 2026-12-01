const fs = require('node:fs');
const path = require('node:path');
const util = require('node:util');

const targets = [
    {
        path: ['static', 'js', 'index.8211b674.js'],
        pattern: /("showLoginDialog",\(\)=>\{this\.onOkButtonClick=\(\)=>\{window\.location\.replace\()"(?:[^"\\]|\\.)*"(\),this\.is_dialog_open=!1\})/g
    },
    {
        path: ['static', 'js', 'async', '176.86e67030.js'],
        pattern: /(let C=\(0,a\.useCallback\)\(\(\)=>\{window\.location\.replace\()"(?:[^"\\]|\\.)*"(\)\},\[\]\),k=\(0,a\.useCallback\))/g
    }
];

function getReferralLink(env, envFile) {
    let value = env.NEXT_PUBLIC_DERIV_REFERRAL_LINK;
    if (value === undefined && envFile !== undefined) {
        if (typeof util.parseEnv !== 'function') {
            throw new Error('Loading .env requires Node.js 20.12 or newer; alternatively set NEXT_PUBLIC_DERIV_REFERRAL_LINK in the environment.');
        }
        value = util.parseEnv(envFile).NEXT_PUBLIC_DERIV_REFERRAL_LINK;
    }
    if (value === undefined) return null;

    let url;
    try {
        url = new URL(value.trim());
    } catch {
        throw new Error('NEXT_PUBLIC_DERIV_REFERRAL_LINK must be a valid HTTPS URL.');
    }
    if (url.protocol !== 'https:' || url.username || url.password) {
        throw new Error('NEXT_PUBLIC_DERIV_REFERRAL_LINK must be a valid HTTPS URL without credentials.');
    }
    return url.href;
}

function configureBundle(bundle, pattern, referralLink) {
    const matches = [...bundle.matchAll(pattern)];
    if (matches.length !== 1) {
        throw new Error(`Expected one Deriv signup action in the bundle; found ${matches.length}.`);
    }
    return bundle.replace(pattern, (_, before, after) => before + JSON.stringify(referralLink) + after);
}

function build() {
    const root = path.join(__dirname, '..');
    const envPath = path.join(root, '.env');
    const envFile = process.env.NEXT_PUBLIC_DERIV_REFERRAL_LINK === undefined && fs.existsSync(envPath)
        ? fs.readFileSync(envPath, 'utf8')
        : undefined;
    const referralLink = getReferralLink(process.env, envFile);
    if (!referralLink) {
        console.warn('Deriv referral link environment variable not set; using the signup links already in the bundles.');
        return;
    }

    const configured = targets.map((target) => {
        const bundlePath = path.join(root, ...target.path);
        const bundle = fs.readFileSync(bundlePath, 'utf8');
        return { bundlePath, bundle, result: configureBundle(bundle, target.pattern, referralLink) };
    });
    for (const { bundlePath, bundle, result } of configured) {
        if (result !== bundle) fs.writeFileSync(bundlePath, result);
    }
    console.log('Configured the Deriv signup referral link.');
}

if (require.main === module) build();

module.exports = { configureBundle, getReferralLink, targets };
