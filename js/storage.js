(function (global) {
  "use strict";

  var KEYS = {
    DRAFT: "billgen_v1_draft",
    PROVIDER: "billgen_v1_provider",
    HISTORY: "billgen_v1_history",
    CLIENTS: "billgen_v1_clients",
    CATALOG: "billgen_v1_catalog"
  };

  function safeGet(key, fallback) {
    try {
      var raw = global.localStorage.getItem(key);
      if (!raw) return fallback;
      return JSON.parse(raw);
    } catch (err) {
      return fallback;
    }
  }

  function safeSet(key, value) {
    try {
      global.localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch (err) {
      return false;
    }
  }

  /* ---------- Draft & Provider ---------- */
  function loadDraft() {
    return safeGet(KEYS.DRAFT, null);
  }

  function saveDraft(state) {
    return safeSet(KEYS.DRAFT, state);
  }

  function loadProviderProfile() {
    return safeGet(KEYS.PROVIDER, null);
  }

  function saveProviderProfile(state) {
    return safeSet(KEYS.PROVIDER, {
      provider: state.provider,
      logoDataUrl: state.logoDataUrl || "",
      signatureDataUrl: state.signatureDataUrl || "",
      paymentDetails: state.paymentDetails || null
    });
  }

  /* ---------- Saved Invoices History ---------- */
  function loadHistory() {
    var list = safeGet(KEYS.HISTORY, []);
    return Array.isArray(list) ? list : [];
  }

  function saveToHistory(state, totals) {
    var list = loadHistory();
    var statusInfo = global.BillUtils.getStatusDisplay(state);
    var entry = {
      id: global.BillUtils.uid(),
      savedAt: new Date().toISOString(),
      invoiceNo: state.invoiceNo || "Untitled",
      clientName: (state.client && state.client.name) || "Unnamed Client",
      invoiceDate: state.invoiceDate || "",
      status: statusInfo.label,
      statusRaw: statusInfo.raw,
      currency: state.currency || "INR",
      netPayable: totals.netPayable,
      balanceDue: totals.balanceDue,
      snapshot: global.BillUtils.deepClone(state)
    };

    var existingIdx = list.findIndex(function (item) {
      return item.invoiceNo === entry.invoiceNo && item.clientName === entry.clientName;
    });
    if (existingIdx >= 0) {
      entry.id = list[existingIdx].id;
      list.splice(existingIdx, 1);
    }
    list.unshift(entry);
    if (list.length > 100) list = list.slice(0, 100);
    safeSet(KEYS.HISTORY, list);
    return list;
  }

  function updateHistoryStatus(id, newStatus) {
    var list = loadHistory();
    list.forEach(function (item) {
      if (item.id === id) {
        item.status = newStatus;
        item.statusRaw = newStatus;
        if (item.snapshot) {
          item.snapshot.paymentStatus = newStatus;
          if (newStatus === "Paid") {
            item.balanceDue = 0;
          }
        }
      }
    });
    safeSet(KEYS.HISTORY, list);
    return list;
  }

  function deleteFromHistory(id) {
    var list = loadHistory().filter(function (item) {
      return item.id !== id;
    });
    safeSet(KEYS.HISTORY, list);
    return list;
  }

  /* ---------- Saved Clients Address Book ---------- */
  function loadClients() {
    var list = safeGet(KEYS.CLIENTS, []);
    return Array.isArray(list) ? list : [];
  }

  function saveClient(client) {
    var name = (client && client.name || "").trim();
    if (!name) return loadClients();
    var list = loadClients();
    var entry = {
      id: global.BillUtils.uid(),
      name: name,
      phone: (client.phone || "").trim(),
      email: (client.email || "").trim(),
      address: (client.address || "").trim(),
      gstin: (client.gstin || "").trim()
    };
    var idx = list.findIndex(function (c) {
      return c.name.toLowerCase() === name.toLowerCase();
    });
    if (idx >= 0) {
      entry.id = list[idx].id;
      list.splice(idx, 1);
    }
    list.unshift(entry);
    if (list.length > 100) list = list.slice(0, 100);
    safeSet(KEYS.CLIENTS, list);
    return list;
  }

  function deleteClient(id) {
    var list = loadClients().filter(function (c) { return c.id !== id; });
    safeSet(KEYS.CLIENTS, list);
    return list;
  }

  /* ---------- Reusable Service / Item Catalog ---------- */
  function loadCatalog() {
    var list = safeGet(KEYS.CATALOG, []);
    return Array.isArray(list) ? list : [];
  }

  function saveCatalogItem(item) {
    var title = (item && item.title || "").trim();
    if (!title) return loadCatalog();
    var list = loadCatalog();
    var entry = {
      id: global.BillUtils.uid(),
      title: title,
      details: (item.details || "").trim(),
      hsn: (item.hsn || "").trim(),
      qty: item.qty == null ? 1 : item.qty,
      unit: (item.unit || "Unit").trim(),
      rate: item.rate == null ? (item.standardValue || 0) : item.rate,
      standardValue: item.standardValue || 0,
      offeredType: item.offeredType || "included",
      offeredAmount: item.offeredAmount || 0,
      offeredCustom: item.offeredCustom || ""
    };
    var idx = list.findIndex(function (x) {
      return x.title.toLowerCase() === title.toLowerCase();
    });
    if (idx >= 0) {
      entry.id = list[idx].id;
      list.splice(idx, 1);
    }
    list.unshift(entry);
    if (list.length > 80) list = list.slice(0, 80);
    safeSet(KEYS.CATALOG, list);
    return list;
  }

  function deleteCatalogItem(id) {
    var list = loadCatalog().filter(function (x) { return x.id !== id; });
    safeSet(KEYS.CATALOG, list);
    return list;
  }

  /* ---------- File Downloads ---------- */
  function triggerDownload(content, filename, mime) {
    var blob = new Blob([content], { type: mime });
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () {
      URL.revokeObjectURL(url);
    }, 500);
  }

  function downloadJson(state) {
    var safeNo = (state.invoiceNo || "invoice").replace(/[^a-zA-Z0-9_-]+/g, "_");
    triggerDownload(JSON.stringify(state, null, 2), safeNo + ".json", "application/json");
  }

  function downloadHistoryCsv(historyList) {
    var csv = global.BillUtils.generateHistoryCsv(historyList);
    var dateTag = global.BillUtils.todayIsoDate();
    triggerDownload(csv, "invoices-ledger-" + dateTag + ".csv", "text/csv;charset=utf-8");
  }

  global.BillStorage = {
    loadDraft: loadDraft,
    saveDraft: saveDraft,
    loadProviderProfile: loadProviderProfile,
    saveProviderProfile: saveProviderProfile,
    loadHistory: loadHistory,
    saveToHistory: saveToHistory,
    updateHistoryStatus: updateHistoryStatus,
    deleteFromHistory: deleteFromHistory,
    loadClients: loadClients,
    saveClient: saveClient,
    deleteClient: deleteClient,
    loadCatalog: loadCatalog,
    saveCatalogItem: saveCatalogItem,
    deleteCatalogItem: deleteCatalogItem,
    downloadJson: downloadJson,
    downloadHistoryCsv: downloadHistoryCsv
  };
})(window);
