(function () {
  'use strict';

  // Minimal Supabase REST client. Uses only the public key from config.js;
  // row level security decides what that key may do.
  var TIMEOUT_MS = 15000;

  function request(path, options) {
    var env = window.APP_CONFIG || {};
    if (!env.SUPABASE_URL || !env.SUPABASE_ANON_KEY) {
      return Promise.reject(new Error('Supabase is not configured. Create config.js from config.example.js.'));
    }
    var headers = { apikey: env.SUPABASE_ANON_KEY };
    // Legacy anon keys are JWTs and also go in Authorization; publishable keys do not.
    if (env.SUPABASE_ANON_KEY.indexOf('eyJ') === 0) headers.Authorization = 'Bearer ' + env.SUPABASE_ANON_KEY;
    Object.assign(headers, options.headers);

    var controller = new AbortController();
    var timer = setTimeout(function () { controller.abort(); }, TIMEOUT_MS);

    return fetch(env.SUPABASE_URL + '/rest/v1/' + path, {
      method: options.method || 'GET',
      headers: headers,
      body: options.body,
      signal: controller.signal
    }).then(function (res) {
      if (!res.ok) throw new Error('Supabase returned HTTP ' + res.status);
      return options.method === 'POST' ? null : res.json();
    }).finally(function () { clearTimeout(timer); });
  }

  window.db = {
    // return=minimal: do not read the row back (feedback has no SELECT policy).
    insert: function (table, row) {
      return request(table, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Prefer: 'return=minimal' },
        body: JSON.stringify(row)
      });
    },
    select: function (table, params) {
      return request(table + '?' + new URLSearchParams(params), {});
    }
  };
})();
