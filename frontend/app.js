const state = {
  requests: [],
  quotes: [],
  orders: [],
  history: [],
};

const money = new Intl.NumberFormat('zh-CN', {
  style: 'currency',
  currency: 'CNY',
});

const $ = (selector) => document.querySelector(selector);

document.addEventListener('DOMContentLoaded', () => {
  const requiredDate = new Date();
  requiredDate.setDate(requiredDate.getDate() + 21);
  $('#request-form').requiredDate.value = requiredDate.toISOString().slice(0, 10);

  const validUntil = new Date();
  validUntil.setDate(validUntil.getDate() + 10);
  $('#quote-form').validUntil.value = validUntil.toISOString().slice(0, 10);

  document.querySelectorAll('.nav-item').forEach((button) => {
    button.addEventListener('click', () => {
      document.querySelectorAll('.nav-item').forEach((item) => item.classList.remove('active'));
      button.classList.add('active');
      document.getElementById(button.dataset.target)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  });

  $('#refresh-btn').addEventListener('click', loadOverview);
  $('#request-form').addEventListener('submit', createRequest);
  $('#quote-form').addEventListener('submit', createQuote);
  $('#edit-quote-form').addEventListener('submit', submitEditQuote);
  $('#edit-modal-close').addEventListener('click', closeEditModal);
  $('#edit-modal').addEventListener('click', (e) => {
    if (e.target === e.currentTarget) closeEditModal();
  });
  $('#history-close').addEventListener('click', closeHistory);
  $('#history-overlay').addEventListener('click', (e) => {
    if (e.target === e.currentTarget) closeHistory();
  });
  loadOverview();
});

async function loadOverview() {
  const data = await api('/api/overview');
  applyState(data);
  toast('数据已刷新');
}

async function createRequest(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const payload = {
    itemName: form.itemName.value.trim(),
    quantity: Number(form.quantity.value),
    unit: form.unit.value.trim(),
    budgetCents: toCents(form.budget.value),
    requiredDate: form.requiredDate.value,
    requester: form.requester.value.trim(),
    note: form.note.value.trim(),
  };
  const data = await api('/api/requests', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  applyState(data);
  form.reset();
  toast('询价单已创建');
}

async function createQuote(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const requestId = form.requestId.value;
  if (!requestId) {
    toast('请先选择询价单');
    return;
  }
  const payload = {
    supplierName: form.supplierName.value.trim(),
    unitPriceCents: toCents(form.unitPrice.value),
    freightCents: toCents(form.freight.value),
    leadDays: Number(form.leadDays.value),
    paymentTerms: form.paymentTerms.value.trim(),
    validUntil: form.validUntil.value,
    remark: form.remark.value.trim(),
  };
  const data = await api(`/api/requests/${requestId}/quotes`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  applyState(data);
  toast('报价已保存');
}

async function createOrder(requestId, quoteId) {
  const data = await api(`/api/requests/${requestId}/orders`, {
    method: 'POST',
    body: JSON.stringify({ quoteId }),
  });
  applyState(data);
  toast('采购订单已生成');
}

async function api(path, options = {}) {
  const response = await fetch(path, {
    headers: { 'Content-Type': 'application/json' },
    ...options,
  });
  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.error || 'request failed');
  }
  return data;
}

function applyState(data) {
  state.requests = data.requests || [];
  state.quotes = data.quotes || [];
  state.orders = data.orders || [];
  state.history = data.history || [];
  renderMetrics();
  renderSelects();
  renderRequests();
}

function renderMetrics() {
  const openRequests = state.requests.filter((item) => item.status === 'quoting').length;
  const quoteCount = state.quotes.length;
  const orderCount = state.orders.length;
  const totalSpend = state.orders.reduce((sum, order) => sum + order.totalCents, 0);
  $('#metrics').innerHTML = [
    metric('待比价询价单', openRequests),
    metric('已收报价', quoteCount),
    metric('已生成订单', orderCount),
    metric('订单金额', formatCents(totalSpend)),
  ].join('');
}

function metric(label, value) {
  return `<div class="metric"><span>${escapeHTML(label)}</span><strong>${escapeHTML(String(value))}</strong></div>`;
}

function renderSelects() {
  const quoting = state.requests.filter((item) => item.status === 'quoting');
  $('#quote-request-select').innerHTML = quoting.length
    ? quoting.map((request) => `<option value="${request.id}">${escapeHTML(request.itemName)} · ${request.quantity}${escapeHTML(request.unit)}</option>`).join('')
    : '<option value="">暂无可报价询价单</option>';
}

function renderRequests() {
  if (!state.requests.length) {
    $('#request-list').innerHTML = '<div class="empty">暂无询价单。</div>';
    return;
  }
  $('#request-list').innerHTML = state.requests.map(renderRequestCard).join('');
  document.querySelectorAll('[data-order]').forEach((button) => {
    button.addEventListener('click', () => {
      createOrder(button.dataset.requestId, button.dataset.quoteId).catch((error) => toast(error.message));
    });
  });
  document.querySelectorAll('[data-edit-quote]').forEach((button) => {
    button.addEventListener('click', () => {
      openEditModal(button.dataset.editQuote);
    });
  });
  document.querySelectorAll('[data-history-quote]').forEach((button) => {
    button.addEventListener('click', () => {
      openHistory(button.dataset.historyQuote);
    });
  });
}

function renderRequestCard(request) {
  const quotes = state.quotes.filter((quote) => quote.requestId === request.id);
  const order = state.orders.find((item) => item.requestId === request.id);
  const statusBadge = order
    ? `<span class="badge done">已下单 ${escapeHTML(order.orderNo)}</span>`
    : '<span class="badge warn">报价中</span>';
  return `
    <article class="request-card">
      <div class="request-head">
        <div>
          <h3>${escapeHTML(request.itemName)}</h3>
          <div class="request-meta">
            <span class="badge">${request.quantity}${escapeHTML(request.unit)}</span>
            <span class="badge">预算 ${formatCents(request.budgetCents)}</span>
            <span class="badge">需求 ${escapeHTML(request.requiredDate)}</span>
            <span class="badge">申请 ${escapeHTML(request.requester)}</span>
            ${statusBadge}
          </div>
        </div>
        <div>${quotes.length} 家报价</div>
      </div>
      ${quotes.length ? renderQuoteTable(request, quotes, order) : '<div class="empty">尚未录入供应商报价。</div>'}
    </article>
  `;
}

function renderQuoteTable(request, quotes, order) {
  return `
    <table class="quote-table">
      <thead>
        <tr>
          <th>供应商</th>
          <th>单价</th>
          <th>运费</th>
          <th>总价</th>
          <th>交期</th>
          <th>付款</th>
          <th>操作</th>
        </tr>
      </thead>
      <tbody>
        ${quotes.map((quote) => {
          const locked = quote.isLocked || (order && order.quoteId === quote.id);
          const hasHistory = state.history.some((h) => h.quoteId === quote.id);
          return `
          <tr>
            <td>${escapeHTML(quote.supplierName)} ${quote.isRecommended ? '<span class="badge done">推荐</span>' : ''}</td>
            <td>${formatCents(quote.unitPriceCents)}</td>
            <td>${formatCents(quote.freightCents)}</td>
            <td><strong>${formatCents(quote.totalCents)}</strong></td>
            <td>${quote.leadDays} 天</td>
            <td>${escapeHTML(quote.paymentTerms)}</td>
            <td class="action-cell">
              <button class="edit-button" data-edit-quote="${quote.id}" ${locked ? 'disabled title="报价已关联订单，禁止编辑"' : ''}>
                ${locked ? '已锁定' : '编辑'}
              </button>
              <button class="history-button" data-history-quote="${quote.id}" ${!hasHistory ? 'disabled' : ''}>
                历史
              </button>
              <button class="order-button" data-order data-request-id="${request.id}" data-quote-id="${quote.id}" ${order ? 'disabled' : ''}>
                ${order ? '已下单' : '下单'}
              </button>
            </td>
          </tr>`;
        }).join('')}
      </tbody>
    </table>
  `;
}

function formatCents(cents) {
  return money.format((Number(cents) || 0) / 100);
}

function toCents(value) {
  return Math.round(Number(value || 0) * 100);
}

function toast(message) {
  const el = $('#toast');
  el.textContent = message;
  el.classList.add('show');
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => el.classList.remove('show'), 1800);
}

function openEditModal(quoteId) {
  const quote = state.quotes.find((q) => q.id === quoteId);
  if (!quote) return;
  $('#edit-quoteId').value = quote.id;
  $('#edit-unitPrice').value = (quote.unitPriceCents / 100).toFixed(2);
  $('#edit-freight').value = (quote.freightCents / 100).toFixed(2);
  $('#edit-leadDays').value = quote.leadDays;
  $('#edit-paymentTerms').value = quote.paymentTerms;
  $('#edit-validUntil').value = quote.validUntil;
  $('#edit-remark').value = quote.remark;
  $('#edit-operator').value = '';
  $('#edit-modal').classList.add('show');
}

function closeEditModal() {
  $('#edit-modal').classList.remove('show');
}

async function submitEditQuote(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const quoteId = form.quoteId.value;
  const payload = {
    unitPriceCents: toCents(form.unitPrice.value),
    freightCents: toCents(form.freight.value),
    leadDays: Number(form.leadDays.value),
    paymentTerms: form.paymentTerms.value.trim(),
    validUntil: form.validUntil.value,
    remark: form.remark.value.trim(),
    operator: form.operator.value.trim(),
  };
  try {
    const data = await api(`/api/quotes/${quoteId}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
    applyState(data);
    closeEditModal();
    toast('报价修改已保存');
  } catch (error) {
    toast(error.message);
  }
}

async function openHistory(quoteId) {
  try {
    const entries = await api(`/api/quotes/${quoteId}/history`);
    renderHistory(quoteId, entries);
    $('#history-overlay').classList.add('show');
  } catch (error) {
    toast(error.message);
  }
}

function closeHistory() {
  $('#history-overlay').classList.remove('show');
}

function renderHistory(quoteId, entries) {
  const quote = state.quotes.find((q) => q.id === quoteId);
  const supplierName = quote ? quote.supplierName : '';
  if (!entries.length) {
    $('#history-list').innerHTML = `<div class="empty">该报价暂无修改历史记录。</div>`;
    return;
  }
  $('#history-list').innerHTML = entries.map((entry) => `
    <div class="history-entry">
      <div class="history-entry-head">
        <span class="history-operator">${escapeHTML(entry.operator)}</span>
        <span class="history-time">${formatTime(entry.changedAt)}</span>
      </div>
      <div class="history-changes">
        ${entry.changes.map((c) => `
          <div class="history-change">
            <span class="change-field">${escapeHTML(c.label)}</span>
            <span class="change-before">${formatFieldValue(c.field, c.before)}</span>
            <span class="change-arrow">&rarr;</span>
            <span class="change-after">${formatFieldValue(c.field, c.after)}</span>
          </div>
        `).join('')}
      </div>
    </div>
  `).join('');
}

function formatFieldValue(field, value) {
  if (field === 'unitPriceCents' || field === 'freightCents') {
    return formatCents(Number(value));
  }
  return escapeHTML(value);
}

function formatTime(iso) {
  const d = new Date(iso);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function escapeHTML(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');
}
