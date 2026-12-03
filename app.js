(function () {
  'use strict';

  // Ingestion: receives the PDF once, right after upload (binary form field "data").
  var INGEST_URL = 'https://laine-caruzca.app.n8n.cloud/webhook/315c6912-6e5d-49be-a7e8-bb0a8ad23469';
  // Chat: receives only the typed message, once per turn (form field "message").
  var CHAT_URL = 'https://laine-caruzca.app.n8n.cloud/webhook/68e665ae-b895-4116-8d25-1a751a0ad1ee';
  var REQUEST_TIMEOUT_MS = 120000;

  var $ = function (id) { return document.getElementById(id); };

  var panel = $('contract-panel');
  var dropZone = $('drop-zone');
  var fileInput = $('file-input');
  var fileError = $('file-error');
  var viewer = $('viewer');
  var pdfFrame = $('pdf-frame');
  var fileMeta = $('file-meta');
  var fileNameEl = $('file-name');
  var fileSizeEl = $('file-size');
  var replaceBtn = $('replace-btn');
  var fileChip = $('file-chip');
  var chipName = $('chip-name');
  var dropOverlay = $('drop-overlay');

  var form = $('chat-form');
  var input = $('chat-input');
  var sendBtn = $('send-btn');
  var messages = $('messages');

  var currentUrl = null;   // object URL for the preview
  var ready = false;            // true once the current contract has been indexed
  var ingestController = null;  // set only while an ingestion request is in flight
  var statusWrap = null;        // the "Indexing contract…" chat message
  var pending = false;          // true while a chat request is in flight

  // ---------- Contract upload & preview ----------

  function formatSize(bytes) {
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
    return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
  }

  function showError(msg) {
    fileError.textContent = msg;
    fileError.hidden = false;
  }

  function isPdf(file) {
    return file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
  }

  function loadFile(file) {
    if (!file) return;
    if (!isPdf(file)) {
      showError('“' + file.name + '” is not a PDF. Please choose a PDF file.');
      return;
    }
    fileError.hidden = true;

    if (currentUrl) URL.revokeObjectURL(currentUrl);
    currentUrl = URL.createObjectURL(file);

    // The browser's built-in PDF viewer scrolls independently of the chat.
    pdfFrame.src = currentUrl + '#navpanes=0&view=FitH';

    fileNameEl.textContent = file.name;
    fileSizeEl.textContent = formatSize(file.size);
    chipName.textContent = file.name;

    dropZone.hidden = true;
    viewer.hidden = false;
    fileMeta.hidden = false;
    replaceBtn.hidden = false;
    fileChip.hidden = false;

    ingest(file);
  }

  // Sends the PDF to the ingestion webhook. Chat stays disabled until it succeeds.
  function ingest(file) {
    if (ingestController) {            // a previous upload is still indexing: drop it
      ingestController.abort();
      if (statusWrap) statusWrap.remove();
    }
    var controller = new AbortController();
    ingestController = controller;
    ready = false;
    updateSendState();

    statusWrap = addMessage('Indexing contract…', 'bot');
    var bubble = statusWrap.querySelector('.bubble');

    ingestContract(file, controller)
      .then(function () {
        if (ingestController !== controller) return; // superseded by a newer upload
        ingestController = null;
        ready = true;
        bubble.textContent = 'Loaded “' + file.name + '”. What would you like to know?';
        updateSendState();
        input.focus();
      })
      .catch(function (err) {
        if (ingestController !== controller) return;
        ingestController = null;
        bubble.textContent = 'Could not index “' + file.name + '”. ' + errorText(err) + ' Use “Replace file” to upload it again.';
        bubble.classList.add('bubble-error');
        updateSendState();
      });
  }

  fileInput.addEventListener('change', function () {
    loadFile(fileInput.files[0]);
    fileInput.value = ''; // allow choosing the same file again
  });

  replaceBtn.addEventListener('click', function () {
    fileInput.click();
  });

  // Drag and drop. While a file is dragged over the window, an overlay covers
  // the contract panel so the drop works even on top of the PDF viewer.
  function hasFiles(e) {
    var types = e.dataTransfer && e.dataTransfer.types;
    return !!types && Array.prototype.indexOf.call(types, 'Files') !== -1;
  }

  var dragDepth = 0;

  window.addEventListener('dragenter', function (e) {
    if (!hasFiles(e)) return;
    e.preventDefault();
    dragDepth++;
    dropZone.classList.add('dragover');
    if (!viewer.hidden) dropOverlay.hidden = false;
  });

  window.addEventListener('dragover', function (e) {
    if (!hasFiles(e)) return;
    e.preventDefault(); // required to allow a drop; also stops the browser opening the file
  });

  window.addEventListener('dragleave', function (e) {
    if (!hasFiles(e)) return;
    dragDepth = Math.max(0, dragDepth - 1);
    if (dragDepth === 0) endDrag();
  });

  window.addEventListener('drop', function (e) {
    if (!hasFiles(e)) return;
    e.preventDefault();
    var droppedOnPanel = panel.contains(e.target);
    endDrag();
    if (droppedOnPanel && e.dataTransfer.files.length) {
      loadFile(e.dataTransfer.files[0]);
    }
  });

  function endDrag() {
    dragDepth = 0;
    dropZone.classList.remove('dragover');
    dropOverlay.hidden = true;
  }

  // ---------- Chat rendering ----------

  function scrollToBottom() {
    messages.scrollTop = messages.scrollHeight;
  }

  function createMessage(who) {
    var wrap = document.createElement('div');
    wrap.className = 'msg ' + who;

    var label = document.createElement('span');
    label.className = 'msg-label';
    label.textContent = who === 'user' ? 'You' : 'Assistant';

    var bubble = document.createElement('div');
    bubble.className = 'bubble';

    wrap.appendChild(label);
    wrap.appendChild(bubble);
    return { wrap: wrap, bubble: bubble };
  }

  // All text goes in via textContent, so webhook output is never parsed as HTML.
  function addMessage(text, who, extraClass) {
    var m = createMessage(who);
    m.bubble.textContent = text;
    if (extraClass) m.bubble.classList.add(extraClass);
    messages.appendChild(m.wrap);
    scrollToBottom();
    return m.wrap;
  }

  function addAnswer(data) {
    var m = createMessage('bot');

    var answer = document.createElement('p');
    answer.className = 'answer';
    answer.textContent = data.response;
    m.bubble.appendChild(answer);

    if (data.citation.length) {
      var cites = document.createElement('div');
      cites.className = 'answer-section';

      var heading = document.createElement('h3');
      heading.className = 'answer-heading';
      heading.textContent = data.citation.length === 1 ? 'Citation' : 'Citations';
      cites.appendChild(heading);

      var list = document.createElement('ul');
      list.className = 'citations';
      data.citation.forEach(function (text) {
        var li = document.createElement('li');
        li.className = 'citation';
        li.textContent = text;
        list.appendChild(li);
      });
      cites.appendChild(list);
      m.bubble.appendChild(cites);
    }

    if (data.reasoning) {
      var why = document.createElement('div');
      why.className = 'answer-section';

      var wh = document.createElement('h3');
      wh.className = 'answer-heading';
      wh.textContent = 'Reasoning';
      why.appendChild(wh);

      var wp = document.createElement('p');
      wp.className = 'reasoning';
      wp.textContent = data.reasoning;
      why.appendChild(wp);
      m.bubble.appendChild(why);
    }

    messages.appendChild(m.wrap);
    scrollToBottom();
  }

  function showTyping() {
    var m = createMessage('bot');
    m.wrap.setAttribute('aria-hidden', 'true');
    m.bubble.classList.add('typing');
    for (var i = 0; i < 3; i++) m.bubble.appendChild(document.createElement('span'));
    messages.appendChild(m.wrap);
    scrollToBottom();
    return m.wrap;
  }

  // ---------- Webhook ----------

  // Accepts the documented { response, citation, reasoning } object. n8n can also
  // return it wrapped in a one-item array or as a JSON string, so unwrap those.
  function normalizeAnswer(payload) {
    if (typeof payload === 'string') payload = JSON.parse(payload);
    if (Array.isArray(payload)) payload = payload[0];
    if (!payload || typeof payload !== 'object' || typeof payload.response !== 'string') {
      throw new Error('The webhook response did not contain a "response" string.');
    }
    var citation = Array.isArray(payload.citation) ? payload.citation : [];
    return {
      response: payload.response,
      citation: citation.filter(function (c) { return typeof c === 'string' && c.trim() !== ''; }),
      reasoning: typeof payload.reasoning === 'string' ? payload.reasoning : ''
    };
  }

  // POSTs form data and resolves with the response text; rejects on a non-2xx status.
  function postForm(url, body, controller) {
    var timer = setTimeout(function () { controller.abort(); }, REQUEST_TIMEOUT_MS);

    return fetch(url, { method: 'POST', body: body, signal: controller.signal })
      .then(function (res) {
        return res.text().then(function (text) {
          if (!res.ok) {
            var err = new Error('The webhook returned HTTP ' + res.status + '.');
            err.status = res.status;
            throw err;
          }
          return text;
        });
      })
      .finally(function () { clearTimeout(timer); });
  }

  // Ingestion: the contract as binary form-data, field name "data".
  function ingestContract(file, controller) {
    var body = new FormData();
    body.append('data', file, file.name);
    return postForm(INGEST_URL, body, controller);
  }

  // Chat: only the user's message. The backend holds the one indexed contract.
  function askWebhook(message) {
    var body = new FormData();
    body.append('message', message);
    return postForm(CHAT_URL, body, new AbortController()).then(normalizeAnswer);
  }

  function errorText(err) {
    if (err && err.name === 'AbortError') {
      return 'The request timed out. Please try again.';
    }
    if (err && err.status === 404) {
      return 'The webhook was not found (404). In n8n, check that the workflow is published and active, then try again.';
    }
    if (err instanceof TypeError) {
      return 'Could not reach the webhook. Check your connection and that the workflow allows requests from this page (CORS), then try again.';
    }
    return 'Something went wrong: ' + (err && err.message ? err.message : 'unknown error') + ' Please try again.';
  }

  // ---------- Sending ----------

  function updateSendState() {
    input.disabled = !ready; // no chatting until the contract is indexed
    sendBtn.disabled = !ready || pending || input.value.trim() === '';
  }

  input.addEventListener('input', updateSendState);

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    var text = input.value.trim();
    if (!text || pending || !ready) return;

    addMessage(text, 'user');
    input.value = '';
    pending = true;
    updateSendState();
    input.focus();

    var typing = showTyping();

    askWebhook(text)
      .then(function (data) {
        typing.remove();
        addAnswer(data);
      })
      .catch(function (err) {
        typing.remove();
        addMessage(errorText(err), 'bot', 'bubble-error');
      })
      .finally(function () {
        pending = false;
        updateSendState();
      });
  });

  updateSendState(); // chat starts disabled until a contract is uploaded and indexed
})();
