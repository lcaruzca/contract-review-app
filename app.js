(function () {
  'use strict';

  var WEBHOOK_URL = 'https://laine-caruzca.app.n8n.cloud/webhook/0798478b-f385-48a8-8efe-85dd021fc486';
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
  var currentFile = null;  // the uploaded File, sent to the webhook
  var pending = false;     // true while a request is in flight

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
    currentFile = file;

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

    addMessage('Loaded “' + file.name + '”. What would you like to know?', 'bot');
    input.focus();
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

  function askWebhook(file, message) {
    var body = new FormData();
    body.append('file', file, file.name); // the contract (binary)
    body.append('message', message);      // the user's question

    var controller = new AbortController();
    var timer = setTimeout(function () { controller.abort(); }, REQUEST_TIMEOUT_MS);

    return fetch(WEBHOOK_URL, { method: 'POST', body: body, signal: controller.signal })
      .then(function (res) {
        return res.text().then(function (text) {
          if (!res.ok) {
            var err = new Error('The webhook returned HTTP ' + res.status + '.');
            err.status = res.status;
            throw err;
          }
          return normalizeAnswer(text);
        });
      })
      .finally(function () { clearTimeout(timer); });
  }

  function errorText(err) {
    if (err && err.name === 'AbortError') {
      return 'The request timed out. Please try again.';
    }
    if (err && err.status === 404) {
      return 'The webhook was not found (404). In n8n, make sure the workflow is published and active, and that the URL is correct, then send again.';
    }
    if (err instanceof TypeError) {
      return 'Could not reach the webhook. Check your connection and that the workflow allows requests from this page (CORS), then try again.';
    }
    return 'Something went wrong: ' + (err && err.message ? err.message : 'unknown error') + ' Please try again.';
  }

  // ---------- Sending ----------

  function updateSendState() {
    sendBtn.disabled = pending || input.value.trim() === '';
  }

  input.addEventListener('input', updateSendState);

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    var text = input.value.trim();
    if (!text || pending) return;

    if (!currentFile) {
      addMessage(text, 'user');
      input.value = '';
      updateSendState();
      addMessage('Please upload a contract first, then ask your question again.', 'bot');
      return;
    }

    addMessage(text, 'user');
    input.value = '';
    pending = true;
    updateSendState();
    input.focus();

    var typing = showTyping();

    askWebhook(currentFile, text)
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
})();
