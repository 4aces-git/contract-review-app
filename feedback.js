// Feedback form. Submits to the Supabase `feedback` table (public INSERT only).
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Re-validates so invalid input is never sent, whatever the UI did.
function submitFeedback({ rating, comment, name, email }) {
  const ok = Number.isInteger(rating) && rating >= 1 && rating <= 5
    && typeof comment === 'string' && comment.trim().length > 0 && comment.length <= 2000
    && (!name || name.length <= 100)
    && (!email || (email.length <= 254 && EMAIL_RE.test(email)));
  if (!ok) return Promise.reject(new Error('Invalid feedback'));
  return Supabase.insert('feedback', { rating, feedback: comment.trim(), name: name || null, email: email || null });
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
    const emailBad = e && !EMAIL_RE.test(e);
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
      console.error(err);
      banner.hidden = false;
      setBusy(false);
    } finally {
      if (submitting) setBusy(false);
    }
  });
})();
