(function (global) {
  "use strict";

  var MONTHS = [
    "January", "February", "March", "April", "May", "June",
    "July", "August", "September", "October", "November", "December"
  ];

  var ONES = [
    "", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine",
    "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen",
    "Seventeen", "Eighteen", "Nineteen"
  ];

  var TENS = [
    "", "", "Twenty", "Thirty", "Forty", "Fifty",
    "Sixty", "Seventy", "Eighty", "Ninety"
  ];

  var CURRENCIES = {
    INR: { code: "INR", symbol: "₹", locale: "en-IN", major: "Rupees", minor: "Paise", indian: true, suffix: "/-" },
    USD: { code: "USD", symbol: "$", locale: "en-US", major: "Dollars", minor: "Cents", indian: false, suffix: "" },
    EUR: { code: "EUR", symbol: "€", locale: "en-IE", major: "Euros", minor: "Cents", indian: false, suffix: "" },
    GBP: { code: "GBP", symbol: "£", locale: "en-GB", major: "Pounds", minor: "Pence", indian: false, suffix: "" },
    AED: { code: "AED", symbol: "AED ", locale: "en-US", major: "Dirhams", minor: "Fils", indian: false, suffix: "" }
  };

  function getCurrency(code) {
    return CURRENCIES[code] || CURRENCIES.INR;
  }

  function round2(n) {
    var num = Number(n);
    if (!Number.isFinite(num)) return 0;
    return Math.round((num + Number.EPSILON) * 100) / 100;
  }

  function formatNumber(value, currencyCode) {
    var cur = getCurrency(currencyCode);
    var num = Math.abs(round2(value));
    var hasDecimals = Math.abs(num - Math.round(num)) > 0.001;
    return num.toLocaleString(cur.locale, {
      minimumFractionDigits: hasDecimals ? 2 : 0,
      maximumFractionDigits: hasDecimals ? 2 : 0
    });
  }

  function formatIndianNumber(value) {
    return formatNumber(value, "INR");
  }

  function formatMoney(value, currencyCode) {
    var cur = getCurrency(currencyCode);
    var num = round2(value);
    var sign = num < 0 ? "− " : "";
    return sign + cur.symbol + formatNumber(num, cur.code);
  }

  function formatINR(value) {
    return formatMoney(value, "INR");
  }

  function twoDigitsToWords(n) {
    if (n === 0) return "";
    if (n < 20) return ONES[n];
    var t = Math.floor(n / 10);
    var o = n % 10;
    return o ? TENS[t] + "-" + ONES[o] : TENS[t];
  }

  function threeDigitsToWords(n) {
    if (n === 0) return "";
    var h = Math.floor(n / 100);
    var rem = n % 100;
    var parts = [];
    if (h > 0) parts.push(ONES[h] + " Hundred");
    if (rem > 0) parts.push(twoDigitsToWords(rem));
    return parts.join(" ");
  }

  function integerToIndianWords(num) {
    var n = Math.floor(Math.abs(num));
    if (n === 0) return "Zero";

    var parts = [];
    var crore = Math.floor(n / 10000000);
    var remAfterCrore = n % 10000000;
    var lakh = Math.floor(remAfterCrore / 100000);
    var remAfterLakh = remAfterCrore % 100000;
    var thousand = Math.floor(remAfterLakh / 1000);
    var hundredRem = remAfterLakh % 1000;

    if (crore > 0) parts.push(integerToIndianWords(crore) + " Crore");
    if (lakh > 0) parts.push(twoDigitsToWords(lakh) + " Lakh");
    if (thousand > 0) parts.push(twoDigitsToWords(thousand) + " Thousand");
    if (hundredRem > 0) parts.push(threeDigitsToWords(hundredRem));

    return parts.join(" ");
  }

  function integerToWesternWords(num) {
    var n = Math.floor(Math.abs(num));
    if (n === 0) return "Zero";

    var scales = ["", "Thousand", "Million", "Billion", "Trillion"];
    var parts = [];
    var scaleIdx = 0;
    while (n > 0) {
      var chunk = n % 1000;
      if (chunk > 0) {
        var words = threeDigitsToWords(chunk);
        if (scales[scaleIdx]) words += " " + scales[scaleIdx];
        parts.unshift(words);
      }
      n = Math.floor(n / 1000);
      scaleIdx++;
    }
    return parts.join(" ");
  }

  function amountToWordsLine(amount, currencyCode) {
    var cur = getCurrency(currencyCode);
    var clean = Math.max(0, round2(amount));
    var major = Math.floor(clean);
    var minor = Math.round((clean - major) * 100);

    var majorWords = cur.indian ? integerToIndianWords(major) : integerToWesternWords(major);
    var phrase = cur.major + " " + majorWords;
    if (minor > 0) {
      phrase += " and " + twoDigitsToWords(minor) + " " + cur.minor;
    }
    phrase += " Only (" + cur.symbol + formatNumber(clean, cur.code) + cur.suffix + ")";
    return phrase;
  }

  function formatDisplayDate(isoDate) {
    if (!isoDate) return "";
    var match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate.trim());
    if (!match) return isoDate;
    var year = parseInt(match[1], 10);
    var monthIndex = parseInt(match[2], 10) - 1;
    var day = parseInt(match[3], 10);
    if (monthIndex < 0 || monthIndex > 11) return isoDate;
    return day + " " + MONTHS[monthIndex] + " " + year;
  }

  function todayIsoDate() {
    var d = new Date();
    var yyyy = d.getFullYear();
    var mm = String(d.getMonth() + 1).padStart(2, "0");
    var dd = String(d.getDate()).padStart(2, "0");
    return yyyy + "-" + mm + "-" + dd;
  }

  function addDaysIsoDate(baseIso, days) {
    var match = /^(\d{4})-(\d{2})-(\d{2})$/.exec((baseIso || "").trim());
    var d = match
      ? new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
      : new Date();
    d.setDate(d.getDate() + (Number(days) || 0));
    var yyyy = d.getFullYear();
    var mm = String(d.getMonth() + 1).padStart(2, "0");
    var dd = String(d.getDate()).padStart(2, "0");
    return yyyy + "-" + mm + "-" + dd;
  }

  function incrementInvoiceNo(current, prefixOverride) {
    var text = (current || "").trim();
    if (!text) return (prefixOverride || "INV") + "-" + new Date().getFullYear() + "-001";
    var match = /^(.*?)(\d+)(\D*)$/.exec(text);
    if (!match) return text + "-002";
    var prefix = match[1];
    var numStr = match[2];
    var suffix = match[3];
    var next = String(parseInt(numStr, 10) + 1).padStart(numStr.length, "0");
    return prefix + next + suffix;
  }

  function replaceInvoicePrefix(current, newPrefix) {
    var text = (current || "").trim();
    if (!text) return newPrefix + "-" + new Date().getFullYear() + "-001";
    if (/^[A-Za-z]{2,6}-/.test(text)) {
      return text.replace(/^[A-Za-z]{2,6}-/, newPrefix + "-");
    }
    return newPrefix + "-" + text;
  }

  function getItemLineStandard(item, tableMode) {
    if (tableMode === "itemized") {
      var qty = Math.max(0, round2(item.qty == null ? 1 : item.qty));
      var rate = Math.max(0, round2(item.rate == null ? (item.standardValue || 0) : item.rate));
      return round2(qty * rate);
    }
    return Math.max(0, round2(item.standardValue || 0));
  }

  function getItemOfferedDisplay(item, currencyCode) {
    var type = item.offeredType || "included";
    if (type === "included") return { text: "Included", kind: "included", numeric: 0 };
    if (type === "free") return { text: "FREE (Included)", kind: "free", numeric: 0 };
    if (type === "amount") {
      var val = Math.max(0, round2(item.offeredAmount || 0));
      return { text: formatMoney(val, currencyCode), kind: "amount", numeric: val };
    }
    var label = (item.offeredCustom || "").trim() || "Included";
    return { text: label, kind: "custom", numeric: 0 };
  }

  function computeTotals(state) {
    var items = Array.isArray(state.items) ? state.items : [];
    var tableMode = state.tableMode || "package";
    var currency = state.currency || "INR";

    var standardTotal = round2(
      items.reduce(function (sum, item) {
        return sum + getItemLineStandard(item, tableMode);
      }, 0)
    );

    var mode = state.pricingMode || "package";
    var subtotalAfterDiscount = 0;
    var discountAmount = 0;

    if (tableMode === "itemized") {
      if (mode === "package") {
        subtotalAfterDiscount = Math.max(0, round2(state.packageNetTotal || 0));
        discountAmount = Math.max(0, round2(standardTotal - subtotalAfterDiscount));
      } else if (mode === "discount") {
        discountAmount = Math.max(0, Math.min(standardTotal, round2(state.fixedDiscount || 0)));
        subtotalAfterDiscount = Math.max(0, round2(standardTotal - discountAmount));
      } else {
        // In itemized + sum mode, no package override discount
        subtotalAfterDiscount = standardTotal;
        discountAmount = 0;
      }
    } else {
      if (mode === "package") {
        subtotalAfterDiscount = Math.max(0, round2(state.packageNetTotal || 0));
        discountAmount = Math.max(0, round2(standardTotal - subtotalAfterDiscount));
      } else if (mode === "discount") {
        discountAmount = Math.max(0, Math.min(standardTotal, round2(state.fixedDiscount || 0)));
        subtotalAfterDiscount = Math.max(0, round2(standardTotal - discountAmount));
      } else {
        subtotalAfterDiscount = round2(
          items.reduce(function (sum, item) {
            return sum + getItemOfferedDisplay(item, currency).numeric;
          }, 0)
        );
        discountAmount = Math.max(0, round2(standardTotal - subtotalAfterDiscount));
      }
    }

    var gstEnabled = Boolean(state.enableGst);
    var gstRate = gstEnabled ? Math.max(0, round2(state.gstRate || 0)) : 0;
    var gstType = state.gstType || "single"; // single | cgst_sgst | igst
    var gstAmount = gstEnabled ? round2((subtotalAfterDiscount * gstRate) / 100) : 0;

    var taxLines = [];
    if (gstEnabled) {
      if (gstType === "cgst_sgst") {
        var halfRate = round2(gstRate / 2);
        var halfTax = round2(gstAmount / 2);
        var otherHalf = round2(gstAmount - halfTax);
        taxLines.push({ label: "CGST (" + halfRate + "%)", amount: halfTax });
        taxLines.push({ label: "SGST (" + halfRate + "%)", amount: otherHalf });
      } else if (gstType === "igst") {
        taxLines.push({ label: "IGST (" + gstRate + "%)", amount: gstAmount });
      } else {
        taxLines.push({
          label: ((state.gstLabel || "GST").trim() || "GST") + " (" + gstRate + "%)",
          amount: gstAmount
        });
      }
    }

    var preRoundTotal = round2(subtotalAfterDiscount + gstAmount);
    var roundOffEnabled = Boolean(state.enableRoundOff);
    var roundedTotal = roundOffEnabled ? Math.round(preRoundTotal) : preRoundTotal;
    var roundOffDelta = roundOffEnabled ? round2(roundedTotal - preRoundTotal) : 0;
    var netPayable = roundedTotal;

    var advancePaid = state.enableAdvance ? Math.max(0, round2(state.advancePaid || 0)) : 0;
    var balanceDue = Math.max(0, round2(netPayable - advancePaid));

    var savingsPercent =
      standardTotal > 0 && discountAmount > 0
        ? Math.round((discountAmount / standardTotal) * 100)
        : 0;

    return {
      currency: currency,
      standardTotal: standardTotal,
      discountAmount: discountAmount,
      subtotalAfterDiscount: subtotalAfterDiscount,
      gstEnabled: gstEnabled,
      gstRate: gstRate,
      gstType: gstType,
      gstAmount: gstAmount,
      taxLines: taxLines,
      roundOffEnabled: roundOffEnabled,
      roundOffDelta: roundOffDelta,
      netPayable: netPayable,
      advancePaid: advancePaid,
      balanceDue: balanceDue,
      payableForWords: advancePaid > 0 ? balanceDue : netPayable,
      savingsPercent: savingsPercent
    };
  }

  function getStatusDisplay(state) {
    var raw = state.paymentStatus || "Pending";
    var statusText = raw === "Custom"
      ? ((state.customStatusText || "").trim() || "Pending")
      : raw;
    var note = (state.paymentNote || "").trim();
    var cssClass = "status-custom";
    if (raw === "Paid") cssClass = "status-paid";
    else if (raw === "Pending") cssClass = "status-pending";
    else if (raw === "Partially Paid") cssClass = "status-partial";
    else if (raw === "Overdue") cssClass = "status-overdue";

    return {
      raw: raw,
      label: statusText,
      note: note,
      fullLine: note ? statusText + " — " + note : statusText,
      cssClass: cssClass
    };
  }

  function buildUpiUri(state, totals) {
    var pd = state.paymentDetails || {};
    var upi = (pd.upi || "").trim();
    if (!upi) return "";
    var payeeName = (pd.holder || (state.provider && state.provider.name) || "Merchant").trim();
    var amount = totals.advancePaid > 0 ? totals.balanceDue : totals.netPayable;
    var note = "Payment for " + ((state.invoiceNo || "Invoice").trim());
    var params = [
      "pa=" + encodeURIComponent(upi),
      "pn=" + encodeURIComponent(payeeName),
      "cu=INR",
      "tn=" + encodeURIComponent(note)
    ];
    if (amount > 0 && (state.currency || "INR") === "INR") {
      params.push("am=" + encodeURIComponent(amount.toFixed(2)));
    }
    return "upi://pay?" + params.join("&");
  }

  function buildWhatsAppUrl(phone, text) {
    var digits = String(phone || "").replace(/[^\d]/g, "");
    // Auto-add India 91 country code for 10-digit numbers
    if (digits.length === 10) digits = "91" + digits;
    var base = digits ? "https://wa.me/" + digits : "https://wa.me/";
    return base + "?text=" + encodeURIComponent(text);
  }

  function generatePlainTextBill(state, totals) {
    var status = getStatusDisplay(state);
    var p = state.provider || {};
    var c = state.client || {};
    var cur = totals.currency || state.currency || "INR";
    var tableMode = state.tableMode || "package";
    var lines = [];

    lines.push("*" + (state.docTitle || "INVOICE / SERVICE BILL").trim() + "*");
    lines.push("");
    lines.push("Invoice No.: " + (state.invoiceNo || ""));
    lines.push("Date: " + formatDisplayDate(state.invoiceDate));
    if (state.dueDate) {
      lines.push("Due Date: " + formatDisplayDate(state.dueDate));
    }
    lines.push("Payment Status: " + status.fullLine);
    lines.push("");
    lines.push("From (Service Provider):");
    lines.push("  " + (p.name || "[Your Name / Business Name]"));
    if (p.phone) lines.push("  Phone: " + p.phone);
    if (p.email) lines.push("  Email: " + p.email);
    if (p.location) lines.push("  Location: " + p.location);
    if (p.gstin) lines.push("  GSTIN: " + p.gstin);
    lines.push("");
    lines.push("Bill To (Client):");
    lines.push("  " + (c.name || "[Client Name / Store Name]"));
    if (c.phone) lines.push("  Phone: " + c.phone);
    if (c.email) lines.push("  Email: " + c.email);
    if (c.address) lines.push("  Address: " + c.address.replace(/\n+/g, ", "));
    if (c.gstin) lines.push("  GSTIN: " + c.gstin);
    lines.push("");
    lines.push(state.summaryTitle || "1. Billing Summary");
    lines.push("------------------------------------------------------------");

    (state.items || []).forEach(function (item, idx) {
      var desc = item.details ? item.title + " (" + item.details + ")" : item.title;
      var hsnPart = state.showHsn && item.hsn ? " [HSN/SAC: " + item.hsn + "]" : "";
      if (tableMode === "itemized") {
        var qty = round2(item.qty == null ? 1 : item.qty);
        var rate = round2(item.rate == null ? (item.standardValue || 0) : item.rate);
        var unit = item.unit ? " " + item.unit : "";
        lines.push(
          (idx + 1) + ". " + desc + hsnPart +
          "\n   Qty: " + qty + unit + " × " + formatMoney(rate, cur) +
          " = " + formatMoney(round2(qty * rate), cur)
        );
      } else {
        var offered = getItemOfferedDisplay(item, cur);
        lines.push(
          (idx + 1) + ". " + desc + hsnPart +
          "\n   Standard Value: " + formatMoney(item.standardValue, cur) +
          " | Offered Price: " + offered.text
        );
      }
    });

    lines.push("------------------------------------------------------------");
    lines.push((state.standardLabel || (tableMode === "itemized" ? "Subtotal" : "Standard Package Value")) + ": " + formatMoney(totals.standardTotal, cur));
    if (totals.discountAmount > 0 || !state.hideZeroDiscount) {
      lines.push(
        (state.discountLabel || "Special Client Discount") +
        ": − " + formatMoney(totals.discountAmount, cur)
      );
    }
    totals.taxLines.forEach(function (t) {
      lines.push(t.label + ": " + formatMoney(t.amount, cur));
    });
    if (totals.roundOffEnabled && Math.abs(totals.roundOffDelta) > 0.001) {
      var roSign = totals.roundOffDelta > 0 ? "+ " : "";
      lines.push("Round Off: " + roSign + formatMoney(totals.roundOffDelta, cur));
    }
    lines.push((state.netLabel || "NET TOTAL PAYABLE") + ": " + formatMoney(totals.netPayable, cur));

    if (totals.advancePaid > 0) {
      lines.push("Advance / Paid: − " + formatMoney(totals.advancePaid, cur));
      lines.push("BALANCE DUE: " + formatMoney(totals.balanceDue, cur));
    }
    lines.push("");

    var words = (state.amountWordsOverride || "").trim() || amountToWordsLine(totals.payableForWords, cur);
    lines.push((totals.advancePaid > 0 ? "Balance in Words: " : "Amount in Words: ") + words);

    if (Array.isArray(state.extraSections) && state.extraSections.length > 0) {
      state.extraSections.forEach(function (sec, idx) {
        if (!sec.title && !sec.body) return;
        lines.push("");
        lines.push((idx + 2) + ". " + (sec.title || "Additional Notes"));
        if (sec.body) lines.push(sec.body);
      });
    }

    if (state.enablePaymentDetails && state.paymentDetails) {
      var pd = state.paymentDetails;
      var parts = [];
      if (pd.upi) parts.push("UPI ID: " + pd.upi);
      if (pd.holder) parts.push("Account Holder: " + pd.holder);
      if (pd.bank) parts.push("Bank / A/C: " + pd.bank);
      if (pd.ifsc) parts.push("IFSC: " + pd.ifsc);
      if (parts.length) {
        lines.push("");
        lines.push("Payment Details:");
        parts.forEach(function (part) { lines.push("  " + part); });
      }
    }

    return lines.join("\n");
  }

  function generateHistoryCsv(historyList) {
    var headers = ["Invoice No", "Date", "Client", "Status", "Currency", "Net Payable", "Balance Due", "Saved At"];
    function csvCell(val) {
      var s = String(val == null ? "" : val);
      if (/[",\n\r]/.test(s)) return '"' + s.replace(/"/g, '""') + '"';
      return s;
    }
    var rows = [headers.map(csvCell).join(",")];
    (historyList || []).forEach(function (entry) {
      var cur = (entry.snapshot && entry.snapshot.currency) || entry.currency || "INR";
      var bal = entry.balanceDue != null ? entry.balanceDue : entry.netPayable;
      rows.push([
        entry.invoiceNo,
        entry.invoiceDate,
        entry.clientName,
        entry.status,
        cur,
        entry.netPayable,
        bal,
        entry.savedAt
      ].map(csvCell).join(","));
    });
    return rows.join("\r\n");
  }

  function escapeHtml(str) {
    return String(str == null ? "" : str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function uid() {
    return "id_" + Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-4);
  }

  function deepClone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  global.BillUtils = {
    CURRENCIES: CURRENCIES,
    getCurrency: getCurrency,
    round2: round2,
    formatNumber: formatNumber,
    formatIndianNumber: formatIndianNumber,
    formatMoney: formatMoney,
    formatINR: formatINR,
    integerToIndianWords: integerToIndianWords,
    integerToWesternWords: integerToWesternWords,
    amountToWordsLine: amountToWordsLine,
    formatDisplayDate: formatDisplayDate,
    todayIsoDate: todayIsoDate,
    addDaysIsoDate: addDaysIsoDate,
    incrementInvoiceNo: incrementInvoiceNo,
    replaceInvoicePrefix: replaceInvoicePrefix,
    getItemLineStandard: getItemLineStandard,
    getItemOfferedDisplay: getItemOfferedDisplay,
    computeTotals: computeTotals,
    getStatusDisplay: getStatusDisplay,
    buildUpiUri: buildUpiUri,
    buildWhatsAppUrl: buildWhatsAppUrl,
    generatePlainTextBill: generatePlainTextBill,
    generateHistoryCsv: generateHistoryCsv,
    escapeHtml: escapeHtml,
    uid: uid,
    deepClone: deepClone
  };
})(window);
