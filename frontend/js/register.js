/* ==========================================================================
   Registration page
   ========================================================================== */
(function () {
  'use strict';

  var HOME = {
    admin: '/admin',
    farmer: '/farmer',
    collection: '/collection',
    transporter: '/transporter',
    warehouse: '/warehouse',
    distributor: '/distributor',
    retailer: '/retailer',
  };

  var form = document.getElementById('register-form');
  var errorBox = document.getElementById('register-error');
  var submitButton = document.getElementById('register-submit');
  var passwordInput = document.getElementById('password');
  var confirmInput = document.getElementById('confirm-password');
  var strength = document.getElementById('password-strength');

  passwordInput.addEventListener('input', function () {
    var value = passwordInput.value;
    var score = 0;
    if (value.length >= 8) score += 1;
    if (/[A-Z]/.test(value) && /[a-z]/.test(value)) score += 1;
    if (/[0-9]/.test(value)) score += 1;
    if (/[^A-Za-z0-9]/.test(value)) score += 1;
    var labels = ['Too short', 'Weak', 'Fair', 'Good', 'Strong'];
    var colors = ['var(--red)', 'var(--red)', 'var(--amber)', 'var(--green-600)', 'var(--green-600)'];
    if (!value) {
      strength.textContent = 'Use 8+ characters with letters and numbers.';
      strength.style.color = '';
      return;
    }
    strength.textContent = labels[score] + ' password';
    strength.style.color = colors[score];
  });

  function passwordsMatch() {
    var matches = passwordInput.value === confirmInput.value;
    confirmInput.setCustomValidity(matches ? '' : 'Passwords do not match');
    document.getElementById('confirm-feedback').style.display = matches ? 'none' : 'block';
    return matches;
  }

  confirmInput.addEventListener('input', passwordsMatch);
  passwordInput.addEventListener('input', passwordsMatch);

  form.addEventListener('submit', async function (event) {
    event.preventDefault();
    errorBox.classList.add('d-none');
    form.classList.add('was-validated');
    var matches = passwordsMatch();
    if (!form.checkValidity() || !matches) {
      if (!matches) confirmInput.focus();
      return;
    }

    submitButton.disabled = true;
    var original = submitButton.innerHTML;
    submitButton.innerHTML = '<span class="spinner-border spinner-border-sm"></span>Creating account…';

    var payload = {
      name: document.getElementById('name').value.trim(),
      email: document.getElementById('email').value.trim(),
      password: passwordInput.value,
      role: document.getElementById('role').value,
      organization: document.getElementById('organization').value.trim(),
      phone: document.getElementById('phone').value.trim(),
      address: document.getElementById('address').value.trim(),
      walletAddress: document.getElementById('wallet-address').value.trim(),
    };

    try {
      var response = await API.post('/auth/register', payload);
      API.setSession(response.data.token, response.data.user);
      UI.toast('Account created. Taking you to your dashboard…', 'success', 'Welcome to AgriChain');
      setTimeout(function () {
        window.location.href = HOME[response.data.user.role] || '/';
      }, 400);
    } catch (error) {
      errorBox.textContent = error.message || 'Could not create your account.';
      errorBox.classList.remove('d-none');
      errorBox.scrollIntoView({ block: 'center', behavior: 'smooth' });
      submitButton.disabled = false;
      submitButton.innerHTML = original;
    }
  });
})();
