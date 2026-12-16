const fs = require('node:fs');
const path = require('node:path');

const clientModule = /(17126\(e,t,i\)\{"use strict";i\.d\(t,\{b:\(\)=>o\}\);var r=i\(62035\);let s=)"[^"\r\n]*"(,o=\(\)=>)/g;
const oldRedirectFallback = 'o="https://www.georgetowndigitsflow.pro/callback",a=()=>';
const oldRedirectHostCheck = '("www.georgetowndigitsflow.pro"===e||"georgetowndigitsflow.pro"===e)&&e.startsWith("www.")?o:';
const redirectFallback = 'o="https://derivexx.com/callback",a=()=>';
const redirectHostCheck = '("www.derivexx.com"===e||"derivexx.com"===e)?o:';

function getClientId(env) {
    const names = ['VITE_DERIV_APP_ID', 'NEXT_PUBLIC_DERIV_APP_ID'];
    const configured = names.filter((name) => env[name] !== undefined);
    if (!configured.length) return null;

    const values = configured.map((name) => env[name].trim());
    if (values.some((value) => !/^[A-Za-z0-9_-]+$/.test(value))) {
        throw new Error('Deriv App ID must be a non-empty alphanumeric identifier.');
    }
    if (values.some((value) => value !== values[0])) {
        throw new Error('VITE_DERIV_APP_ID and NEXT_PUBLIC_DERIV_APP_ID must match.');
    }
    return values[0];
}

function configureBundle(bundle, clientId) {
    const matches = [...bundle.matchAll(clientModule)];
    if (matches.length !== 1) {
        throw new Error(`Expected one Deriv OAuth client in the bundle; found ${matches.length}.`);
    }
    let configuredClient = bundle;
    if (clientId) {
        configuredClient = configuredClient.replace(
            clientModule,
            (_, before, after) => before + JSON.stringify(clientId) + after
        );
    }

    const hasOldRedirect = configuredClient.includes(oldRedirectFallback) &&
        configuredClient.includes(oldRedirectHostCheck);
    const hasDerivexxRedirect = configuredClient.includes(redirectFallback) &&
        configuredClient.includes(redirectHostCheck);
    if (!hasOldRedirect && !hasDerivexxRedirect) {
        throw new Error('Expected the existing Deriv OAuth redirect URI configuration in the bundle.');
    }
    if (hasDerivexxRedirect) return configuredClient;
    return configuredClient
        .replace(oldRedirectFallback, redirectFallback)
        .replace(oldRedirectHostCheck, redirectHostCheck);
}

function build() {
    const bundlePath = path.join(__dirname, '..', 'static', 'js', 'index.8211b674.js');
    const bundle = fs.readFileSync(bundlePath, 'utf8');
    const clientId = getClientId(process.env);
    if (!clientId) {
        console.warn('Deriv App ID environment variable not set; using the client ID already in the bundle.');
    }
    const configuredBundle = configureBundle(bundle, clientId);
    if (configuredBundle !== bundle) fs.writeFileSync(bundlePath, configuredBundle);
    console.log('Configured the Deriv OAuth client ID in the static bundle.');
}

if (require.main === module) build();

module.exports = { configureBundle, getClientId };
