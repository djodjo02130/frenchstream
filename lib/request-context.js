const { AsyncLocalStorage } = require('node:async_hooks');

const storage = new AsyncLocalStorage();

function runWithRequestContext(context, fn) {
    return storage.run(context, fn);
}

function getRequestContext() {
    return storage.getStore() || null;
}

function getRequestBaseUrl() {
    const ctx = storage.getStore();
    return ctx && ctx.baseUrl ? ctx.baseUrl : null;
}

module.exports = { runWithRequestContext, getRequestContext, getRequestBaseUrl };
