import ExcelJS from 'exceljs';
import PDFDocument from 'pdfkit';
import { dayjs } from '../../utils/helpers.js';

/**
 * Export helpers.
 *
 * PDF is Latin-only by design. pdfkit's built-in fonts cannot shape Arabic
 * script — feeding it Arabic produces mojibake, not text — so every value goes
 * through `latinOnly` on the way in and Arabic-only columns are dropped before
 * rendering. Excel carries both languages, because the spreadsheet viewer
 * supplies its own fonts.
 */

/** Arabic, Arabic Supplement, Extended-A and the presentation forms. */
const ARABIC = /[؀-ۿݐ-ݿࢠ-ࣿﭐ-﷿ﹰ-﻿]/;

export const hasArabic = (value) => ARABIC.test(String(value ?? ''));

/**
 * Strip anything pdfkit cannot draw. A value that was entirely Arabic becomes
 * a dash rather than a row of empty boxes.
 */
export function latinOnly(value) {
  if (value === null || value === undefined) return '-';
  const text = String(value);
  if (!ARABIC.test(text)) return text;
  const stripped = text.replace(new RegExp(ARABIC.source, 'g'), '').replace(/\s+/g, ' ').trim();
  return stripped.length ? stripped : '-';
}

const COLORS = {
  gold: '#C9A227',
  dark: '#111318',
  grey: '#6B7280',
  line: '#E5E7EB',
};

// ------------------------------------------------------------------- EXCEL

export async function buildExcel({ title, subtitle, sheets }) {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Barber System';
  workbook.created = new Date();

  for (const sheet of sheets) {
    const ws = workbook.addWorksheet(sheet.name.slice(0, 31));

    ws.mergeCells(1, 1, 1, Math.max(sheet.columns.length, 2));
    const titleCell = ws.getCell(1, 1);
    titleCell.value = sheet.title ?? title;
    titleCell.font = { size: 16, bold: true, color: { argb: 'FF111318' } };
    titleCell.alignment = { vertical: 'middle' };
    ws.getRow(1).height = 26;

    ws.mergeCells(2, 1, 2, Math.max(sheet.columns.length, 2));
    const subCell = ws.getCell(2, 1);
    subCell.value = subtitle ?? '';
    subCell.font = { size: 10, color: { argb: 'FF6B7280' } };

    const headerRow = ws.getRow(4);
    sheet.columns.forEach((col, idx) => {
      const cell = headerRow.getCell(idx + 1);
      cell.value = col.header;
      cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF111318' } };
      cell.alignment = { horizontal: 'center', vertical: 'middle' };
      ws.getColumn(idx + 1).width = col.width ?? 18;
    });
    headerRow.height = 20;

    sheet.rows.forEach((row, rowIdx) => {
      const excelRow = ws.getRow(5 + rowIdx);
      sheet.columns.forEach((col, colIdx) => {
        const cell = excelRow.getCell(colIdx + 1);
        cell.value = row[col.key] ?? '';
        if (col.numFmt) cell.numFmt = col.numFmt;
        if (rowIdx % 2 === 1) {
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF7F7F8' } };
        }
        cell.border = { bottom: { style: 'thin', color: { argb: 'FFE5E7EB' } } };
      });
    });

    if (sheet.totals) {
      const totalRow = ws.getRow(5 + sheet.rows.length);
      sheet.columns.forEach((col, colIdx) => {
        const cell = totalRow.getCell(colIdx + 1);
        cell.value = sheet.totals[col.key] ?? (colIdx === 0 ? 'TOTAL' : '');
        cell.font = { bold: true };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF3E8C8' } };
        if (col.numFmt) cell.numFmt = col.numFmt;
      });
    }

    ws.views = [{ state: 'frozen', ySplit: 4 }];
  }

  return workbook.xlsx.writeBuffer();
}

// --------------------------------------------------------------------- PDF

export function buildPdf({ title, subtitle, meta = [], sections }, stream) {
  const doc = new PDFDocument({ size: 'A4', margin: 40, bufferPages: true });
  doc.pipe(stream);

  // ---- header band
  doc.rect(0, 0, doc.page.width, 90).fill(COLORS.dark);
  doc.fillColor(COLORS.gold).fontSize(20).font('Helvetica-Bold').text(title, 40, 30);
  if (subtitle) {
    doc.fillColor('#FFFFFF').fontSize(10).font('Helvetica').text(subtitle, 40, 58);
  }
  doc.fillColor('#9CA3AF').fontSize(8)
    .text(`Generated ${dayjs().format('YYYY-MM-DD HH:mm')}`, 40, 72);

  doc.y = 110;
  doc.fillColor(COLORS.dark);

  // ---- KPI strip
  if (meta.length) {
    const boxWidth = (doc.page.width - 80 - (meta.length - 1) * 10) / meta.length;
    const top = doc.y;
    meta.forEach((item, idx) => {
      const x = 40 + idx * (boxWidth + 10);
      doc.roundedRect(x, top, boxWidth, 52, 6).fillAndStroke('#FAFAFA', COLORS.line);
      doc.fillColor(COLORS.grey).fontSize(7).font('Helvetica')
        .text(String(item.label).toUpperCase(), x + 8, top + 10, { width: boxWidth - 16 });
      doc.fillColor(COLORS.dark).fontSize(13).font('Helvetica-Bold')
        .text(String(item.value), x + 8, top + 26, { width: boxWidth - 16 });
    });
    doc.y = top + 72;
  }

  // ---- tables
  for (const section of sections) {
    if (doc.y > doc.page.height - 140) doc.addPage();

    doc.fillColor(COLORS.dark).fontSize(13).font('Helvetica-Bold').text(section.title, 40, doc.y);
    doc.moveDown(0.5);

    const startY = doc.y;
    const tableWidth = doc.page.width - 80;
    const colWidth = tableWidth / section.columns.length;

    // header
    doc.rect(40, startY, tableWidth, 22).fill(COLORS.dark);
    section.columns.forEach((col, idx) => {
      doc.fillColor('#FFFFFF').fontSize(8).font('Helvetica-Bold')
        .text(latinOnly(col.header), 44 + idx * colWidth, startY + 7, {
          width: colWidth - 8,
          align: col.align ?? 'left',
        });
    });

    let y = startY + 22;

    section.rows.forEach((row, rowIdx) => {
      if (y > doc.page.height - 60) {
        doc.addPage();
        y = 50;
      }
      if (rowIdx % 2 === 1) {
        doc.rect(40, y, tableWidth, 20).fill('#F7F7F8');
      }
      section.columns.forEach((col, idx) => {
        doc.fillColor(COLORS.dark).fontSize(8).font('Helvetica')
          .text(latinOnly(row[col.key]), 44 + idx * colWidth, y + 6, {
            width: colWidth - 8,
            align: col.align ?? 'left',
            ellipsis: true,
            height: 12,
          });
      });
      doc.moveTo(40, y + 20).lineTo(40 + tableWidth, y + 20).strokeColor(COLORS.line).lineWidth(0.5).stroke();
      y += 20;
    });

    if (section.totals) {
      doc.rect(40, y, tableWidth, 22).fill('#F3E8C8');
      section.columns.forEach((col, idx) => {
        doc.fillColor(COLORS.dark).fontSize(8).font('Helvetica-Bold')
          .text(latinOnly(section.totals[col.key] ?? (idx === 0 ? 'TOTAL' : '')), 44 + idx * colWidth, y + 7, {
            width: colWidth - 8,
            align: col.align ?? 'left',
          });
      });
      y += 22;
    }

    doc.y = y + 24;
  }

  // ---- page numbers
  const range = doc.bufferedPageRange();
  for (let i = 0; i < range.count; i += 1) {
    doc.switchToPage(range.start + i);
    doc.fillColor(COLORS.grey).fontSize(8).font('Helvetica')
      .text(`Page ${i + 1} of ${range.count}  ·  Barber System`, 40, doc.page.height - 30, {
        width: doc.page.width - 80,
        align: 'center',
      });
  }

  doc.end();
  return doc;
}
