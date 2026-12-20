/* ==========================================================================
   Landing page
   ========================================================================== */
(function () {
  'use strict';

  var verifyForm = document.getElementById('verify-form');
  var verifyInput = document.getElementById('verify-input');

  function goToTrack(produceId) {
    var id = UI.extractProduceId(produceId);
    if (!id) {
      verifyInput.classList.add('is-invalid');
      UI.toast('Enter a valid Produce ID such as AGRI-2026-AB12CD, or scan the QR label.', 'warning');
      verifyInput.focus();
      return;
    }
    verifyInput.classList.remove('is-invalid');
    window.location.href = '/track/' + encodeURIComponent(id);
  }

  if (verifyForm) {
    verifyForm.addEventListener('submit', function (event) {
      event.preventDefault();
      goToTrack(verifyInput.value);
    });
    verifyInput.addEventListener('input', function () {
      verifyInput.classList.remove('is-invalid');
    });
  }

  var scanButton = document.getElementById('verify-scan');
  if (scanButton) {
    scanButton.addEventListener('click', function () {
      UI.openScanner(goToTrack);
    });
  }

  document.querySelectorAll('[data-demo-email]').forEach(function (button) {
    button.addEventListener('click', function () {
      window.location.href = '/login?email=' + encodeURIComponent(button.getAttribute('data-demo-email'));
    });
  });

  document.getElementById('year').textContent = new Date().getFullYear();

  async function loadStats() {
    try {
      var response = await API.get('/public/stats');
      var data = response.data;
      document.getElementById('stat-batches').textContent = UI.num(data.blockchain.totalBatches ?? data.batches, 0);
      document.getElementById('stat-events').textContent = UI.num(data.blockchain.totalEvents ?? data.onChainEvents, 0);
      document.getElementById('stat-farmers').textContent = UI.num(data.farmers, 0);
      document.getElementById('stat-completed').textContent = UI.num(data.completed, 0);

      var chain = data.blockchain || {};
      var live = document.getElementById('chain-live');
      if (live) {
        live.innerHTML = chain.connected
          ? '<span class="dot"></span>Chain connected · block ' + UI.num(chain.blockNumber, 0)
          : '<span class="dot" style="background:#f08b7f"></span>Chain unavailable';
      }
      document.getElementById('chain-network').textContent = 'Hardhat · ' + (chain.chainId || 31337);
      document.getElementById('chain-connection').textContent = chain.connected ? 'Connected · live' : 'Unavailable';
      document.getElementById('chain-block').textContent = chain.blockNumber !== null && chain.blockNumber !== undefined ? '#' + UI.num(chain.blockNumber, 0) : '—';
      document.getElementById('chain-events').textContent = UI.num(chain.totalEvents, 0);
      var address = chain.contractAddress || '—';
      var addressEl = document.getElementById('chain-address');
      addressEl.textContent = address;
      var copyButton = document.getElementById('copy-contract');
      if (address !== '—') copyButton.setAttribute('data-copy', address);

      var heroContract = document.getElementById('hero-contract');
      heroContract.textContent = address === '—' ? 'Contract not deployed' : UI.shortHash(address, 8);
      if (address !== '—') heroContract.setAttribute('title', address);
    } catch (error) {
      var live = document.getElementById('chain-live');
      if (live) live.innerHTML = '<span class="dot" style="background:#f08b7f"></span>Chain unavailable';
      document.getElementById('chain-connection').textContent = 'Unavailable';
      document.getElementById('hero-contract').textContent = 'Backend not reachable';
      var activity = document.getElementById('hero-activity');
      if (activity) {
        activity.innerHTML =
          '<div class="hero-journey-row"><span class="hero-journey-icon"><i class="bi bi-plug"></i></span>' +
          '<div class="flex-grow-1"><strong>Start the backend and Hardhat node</strong>' +
          '<small>Run npm start and npm run chain, then seed the demo data</small></div></div>';
      }
    }
  }

  async function loadFeatured() {
    try {
      var response = await API.get('/public/featured');
      var featured = response.data;
      if (!featured) return;

      var card = document.getElementById('featured-batch');
      card.style.display = 'block';
      card.style.background = 'var(--green-50)';
      card.style.border = '1px solid var(--line)';
      card.style.borderRadius = '14px';
      card.style.padding = '.8rem 1rem';
      document.getElementById('featured-qr').src = UI.qrUrl(featured.produceId, 150);
      document.getElementById('featured-name').textContent = featured.name;
      document.getElementById('featured-id').textContent = featured.produceId;
      document.getElementById('featured-link').href = '/track/' + encodeURIComponent(featured.produceId);
      document.getElementById('hero-featured-link').href = '/track/' + encodeURIComponent(featured.produceId);
      var footerLink = document.getElementById('footer-featured');
      if (footerLink) footerLink.href = '/track/' + encodeURIComponent(featured.produceId);

      var track = await API.get('/products/track/' + encodeURIComponent(featured.produceId));
      var events = (track.data.events || []).slice(-4).reverse();
      var activity = document.getElementById('hero-activity');
      if (!events.length) {
        activity.innerHTML =
          '<div class="hero-journey-row"><span class="hero-journey-icon"><i class="bi bi-hourglass"></i></span>' +
          '<div class="flex-grow-1"><strong>Journey is being recorded…</strong><small>Refresh in a moment</small></div></div>';
        return;
      }
      activity.innerHTML = events
        .map(function (event) {
          return (
            '<a class="hero-journey-row" href="/track/' + encodeURIComponent(featured.produceId) + '" style="text-decoration:none">' +
            '<span class="hero-journey-icon"><i class="bi ' + UI.stageIcon(event.stage) + '"></i></span>' +
            '<div class="flex-grow-1"><strong>' + UI.escape(UI.stageLabel(event.stage)) + ' · ' +
            UI.escape(event.responsibleOrganization || event.responsibleName || '') + '</strong>' +
            '<small>' + UI.escape(UI.date(event.occurredAt)) + ' · ' + UI.escape(event.location || '') + '</small></div>' +
            '<div class="text-end"><div class="hero-qty">' + UI.num(event.updatedQuantity) + ' kg</div>' +
            '<div class="hash">' + UI.escape(UI.shortHash(event.txHash, 6)) + '</div></div></a>'
          );
        })
        .join('');
    } catch (error) {
      /* The landing page still works without a featured batch. */
    }
  }

  loadStats();
  loadFeatured();
})();
