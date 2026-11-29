const fs = require('node:fs');
const path = require('node:path');

const clientModule = /(17126\(e,t,i\)\{"use strict";i\.d\(t,\{b:\(\)=>o\}\);var r=i\(62035\);let s=)"[^"\r\n]*"(,o=\(\)=>)/g;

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
    return bundle.replace(clientModule, (_, before, after) => before + JSON.stringify(clientId) + after);
}

function build() {
    const bundlePath = path.join(__dirname, '..', 'static', 'js', 'index.8211b674.js');
    const bundle = fs.readFileSync(bundlePath, 'utf8');
    const clientId = getClientId(process.env);
    if (!clientId) {
        console.warn('Deriv App ID environment variable not set; using the client ID already in the bundle.');
        return;
    }
    const configuredBundle = configureBundle(bundle, clientId);
    if (configuredBundle !== bundle) fs.writeFileSync(bundlePath, configuredBundle);
    console.log('Configured the Deriv OAuth client ID in the static bundle.');
}

if (require.main === module) build();

module.exports = { configureBundle, getClientId };
