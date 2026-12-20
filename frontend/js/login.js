/* ==========================================================================
   Sign-in page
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
  var DEMO_PASSWORD = 'Demo@123';

  var form = document.getElementById('login-form');
  var emailInput = document.getElementById('email');
  var passwordInput = document.getElementById('password');
  var errorBox = document.getElementById('login-error');
  var submitButton = document.getElementById('login-submit');
  var toggle = document.getElementById('toggle-password');
  var params = new URLSearchParams(window.location.search);

  if (params.get('email')) {
    emailInput.value = params.get('email');
    passwordInput.value = DEMO_PASSWORD;
    setTimeout(function () { passwordInput.focus(); }, 250);
  }

  document.querySelectorAll('[data-email]').forEach(function (button) {
    button.addEventListener('click', function () {
      emailInput.value = button.getAttribute('data-email');
      passwordInput.value = DEMO_PASSWORD;
      errorBox.classList.add('d-none');
      emailInput.classList.remove('is-invalid');
      submitButton.focus();
    });
  });

  toggle.addEventListener('click', function () {
    var showing = passwordInput.type === 'text';
    passwordInput.type = showing ? 'password' : 'text';
    toggle.textContent = showing ? 'Show' : 'Hide';
  });

  function showError(message) {
    errorBox.textContent = message;
    errorBox.classList.remove('d-none');
  }

  function redirectAfterLogin(user) {
    var next = params.get('next');
    if (next && next.charAt(0) === '/' && next.charAt(1) !== '/') {
      window.location.href = next;
      return;
    }
    window.location.href = HOME[user.role] || '/';
  }

  form.addEventListener('submit', async function (event) {
    event.preventDefault();
    errorBox.classList.add('d-none');
    form.classList.add('was-validated');
    if (!form.checkValidity() || !emailInput.value || !passwordInput.value) {
      return;
    }

    submitButton.disabled = true;
    var original = submitButton.innerHTML;
    submitButton.innerHTML = '<span class="spinner-border spinner-border-sm"></span>Signing in…';

    try {
      var response = await API.post('/auth/login', {
        email: emailInput.value.trim(),
        password: passwordInput.value,
      });
      API.setSession(response.data.token, response.data.user);
      UI.toast('Welcome back, ' + response.data.user.name + '!', 'success', 'Signed in');
      setTimeout(function () { redirectAfterLogin(response.data.user); }, 250);
    } catch (error) {
      showError(error.message || 'Could not sign in.');
      submitButton.disabled = false;
      submitButton.innerHTML = original;
      passwordInput.select();
    }
  });

  // If a valid session already exists, offer a direct way back to the dashboard.
  if (API.getToken()) {
    API.get('/auth/profile')
      .then(function (response) {
        var user = response.data.user;
        API.setUser(user);
        var banner = document.createElement('div');
        banner.className = 'alert alert-success py-2 px-3 mt-3 d-flex align-items-center justify-content-between gap-2';
        banner.style.fontSize = '.8rem';
        banner.innerHTML =
          '<span><i class="bi bi-check-circle me-1"></i>Already signed in as <strong>' + UI.escape(user.email) + '</strong></span>' +
          '<a class="btn btn-brand btn-sm" href="' + (HOME[user.role] || '/') + '">Continue</a>';
        form.parentNode.insertBefore(banner, form);
      })
      .catch(function () {
        API.clearSession();
      });
  }
})();
