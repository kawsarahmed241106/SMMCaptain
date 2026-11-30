(() => {
  'use strict';
  const client = window.smmSupabaseBootstrap;
  const $ = id => document.getElementById(id);
  const status = $('ordersStatus');
  const list = $('ordersList');
  const statusNav = $('ordersStatusNav');
  const budgetSummary = $('orderBudgetSummary');
  const customScheduleForm = $('customScheduleForm');
  const customScheduleList = $('customScheduleList');
  const customScheduleTabs = $('customScheduleTabs');
  const invoiceForm = $('invoiceForm');
  let customScheduledMessages = [];
  let activeCustomMessageStatus = 'scheduled';
  const orderManagementView = $('orderManagementView');
  const customScheduleView = $('customScheduleView');
  const invoiceView = $('invoiceView');
  const orderSearchForm = $('orderSearchForm');
  const orderSearchInput = $('orderSearchInput');
  const searchOrdersButton = $('searchOrdersButton');
  const deleteDialog = $('deleteOrderDialog');
  const deleteForm = $('deleteOrderForm');
  const deletePassword = $('deleteOrderPassword');
  const deleteOrderLabel = $('deleteOrderLabel');
  const deleteError = $('deleteOrderError');
  const offlineDialog = $('offlineOrderDialog');
  const offlineForm = $('offlineOrderForm');
  const offlineError = $('offlineOrderError');
  const saveOfflineButton = $('saveOfflineOrder');
  const editDialog = $('editOrderDialog');
  const editForm = $('editOrderForm');
  const editError = $('editOrderError');
  const saveEditButton = $('saveEditOrder');
  let orderPendingEdit = null;
  let editMessageTemplateValue = '';
  let reloadSessionCleared = false;
  let adminEmail = '';
  let orderPendingDelete = null;
  let deleteButtonPending = null;
  let orderGroups = new Map();
  let activeOrderStatus = null;

  const setStatus = (message, isError = false) => {
    status.textContent = message;
    status.hidden = !message;
    status.classList.toggle('notice-error', isError);
  };
  const addText = (parent, tag, text, className) => {
    const element = document.createElement(tag);
    element.textContent = text ?? '';
    if (className) element.className = className;
    parent.append(element);
    return element;
  };
  const formatDate = value => new Intl.DateTimeFormat('en-GB', {
    dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Dhaka'
  }).format(new Date(value)) + ' (Bangladesh time)';
  const formatInvoiceNumber = value => new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 }).format(Number(value) || 0);
  function updateInvoiceTotals() {
    const totalBudget = (Number($('invoiceDailyBudget').value) || 0) * (Number($('invoiceDuration').value) || 0);
    const totalPayable = totalBudget * (Number($('invoiceDollarRate').value) || 0);
    $('invoiceTotalBudget').value = '$' + formatInvoiceNumber(totalBudget);
    $('invoiceTotalPayable').value = '৳' + formatInvoiceNumber(totalPayable);
  }
  function buildInvoiceMessage({ dailyBudget, duration, rate, mobileNumber }) {
    const totalBudget = dailyBudget * duration;
    const totalPayable = totalBudget * rate;
    return `আপনি কাইন্ডলি নিচের ইনভয়েস অনুযায়ী পেমেন্টটি কনফার্ম করে আমাদের জানাবেন।

━━━━━━━━━━━━━━
📢 CAMPAIGN DETAILS
- Daily Budget: $${formatInvoiceNumber(dailyBudget)}
- Duration: ${duration} Days
- Total Budget: $${formatInvoiceNumber(totalBudget)}

💰 PAYMENT SUMMARY
- Dollar Rate: ৳${formatInvoiceNumber(rate)}
- Total Payable: ৳${formatInvoiceNumber(totalPayable)}/-

━━━━━━━━━━━━━━
📱 MOBILE BANKING (SEND MONEY)
Number: ${mobileNumber}
Personal Number – Send Money
bKash | Nagad | Rocket | Upay

🏦 BANK ACCOUNT DETAILS

👤 Account Name: Sifat Hossain
📍 Branch: Savar Branch

City Bank
Account Number: 2304720425001

Islami Bank Bangladesh PLC
Account Number: 20501300207614900

Mutual Trust Bank (MTB)
Account Number: 1311004074345

Dutch-Bangla Bank PLC (DBBL)
Account Number: 1371580497850

━━━━━━━━━━━━━━
✅ পেমেন্ট সম্পন্ন করে Transaction ID / Screenshot আমাদের পাঠিয়ে দিন।

ধন্যবাদ আমাদের সঙ্গে থাকার জন্য। ❤️`;
  }
  async function loadInvoiceDefaults() {
    const { data, error } = await client.from('site_settings').select('settings').eq('id', 1).maybeSingle();
    if (error) throw error;
    $('invoiceDollarRate').value = data?.settings?.dollarRate ?? 150;
    $('invoiceMobileBankingNumber').value = data?.settings?.invoiceMobileBankingNumber || '01648883782';
    updateInvoiceTotals();
  }
  function dhakaDateParts(date = new Date()) {
    return Object.fromEntries(new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Dhaka', year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
    }).formatToParts(date).map(part => [part.type, part.value]));
  }

  ['invoiceDailyBudget', 'invoiceDuration', 'invoiceDollarRate'].forEach(id => {
    $(id).addEventListener('input', updateInvoiceTotals);
  });
  invoiceForm.addEventListener('submit', async event => {
    event.preventDefault();
    const feedback = $('invoiceStatus');
    const submit = $('invoiceGenerate');
    const dailyBudget = Number($('invoiceDailyBudget').value);
    const duration = Number($('invoiceDuration').value);
    const rate = Number($('invoiceDollarRate').value);
    const mobileNumber = $('invoiceMobileBankingNumber').value.trim();
    const mobileDigits = mobileNumber.replace(/\D/g, '');
    if (!Number.isFinite(dailyBudget) || dailyBudget <= 0 ||
        !Number.isInteger(duration) || duration < 1 ||
        !Number.isFinite(rate) || rate < 1) {
      feedback.textContent = 'Enter a valid daily budget, duration, and dollar rate.';
      feedback.classList.add('is-error');
      return;
    }
    if (mobileDigits.length < 8 || mobileDigits.length > 15) {
      feedback.textContent = 'Enter a mobile banking number with 8 to 15 digits.';
      feedback.classList.add('is-error');
      $('invoiceMobileBankingNumber').focus();
      return;
    }
    submit.disabled = true;
    feedback.classList.remove('is-error');
    feedback.textContent = 'Saving defaults and generating invoice…';
    try {
      const { data, error: readError } = await client.from('site_settings').select('settings').eq('id', 1).maybeSingle();
      if (readError) throw readError;
      const settings = {
        ...(data?.settings || {}),
        dollarRate: String(rate),
        invoiceMobileBankingNumber: mobileNumber
      };
      const { error } = await client.from('site_settings').upsert({ id: 1, settings }, { onConflict: 'id' });
      if (error) throw error;
      $('invoiceMessage').textContent = buildInvoiceMessage({ dailyBudget, duration, rate, mobileNumber });
      $('invoicePreview').hidden = false;
      updateInvoiceTotals();
      feedback.textContent = 'Invoice generated. Dollar Rate and mobile banking number saved as defaults.';
    } catch (error) {
      feedback.textContent = error.message || 'Could not save invoice defaults.';
      feedback.classList.add('is-error');
    } finally {
      submit.disabled = false;
    }
  });
  $('copyInvoice').addEventListener('click', async () => {
    const feedback = $('invoiceStatus');
    try {
      await navigator.clipboard.writeText($('invoiceMessage').textContent);
      feedback.textContent = 'Invoice copied to clipboard.';
      feedback.classList.remove('is-error');
    } catch {
      feedback.textContent = 'Could not access the clipboard. Check browser permissions and try again.';
      feedback.classList.add('is-error');
    }
  });

  const orderStatuses = [
    { value: 'pending', label: 'Pending' },
    { value: 'processing', label: 'Processing' },
    { value: 'completed', label: 'Completed' },
    { value: 'partial', label: 'Partial' },
    { value: 'cancelled', label: 'Cancelled' }
  ];
  const normaliseStatus = value => value === 'new' ? 'pending' : value;
  const formatUsd = value => `$${Number(value || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  function getRemainingBalance(order, now = Date.now()) {
    const dailyBudget = Number(order.details?.dailyBudgetUsd);
    const days = Number(order.details?.days);
    const startedAt = order.processing_started_at ? new Date(order.processing_started_at).getTime() : now;
    if (order.status !== 'processing' || !Number.isFinite(dailyBudget) || dailyBudget < 0 ||
        !Number.isInteger(days) || days < 1 || !Number.isFinite(startedAt)) return null;
    const totalBudget = dailyBudget * days;
    const elapsedDays = Math.max(0, Math.floor((now - startedAt) / 86400000));
    return Math.max(0, totalBudget - dailyBudget * Math.min(days, elapsedDays));
  }

  async function refreshBudgetSummary() {
    const { data, error } = await client.rpc('admin_order_budget_summary');
    if (error) throw error;
    const summary = Array.isArray(data) ? data[0] : data;
    const pending = Number(summary?.pending_ad_budget || 0);
    const processing = Number(summary?.processing_remaining_balance || 0);
    $('pendingAdBudget').textContent = formatUsd(pending);
    $('processingRemainingBalance').textContent = formatUsd(processing);
    $('totalAvailableAdBudget').textContent = formatUsd(pending + processing);
    budgetSummary.hidden = false;
  }

  function renderScheduledMessage(list, scheduled) {
    list.querySelector('.scheduled-message-empty')?.remove();
    const item = document.createElement('article');
    item.className = 'scheduled-message-item';
    item.dataset.scheduledMessageId = scheduled.id;
    const attempted = Number(scheduled.attempt_count || 0);
    const state = attempted >= 5 ? 'Delivery failed after five attempts.' :
      scheduled.request_id ? 'Sending to Make…' :
      attempted ? `Delivery retry ${attempted} of 5 is pending.` : 'Scheduled';
    addText(item, 'p', `${state} · ${formatDate(scheduled.scheduled_at)}`, 'scheduled-message-date');
    addText(item, 'p', scheduled.message, 'scheduled-message-preview');
    if (attempted === 0 && !scheduled.request_id) {
      const cancelButton = addText(item, 'button', 'Cancel schedule', 'button ghost scheduled-message-cancel');
      cancelButton.type = 'button';
      cancelButton.addEventListener('click', async () => {
        if (!window.confirm(`Cancel the scheduled message for ${scheduled.order_number || 'this order'}?`)) return;
        cancelButton.disabled = true;
        try {
          const { error } = await client.rpc('admin_cancel_scheduled_order_message', { p_message_id: scheduled.id });
          if (error) throw error;
          item.remove();
          if (!list.querySelector('.scheduled-message-item')) {
            addText(list, 'p', 'No custom messages are scheduled for this order.', 'scheduled-message-empty');
          }
        } catch (error) {
          console.error('Could not cancel scheduled order message.', error);
          cancelButton.disabled = false;
          window.alert(error.message || 'Could not cancel this scheduled message.');
        }
      });
    }
    list.append(item);
  }

  async function loadScheduledMessages(orders) {
    const cardsById = new Map(Array.from(document.querySelectorAll('.order-card'), card => [card._smmOrder?.id, card]));
    const orderIds = orders.map(order => order.id);
    if (!orderIds.length) return;
    const { data, error } = await client.from('scheduled_order_messages')
      .select('id, order_id, scheduled_at, message, attempt_count, request_id, last_error')
      .in('order_id', orderIds)
      .is('sent_at', null)
      .is('cancelled_at', null)
      .order('scheduled_at', { ascending: true });
    if (error) throw error;
    data.forEach(scheduled => {
      const card = cardsById.get(scheduled.order_id);
      if (card?._smmScheduledList) {
        scheduled.order_number = card._smmOrder.order_number;
        renderScheduledMessage(card._smmScheduledList, scheduled);
      }
    });
  }

  function renderCustomScheduledMessage(scheduled) {
    const item = document.createElement('article');
    item.className = 'scheduled-message-item';
    const attempted = Number(scheduled.attempt_count || 0);
    const status = scheduled.cancelled_at ? 'cancelled' : scheduled.sent_at ? 'completed' : 'scheduled';
    const state = status === 'completed' ? 'Sent' : status === 'cancelled' ? 'Cancelled' :
      attempted >= 5 ? 'Delivery failed after five attempts.' :
      scheduled.request_id ? 'Sending to Make…' :
      attempted ? `Delivery retry ${attempted} of 5 is pending.` : 'Scheduled';
    addText(item, 'h3', scheduled.title || 'Custom message', 'scheduled-message-title');
    addText(item, 'p', `${state} · ${formatDate(scheduled.scheduled_at)} · ${scheduled.recipient_phone}`, 'scheduled-message-date');
    addText(item, 'p', scheduled.message, 'scheduled-message-preview');
    if (status === 'scheduled' && attempted === 0 && !scheduled.request_id) {
      const cancelButton = addText(item, 'button', 'Cancel', 'button ghost scheduled-message-cancel');
      cancelButton.type = 'button';
      cancelButton.addEventListener('click', async () => {
        if (!window.confirm(`Cancel the scheduled message to ${scheduled.recipient_phone}?`)) return;
        cancelButton.disabled = true;
        try {
          const { error } = await client.rpc('admin_cancel_custom_scheduled_message', { p_message_id: scheduled.id });
          if (error) throw error;
          await loadCustomScheduledMessages();
        } catch (error) {
          cancelButton.disabled = false;
          window.alert(error.message || 'Could not cancel this scheduled message.');
        }
      });
    }
    customScheduleList.append(item);
  }

  async function loadCustomScheduledMessages() {
    const { data, error } = await client.from('custom_scheduled_messages')
      .select('id, title, recipient_phone, scheduled_at, message, attempt_count, request_id, sent_at, cancelled_at')
      .order('scheduled_at', { ascending: true });
    if (error) throw error;
    customScheduledMessages = data || [];
    renderCustomScheduledMessages();
  }

  function renderCustomScheduledMessages() {
    const counts = { scheduled: 0, completed: 0, cancelled: 0 };
    customScheduledMessages.forEach(message => {
      const state = message.cancelled_at ? 'cancelled' : message.sent_at ? 'completed' : 'scheduled';
      counts[state]++;
    });
    customScheduleTabs.querySelectorAll('[data-message-status]').forEach(tab => {
      const state = tab.dataset.messageStatus;
      tab.querySelector('span').textContent = String(counts[state]);
      tab.classList.toggle('is-active', state === activeCustomMessageStatus);
      tab.setAttribute('aria-selected', String(state === activeCustomMessageStatus));
    });
    customScheduleList.replaceChildren();
    const messages = customScheduledMessages.filter(message => {
      const state = message.cancelled_at ? 'cancelled' : message.sent_at ? 'completed' : 'scheduled';
      return state === activeCustomMessageStatus;
    });
    if (!messages.length) {
      const labels = { scheduled: 'No messages are scheduled.', completed: 'No completed messages yet.', cancelled: 'No cancelled messages.' };
      addText(customScheduleList, 'p', labels[activeCustomMessageStatus], 'scheduled-message-empty');
      return;
    }
    messages.forEach(renderCustomScheduledMessage);
  }

  function setCustomScheduleDateMinimum() {
    const parts = dhakaDateParts();
    const date = `${parts.year}-${parts.month}-${parts.day}`;
    $('customScheduleDate').min = date;
    if (!$('customScheduleDate').value) $('customScheduleDate').value = date;
  }

  customScheduleForm.addEventListener('submit', async event => {
    event.preventDefault();
    const submit = $('customScheduleSubmit');
    const feedback = $('customScheduleStatus');
    const date = $('customScheduleDate').value;
    const time = $('customScheduleTime').value;
    const title = $('customScheduleTitleInput').value.trim();
    const phone = $('customSchedulePhone').value.trim();
    const message = $('customScheduleMessage').value.trim();
    const digits = phone.replace(/\D/g, '');
    if (digits.length < 8 || digits.length > 15) {
      feedback.textContent = 'Enter a WhatsApp number with 8 to 15 digits.';
      feedback.classList.add('is-error');
      return;
    }
    submit.disabled = true;
    feedback.textContent = 'Scheduling…';
    feedback.classList.remove('is-error');
    try {
      const { error } = await client.rpc('admin_schedule_custom_message', {
        p_recipient_phone: phone,
        p_send_at_local: `${date} ${time}:00`,
        p_title: title,
        p_message: message
      });
      if (error) throw error;
      customScheduleForm.reset();
      setCustomScheduleDateMinimum();
      activeCustomMessageStatus = 'scheduled';
      await loadCustomScheduledMessages();
      feedback.textContent = 'Message scheduled successfully.';
    } catch (error) {
      feedback.textContent = error.message || 'Could not schedule this message. Check the SQL setup.';
      feedback.classList.add('is-error');
    } finally {
      submit.disabled = false;
    }
  });
  customScheduleTabs.addEventListener('click', event => {
    const tab = event.target.closest('[data-message-status]');
    if (!tab) return;
    activeCustomMessageStatus = tab.dataset.messageStatus;
    renderCustomScheduledMessages();
    loadCustomScheduledMessages().catch(error => console.error('Could not refresh custom messages.', error));
  });
  $('openInvoice').addEventListener('click', () => {
    orderManagementView.hidden = true;
    customScheduleView.hidden = true;
    invoiceView.hidden = false;
    $('invoiceDailyBudget').focus();
  });
  $('backToOrdersFromInvoice').addEventListener('click', () => {
    invoiceView.hidden = true;
    orderManagementView.hidden = false;
    $('openInvoice').focus();
  });
  $('openCustomMessage').addEventListener('click', async () => {
    orderManagementView.hidden = true;
    invoiceView.hidden = true;
    customScheduleView.hidden = false;
    await loadCustomScheduledMessages().catch(error => {
      customScheduleList.replaceChildren();
      addText(customScheduleList, 'p', `Could not load scheduled messages: ${error.message || 'Check the SQL setup.'}`, 'scheduled-message-empty');
    });
    $('customScheduleDate').focus();
  });
  $('backToOrders').addEventListener('click', () => {
    customScheduleView.hidden = true;
    orderManagementView.hidden = false;
    $('openCustomMessage').focus();
  });
  setCustomScheduleDateMinimum();

  async function submitOrderUpdateWithMessage({ order, customerPhone = order.customer_phone, adWhatsapp = order.ad_whatsapp, details = order.details, message, status: nextStatus = null }) {
    return client.rpc('admin_update_order', {
      p_order_id: order.id,
      p_customer_phone: customerPhone,
      p_ad_whatsapp: adWhatsapp || null,
      p_details: details,
      p_customer_message: message,
      p_status: nextStatus
    });
  }

  function updateStatusBadge(badge, value) {
    const statusValue = normaliseStatus(value);
    const selected = orderStatuses.find(item => item.value === statusValue);
    badge.textContent = selected?.label || 'Pending';
    badge.className = `order-status status-${statusValue}`;
    badge.setAttribute('aria-label', `Order status: ${selected?.label || 'Pending'}`);
  }

  function renderOrderTimer(container, order) {
    let section = container.querySelector('.order-timer');
    if (!section) {
      section = document.createElement('div');
      section.className = 'order-timer';
      container.append(section);
    }
    section.replaceChildren();
    const items = [
      ['Processing started', order.processing_started_at],
      ['Expected completion', order.status === 'partial' ? null : order.completion_at],
      ['Completed', order.completed_at]
    ].filter(([, value]) => value);
    if (order.status === 'processing') {
      const remaining = getRemainingBalance(order);
      if (remaining !== null) items.push(['Remaining balance', formatUsd(remaining)]);
    }
    if (!items.length) {
      section.hidden = true;
      return;
    }
    section.hidden = false;
    items.forEach(([label, value]) => {
      const row = document.createElement('p');
      row.textContent = `${label}: ${label === 'Remaining balance' ? value : formatDate(value)}`;
      section.append(row);
    });
  }

  function updateOrderGroup(group) {
    if (!group) return;
    const count = group.orders.querySelectorAll('.order-card').length;
    group.count.textContent = String(count);
    group.tab.setAttribute('aria-label', `${group.label}, ${count} order${count === 1 ? '' : 's'}`);
    group.section.hidden = count === 0;
  }

  function activateOrderStatus(value, focusTab = false) {
    const selected = orderGroups.get(value);
    if (!selected) return;
    activeOrderStatus = value;
    orderGroups.forEach((group, key) => {
      const isActive = key === value;
      group.tab.setAttribute('aria-selected', String(isActive));
      group.tab.tabIndex = isActive ? 0 : -1;
      group.tab.classList.toggle('is-active', isActive);
      group.section.hidden = !isActive || group.orders.querySelectorAll('.order-card').length === 0;
    });
    if (focusTab) selected.tab.focus();
  }

  function moveOrderToStatusGroup(card, value, activate = true) {
    const statusValue = orderStatuses.some(item => item.value === normaliseStatus(value))
      ? normaliseStatus(value)
      : 'pending';
    const target = orderGroups.get(statusValue);
    const previous = card.closest('.order-status-group');
    if (!target) return;
    target.orders.append(card);
    updateOrderGroup(previous && Array.from(orderGroups.values()).find(group => group.section === previous));
    updateOrderGroup(target);
    if (activate) activateOrderStatus(statusValue);
  }

  function createOrderGroups() {
    list.replaceChildren();
    statusNav.replaceChildren();
    orderGroups = new Map();
    activeOrderStatus = null;
    orderStatuses.forEach(item => {
      const tab = document.createElement('button');
      tab.className = `order-status-tab order-tab-${item.value}`;
      tab.type = 'button';
      tab.id = `orders-tab-${item.value}`;
      tab.setAttribute('role', 'tab');
      tab.setAttribute('aria-selected', 'false');
      tab.setAttribute('aria-controls', `orders-panel-${item.value}`);
      tab.tabIndex = -1;
      addText(tab, 'span', item.label, 'order-status-tab-label');
      const count = addText(tab, 'span', '0', 'order-group-count');
      tab.addEventListener('click', () => activateOrderStatus(item.value));
      tab.addEventListener('keydown', event => {
        const currentIndex = orderStatuses.findIndex(statusItem => statusItem.value === item.value);
        let nextIndex = currentIndex;
        if (event.key === 'ArrowRight') nextIndex = (currentIndex + 1) % orderStatuses.length;
        else if (event.key === 'ArrowLeft') nextIndex = (currentIndex - 1 + orderStatuses.length) % orderStatuses.length;
        else if (event.key === 'Home') nextIndex = 0;
        else if (event.key === 'End') nextIndex = orderStatuses.length - 1;
        else return;
        event.preventDefault();
        const nextStatus = orderStatuses[nextIndex].value;
        activateOrderStatus(nextStatus, true);
      });
      const section = document.createElement('section');
      section.className = `order-status-group order-group-${item.value}`;
      section.id = `orders-panel-${item.value}`;
      section.setAttribute('role', 'tabpanel');
      section.setAttribute('aria-labelledby', tab.id);
      section.hidden = true;
      const orders = document.createElement('div');
      orders.className = 'order-status-group-list';
      section.append(orders);
      statusNav.append(tab);
      list.append(section);
      orderGroups.set(item.value, { section, tab, label: item.label, count, orders });
    });
  }

  function normalisePhoneSearch(value) {
    let digits = value.replace(/\D/g, '');
    if (value.trim().startsWith('00')) digits = digits.slice(2);
    else if (digits.startsWith('0')) digits = `880${digits.slice(1)}`;
    else if (!digits.startsWith('880') && digits.length <= 10) digits = `880${digits}`;
    return digits;
  }

  async function searchOrders(value) {
    const query = value.trim();
    if (!query) {
      setStatus('Enter a WhatsApp number or Order ID to search.', true);
      orderSearchInput.focus();
      return;
    }
    searchOrdersButton.disabled = true;
    $('refreshOrders').disabled = true;
    list.replaceChildren();
    statusNav.replaceChildren();
    $('ordersFooter').textContent = '';
    setStatus('Searching orders…');
    try {
      const { data: { session }, error: sessionError } = await client.auth.getSession();
      if (sessionError) throw sessionError;
      if (!session) {
        window.location.replace('index.html?next=orders.html');
        return;
      }

      let request;
      if (/^SC-/i.test(query)) {
        request = client.from('orders').select('*').eq('payment_status', 'paid').eq('order_number', query.toUpperCase()).limit(1);
      } else if (/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(query)) {
        request = client.from('orders').select('*').eq('payment_status', 'paid').eq('id', query).limit(1);
      } else {
        const phone = normalisePhoneSearch(query);
        if (!/^[1-9][0-9]{7,14}$/.test(phone)) throw new Error('Enter a valid WhatsApp number or an Order ID such as SC-20261130-1041.');
        request = client.from('orders').select('*').eq('payment_status', 'paid').eq('customer_phone', `+${phone}`).order('created_at', { ascending: false }).limit(100);
      }
      const { data, error } = await request;
      if (error) throw error;
      if (!data.length) {
        setStatus('No matching orders were found.');
        $('ordersFooter').textContent = '';
        return;
      }
      setStatus('');
      createOrderGroups();
      data.forEach(order => moveOrderToStatusGroup(renderOrder(order), order.status, false));
      try {
        await loadScheduledMessages(data);
      } catch (error) {
        console.error('Could not load scheduled messages.', error);
        setStatus(`Orders loaded, but scheduled messages could not be loaded: ${error.message || 'Check the SQL setup.'}`, true);
      }
      const firstNonEmpty = Array.from(orderGroups.entries()).find(([, group]) => Number(group.count.textContent) > 0);
      activateOrderStatus(firstNonEmpty?.[0] || orderStatuses[0].value);
      $('ordersFooter').textContent = `Found ${data.length} matching order${data.length === 1 ? '' : 's'}.`;
    } catch (error) {
      console.error('Could not search campaign orders.', error);
      setStatus(error.message || 'Could not search orders.', true);
      $('ordersFooter').textContent = '';
    } finally {
      searchOrdersButton.disabled = false;
      $('refreshOrders').disabled = false;
    }
  }

  const displayValue = value => {
    if (value === null || value === undefined || value === '') return '';
    if (typeof value === 'boolean') return value ? 'Yes' : 'No';
    if (Array.isArray(value)) return value.length ? value.join(', ') : '';
    return String(value);
  };

  function addDetailSection(container, title, details, fields) {
    const rows = fields
      .map(([key, label, formatter]) => {
        const rawValue = details[key];
        if ((rawValue === null || rawValue === undefined || rawValue === '') && key !== 'ageMin') return null;
        const value = formatter ? formatter(rawValue, details) : displayValue(rawValue);
        return value ? { label, value } : null;
      })
      .filter(Boolean);
    if (!rows.length) return;

    const section = document.createElement('section');
    section.className = 'order-detail-section';
    addText(section, 'h3', title);
    const grid = document.createElement('dl');
    grid.className = 'order-detail-grid';
    rows.forEach(({ label, value }) => {
      addText(grid, 'dt', label);
      addText(grid, 'dd', value);
    });
    section.append(grid);
    container.append(section);
  }

  function renderCampaignDetails(details = {}) {
    const container = document.createElement('div');
    container.className = 'order-details-content';

    if (details.source === 'admin_offline') {
      addDetailSection(container, 'Offline order details', details, [
        ['customerName', 'Customer name'],
        ['orderDescription', 'Order details'],
        ['postLink', 'Facebook video link'],
        ['days', 'Duration', value => `${value} days`],
        ['dailyBudgetUsd', 'Daily boost budget', value => `$${Number(value).toFixed(2)} USD`],
        ['totalBudgetUsd', 'Total ad budget', value => `$${Number(value).toFixed(2)} USD`],
        ['paymentMethodLabel', 'Payment', value => value]
      ]);
      return container;
    }

    // Keep these groups in the same sequence as sections 1–4 on the main form.
    addDetailSection(container, '1. Post information', details, [
      ['platform', 'Platform'],
      ['postLink', 'Post / video link'],
      ['accessConfirmed', 'Page access confirmed']
    ]);
    addDetailSection(container, '2. Campaign goal', details, [
      ['goalLabel', 'Goal'],
      ['messageChannels', 'Message channels'],
      ['adWhatsapp', 'WhatsApp destination'],
      ['messageTemplate', 'Message template'],
      ['customMessage', 'Custom message'],
      ['leadType', 'Lead collection method'],
      ['leadOffer', 'Lead information requested'],
      ['salesUrl', 'Product / sales link'],
      ['destinationUrl', 'Destination link']
    ]);
    addDetailSection(container, '3. Audience', details, [
      ['country', 'Country'],
      ['district', 'District'],
      ['upazila', 'Upazila'],
      ['location', 'Area / city'],
      ['radiusKm', 'Target radius', value => `${value} km`],
      ['gender', 'Gender'],
      ['ageMin', 'Age range', (_value, data) => data.ageMin != null || data.ageMax != null ? `${data.ageMin ?? '—'}–${data.ageMax ?? '—'}` : ''],
      ['interests', 'Interests']
    ]);
    addDetailSection(container, '4. Schedule and budget', details, [
      ['days', 'Duration', value => `${value} days`],
      ['schedule', 'Schedule'],
      ['scheduleStart', 'Start time'],
      ['scheduleEnd', 'End time'],
      ['dailyBudgetUsd', 'Daily budget', value => `$${Number(value).toLocaleString('en-US')}`],
      ['dollarRate', 'Exchange rate', value => `৳${Number(value).toLocaleString('en-US')} / $1`],
      ['totalBudgetUsd', 'Total budget (USD)', value => `$${Number(value).toLocaleString('en-US')}`],
      ['totalBudgetBdt', 'Total budget (BDT)', value => `৳${Number(value).toLocaleString('en-US')}`]
    ]);
    addDetailSection(container, 'Confirmation', details, [
      ['termsAccepted', 'Terms accepted']
    ]);

    if (!container.childElementCount) addText(container, 'p', 'No campaign details were saved.', 'muted');
    return container;
  }

  function requestOrderDeletion(order, card, button) {
    orderPendingDelete = { order, card };
    deleteButtonPending = button;
    deleteOrderLabel.textContent = order.order_number;
    deletePassword.value = '';
    deleteError.textContent = '';
    deleteError.hidden = true;
    deleteDialog.showModal();
    deletePassword.focus();
  }

  deleteForm.addEventListener('submit', async event => {
    event.preventDefault();
    if (!orderPendingDelete || !adminEmail) return;

    const password = deletePassword.value;
    const { order, card } = orderPendingDelete;
    const submitButton = deleteForm.querySelector('[type="submit"]');
    submitButton.disabled = true;
    deleteButtonPending.disabled = true;
    deleteError.hidden = true;
    try {
      const { error: authError } = await client.auth.signInWithPassword({ email: adminEmail, password });
      if (authError) throw new Error('Password was not accepted. Check your admin password and try again.');

      const { error } = await client.from('orders').delete().eq('id', order.id);
      if (error) throw error;

      const groupSection = card.closest('.order-status-group');
      card.remove();
      const group = Array.from(orderGroups.values()).find(item => item.section === groupSection);
      updateOrderGroup(group);
      if (group?.count.textContent === '0') {
        const nextGroup = Array.from(orderGroups.values()).find(item => Number(item.count.textContent) > 0);
        if (nextGroup) activateOrderStatus(Array.from(orderGroups.entries()).find(([, item]) => item === nextGroup)?.[0]);
      }
      setStatus(`Order ${order.order_number} was deleted.`);
      $('ordersFooter').textContent = `${list.querySelectorAll('.order-card').length} order(s) shown.`;
      deleteDialog.close();
    } catch (error) {
      console.error(`Could not delete ${order.order_number}.`, error);
      deleteError.textContent = error.message || 'Could not delete this order. Check the SQL setup and admin access.';
      deleteError.hidden = false;
    } finally {
      deletePassword.value = '';
      submitButton.disabled = false;
      if (deleteButtonPending?.isConnected) deleteButtonPending.disabled = false;
    }
  });

  deleteDialog.addEventListener('close', () => {
    deletePassword.value = '';
    orderPendingDelete = null;
    deleteButtonPending = null;
  });
  $('cancelDeleteOrder').addEventListener('click', () => deleteDialog.close());

  function renderOrder(order) {
    const card = document.createElement('article');
    card.className = 'order-card';
    card._smmOrder = order;
    const head = document.createElement('div');
    head.className = 'order-head';
    const heading = document.createElement('div');
    heading.className = 'order-heading-copy';
    const titleRow = document.createElement('div');
    titleRow.className = 'order-title-row';
    addText(titleRow, 'h2', order.order_number);
    const isOfflineOrder = order.details?.source === 'admin_offline' || order.payment_method === 'offline';
    addText(titleRow, 'span', isOfflineOrder ? 'Offline' : 'Online', `order-type-badge ${isOfflineOrder ? 'order-type-offline' : 'order-type-online'}`);
    heading.append(titleRow);
    addText(heading, 'p', formatDate(order.created_at), 'order-date');
    const initialStatus = normaliseStatus(order.status);
    const badge = addText(head, 'span', '', 'order-status');
    updateStatusBadge(badge, initialStatus);
    const headActions = document.createElement('div');
    headActions.className = 'order-head-actions';
    headActions.append(badge);
    const deleteButton = addText(headActions, 'button', 'Delete order', 'delete-order-button');
    deleteButton.type = 'button';
    deleteButton.addEventListener('click', () => requestOrderDeletion(order, card, deleteButton));
    const editButton = addText(headActions, 'button', 'Edit order', 'edit-order-button');
    editButton.type = 'button';
    editButton.addEventListener('click', () => openOrderEditor(order, card, editButton));
    head.append(heading, headActions);
    card.append(head);

    const statusControl = document.createElement('div');
    statusControl.className = 'order-status-control';
    const statusLabel = document.createElement('label');
    statusLabel.textContent = 'Order status';
    const statusSelect = document.createElement('select');
    statusSelect.setAttribute('aria-label', `Change status for ${order.order_number}`);
    orderStatuses.forEach(item => {
      const option = document.createElement('option');
      option.value = item.value;
      option.textContent = item.label;
      statusSelect.append(option);
    });
    statusSelect.value = orderStatuses.some(item => item.value === initialStatus) ? initialStatus : 'pending';
    const saveMessage = document.createElement('span');
    saveMessage.className = 'status-save-message';
    saveMessage.setAttribute('role', 'status');
    const cancellationFields = document.createElement('div');
    cancellationFields.className = 'cancellation-fields';
    cancellationFields.hidden = initialStatus !== 'cancelled';
    const cancellationLabel = document.createElement('label');
    cancellationLabel.textContent = 'Cancellation reason';
    const cancellationInput = document.createElement('textarea');
    cancellationInput.rows = 3;
    cancellationInput.maxLength = 1000;
    cancellationInput.placeholder = 'Explain why this order is being cancelled';
    cancellationInput.setAttribute('aria-label', `Cancellation reason for ${order.order_number}`);
    cancellationInput.value = order.cancellation_reason || '';
    cancellationLabel.append(cancellationInput);
    const saveCancellationButton = addText(cancellationFields, 'button', 'Save cancellation', 'button primary');
    saveCancellationButton.type = 'button';
    cancellationFields.prepend(cancellationLabel);
    const partialFields = document.createElement('div');
    partialFields.className = 'partial-status-fields';
    partialFields.hidden = initialStatus !== 'partial';
    const partialLabel = document.createElement('label');
    partialLabel.textContent = 'WhatsApp message to customer';
    const partialInput = document.createElement('textarea');
    partialInput.rows = 10;
    partialInput.maxLength = 2000;
    partialInput.required = true;
    partialInput.value = `⚠️ *আপনার অর্ডারটি স্থগিত করা হয়েছে।*

📌 বিস্তারিত জানতে অনুগ্রহ করে আমাদের মেসেজ করুন।

🆔 *Order ID:* ${order.order_number}

🔗 Boost Video Link: ${order.details?.postLink || '[Video Link]'}

🎬 *বুস্টের রেজাল্ট নিজেই দেখতে ভিডিওটি দেখুন:*
https://youtu.be/uJWi-3a5Iss

🚀 *আবার বুস্ট করতে এখনই ভিজিট করুন:*
https://smmcaptain.xyz/

আমাদের সার্ভিস নেওয়ার জন্য ধন্যবাদ। ❤️`;
    partialInput.setAttribute('aria-label', `WhatsApp message for partial order ${order.order_number}`);
    partialLabel.append(partialInput);
    const sendPartialButton = addText(partialFields, 'button', 'Save Partial status & send message', 'button primary');
    sendPartialButton.type = 'button';
    partialFields.prepend(partialLabel);
    renderOrderTimer(card, order);
    const saveOrderStatus = async (nextStatus, cancellationReason = undefined) => {
      statusSelect.disabled = true;
      saveCancellationButton.disabled = true;
      sendPartialButton.disabled = true;
      saveMessage.textContent = 'Saving…';
      saveMessage.classList.remove('is-error');
      try {
        const update = { status: nextStatus };
        if (cancellationReason !== undefined) update.cancellation_reason = cancellationReason;
        const { data, error } = await client.from('orders').update(update)
          .eq('id', order.id)
          .select('status, processing_started_at, completion_at, completed_at, cancellation_reason')
          .single();
        if (error) throw error;
        order.status = nextStatus;
        Object.assign(order, data);
        cancellationInput.value = order.cancellation_reason || '';
        updateStatusBadge(badge, nextStatus);
        renderOrderTimer(card, order);
        moveOrderToStatusGroup(card, nextStatus);
        await refreshBudgetSummary();
        saveMessage.textContent = 'Status saved';
      } catch (error) {
        console.error(`Could not update ${order.order_number}.`, error);
        statusSelect.value = normaliseStatus(order.status);
        saveMessage.textContent = error.message || 'Could not save status. Check admin SQL permissions.';
        saveMessage.classList.add('is-error');
      } finally {
        statusSelect.disabled = false;
        saveCancellationButton.disabled = false;
        sendPartialButton.disabled = false;
      }
    };
    statusSelect.addEventListener('change', () => {
      if (statusSelect.value === 'partial') {
        cancellationFields.hidden = true;
        partialFields.hidden = false;
        saveMessage.textContent = 'Enter the message to send with the Partial status, then save.';
        partialInput.focus();
        return;
      }
      partialFields.hidden = true;
      if (statusSelect.value === 'cancelled') {
        cancellationFields.hidden = false;
        saveMessage.textContent = 'Enter the cancellation reason, then save.';
        cancellationInput.focus();
        return;
      }
      cancellationFields.hidden = true;
      saveOrderStatus(statusSelect.value);
    });
    saveCancellationButton.addEventListener('click', () => {
      const reason = cancellationInput.value.trim();
      if (!reason) {
        saveMessage.textContent = 'Enter a cancellation reason.';
        saveMessage.classList.add('is-error');
        cancellationInput.focus();
        return;
      }
      saveOrderStatus('cancelled', reason);
    });
    sendPartialButton.addEventListener('click', async () => {
      const message = partialInput.value.trim();
      if (!message) {
        saveMessage.textContent = 'Enter a WhatsApp message to send to the customer.';
        saveMessage.classList.add('is-error');
        partialInput.focus();
        return;
      }
      statusSelect.disabled = true;
      sendPartialButton.disabled = true;
      saveMessage.textContent = 'Saving status and sending message…';
      saveMessage.classList.remove('is-error');
      try {
        const { data, error } = await submitOrderUpdateWithMessage({
          order,
          details: order.details,
          message,
          status: 'partial'
        });
        if (error) throw error;
        Object.assign(order, data);
        cancellationInput.value = order.cancellation_reason || '';
        updateStatusBadge(badge, order.status);
        renderOrderTimer(card, order);
        moveOrderToStatusGroup(card, order.status);
        saveMessage.textContent = 'Partial status saved. WhatsApp message queued for the customer.';
      } catch (error) {
        console.error(`Could not set Partial status for ${order.order_number}.`, error);
        saveMessage.textContent = error.message || 'Could not save Partial status or queue its message.';
        saveMessage.classList.add('is-error');
      } finally {
        statusSelect.disabled = false;
        sendPartialButton.disabled = false;
      }
    });
    card.append(statusControl);
    statusControl.append(statusLabel, statusSelect, cancellationFields, partialFields, saveMessage);
    const contact = document.createElement('div');
    contact.className = 'order-contact';
    addText(contact, 'p', `Contact WhatsApp: ${order.customer_phone}`);
    if (order.ad_whatsapp) addText(contact, 'p', `Message recipient WhatsApp: ${order.ad_whatsapp}`);
    card.append(contact);

    const schedulePanel = document.createElement('details');
    schedulePanel.className = 'scheduled-message-panel';
    const scheduleSummary = document.createElement('summary');
    scheduleSummary.className = 'scheduled-message-summary';
    const scheduleIcon = addText(scheduleSummary, 'span', '✉', 'scheduled-message-icon');
    scheduleIcon.setAttribute('aria-hidden', 'true');
    const scheduleHeading = document.createElement('span');
    scheduleHeading.className = 'scheduled-message-heading';
    addText(scheduleHeading, 'strong', 'Schedule a WhatsApp message');
    addText(scheduleHeading, 'small', 'Choose a Dhaka date and time, then write your message.');
    scheduleSummary.append(scheduleHeading);
    const scheduleChevron = addText(scheduleSummary, 'span', '', 'scheduled-message-chevron');
    scheduleChevron.setAttribute('aria-hidden', 'true');
    schedulePanel.append(scheduleSummary);
    const scheduleContent = document.createElement('div');
    scheduleContent.className = 'scheduled-message-content';
    const scheduleForm = document.createElement('form');
    scheduleForm.className = 'scheduled-message-form';
    const schedulePrefix = `schedule-${order.id}`;
    const dhakaToday = dhakaDateParts();
    const dateField = document.createElement('div');
    dateField.className = 'scheduled-message-field';
    const dateLabel = document.createElement('label');
    dateLabel.textContent = 'Date (Dhaka, UTC+06:00)';
    dateLabel.htmlFor = `${schedulePrefix}-date`;
    const dateInput = document.createElement('input');
    dateInput.type = 'date';
    dateInput.id = `${schedulePrefix}-date`;
    dateInput.required = true;
    dateInput.min = `${dhakaToday.year}-${dhakaToday.month}-${dhakaToday.day}`;
    dateField.append(dateLabel, dateInput);
    const timeField = document.createElement('div');
    timeField.className = 'scheduled-message-field';
    const timeLabel = document.createElement('label');
    timeLabel.textContent = 'Time (Dhaka, UTC+06:00)';
    timeLabel.htmlFor = `${schedulePrefix}-time`;
    const timeInput = document.createElement('input');
    timeInput.type = 'time';
    timeInput.id = `${schedulePrefix}-time`;
    timeInput.step = '60';
    timeInput.required = true;
    timeField.append(timeLabel, timeInput);
    const messageField = document.createElement('div');
    messageField.className = 'scheduled-message-field scheduled-message-field-full';
    const messageLabel = document.createElement('label');
    messageLabel.textContent = 'Custom message';
    messageLabel.htmlFor = `${schedulePrefix}-message`;
    const messageInput = document.createElement('textarea');
    messageInput.id = `${schedulePrefix}-message`;
    messageInput.rows = 4;
    messageInput.maxLength = 2000;
    messageInput.required = true;
    messageInput.placeholder = 'Write the WhatsApp message to send to this customer';
    messageField.append(messageLabel, messageInput);
    const scheduleButton = document.createElement('button');
    scheduleButton.textContent = 'Schedule message';
    scheduleButton.className = 'button primary';
    scheduleButton.type = 'submit';
    const scheduleStatus = document.createElement('p');
    scheduleStatus.className = 'scheduled-message-form-status';
    scheduleStatus.setAttribute('role', 'status');
    const scheduledList = document.createElement('div');
    scheduledList.className = 'scheduled-message-list';
    addText(scheduledList, 'p', 'No custom messages are scheduled for this order.', 'scheduled-message-empty');
    card._smmScheduledList = scheduledList;
    addText(scheduleContent, 'p', `WhatsApp recipient: ${order.customer_phone}`, 'scheduled-message-recipient');
    scheduleForm.append(dateField, timeField, messageField, scheduleButton, scheduleStatus);
    scheduleForm.addEventListener('submit', async event => {
      event.preventDefault();
      const sendAtLocal = `${dateInput.value}T${timeInput.value}`;
      scheduleButton.disabled = true;
      scheduleStatus.textContent = 'Saving scheduled message…';
      scheduleStatus.classList.remove('is-error');
      try {
        const { data, error } = await client.rpc('admin_schedule_order_message', {
          p_order_id: order.id,
          p_send_at_local: sendAtLocal,
          p_message: messageInput.value.trim()
        });
        if (error) throw error;
        const scheduled = Array.isArray(data) ? data[0] : data;
        scheduled.order_number = order.order_number;
        renderScheduledMessage(scheduledList, scheduled);
        scheduleStatus.textContent = `Message scheduled for ${formatDate(scheduled.scheduled_at)}.`;
        messageInput.value = '';
      } catch (error) {
        console.error(`Could not schedule a message for ${order.order_number}.`, error);
        scheduleStatus.textContent = error.message || 'Could not schedule this message.';
        scheduleStatus.classList.add('is-error');
      } finally {
        scheduleButton.disabled = false;
      }
    });
    scheduleContent.append(scheduleForm, scheduledList);
    schedulePanel.append(scheduleContent);
    card.append(schedulePanel);

    const details = document.createElement('details');
    const summary = document.createElement('summary');
    summary.textContent = 'View campaign details';
    details.append(summary);
    details.append(renderCampaignDetails(order.details ?? {}));
    card.append(details);
    return card;
  }

  function updateEditBudgetTotal() {
    const days = Number($('editOrderDays').value) || 0;
    const daily = Number($('editDailyBudget').value) || 0;
    $('editTotalBudget').textContent = days && daily ? `$${(days * daily).toFixed(2)}` : '—';
  }

  function buildEditOrderMessage(order) {
    const renewalDays = $('editOrderDays').value || order.details?.days || '[X]';
    const budget = $('editDailyBudget').value || order.details?.dailyBudgetUsd || '[X]';
    const videoLink = $('editFacebookVideo').value.trim() || '[Video Link]';
    return `✅ আপনার অর্ডার সফলভাবে রিনিউ করা হয়েছে!

📅 Renewal Duration: আরও ${renewalDays} দিন
💵 Boost Budget: $${budget}

🆔 Order ID:* ${order.order_number}

🔗 Boost Video Link: ${videoLink}

🎬 অর্ডারের রেজাল্ট নিজেই দেখতে ভিডিওটি দেখুন:
https://youtu.be/uJWi-3a5Iss

🚀 আবার অর্ডার করতে এবং অর্ডারের লাইভ আপডেট দেখতে ভিজিট করুন:
https://smmcaptain.xyz/track

কোনো কিছু জানার থাকলে বা অন্য কোনো সহযোগিতার জন্য আমাদের মেসেজ দিন।

ধন্যবাদ ❤️`;
  }

  function refreshEditMessageTemplate() {
    if (!orderPendingEdit) return;
    const messageInput = $('editCustomerMessage');
    if (messageInput.value !== editMessageTemplateValue) return;
    editMessageTemplateValue = buildEditOrderMessage(orderPendingEdit.order);
    messageInput.value = editMessageTemplateValue;
  }

  ['editOrderDays', 'editDailyBudget', 'editFacebookVideo'].forEach(id => {
    $(id).addEventListener('input', refreshEditMessageTemplate);
  });

  function openOrderEditor(order, card, button) {
    orderPendingEdit = { order, card, button };
    $('editCustomerPhone').value = order.customer_phone || '';
    $('editAdWhatsapp').value = order.ad_whatsapp || '';
    $('editCustomerName').value = order.details?.customerName || '';
    $('editOrderDescription').value = order.details?.orderDescription || '';
    $('editFacebookVideo').value = order.details?.postLink || '';
    editMessageTemplateValue = buildEditOrderMessage(order);
    $('editCustomerMessage').value = editMessageTemplateValue;
    $('editOrderDays').value = order.details?.days ?? '';
    $('editDailyBudget').value = order.details?.dailyBudgetUsd ?? '';
    updateEditBudgetTotal();
    editError.hidden = true;
    editDialog.showModal();
    $('editCustomerPhone').focus();
  }

  $('editOrderDays').addEventListener('input', updateEditBudgetTotal);
  $('editDailyBudget').addEventListener('input', updateEditBudgetTotal);
  $('cancelEditOrder').addEventListener('click', () => editDialog.close());
  editDialog.addEventListener('close', () => {
    orderPendingEdit = null;
    editMessageTemplateValue = '';
    editForm.reset();
    editError.hidden = true;
    saveEditButton.disabled = false;
    saveEditButton.textContent = 'Save changes';
  });
  editForm.addEventListener('submit', async event => {
    event.preventDefault();
    if (!orderPendingEdit) return;
    editError.hidden = true;
    const { order } = orderPendingEdit;
    const details = { ...(order.details || {}) };
    details.customerName = $('editCustomerName').value.trim() || null;
    details.orderDescription = $('editOrderDescription').value.trim();
    details.postLink = $('editFacebookVideo').value.trim() || null;
    if ($('editOrderDays').value) details.days = Number($('editOrderDays').value);
    if ($('editDailyBudget').value) {
      details.dailyBudgetUsd = Number($('editDailyBudget').value);
      if (details.days) details.totalBudgetUsd = details.dailyBudgetUsd * Number(details.days);
    }
    saveEditButton.disabled = true;
    saveEditButton.textContent = 'Saving…';
    try {
      const { data, error } = await submitOrderUpdateWithMessage({
        order: orderPendingEdit.order,
        customerPhone: $('editCustomerPhone').value.trim(),
        adWhatsapp: $('editAdWhatsapp').value.trim(),
        details,
        message: $('editCustomerMessage').value.trim()
      });
      if (error) throw error;
      Object.assign(orderPendingEdit.order, data);
      orderPendingEdit.card.replaceWith(renderOrder(orderPendingEdit.order));
      editDialog.close();
      setStatus(`Order ${orderPendingEdit.order.order_number} updated. WhatsApp message queued for the customer.`);
    } catch (error) {
      console.error('Could not update order details.', error);
      editError.textContent = error.message || 'Could not save order changes. Check that supabase/smmcaptain.sql has been installed.';
      editError.hidden = false;
      saveEditButton.disabled = false;
      saveEditButton.textContent = 'Save changes';
    }
  });

  async function loadOrders() {
    orderSearchInput.value = '';
    $('refreshOrders').disabled = true;
    list.replaceChildren();
    $('ordersFooter').textContent = '';
    statusNav.replaceChildren();
    setStatus('Checking admin access…');
    try {
      const navigation = performance.getEntriesByType('navigation')[0];
      if (!reloadSessionCleared && navigation?.type === 'reload') {
        reloadSessionCleared = true;
        const { error } = await client.auth.signOut({ scope: 'local' });
        if (error) console.warn('Could not clear the previous admin session before redirecting.', error);
        window.location.replace('index.html?next=orders.html');
        return;
      }
      const { data: { session }, error: sessionError } = await client.auth.getSession();
      if (sessionError) throw sessionError;
      if (!session) {
        window.location.replace('index.html?next=orders.html');
        return;
      }
      adminEmail = session.user.email || '';
      try {
        await loadInvoiceDefaults();
      } catch (error) {
        $('invoiceStatus').textContent = `Could not load saved invoice defaults: ${error.message || 'Check the admin settings.'}`;
        $('invoiceStatus').classList.add('is-error');
      }
      try {
        await loadCustomScheduledMessages();
      } catch (error) {
        console.error('Could not load custom scheduled messages.', error);
        customScheduleList.replaceChildren();
        addText(customScheduleList, 'p', `Could not load scheduled messages: ${error.message || 'Check the SQL setup.'}`, 'scheduled-message-empty');
      }
      const { data, error } = await client.from('orders').select('*').eq('payment_status', 'paid').order('created_at', { ascending: false }).limit(100);
      if (error) throw error;
      if (!data.length) {
        await refreshBudgetSummary();
        setStatus('No orders have been submitted yet.');
        return;
      }
      await refreshBudgetSummary();
      setStatus('');
      createOrderGroups();
      data.forEach(order => moveOrderToStatusGroup(renderOrder(order), order.status, false));
      try {
        await loadScheduledMessages(data);
      } catch (error) {
        console.error('Could not load scheduled messages.', error);
        setStatus(`Orders loaded, but scheduled messages could not be loaded: ${error.message || 'Check the SQL setup.'}`, true);
      }
      const firstNonEmpty = Array.from(orderGroups.entries()).find(([, group]) => Number(group.count.textContent) > 0);
      activateOrderStatus(firstNonEmpty?.[0] || orderStatuses[0].value);
      $('ordersFooter').textContent = 'Showing up to 100 recent orders.';
    } catch (error) {
      console.error('Could not load campaign orders.', error);
      setStatus(`Could not load orders: ${error.message || 'Check the SQL setup and admin access.'}`, true);
    } finally {
      $('refreshOrders').disabled = false;
    }
  }

  const offlineNotificationAll = $('offlineNotificationAll');
  const offlineNotificationOptions = Array.from(offlineForm.querySelectorAll('input[name="offline_notification"]'));
  function syncOfflineNotificationAll() {
    const selectedCount = offlineNotificationOptions.filter(input => input.checked).length;
    offlineNotificationAll.checked = selectedCount === offlineNotificationOptions.length;
    offlineNotificationAll.indeterminate = selectedCount > 0 && selectedCount < offlineNotificationOptions.length;
  }
  offlineNotificationAll.addEventListener('change', () => {
    offlineNotificationOptions.forEach(input => { input.checked = offlineNotificationAll.checked; });
    offlineNotificationAll.indeterminate = false;
  });
  offlineNotificationOptions.forEach(input => input.addEventListener('change', syncOfflineNotificationAll));
  $('openOfflineOrder').addEventListener('click', () => {
    offlineForm.reset();
    updateOfflineBudgetTotal();
    syncOfflineNotificationAll();
    offlineError.hidden = true;
    offlineDialog.showModal();
    $('offlineCustomerPhone').focus();
  });
  $('cancelOfflineOrder').addEventListener('click', () => offlineDialog.close());
  const updateOfflineBudgetTotal = () => {
    const days = Number($('offlineOrderDays').value) || 0;
    const daily = Number($('offlineDailyBudget').value) || 0;
    $('offlineTotalBudget').textContent = `$${(days * daily).toFixed(2)}`;
  };
  $('offlineOrderDays').addEventListener('input', updateOfflineBudgetTotal);
  $('offlineDailyBudget').addEventListener('input', updateOfflineBudgetTotal);
  offlineDialog.addEventListener('close', () => {
    offlineForm.reset();
    updateOfflineBudgetTotal();
    syncOfflineNotificationAll();
    offlineError.hidden = true;
    saveOfflineButton.disabled = false;
    saveOfflineButton.textContent = 'Create order';
  });
  offlineForm.addEventListener('submit', async event => {
    event.preventDefault();
    offlineError.hidden = true;
    const videoLink = $('offlineFacebookVideo').value.trim();
    if (videoLink) {
      let validFacebookLink = false;
      try {
        const url = new URL(videoLink);
        const host = url.hostname.toLowerCase().replace(/^www\./, '');
        validFacebookLink = url.protocol === 'https:' &&
          (host === 'facebook.com' || host.endsWith('.facebook.com') || host === 'fb.watch');
      } catch {}
      if (!validFacebookLink) {
        $('offlineFacebookVideo').setCustomValidity('Enter a valid HTTPS Facebook video or fb.watch link.');
        $('offlineFacebookVideo').reportValidity();
        $('offlineFacebookVideo').setCustomValidity('');
        return;
      }
    }
    saveOfflineButton.disabled = true;
    saveOfflineButton.textContent = 'Creating…';
    try {
      const { data, error } = await client.rpc('admin_create_offline_order', {
        p_customer_phone: $('offlineCustomerPhone').value.trim(),
        p_customer_name: $('offlineCustomerName').value.trim() || null,
        p_order_description: $('offlineOrderDescription').value.trim(),
        p_duration_days: Number($('offlineOrderDays').value),
        p_daily_budget_usd: Number($('offlineDailyBudget').value),
        p_facebook_video_link: videoLink || null,
        p_notification_events: Array.from(offlineForm.querySelectorAll('input[name="offline_notification"]:checked'), input => input.value)
      });
      if (error) throw error;
      if (!data?.order_number) throw new Error('Supabase did not return an order number.');
      offlineDialog.close();
      await loadOrders();
      activateOrderStatus('pending');
      setStatus(`Offline order ${data.order_number} created successfully.`);
    } catch (error) {
      console.error('Could not create offline order.', error);
      offlineError.textContent = error.message || 'Could not create the offline order.';
      if (error.message?.includes('admin_create_offline_order')) {
        offlineError.textContent = 'Offline order setup is not installed yet. Run supabase/smmcaptain.sql in the Supabase SQL Editor.';
      }
      offlineError.hidden = false;
      saveOfflineButton.disabled = false;
      saveOfflineButton.textContent = 'Create order';
    }
  });

  $('refreshOrders').addEventListener('click', loadOrders);
  orderSearchForm.addEventListener('submit', event => {
    event.preventDefault();
    searchOrders(orderSearchInput.value);
  });
  $('clearOrderSearch').addEventListener('click', () => loadOrders());
  window.setInterval(() => {
    document.querySelectorAll('.order-status-group-list .order-card').forEach(card => {
      const order = card._smmOrder;
      if (order) renderOrderTimer(card, order);
    });
    refreshBudgetSummary().catch(error => console.error('Could not refresh the ad budget summary.', error));
  }, 30000);
  window.setInterval(() => {
    if (!customScheduleView.hidden) {
      loadCustomScheduledMessages().catch(error => console.error('Could not refresh custom messages.', error));
    }
  }, 15000);
  loadOrders();
})();
