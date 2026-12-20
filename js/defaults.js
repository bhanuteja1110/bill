(function (global) {
  "use strict";

  var U = global.BillUtils;

  var DOC_PRESETS = {
    invoice: {
      label: "Service Bill / Invoice",
      title: "INVOICE / SERVICE BILL",
      prefix: "INV",
      netLabel: "NET TOTAL PAYABLE",
      enableGst: false
    },
    tax_invoice: {
      label: "Tax Invoice (GST)",
      title: "TAX INVOICE",
      prefix: "TAX",
      netLabel: "GRAND TOTAL PAYABLE",
      enableGst: true
    },
    quotation: {
      label: "Quotation / Estimate",
      title: "QUOTATION / ESTIMATE",
      prefix: "QTN",
      netLabel: "ESTIMATED TOTAL",
      enableGst: false
    },
    proforma: {
      label: "Proforma Invoice",
      title: "PROFORMA INVOICE",
      prefix: "PRO",
      netLabel: "TOTAL AMOUNT DUE",
      enableGst: false
    },
    receipt: {
      label: "Payment Receipt",
      title: "PAYMENT RECEIPT",
      prefix: "REC",
      netLabel: "TOTAL AMOUNT RECEIVED",
      enableGst: false,
      paymentStatus: "Paid"
    }
  };

  function createSampleInvoice() {
    return {
      theme: "slate",
      customAccent: "#1e293b",
      layoutStyle: "classic", // classic | modern
      density: "standard",    // compact | standard | spacious
      paperSize: "A4",        // A4 | Letter
      fitOnePage: false,

      docType: "invoice",
      docTitle: "INVOICE / SERVICE BILL",
      invoiceNo: "INV-2026-001",
      invoiceDate: "2026-12-11",
      dueDate: "",
      currency: "INR",
      paymentStatus: "Pending",
      customStatusText: "",
      paymentNote: "",
      showWatermark: false,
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
      tableMode: "package", // package | itemized
      showHsn: false,
      items: [
        {
          id: U.uid(),
          title: "Complete E-Commerce Website + Admin Dashboard Setup & Deployment",
          details: "Storefront + Private Owner Portal, Responsive Mobile & Desktop Design, Database, Auth & Security Setup",
          hsn: "998314",
          qty: 1,
          unit: "Project",
          rate: 11500,
          standardValue: 11500,
          offeredType: "included",
          offeredAmount: 0,
          offeredCustom: ""
        },
        {
          id: U.uid(),
          title: "1-Year Domain Name Registration & DNS/SSL Setup",
          details: "Valid for 1 Year from registration date",
          hsn: "998315",
          qty: 1,
          unit: "Year",
          rate: 1000,
          standardValue: 1000,
          offeredType: "free",
          offeredAmount: 0,
          offeredCustom: ""
        },
        {
          id: U.uid(),
          title: "6 Months Free Basic Maintenance & Technical Support",
          details: "Starts from Go-Live Date — see scope below",
          hsn: "998313",
          qty: 6,
          unit: "Months",
          rate: 416.5,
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
      gstType: "single", // single | cgst_sgst | igst
      gstLabel: "GST",
      gstRate: 18,
      enableRoundOff: false,
      enableAdvance: false,
      advancePaid: 0,
      showSavingsBadge: false,
      hideZeroDiscount: true,
      amountWordsOverride: "",

      extraSections: [],

      enablePaymentDetails: false,
      showUpiQr: true,
      paymentDetails: {
        upi: "",
        holder: "",
        bank: "",
        ifsc: ""
      },

      enableSignature: false,
      signatureDataUrl: "",
      signatoryLabel: "Authorized Signatory",
      footerNote: "Thank you for your business! This is a computer-generated invoice."
    };
  }

  function createBlankInvoice(savedProvider, nextInvoiceNo) {
    var base = createSampleInvoice();
    base.invoiceNo = nextInvoiceNo || "INV-" + new Date().getFullYear() + "-001";
    base.invoiceDate = U.todayIsoDate();
    base.dueDate = "";
    base.paymentStatus = "Pending";
    base.paymentNote = "";
    base.client = { name: "", phone: "", email: "", address: "", gstin: "" };
    base.items = [
      {
        id: U.uid(),
        title: "Service / Project Deliverable",
        details: "",
        hsn: "",
        qty: 1,
        unit: "Unit",
        rate: 5000,
        standardValue: 5000,
        offeredType: "included",
        offeredAmount: 0,
        offeredCustom: ""
      }
    ];
    base.pricingMode = "package";
    base.packageNetTotal = 5000;
    base.fixedDiscount = 0;
    base.enableAdvance = false;
    base.advancePaid = 0;
    base.amountWordsOverride = "";
    base.extraSections = [];

    if (savedProvider) {
      base.provider = U.deepClone(savedProvider.provider || base.provider);
      if (savedProvider.logoDataUrl) {
        base.logoDataUrl = savedProvider.logoDataUrl;
      }
      if (savedProvider.signatureDataUrl) {
        base.signatureDataUrl = savedProvider.signatureDataUrl;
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

  function createTermsTemplate() {
    return {
      id: U.uid(),
      title: "Terms & Conditions",
      body: [
        "- Payment is due within 7 days of invoice date unless otherwise agreed in writing.",
        "- Please mention the Invoice Number as reference when making UPI or bank transfers.",
        "- All source code / deliverables transfer upon receipt of full final payment."
      ].join("\n")
    };
  }

  global.BillDefaults = {
    DOC_PRESETS: DOC_PRESETS,
    createSampleInvoice: createSampleInvoice,
    createBlankInvoice: createBlankInvoice,
    createMaintenanceScopeTemplate: createMaintenanceScopeTemplate,
    createTermsTemplate: createTermsTemplate
  };
})(window);
