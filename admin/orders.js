(() => {
  'use strict';
  const client = window.smmSupabaseBootstrap;
  const $ = id => document.getElementById(id);
  const status = $('ordersStatus');
  const list = $('ordersList');
  const statusNav = $('ordersStatusNav');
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

  const orderStatuses = [
    { value: 'pending', label: 'Pending' },
    { value: 'processing', label: 'Processing' },
    { value: 'completed', label: 'Completed' },
    { value: 'partial', label: 'Partial' },
    { value: 'cancelled', label: 'Cancelled' }
  ];
  const normaliseStatus = value => value === 'new' ? 'pending' : value;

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
    if (!items.length) {
      section.hidden = true;
      return;
    }
    section.hidden = false;
    items.forEach(([label, value]) => {
      const row = document.createElement('p');
      row.textContent = `${label}: ${formatDate(value)}`;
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
      editError.textContent = error.message || 'Could not save order changes. Check that supabase/order_edit_setup.sql has been installed.';
      editError.hidden = false;
      saveEditButton.disabled = false;
      saveEditButton.textContent = 'Save changes';
    }
  });

  async function loadOrders() {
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
      const { data, error } = await client.from('orders').select('*').eq('payment_status', 'paid').order('created_at', { ascending: false }).limit(100);
      if (error) throw error;
      if (!data.length) {
        setStatus('No orders have been submitted yet.');
        return;
      }
      setStatus('');
      createOrderGroups();
      data.forEach(order => moveOrderToStatusGroup(renderOrder(order), order.status, false));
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
        offlineError.textContent = 'Offline order setup is not installed yet. Run the full supabase/setup.sql file in the Supabase SQL Editor.';
      }
      offlineError.hidden = false;
      saveOfflineButton.disabled = false;
      saveOfflineButton.textContent = 'Create order';
    }
  });

  $('refreshOrders').addEventListener('click', loadOrders);
  loadOrders();
})();
