const WORKER_URL = 'https://xk-online-shop.kledistanaj353.workers.dev/api/reviews';

(() => {
  const STORAGE_KEY = 'xk-online-shop-bag';
  const bag = loadBag();
  const productPhotos = {
    'Sol Table Lamp': 'photo-1507473885765-e6ed057f782c',
    'The Weekend Tote': 'photo-1590874103328-eac38a683ce7',
    'Sunday Ceramic Set': 'photo-1493106641515-6b5631de4bb9',
    'Pocket Bluetooth Speaker': 'photo-1608043152269-423dbba4e7e1',
    'Cloud Nine Throw': 'photo-1600210492486-724fe5c67fb0',
    'Sunday Scented Candle': 'photo-1603006905003-be475563bc59',
    'Ripple Glass Bottle': 'photo-1602143407151-7111542de6e8',
    'Drift Wireless Headphones': 'photo-1505740420928-5e560c06d30e',
    'Sunday Morning Vase': 'photo-1578500494198-246f612d3b3d'
  };

  function loadBag() {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
      return Array.isArray(saved) ? saved : [];
    } catch {
      return [];
    }
  }

  function saveBag() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(bag));
  }

  function formatMoney(value) {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: 'USD'
    }).format(value);
  }

  function getProduct(card) {
    const title = card.querySelector('h3')?.textContent.trim();
    const price = Number(card.querySelector('.price strong')?.textContent.replace(/[^0-9.]/g, ''));
    const image = card.querySelector('.product-image img')?.getAttribute('src');

    if (!title || !Number.isFinite(price) || !image) return null;

    return {
      id: title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, ''),
      name: title,
      price,
      image
    };
  }

  function itemCount() {
    return bag.reduce((total, item) => total + item.quantity, 0);
  }

  function updateCount() {
    document.querySelectorAll('.cart-count').forEach((count) => {
      count.textContent = itemCount();
    });
    document.querySelectorAll('.cart-link').forEach((link) => {
      link.setAttribute('aria-label', `Shopping bag, ${itemCount()} items`);
    });
  }

  function showConfirmation(name) {
    let toast = document.querySelector('.bag-toast');
    if (!toast) {
      toast = document.createElement('div');
      toast.className = 'bag-toast';
      toast.setAttribute('role', 'status');
      document.body.append(toast);
    }
    toast.textContent = `${name} added to your bag`;
    toast.classList.add('is-visible');
    window.clearTimeout(showConfirmation.timer);
    showConfirmation.timer = window.setTimeout(() => {
      toast.classList.remove('is-visible');
    }, 2400);
  }

  function addItem(product) {
    const existing = bag.find((item) => item.id === product.id);
    if (existing) {
      existing.quantity += 1;
    } else {
      bag.push({ ...product, quantity: 1 });
    }
    saveBag();
    updateCount();
    renderBag();
    showConfirmation(product.name);
  }

  function updateQuantity(id, change) {
    const item = bag.find((entry) => entry.id === id);
    if (!item) return;
    item.quantity += change;
    if (item.quantity < 1) {
      bag.splice(bag.indexOf(item), 1);
    }
    saveBag();
    updateCount();
    renderBag();
  }

  function removeItem(id) {
    const index = bag.findIndex((item) => item.id === id);
    if (index === -1) return;
    bag.splice(index, 1);
    saveBag();
    updateCount();
    renderBag();
  }

  function createBagDrawer() {
    const drawer = document.createElement('div');
    drawer.className = 'bag-drawer';
    drawer.innerHTML = `
      <div class="bag-backdrop" data-bag-close></div>
      <aside class="bag-panel" aria-label="Shopping bag" aria-hidden="true">
        <div class="bag-header">
          <div><span class="eyebrow">YOUR GOOD FINDS</span><h2>Shopping bag</h2></div>
          <button type="button" class="bag-close" data-bag-close aria-label="Close shopping bag">×</button>
        </div>
        <div class="bag-items"></div>
        <div class="bag-summary">
          <div><span>Subtotal</span><strong data-bag-subtotal>$0.00</strong></div>
          <div><span>Shipping</span><strong>Free</strong></div>
          <div class="bag-total"><span>Total</span><strong data-bag-total>$0.00</strong></div>
          <button type="button" class="button button-primary bag-checkout" disabled>Checkout coming soon</button>
        </div>
      </aside>`;
    document.body.append(drawer);
    drawer.querySelectorAll('[data-bag-close]').forEach((control) => {
      control.addEventListener('click', closeBag);
    });
    return drawer;
  }

  function renderBag() {
    const drawer = document.querySelector('.bag-drawer') || createBagDrawer();
    const itemsContainer = drawer.querySelector('.bag-items');
    const subtotal = bag.reduce((total, item) => total + item.price * item.quantity, 0);

    if (!bag.length) {
      itemsContainer.innerHTML = '<div class="bag-empty"><span>♡</span><h3>Your bag is empty</h3><p>Add a thoughtful find and it will appear here.</p></div>';
    } else {
      itemsContainer.innerHTML = bag.map((item) => `
        <article class="bag-item">
          <img src="${item.image}" alt="${item.name}" width="88" height="88">
          <div class="bag-item-copy">
            <h3>${item.name}</h3>
            <strong>${formatMoney(item.price)}</strong>
            <div class="quantity-control" aria-label="Quantity for ${item.name}">
              <button type="button" data-quantity="-1" data-id="${item.id}" aria-label="Decrease ${item.name} quantity">−</button>
              <span>${item.quantity}</span>
              <button type="button" data-quantity="1" data-id="${item.id}" aria-label="Increase ${item.name} quantity">+</button>
            </div>
          </div>
          <button type="button" class="bag-remove" data-remove="${item.id}" aria-label="Remove ${item.name}">Remove</button>
        </article>`).join('');
    }

    drawer.querySelector('[data-bag-subtotal]').textContent = formatMoney(subtotal);
    drawer.querySelector('[data-bag-total]').textContent = formatMoney(subtotal);
    drawer.querySelector('.bag-summary').hidden = !bag.length;

    itemsContainer.querySelectorAll('[data-quantity]').forEach((button) => {
      button.addEventListener('click', () => updateQuantity(button.dataset.id, Number(button.dataset.quantity)));
    });
    itemsContainer.querySelectorAll('[data-remove]').forEach((button) => {
      button.addEventListener('click', () => removeItem(button.dataset.remove));
    });
  }

  function openBag() {
    const drawer = document.querySelector('.bag-drawer') || createBagDrawer();
    renderBag();
    drawer.classList.add('is-open');
    drawer.querySelector('.bag-panel').setAttribute('aria-hidden', 'false');
    document.body.classList.add('bag-open');
  }

  function closeBag() {
    const drawer = document.querySelector('.bag-drawer');
    if (!drawer) return;
    drawer.classList.remove('is-open');
    drawer.querySelector('.bag-panel').setAttribute('aria-hidden', 'true');
    document.body.classList.remove('bag-open');
  }

  function setupBag() {
    setupProductCards();
    document.querySelectorAll('.cart-link').forEach((link) => {
      link.addEventListener('click', (event) => {
        event.preventDefault();
        openBag();
      });
    });

    document.querySelectorAll('.product-card').forEach((card) => {
      const button = card.querySelector('.add-button');
      if (!button) return;
      button.addEventListener('click', (event) => {
        event.preventDefault();
        const product = getProduct(card);
        if (product) addItem(product);
      });
    });

    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') closeBag();
    });
    updateCount();
    renderBag();
  }

  function setupProductCards() {
    document.querySelectorAll('.product-card').forEach((card) => {
      const name = card.querySelector('h3')?.textContent.trim();
      const imageLink = card.querySelector('.product-image');
      if (name && productPhotos[name] && imageLink) {
        const overlays = [...imageLink.querySelectorAll('.discount-tag, .wish, .image-label')];
        const image = document.createElement('img');
        image.src = `https://images.unsplash.com/${productPhotos[name]}?auto=format&fit=crop&w=900&h=900&q=85`;
        image.alt = name;
        image.loading = 'lazy';
        imageLink.replaceChildren(...overlays, image);
      }
      const category = card.querySelector('.product-category')?.textContent.trim().toLowerCase();
      if (category) {
        const sectionId = category.includes('tech') ? 'tech-products'
          : category.includes('living') ? 'living-products'
            : category.includes('go') || category.includes('accessories') ? 'go-products' : 'home-products';
        if (!document.getElementById(sectionId)) card.id = sectionId;
      }
      let button = card.querySelector('.add-button');
      if (!button) {
        button = document.createElement('button');
        button.type = 'button';
        button.className = 'add-button';
        button.innerHTML = 'Add to bag <span>+</span>';
        card.append(button);
      } else {
        button.replaceWith(Object.assign(document.createElement('button'), {
          type: 'button', className: 'add-button', innerHTML: button.innerHTML
        }));
      }
    });
  }

  function setupShopControls() {
    const cards = [...document.querySelectorAll('.shop-content .product-card')];
    if (!cards.length) return;
    const search = document.querySelector('.search-box input');
    const sort = document.querySelector('.sort-select select');
    const priceChecks = [...document.querySelectorAll('.filter-group:nth-of-type(3) input')];
    const dealsCheck = document.querySelector('.filter-group:nth-of-type(4) input');
    const result = document.querySelector('.result-total');
    const apply = () => {
      const query = (search?.value || new URLSearchParams(location.search).get('q') || '').trim().toLowerCase();
      const selectedPrices = priceChecks.filter((input) => input.checked).map((input) => input.parentElement.textContent.trim());
      cards.forEach((card) => {
        const name = card.querySelector('h3')?.textContent.toLowerCase() || '';
        const category = card.querySelector('.product-category')?.textContent.toLowerCase() || '';
        const price = Number(card.querySelector('.price strong')?.textContent.replace(/[^0-9.]/g, ''));
        const matchesPrice = !selectedPrices.length || selectedPrices.some((range) => range.includes('Under') ? price < 50 : range.includes('100') ? price >= 100 : price >= 50 && price < 100);
        card.hidden = !(name.includes(query) || category.includes(query)) || !matchesPrice || (!!dealsCheck?.checked && !card.querySelector('.discount-tag'));
      });
      if (result) result.textContent = `${cards.filter((card) => !card.hidden).length} thoughtful finds`;
    };
    search?.addEventListener('input', apply);
    if (search && new URLSearchParams(location.search).has('q')) search.value = new URLSearchParams(location.search).get('q');
    [...priceChecks, ...(dealsCheck ? [dealsCheck] : [])].forEach((input) => input.addEventListener('change', apply));
    sort?.addEventListener('change', () => {
      const grid = cards[0].parentElement;
      const sorted = [...cards].sort((a, b) => {
        const pa = Number(a.querySelector('.price strong').textContent.replace(/[^0-9.]/g, ''));
        const pb = Number(b.querySelector('.price strong').textContent.replace(/[^0-9.]/g, ''));
        return sort.selectedIndex === 1 ? pa - pb : sort.selectedIndex === 2 ? pb - pa : cards.indexOf(a) - cards.indexOf(b);
      });
      sorted.forEach((card) => grid.append(card));
    });
    apply();
  }

  function setupReviewForm() {
    const form = document.querySelector('#review-form');
    if (!form) return;
    const status = form.querySelector('.form-status');
    const endpoint = WORKER_URL;
    const submitButton = form.querySelector('[type="submit"]');
    let requestId = crypto.randomUUID();

    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      if (submitButton.disabled) return;
      status.className = 'form-status';
      status.textContent = '';

      if (!form.checkValidity()) {
        form.reportValidity();
        status.textContent = 'Please complete every required field.';
        status.classList.add('is-error');
        return;
      }

      if (endpoint.includes('YOUR-WORKER')) {
        status.textContent = 'Review notifications are not configured yet. Set the Worker URL in the review form configuration.';
        status.classList.add('is-warning');
        return;
      }

      submitButton.disabled = true;
      submitButton.textContent = 'Submitting...';

      try {
        const fields = Object.fromEntries(new FormData(form).entries());
        const response = await fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({ ...fields, requestId })
        });

        const result = await response.json().catch(() => ({}));
        if (!response.ok || result.ok !== true) throw new Error(result.error || 'Submission failed');
        form.reset();
        requestId = crypto.randomUUID();
        status.textContent = result.duplicate
          ? 'This review was already delivered to our team. Thank you!'
          : 'Thank you! Your review has been sent to our team.';
        status.classList.add('is-success');
      } catch (error) {
        status.textContent = error.message === 'Failed to fetch'
          ? 'We could not reach the review service. Please try again shortly.'
          : `We could not submit your review: ${error.message}`;
        status.classList.add('is-error');
      } finally {
        submitButton.disabled = false;
        submitButton.textContent = 'Submit Review';
      }
    });
  }

  setupBag();
  setupShopControls();
  setupReviewForm();
})();
