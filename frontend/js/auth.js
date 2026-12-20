/* ==========================================================================
   AgriChain session guard and application shell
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

  var ROLE_SUBTITLES = {
    admin: 'System oversight, users and blockchain transactions',
    farmer: 'Register harvests and follow every batch you grow',
    collection: 'Receive, weigh and record produce at the center',
    transporter: 'Dispatch shipments and confirm deliveries',
    warehouse: 'Store batches and monitor storage conditions',
    distributor: 'Move stored produce into the retail network',
    retailer: 'Receive produce and make it available to consumers',
  };

  var Auth = {
    user: null,
    network: null,
    _notificationTimer: null,
  };

  Auth.home = function (role) {
    return HOME[role] || '/login';
  };

  Auth.roleSubtitle = function (role) {
    return ROLE_SUBTITLES[role] || '';
  };

  Auth.logout = function (ask) {
    var doLogout = function () {
      API.clearSession();
      window.location.href = '/login';
    };
    if (!ask) {
      doLogout();
      return;
    }
    UI.confirm({
      title: 'Sign out?',
      message: 'You will need to sign in again to record supply-chain events.',
      confirmText: 'Sign out',
      icon: 'bi-box-arrow-right',
    }).then(function (confirmed) {
      if (confirmed) doLogout();
    });
  };

  /**
   * Ensures a valid session and (optionally) one of the allowed roles.
   * Redirects unauthenticated users to /login and wrong-role users to their
   * own dashboard. Returns the user, or null when a redirect was started.
   */
  Auth.guard = async function (allowedRoles) {
    var token = API.getToken();
    if (!token) {
      var next = encodeURIComponent(window.location.pathname + window.location.search);
      window.location.href = '/login?next=' + next;
      return null;
    }
    var cached = API.getUser();
    if (cached && cached.role) Auth.user = cached;

    var response;
    try {
      response = await API.get('/auth/profile');
    } catch (error) {
      if (error.status === 401) return null;
      UI.toast(error.message, 'error');
      return null;
    }

    var user = response.data && response.data.user ? response.data.user : null;
    if (!user) {
      API.clearSession();
      window.location.href = '/login';
      return null;
    }
    user.unreadNotifications = response.data.unreadNotifications || 0;
    Auth.user = user;
    API.setUser(user);

    if (allowedRoles && allowedRoles.length && allowedRoles.indexOf(user.role) === -1) {
      UI.toast('Your account does not have access to that dashboard.', 'warning');
      window.location.replace(Auth.home(user.role));
      return null;
    }
    return user;
  };

  Auth.refreshUser = async function () {
    try {
      var response = await API.get('/auth/profile');
      var user = response.data.user;
      user.unreadNotifications = response.data.unreadNotifications || 0;
      Auth.user = user;
      API.setUser(user);
      return user;
    } catch (error) {
      return Auth.user;
    }
  };

  /* ---------------------------------------------------------------------- */
  /* Shell                                                                  */
  /* ---------------------------------------------------------------------- */

  function brandMarkup() {
    return (
      '<a class="brand" href="/" title="AgriChain home">' +
      '<img src="/assets/logo.svg" alt="AgriChain logo">' +
      '<span>AgriChain<small>Farm to fork ledger</small></span></a>'
    );
  }

  function navMarkup(nav) {
    return nav
      .map(function (item) {
        return (
          '<button type="button" class="sidebar-link" data-panel="' + UI.escape(item.panel) + '">' +
          '<i class="bi ' + UI.escape(item.icon || 'bi-grid') + '"></i>' +
          '<span>' + UI.escape(item.label) + '</span></button>'
        );
      })
      .join('');
  }

  function notificationMarkup() {
    return (
      '<div class="dropdown notification-toggle">' +
      '<button class="btn btn-ghost btn-icon" type="button" data-bs-toggle="dropdown" data-bs-auto-close="outside" aria-label="Notifications" id="notification-button">' +
      '<i class="bi bi-bell" style="font-size:1.05rem"></i>' +
      '<span class="notification-dot d-none" id="notification-dot"></span></button>' +
      '<div class="dropdown-menu dropdown-menu-end notification-menu">' +
      '<div class="head"><strong>Notifications</strong>' +
      '<button type="button" class="btn btn-ghost btn-sm" id="mark-all-read" style="font-size:.7rem">Mark all read</button></div>' +
      '<div class="list" id="notification-list">' +
      '<div class="p-3 text-muted-sm">Loading…</div>' +
      '</div></div></div>'
    );
  }

  function userMenuMarkup(user) {
    return (
      '<div class="dropdown">' +
      '<button class="user-menu-btn" type="button" data-bs-toggle="dropdown" aria-label="Account menu">' +
      '<span class="avatar">' + UI.escape(UI.initials(user.name)) + '</span>' +
      '<span class="d-none d-md-block"><span class="name" data-user-name>' + UI.escape(user.name) + '</span>' +
      '<span class="role" data-user-role>' + UI.escape(user.roleLabel || UI.roleLabel(user.role)) + '</span></span>' +
      '<i class="bi bi-chevron-down" style="font-size:.65rem;color:var(--muted)"></i></button>' +
      '<ul class="dropdown-menu dropdown-menu-end">' +
      '<li><h6 class="dropdown-header" style="font-size:.68rem">' + UI.escape(user.email) + '</h6></li>' +
      '<li><button type="button" class="dropdown-item" id="menu-profile"><i class="bi bi-person me-2"></i>My profile</button></li>' +
      '<li><button type="button" class="dropdown-item" id="menu-wallet"><i class="bi bi-wallet2 me-2"></i>Wallet & MetaMask</button></li>' +
      '<li><a class="dropdown-item" href="/" target="_blank" rel="noopener"><i class="bi bi-globe2 me-2"></i>Public website</a></li>' +
      '<li><hr class="dropdown-divider"></li>' +
      '<li><button type="button" class="dropdown-item text-danger" id="menu-logout"><i class="bi bi-box-arrow-right me-2"></i>Sign out</button></li>' +
      '</ul></div>'
    );
  }

  Auth.renderShell = function (user, options) {
    options = options || {};
    var nav = options.nav || [];
    var sidebar = document.getElementById('sidebar');
    var topbar = document.getElementById('topbar');
    if (!sidebar || !topbar) return;

    sidebar.innerHTML =
      brandMarkup() +
      '<div class="sidebar-brand-sub">' + UI.escape(user.roleLabel || UI.roleLabel(user.role)) + ' workspace</div>' +
      '<div class="sidebar-section-label">Workspace</div>' +
      '<nav class="sidebar-nav" id="sidebar-nav">' + navMarkup(nav) + '</nav>' +
      '<div class="sidebar-section-label">Public</div>' +
      '<nav class="sidebar-nav">' +
      '<a class="sidebar-link" href="/" target="_blank" rel="noopener"><i class="bi bi-globe2"></i><span>Public website</span></a>' +
      '<a class="sidebar-link" href="/track" target="_blank" rel="noopener"><i class="bi bi-upc-scan"></i><span>Consumer verification</span></a>' +
      '</nav>' +
      '<div class="sidebar-footer"><div class="sidebar-user">' +
      '<span class="avatar">' + UI.escape(UI.initials(user.name)) + '</span>' +
      '<div class="sidebar-user-info"><strong>' + UI.escape(user.name) + '</strong>' +
      '<span>' + UI.escape(user.organization || user.roleLabel || '') + '</span></div>' +
      '<button type="button" class="sidebar-logout" id="sidebar-logout" title="Sign out" aria-label="Sign out">' +
      '<i class="bi bi-box-arrow-right"></i></button></div></div>';

    topbar.innerHTML =
      '<button class="btn btn-ghost btn-icon d-lg-none" type="button" id="sidebar-toggle" aria-label="Open navigation">' +
      '<i class="bi bi-list" style="font-size:1.2rem"></i></button>' +
      '<div class="topbar-title"><h1 data-page-title>' + UI.escape(options.title || 'Dashboard') + '</h1>' +
      '<span data-page-subtitle>' + UI.escape(options.subtitle || Auth.roleSubtitle(user.role)) + '</span></div>' +
      '<div class="topbar-actions">' +
      '<button type="button" class="wallet-chip" id="wallet-chip" title="Connect or update your wallet">' +
      '<i class="bi bi-wallet2"></i>' +
      '<span id="wallet-label">' + (user.walletAddress ? UI.escape(UI.shortAddress(user.walletAddress)) : 'Link wallet') + '</span></button>' +
      '<span class="badge-soft" id="chain-chip" title="Blockchain connection">' +
      '<i class="bi bi-link-45deg"></i><span>Checking chain…</span></span>' +
      notificationMarkup() +
      userMenuMarkup(user) +
      '</div>';

    var overlay = document.getElementById('sidebar-overlay');
    if (overlay) {
      overlay.addEventListener('click', function () {
        sidebar.classList.remove('open');
        overlay.classList.remove('show');
      });
    }

    var toggle = document.getElementById('sidebar-toggle');
    if (toggle) {
      toggle.addEventListener('click', function () {
        sidebar.classList.toggle('open');
        if (overlay) overlay.classList.toggle('show', sidebar.classList.contains('open'));
      });
    }

    var activate = function (panel, updateHash) {
      var item = nav.filter(function (entry) { return entry.panel === panel; })[0];
      if (!item) return;
      UI.$$('.panel').forEach(function (element) {
        element.classList.toggle('active', element.id === 'panel-' + panel);
      });
      UI.$$('#sidebar-nav [data-panel]').forEach(function (button) {
        button.classList.toggle('active', button.getAttribute('data-panel') === panel);
      });
      var titleEl = document.querySelector('[data-page-title]');
      var subtitleEl = document.querySelector('[data-page-subtitle]');
      if (titleEl) titleEl.textContent = item.title || item.label;
      if (subtitleEl) subtitleEl.textContent = item.subtitle || options.subtitle || Auth.roleSubtitle(user.role);
      sidebar.classList.remove('open');
      if (overlay) overlay.classList.remove('show');
      if (updateHash !== false) {
        try {
          history.replaceState(null, '', '#' + panel);
        } catch (error) {
          /* ignore */
        }
      }
      document.dispatchEvent(new CustomEvent('agrichain:panel', { detail: { panel: panel } }));
    };

    Auth.activatePanel = activate;

    UI.$$('#sidebar-nav [data-panel]').forEach(function (button) {
      button.addEventListener('click', function () {
        activate(button.getAttribute('data-panel'));
      });
    });

    var initial = window.location.hash ? window.location.hash.slice(1) : options.initialPanel || (nav[0] && nav[0].panel);
    activate(initial || (nav[0] && nav[0].panel), false);

    document.getElementById('menu-logout').addEventListener('click', function () {
      Auth.logout(true);
    });
    document.getElementById('sidebar-logout').addEventListener('click', function () {
      Auth.logout(true);
    });
    document.getElementById('menu-profile').addEventListener('click', function () {
      Auth.openProfile();
    });
    document.getElementById('menu-wallet').addEventListener('click', function () {
      Auth.openWallet();
    });
    document.getElementById('wallet-chip').addEventListener('click', function () {
      Auth.openWallet();
    });
    document.getElementById('mark-all-read').addEventListener('click', function () {
      Auth.markAllRead();
    });

    Auth.loadNotifications();
    if (Auth._notificationTimer) clearInterval(Auth._notificationTimer);
    Auth._notificationTimer = setInterval(Auth.loadNotifications, 60000);

    Auth.loadChainStatus();
    if (Auth._chainTimer) clearInterval(Auth._chainTimer);
    Auth._chainTimer = setInterval(Auth.loadChainStatus, 45000);
  };

  Auth.setUserDisplay = function (user) {
    Auth.user = user;
    API.setUser(user);
    UI.$$('[data-user-name]').forEach(function (el) { el.textContent = user.name; });
    UI.$$('[data-user-role]').forEach(function (el) { el.textContent = user.roleLabel || UI.roleLabel(user.role); });
    var wallet = document.getElementById('wallet-label');
    if (wallet) wallet.textContent = user.walletAddress ? UI.shortAddress(user.walletAddress) : 'Link wallet';
    var sidebarName = document.querySelector('.sidebar-user-info strong');
    if (sidebarName) sidebarName.textContent = user.name;
    var sidebarOrg = document.querySelector('.sidebar-user-info span');
    if (sidebarOrg) sidebarOrg.textContent = user.organization || user.roleLabel || '';
    UI.$$('.sidebar-user .avatar, .user-menu-btn .avatar').forEach(function (el) {
      el.textContent = UI.initials(user.name);
    });
  };

  /* ---------------------------------------------------------------------- */
  /* Profile + wallet                                                       */
  /* ---------------------------------------------------------------------- */

  Auth.openProfile = function () {
    var user = Auth.user;
    if (!user) return;
    UI.openForm({
      title: 'My profile',
      subtitle: 'Update the details shown on your supply-chain records',
      submitText: 'Save profile',
      fields: [
        { name: 'name', label: 'Full name', required: true, value: user.name, maxlength: 80, col: 6 },
        {
          name: 'email',
          label: 'Email (read only)',
          value: user.email,
          disabled: true,
          col: 6,
        },
        { name: 'organization', label: 'Organization / farm', value: user.organization || '', maxlength: 120, col: 6 },
        { name: 'phone', label: 'Phone', value: user.phone || '', maxlength: 20, col: 6 },
        { name: 'address', label: 'Address', value: user.address || '', maxlength: 250, col: 12 },
        {
          name: 'walletAddress',
          label: 'Blockchain wallet address (optional)',
          value: user.walletAddress || '',
          placeholder: '0x…',
          help: 'Your wallet is recorded as the responsible participant. Transactions are relayed by the application relayer.',
          pattern: '^0x[a-fA-F0-9]{40}$',
          col: 12,
        },
      ],
      onSubmit: async function (data) {
        var payload = {
          name: data.name,
          phone: data.phone,
          organization: data.organization,
          address: data.address,
          walletAddress: data.walletAddress || '',
        };
        var response = await API.put('/users/profile', payload);
        Auth.setUserDisplay(response.data);
        UI.toast('Your profile was updated.', 'success');
        return response;
      },
    });
  };

  Auth.openWallet = async function () {
    var user = Auth.user;
    if (!user) return;
    var address = user.walletAddress || '';

    if (window.ethereum) {
      try {
        var accounts = await window.ethereum.request({ method: 'eth_requestAccounts' });
        if (accounts && accounts.length) {
          address = accounts[0];
          UI.toast('MetaMask connected. Confirm to save this wallet.', 'success', 'Wallet found');
        }
      } catch (error) {
        if (error && error.code === 4001) {
          UI.toast('MetaMask connection was cancelled.', 'warning');
        } else {
          UI.toast((error && error.message) || 'MetaMask could not be reached.', 'warning');
        }
      }
    }

    UI.openForm({
      title: 'Blockchain wallet',
      subtitle: 'Link the wallet that represents you in supply-chain records',
      submitText: 'Save wallet',
      submitIcon: 'bi-wallet2',
      intro: window.ethereum
        ? 'MetaMask was detected. The connected account is pre-filled below — confirm to save it.'
        : 'MetaMask was not detected in this browser. You can paste any valid Ethereum address (for example a Hardhat account).',
      fields: [
        {
          name: 'walletAddress',
          label: 'Wallet address',
          value: address,
          placeholder: '0x0000000000000000000000000000000000000000',
          pattern: '^0x[a-fA-F0-9]{40}$',
          help: 'Optional. This is an identity label; the configured application relayer signs the actual transactions.',
          required: false,
        },
      ],
      onSubmit: async function (data) {
        if (data.walletAddress && !/^0x[a-fA-F0-9]{40}$/.test(data.walletAddress)) {
          throw new Error('Enter a valid 42-character Ethereum address (0x followed by 40 hex characters).');
        }
        var response = await API.put('/users/profile', { walletAddress: data.walletAddress || '' });
        Auth.setUserDisplay(response.data);
        UI.toast(data.walletAddress ? 'Wallet linked to your account.' : 'Wallet link removed.', 'success');
        return response;
      },
    });
  };

  /* ---------------------------------------------------------------------- */
  /* Notifications                                                          */
  /* ---------------------------------------------------------------------- */

  Auth.loadNotifications = async function () {
    if (!API.getToken()) return;
    try {
      var response = await API.get('/notifications', { limit: 20 });
      var items = response.data.items || [];
      var unread = response.data.unread || 0;
      var dot = document.getElementById('notification-dot');
      if (dot) dot.classList.toggle('d-none', unread === 0);
      var list = document.getElementById('notification-list');
      if (!list) return;
      if (!items.length) {
        list.innerHTML = '<div class="p-3 text-muted-sm text-center">No notifications yet.</div>';
        return;
      }
      list.innerHTML = items
        .map(function (item) {
          return (
            '<div class="notification-item ' + (item.read ? 'read' : 'unread') + '" data-notification="' + UI.escape(item._id) + '"' +
            (item.link ? ' data-link="' + UI.escape(item.link) + '"' : '') + ' role="button">' +
            '<span class="n-dot"></span><div><p>' + UI.escape(item.message) + '</p>' +
            '<small>' + UI.escape(UI.relativeTime(item.createdAt)) + '</small></div></div>'
          );
        })
        .join('');

      UI.$$('.notification-item', list).forEach(function (element) {
        element.addEventListener('click', async function () {
          var id = element.getAttribute('data-notification');
          var link = element.getAttribute('data-link');
          if (element.classList.contains('unread')) {
            try {
              await API.patch('/notifications/' + id + '/read');
              element.classList.remove('unread');
              element.classList.add('read');
            } catch (error) {
              /* non-blocking */
            }
          }
          if (link) window.location.href = link;
        });
      });
    } catch (error) {
      var list = document.getElementById('notification-list');
      if (list) list.innerHTML = '<div class="p-3 text-muted-sm">Could not load notifications.</div>';
    }
  };

  Auth.markAllRead = async function () {
    try {
      await API.patch('/notifications/read-all');
      UI.toast('All notifications marked as read.', 'success');
      Auth.loadNotifications();
    } catch (error) {
      UI.toast(error.message, 'error');
    }
  };

  /* ---------------------------------------------------------------------- */
  /* Blockchain status chip                                                 */
  /* ---------------------------------------------------------------------- */

  Auth.loadChainStatus = async function () {
    var chip = document.getElementById('chain-chip');
    if (!chip) return;
    try {
      var response = await API.get('/blockchain/status');
      var status = response.data;
      Auth.network = status;
      if (status.connected) {
        chip.className = 'badge-soft green';
        chip.innerHTML = '<i class="bi bi-link-45deg"></i><span>Chain ' + UI.escape(String(status.chainId)) + ' · block ' + UI.num(status.blockNumber, 0) + '</span>';
        chip.title = 'Connected to ' + (status.rpcUrl || 'the blockchain node') + ' — contract ' + status.contractAddress;
      } else {
        chip.className = 'badge-soft red';
        chip.innerHTML = '<i class="bi bi-exclamation-triangle"></i><span>Chain offline</span>';
        chip.title = status.error || 'Blockchain node is unreachable';
      }
    } catch (error) {
      chip.className = 'badge-soft red';
      chip.innerHTML = '<i class="bi bi-exclamation-triangle"></i><span>Chain offline</span>';
      chip.title = error.message;
    }
  };

  window.Auth = Auth;
})();
