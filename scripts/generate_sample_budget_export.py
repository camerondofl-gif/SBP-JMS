"""
Sample Budget Export — generates a realistic preview Excel file.
Run: python3 scripts/generate_sample_budget_export.py
"""

import os
import subprocess
from datetime import date
from openpyxl import Workbook
from openpyxl.styles import (
    Font, PatternFill, Alignment, Border, Side, numbers
)
from openpyxl.utils import get_column_letter
from openpyxl.formatting.rule import CellIsRule
from openpyxl.worksheet.table import Table, TableStyleInfo

# ── Palette ──────────────────────────────────────────────────────────────────
BRAND_DARK   = "1A3557"   # dark navy header
BRAND_MID    = "2E5F8A"   # mid-blue sub-header
BRAND_LIGHT  = "D9E8F5"   # light blue row band
WHITE        = "FFFFFF"
GREEN_FILL   = "C6EFCE"
RED_FILL     = "FFC7CE"
GREEN_FONT   = "276221"
RED_FONT     = "9C0006"

STATUS_COLORS = {
    "draft":              ("E0E0E0", "555555"),
    "issued":             ("BDD7EE", "1F4E79"),
    "partially_received": ("FCE4D6", "833C00"),
    "received":           ("C6EFCE", "276221"),
    "cancelled":          ("F2DCDB", "843C0C"),
}

# ── Sample data ───────────────────────────────────────────────────────────────
JOB = {
    "number":  "JOB-001",
    "name":    "Harbour Bridge Refurbishment",
    "client":  "Sydney Harbour Authority",
    "address": "1 Macquarie St, Sydney NSW 2000",
    "status":  "Active",
}
TOTAL_BUDGET = 1_200_000.00

COST_CODES = [
    # (code, name,               trade,       allocated,   committed,   actual)
    ("01", "Earthworks",          "Civil",     180_000, 145_000,  110_000),
    ("02", "Concrete & Formwork", "Structural", 320_000, 310_500,  280_000),
    ("03", "Structural Steel",    "Structural", 280_000, 265_000,  265_000),
    ("04", "Carpentry & Joinery", "Carpentry",  95_000,  72_000,   60_000),
    ("05", "Waterproofing",       "Civil",      45_000,  38_500,   38_500),
    ("06", "Electrical",          "Electrical", 120_000,  98_000,   75_000),
    ("07", "Plumbing",            "Plumbing",   80_000,  55_000,   40_000),
    ("08", "Painting",            "Finishing",  60_000,   8_000,        0),
    ("09", "Landscaping",         "Civil",      20_000,       0,        0),
]

PURCHASE_ORDERS = [
    # (po_number,    supplier,               status,               issued,        total,      inv_ref,       notes)
    ("PO001-001", "Dixon Earthworks Pty",   "received",           "15/06/2026", 145_000.00, "INV-4421",   "Initial earthworks package"),
    ("PO001-002", "Sydney Concrete Co.",    "received",           "22/06/2026", 155_000.00, "INV-0812",   "Slab and columns — stage 1"),
    ("PO001-003", "Sydney Concrete Co.",    "partially_received",  "01/07/2026", 155_500.00, "",           "Slab and columns — stage 2"),
    ("PO001-004", "AusSteel Fabricators",   "received",           "10/07/2026", 265_000.00, "INV-7731",   "Full steel supply and fix"),
    ("PO001-005", "Harbour Electrical",     "issued",             "18/07/2026",  98_000.00, "",           ""),
    ("PO001-006", "Blue Mountain Plumbers", "issued",             "18/07/2026",  55_000.00, "",           ""),
    ("PO001-007", "Prestige Waterproofers", "received",           "25/07/2026",  38_500.00, "INV-2290",   "Deck waterproofing complete"),
    ("PO001-008", "Harbour Carpentry",      "partially_received",  "01/08/2026",  72_000.00, "",           "Joinery package"),
    ("PO001-009", "City Painters",          "draft",              "",             8_000.00, "",           "Trial patch — awaiting approval"),
]

# ── Helpers ───────────────────────────────────────────────────────────────────
def font(bold=False, size=11, color="000000", italic=False):
    return Font(name="Calibri", bold=bold, size=size, color=color, italic=italic)

def fill(hex_color):
    return PatternFill("solid", fgColor=hex_color)

def money_fmt():
    return '_($* #,##0.00_);_($* (#,##0.00);_($* "-"??_);_(@_)'

def pct_fmt():
    return '0.0%'

def thin_border(bottom=False, top=False):
    thin = Side(style="thin", color="BFBFBF")
    thick = Side(style="medium", color="595959")
    return Border(
        bottom=thick if bottom else (thin if bottom is not None else None),
        top=thick if top else (thin if top is not None else None),
    )

def set_col_width(ws, col_letter, width):
    ws.column_dimensions[col_letter].width = width


# ─────────────────────────────────────────────────────────────────────────────
# TAB 1: BUDGET
# ─────────────────────────────────────────────────────────────────────────────
def build_budget_sheet(wb):
    ws = wb.active
    ws.title = "Budget"
    ws.sheet_view.showGridLines = False

    # ── Column widths ────────────────────────────────────────────────────────
    widths = {"A": 14, "B": 32, "C": 16, "D": 18, "E": 18, "F": 18, "G": 18, "H": 16}
    for col, w in widths.items():
        set_col_width(ws, col, w)

    # ── Job Info block (rows 1–6) ────────────────────────────────────────────
    info_rows = [
        ("Job",         f'{JOB["number"]} – {JOB["name"]}'),
        ("Client",      JOB["client"]),
        ("Address",     JOB["address"]),
        ("Status",      JOB["status"]),
        ("Export Date", date.today().strftime("%d/%m/%Y")),
    ]
    for i, (label, value) in enumerate(info_rows, start=1):
        ws[f"A{i}"] = label
        ws[f"A{i}"].font = font(bold=True, color=WHITE, size=10)
        ws[f"A{i}"].fill = fill(BRAND_DARK)
        ws[f"A{i}"].alignment = Alignment(horizontal="right", vertical="center")

        ws[f"B{i}"] = value
        ws[f"B{i}"].font = font(size=10)
        ws[f"B{i}"].alignment = Alignment(horizontal="left", vertical="center")
        ws.row_dimensions[i].height = 18

    # ── Summary block (rows 8–13) ────────────────────────────────────────────
    # Number of cost codes → used to build table reference
    n = len(COST_CODES)
    # Table will start at row 16 (header) → data rows 17..16+n
    tbl_start = 17
    tbl_end   = tbl_start + n - 1
    # Column indices in the table: D=Allocated(4), E=Committed(5), F=Actual(6)
    alloc_col  = get_column_letter(4)   # D
    commit_col = get_column_letter(5)   # E
    actual_col = get_column_letter(6)   # F

    summary = [
        ("Total Budget",    TOTAL_BUDGET,                        money_fmt(), False),
        ("Total Allocated", f"=SUM({alloc_col}{tbl_start}:{alloc_col}{tbl_end})",  money_fmt(), False),
        ("Total Committed", f"=SUM({commit_col}{tbl_start}:{commit_col}{tbl_end})", money_fmt(), False),
        ("Total Actual",    f"=SUM({actual_col}{tbl_start}:{actual_col}{tbl_end})", money_fmt(), False),
        ("Total Variance",  "=B9-B10",                           money_fmt(), True),
        ("% Committed",     "=B10/B8",                           pct_fmt(),   False),
    ]
    for j, (label, value, fmt, is_variance) in enumerate(summary, start=8):
        ws[f"A{j}"] = label
        ws[f"A{j}"].font = font(bold=True, size=10, color=WHITE)
        ws[f"A{j}"].fill = fill(BRAND_MID)
        ws[f"A{j}"].alignment = Alignment(horizontal="right", vertical="center")

        ws[f"B{j}"] = value
        ws[f"B{j}"].number_format = fmt
        ws[f"B{j}"].font = font(bold=True, size=10)
        ws[f"B{j}"].alignment = Alignment(horizontal="right", vertical="center")
        ws.row_dimensions[j].height = 18

    # Conditional format for variance (B12)
    ws.conditional_formatting.add(
        "B12",
        CellIsRule(operator="greaterThanOrEqual", formula=["0"], font=Font(color=GREEN_FONT, bold=True), fill=PatternFill("solid", fgColor=GREEN_FILL)),
    )
    ws.conditional_formatting.add(
        "B12",
        CellIsRule(operator="lessThan", formula=["0"], font=Font(color=RED_FONT, bold=True), fill=PatternFill("solid", fgColor=RED_FILL)),
    )

    # ── Cost Codes table header (row 15) ─────────────────────────────────────
    headers = ["Code", "Name", "Trade", "Allocated ($)", "Committed ($)", "Actual ($)", "Variance ($)", "% Committed"]
    for col_idx, h in enumerate(headers, start=1):
        cell = ws.cell(row=15, column=col_idx, value=h)
        cell.font = font(bold=True, color=WHITE, size=10)
        cell.fill = fill(BRAND_DARK)
        cell.alignment = Alignment(horizontal="center", vertical="center")
    ws.row_dimensions[15].height = 20

    # ── Cost code data rows (16..15+n) ───────────────────────────────────────
    for row_i, (code, name, trade, alloc, commit, actual) in enumerate(COST_CODES, start=16):
        row_fill = fill(BRAND_LIGHT) if row_i % 2 == 0 else fill(WHITE)
        data_row = [code, name, trade, alloc, commit, actual,
                    f"=D{row_i}-E{row_i}",          # Variance
                    f"=IF(D{row_i}=0,0,E{row_i}/D{row_i})"]  # % Committed
        for col_idx, val in enumerate(data_row, start=1):
            cell = ws.cell(row=row_i, column=col_idx, value=val)
            cell.fill = row_fill
            cell.font = font(size=10)
            cell.alignment = Alignment(vertical="center",
                                       horizontal="right" if col_idx > 3 else "left")
            if col_idx in (4, 5, 6, 7):
                cell.number_format = money_fmt()
            elif col_idx == 8:
                cell.number_format = pct_fmt()
        ws.row_dimensions[row_i].height = 17

    # Conditional format: variance column G for all data rows
    var_range = f"G16:G{15+n}"
    ws.conditional_formatting.add(
        var_range,
        CellIsRule(operator="greaterThanOrEqual", formula=["0"],
                   font=Font(color=GREEN_FONT), fill=PatternFill("solid", fgColor=GREEN_FILL)),
    )
    ws.conditional_formatting.add(
        var_range,
        CellIsRule(operator="lessThan", formula=["0"],
                   font=Font(color=RED_FONT), fill=PatternFill("solid", fgColor=RED_FILL)),
    )

    # ── Totals row ────────────────────────────────────────────────────────────
    totals_row = 16 + n
    ws.row_dimensions[totals_row].height = 20
    totals = {
        1: "TOTAL",
        4: f"=SUM(D16:D{15+n})",
        5: f"=SUM(E16:E{15+n})",
        6: f"=SUM(F16:F{15+n})",
        7: f"=SUM(G16:G{15+n})",
        8: f"=IF(D{totals_row}=0,0,E{totals_row}/D{totals_row})",
    }
    for col_idx, val in totals.items():
        cell = ws.cell(row=totals_row, column=col_idx, value=val)
        cell.font = font(bold=True, size=10, color=WHITE)
        cell.fill = fill(BRAND_DARK)
        cell.alignment = Alignment(horizontal="right" if col_idx > 1 else "left", vertical="center")
        if col_idx in (4, 5, 6, 7):
            cell.number_format = money_fmt()
        elif col_idx == 8:
            cell.number_format = pct_fmt()
    # Fill blank cells in totals row
    for col_idx in (2, 3):
        cell = ws.cell(row=totals_row, column=col_idx)
        cell.fill = fill(BRAND_DARK)

    # ── Excel Table ───────────────────────────────────────────────────────────
    tbl_ref = f"A15:{get_column_letter(8)}{totals_row - 1}"
    tbl = Table(displayName="CostCodes", ref=tbl_ref)
    tbl.tableStyleInfo = TableStyleInfo(name="TableStyleMedium2",
                                        showFirstColumn=False, showLastColumn=False,
                                        showRowStripes=True, showColumnStripes=False)
    ws.add_table(tbl)

    # ── Freeze panes ─────────────────────────────────────────────────────────
    ws.freeze_panes = "A16"


# ─────────────────────────────────────────────────────────────────────────────
# TAB 2: PURCHASE ORDERS
# ─────────────────────────────────────────────────────────────────────────────
def build_po_sheet(wb):
    ws = wb.create_sheet(title="Purchase Orders")
    ws.sheet_view.showGridLines = False

    col_widths = {"A": 16, "B": 28, "C": 20, "D": 16, "E": 18, "F": 18, "G": 24}
    for col, w in col_widths.items():
        set_col_width(ws, col, w)

    # ── Header ────────────────────────────────────────────────────────────────
    po_headers = ["PO Number", "Supplier", "Status", "Issued Date", "Total Value ($)", "Invoice Ref", "Notes"]
    for col_idx, h in enumerate(po_headers, start=1):
        cell = ws.cell(row=1, column=col_idx, value=h)
        cell.font = font(bold=True, color=WHITE, size=10)
        cell.fill = fill(BRAND_DARK)
        cell.alignment = Alignment(horizontal="center", vertical="center")
    ws.row_dimensions[1].height = 20

    # ── PO data rows ──────────────────────────────────────────────────────────
    for row_i, (po_num, supplier, status, issued, total, inv_ref, notes) in enumerate(PURCHASE_ORDERS, start=2):
        bg_hex, fg_hex = STATUS_COLORS.get(status, ("FFFFFF", "000000"))
        row_fill = fill(WHITE) if row_i % 2 == 0 else fill("F7F7F7")

        row_data = [po_num, supplier, status.replace("_", " ").title(), issued, total, inv_ref, notes]
        for col_idx, val in enumerate(row_data, start=1):
            cell = ws.cell(row=row_i, column=col_idx, value=val)
            cell.font = font(size=10)
            cell.alignment = Alignment(vertical="center",
                                       horizontal="right" if col_idx == 5 else "left")
            cell.fill = row_fill
            if col_idx == 5:
                cell.number_format = money_fmt()
            # Status cell gets its own color
            if col_idx == 3:
                cell.fill = PatternFill("solid", fgColor=bg_hex)
                cell.font = font(size=10, color=fg_hex, bold=True)
                cell.alignment = Alignment(horizontal="center", vertical="center")
        ws.row_dimensions[row_i].height = 17

    # ── Totals row ────────────────────────────────────────────────────────────
    n = len(PURCHASE_ORDERS)
    totals_row = n + 2
    ws.row_dimensions[totals_row].height = 20
    for col_idx in range(1, 8):
        cell = ws.cell(row=totals_row, column=col_idx)
        cell.fill = fill(BRAND_DARK)
        cell.font = font(bold=True, color=WHITE, size=10)
        cell.alignment = Alignment(horizontal="right" if col_idx == 5 else "left", vertical="center")
    ws.cell(row=totals_row, column=1).value = "TOTAL"
    ws.cell(row=totals_row, column=5).value = f"=SUM(E2:E{n+1})"
    ws.cell(row=totals_row, column=5).number_format = money_fmt()

    # ── Excel Table ───────────────────────────────────────────────────────────
    tbl_ref = f"A1:{get_column_letter(7)}{n + 1}"
    tbl = Table(displayName="PurchaseOrders", ref=tbl_ref)
    tbl.tableStyleInfo = TableStyleInfo(name="TableStyleMedium2",
                                        showFirstColumn=False, showLastColumn=False,
                                        showRowStripes=True, showColumnStripes=False)
    ws.add_table(tbl)

    ws.freeze_panes = "A2"


# ─────────────────────────────────────────────────────────────────────────────
# MAIN
# ─────────────────────────────────────────────────────────────────────────────
def main():
    wb = Workbook()
    build_budget_sheet(wb)
    build_po_sheet(wb)

    out_path = os.path.expanduser("~/Desktop/JOB-001_Budget_Export_SAMPLE.xlsx")
    wb.save(out_path)
    print(f"Saved: {out_path}")
    subprocess.run(["open", out_path])


if __name__ == "__main__":
    main()
