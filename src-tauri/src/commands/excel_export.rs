use crate::db::connection::with_db;
use rusqlite::params;
use rust_xlsxwriter::{
    Color, ConditionalFormatCell, ConditionalFormatCellRule, ConditionalFormatText,
    ConditionalFormatTextRule, Format, FormatAlign, Formula, Table, TableColumn,
    TableFunction, TableStyle, Workbook,
};

// ── Palette ───────────────────────────────────────────────────────────────────

const NAVY: Color = Color::RGB(0x1A3557);
const MID_BLUE: Color = Color::RGB(0x2E5F8A);
const MONEY_FMT: &str = r#"_($* #,##0.00_);_($* (#,##0.00);_($* "-"??_);_(@_)"#;
const PCT_FMT: &str = "0.0%";

// ── Data structs ──────────────────────────────────────────────────────────────

struct ExportJob {
    number: String,
    name: String,
    client: String,
    address: String,
    status: String,
}

struct ExportCostCode {
    code: String,
    name: String,
    trade: String,
    allocated: f64,
    committed: f64,
    actual: f64,
}

struct ExportPo {
    po_number: String,
    supplier: String,
    status: String,
    issued_date: String,
    total: f64,
    invoice_ref: String,
    notes: String,
}

struct ExportData {
    job: ExportJob,
    budget_total: f64,
    cost_codes: Vec<ExportCostCode>,
    purchase_orders: Vec<ExportPo>,
}

// ── Tauri command ─────────────────────────────────────────────────────────────

#[tauri::command]
pub fn export_budget_to_excel(job_id: i64) -> Result<String, String> {
    let data = fetch_export_data(job_id)?;
    build_workbook(&data).map_err(|e| e.to_string())
}

// ── Data fetching ─────────────────────────────────────────────────────────────

fn fetch_export_data(job_id: i64) -> Result<ExportData, String> {
    with_db(|conn| {
        let job = conn.query_row(
            "SELECT job_number, name, client_name, address, status FROM jobs WHERE id = ?1",
            params![job_id],
            |row| {
                Ok(ExportJob {
                    number: row.get(0)?,
                    name: row.get(1)?,
                    client: row.get(2)?,
                    address: row.get(3)?,
                    status: row.get(4)?,
                })
            },
        )?;

        let budget_total: f64 = conn
            .query_row(
                "SELECT COALESCE(total_amount, 0) FROM budgets WHERE job_id = ?1",
                params![job_id],
                |row| row.get(0),
            )
            .unwrap_or(0.0);

        let cc_sql = "
            SELECT cc.code, cc.name, COALESCE(cc.trade, ''), cc.allocated_amount,
                COALESCE((
                    SELECT SUM(li.quantity * li.unit_price)
                    FROM line_items li
                    JOIN purchase_orders po ON li.purchase_order_id = po.id
                    WHERE li.cost_code_id = cc.id AND po.status NOT IN ('draft', 'cancelled')
                ), 0) AS committed_amount,
                COALESCE((
                    SELECT SUM(li.received_quantity * li.unit_price)
                    FROM line_items li
                    JOIN purchase_orders po ON li.purchase_order_id = po.id
                    WHERE li.cost_code_id = cc.id AND po.status NOT IN ('draft', 'cancelled')
                ), 0) AS actual_amount
            FROM cost_codes cc
            JOIN budgets b ON cc.budget_id = b.id
            WHERE b.job_id = ?1
            ORDER BY cc.code";

        let mut stmt = conn.prepare(cc_sql)?;
        let cost_codes = stmt
            .query_map(params![job_id], |row| {
                Ok(ExportCostCode {
                    code: row.get(0)?,
                    name: row.get(1)?,
                    trade: row.get(2)?,
                    allocated: row.get(3)?,
                    committed: row.get(4)?,
                    actual: row.get(5)?,
                })
            })?
            .collect::<rusqlite::Result<Vec<_>>>()?;

        let po_sql = "
            SELECT po.po_number,
                COALESCE(s.name, '') AS supplier_name,
                po.status,
                COALESCE(po.issued_date, '') AS issued_date,
                COALESCE((
                    SELECT SUM(li.quantity * li.unit_price)
                    FROM line_items li
                    WHERE li.purchase_order_id = po.id
                ), 0) AS total_amount,
                COALESCE(po.supplier_invoice_ref, '') AS invoice_ref,
                COALESCE(po.notes, '') AS notes
            FROM purchase_orders po
            LEFT JOIN suppliers s ON po.supplier_id = s.id
            WHERE po.job_id = ?1
            ORDER BY po.po_number";

        let mut stmt2 = conn.prepare(po_sql)?;
        let purchase_orders = stmt2
            .query_map(params![job_id], |row| {
                Ok(ExportPo {
                    po_number: row.get(0)?,
                    supplier: row.get(1)?,
                    status: row.get(2)?,
                    issued_date: row.get(3)?,
                    total: row.get(4)?,
                    invoice_ref: row.get(5)?,
                    notes: row.get(6)?,
                })
            })?
            .collect::<rusqlite::Result<Vec<_>>>()?;

        Ok(ExportData {
            job,
            budget_total,
            cost_codes,
            purchase_orders,
        })
    })
}

// ── Workbook builder ──────────────────────────────────────────────────────────

fn build_workbook(data: &ExportData) -> Result<String, rust_xlsxwriter::XlsxError> {
    let mut wb = Workbook::new();
    write_budget_sheet(&mut wb, data)?;
    write_po_sheet(&mut wb, data)?;

    let safe_number = data.job.number.replace(['/', '\\', ':'], "-");
    let filename = format!("{}_Budget_Export.xlsx", safe_number);
    let desktop = std::env::var("HOME")
        .map(|h| std::path::PathBuf::from(h).join("Desktop"))
        .unwrap_or_else(|_| std::path::PathBuf::from("."));
    let path = desktop.join(filename);

    wb.save(&path)?;
    Ok(path.to_string_lossy().to_string())
}

// ── Tab 1: Budget ─────────────────────────────────────────────────────────────

fn write_budget_sheet(wb: &mut Workbook, data: &ExportData) -> Result<(), rust_xlsxwriter::XlsxError> {
    let ws = wb.add_worksheet();
    ws.set_name("Budget")?;

    // Column widths (A–H)
    for (col, width) in [(0u16, 16.0_f64), (1, 32.0), (2, 16.0), (3, 18.0), (4, 18.0), (5, 18.0), (6, 18.0), (7, 16.0)] {
        ws.set_column_width(col, width)?;
    }

    // Formats
    let lbl_fmt = Format::new()
        .set_bold()
        .set_font_size(10)
        .set_align(FormatAlign::Right)
        .set_background_color(NAVY)
        .set_font_color(Color::White);

    let val_fmt = Format::new().set_font_size(10);

    let sum_lbl_fmt = Format::new()
        .set_bold()
        .set_font_size(10)
        .set_align(FormatAlign::Right)
        .set_background_color(MID_BLUE)
        .set_font_color(Color::White);

    let sum_money_fmt = Format::new()
        .set_bold()
        .set_font_size(10)
        .set_num_format(MONEY_FMT)
        .set_background_color(MID_BLUE)
        .set_font_color(Color::White);

    let sum_pct_fmt = Format::new()
        .set_bold()
        .set_font_size(10)
        .set_num_format(PCT_FMT)
        .set_background_color(MID_BLUE)
        .set_font_color(Color::White);

    let money_fmt = Format::new()
        .set_font_size(10)
        .set_num_format(MONEY_FMT);

    // ── Job info block (rows 0–4) ─────────────────────────────────────────────
    let info_rows: &[(&str, String)] = &[
        ("Job",         format!("{} – {}", data.job.number, data.job.name)),
        ("Client",      data.job.client.clone()),
        ("Address",     data.job.address.clone()),
        ("Status",      title_case(&data.job.status)),
        ("Export Date", current_date()),
    ];
    for (i, (label, value)) in info_rows.iter().enumerate() {
        let row = i as u32;
        ws.write_with_format(row, 0, *label, &lbl_fmt)?;
        ws.write_with_format(row, 1, value.as_str(), &val_fmt)?;
        ws.set_row_height(row, 18.0)?;
    }

    // ── Summary block (rows 6–11) ─────────────────────────────────────────────
    // Excel 1-indexed: B7=Total Budget, B8=Allocated, B9=Committed, B10=Actual,
    //                  B11=Variance, B12=% Committed
    let summary: &[(&str, Option<&str>, bool)] = &[
        ("Total Budget",    None,                                    false),
        ("Total Allocated", Some("=SUM(CostCodes[Allocated ($)])"),  false),
        ("Total Committed", Some("=SUM(CostCodes[Committed ($)])"),  false),
        ("Total Actual",    Some("=SUM(CostCodes[Actual ($)])"),     false),
        ("Total Variance",  Some("=B8-B9"),                          false), // Allocated – Committed
        ("% Committed",     Some("=IF(B7=0,0,B9/B7)"),              true),
    ];
    for (i, (label, formula_opt, is_pct)) in summary.iter().enumerate() {
        let row = (6 + i) as u32;
        ws.write_with_format(row, 0, *label, &sum_lbl_fmt)?;
        match formula_opt {
            None => {
                ws.write_with_format(row, 1, data.budget_total, &sum_money_fmt)?;
            }
            Some(f) if *is_pct => {
                ws.write_with_format(row, 1, Formula::new(*f), &sum_pct_fmt)?;
            }
            Some(f) => {
                ws.write_with_format(row, 1, Formula::new(*f), &sum_money_fmt)?;
            }
        }
        ws.set_row_height(row, 18.0)?;
    }

    // ── Cost codes table ──────────────────────────────────────────────────────
    // Layout: header at row 14, data rows 15..(14+n), total row at (15+n)
    let n = data.cost_codes.len();
    let header_row: u32 = 14;
    let data_start: u32 = 15;
    let data_end: u32 = data_start + n.max(1) as u32 - 1; // at least 1 row in table
    let total_row: u32 = data_end + 1;

    // Write data rows (columns 0-5; columns 6-7 are generated by table formula)
    for (i, cc) in data.cost_codes.iter().enumerate() {
        let row = data_start + i as u32;
        ws.write_with_format(row, 0, cc.code.as_str(), &val_fmt)?;
        ws.write_with_format(row, 1, cc.name.as_str(), &val_fmt)?;
        ws.write_with_format(row, 2, cc.trade.as_str(), &val_fmt)?;
        ws.write_with_format(row, 3, cc.allocated, &money_fmt)?;
        ws.write_with_format(row, 4, cc.committed, &money_fmt)?;
        ws.write_with_format(row, 5, cc.actual, &money_fmt)?;
        ws.set_row_height(row, 17.0)?;
    }

    // Excel Table (writes header row and total row)
    let columns = vec![
        TableColumn::new().set_header("Code"),
        TableColumn::new().set_header("Name"),
        TableColumn::new().set_header("Trade"),
        TableColumn::new()
            .set_header("Allocated ($)")
            .set_total_function(TableFunction::Sum),
        TableColumn::new()
            .set_header("Committed ($)")
            .set_total_function(TableFunction::Sum),
        TableColumn::new()
            .set_header("Actual ($)")
            .set_total_function(TableFunction::Sum),
        TableColumn::new()
            .set_header("Variance ($)")
            .set_formula("[@[Allocated ($)]]-[@[Committed ($)]]")
            .set_total_function(TableFunction::Sum),
        TableColumn::new()
            .set_header("% Committed")
            .set_formula("IF([@[Allocated ($)]]=0,0,[@[Committed ($)]]/[@[Allocated ($)]])"),
    ];
    let table = Table::new()
        .set_name("CostCodes")
        .set_style(TableStyle::Medium2)
        .set_total_row(true)
        .set_columns(&columns);

    ws.add_table(header_row, 0, total_row, 7, &table)?;
    ws.set_row_height(header_row, 20.0)?;
    ws.set_row_height(total_row, 20.0)?;

    // Apply money/pct format to the table-generated formula columns too
    let variance_money_fmt = Format::new().set_num_format(MONEY_FMT);
    let pct_col_fmt = Format::new().set_num_format(PCT_FMT);
    ws.set_column_format(6, &variance_money_fmt)?;
    ws.set_column_format(7, &pct_col_fmt)?;

    // Conditional formatting: Variance column (col 6), data rows only
    if n > 0 {
        let green_fmt = Format::new()
            .set_font_color(Color::RGB(0x276221))
            .set_background_color(Color::RGB(0xC6EFCE));
        let red_fmt = Format::new()
            .set_font_color(Color::RGB(0x9C0006))
            .set_background_color(Color::RGB(0xFFC7CE));

        ws.add_conditional_format(
            data_start,
            6,
            data_end,
            6,
            &ConditionalFormatCell::new()
                .set_rule(ConditionalFormatCellRule::GreaterThanOrEqualTo(0.0))
                .set_format(green_fmt),
        )?;
        ws.add_conditional_format(
            data_start,
            6,
            data_end,
            6,
            &ConditionalFormatCell::new()
                .set_rule(ConditionalFormatCellRule::LessThan(0.0))
                .set_format(red_fmt),
        )?;
    }

    ws.set_freeze_panes(data_start, 0)?;
    Ok(())
}

// ── Tab 2: Purchase Orders ────────────────────────────────────────────────────

fn write_po_sheet(wb: &mut Workbook, data: &ExportData) -> Result<(), rust_xlsxwriter::XlsxError> {
    let ws = wb.add_worksheet();
    ws.set_name("Purchase Orders")?;

    for (col, width) in [(0u16, 16.0_f64), (1, 28.0), (2, 22.0), (3, 16.0), (4, 18.0), (5, 20.0), (6, 28.0)] {
        ws.set_column_width(col, width)?;
    }

    let val_fmt = Format::new().set_font_size(10);
    let money_fmt = Format::new().set_font_size(10).set_num_format(MONEY_FMT);

    // Write data rows (table header is written by add_table)
    let data_start: u32 = 1;
    let n = data.purchase_orders.len();
    let data_end: u32 = data_start + n.max(1) as u32 - 1;
    let total_row: u32 = data_end + 1;

    for (i, po) in data.purchase_orders.iter().enumerate() {
        let row = data_start + i as u32;
        ws.write_with_format(row, 0, po.po_number.as_str(), &val_fmt)?;
        ws.write_with_format(row, 1, po.supplier.as_str(), &val_fmt)?;
        ws.write_with_format(row, 2, title_case(&po.status).as_str(), &val_fmt)?;
        ws.write_with_format(row, 3, po.issued_date.as_str(), &val_fmt)?;
        ws.write_with_format(row, 4, po.total, &money_fmt)?;
        ws.write_with_format(row, 5, po.invoice_ref.as_str(), &val_fmt)?;
        ws.write_with_format(row, 6, po.notes.as_str(), &val_fmt)?;
        ws.set_row_height(row, 17.0)?;
    }

    // Excel Table
    let columns = vec![
        TableColumn::new().set_header("PO Number"),
        TableColumn::new().set_header("Supplier"),
        TableColumn::new().set_header("Status"),
        TableColumn::new().set_header("Issued Date"),
        TableColumn::new()
            .set_header("Total Value ($)")
            .set_total_function(TableFunction::Sum),
        TableColumn::new().set_header("Invoice Ref"),
        TableColumn::new().set_header("Notes"),
    ];
    let table = Table::new()
        .set_style(TableStyle::Medium2)
        .set_name("PurchaseOrders")
        .set_total_row(true)
        .set_columns(&columns);

    ws.add_table(0, 0, total_row, 6, &table)?;
    ws.set_row_height(0, 20.0)?;
    ws.set_row_height(total_row, 20.0)?;

    // Number format for total value column
    let money_col_fmt = Format::new().set_num_format(MONEY_FMT);
    ws.set_column_format(4, &money_col_fmt)?;

    // Conditional formatting: Status column (col 2) — colour by status text
    if n > 0 {
        let status_cf: &[(&str, u32, u32)] = &[
            ("Draft",               0xE0E0E0, 0x555555),
            ("Issued",              0xBDD7EE, 0x1F4E79),
            ("Partially Received",  0xFCE4D6, 0x833C00),
            ("Received",            0xC6EFCE, 0x276221),
            ("Cancelled",           0xF2DCDB, 0x843C0C),
        ];
        for (text, bg, fg) in status_cf {
            ws.add_conditional_format(
                data_start,
                2,
                data_end,
                2,
                &ConditionalFormatText::new()
                    .set_rule(ConditionalFormatTextRule::Contains(text.to_string()))
                    .set_format(
                        Format::new()
                            .set_background_color(Color::RGB(*bg))
                            .set_font_color(Color::RGB(*fg))
                            .set_bold()
                            .set_align(FormatAlign::Center),
                    ),
            )?;
        }
    }

    ws.set_freeze_panes(data_start, 0)?;
    Ok(())
}

// ── Programme (Gantt) export ────────────────────────────────────────────────

const DEFAULT_BAR: u32 = 0x4F81BD; // matches GanttChart DEFAULT_BAR_COLOR
const WEEKEND_BG: u32 = 0xF2F2F2;

struct ExportProgrammeTask {
    name: String,
    task_type: String,
    start_date: String,
    end_date: String,
    bar_color: Option<String>,
    is_bold: bool,
    is_italic: bool,
    supplier: String,
}

struct ProgrammeExportData {
    job_number: String,
    job_name: String,
    version_name: String,
    tasks: Vec<ExportProgrammeTask>,
}

#[tauri::command]
pub fn export_programme_to_excel(version_id: i64) -> Result<String, String> {
    let data = fetch_programme_export_data(version_id)?;
    build_programme_workbook(&data).map_err(|e| e.to_string())
}

fn fetch_programme_export_data(version_id: i64) -> Result<ProgrammeExportData, String> {
    with_db(|conn| {
        let (job_number, job_name, version_name) = conn.query_row(
            "SELECT j.job_number, j.name, pv.name
             FROM programme_versions pv
             JOIN jobs j ON j.id = pv.job_id
             WHERE pv.id = ?1",
            params![version_id],
            |row| {
                Ok((
                    row.get::<_, String>(0)?,
                    row.get::<_, String>(1)?,
                    row.get::<_, String>(2)?,
                ))
            },
        )?;

        let mut stmt = conn.prepare(
            "SELECT pt.name, pt.task_type, pt.start_date, pt.end_date, pt.bar_color,
                    pt.is_bold, pt.is_italic, COALESCE(s.name, '')
             FROM programme_tasks pt
             LEFT JOIN suppliers s ON s.id = pt.supplier_id
             WHERE pt.version_id = ?1
             ORDER BY pt.display_order, pt.id",
        )?;
        let tasks = stmt
            .query_map(params![version_id], |row| {
                Ok(ExportProgrammeTask {
                    name: row.get(0)?,
                    task_type: row.get(1)?,
                    start_date: row.get(2)?,
                    end_date: row.get(3)?,
                    bar_color: row.get(4)?,
                    is_bold: row.get::<_, i64>(5)? != 0,
                    is_italic: row.get::<_, i64>(6)? != 0,
                    supplier: row.get(7)?,
                })
            })?
            .collect::<rusqlite::Result<Vec<_>>>()?;

        Ok(ProgrammeExportData {
            job_number,
            job_name,
            version_name,
            tasks,
        })
    })
}

fn build_programme_workbook(
    data: &ProgrammeExportData,
) -> Result<String, rust_xlsxwriter::XlsxError> {
    // Determine the date range spanning all dated tasks.
    let mut min_day: Option<i64> = None;
    let mut max_day: Option<i64> = None;
    for t in &data.tasks {
        if let (Some(s), Some(e)) = (iso_to_days(&t.start_date), iso_to_days(&t.end_date)) {
            let (lo, hi) = if s <= e { (s, e) } else { (e, s) };
            min_day = Some(min_day.map_or(lo, |m: i64| m.min(lo)));
            max_day = Some(max_day.map_or(hi, |m: i64| m.max(hi)));
        }
    }
    let (min_day, max_day) = match (min_day, max_day) {
        (Some(a), Some(b)) => (a, b),
        _ => {
            return Err(rust_xlsxwriter::XlsxError::ParameterError(
                "No tasks with valid start/end dates to export".to_string(),
            ))
        }
    };
    let n_days = (max_day - min_day + 1) as u16;

    let mut wb = Workbook::new();
    let ws = wb.add_worksheet();
    ws.set_name("Programme")?;

    // ── Column layout ─────────────────────────────────────────────────────────
    // 0 Task | 1 Start | 2 End | 3 Days | 4 Supplier | 5.. day grid
    const FIRST_DAY_COL: u16 = 5;
    ws.set_column_width(0, 38.0)?;
    ws.set_column_width(1, 12.0)?;
    ws.set_column_width(2, 12.0)?;
    ws.set_column_width(3, 7.0)?;
    ws.set_column_width(4, 22.0)?;
    for c in 0..n_days {
        ws.set_column_width(FIRST_DAY_COL + c, 3.0)?;
    }

    // ── Formats ───────────────────────────────────────────────────────────────
    let title_fmt = Format::new()
        .set_bold()
        .set_font_size(12)
        .set_background_color(NAVY)
        .set_font_color(Color::White)
        .set_align(FormatAlign::Left);
    let col_hdr_fmt = Format::new()
        .set_bold()
        .set_font_size(10)
        .set_background_color(MID_BLUE)
        .set_font_color(Color::White)
        .set_align(FormatAlign::Center);
    let month_fmt = Format::new()
        .set_bold()
        .set_font_size(9)
        .set_background_color(NAVY)
        .set_font_color(Color::White)
        .set_align(FormatAlign::Center);
    let day_fmt = Format::new()
        .set_font_size(8)
        .set_align(FormatAlign::Center);
    let day_weekend_fmt = Format::new()
        .set_font_size(8)
        .set_align(FormatAlign::Center)
        .set_background_color(Color::RGB(WEEKEND_BG));
    let date_fmt = Format::new().set_font_size(10).set_align(FormatAlign::Center);
    let days_fmt = Format::new().set_font_size(10).set_align(FormatAlign::Center);
    let val_fmt = Format::new().set_font_size(10);
    let weekend_cell_fmt = Format::new().set_background_color(Color::RGB(WEEKEND_BG));

    // ── Header rows (0 = title + months, 1 = column headers + day numbers) ─────
    ws.merge_range(
        0,
        0,
        0,
        4,
        &format!("{} – {} · {}", data.job_number, data.job_name, data.version_name),
        &title_fmt,
    )?;
    ws.write_with_format(1, 0, "Task", &col_hdr_fmt)?;
    ws.write_with_format(1, 1, "Start", &col_hdr_fmt)?;
    ws.write_with_format(1, 2, "End", &col_hdr_fmt)?;
    ws.write_with_format(1, 3, "Days", &col_hdr_fmt)?;
    ws.write_with_format(1, 4, "Supplier", &col_hdr_fmt)?;

    // Day-number row and merged month bands.
    let mut month_start_col = FIRST_DAY_COL;
    let mut cur_ym = {
        let (y, m, _) = civil_from_days(min_day);
        (y, m)
    };
    for i in 0..n_days {
        let day = min_day + i as i64;
        let col = FIRST_DAY_COL + i;
        let (y, m, d) = civil_from_days(day);
        let fmt = if is_weekend(day) { &day_weekend_fmt } else { &day_fmt };
        ws.write_with_format(1, col, d as f64, fmt)?;

        if (y, m) != cur_ym {
            write_month_band(ws, cur_ym, month_start_col, col - 1, &month_fmt)?;
            cur_ym = (y, m);
            month_start_col = col;
        }
    }
    write_month_band(ws, cur_ym, month_start_col, FIRST_DAY_COL + n_days - 1, &month_fmt)?;

    // ── Task rows ─────────────────────────────────────────────────────────────
    let data_start: u32 = 2;
    for (i, t) in data.tasks.iter().enumerate() {
        let row = data_start + i as u32;
        let is_heading = t.task_type == "heading";

        let mut name_fmt = Format::new().set_font_size(10);
        if is_heading || t.is_bold {
            name_fmt = name_fmt.set_bold();
        }
        if t.is_italic {
            name_fmt = name_fmt.set_italic();
        }
        let display_name = if is_heading {
            t.name.clone()
        } else {
            format!("    {}", t.name)
        };
        ws.write_with_format(row, 0, display_name.as_str(), &name_fmt)?;
        ws.write_with_format(row, 1, fmt_iso_au(&t.start_date).as_str(), &date_fmt)?;
        ws.write_with_format(row, 2, fmt_iso_au(&t.end_date).as_str(), &date_fmt)?;
        ws.write_with_format(row, 4, t.supplier.as_str(), &val_fmt)?;

        let span = match (iso_to_days(&t.start_date), iso_to_days(&t.end_date)) {
            (Some(s), Some(e)) => {
                let (lo, hi) = if s <= e { (s, e) } else { (e, s) };
                ws.write_with_format(row, 3, (hi - lo + 1) as f64, &days_fmt)?;
                Some((lo, hi))
            }
            _ => None,
        };

        let bar_rgb = if is_heading {
            NAVY
        } else {
            Color::RGB(
                t.bar_color
                    .as_deref()
                    .and_then(parse_hex_color)
                    .unwrap_or(DEFAULT_BAR),
            )
        };
        let bar_fmt = Format::new().set_background_color(bar_rgb);

        // Fill the grid: bar cells where the task is active, weekend shading elsewhere.
        for di in 0..n_days {
            let day = min_day + di as i64;
            let col = FIRST_DAY_COL + di;
            let in_bar = span.map_or(false, |(lo, hi)| day >= lo && day <= hi);
            if in_bar {
                ws.write_blank(row, col, &bar_fmt)?;
            } else if is_weekend(day) {
                ws.write_blank(row, col, &weekend_cell_fmt)?;
            }
        }
    }

    ws.set_freeze_panes(data_start, FIRST_DAY_COL)?;

    // ── Save ──────────────────────────────────────────────────────────────────
    let safe = |s: &str| s.replace(['/', '\\', ':'], "-");
    let filename = format!(
        "{}_{}_Programme.xlsx",
        safe(&data.job_number),
        safe(&data.version_name)
    );
    let desktop = std::env::var("HOME")
        .map(|h| std::path::PathBuf::from(h).join("Desktop"))
        .unwrap_or_else(|_| std::path::PathBuf::from("."));
    let path = desktop.join(filename);
    wb.save(&path)?;
    Ok(path.to_string_lossy().to_string())
}

fn write_month_band(
    ws: &mut rust_xlsxwriter::Worksheet,
    (year, month): (i64, i64),
    first_col: u16,
    last_col: u16,
    fmt: &Format,
) -> Result<(), rust_xlsxwriter::XlsxError> {
    const MONTHS: [&str; 12] = [
        "Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
    ];
    let label = format!(
        "{} {}",
        MONTHS.get((month - 1) as usize).copied().unwrap_or(""),
        year
    );
    if first_col == last_col {
        ws.write_with_format(0, first_col, label.as_str(), fmt)?;
    } else {
        ws.merge_range(0, first_col, 0, last_col, label.as_str(), fmt)?;
    }
    Ok(())
}

// ── Date helpers (no external crates; Howard Hinnant's algorithms) ────────────

fn days_from_civil(y: i64, m: i64, d: i64) -> i64 {
    let y = if m <= 2 { y - 1 } else { y };
    let era = if y >= 0 { y } else { y - 399 } / 400;
    let yoe = y - era * 400;
    let mp = if m > 2 { m - 3 } else { m + 9 };
    let doy = (153 * mp + 2) / 5 + d - 1;
    let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
    era * 146097 + doe - 719468
}

fn civil_from_days(days: i64) -> (i64, i64, i64) {
    let z = days + 719468;
    let era = if z >= 0 { z } else { z - 146096 } / 146097;
    let doe = z - era * 146097;
    let yoe = (doe - doe / 1460 + doe / 36524 - doe / 146096) / 365;
    let y = yoe + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    let y = if m <= 2 { y + 1 } else { y };
    (y, m, d)
}

fn iso_to_days(s: &str) -> Option<i64> {
    let p: Vec<&str> = s.splitn(3, '-').collect();
    if p.len() != 3 {
        return None;
    }
    Some(days_from_civil(p[0].parse().ok()?, p[1].parse().ok()?, p[2].parse().ok()?))
}

/// 1970-01-01 was a Thursday; map to 0=Sun … 6=Sat.
fn is_weekend(days: i64) -> bool {
    let wd = (days % 7 + 4).rem_euclid(7);
    wd == 0 || wd == 6
}

fn parse_hex_color(s: &str) -> Option<u32> {
    let h = s.trim().trim_start_matches('#');
    if h.len() != 6 {
        return None;
    }
    u32::from_str_radix(h, 16).ok()
}

fn fmt_iso_au(iso: &str) -> String {
    let p: Vec<&str> = iso.splitn(3, '-').collect();
    if p.len() == 3 {
        format!("{}/{}/{}", p[2], p[1], p[0])
    } else {
        iso.to_string()
    }
}

// ── Helpers ───────────────────────────────────────────────────────────────────

fn title_case(s: &str) -> String {
    s.split('_')
        .map(|word| {
            let mut c = word.chars();
            match c.next() {
                None => String::new(),
                Some(f) => f.to_uppercase().collect::<String>() + c.as_str(),
            }
        })
        .collect::<Vec<_>>()
        .join(" ")
}

// Convert Unix epoch seconds to dd/mm/yyyy without external crates.
// Uses the algorithm from http://howardhinnant.github.io/date_algorithms.html
fn current_date() -> String {
    use std::time::{SystemTime, UNIX_EPOCH};
    let secs = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs() as i64;
    let z = secs / 86400 + 719468;
    let era = if z >= 0 { z } else { z - 146096 } / 146097;
    let doe = z - era * 146097;
    let yoe = (doe - doe / 1460 + doe / 36524 - doe / 146096) / 365;
    let y = yoe + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    let y = if m <= 2 { y + 1 } else { y };
    format!("{:02}/{:02}/{}", d, m, y)
}
