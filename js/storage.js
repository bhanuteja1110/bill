(function (global) {
  "use strict";

  var KEYS = {
    DRAFT: "billgen_v1_draft",
    PROVIDER: "billgen_v1_provider",
    HISTORY: "billgen_v1_history"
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
      paymentDetails: state.paymentDetails || null
    });
  }

  function loadHistory() {
    var list = safeGet(KEYS.HISTORY, []);
    return Array.isArray(list) ? list : [];
  }

  function saveToHistory(state, totals) {
    var list = loadHistory();
    var entry = {
      id: global.BillUtils.uid(),
      savedAt: new Date().toISOString(),
      invoiceNo: state.invoiceNo || "Untitled",
      clientName: (state.client && state.client.name) || "Unnamed Client",
      invoiceDate: state.invoiceDate || "",
      status: global.BillUtils.getStatusDisplay(state).label,
      netPayable: totals.netPayable,
      snapshot: global.BillUtils.deepClone(state)
    };

    // Replace existing entry with same invoice number if present, otherwise prepend
    var existingIdx = list.findIndex(function (item) {
      return item.invoiceNo === entry.invoiceNo && item.clientName === entry.clientName;
    });
    if (existingIdx >= 0) {
      entry.id = list[existingIdx].id;
      list.splice(existingIdx, 1);
    }
    list.unshift(entry);
    if (list.length > 50) list = list.slice(0, 50);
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

  function downloadJson(state) {
    var safeNo = (state.invoiceNo || "invoice").replace(/[^a-zA-Z0-9_-]+/g, "_");
    var blob = new Blob([JSON.stringify(state, null, 2)], { type: "application/json" });
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url;
    a.download = safeNo + ".json";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () {
      URL.revokeObjectURL(url);
    }, 500);
  }

  global.BillStorage = {
    loadDraft: loadDraft,
    saveDraft: saveDraft,
    loadProviderProfile: loadProviderProfile,
    saveProviderProfile: saveProviderProfile,
    loadHistory: loadHistory,
    saveToHistory: saveToHistory,
    deleteFromHistory: deleteFromHistory,
    downloadJson: downloadJson
  };
})(window);
