(function () {
  'use strict';

  var ROW_LIMIT = 200; // latest rows per contract, and most recent contracts listed
  var $ = function (id) { return document.getElementById(id); };

  var dialog = $('history-dialog');
  var title = $('history-title');
  var sub = $('history-sub');
  var backBtn = $('history-back');
  var body = $('history-body');
  var saves = Promise.resolve(); // settles once every in-flight save has finished
  var view = 0;                  // ignores responses for a view the user has left

  // ---------- Data ----------

  // Fire and forget: a failure is only logged, never shown.
  function save(row) {
    var saving = window.db.insert('chat_messages', row).catch(function (err) {
      console.warn('[chat history] save failed', err);
    });
    saves = Promise.all([saves, saving]);
  }

  function fetchConversation(name) {
    return window.db.select('chat_messages', {
      select: 'question,response,citation,reasoning,created_at',
      contract_name: 'eq.' + name,
      order: 'created_at.desc,id.desc',
      limit: ROW_LIMIT
    }).then(function (rows) { return rows.reverse(); });
  }

  // Turns saved rows into the same elements a live chat uses.
  function renderRows(rows) {
    var fragment = document.createDocumentFragment();
    rows.forEach(function (row) {
      fragment.appendChild(window.chatUI.userMessage(row.question));
      fragment.appendChild(window.chatUI.answerMessage({
        response: row.response,
        citation: row.citation || [],
        reasoning: row.reasoning || ''
      }));
    });
    return fragment;
  }

  window.chatHistory = { save: save, fetchConversation: fetchConversation, renderRows: renderRows };

  // ---------- Views ----------

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  }

  function showLoading() {
    var wrap = el('div', 'skeleton-list');
    wrap.setAttribute('role', 'status');
    wrap.setAttribute('aria-label', 'Loading chat history');
    for (var i = 0; i < 3; i++) wrap.appendChild(el('div', 'skeleton'));
    body.replaceChildren(wrap);
  }

  function showEmpty() {
    body.replaceChildren(el('p', 'history-empty', 'No chat history yet'));
  }

  function showError(retry) {
    var wrap = el('div', 'history-error');
    var alert = el('p', 'form-alert', 'We couldn’t load your chat history. Check your connection and try again.');
    alert.setAttribute('role', 'alert');
    var btn = el('button', 'btn-secondary', 'Retry');
    btn.type = 'button';
    btn.addEventListener('click', retry);
    wrap.append(alert, btn);
    body.replaceChildren(wrap);
  }

  function load(fetcher, render, retry) {
    var current = ++view;
    showLoading();
    saves
      .then(fetcher)
      .then(function (rows) {
        if (current !== view) return;
        if (rows.length) render(rows);
        else showEmpty();
      })
      .catch(function (err) {
        if (current !== view) return;
        console.warn('[chat history] load failed', err);
        showError(retry);
      });
  }

  function formatTime(iso) {
    return new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
  }

  function showList() {
    title.textContent = 'Chat history';
    sub.textContent = 'Past questions, grouped by contract.';
    backBtn.hidden = true;
    load(function () {
      return window.db.select('chat_contracts', {
        select: 'contract_name,question_count,last_message_at',
        order: 'last_message_at.desc',
        limit: ROW_LIMIT
      });
    }, function (contracts) {
      var list = el('ul', 'history-list');
      contracts.forEach(function (c) {
        var btn = el('button', 'history-item');
        btn.type = 'button';
        btn.append(
          el('span', 'history-name', c.contract_name),
          el('span', 'history-meta', c.question_count + (c.question_count === 1 ? ' question' : ' questions') +
            ' · ' + formatTime(c.last_message_at))
        );
        btn.addEventListener('click', function () { showConversation(c.contract_name); });
        var li = el('li');
        li.appendChild(btn);
        list.appendChild(li);
      });
      body.replaceChildren(list);
    }, showList);
  }

  function showConversation(name) {
    title.textContent = name;
    sub.textContent = 'Saved conversation';
    backBtn.hidden = false;
    backBtn.focus();
    load(function () { return fetchConversation(name); }, function (rows) {
      var log = el('div', 'messages');
      log.appendChild(renderRows(rows));
      body.replaceChildren(log);
    }, function () { showConversation(name); });
  }

  $('history-btn').addEventListener('click', function () {
    dialog.showModal();
    showList();
  });
  $('history-close').addEventListener('click', function () { dialog.close(); });
  backBtn.addEventListener('click', showList);
  dialog.addEventListener('mousedown', function (e) {
    if (e.target !== dialog) return;
    var r = dialog.getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) dialog.close();
  });
})();
