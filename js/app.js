(function () {
  "use strict";

  var U = window.BillUtils;
  var D = window.BillDefaults;
  var S = window.BillStorage;
  var QR = window.BillQR;

  var state = null;
  var currentZoom = 1;
  var autoFitActive = true;
  var toastTimer = null;
  var originalDocTitle = document.title;

  // Undo / Redo history
  var undoStack = [];
  var redoStack = [];
  var undoDebounce = null;
  var lastCommittedJson = "";

  // Saved Invoices drawer filter state
  var historyFilter = "all";
  var historyQuery = "";

  // Printing state
  var isPrinting = false;

  function $(id) {
    return document.getElementById(id);
  }

  /* ---------- Toast & Save Indicator ---------- */
  function showToast(message) {
    var el = $("toast");
    el.textContent = message;
    el.classList.remove("hidden");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      el.classList.add("hidden");
    }, 2400);
  }

  function updateUndoButtons() {
    var btnUndo = $("btnUndo");
    var btnRedo = $("btnRedo");
    if (btnUndo) btnUndo.disabled = undoStack.length <= 1;
    if (btnRedo) btnRedo.disabled = redoStack.length === 0;
  }

  function commitUndoSnapshot(immediate) {
    var push = function () {
      var snap = JSON.stringify(state);
      if (snap === lastCommittedJson) return;
      undoStack.push(snap);
      if (undoStack.length > 45) undoStack.shift();
      redoStack = [];
      lastCommittedJson = snap;
      updateUndoButtons();
    };
    clearTimeout(undoDebounce);
    if (immediate) {
      push();
    } else {
      undoDebounce = setTimeout(push, 400);
    }
  }

  function performUndo() {
    clearTimeout(undoDebounce);
    var curJson = JSON.stringify(state);
    if (curJson !== lastCommittedJson) {
      undoStack.push(curJson);
      lastCommittedJson = curJson;
    }
    if (undoStack.length <= 1) return;
    var current = undoStack.pop();
    redoStack.push(current);
    var prev = undoStack[undoStack.length - 1];
    lastCommittedJson = prev;
    state = mergeWithDefaults(JSON.parse(prev));
    S.saveDraft(state);
    fullRefresh();
    updateUndoButtons();
    showToast("Undone");
  }

  function performRedo() {
    if (redoStack.length === 0) return;
    var next = redoStack.pop();
    undoStack.push(next);
    lastCommittedJson = next;
    state = mergeWithDefaults(JSON.parse(next));
    S.saveDraft(state);
    fullRefresh();
    updateUndoButtons();
    showToast("Redone");
  }

  function markSaved(immediateUndo) {
    S.saveDraft(state);
    var ind = $("saveIndicator");
    if (ind) ind.textContent = "Draft saved";
    commitUndoSnapshot(Boolean(immediateUndo));
  }

  /* ---------- Color Helpers for Custom Accent ---------- */
  function hexToRgb(hex) {
    var clean = String(hex || "").replace("#", "");
    if (clean.length === 3) {
      clean = clean[0] + clean[0] + clean[1] + clean[1] + clean[2] + clean[2];
    }
    if (!/^[0-9a-fA-F]{6}$/.test(clean)) return { r: 30, g: 41, b: 59 };
    return {
      r: parseInt(clean.slice(0, 2), 16),
      g: parseInt(clean.slice(2, 4), 16),
      b: parseInt(clean.slice(4, 6), 16)
    };
  }

  function mixWithWhite(hex, ratio) {
    var c = hexToRgb(hex);
    var r = Math.round(c.r + (255 - c.r) * ratio);
    var g = Math.round(c.g + (255 - c.g) * ratio);
    var b = Math.round(c.b + (255 - c.b) * ratio);
    return "rgb(" + r + ", " + g + ", " + b + ")";
  }

  /* ---------- State Normalization ---------- */
  function mergeWithDefaults(raw) {
    var base = D.createSampleInvoice();
    if (!raw || typeof raw !== "object") return base;

    var merged = Object.assign({}, base, raw);
    merged.provider = Object.assign({}, base.provider, raw.provider || {});
    merged.client = Object.assign({}, base.client, raw.client || {});
    merged.paymentDetails = Object.assign({}, base.paymentDetails, raw.paymentDetails || {});
    merged.items = Array.isArray(raw.items) && raw.items.length
      ? raw.items.map(function (it) {
          var std = Number(it.standardValue) || 0;
          return Object.assign(
            {
              id: U.uid(),
              title: "",
              details: "",
              hsn: "",
              qty: 1,
              unit: "Unit",
              rate: std,
              standardValue: std,
              offeredType: "included",
              offeredAmount: 0,
              offeredCustom: ""
            },
            it
          );
        })
      : base.items;
    merged.extraSections = Array.isArray(raw.extraSections)
      ? raw.extraSections.map(function (sec) {
          return Object.assign({ id: U.uid(), title: "", body: "" }, sec);
        })
      : [];
    return merged;
  }

  /* ---------- Dynamic @page Rule (A4 / Letter) ---------- */
  function syncPageSizeStyle() {
    var styleId = "dynamicPageSizeStyle";
    var el = document.getElementById(styleId);
    if (!el) {
      el = document.createElement("style");
      el.id = styleId;
      document.head.appendChild(el);
    }
    var size = state.paperSize === "Letter" ? "letter portrait" : "A4 portrait";
    el.textContent = "@media print { @page { size: " + size + "; margin: 11mm 13mm; } }";
  }

  /* ---------- Sync Form Inputs from State ---------- */
  function populateStaticInputs() {
    $("docType").value = state.docType || "invoice";
    $("currencySelect").value = state.currency || "INR";
    $("docTitle").value = state.docTitle || "";
    $("invoiceNo").value = state.invoiceNo || "";
    $("invoiceDate").value = state.invoiceDate || "";
    $("dueDate").value = state.dueDate || "";
    $("paymentStatus").value = state.paymentStatus || "Pending";
    $("paymentNote").value = state.paymentNote || "";
    $("customStatusText").value = state.customStatusText || "";
    $("customStatusWrap").classList.toggle("hidden", state.paymentStatus !== "Custom");
    $("showWatermark").checked = Boolean(state.showWatermark);

    updateLogoUi();

    $("providerName").value = state.provider.name || "";
    $("providerPhone").value = state.provider.phone || "";
    $("providerEmail").value = state.provider.email || "";
    $("providerLocation").value = state.provider.location || "";
    $("providerGstin").value = state.provider.gstin || "";

    $("clientName").value = state.client.name || "";
    $("clientPhone").value = state.client.phone || "";
    $("clientEmail").value = state.client.email || "";
    $("clientAddress").value = state.client.address || "";
    $("clientGstin").value = state.client.gstin || "";

    $("summaryTitle").value = state.summaryTitle || "";
    $("showHsn").checked = Boolean(state.showHsn);
    $("packageNetInput").value = state.packageNetTotal;
    $("fixedDiscountInput").value = state.fixedDiscount;
    $("standardLabelInput").value = state.standardLabel || "";
    $("discountLabelInput").value = state.discountLabel || "";
    $("netLabelInput").value = state.netLabel || "";

    $("enableGst").checked = Boolean(state.enableGst);
    $("gstType").value = state.gstType || "single";
    $("gstLabel").value = state.gstLabel || "GST";
    $("gstRate").value = state.gstRate;
    $("gstControls").classList.toggle("hidden", !state.enableGst);
    $("gstLabel").classList.toggle("hidden", (state.gstType || "single") !== "single");

    $("enableAdvance").checked = Boolean(state.enableAdvance);
    $("advanceControls").classList.toggle("hidden", !state.enableAdvance);
    $("advancePaidInput").value = state.advancePaid || 0;

    $("enableRoundOff").checked = Boolean(state.enableRoundOff);
    $("showSavingsBadge").checked = Boolean(state.showSavingsBadge);
    $("hideZeroDiscount").checked = Boolean(state.hideZeroDiscount);

    $("amountWordsOverride").value = state.amountWordsOverride || "";
    $("btnResetWords").classList.toggle("hidden", !(state.amountWordsOverride || "").trim());

    $("enablePaymentDetails").checked = Boolean(state.enablePaymentDetails);
    $("paymentDetailsFields").classList.toggle("hidden", !state.enablePaymentDetails);
    $("payUpi").value = state.paymentDetails.upi || "";
    $("payHolder").value = state.paymentDetails.holder || "";
    $("payBank").value = state.paymentDetails.bank || "";
    $("payIfsc").value = state.paymentDetails.ifsc || "";
    $("showUpiQr").checked = state.showUpiQr !== false;

    $("enableSignature").checked = Boolean(state.enableSignature);
    $("signatureFields").classList.toggle("hidden", !state.enableSignature);
    $("signatoryLabel").value = state.signatoryLabel || "";
    $("footerNote").value = state.footerNote || "";
    redrawSigCanvasFromState();

    // Preview toolbar selectors
    $("paperSizeSelect").value = state.paperSize || "A4";
    $("layoutStyleSelect").value = state.layoutStyle || "classic";
    $("densitySelect").value = state.density || "standard";
    $("fitOnePageToggle").checked = Boolean(state.fitOnePage);
    $("customAccentInput").value = state.customAccent || "#1e293b";

    syncThemeButtons();
    syncTableModeUI();
    syncPricingModeUI();
    syncCurrencyLabels();
    syncPageSizeStyle();
  }

  function syncCurrencyLabels() {
    var cur = U.getCurrency(state.currency);
    $("brandMark").textContent = cur.symbol.trim().slice(0, 2);
    document.querySelectorAll(".cur-code").forEach(function (el) {
      el.textContent = cur.code;
    });
  }

  function updateLogoUi() {
    var hasLogo = Boolean(state.logoDataUrl);
    $("logoStatus").textContent = hasLogo ? "Logo added to header" : "No logo uploaded";
    $("btnRemoveLogo").classList.toggle("hidden", !hasLogo);
  }

  function syncThemeButtons() {
    var activeTheme = state.theme || "slate";
    document.querySelectorAll(".swatch[data-theme]").forEach(function (btn) {
      btn.classList.toggle("active", btn.dataset.theme === activeTheme);
    });
    var customSwatch = document.querySelector(".swatch-custom");
    if (customSwatch) {
      customSwatch.classList.toggle("active", activeTheme === "custom");
      if (activeTheme === "custom" && state.customAccent) {
        customSwatch.style.background = state.customAccent;
      } else {
        customSwatch.style.background = "";
      }
    }
  }

  function syncTableModeUI() {
    var tmode = state.tableMode || "package";
    document.querySelectorAll("#tableModeGroup .seg-btn").forEach(function (b) {
      b.classList.toggle("active", b.dataset.tmode === tmode);
    });
    var sumBtn = $("sumModeBtn");
    if (sumBtn) {
      sumBtn.textContent = tmode === "itemized" ? "Auto Sum" : "Sum Offered";
    }
    var stdMetric = $("editorStdMetricLabel");
    if (stdMetric) {
      stdMetric.textContent = tmode === "itemized" ? "Subtotal" : "Standard Value";
    }
  }

  function syncPricingModeUI() {
    var mode = state.pricingMode || "package";
    document.querySelectorAll("#pricingModeGroup .seg-btn").forEach(function (b) {
      b.classList.toggle("active", b.dataset.mode === mode);
    });
    $("packageTargetWrap").classList.toggle("hidden", mode !== "package");
    $("fixedDiscountWrap").classList.toggle("hidden", mode !== "discount");
  }

  /* ---------- Saved Clients & Service Catalog Dropdowns ---------- */
  function refreshSavedClientsUI() {
    var clients = S.loadClients();
    var bar = $("savedClientBar");
    var select = $("savedClientSelect");
    var delBtn = $("btnDeleteClient");
    if (!bar || !select) return;

    bar.classList.toggle("hidden", clients.length === 0);
    var prev = select.value;
    select.innerHTML = '<option value="">Fill from saved clients (' + clients.length + ')...</option>';
    clients.forEach(function (c) {
      var opt = document.createElement("option");
      opt.value = c.id;
      opt.textContent = c.name + (c.phone ? " — " + c.phone : "");
      select.appendChild(opt);
    });
    if (clients.some(function (c) { return c.id === prev; })) {
      select.value = prev;
    }
    if (delBtn) delBtn.disabled = !select.value;
  }

  function refreshCatalogUI() {
    var catalog = S.loadCatalog();
    var bar = $("catalogBar");
    var select = $("catalogSelect");
    var insertBtn = $("btnInsertCatalog");
    var delBtn = $("btnDeleteCatalog");
    if (!bar || !select) return;

    bar.classList.toggle("hidden", catalog.length === 0);
    select.innerHTML = '<option value="">Insert saved service preset (' + catalog.length + ')...</option>';
    catalog.forEach(function (item) {
      var opt = document.createElement("option");
      opt.value = item.id;
      opt.textContent = item.title + " (" + U.formatMoney(item.standardValue || item.rate || 0, state.currency) + ")";
      select.appendChild(opt);
    });
    if (insertBtn) insertBtn.disabled = !select.value;
    if (delBtn) delBtn.disabled = !select.value;
  }

  /* ---------- Render Line Items Editor ---------- */
  function renderItemsEditor() {
    var container = $("itemsList");
    container.innerHTML = "";
    var tmode = state.tableMode || "package";
    var showHsn = Boolean(state.showHsn);
    var curCode = U.getCurrency(state.currency).code;

    state.items.forEach(function (item, idx) {
      var card = document.createElement("div");
      card.className = "item-editor";
      card.dataset.id = item.id;

      var showAmount = item.offeredType === "amount";
      var showCustom = item.offeredType === "custom";

      var hsnHtml = showHsn
        ? '<div class="field">' +
            '<label>HSN / SAC Code <span class="opt">(optional)</span></label>' +
            '<input type="text" data-field="hsn" value="' + U.escapeHtml(item.hsn || "") + '" placeholder="e.g. 998314" />' +
          "</div>"
        : "";

      var pricingFieldsHtml = "";
      if (tmode === "itemized") {
        pricingFieldsHtml =
          '<div class="field-row three-col">' +
            '<div class="field">' +
              "<label>Qty</label>" +
              '<input type="number" min="0" step="any" data-field="qty" value="' + U.escapeHtml(item.qty == null ? 1 : item.qty) + '" />' +
            "</div>" +
            '<div class="field">' +
              "<label>Unit</label>" +
              '<input type="text" data-field="unit" value="' + U.escapeHtml(item.unit || "") + '" placeholder="Hrs / Pcs" />' +
            "</div>" +
            '<div class="field">' +
              "<label>Rate (" + U.escapeHtml(curCode) + ")</label>" +
              '<input type="number" min="0" step="any" data-field="rate" value="' + U.escapeHtml(item.rate == null ? item.standardValue : item.rate) + '" />' +
            "</div>" +
          "</div>";
      } else {
        pricingFieldsHtml =
          '<div class="item-price-grid">' +
            '<div class="field">' +
              "<label>Standard Value (" + U.escapeHtml(curCode) + ")</label>" +
              '<input type="number" min="0" step="any" data-field="standardValue" value="' + U.escapeHtml(item.standardValue) + '" placeholder="0" />' +
            "</div>" +
            '<div class="field offered-composite">' +
              "<label>Offered Price (" + U.escapeHtml(curCode) + ")</label>" +
              '<select data-field="offeredType">' +
                '<option value="included"' + (item.offeredType === "included" ? " selected" : "") + ">Included</option>" +
                '<option value="free"' + (item.offeredType === "free" ? " selected" : "") + ">FREE (Included)</option>" +
                '<option value="amount"' + (item.offeredType === "amount" ? " selected" : "") + ">Amount</option>" +
                '<option value="custom"' + (item.offeredType === "custom" ? " selected" : "") + ">Custom Text</option>" +
              "</select>" +
              '<input type="number" min="0" step="any" data-field="offeredAmount" class="' + (showAmount ? "" : "hidden") + '" value="' + U.escapeHtml(item.offeredAmount) + '" placeholder="Enter amount" />' +
              '<input type="text" data-field="offeredCustom" class="' + (showCustom ? "" : "hidden") + '" value="' + U.escapeHtml(item.offeredCustom) + '" placeholder="e.g. Complimentary" />' +
            "</div>" +
          "</div>";
      }

      card.innerHTML =
        '<div class="item-editor-head">' +
          '<span class="item-badge">Item #' + (idx + 1) + "</span>" +
          '<div class="item-controls">' +
            '<button type="button" class="icon-btn star" data-action="save-preset" title="Save item to reusable service catalog">★</button>' +
            '<button type="button" class="icon-btn" data-action="up" title="Move up"' + (idx === 0 ? " disabled" : "") + ">↑</button>" +
            '<button type="button" class="icon-btn" data-action="down" title="Move down"' + (idx === state.items.length - 1 ? " disabled" : "") + ">↓</button>" +
            '<button type="button" class="icon-btn" data-action="dup" title="Duplicate">⧉</button>' +
            '<button type="button" class="icon-btn danger" data-action="del" title="Remove item"' + (state.items.length <= 1 ? " disabled" : "") + ">✕</button>" +
          "</div>" +
        "</div>" +
        '<div class="field">' +
          "<label>Service / Item Title</label>" +
          '<input type="text" data-field="title" value="' + U.escapeHtml(item.title) + '" placeholder="e.g. Website Design & Deployment" />' +
        "</div>" +
        '<div class="field">' +
          '<label>Details / Scope Note <span class="opt">(optional)</span></label>' +
          '<textarea rows="2" data-field="details" placeholder="Shown neatly below title">' + U.escapeHtml(item.details) + "</textarea>" +
        "</div>" +
        hsnHtml +
        pricingFieldsHtml;

      card.querySelectorAll("[data-field]").forEach(function (input) {
        var field = input.dataset.field;
        var evtName = input.tagName === "SELECT" ? "change" : "input";
        input.addEventListener(evtName, function () {
          var targetItem = state.items.find(function (x) { return x.id === item.id; });
          if (!targetItem) return;

          if (field === "standardValue" || field === "offeredAmount" || field === "qty" || field === "rate") {
            targetItem[field] = input.value === "" ? 0 : Math.max(0, Number(input.value) || 0);
            if (field === "qty" || field === "rate") {
              targetItem.standardValue = U.round2((targetItem.qty || 0) * (targetItem.rate || 0));
            } else if (field === "standardValue" && (targetItem.qty || 1) === 1) {
              targetItem.rate = targetItem.standardValue;
            }
          } else {
            targetItem[field] = input.value;
          }

          if (field === "offeredType") {
            var amtEl = card.querySelector('[data-field="offeredAmount"]');
            var custEl = card.querySelector('[data-field="offeredCustom"]');
            if (amtEl) amtEl.classList.toggle("hidden", input.value !== "amount");
            if (custEl) custEl.classList.toggle("hidden", input.value !== "custom");
            if (input.value === "amount" && amtEl) amtEl.focus();
            if (input.value === "custom" && custEl) custEl.focus();
          }

          markSaved();
          renderPreview();
        });
      });

      card.querySelectorAll("[data-action]").forEach(function (btn) {
        btn.addEventListener("click", function () {
          var act = btn.dataset.action;
          var currentIdx = state.items.findIndex(function (x) { return x.id === item.id; });
          if (currentIdx < 0) return;

          if (act === "save-preset") {
            var target = state.items[currentIdx];
            if (!(target.title || "").trim()) {
              showToast("Enter an item title before saving to catalog");
              return;
            }
            S.saveCatalogItem(target);
            refreshCatalogUI();
            showToast('Saved "' + target.title.trim() + '" to catalog');
            return;
          }

          if (act === "up" && currentIdx > 0) {
            var tmpUp = state.items[currentIdx - 1];
            state.items[currentIdx - 1] = state.items[currentIdx];
            state.items[currentIdx] = tmpUp;
          } else if (act === "down" && currentIdx < state.items.length - 1) {
            var tmpDn = state.items[currentIdx + 1];
            state.items[currentIdx + 1] = state.items[currentIdx];
            state.items[currentIdx] = tmpDn;
          } else if (act === "dup") {
            var copy = U.deepClone(state.items[currentIdx]);
            copy.id = U.uid();
            state.items.splice(currentIdx + 1, 0, copy);
          } else if (act === "del" && state.items.length > 1) {
            state.items.splice(currentIdx, 1);
          }

          markSaved(true);
          renderItemsEditor();
          renderPreview();
        });
      });

      container.appendChild(card);
    });
  }

  /* ---------- Render Optional Extra Sections Editor ---------- */
  function renderExtraSectionsEditor() {
    var container = $("extraSectionsList");
    container.innerHTML = "";

    state.extraSections.forEach(function (sec, idx) {
      var wrap = document.createElement("div");
      wrap.className = "extra-sec-card";
      wrap.innerHTML =
        '<div class="item-editor-head">' +
          '<span class="item-badge">Section ' + (idx + 2) + "</span>" +
          '<button type="button" class="icon-btn danger" data-remove="1" title="Remove section">✕</button>' +
        "</div>" +
        '<div class="field">' +
          "<label>Heading</label>" +
          '<input type="text" data-sec="title" value="' + U.escapeHtml(sec.title) + '" placeholder="e.g. Maintenance Scope / Terms" />' +
        "</div>" +
        '<div class="field">' +
          '<label>Details <span class="opt">(prefix lines with "- " for bullets)</span></label>' +
          '<textarea rows="3" data-sec="body" placeholder="- Bullet item 1&#10;- Bullet item 2">' + U.escapeHtml(sec.body) + "</textarea>" +
        "</div>";

      wrap.querySelectorAll("[data-sec]").forEach(function (input) {
        input.addEventListener("input", function () {
          var target = state.extraSections.find(function (s) { return s.id === sec.id; });
          if (!target) return;
          target[input.dataset.sec] = input.value;
          markSaved();
          renderPreview();
        });
      });

      wrap.querySelector("[data-remove]").addEventListener("click", function () {
        state.extraSections = state.extraSections.filter(function (s) { return s.id !== sec.id; });
        markSaved(true);
        renderExtraSectionsEditor();
        renderPreview();
      });

      container.appendChild(wrap);
    });
  }

  /* ---------- Live Invoice Preview Renderer ---------- */
  function renderPartyCell(fields, namePlaceholder) {
    var hasAnyValue =
      Boolean((fields.name || "").trim()) ||
      fields.rows.some(function (row) { return Boolean((row.value || "").trim()); });

    var html = "";
    if (fields.name && fields.name.trim()) {
      html += '<div class="party-name">' + U.escapeHtml(fields.name.trim()) + "</div>";
    } else if (!hasAnyValue) {
      html += '<div class="party-name pv-placeholder">' + U.escapeHtml(namePlaceholder) + "</div>";
    }

    fields.rows.forEach(function (row) {
      var val = (row.value || "").trim();
      if (!val && (row.optional || hasAnyValue)) return;
      html +=
        '<div class="party-line">' +
          '<span class="party-key">' + U.escapeHtml(row.label) + ":</span>" +
          (val
            ? '<span class="party-val">' + U.escapeHtml(val) + "</span>"
            : '<span class="party-val pv-placeholder">' + U.escapeHtml(row.placeholder) + "</span>") +
        "</div>";
    });
    return html;
  }

  function applyCustomAccent(sheet) {
    if (state.theme === "custom" && state.customAccent) {
      sheet.style.setProperty("--inv-accent", state.customAccent);
      sheet.style.setProperty("--inv-accent-soft", mixWithWhite(state.customAccent, 0.91));
      sheet.style.setProperty("--inv-accent-tint", mixWithWhite(state.customAccent, 0.96));
    } else {
      sheet.style.removeProperty("--inv-accent");
      sheet.style.removeProperty("--inv-accent-soft");
      sheet.style.removeProperty("--inv-accent-tint");
    }
  }

  function renderPreview() {
    var totals = U.computeTotals(state);
    var status = U.getStatusDisplay(state);
    var cur = totals.currency;
    var curCode = U.getCurrency(cur).code;
    var tableMode = state.tableMode || "package";
    var showHsn = Boolean(state.showHsn);

    // Update editor summary strip
    $("editorStandardTotal").textContent = U.formatMoney(totals.standardTotal, cur);
    $("editorDiscountVal").textContent =
      totals.discountAmount > 0 ? "− " + U.formatMoney(totals.discountAmount, cur) : U.formatMoney(0, cur);
    $("editorNetMetricLabel").textContent = totals.advancePaid > 0 ? "Balance Due" : "Net Payable";
    $("editorNetTotal").textContent = U.formatMoney(
      totals.advancePaid > 0 ? totals.balanceDue : totals.netPayable,
      cur
    );

    // Sheet classes (theme, layout, density, paper size)
    var sheet = $("invoiceSheet");
    sheet.className =
      "invoice-sheet" +
      " theme-" + (state.theme || "slate") +
      " layout-" + (state.layoutStyle || "classic") +
      " density-" + (state.density || "standard") +
      " paper-" + ((state.paperSize || "A4").toLowerCase()) +
      (state.fitOnePage ? " print-fit-one" : "");
    applyCustomAccent(sheet);

    // Watermark stamp
    var wm = $("pvWatermark");
    if (state.showWatermark) {
      wm.textContent = status.label;
      wm.className = "inv-watermark wm-" + status.cssClass.replace("status-", "");
    } else {
      wm.className = "inv-watermark hidden";
    }

    // Logo
    var logoEl = $("pvLogo");
    if (state.logoDataUrl) {
      logoEl.src = state.logoDataUrl;
      logoEl.classList.remove("hidden");
    } else {
      logoEl.removeAttribute("src");
      logoEl.classList.add("hidden");
    }

    // Header metadata
    $("pvDocTitle").textContent = (state.docTitle || "INVOICE / SERVICE BILL").trim();
    $("pvInvoiceNo").textContent = (state.invoiceNo || "").trim() || "INV-2026-001";
    $("pvDate").textContent = U.formatDisplayDate(state.invoiceDate) || "—";

    var dueRow = $("pvDueDateRow");
    if (state.dueDate) {
      $("pvDueDate").textContent = U.formatDisplayDate(state.dueDate);
      dueRow.classList.remove("hidden");
    } else {
      dueRow.classList.add("hidden");
    }

    var pill = $("pvStatusPill");
    pill.textContent = status.label;
    pill.className = "inv-status-pill " + status.cssClass;

    var statusLine = $("pvPaymentStatusLine");
    if (status.note) {
      statusLine.innerHTML =
        U.escapeHtml(status.label) +
        ' <span class="inv-status-note">— ' + U.escapeHtml(status.note) + "</span>";
    } else {
      statusLine.textContent = status.label;
    }

    // Parties Table
    $("pvProviderCell").innerHTML = renderPartyCell(
      {
        name: state.provider.name,
        rows: [
          { label: "Phone", value: state.provider.phone, placeholder: "[Your Phone]" },
          { label: "Email", value: state.provider.email, placeholder: "[Your Email]" },
          { label: "Location", value: state.provider.location, placeholder: "[Your City, State]" },
          { label: "GSTIN", value: state.provider.gstin, optional: true }
        ]
      },
      "[Your Name / Business Name]"
    );

    $("pvClientCell").innerHTML = renderPartyCell(
      {
        name: state.client.name,
        rows: [
          { label: "Phone", value: state.client.phone, placeholder: "[Client Phone]" },
          { label: "Email", value: state.client.email, placeholder: "[Client Email]" },
          { label: "Address", value: state.client.address, placeholder: "[Client Address]" },
          { label: "GSTIN", value: state.client.gstin, optional: true }
        ]
      },
      "[Client Name / Store Name]"
    );

    // Completeness indicator
    var hintEl = $("previewCompleteness");
    var missingProvider = !(state.provider.name || "").trim();
    var missingClient = !(state.client.name || "").trim();
    if (missingProvider || missingClient) {
      hintEl.textContent = "Fill From & Bill To before printing";
      hintEl.classList.add("warn");
    } else {
      hintEl.textContent = "Ready to print / PDF";
      hintEl.classList.remove("warn");
    }

    // Billing Table Header (Package vs Itemized + optional HSN/SAC)
    $("pvSummaryTitle").textContent = (state.summaryTitle || "1. Billing Summary").trim();
    var thead = $("pvItemsHead");
    var hsnTh = showHsn ? '<th class="col-hsn">HSN/SAC</th>' : "";

    if (tableMode === "itemized") {
      thead.innerHTML =
        "<tr>" +
          '<th class="col-num">#</th>' +
          '<th class="col-desc">Item / Service Description</th>' +
          hsnTh +
          '<th class="col-qty">Qty</th>' +
          '<th class="col-rate">Rate (' + U.escapeHtml(curCode) + ")</th>" +
          '<th class="col-offered">Amount (' + U.escapeHtml(curCode) + ")</th>" +
        "</tr>";
    } else {
      thead.innerHTML =
        "<tr>" +
          '<th class="col-num">#</th>' +
          '<th class="col-desc">Item / Service Description</th>' +
          hsnTh +
          '<th class="col-std">Standard Value (' + U.escapeHtml(curCode) + ")</th>" +
          '<th class="col-offered">Offered Price (' + U.escapeHtml(curCode) + ")</th>" +
        "</tr>";
    }

    // Billing Table Body
    var tbody = $("pvItemsBody");
    var rowsHtml = state.items
      .map(function (item, idx) {
        var detailsText = (item.details || "").trim();
        var formattedDetails = "";
        if (detailsText) {
          var wrapped = detailsText.startsWith("(") && detailsText.endsWith(")")
            ? detailsText
            : "(" + detailsText + ")";
          formattedDetails = '<div class="item-details-line">' + U.escapeHtml(wrapped) + "</div>";
        }
        var hsnTd = showHsn
          ? '<td class="cell-hsn">' + U.escapeHtml((item.hsn || "—").trim() || "—") + "</td>"
          : "";

        if (tableMode === "itemized") {
          var qty = U.round2(item.qty == null ? 1 : item.qty);
          var rate = U.round2(item.rate == null ? (item.standardValue || 0) : item.rate);
          var lineTotal = U.round2(qty * rate);
          var qtyDisplay = qty + (item.unit && item.unit.trim() ? " " + item.unit.trim() : "");
          return (
            "<tr>" +
              '<td class="cell-num">' + (idx + 1) + "</td>" +
              "<td>" +
                '<div class="item-title-line">' + U.escapeHtml(item.title || "Untitled Service") + "</div>" +
                formattedDetails +
              "</td>" +
              hsnTd +
              '<td class="cell-center">' + U.escapeHtml(qtyDisplay) + "</td>" +
              '<td class="cell-money">' + U.escapeHtml(U.formatMoney(rate, cur)) + "</td>" +
              '<td class="cell-money offered-amount">' + U.escapeHtml(U.formatMoney(lineTotal, cur)) + "</td>" +
            "</tr>"
          );
        }

        var offered = U.getItemOfferedDisplay(item, cur);
        var offeredClass =
          offered.kind === "free"
            ? "offered-free"
            : offered.kind === "amount"
            ? "offered-amount"
            : "offered-included";

        return (
          "<tr>" +
            '<td class="cell-num">' + (idx + 1) + "</td>" +
            "<td>" +
              '<div class="item-title-line">' + U.escapeHtml(item.title || "Untitled Service") + "</div>" +
              formattedDetails +
            "</td>" +
            hsnTd +
            '<td class="cell-money">' + U.escapeHtml(U.formatMoney(item.standardValue, cur)) + "</td>" +
            '<td class="cell-offered ' + offeredClass + '">' + U.escapeHtml(offered.text) + "</td>" +
          "</tr>"
        );
      })
      .join("");
    tbody.innerHTML = rowsHtml;

    // Summary Footer Rows
    var footHtml = "";
    var totalCols = (tableMode === "itemized" ? 5 : 4) + (showHsn ? 1 : 0);

    function makeFooterRow(rowClass, labelHtml, stdColVal, rightColVal, labelClass, rightClass) {
      if (tableMode === "package") {
        // Preserves user's exact column alignment: #, Label (+HSN span), Standard Col, Offered Col
        var labelSpan = showHsn ? 2 : 1;
        return (
          '<tr class="' + rowClass + '">' +
            "<td></td>" +
            '<td colspan="' + labelSpan + '"' + (labelClass ? ' class="' + labelClass + '"' : "") + ">" + labelHtml + "</td>" +
            '<td class="cell-money">' + (stdColVal || "") + "</td>" +
            '<td class="' + (rightClass || "cell-money") + '">' + (rightColVal || "") + "</td>" +
          "</tr>"
        );
      }
      // Itemized table: right-align all totals cleanly in the Amount column
      var span = totalCols - 2;
      var valToShow = rightColVal || stdColVal || "";
      return (
        '<tr class="' + rowClass + '">' +
          "<td></td>" +
          '<td colspan="' + span + '"' + (labelClass ? ' class="' + labelClass + '"' : "") + ">" + labelHtml + "</td>" +
          '<td class="' + (rightClass || "cell-money") + '">' + valToShow + "</td>" +
        "</tr>"
      );
    }

    var stdLabel = (state.standardLabel || (tableMode === "itemized" ? "Subtotal" : "Standard Package Value")).trim();
    footHtml += makeFooterRow(
      "sum-row-standard",
      U.escapeHtml(stdLabel),
      U.escapeHtml(U.formatMoney(totals.standardTotal, cur)),
      ""
    );

    if (totals.discountAmount > 0 || !state.hideZeroDiscount) {
      var badgeHtml =
        state.showSavingsBadge && totals.savingsPercent > 0
          ? '<span class="savings-pill">' + totals.savingsPercent + "% OFF</span>"
          : "";
      footHtml += makeFooterRow(
        "sum-row-discount",
        U.escapeHtml((state.discountLabel || "Special Client Discount").trim()) + badgeHtml,
        "− " + U.escapeHtml(U.formatMoney(totals.discountAmount, cur)),
        ""
      );
    }

    totals.taxLines.forEach(function (taxLine) {
      footHtml += makeFooterRow(
        "sum-row-tax",
        U.escapeHtml(taxLine.label),
        "",
        U.escapeHtml(U.formatMoney(taxLine.amount, cur))
      );
    });

    if (totals.roundOffEnabled && Math.abs(totals.roundOffDelta) > 0.001) {
      var roSign = totals.roundOffDelta > 0 ? "+ " : "";
      footHtml += makeFooterRow(
        "sum-row-tax",
        "Round Off",
        "",
        roSign + U.escapeHtml(U.formatMoney(totals.roundOffDelta, cur))
      );
    }

    footHtml += makeFooterRow(
      "sum-row-net",
      U.escapeHtml((state.netLabel || "NET TOTAL PAYABLE").trim()),
      "",
      U.escapeHtml(U.formatMoney(totals.netPayable, cur)),
      "net-label",
      "net-amount"
    );

    if (totals.advancePaid > 0) {
      footHtml += makeFooterRow(
        "sum-row-advance",
        "Advance / Amount Paid",
        "",
        "− " + U.escapeHtml(U.formatMoney(totals.advancePaid, cur))
      );
      footHtml += makeFooterRow(
        "sum-row-balance",
        "BALANCE DUE",
        "",
        U.escapeHtml(U.formatMoney(totals.balanceDue, cur)),
        "net-label",
        "net-amount"
      );
    }

    $("pvSummaryFoot").innerHTML = footHtml;

    // Amount in Words
    var autoWords = U.amountToWordsLine(totals.payableForWords, cur);
    var overrideWords = (state.amountWordsOverride || "").trim();
    $("pvWordsLabel").textContent = totals.advancePaid > 0 ? "Balance in Words:" : "Amount in Words:";
    $("pvAmountWords").textContent = overrideWords || autoWords;
    $("amountWordsOverride").placeholder = autoWords;

    // Extra Numbered Sections
    var extraContainer = $("pvExtraSections");
    var validSections = state.extraSections.filter(function (s) {
      return (s.title || "").trim() || (s.body || "").trim();
    });

    if (validSections.length === 0) {
      extraContainer.innerHTML = "";
    } else {
      extraContainer.innerHTML = validSections
        .map(function (sec, idx) {
          var rawBody = (sec.body || "").trim();
          var lines = rawBody.split(/\r?\n/).map(function (l) { return l.trim(); }).filter(Boolean);
          var isBulletList = lines.length > 0 && lines.every(function (l) {
            return /^[-•*]\s+/.test(l);
          });

          var bodyHtml = "";
          if (isBulletList) {
            bodyHtml =
              '<ul class="inv-extra-list">' +
                lines
                  .map(function (l) {
                    return "<li>" + U.escapeHtml(l.replace(/^[-•*]\s+/, "")) + "</li>";
                  })
                  .join("") +
              "</ul>";
          } else if (rawBody) {
            bodyHtml = '<div class="inv-extra-body">' + U.escapeHtml(rawBody) + "</div>";
          }

          return (
            '<section class="inv-extra-block">' +
              '<h2 class="inv-section-heading">' + (idx + 2) + ". " + U.escapeHtml((sec.title || "Notes").trim()) + "</h2>" +
              bodyHtml +
            "</section>"
          );
        })
        .join("");
    }

    // Optional Payment Box + Scannable Vector UPI QR
    var payBox = $("pvPaymentBox");
    if (state.enablePaymentDetails) {
      var pd = state.paymentDetails || {};
      var payItems = [
        { k: "UPI ID", v: pd.upi },
        { k: "Account Holder", v: pd.holder },
        { k: "Bank / A/C", v: pd.bank },
        { k: "IFSC Code", v: pd.ifsc }
      ].filter(function (x) { return (x.v || "").trim(); });

      if (payItems.length > 0) {
        var qrHtml = "";
        if (state.showUpiQr !== false && (pd.upi || "").trim() && QR) {
          var upiUri = U.buildUpiUri(state, totals);
          var qrSvg = QR.toSvg(upiUri, { margin: 2, fg: "#0f172a", bg: "#ffffff" });
          if (qrSvg) {
            qrHtml =
              '<div class="inv-upi-qr-card">' +
                '<div class="inv-upi-qr-svg">' + qrSvg + "</div>" +
                '<span class="inv-upi-qr-caption">Scan &amp; Pay UPI</span>' +
              "</div>";
          }
        }

        payBox.innerHTML =
          '<div class="inv-payment-wrap">' +
            '<div class="inv-payment-info">' +
              '<h3 class="inv-payment-title">Payment Details</h3>' +
              '<div class="inv-payment-grid">' +
                payItems
                  .map(function (it) {
                    return (
                      '<div class="party-line">' +
                        '<span class="party-key">' + U.escapeHtml(it.k) + ":</span>" +
                        '<span class="party-val">' + U.escapeHtml(it.v.trim()) + "</span>" +
                      "</div>"
                    );
                  })
                  .join("") +
              "</div>" +
            "</div>" +
            qrHtml +
          "</div>";
        payBox.classList.remove("hidden");
      } else {
        payBox.classList.add("hidden");
      }
    } else {
      payBox.classList.add("hidden");
    }

    // Optional Signature & Footer
    var footerEl = $("pvFooter");
    if (state.enableSignature) {
      var sigName = (state.provider.name || "").trim() || "Service Provider";
      var sigImgHtml = state.signatureDataUrl
        ? '<img src="' + state.signatureDataUrl + '" class="inv-sig-img" alt="Authorized signature" />'
        : "";
      footerEl.innerHTML =
        '<div class="inv-footer-note">' + U.escapeHtml((state.footerNote || "").trim()) + "</div>" +
        '<div class="inv-signatory">' +
          '<div class="inv-sig-line">' + sigImgHtml + "</div>" +
          '<div class="inv-sig-name">' + U.escapeHtml(sigName) + "</div>" +
          '<div class="inv-sig-role">' + U.escapeHtml((state.signatoryLabel || "Authorized Signatory").trim()) + "</div>" +
        "</div>";
      footerEl.classList.remove("hidden");
    } else {
      footerEl.classList.add("hidden");
    }

    if (!isPrinting) {
      updateScaledWrapperSize();
      updatePageEstimate();
    }
  }

  /* ---------- Preview Zoom, Auto-Fit & Page Estimator ---------- */
  function getPrintableHeightPx() {
    // 1mm = 3.7795275591 CSS px at 96dpi
    // A4 height = 297mm, Letter = 279.4mm; minus top+bottom @page margin (22mm)
    var pageMm = state.paperSize === "Letter" ? 279.4 : 297;
    var printableMm = pageMm - 22;
    return printableMm * 3.7795275591;
  }

  function updatePageEstimate() {
    var sheet = $("invoiceSheet");
    var badge = $("pageEstimateBadge");
    if (!sheet || !badge) return;

    // Measure content height without min-height inflation
    var prevMinH = sheet.style.minHeight;
    sheet.style.minHeight = "0px";
    var contentH = sheet.scrollHeight;
    sheet.style.minHeight = prevMinH;

    // Compare natural content height (minus screen padding) against printable area
    var padTop = parseFloat(getComputedStyle(sheet).paddingTop) || 0;
    var padBot = parseFloat(getComputedStyle(sheet).paddingBottom) || 0;
    var netContentH = Math.max(0, contentH - padTop - padBot);
    var printableH = getPrintableHeightPx();

    var pages = Math.max(1, Math.ceil((netContentH - 4) / printableH));
    var scaleForOne = netContentH > printableH ? Math.max(0.62, Math.min(1, (printableH - 6) / netContentH)) : 1;
    sheet.style.setProperty("--print-scale", scaleForOne.toFixed(4));

    if (state.fitOnePage && pages > 1) {
      badge.textContent = "1 Page (Fit " + Math.round(scaleForOne * 100) + "%)";
      badge.classList.remove("multi");
    } else if (pages > 1) {
      badge.textContent = pages + " Pages";
      badge.classList.add("multi");
    } else {
      badge.textContent = "1 Page";
      badge.classList.remove("multi");
    }
  }

  function updateScaledWrapperSize() {
    if (isPrinting) return;
    var sheet = $("invoiceSheet");
    var scaler = $("paperScaler");
    if (!sheet || !scaler) return;

    // Clean transform on sheet + exact bounding box on scaler (zero negative margins!)
    sheet.style.transformOrigin = "top left";
    sheet.style.transform = "scale(" + currentZoom + ")";

    var naturalW = sheet.offsetWidth || 794;
    var naturalH = sheet.offsetHeight || 1123;
    scaler.style.width = Math.round(naturalW * currentZoom) + "px";
    scaler.style.height = Math.round(naturalH * currentZoom) + "px";
    scaler.style.marginLeft = "auto";
    scaler.style.marginRight = "auto";
    scaler.style.marginBottom = "0px";
    scaler.style.transform = "none";

    $("zoomReadout").textContent = Math.round(currentZoom * 100) + "%";
  }

  function fitPreviewToWidth() {
    if (isPrinting) return;
    var stage = $("previewStage");
    var sheet = $("invoiceSheet");
    if (!stage || !sheet) return;
    var available = stage.clientWidth - 48;
    if (available <= 0) return;
    var sheetW = sheet.offsetWidth || 794;
    var fit = Math.min(1, Math.max(0.35, available / sheetW));
    currentZoom = Math.max(0.35, Math.floor(fit * 20) / 20);
    autoFitActive = true;
    updateScaledWrapperSize();
  }

  /* ---------- Signature Pad Canvas ---------- */
  function initSignaturePad() {
    var canvas = $("sigCanvas");
    if (!canvas) return;
    var ctx = canvas.getContext("2d");
    var drawing = false;
    var lastX = 0;
    var lastY = 0;

    function getPos(evt) {
      var rect = canvas.getBoundingClientRect();
      var clientX = evt.touches ? evt.touches[0].clientX : evt.clientX;
      var clientY = evt.touches ? evt.touches[0].clientY : evt.clientY;
      return {
        x: ((clientX - rect.left) / rect.width) * canvas.width,
        y: ((clientY - rect.top) / rect.height) * canvas.height
      };
    }

    function start(evt) {
      evt.preventDefault();
      drawing = true;
      var pos = getPos(evt);
      lastX = pos.x;
      lastY = pos.y;
      ctx.strokeStyle = "#0f172a";
      ctx.lineWidth = 2.2;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
    }

    function move(evt) {
      if (!drawing) return;
      evt.preventDefault();
      var pos = getPos(evt);
      ctx.beginPath();
      ctx.moveTo(lastX, lastY);
      ctx.lineTo(pos.x, pos.y);
      ctx.stroke();
      lastX = pos.x;
      lastY = pos.y;
    }

    function end() {
      if (!drawing) return;
      drawing = false;
      state.signatureDataUrl = canvas.toDataURL("image/png");
      markSaved(true);
      renderPreview();
    }

    canvas.addEventListener("mousedown", start);
    canvas.addEventListener("mousemove", move);
    window.addEventListener("mouseup", end);
    canvas.addEventListener("touchstart", start, { passive: false });
    canvas.addEventListener("touchmove", move, { passive: false });
    window.addEventListener("touchend", end);
  }

  function redrawSigCanvasFromState() {
    var canvas = $("sigCanvas");
    if (!canvas) return;
    var ctx = canvas.getContext("2d");
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (!state.signatureDataUrl) return;
    var img = new Image();
    img.onload = function () {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      var scale = Math.min(canvas.width / img.width, canvas.height / img.height);
      var w = img.width * scale;
      var h = img.height * scale;
      ctx.drawImage(img, (canvas.width - w) / 2, (canvas.height - h) / 2, w, h);
    };
    img.src = state.signatureDataUrl;
  }

  /* ---------- Saved History Drawer + Analytics ---------- */
  function refreshHistoryBadge() {
    var list = S.loadHistory();
    $("historyCount").textContent = String(list.length);
  }

  function renderHistoryDrawer() {
    var list = S.loadHistory();
    var container = $("historyList");
    refreshHistoryBadge();

    // Compute mini analytics across current currency (or INR default)
    var cur = state.currency || "INR";
    var totalBilled = 0;
    var totalPaid = 0;
    var totalPending = 0;
    list.forEach(function (entry) {
      var amt = Number(entry.netPayable) || 0;
      totalBilled += amt;
      var st = entry.statusRaw || entry.status || "";
      if (st === "Paid") {
        totalPaid += amt;
      } else if (st === "Partially Paid" && entry.balanceDue != null) {
        totalPaid += Math.max(0, amt - Number(entry.balanceDue));
        totalPending += Number(entry.balanceDue);
      } else {
        totalPending += amt;
      }
    });
    $("statTotalBilled").textContent = U.formatMoney(totalBilled, cur);
    $("statTotalPaid").textContent = U.formatMoney(totalPaid, cur);
    $("statTotalPending").textContent = U.formatMoney(totalPending, cur);

    var q = historyQuery.trim().toLowerCase();
    var filtered = list.filter(function (entry) {
      var st = entry.statusRaw || entry.status || "";
      if (historyFilter !== "all" && st !== historyFilter) return false;
      if (q) {
        var hay = (entry.invoiceNo + " " + entry.clientName + " " + entry.status).toLowerCase();
        if (hay.indexOf(q) === -1) return false;
      }
      return true;
    });

    if (filtered.length === 0) {
      container.innerHTML =
        '<div class="empty-history">' +
          (list.length === 0
            ? "No saved invoices yet.<br />Click <strong>Save</strong> in the top bar to keep a copy of any bill here."
            : "No saved invoices match your search/filter.") +
        "</div>";
      return;
    }

    container.innerHTML = "";
    filtered.forEach(function (entry) {
      var entryCur = entry.currency || (entry.snapshot && entry.snapshot.currency) || "INR";
      var stRaw = entry.statusRaw || entry.status || "Pending";
      var tagClass =
        stRaw === "Paid"
          ? "tag-paid"
          : stRaw === "Pending"
          ? "tag-pending"
          : stRaw === "Partially Paid"
          ? "tag-partial"
          : stRaw === "Overdue"
          ? "tag-overdue"
          : "";

      var card = document.createElement("div");
      card.className = "history-card";
      card.innerHTML =
        '<div class="history-top">' +
          '<span class="history-inv-no">' + U.escapeHtml(entry.invoiceNo) + "</span>" +
          '<span class="history-amount">' + U.escapeHtml(U.formatMoney(entry.netPayable, entryCur)) + "</span>" +
        "</div>" +
        '<div class="history-meta">' +
          "<span>" + U.escapeHtml(entry.clientName) + "</span>" +
          "<span>•</span>" +
          "<span>" + U.escapeHtml(U.formatDisplayDate(entry.invoiceDate)) + "</span>" +
          '<span class="history-status-tag ' + tagClass + '">' + U.escapeHtml(entry.status) + "</span>" +
        "</div>" +
        '<div class="history-actions">' +
          (stRaw !== "Paid"
            ? '<button type="button" class="btn btn-xs btn-ghost" data-paid="1" title="Mark as Paid">✓ Mark Paid</button>'
            : "") +
          '<button type="button" class="btn btn-xs btn-secondary" data-load="1">Load</button>' +
          '<button type="button" class="btn btn-xs btn-ghost" data-dup="1">Duplicate</button>' +
          '<button type="button" class="icon-btn danger" data-del="1" title="Delete">✕</button>' +
        "</div>";

      var paidBtn = card.querySelector("[data-paid]");
      if (paidBtn) {
        paidBtn.addEventListener("click", function () {
          S.updateHistoryStatus(entry.id, "Paid");
          renderHistoryDrawer();
          showToast("Marked " + entry.invoiceNo + " as Paid");
        });
      }

      card.querySelector("[data-load]").addEventListener("click", function () {
        state = mergeWithDefaults(U.deepClone(entry.snapshot));
        markSaved(true);
        fullRefresh();
        closeHistoryDrawer();
        showToast("Loaded " + entry.invoiceNo);
      });

      card.querySelector("[data-dup]").addEventListener("click", function () {
        var dup = mergeWithDefaults(U.deepClone(entry.snapshot));
        dup.invoiceNo = U.incrementInvoiceNo(dup.invoiceNo);
        dup.invoiceDate = U.todayIsoDate();
        dup.paymentStatus = "Pending";
        state = dup;
        markSaved(true);
        fullRefresh();
        closeHistoryDrawer();
        showToast("Duplicated as " + state.invoiceNo);
      });

      card.querySelector("[data-del]").addEventListener("click", function () {
        S.deleteFromHistory(entry.id);
        renderHistoryDrawer();
        showToast("Deleted saved bill");
      });

      container.appendChild(card);
    });
  }

  function openHistoryDrawer() {
    renderHistoryDrawer();
    $("historyBackdrop").classList.remove("hidden");
  }

  function closeHistoryDrawer() {
    $("historyBackdrop").classList.add("hidden");
  }

  /* ---------- Rock-Solid Print / Save PDF Engine ---------- */
  function prepareForPrint() {
    isPrinting = true;
    syncPageSizeStyle();
    updatePageEstimate();

    var invNo = (state.invoiceNo || "Invoice").trim();
    var client = (state.client.name || "").trim();
    document.title = client ? invNo + " - " + client : invNo + " - Service Bill";

    // Clear all screen zoom inline transforms/dimensions so browser prints at native 100% width
    var sheet = $("invoiceSheet");
    var scaler = $("paperScaler");
    if (sheet) {
      sheet.style.transform = "none";
      sheet.style.transformOrigin = "";
    }
    if (scaler) {
      scaler.style.width = "";
      scaler.style.height = "";
      scaler.style.marginLeft = "";
      scaler.style.marginRight = "";
      scaler.style.marginBottom = "";
      scaler.style.transform = "";
    }
  }

  function restoreAfterPrint() {
    if (!isPrinting) return;
    isPrinting = false;
    document.title = originalDocTitle;
    updateScaledWrapperSize();
    updatePageEstimate();
  }

  function triggerPrint() {
    prepareForPrint();
    window.print();
    // Safety fallback if browser does not fire afterprint synchronously
    setTimeout(restoreAfterPrint, 1200);
  }

  /* ---------- Event Wiring ---------- */
  function bindStaticInputs() {
    function bindInput(id, setter, evt) {
      var el = $(id);
      if (!el) return;
      el.addEventListener(evt || "input", function () {
        setter(el);
        markSaved();
        renderPreview();
      });
    }

    // Undo / Redo
    $("btnUndo").addEventListener("click", performUndo);
    $("btnRedo").addEventListener("click", performRedo);

    // Document Type Presets
    $("docType").addEventListener("change", function (e) {
      var typeKey = e.target.value;
      var preset = D.DOC_PRESETS[typeKey];
      state.docType = typeKey;
      if (preset) {
        state.docTitle = preset.title;
        state.invoiceNo = U.replaceInvoicePrefix(state.invoiceNo, preset.prefix);
        state.netLabel = preset.netLabel;
        if (preset.enableGst) {
          state.enableGst = true;
          state.gstType = "cgst_sgst";
        }
        if (preset.paymentStatus) {
          state.paymentStatus = preset.paymentStatus;
        }
      }
      markSaved(true);
      populateStaticInputs();
      renderPreview();
      showToast("Switched to " + (preset ? preset.label : typeKey));
    });

    // Currency
    $("currencySelect").addEventListener("change", function (e) {
      state.currency = e.target.value;
      syncCurrencyLabels();
      markSaved(true);
      renderItemsEditor();
      refreshCatalogUI();
      renderPreview();
    });

    bindInput("docTitle", function (el) { state.docTitle = el.value; });
    bindInput("invoiceNo", function (el) { state.invoiceNo = el.value; });
    bindInput("invoiceDate", function (el) { state.invoiceDate = el.value; }, "change");
    bindInput("dueDate", function (el) { state.dueDate = el.value; }, "change");
    bindInput("paymentNote", function (el) { state.paymentNote = el.value; });
    bindInput("customStatusText", function (el) { state.customStatusText = el.value; });

    // Quick Due Date Chips
    document.querySelectorAll(".chip[data-due-days]").forEach(function (chip) {
      chip.addEventListener("click", function () {
        var val = chip.dataset.dueDays;
        if (val === "clear") {
          state.dueDate = "";
        } else {
          var base = state.invoiceDate || U.todayIsoDate();
          state.dueDate = U.addDaysIsoDate(base, Number(val) || 0);
        }
        $("dueDate").value = state.dueDate;
        markSaved(true);
        renderPreview();
      });
    });

    $("paymentStatus").addEventListener("change", function (e) {
      state.paymentStatus = e.target.value;
      $("customStatusWrap").classList.toggle("hidden", state.paymentStatus !== "Custom");
      markSaved(true);
      renderPreview();
    });

    $("showWatermark").addEventListener("change", function (e) {
      state.showWatermark = e.target.checked;
      markSaved(true);
      renderPreview();
    });

    $("btnNextInvNo").addEventListener("click", function () {
      state.invoiceNo = U.incrementInvoiceNo(state.invoiceNo);
      $("invoiceNo").value = state.invoiceNo;
      markSaved(true);
      renderPreview();
      showToast("Invoice No. updated to " + state.invoiceNo);
    });

    // Logo upload
    $("logoInput").addEventListener("change", function (e) {
      var file = e.target.files && e.target.files[0];
      if (!file) return;
      if (file.size > 2 * 1024 * 1024) {
        showToast("Please choose an image smaller than 2 MB");
        return;
      }
      var reader = new FileReader();
      reader.onload = function () {
        state.logoDataUrl = String(reader.result || "");
        updateLogoUi();
        markSaved(true);
        renderPreview();
        showToast("Logo uploaded");
      };
      reader.readAsDataURL(file);
      e.target.value = "";
    });

    $("btnRemoveLogo").addEventListener("click", function () {
      state.logoDataUrl = "";
      updateLogoUi();
      markSaved(true);
      renderPreview();
      showToast("Logo removed");
    });

    // Provider fields
    bindInput("providerName", function (el) { state.provider.name = el.value; });
    bindInput("providerPhone", function (el) { state.provider.phone = el.value; });
    bindInput("providerEmail", function (el) { state.provider.email = el.value; });
    bindInput("providerLocation", function (el) { state.provider.location = el.value; });
    bindInput("providerGstin", function (el) { state.provider.gstin = el.value; });

    $("btnSaveProvider").addEventListener("click", function () {
      S.saveProviderProfile(state);
      showToast("Saved provider, logo, payment & signature as default");
    });

    // Client fields & Address Book
    bindInput("clientName", function (el) { state.client.name = el.value; });
    bindInput("clientPhone", function (el) { state.client.phone = el.value; });
    bindInput("clientEmail", function (el) { state.client.email = el.value; });
    bindInput("clientAddress", function (el) { state.client.address = el.value; });
    bindInput("clientGstin", function (el) { state.client.gstin = el.value; });

    $("btnSaveClient").addEventListener("click", function () {
      if (!(state.client.name || "").trim()) {
        showToast("Enter a client name first");
        $("clientName").focus();
        return;
      }
      S.saveClient(state.client);
      refreshSavedClientsUI();
      showToast('Saved client "' + state.client.name.trim() + '"');
    });

    $("savedClientSelect").addEventListener("change", function (e) {
      var id = e.target.value;
      $("btnDeleteClient").disabled = !id;
      if (!id) return;
      var client = S.loadClients().find(function (c) { return c.id === id; });
      if (!client) return;
      state.client = {
        name: client.name,
        phone: client.phone,
        email: client.email,
        address: client.address,
        gstin: client.gstin
      };
      populateStaticInputs();
      markSaved(true);
      renderPreview();
      showToast("Loaded client " + client.name);
    });

    $("btnDeleteClient").addEventListener("click", function () {
      var id = $("savedClientSelect").value;
      if (!id) return;
      S.deleteClient(id);
      refreshSavedClientsUI();
      showToast("Removed saved client");
    });

    // Billing Table Mode & HSN
    document.querySelectorAll("#tableModeGroup .seg-btn").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var newTMode = btn.dataset.tmode;
        state.tableMode = newTMode;
        if (newTMode === "itemized") {
          state.items.forEach(function (it) {
            if (!it.qty) it.qty = 1;
            if (!it.rate && it.standardValue) it.rate = it.standardValue;
          });
          if (state.standardLabel === "Standard Package Value") {
            state.standardLabel = "Subtotal";
            $("standardLabelInput").value = state.standardLabel;
          }
          if (state.pricingMode === "package") {
            state.pricingMode = "sum";
            syncPricingModeUI();
          }
        } else {
          if (state.standardLabel === "Subtotal") {
            state.standardLabel = "Standard Package Value";
            $("standardLabelInput").value = state.standardLabel;
          }
        }
        syncTableModeUI();
        markSaved(true);
        renderItemsEditor();
        renderPreview();
      });
    });

    $("showHsn").addEventListener("change", function (e) {
      state.showHsn = e.target.checked;
      markSaved(true);
      renderItemsEditor();
      renderPreview();
    });

    // Catalog controls
    $("catalogSelect").addEventListener("change", function (e) {
      var hasVal = Boolean(e.target.value);
      $("btnInsertCatalog").disabled = !hasVal;
      $("btnDeleteCatalog").disabled = !hasVal;
    });

    $("btnInsertCatalog").addEventListener("click", function () {
      var id = $("catalogSelect").value;
      var preset = S.loadCatalog().find(function (x) { return x.id === id; });
      if (!preset) return;
      var item = U.deepClone(preset);
      item.id = U.uid();
      state.items.push(item);
      markSaved(true);
      renderItemsEditor();
      renderPreview();
      showToast('Added "' + item.title + '"');
    });

    $("btnDeleteCatalog").addEventListener("click", function () {
      var id = $("catalogSelect").value;
      if (!id) return;
      S.deleteCatalogItem(id);
      refreshCatalogUI();
      showToast("Removed item from catalog");
    });

    // Billing Summary & Pricing
    bindInput("summaryTitle", function (el) { state.summaryTitle = el.value; });
    bindInput("standardLabelInput", function (el) { state.standardLabel = el.value; });
    bindInput("discountLabelInput", function (el) { state.discountLabel = el.value; });
    bindInput("netLabelInput", function (el) { state.netLabel = el.value; });

    bindInput("packageNetInput", function (el) {
      state.packageNetTotal = el.value === "" ? 0 : Math.max(0, Number(el.value) || 0);
    });

    bindInput("fixedDiscountInput", function (el) {
      state.fixedDiscount = el.value === "" ? 0 : Math.max(0, Number(el.value) || 0);
    });

    // Pricing Mode Segmented Control
    document.querySelectorAll("#pricingModeGroup .seg-btn").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var newMode = btn.dataset.mode;
        var currentTotals = U.computeTotals(state);
        state.pricingMode = newMode;

        if (newMode === "package") {
          state.packageNetTotal = currentTotals.subtotalAfterDiscount;
          $("packageNetInput").value = state.packageNetTotal;
        } else if (newMode === "discount") {
          state.fixedDiscount = currentTotals.discountAmount;
          $("fixedDiscountInput").value = state.fixedDiscount;
        }

        syncPricingModeUI();
        markSaved(true);
        renderPreview();
      });
    });

    // Quick Discount % Chips
    document.querySelectorAll(".chip[data-pct]").forEach(function (chip) {
      chip.addEventListener("click", function () {
        var pct = Number(chip.dataset.pct) || 0;
        var totals = U.computeTotals(state);
        state.fixedDiscount = Math.round((totals.standardTotal * pct) / 100);
        $("fixedDiscountInput").value = state.fixedDiscount;
        markSaved(true);
        renderPreview();
      });
    });

    // GST, Advance, Round Off & Toggles
    $("enableGst").addEventListener("change", function (e) {
      state.enableGst = e.target.checked;
      $("gstControls").classList.toggle("hidden", !state.enableGst);
      markSaved(true);
      renderPreview();
    });

    $("gstType").addEventListener("change", function (e) {
      state.gstType = e.target.value;
      $("gstLabel").classList.toggle("hidden", state.gstType !== "single");
      markSaved(true);
      renderPreview();
    });

    bindInput("gstLabel", function (el) { state.gstLabel = el.value; });
    bindInput("gstRate", function (el) {
      state.gstRate = el.value === "" ? 0 : Math.max(0, Number(el.value) || 0);
    });

    $("enableAdvance").addEventListener("change", function (e) {
      state.enableAdvance = e.target.checked;
      $("advanceControls").classList.toggle("hidden", !state.enableAdvance);
      markSaved(true);
      renderPreview();
    });

    bindInput("advancePaidInput", function (el) {
      state.advancePaid = el.value === "" ? 0 : Math.max(0, Number(el.value) || 0);
    });

    $("enableRoundOff").addEventListener("change", function (e) {
      state.enableRoundOff = e.target.checked;
      markSaved(true);
      renderPreview();
    });

    $("showSavingsBadge").addEventListener("change", function (e) {
      state.showSavingsBadge = e.target.checked;
      markSaved(true);
      renderPreview();
    });

    $("hideZeroDiscount").addEventListener("change", function (e) {
      state.hideZeroDiscount = e.target.checked;
      markSaved(true);
      renderPreview();
    });

    // Amount in Words override
    $("amountWordsOverride").addEventListener("input", function (e) {
      state.amountWordsOverride = e.target.value;
      $("btnResetWords").classList.toggle("hidden", !state.amountWordsOverride.trim());
      markSaved();
      renderPreview();
    });

    $("btnResetWords").addEventListener("click", function () {
      state.amountWordsOverride = "";
      $("amountWordsOverride").value = "";
      $("btnResetWords").classList.add("hidden");
      markSaved(true);
      renderPreview();
    });

    // Add Line Item
    $("btnAddItem").addEventListener("click", function () {
      state.items.push({
        id: U.uid(),
        title: "",
        details: "",
        hsn: "",
        qty: 1,
        unit: "Unit",
        rate: 0,
        standardValue: 0,
        offeredType: state.pricingMode === "sum" ? "amount" : "included",
        offeredAmount: 0,
        offeredCustom: ""
      });
      markSaved(true);
      renderItemsEditor();
      renderPreview();
      var inputs = $("itemsList").querySelectorAll('input[data-field="title"]');
      if (inputs.length) inputs[inputs.length - 1].focus();
    });

    // Extra Sections
    $("btnAddSection").addEventListener("click", function () {
      state.extraSections.push({ id: U.uid(), title: "", body: "" });
      markSaved(true);
      renderExtraSectionsEditor();
      renderPreview();
    });

    $("btnAddScopeTemplate").addEventListener("click", function () {
      state.extraSections.push(D.createMaintenanceScopeTemplate());
      markSaved(true);
      renderExtraSectionsEditor();
      renderPreview();
      showToast("Added 6-Month Maintenance Scope section");
    });

    $("btnAddTermsTemplate").addEventListener("click", function () {
      state.extraSections.push(D.createTermsTemplate());
      markSaved(true);
      renderExtraSectionsEditor();
      renderPreview();
      showToast("Added Terms & Conditions section");
    });

    // Payment Details & UPI QR
    $("enablePaymentDetails").addEventListener("change", function (e) {
      state.enablePaymentDetails = e.target.checked;
      $("paymentDetailsFields").classList.toggle("hidden", !state.enablePaymentDetails);
      markSaved(true);
      renderPreview();
    });
    bindInput("payUpi", function (el) { state.paymentDetails.upi = el.value; });
    bindInput("payHolder", function (el) { state.paymentDetails.holder = el.value; });
    bindInput("payBank", function (el) { state.paymentDetails.bank = el.value; });
    bindInput("payIfsc", function (el) { state.paymentDetails.ifsc = el.value; });
    $("showUpiQr").addEventListener("change", function (e) {
      state.showUpiQr = e.target.checked;
      markSaved(true);
      renderPreview();
    });

    // Signature & Footer
    $("enableSignature").addEventListener("change", function (e) {
      state.enableSignature = e.target.checked;
      $("signatureFields").classList.toggle("hidden", !state.enableSignature);
      markSaved(true);
      renderPreview();
    });
    bindInput("signatoryLabel", function (el) { state.signatoryLabel = el.value; });
    bindInput("footerNote", function (el) { state.footerNote = el.value; });

    $("btnClearSig").addEventListener("click", function () {
      state.signatureDataUrl = "";
      redrawSigCanvasFromState();
      markSaved(true);
      renderPreview();
      showToast("Signature cleared");
    });

    $("sigUploadInput").addEventListener("change", function (e) {
      var file = e.target.files && e.target.files[0];
      if (!file) return;
      if (file.size > 1.5 * 1024 * 1024) {
        showToast("Please choose an image smaller than 1.5 MB");
        return;
      }
      var reader = new FileReader();
      reader.onload = function () {
        state.signatureDataUrl = String(reader.result || "");
        redrawSigCanvasFromState();
        markSaved(true);
        renderPreview();
        showToast("Signature uploaded");
      };
      reader.readAsDataURL(file);
      e.target.value = "";
    });

    // Theme Swatches + Custom Color Picker
    document.querySelectorAll(".swatch[data-theme]").forEach(function (swatch) {
      swatch.addEventListener("click", function () {
        state.theme = swatch.dataset.theme;
        syncThemeButtons();
        markSaved(true);
        renderPreview();
      });
    });

    $("customAccentInput").addEventListener("input", function (e) {
      state.theme = "custom";
      state.customAccent = e.target.value;
      syncThemeButtons();
      markSaved();
      renderPreview();
    });

    // Preview Toolbar Controls (Paper, Layout, Density, Fit 1 Page, Focus Mode)
    $("paperSizeSelect").addEventListener("change", function (e) {
      state.paperSize = e.target.value;
      syncPageSizeStyle();
      markSaved(true);
      renderPreview();
      if (autoFitActive) requestAnimationFrame(fitPreviewToWidth);
    });

    $("layoutStyleSelect").addEventListener("change", function (e) {
      state.layoutStyle = e.target.value;
      markSaved(true);
      renderPreview();
    });

    $("densitySelect").addEventListener("change", function (e) {
      state.density = e.target.value;
      markSaved(true);
      renderPreview();
    });

    $("fitOnePageToggle").addEventListener("change", function (e) {
      state.fitOnePage = e.target.checked;
      markSaved(true);
      renderPreview();
    });

    $("btnToggleFocus").addEventListener("click", function () {
      var ws = $("workspace");
      var focused = ws.classList.toggle("focus-preview");
      $("btnToggleFocus").classList.toggle("active", focused);
      if (autoFitActive) requestAnimationFrame(fitPreviewToWidth);
    });

    // Mobile Tabs
    document.querySelectorAll(".mobile-tab").forEach(function (tab) {
      tab.addEventListener("click", function () {
        var isPreview = tab.dataset.pane === "preview";
        document.querySelectorAll(".mobile-tab").forEach(function (t) {
          var act = t === tab;
          t.classList.toggle("active", act);
          t.setAttribute("aria-selected", act ? "true" : "false");
        });
        $("workspace").classList.toggle("mobile-show-preview", isPreview);
        if (isPreview) {
          requestAnimationFrame(fitPreviewToWidth);
        }
      });
    });

    // Top Bar Actions
    $("btnLoadSample").addEventListener("click", function () {
      var savedProvider = S.loadProviderProfile();
      state = D.createSampleInvoice();
      if (savedProvider && savedProvider.provider) {
        state.provider = U.deepClone(savedProvider.provider);
        state.logoDataUrl = savedProvider.logoDataUrl || "";
        state.signatureDataUrl = savedProvider.signatureDataUrl || "";
      }
      markSaved(true);
      fullRefresh();
      showToast("Loaded sample E-Commerce Service Bill");
    });

    $("btnNewBill").addEventListener("click", function () {
      var savedProvider = S.loadProviderProfile();
      var nextNo = U.incrementInvoiceNo(state.invoiceNo);
      state = D.createBlankInvoice(savedProvider, nextNo);
      markSaved(true);
      fullRefresh();
      showToast("Created new bill " + state.invoiceNo);
    });

    $("btnSaveBill").addEventListener("click", function () {
      var totals = U.computeTotals(state);
      S.saveToHistory(state, totals);
      refreshHistoryBadge();
      showToast("Saved " + (state.invoiceNo || "invoice") + " to history");
    });

    $("btnHistory").addEventListener("click", openHistoryDrawer);
    $("btnCloseHistory").addEventListener("click", closeHistoryDrawer);
    $("historyBackdrop").addEventListener("click", function (e) {
      if (e.target === $("historyBackdrop")) closeHistoryDrawer();
    });

    $("historySearch").addEventListener("input", function (e) {
      historyQuery = e.target.value;
      renderHistoryDrawer();
    });

    document.querySelectorAll("#historyFilterPills .filter-pill").forEach(function (pill) {
      pill.addEventListener("click", function () {
        historyFilter = pill.dataset.filter;
        document.querySelectorAll("#historyFilterPills .filter-pill").forEach(function (p) {
          p.classList.toggle("active", p === pill);
        });
        renderHistoryDrawer();
      });
    });

    $("btnExportCsv").addEventListener("click", function () {
      var list = S.loadHistory();
      if (list.length === 0) {
        showToast("No saved invoices to export");
        return;
      }
      S.downloadHistoryCsv(list);
      showToast("Exported invoices CSV ledger");
    });

    $("btnWhatsApp").addEventListener("click", function () {
      var totals = U.computeTotals(state);
      var text = U.generatePlainTextBill(state, totals);
      var url = U.buildWhatsAppUrl(state.client && state.client.phone, text);
      window.open(url, "_blank", "noopener,noreferrer");
    });

    $("btnCopyText").addEventListener("click", function () {
      var totals = U.computeTotals(state);
      var text = U.generatePlainTextBill(state, totals);
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(
          function () { showToast("Copied plain-text bill to clipboard"); },
          function () { fallbackCopy(text); }
        );
      } else {
        fallbackCopy(text);
      }
    });

    $("btnPrint").addEventListener("click", triggerPrint);

    // Export / Import JSON
    $("btnExportJson").addEventListener("click", function () {
      S.downloadJson(state);
      showToast("Exported invoice JSON");
    });

    $("importJsonInput").addEventListener("change", function (e) {
      var file = e.target.files && e.target.files[0];
      if (!file) return;
      var reader = new FileReader();
      reader.onload = function () {
        try {
          var parsed = JSON.parse(String(reader.result || ""));
          state = mergeWithDefaults(parsed);
          markSaved(true);
          fullRefresh();
          showToast("Imported invoice JSON");
        } catch (err) {
          showToast("Invalid JSON invoice file");
        }
      };
      reader.readAsText(file);
      e.target.value = "";
    });

    // Zoom Controls
    $("btnZoomOut").addEventListener("click", function () {
      autoFitActive = false;
      currentZoom = Math.max(0.35, Math.round((currentZoom - 0.1) * 100) / 100);
      updateScaledWrapperSize();
    });

    $("btnZoomIn").addEventListener("click", function () {
      autoFitActive = false;
      currentZoom = Math.min(1.4, Math.round((currentZoom + 0.1) * 100) / 100);
      updateScaledWrapperSize();
    });

    $("btnZoomFit").addEventListener("click", fitPreviewToWidth);

    // ResizeObserver for crisp auto-fit on any layout change
    if (typeof ResizeObserver !== "undefined") {
      var ro = new ResizeObserver(function () {
        if (autoFitActive && !isPrinting) fitPreviewToWidth();
      });
      ro.observe($("previewStage"));
    } else {
      window.addEventListener("resize", function () {
        if (autoFitActive && !isPrinting) fitPreviewToWidth();
      });
    }

    // Native print lifecycle (works for BOTH Print button AND Ctrl+P!)
    window.addEventListener("beforeprint", prepareForPrint);
    window.addEventListener("afterprint", restoreAfterPrint);

    // Keyboard shortcuts
    document.addEventListener("keydown", function (e) {
      var mod = e.ctrlKey || e.metaKey;
      var tag = (e.target && e.target.tagName) || "";
      var isEditable = tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";

      if (mod && e.key.toLowerCase() === "s") {
        e.preventDefault();
        var totals = U.computeTotals(state);
        S.saveToHistory(state, totals);
        refreshHistoryBadge();
        showToast("Saved " + (state.invoiceNo || "invoice") + " to history");
      } else if (mod && !isEditable && e.key.toLowerCase() === "z" && !e.shiftKey) {
        e.preventDefault();
        performUndo();
      } else if (mod && !isEditable && (e.key.toLowerCase() === "y" || (e.shiftKey && e.key.toLowerCase() === "z"))) {
        e.preventDefault();
        performRedo();
      } else if (e.key === "Escape") {
        closeHistoryDrawer();
      }
    });
  }

  function fallbackCopy(text) {
    var ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    try {
      document.execCommand("copy");
      showToast("Copied plain-text bill to clipboard");
    } catch (err) {
      showToast("Could not copy automatically");
    }
    document.body.removeChild(ta);
  }

  function fullRefresh() {
    populateStaticInputs();
    renderItemsEditor();
    renderExtraSectionsEditor();
    refreshSavedClientsUI();
    refreshCatalogUI();
    renderPreview();
    refreshHistoryBadge();
  }

  function init() {
    var savedDraft = S.loadDraft();
    if (savedDraft) {
      state = mergeWithDefaults(savedDraft);
    } else {
      state = D.createSampleInvoice();
      var savedProvider = S.loadProviderProfile();
      if (savedProvider && savedProvider.provider) {
        state.provider = U.deepClone(savedProvider.provider);
        state.logoDataUrl = savedProvider.logoDataUrl || "";
        state.signatureDataUrl = savedProvider.signatureDataUrl || "";
      }
    }

    initSignaturePad();
    bindStaticInputs();
    fullRefresh();

    // Seed initial undo snapshot
    lastCommittedJson = JSON.stringify(state);
    undoStack = [lastCommittedJson];
    redoStack = [];
    updateUndoButtons();

    requestAnimationFrame(function () {
      fitPreviewToWidth();
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
