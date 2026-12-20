# bill

A standalone, offline-ready Service Bill & Invoice Generator built with vanilla HTML, CSS, and JavaScript. Open `index.html` directly in any browser (or host on GitHub Pages) to create, customize, save, and print/export A4 or Letter PDF invoices.

## Features
- **Live Print-Accurate Preview**: Matches the `INVOICE / SERVICE BILL` layout with Classic & Modern templates, Compact/Standard/Spacious density, A4/Letter paper sizes, live page-count estimator, optional **Fit to 1 Page** print scaling, and custom brand accent color picker.
- **Document Types & Multi-Currency**: Switch between Service Bill/Invoice, Tax Invoice (GST), Quotation/Estimate, Proforma Invoice, and Payment Receipt across INR (`₹` with Indian Lakhs/Crores words), USD (`$`), EUR (`€`), GBP (`£`), and AED.
- **Flexible Billing & Tax Engine**:
  - Package / Offered Price mode **or** Itemized `Qty × Rate` mode with optional `HSN/SAC` codes.
  - Set Net Total, Set Discount (with quick `%` buttons), or Auto Sum / Sum Offered.
  - GST support with **Single Tax**, **CGST + SGST** split, or **IGST**, plus optional **Round Off** and **Advance Paid / Balance Due**.
- **Scannable Offline UPI QR & Digital Signature**: Auto-generates crisp vector UPI payment QR codes (`upi://pay`) completely offline, plus a built-in draw/upload signature pad and optional status watermark stamps (`PAID`, `PENDING`, `OVERDUE`).
- **Productivity & Local Persistence**: Saved Clients address book, Reusable Service Catalog presets, Undo/Redo (`Ctrl+Z` / `Ctrl+Y`), Saved Invoices dashboard with search, filters, revenue stats, CSV ledger export, JSON import/export, WhatsApp share, plain-text copy, and rock-solid Print / Save as PDF.
