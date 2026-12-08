// Feedback form: frontend only.
// TEMPORARY: submitFeedback() is a mock so the full flow can be tested.
// Replace its body with the real (Supabase) call in the next step; the UI
// only relies on it returning a promise that resolves or rejects.
// Test the error state by opening the app with ?feedback=error
function submitFeedback(payload) {
  return new Promise((resolve, reject) => {
    setTimeout(() => {
      if (new URLSearchParams(location.search).get('feedback') === 'error') {
        reject(new Error('Mock failure'));
      } else {
        resolve(payload);
      }
    }, 1200);
  });
}

(() => {
  const dialog = document.getElementById('feedback-dialog');
  const openBtn = document.getElementById('feedback-btn');
  const form = document.getElementById('feedback-form');
  const success = document.getElementById('feedback-success');
  const banner = document.getElementById('feedback-banner');
  const submitBtn = document.getElementById('feedback-submit');
  const submitLabel = document.getElementById('feedback-submit-label');
  const spinner = submitBtn.querySelector('.spinner');
  const cancelBtn = document.getElementById('feedback-cancel');
  const closeBtn = document.getElementById('feedback-close');
  const comment = document.getElementById('fb-comment');
  const email = document.getElementById('fb-email');
  const ratingField = document.getElementById('rating-field');
  const ratingError = document.getElementById('rating-error');
  const commentError = document.getElementById('comment-error');
  const emailError = document.getElementById('email-error');
  let submitting = false;

  const setError = (input, errEl, msg) => {
    errEl.textContent = msg || '';
    errEl.hidden = !msg;
    if (input) input.setAttribute('aria-invalid', String(!!msg));
  };

  function validate() {
    const rating = form.querySelector('input[name="rating"]:checked');
    const c = comment.value.trim();
    const e = email.value.trim();
    const errors = [];
    ratingField.classList.toggle('is-invalid', !rating);
    setError(null, ratingError, rating ? '' : 'Choose a rating from 1 to 5.');
    if (!rating) errors.push(form.querySelector('input[name="rating"]'));
    setError(comment, commentError, c ? '' : 'Please share your feedback.');
    if (!c) errors.push(comment);
    const emailBad = e && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);
    setError(email, emailError, emailBad ? 'Enter a valid email address.' : '');
    if (emailBad) errors.push(email);
    return { errors, values: {
      rating: rating ? Number(rating.value) : null,
      comment: c,
      name: form.elements.name.value.trim() || null,
      email: e || null,
    } };
  }

  function setBusy(busy) {
    submitting = busy;
    submitBtn.setAttribute('aria-disabled', String(busy));
    spinner.hidden = !busy;
    submitLabel.textContent = busy ? 'Submitting…' : 'Submit feedback';
    cancelBtn.disabled = busy;
    form.querySelectorAll('input, textarea').forEach(el => { el.disabled = busy; });
  }

  function reset() {
    form.reset();
    delete form.dataset.touched;
    banner.hidden = true;
    ratingField.classList.remove('is-invalid');
    [ratingError, commentError, emailError].forEach(el => { el.hidden = true; });
    [comment, email].forEach(el => el.setAttribute('aria-invalid', 'false'));
    form.hidden = false;
    success.hidden = true;
    setBusy(false);
  }

  function open() { reset(); dialog.showModal(); }
  function close() { if (!submitting) dialog.close(); }

  openBtn.addEventListener('click', open);
  closeBtn.addEventListener('click', close);
  cancelBtn.addEventListener('click', close);
  document.getElementById('feedback-done').addEventListener('click', close);
  // Esc and backdrop click must not dismiss mid-submit.
  dialog.addEventListener('cancel', e => { if (submitting) e.preventDefault(); });
  dialog.addEventListener('mousedown', e => { if (e.target === dialog) close(); });
  // Clear field errors as the user fixes them.
  form.addEventListener('input', () => { if (!submitting && form.dataset.touched) validate(); });

  form.addEventListener('submit', async e => {
    e.preventDefault();
    if (submitting) return; // prevent duplicate submissions
    form.dataset.touched = '1';
    banner.hidden = true;
    const { errors, values } = validate();
    if (errors.length) { errors[0].focus(); return; }
    setBusy(true);
    try {
      await submitFeedback(values);
      form.hidden = true;
      success.hidden = false;
      delete form.dataset.touched;
      success.querySelector('.dialog__success-title').focus();
    } catch (err) {
      banner.hidden = false;
      setBusy(false);
    } finally {
      if (submitting) setBusy(false);
    }
  });
})();
