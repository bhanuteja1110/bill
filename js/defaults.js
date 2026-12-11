(function (global) {
  "use strict";

  var U = global.BillUtils;

  function createSampleInvoice() {
    return {
      theme: "slate",
      docTitle: "INVOICE / SERVICE BILL",
      invoiceNo: "INV-2026-001",
      invoiceDate: "2026-12-11",
      paymentStatus: "Pending",
      customStatusText: "",
      paymentNote: "",
      logoDataUrl: "",

      provider: {
        name: "",
        phone: "",
        email: "",
        location: "",
        gstin: ""
      },

      client: {
        name: "",
        phone: "",
        email: "",
        address: "",
        gstin: ""
      },

      summaryTitle: "1. Billing Summary",
      items: [
        {
          id: U.uid(),
          title: "Complete E-Commerce Website + Admin Dashboard Setup & Deployment",
          details: "Storefront + Private Owner Portal, Responsive Mobile & Desktop Design, Database, Auth & Security Setup",
          standardValue: 11500,
          offeredType: "included",
          offeredAmount: 0,
          offeredCustom: ""
        },
        {
          id: U.uid(),
          title: "1-Year Domain Name Registration & DNS/SSL Setup",
          details: "Valid for 1 Year from registration date",
          standardValue: 1000,
          offeredType: "free",
          offeredAmount: 0,
          offeredCustom: ""
        },
        {
          id: U.uid(),
          title: "6 Months Free Basic Maintenance & Technical Support",
          details: "Starts from Go-Live Date — see scope below",
          standardValue: 2499,
          offeredType: "free",
          offeredAmount: 0,
          offeredCustom: ""
        }
      ],

      pricingMode: "package",
      packageNetTotal: 5000,
      fixedDiscount: 9999,
      standardLabel: "Standard Package Value",
      discountLabel: "Special Client Discount",
      netLabel: "NET TOTAL PAYABLE",
      enableGst: false,
      gstLabel: "GST",
      gstRate: 18,
      showSavingsBadge: false,
      hideZeroDiscount: true,
      amountWordsOverride: "",

      extraSections: [],

      enablePaymentDetails: false,
      paymentDetails: {
        upi: "",
        holder: "",
        bank: "",
        ifsc: ""
      },

      enableSignature: false,
      signatoryLabel: "Authorized Signatory",
      footerNote: "Thank you for your business! This is a computer-generated invoice."
    };
  }

  function createBlankInvoice(savedProvider, nextInvoiceNo) {
    var base = createSampleInvoice();
    base.invoiceNo = nextInvoiceNo || "INV-" + new Date().getFullYear() + "-001";
    base.invoiceDate = U.todayIsoDate();
    base.paymentStatus = "Pending";
    base.paymentNote = "";
    base.client = { name: "", phone: "", email: "", address: "", gstin: "" };
    base.items = [
      {
        id: U.uid(),
        title: "Service / Project Deliverable",
        details: "",
        standardValue: 5000,
        offeredType: "included",
        offeredAmount: 0,
        offeredCustom: ""
      }
    ];
    base.pricingMode = "package";
    base.packageNetTotal = 5000;
    base.fixedDiscount = 0;
    base.amountWordsOverride = "";
    base.extraSections = [];

    if (savedProvider) {
      base.provider = U.deepClone(savedProvider.provider || base.provider);
      if (savedProvider.logoDataUrl) {
        base.logoDataUrl = savedProvider.logoDataUrl;
      }
      if (savedProvider.paymentDetails) {
        base.paymentDetails = U.deepClone(savedProvider.paymentDetails);
      }
    }
    return base;
  }

  function createMaintenanceScopeTemplate() {
    return {
      id: U.uid(),
      title: "Maintenance & Technical Support Scope (6 Months Free)",
      body: [
        "- Bug fixes and minor UI/text updates on existing pages",
        "- Uptime monitoring, SSL certificate renewal assistance, and routine database backups",
        "- Technical support via WhatsApp / Email during standard business hours (Mon–Sat)",
        "- Excludes major new feature builds, third-party paid plugins, or domain renewal after Year 1"
      ].join("\n")
    };
  }

  global.BillDefaults = {
    createSampleInvoice: createSampleInvoice,
    createBlankInvoice: createBlankInvoice,
    createMaintenanceScopeTemplate: createMaintenanceScopeTemplate
  };
})(window);
