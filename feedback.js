(function () {
  'use strict';

  // Feedback form (frontend only). Kept separate from app.js so the contract
  // upload and chat integration are untouched.

  var MAX_COMMENT = 1000;
  var EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

  // ---------- Submit handler (TEMPORARY MOCK) ----------
  // TODO: replace the body of this function with the Supabase insert.
  // Contract: takes { rating, comment, name, email } and returns a Promise that
  // resolves on success and rejects on failure. Nothing else in this file needs
  // to change when the real call is wired in.
  //
  // To test the error state, open the page with ?feedback-mock=error.
  function submitFeedback(payload) {
    var forceError = new URLSearchParams(window.location.search).get('feedback-mock') === 'error';
    return new Promise(function (resolve, reject) {
      setTimeout(function () {
        if (forceError) {
          reject(new Error('Mock submit failure'));
        } else {
          console.info('[feedback:mock] would submit', payload);
          resolve();
        }
      }, 1200);
    });
  }

  var $ = function (id) { return document.getElementById(id); };

  var dialog = $('feedback-dialog');
  var openBtn = $('feedback-btn');
  var closeBtn = $('feedback-close');
  var cancelBtn = $('feedback-cancel');
  var doneBtn = $('feedback-done');
  var form = $('feedback-form');
  var fields = $('feedback-fields');
  var alertEl = $('feedback-alert');
  var submitBtn = $('feedback-submit');
  var submitLabel = $('feedback-submit-label');
  var spinner = submitBtn.querySelector('.spinner');
  var success = $('feedback-success');
  var successTitle = $('feedback-success-title');

  var ratingField = $('field-rating');
  var ratingError = $('rating-error');
  var comment = $('fb-comment');
  var commentError = $('comment-error');
  var commentCount = $('comment-count');
  var nameInput = $('fb-name');
  var nameError = $('name-error');
  var email = $('fb-email');
  var emailError = $('email-error');

  var submitting = false; // guards against duplicate submissions
  var submitted = false;  // true once the success view is showing
  var attempted = false;  // live re-validation starts after the first submit attempt

  function selectedRating() {
    var checked = form.querySelector('input[name="rating"]:checked');
    return checked ? Number(checked.value) : null;
  }

  // ---------- Validation ----------

  function setError(input, errorEl, message) {
    if (message) {
      errorEl.textContent = message;
      errorEl.hidden = false;
      if (input) input.setAttribute('aria-invalid', 'true');
    } else {
      errorEl.textContent = '';
      errorEl.hidden = true;
      if (input) input.removeAttribute('aria-invalid');
    }
    return !message;
  }

  function validateRating() {
    var ok = selectedRating() !== null;
    ratingField.classList.toggle('invalid', !ok);
    return setError(null, ratingError, ok ? '' : 'Choose a rating from 1 to 5.');
  }

  function validateComment() {
    var value = comment.value.trim();
    var msg = '';
    if (!value) msg = 'Enter your feedback.';
    else if (value.length > MAX_COMMENT) msg = 'Feedback must be ' + MAX_COMMENT + ' characters or fewer.';
    return setError(comment, commentError, msg);
  }

  function validateEmail() {
    var value = email.value.trim();
    var msg = value && !EMAIL_RE.test(value) ? 'Enter a valid email address, or leave it blank.' : '';
    return setError(email, emailError, msg);
  }

  function validateName() {
    var msg = nameInput.value.trim().length > 100 ? 'Name must be 100 characters or fewer.' : '';
    return setError(nameInput, nameError, msg);
  }

  // Runs every check (so all errors show at once) and returns the first invalid control.
  function validateAll() {
    var firstInvalid = null;
    if (!validateRating()) firstInvalid = form.querySelector('input[name="rating"]');
    if (!validateComment() && !firstInvalid) firstInvalid = comment;
    if (!validateName() && !firstInvalid) firstInvalid = nameInput;
    if (!validateEmail() && !firstInvalid) firstInvalid = email;
    return firstInvalid;
  }

  // ---------- View state ----------

  function setSubmitting(on) {
    submitting = on;
    fields.disabled = on;
    submitBtn.disabled = on;
    cancelBtn.disabled = on;
    closeBtn.disabled = on;
    spinner.hidden = !on;
    if (on) submitBtn.setAttribute('aria-busy', 'true');
    else submitBtn.removeAttribute('aria-busy');
    submitLabel.textContent = on ? 'Sending…' : 'Submit feedback';
  }

  function clearErrors() {
    setError(null, ratingError, '');
    ratingField.classList.remove('invalid');
    setError(comment, commentError, '');
    setError(nameInput, nameError, '');
    setError(email, emailError, '');
    alertEl.hidden = true;
  }

  function resetForm() {
    form.reset();
    commentCount.textContent = '0 / ' + MAX_COMMENT;
    clearErrors();
    attempted = false;
    submitted = false;
    success.hidden = true;
    form.hidden = false;
    setSubmitting(false);
  }

  function showSuccess() {
    submitted = true;
    form.hidden = true;
    success.hidden = false;
    successTitle.focus();
  }

  // ---------- Open / close ----------

  function openDialog() {
    if (submitted) resetForm(); // a finished submission starts fresh; an abandoned draft is kept
    if (!dialog.open) dialog.showModal();
  }

  function closeDialog() {
    if (submitting) return; // can't dismiss mid-request
    dialog.close();
  }

  openBtn.addEventListener('click', openDialog);
  closeBtn.addEventListener('click', closeDialog);
  cancelBtn.addEventListener('click', closeDialog);
  doneBtn.addEventListener('click', closeDialog);

  // Esc: block it while a request is in flight
  dialog.addEventListener('cancel', function (e) {
    if (submitting) e.preventDefault();
  });

  // Click on the backdrop (the dialog element itself, outside its content box)
  dialog.addEventListener('mousedown', function (e) {
    if (e.target !== dialog) return;
    var r = dialog.getBoundingClientRect();
    var outside = e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    if (outside) closeDialog();
  });

  // ---------- Field behaviour ----------

  comment.addEventListener('input', function () {
    commentCount.textContent = comment.value.length + ' / ' + MAX_COMMENT;
    if (attempted) validateComment();
  });
  nameInput.addEventListener('input', function () { if (attempted) validateName(); });
  email.addEventListener('input', function () { if (attempted) validateEmail(); });
  email.addEventListener('blur', function () { if (email.value.trim()) validateEmail(); });
  form.addEventListener('change', function (e) {
    if (e.target.name === 'rating' && attempted) validateRating();
  });

  // ---------- Submit ----------

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    if (submitting) return; // duplicate-submit guard (Enter key, double click)

    attempted = true;
    alertEl.hidden = true;
    var firstInvalid = validateAll();
    if (firstInvalid) {
      firstInvalid.focus();
      return;
    }

    var payload = {
      rating: selectedRating(),
      comment: comment.value.trim(),
      name: nameInput.value.trim() || null,
      email: email.value.trim() || null
    };

    setSubmitting(true);
    submitFeedback(payload)
      .then(function () {
        setSubmitting(false);
        showSuccess();
      })
      .catch(function () {
        setSubmitting(false);
        alertEl.hidden = false;      // role="alert" announces it; entered values are kept
        submitBtn.focus();
      });
  });
})();
