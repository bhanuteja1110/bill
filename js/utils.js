(function (global) {
  "use strict";

  const MONTHS = [
    "January", "February", "March", "April", "May", "June",
    "July", "August", "September", "October", "November", "December"
  ];

  const ONES = [
    "", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine",
    "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen",
    "Seventeen", "Eighteen", "Nineteen"
  ];

  const TENS = [
    "", "", "Twenty", "Thirty", "Forty", "Fifty",
    "Sixty", "Seventy", "Eighty", "Ninety"
  ];

  function round2(n) {
    const num = Number(n);
    if (!Number.isFinite(num)) return 0;
    return Math.round((num + Number.EPSILON) * 100) / 100;
  }

  function formatIndianNumber(value) {
    const num = Math.abs(round2(value));
    const hasDecimals = Math.abs(num - Math.round(num)) > 0.001;
    return num.toLocaleString("en-IN", {
      minimumFractionDigits: hasDecimals ? 2 : 0,
      maximumFractionDigits: hasDecimals ? 2 : 0
    });
  }

  function formatINR(value) {
    const num = round2(value);
    const sign = num < 0 ? "− " : "";
    return sign + "₹" + formatIndianNumber(num);
  }

  function twoDigitsToWords(n) {
    if (n === 0) return "";
    if (n < 20) return ONES[n];
    const t = Math.floor(n / 10);
    const o = n % 10;
    return o ? TENS[t] + "-" + ONES[o] : TENS[t];
  }

  function threeDigitsToWords(n) {
    if (n === 0) return "";
    const h = Math.floor(n / 100);
    const rem = n % 100;
    const parts = [];
    if (h > 0) parts.push(ONES[h] + " Hundred");
    if (rem > 0) parts.push(twoDigitsToWords(rem));
    return parts.join(" ");
  }

  function integerToIndianWords(num) {
    const n = Math.floor(Math.abs(num));
    if (n === 0) return "Zero";

    const parts = [];
    const crore = Math.floor(n / 10000000);
    const remAfterCrore = n % 10000000;
    const lakh = Math.floor(remAfterCrore / 100000);
    const remAfterLakh = remAfterCrore % 100000;
    const thousand = Math.floor(remAfterLakh / 1000);
    const hundredRem = remAfterLakh % 1000;

    if (crore > 0) {
      // Support > 99 Crore recursively
      parts.push(integerToIndianWords(crore) + " Crore");
    }
    if (lakh > 0) {
      parts.push(twoDigitsToWords(lakh) + " Lakh");
    }
    if (thousand > 0) {
      parts.push(twoDigitsToWords(thousand) + " Thousand");
    }
    if (hundredRem > 0) {
      parts.push(threeDigitsToWords(hundredRem));
    }

    return parts.join(" ");
  }

  function amountToWordsLine(amount) {
    const clean = Math.max(0, round2(amount));
    const rupees = Math.floor(clean);
    const paise = Math.round((clean - rupees) * 100);

    const rupeeWords = integerToIndianWords(rupees);
    let phrase = "Rupees " + rupeeWords;
    if (paise > 0) {
      phrase += " and " + twoDigitsToWords(paise) + " Paise";
    }
    phrase += " Only (₹" + formatIndianNumber(clean) + "/-)";
    return phrase;
  }

  function formatDisplayDate(isoDate) {
    if (!isoDate) return "";
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate.trim());
    if (!match) return isoDate;
    const year = parseInt(match[1], 10);
    const monthIndex = parseInt(match[2], 10) - 1;
    const day = parseInt(match[3], 10);
    if (monthIndex < 0 || monthIndex > 11) return isoDate;
    return day + " " + MONTHS[monthIndex] + " " + year;
  }

  function todayIsoDate() {
    const d = new Date();
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, "0");
    const dd = String(d.getDate()).padStart(2, "0");
    return yyyy + "-" + mm + "-" + dd;
  }

  function incrementInvoiceNo(current) {
    const text = (current || "").trim();
    if (!text) return "INV-" + new Date().getFullYear() + "-001";
    const match = /^(.*?)(\d+)(\D*)$/.exec(text);
    if (!match) return text + "-002";
    const prefix = match[1];
    const numStr = match[2];
    const suffix = match[3];
    const next = String(parseInt(numStr, 10) + 1).padStart(numStr.length, "0");
    return prefix + next + suffix;
  }

  function getItemOfferedDisplay(item) {
    const type = item.offeredType || "included";
    if (type === "included") return { text: "Included", kind: "included", numeric: 0 };
    if (type === "free") return { text: "FREE (Included)", kind: "free", numeric: 0 };
    if (type === "amount") {
      const val = Math.max(0, round2(item.offeredAmount || 0));
      return { text: formatINR(val), kind: "amount", numeric: val };
    }
    const label = (item.offeredCustom || "").trim() || "Included";
    return { text: label, kind: "custom", numeric: 0 };
  }

  function computeTotals(state) {
    const items = Array.isArray(state.items) ? state.items : [];
    const standardTotal = round2(
      items.reduce(function (sum, item) {
        return sum + Math.max(0, round2(item.standardValue || 0));
      }, 0)
    );

    const mode = state.pricingMode || "package";
    let subtotalAfterDiscount = 0;
    let discountAmount = 0;

    if (mode === "package") {
      subtotalAfterDiscount = Math.max(0, round2(state.packageNetTotal || 0));
      discountAmount = Math.max(0, round2(standardTotal - subtotalAfterDiscount));
    } else if (mode === "discount") {
      discountAmount = Math.max(0, Math.min(standardTotal, round2(state.fixedDiscount || 0)));
      subtotalAfterDiscount = Math.max(0, round2(standardTotal - discountAmount));
    } else {
      // "sum" mode: sum numeric offered prices
      subtotalAfterDiscount = round2(
        items.reduce(function (sum, item) {
          return sum + getItemOfferedDisplay(item).numeric;
        }, 0)
      );
      discountAmount = Math.max(0, round2(standardTotal - subtotalAfterDiscount));
    }

    const gstEnabled = Boolean(state.enableGst);
    const gstRate = gstEnabled ? Math.max(0, round2(state.gstRate || 0)) : 0;
    const gstAmount = gstEnabled ? round2((subtotalAfterDiscount * gstRate) / 100) : 0;
    const netPayable = round2(subtotalAfterDiscount + gstAmount);
    const savingsPercent =
      standardTotal > 0 && discountAmount > 0
        ? Math.round((discountAmount / standardTotal) * 100)
        : 0;

    return {
      standardTotal: standardTotal,
      discountAmount: discountAmount,
      subtotalAfterDiscount: subtotalAfterDiscount,
      gstEnabled: gstEnabled,
      gstRate: gstRate,
      gstAmount: gstAmount,
      netPayable: netPayable,
      savingsPercent: savingsPercent
    };
  }

  function getStatusDisplay(state) {
    const raw = state.paymentStatus || "Pending";
    const statusText = raw === "Custom"
      ? ((state.customStatusText || "").trim() || "Pending")
      : raw;
    const note = (state.paymentNote || "").trim();
    let cssClass = "status-custom";
    if (raw === "Paid") cssClass = "status-paid";
    else if (raw === "Pending") cssClass = "status-pending";
    else if (raw === "Partially Paid") cssClass = "status-partial";
    else if (raw === "Overdue") cssClass = "status-overdue";

    return {
      label: statusText,
      note: note,
      fullLine: note ? statusText + " — " + note : statusText,
      cssClass: cssClass
    };
  }

  function generatePlainTextBill(state, totals) {
    const status = getStatusDisplay(state);
    const p = state.provider || {};
    const c = state.client || {};
    const lines = [];

    lines.push((state.docTitle || "INVOICE / SERVICE BILL").trim());
    lines.push("");
    lines.push("Invoice No.: " + (state.invoiceNo || ""));
    lines.push("Date: " + formatDisplayDate(state.invoiceDate));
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
      const offered = getItemOfferedDisplay(item);
      const desc = item.details
        ? item.title + " (" + item.details + ")"
        : item.title;
      lines.push(
        (idx + 1) + ". " + desc +
        "\n   Standard Value: " + formatINR(item.standardValue) +
        " | Offered Price: " + offered.text
      );
    });

    lines.push("------------------------------------------------------------");
    lines.push((state.standardLabel || "Standard Package Value") + ": " + formatINR(totals.standardTotal));
    if (totals.discountAmount > 0 || !state.hideZeroDiscount) {
      lines.push(
        (state.discountLabel || "Special Client Discount") +
        ": − " + formatINR(totals.discountAmount)
      );
    }
    if (totals.gstEnabled) {
      lines.push(
        (state.gstLabel || "GST") + " (" + totals.gstRate + "%): " + formatINR(totals.gstAmount)
      );
    }
    lines.push((state.netLabel || "NET TOTAL PAYABLE") + ": " + formatINR(totals.netPayable));
    lines.push("");

    const words = (state.amountWordsOverride || "").trim() || amountToWordsLine(totals.netPayable);
    lines.push("Amount in Words: " + words);

    if (Array.isArray(state.extraSections) && state.extraSections.length > 0) {
      state.extraSections.forEach(function (sec, idx) {
        if (!sec.title && !sec.body) return;
        lines.push("");
        lines.push((idx + 2) + ". " + (sec.title || "Additional Notes"));
        if (sec.body) lines.push(sec.body);
      });
    }

    if (state.enablePaymentDetails && state.paymentDetails) {
      const pd = state.paymentDetails;
      const parts = [];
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
    round2: round2,
    formatIndianNumber: formatIndianNumber,
    formatINR: formatINR,
    integerToIndianWords: integerToIndianWords,
    amountToWordsLine: amountToWordsLine,
    formatDisplayDate: formatDisplayDate,
    todayIsoDate: todayIsoDate,
    incrementInvoiceNo: incrementInvoiceNo,
    getItemOfferedDisplay: getItemOfferedDisplay,
    computeTotals: computeTotals,
    getStatusDisplay: getStatusDisplay,
    generatePlainTextBill: generatePlainTextBill,
    escapeHtml: escapeHtml,
    uid: uid,
    deepClone: deepClone
  };
})(window);
