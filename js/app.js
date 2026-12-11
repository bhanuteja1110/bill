(function () {
  "use strict";

  var U = window.BillUtils;
  var D = window.BillDefaults;
  var S = window.BillStorage;

  var state = null;
  var currentZoom = 1;
  var autoFitActive = true;
  var toastTimer = null;
  var originalDocTitle = document.title;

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

  function markSaved() {
    S.saveDraft(state);
    var ind = $("saveIndicator");
    if (ind) ind.textContent = "Draft saved";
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
          return Object.assign(
            {
              id: U.uid(),
              title: "",
              details: "",
              standardValue: 0,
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

  /* ---------- Sync Form Inputs from State ---------- */
  function populateStaticInputs() {
    $("docTitle").value = state.docTitle || "";
    $("invoiceNo").value = state.invoiceNo || "";
    $("invoiceDate").value = state.invoiceDate || "";
    $("paymentStatus").value = state.paymentStatus || "Pending";
    $("paymentNote").value = state.paymentNote || "";
    $("customStatusText").value = state.customStatusText || "";
    $("customStatusWrap").classList.toggle("hidden", state.paymentStatus !== "Custom");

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
    $("packageNetInput").value = state.packageNetTotal;
    $("fixedDiscountInput").value = state.fixedDiscount;
    $("standardLabelInput").value = state.standardLabel || "";
    $("discountLabelInput").value = state.discountLabel || "";
    $("netLabelInput").value = state.netLabel || "";

    $("enableGst").checked = Boolean(state.enableGst);
    $("gstLabel").value = state.gstLabel || "GST";
    $("gstRate").value = state.gstRate;
    $("gstControls").classList.toggle("hidden", !state.enableGst);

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

    $("enableSignature").checked = Boolean(state.enableSignature);
    $("signatureFields").classList.toggle("hidden", !state.enableSignature);
    $("signatoryLabel").value = state.signatoryLabel || "";
    $("footerNote").value = state.footerNote || "";

    syncThemeButtons();
    syncPricingModeUI();
  }

  function updateLogoUi() {
    var hasLogo = Boolean(state.logoDataUrl);
    $("logoStatus").textContent = hasLogo ? "Logo added to header" : "No logo uploaded";
    $("btnRemoveLogo").classList.toggle("hidden", !hasLogo);
  }

  function syncThemeButtons() {
    var swatches = document.querySelectorAll(".swatch");
    swatches.forEach(function (btn) {
      btn.classList.toggle("active", btn.dataset.theme === (state.theme || "slate"));
    });
  }

  function syncPricingModeUI() {
    var mode = state.pricingMode || "package";
    var btns = document.querySelectorAll("#pricingModeGroup .seg-btn");
    btns.forEach(function (b) {
      b.classList.toggle("active", b.dataset.mode === mode);
    });
    $("packageTargetWrap").classList.toggle("hidden", mode !== "package");
    $("fixedDiscountWrap").classList.toggle("hidden", mode !== "discount");
  }

  /* ---------- Render Line Items Editor ---------- */
  function renderItemsEditor() {
    var container = $("itemsList");
    container.innerHTML = "";

    state.items.forEach(function (item, idx) {
      var card = document.createElement("div");
      card.className = "item-editor";
      card.dataset.id = item.id;

      var showAmount = item.offeredType === "amount";
      var showCustom = item.offeredType === "custom";

      card.innerHTML =
        '<div class="item-editor-head">' +
          '<span class="item-badge">Item #' + (idx + 1) + '</span>' +
          '<div class="item-controls">' +
            '<button type="button" class="icon-btn" data-action="up" title="Move up"' + (idx === 0 ? " disabled" : "") + '>↑</button>' +
            '<button type="button" class="icon-btn" data-action="down" title="Move down"' + (idx === state.items.length - 1 ? " disabled" : "") + '>↓</button>' +
            '<button type="button" class="icon-btn" data-action="dup" title="Duplicate">⧉</button>' +
            '<button type="button" class="icon-btn danger" data-action="del" title="Remove item"' + (state.items.length <= 1 ? " disabled" : "") + '>✕</button>' +
          '</div>' +
        '</div>' +
        '<div class="field">' +
          '<label>Service / Item Title</label>' +
          '<input type="text" data-field="title" value="' + U.escapeHtml(item.title) + '" placeholder="e.g. Website Design & Deployment" />' +
        '</div>' +
        '<div class="field">' +
          '<label>Details / Scope Note <span class="opt">(optional)</span></label>' +
          '<textarea rows="2" data-field="details" placeholder="Shown neatly below or in parentheses">' + U.escapeHtml(item.details) + '</textarea>' +
        '</div>' +
        '<div class="item-price-grid">' +
          '<div class="field">' +
            '<label>Standard Value (INR)</label>' +
            '<input type="number" min="0" step="1" data-field="standardValue" value="' + U.escapeHtml(item.standardValue) + '" placeholder="0" />' +
          '</div>' +
          '<div class="field offered-composite">' +
            '<label>Offered Price (INR)</label>' +
            '<select data-field="offeredType">' +
              '<option value="included"' + (item.offeredType === "included" ? " selected" : "") + '>Included</option>' +
              '<option value="free"' + (item.offeredType === "free" ? " selected" : "") + '>FREE (Included)</option>' +
              '<option value="amount"' + (item.offeredType === "amount" ? " selected" : "") + '>Amount (₹)</option>' +
              '<option value="custom"' + (item.offeredType === "custom" ? " selected" : "") + '>Custom Text</option>' +
            '</select>' +
            '<input type="number" min="0" step="1" data-field="offeredAmount" class="' + (showAmount ? "" : "hidden") + '" value="' + U.escapeHtml(item.offeredAmount) + '" placeholder="Enter ₹ amount" />' +
            '<input type="text" data-field="offeredCustom" class="' + (showCustom ? "" : "hidden") + '" value="' + U.escapeHtml(item.offeredCustom) + '" placeholder="e.g. Complimentary" />' +
          '</div>' +
        '</div>';

      // Bind field inputs without re-rendering editor DOM
      card.querySelectorAll("[data-field]").forEach(function (input) {
        var field = input.dataset.field;
        var evtName = input.tagName === "SELECT" ? "change" : "input";
        input.addEventListener(evtName, function () {
          var targetItem = state.items.find(function (x) { return x.id === item.id; });
          if (!targetItem) return;

          if (field === "standardValue" || field === "offeredAmount") {
            targetItem[field] = input.value === "" ? 0 : Math.max(0, Number(input.value) || 0);
          } else {
            targetItem[field] = input.value;
          }

          if (field === "offeredType") {
            var amtEl = card.querySelector('[data-field="offeredAmount"]');
            var custEl = card.querySelector('[data-field="offeredCustom"]');
            amtEl.classList.toggle("hidden", input.value !== "amount");
            custEl.classList.toggle("hidden", input.value !== "custom");
            if (input.value === "amount") amtEl.focus();
            if (input.value === "custom") custEl.focus();
          }

          markSaved();
          renderPreview();
        });
      });

      // Bind item actions
      card.querySelectorAll("[data-action]").forEach(function (btn) {
        btn.addEventListener("click", function () {
          var act = btn.dataset.action;
          var currentIdx = state.items.findIndex(function (x) { return x.id === item.id; });
          if (currentIdx < 0) return;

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

          markSaved();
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
          '<span class="item-badge">Section ' + (idx + 2) + '</span>' +
          '<button type="button" class="icon-btn danger" data-remove="1" title="Remove section">✕</button>' +
        '</div>' +
        '<div class="field">' +
          '<label>Heading</label>' +
          '<input type="text" data-sec="title" value="' + U.escapeHtml(sec.title) + '" placeholder="e.g. Maintenance Scope / Terms" />' +
        '</div>' +
        '<div class="field">' +
          '<label>Details <span class="opt">(prefix lines with "- " for bullets)</span></label>' +
          '<textarea rows="3" data-sec="body" placeholder="- Bullet item 1&#10;- Bullet item 2">' + U.escapeHtml(sec.body) + '</textarea>' +
        '</div>';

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
        markSaved();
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

  function renderPreview() {
    var totals = U.computeTotals(state);
    var status = U.getStatusDisplay(state);

    // Update editor summary strip
    $("editorStandardTotal").textContent = U.formatINR(totals.standardTotal);
    $("editorDiscountVal").textContent = totals.discountAmount > 0 ? "− " + U.formatINR(totals.discountAmount) : "₹0";
    $("editorNetTotal").textContent = U.formatINR(totals.netPayable);

    // Theme class on invoice sheet
    var sheet = $("invoiceSheet");
    sheet.className = "invoice-sheet theme-" + (state.theme || "slate");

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
      hintEl.textContent = "Fill From & Bill To details before printing";
      hintEl.classList.add("warn");
    } else {
      hintEl.textContent = "Ready to print or save as PDF";
      hintEl.classList.remove("warn");
    }

    // Billing Summary Table
    $("pvSummaryTitle").textContent = (state.summaryTitle || "1. Billing Summary").trim();

    var tbody = $("pvItemsBody");
    var rowsHtml = state.items
      .map(function (item, idx) {
        var offered = U.getItemOfferedDisplay(item);
        var offeredClass =
          offered.kind === "free"
            ? "offered-free"
            : offered.kind === "amount"
            ? "offered-amount"
            : "offered-included";

        var detailsText = (item.details || "").trim();
        var formattedDetails = "";
        if (detailsText) {
          var wrapped = detailsText.startsWith("(") && detailsText.endsWith(")")
            ? detailsText
            : "(" + detailsText + ")";
          formattedDetails = '<div class="item-details-line">' + U.escapeHtml(wrapped) + "</div>";
        }

        return (
          "<tr>" +
            '<td class="cell-num">' + (idx + 1) + "</td>" +
            "<td>" +
              '<div class="item-title-line">' + U.escapeHtml(item.title || "Untitled Service") + "</div>" +
              formattedDetails +
            "</td>" +
            '<td class="cell-money">' + U.escapeHtml(U.formatINR(item.standardValue)) + "</td>" +
            '<td class="cell-offered ' + offeredClass + '">' + U.escapeHtml(offered.text) + "</td>" +
          "</tr>"
        );
      })
      .join("");
    tbody.innerHTML = rowsHtml;

    // Summary Footer Rows (matches user's exact column structure!)
    var footHtml = "";
    footHtml +=
      '<tr class="sum-row-standard">' +
        "<td></td>" +
        "<td>" + U.escapeHtml((state.standardLabel || "Standard Package Value").trim()) + "</td>" +
        '<td class="cell-money">' + U.escapeHtml(U.formatINR(totals.standardTotal)) + "</td>" +
        "<td></td>" +
      "</tr>";

    if (totals.discountAmount > 0 || !state.hideZeroDiscount) {
      var badgeHtml =
        state.showSavingsBadge && totals.savingsPercent > 0
          ? '<span class="savings-pill">' + totals.savingsPercent + "% OFF</span>"
          : "";
      footHtml +=
        '<tr class="sum-row-discount">' +
          "<td></td>" +
          "<td>" + U.escapeHtml((state.discountLabel || "Special Client Discount").trim()) + badgeHtml + "</td>" +
          '<td class="cell-money">− ' + U.escapeHtml(U.formatINR(totals.discountAmount)) + "</td>" +
          "<td></td>" +
        "</tr>";
    }

    if (totals.gstEnabled) {
      footHtml +=
        '<tr class="sum-row-tax">' +
          "<td></td>" +
          "<td>" + U.escapeHtml((state.gstLabel || "GST").trim()) + " (" + totals.gstRate + "%)</td>" +
          "<td></td>" +
          '<td class="cell-money">' + U.escapeHtml(U.formatINR(totals.gstAmount)) + "</td>" +
        "</tr>";
    }

    footHtml +=
      '<tr class="sum-row-net">' +
        "<td></td>" +
        '<td class="net-label">' + U.escapeHtml((state.netLabel || "NET TOTAL PAYABLE").trim()) + "</td>" +
        "<td></td>" +
        '<td class="net-amount">' + U.escapeHtml(U.formatINR(totals.netPayable)) + "</td>" +
      "</tr>";

    $("pvSummaryFoot").innerHTML = footHtml;

    // Amount in Words
    var autoWords = U.amountToWordsLine(totals.netPayable);
    var overrideWords = (state.amountWordsOverride || "").trim();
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

    // Optional Payment Box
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
        payBox.innerHTML =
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
      footerEl.innerHTML =
        '<div class="inv-footer-note">' + U.escapeHtml((state.footerNote || "").trim()) + "</div>" +
        '<div class="inv-signatory">' +
          '<div class="inv-sig-line"></div>' +
          '<div class="inv-sig-name">' + U.escapeHtml(sigName) + "</div>" +
          '<div class="inv-sig-role">' + U.escapeHtml((state.signatoryLabel || "Authorized Signatory").trim()) + "</div>" +
        "</div>";
      footerEl.classList.remove("hidden");
    } else {
      footerEl.classList.add("hidden");
    }

    // Keep zoom wrapper height tidy
    updateScaledWrapperSize();
  }

  /* ---------- Preview Zoom & Auto-Fit ---------- */
  function updateScaledWrapperSize() {
    var sheet = $("invoiceSheet");
    var scaler = $("paperScaler");
    if (!sheet || !scaler) return;

    // Reset margin bottom first so we measure accurately
    scaler.style.transform = "scale(" + currentZoom + ")";
    var naturalH = sheet.offsetHeight;
    var naturalW = sheet.offsetWidth;
    var deltaH = naturalH * (currentZoom - 1);
    var deltaW = naturalW * (currentZoom - 1);
    scaler.style.marginBottom = deltaH + "px";
    scaler.style.marginLeft = deltaW < 0 ? deltaW / 2 + "px" : "0px";
    scaler.style.marginRight = deltaW < 0 ? deltaW / 2 + "px" : "0px";

    $("zoomReadout").textContent = Math.round(currentZoom * 100) + "%";
  }

  function fitPreviewToWidth() {
    var stage = $("previewStage");
    var sheet = $("invoiceSheet");
    if (!stage || !sheet) return;
    var available = stage.clientWidth - 48;
    var sheetW = sheet.offsetWidth || 794;
    var fit = Math.min(1, Math.max(0.5, available / sheetW));
    currentZoom = Math.round(fit * 20) / 20;
    autoFitActive = true;
    updateScaledWrapperSize();
  }

  /* ---------- Saved History Drawer ---------- */
  function refreshHistoryBadge() {
    var list = S.loadHistory();
    $("historyCount").textContent = String(list.length);
  }

  function renderHistoryDrawer() {
    var list = S.loadHistory();
    var container = $("historyList");
    refreshHistoryBadge();

    if (list.length === 0) {
      container.innerHTML =
        '<div class="empty-history">' +
          "No saved invoices yet.<br />Click <strong>Save</strong> in the top bar to keep a copy of any bill here." +
        "</div>";
      return;
    }

    container.innerHTML = "";
    list.forEach(function (entry) {
      var card = document.createElement("div");
      card.className = "history-card";
      card.innerHTML =
        '<div class="history-top">' +
          '<span class="history-inv-no">' + U.escapeHtml(entry.invoiceNo) + "</span>" +
          '<span class="history-amount">' + U.escapeHtml(U.formatINR(entry.netPayable)) + "</span>" +
        "</div>" +
        '<div class="history-meta">' +
          "<span>" + U.escapeHtml(entry.clientName) + "</span>" +
          "<span>•</span>" +
          "<span>" + U.escapeHtml(U.formatDisplayDate(entry.invoiceDate)) + "</span>" +
          "<span>•</span>" +
          "<span>" + U.escapeHtml(entry.status) + "</span>" +
        "</div>" +
        '<div class="history-actions">' +
          '<button type="button" class="btn btn-xs btn-secondary" data-load="1">Load</button>' +
          '<button type="button" class="btn btn-xs btn-ghost" data-dup="1">Duplicate</button>' +
          '<button type="button" class="icon-btn danger" data-del="1" title="Delete">✕</button>' +
        "</div>";

      card.querySelector("[data-load]").addEventListener("click", function () {
        state = mergeWithDefaults(U.deepClone(entry.snapshot));
        markSaved();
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
        markSaved();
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

  /* ---------- Print / Save PDF ---------- */
  function triggerPrint() {
    var invNo = (state.invoiceNo || "Invoice").trim();
    var client = (state.client.name || "").trim();
    document.title = client ? invNo + " - " + client : invNo + " - Service Bill";

    var restore = function () {
      document.title = originalDocTitle;
      window.removeEventListener("afterprint", restore);
    };
    window.addEventListener("afterprint", restore);
    window.print();
    setTimeout(restore, 2000);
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

    bindInput("docTitle", function (el) { state.docTitle = el.value; });
    bindInput("invoiceNo", function (el) { state.invoiceNo = el.value; });
    bindInput("invoiceDate", function (el) { state.invoiceDate = el.value; }, "change");
    bindInput("paymentNote", function (el) { state.paymentNote = el.value; });
    bindInput("customStatusText", function (el) { state.customStatusText = el.value; });

    $("paymentStatus").addEventListener("change", function (e) {
      state.paymentStatus = e.target.value;
      $("customStatusWrap").classList.toggle("hidden", state.paymentStatus !== "Custom");
      markSaved();
      renderPreview();
    });

    $("btnNextInvNo").addEventListener("click", function () {
      state.invoiceNo = U.incrementInvoiceNo(state.invoiceNo);
      $("invoiceNo").value = state.invoiceNo;
      markSaved();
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
        markSaved();
        renderPreview();
        showToast("Logo uploaded");
      };
      reader.readAsDataURL(file);
      e.target.value = "";
    });

    $("btnRemoveLogo").addEventListener("click", function () {
      state.logoDataUrl = "";
      updateLogoUi();
      markSaved();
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
      showToast("Saved provider details as default");
    });

    // Client fields
    bindInput("clientName", function (el) { state.client.name = el.value; });
    bindInput("clientPhone", function (el) { state.client.phone = el.value; });
    bindInput("clientEmail", function (el) { state.client.email = el.value; });
    bindInput("clientAddress", function (el) { state.client.address = el.value; });
    bindInput("clientGstin", function (el) { state.client.gstin = el.value; });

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

        // Carry current values smoothly when switching modes
        if (newMode === "package") {
          state.packageNetTotal = currentTotals.subtotalAfterDiscount;
          $("packageNetInput").value = state.packageNetTotal;
        } else if (newMode === "discount") {
          state.fixedDiscount = currentTotals.discountAmount;
          $("fixedDiscountInput").value = state.fixedDiscount;
        }

        syncPricingModeUI();
        markSaved();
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
        markSaved();
        renderPreview();
      });
    });

    // GST & Toggles
    $("enableGst").addEventListener("change", function (e) {
      state.enableGst = e.target.checked;
      $("gstControls").classList.toggle("hidden", !state.enableGst);
      markSaved();
      renderPreview();
    });
    bindInput("gstLabel", function (el) { state.gstLabel = el.value; });
    bindInput("gstRate", function (el) {
      state.gstRate = el.value === "" ? 0 : Math.max(0, Number(el.value) || 0);
    });

    $("showSavingsBadge").addEventListener("change", function (e) {
      state.showSavingsBadge = e.target.checked;
      markSaved();
      renderPreview();
    });

    $("hideZeroDiscount").addEventListener("change", function (e) {
      state.hideZeroDiscount = e.target.checked;
      markSaved();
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
      markSaved();
      renderPreview();
    });

    // Add Line Item
    $("btnAddItem").addEventListener("click", function () {
      state.items.push({
        id: U.uid(),
        title: "",
        details: "",
        standardValue: 0,
        offeredType: state.pricingMode === "sum" ? "amount" : "included",
        offeredAmount: 0,
        offeredCustom: ""
      });
      markSaved();
      renderItemsEditor();
      renderPreview();
      var inputs = $("itemsList").querySelectorAll('input[data-field="title"]');
      if (inputs.length) inputs[inputs.length - 1].focus();
    });

    // Extra Sections
    $("btnAddSection").addEventListener("click", function () {
      state.extraSections.push({
        id: U.uid(),
        title: "",
        body: ""
      });
      markSaved();
      renderExtraSectionsEditor();
      renderPreview();
    });

    $("btnAddScopeTemplate").addEventListener("click", function () {
      state.extraSections.push(D.createMaintenanceScopeTemplate());
      markSaved();
      renderExtraSectionsEditor();
      renderPreview();
      showToast("Added 6-Month Maintenance Scope section");
    });

    // Payment Details & Signature Toggles
    $("enablePaymentDetails").addEventListener("change", function (e) {
      state.enablePaymentDetails = e.target.checked;
      $("paymentDetailsFields").classList.toggle("hidden", !state.enablePaymentDetails);
      markSaved();
      renderPreview();
    });
    bindInput("payUpi", function (el) { state.paymentDetails.upi = el.value; });
    bindInput("payHolder", function (el) { state.paymentDetails.holder = el.value; });
    bindInput("payBank", function (el) { state.paymentDetails.bank = el.value; });
    bindInput("payIfsc", function (el) { state.paymentDetails.ifsc = el.value; });

    $("enableSignature").addEventListener("change", function (e) {
      state.enableSignature = e.target.checked;
      $("signatureFields").classList.toggle("hidden", !state.enableSignature);
      markSaved();
      renderPreview();
    });
    bindInput("signatoryLabel", function (el) { state.signatoryLabel = el.value; });
    bindInput("footerNote", function (el) { state.footerNote = el.value; });

    // Theme Swatches
    document.querySelectorAll(".swatch").forEach(function (swatch) {
      swatch.addEventListener("click", function () {
        state.theme = swatch.dataset.theme;
        syncThemeButtons();
        markSaved();
        renderPreview();
      });
    });

    // Top Bar Actions
    $("btnLoadSample").addEventListener("click", function () {
      var savedProvider = S.loadProviderProfile();
      state = D.createSampleInvoice();
      if (savedProvider && savedProvider.provider) {
        state.provider = U.deepClone(savedProvider.provider);
        state.logoDataUrl = savedProvider.logoDataUrl || "";
      }
      markSaved();
      fullRefresh();
      showToast("Loaded sample E-Commerce Service Bill");
    });

    $("btnNewBill").addEventListener("click", function () {
      var savedProvider = S.loadProviderProfile();
      var nextNo = U.incrementInvoiceNo(state.invoiceNo);
      state = D.createBlankInvoice(savedProvider, nextNo);
      markSaved();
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
          markSaved();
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
      currentZoom = Math.max(0.5, Math.round((currentZoom - 0.1) * 100) / 100);
      updateScaledWrapperSize();
    });

    $("btnZoomIn").addEventListener("click", function () {
      autoFitActive = false;
      currentZoom = Math.min(1.25, Math.round((currentZoom + 0.1) * 100) / 100);
      updateScaledWrapperSize();
    });

    $("btnZoomFit").addEventListener("click", fitPreviewToWidth);

    window.addEventListener("resize", function () {
      if (autoFitActive) fitPreviewToWidth();
    });

    // Keyboard shortcuts
    document.addEventListener("keydown", function (e) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        var totals = U.computeTotals(state);
        S.saveToHistory(state, totals);
        refreshHistoryBadge();
        showToast("Saved " + (state.invoiceNo || "invoice") + " to history");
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
      }
    }

    bindStaticInputs();
    fullRefresh();

    // Auto-fit A4 preview after initial layout paints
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
