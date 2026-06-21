# Domain Glossary

SBP JMS is intentionally construction-native. All terminology and data models reflect the real administrative workflow of a construction project.

| Entity | Definition |
|---|---|
| **Job** | Top-level record for a construction project. Unique job number, client, site address, lifecycle status (`planning → active → on_hold → complete → cancelled`). All other entities belong to a Job. |
| **Budget** | Financial plan attached to a Job. One active Budget per Job. Total amount is divided into Cost Codes. |
| **Cost Code** | A budget line item representing a spend category (e.g. `01-Earthworks`, `04-Concrete`). Tracks three amounts: allocated (budgeted), committed (POs raised), actual (invoices received). |
| **Trade** | Classification of work type (e.g. Carpentry, Electrical, Plumbing). Tags Cost Codes and Suppliers. Not a scheduling entity. |
| **Supplier** | Company or individual providing goods/services. Has contact details, ABN, and association to one or more Trades. |
| **Purchase Order (PO)** | Formal order raised against a Supplier for a Job. Unique PO number, status (`draft → issued → partially_received → received → cancelled`), total derived from Line Items. |
| **Line Item** | Single row on a PO: description, quantity, unit, unit price. May be tagged to a Cost Code for budget tracking. |
| **Document** | Tracked file/record attached to a Job. Types: RFI, drawing, specification, contract, variation, other. Status lifecycle: `open → in_review → closed / void`. Optional due date. |
| **Site Progress Report** | Daily/weekly site log: work completed, issues, weather, next steps. Immutable once created (no update command by design). |
