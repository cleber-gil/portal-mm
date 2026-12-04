// Desenha o relatório { title, heading, subtitle, generated, notes, kpis, sections } em PDF, Word e Excel.
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { AlignmentType, BorderStyle, Document, HeadingLevel, Packer, PageOrientation, Paragraph, ShadingType, Table, TableCell, TableRow, TextRun, WidthType } from "docx";
import ExcelJS from "exceljs";
import { display } from "./notasExport";

const isNum = (c) => c.kind !== "text";
const rowsOf = (s, all = false) => (all || !s.limit ? s.rows : s.rows.slice(0, s.limit));

// ---------------- PDF (A4 deitado) ----------------
const W = 841.89, H = 595.28, M = 32;
const INK = rgb(0.1, 0.1, 0.1), MUTED = rgb(0.42, 0.42, 0.42), LINE = rgb(0.9, 0.9, 0.9);
const GOLD = rgb(0.79, 0.64, 0.36), ZEBRA = rgb(0.97, 0.97, 0.97), HEAD_BG = rgb(0.96, 0.93, 0.87), WARN = rgb(0.6, 0.36, 0.07);
// Helvetica padrão só tem WinAnsi: troca o que não cabe
const clean = (s) => String(s ?? "").replace(/ | /g, " ").replace(/[^\x20-\x7E\xA0-\xFF—–…·•“”‘’€]/g, "?");

export async function renderPdf(rep) {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  let page, y, pageNo = 0;
  const fit = (text, size, f, maxW) => {
    let t = clean(text);
    if (f.widthOfTextAtSize(t, size) <= maxW) return t;
    while (t.length > 1 && f.widthOfTextAtSize(`${t}…`, size) > maxW) t = t.slice(0, -1);
    return `${t}…`;
  };
  const text = (s, x, yy, { size = 9, f = font, color = INK } = {}) => page.drawText(clean(s), { x, y: yy, size, font: f, color });
  const newPage = () => {
    page = doc.addPage([W, H]);
    pageNo += 1;
    page.drawRectangle({ x: 0, y: H - 6, width: W, height: 6, color: GOLD });
    text(rep.title, M, H - 30, { size: 10, f: bold });
    text(`Página ${pageNo}`, W - M - 50, H - 30, { size: 8, color: MUTED });
    y = H - 52;
  };
  const need = (h) => { if (y - h < M) newPage(); };

  newPage();
  y -= 4;
  text(rep.heading, M, y, { size: 18, f: bold });
  y -= 18;
  text(fit(rep.subtitle, 9, font, W - 2 * M), M, y, { size: 9, color: MUTED });
  y -= 12;
  text(rep.generated, M, y, { size: 8, color: MUTED });
  y -= 14;
  for (const n of rep.notes || []) { text(fit(n, 8.5, font, W - 2 * M), M, y, { size: 8.5, color: WARN }); y -= 12; }
  y -= 8;

  const per = 4, gap = 10, cw = (W - 2 * M - gap * (per - 1)) / per, ch = 44;
  rep.kpis.forEach(([label, value], i) => {
    const col = i % per;
    if (col === 0 && i > 0) y -= ch + gap;
    const x = M + col * (cw + gap);
    page.drawRectangle({ x, y: y - ch, width: cw, height: ch, borderColor: LINE, borderWidth: 1, color: i === 0 ? HEAD_BG : rgb(1, 1, 1) });
    text(fit(value, 15, bold, cw - 20), x + 10, y - 22, { size: 15, f: bold });
    text(label, x + 10, y - 36, { size: 8, color: MUTED });
  });
  y -= ch + 26;

  const rowH = 15, headH = 18, tableW = W - 2 * M;
  for (const s of rep.sections) {
    const rows = rowsOf(s);
    need(40 + headH + rowH * Math.min(3, Math.max(1, rows.length)));
    text(s.title, M, y, { size: 12, f: bold });
    if (s.note) text(fit(s.note, 8, font, 400), M + bold.widthOfTextAtSize(clean(s.title), 12) + 10, y, { size: 8, color: MUTED });
    y -= 10;
    const total = s.cols.reduce((a, c) => a + c.w, 0);
    const widths = s.cols.map((c) => (c.w / total) * tableW);
    const header = () => {
      page.drawRectangle({ x: M, y: y - headH, width: tableW, height: headH, color: HEAD_BG });
      let x = M;
      s.cols.forEach((c, i) => {
        const lbl = fit(c.h.toUpperCase(), 7.5, bold, widths[i] - 8);
        text(lbl, isNum(c) ? x + widths[i] - 4 - bold.widthOfTextAtSize(lbl, 7.5) : x + 4, y - 12, { size: 7.5, f: bold, color: MUTED });
        x += widths[i];
      });
      y -= headH;
    };
    header();
    if (rows.length === 0) { text("Nada no período.", M + 4, y - 11, { size: 8.5, color: MUTED }); y -= rowH; }
    rows.forEach((row, ri) => {
      if (y - rowH < M) { newPage(); header(); }
      if (ri % 2 === 1) page.drawRectangle({ x: M, y: y - rowH, width: tableW, height: rowH, color: ZEBRA });
      let x = M;
      s.cols.forEach((c, i) => {
        const v = fit(display(c, row, ri), 8.5, font, widths[i] - 8);
        text(v, isNum(c) ? x + widths[i] - 4 - font.widthOfTextAtSize(v, 8.5) : x + 4, y - 10.5, { size: 8.5 });
        x += widths[i];
      });
      y -= rowH;
    });
    page.drawLine({ start: { x: M, y }, end: { x: M + tableW, y }, thickness: 0.6, color: LINE });
    y -= 24;
  }
  return doc.save();
}

// ---------------- Word (paisagem) ----------------
const D_GOLD = "C9A35B", D_HEAD = "F5EDDF", D_ZEBRA = "F7F7F7", D_MUTED = "6B6B6B", D_LINE = "E6E6E6";
const bd = { style: BorderStyle.SINGLE, size: 4, color: D_LINE };
const borders = { top: bd, bottom: bd, left: bd, right: bd, insideHorizontal: bd, insideVertical: bd };
const dcell = (t, { bold = false, right = false, fill, color, size = 17, width } = {}) =>
  new TableCell({
    width: width ? { size: width, type: WidthType.PERCENTAGE } : undefined,
    shading: fill ? { type: ShadingType.CLEAR, color: "auto", fill } : undefined,
    margins: { top: 50, bottom: 50, left: 90, right: 90 },
    children: [new Paragraph({ alignment: right ? AlignmentType.RIGHT : AlignmentType.LEFT, children: [new TextRun({ text: String(t ?? ""), bold, color, size, font: "Calibri" })] })],
  });

export async function renderDocx(rep) {
  const kpiRows = [];
  for (let i = 0; i < rep.kpis.length; i += 4) {
    const slice = rep.kpis.slice(i, i + 4);
    while (slice.length < 4) slice.push(["", ""]);
    kpiRows.push(new TableRow({
      children: slice.map(([label, value], j) => new TableCell({
        width: { size: 25, type: WidthType.PERCENTAGE },
        shading: i === 0 && j === 0 ? { type: ShadingType.CLEAR, color: "auto", fill: D_HEAD } : undefined,
        margins: { top: 100, bottom: 100, left: 140, right: 140 },
        children: [
          new Paragraph({ children: [new TextRun({ text: value, bold: true, size: 30, font: "Calibri" })] }),
          new Paragraph({ children: [new TextRun({ text: label, color: D_MUTED, size: 16, font: "Calibri" })] }),
        ],
      })),
    }));
  }
  const children = [
    new Paragraph({ border: { top: { style: BorderStyle.SINGLE, size: 24, color: D_GOLD, space: 6 } }, children: [new TextRun({ text: rep.title, bold: true, size: 20, color: D_MUTED })] }),
    new Paragraph({ heading: HeadingLevel.HEADING_1, spacing: { after: 80 }, children: [new TextRun({ text: rep.heading, bold: true, size: 36, color: "1A1A1A" })] }),
    new Paragraph({ children: [new TextRun({ text: rep.subtitle, color: D_MUTED, size: 18 })] }),
    new Paragraph({ spacing: { after: (rep.notes || []).length ? 60 : 240 }, children: [new TextRun({ text: rep.generated, color: D_MUTED, size: 16 })] }),
    ...(rep.notes || []).map((n, i, a) => new Paragraph({ spacing: { after: i === a.length - 1 ? 240 : 40 }, children: [new TextRun({ text: n, color: "9A5B13", size: 17 })] })),
    new Table({ width: { size: 100, type: WidthType.PERCENTAGE }, borders, rows: kpiRows }),
  ];
  for (const s of rep.sections) {
    const rows = rowsOf(s);
    children.push(new Paragraph({
      heading: HeadingLevel.HEADING_2, spacing: { before: 360, after: 120 }, keepNext: true,
      children: [new TextRun({ text: s.title, bold: true, size: 26, color: "1A1A1A" }), ...(s.note ? [new TextRun({ text: `   ${s.note}`, color: D_MUTED, size: 16 })] : [])],
    }));
    const total = s.cols.reduce((a, c) => a + c.w, 0);
    const pctW = s.cols.map((c) => (c.w / total) * 100);
    const head = new TableRow({ tableHeader: true, children: s.cols.map((c, i) => dcell(c.h, { bold: true, right: isNum(c), fill: D_HEAD, color: D_MUTED, size: 15, width: pctW[i] })) });
    const body = rows.length
      ? rows.map((r, ri) => new TableRow({ children: s.cols.map((c, i) => dcell(display(c, r, ri), { right: isNum(c), fill: ri % 2 ? D_ZEBRA : undefined, width: pctW[i] })) }))
      : [new TableRow({ children: [new TableCell({ columnSpan: s.cols.length, children: [new Paragraph({ children: [new TextRun({ text: "Nada no período.", color: D_MUTED, size: 17 })] })] })] })];
    children.push(new Table({ width: { size: 100, type: WidthType.PERCENTAGE }, borders, rows: [head, ...body] }));
  }
  const doc = new Document({
    styles: { default: { document: { run: { font: "Calibri" } } } },
    sections: [{ properties: { page: { size: { orientation: PageOrientation.LANDSCAPE }, margin: { top: 720, bottom: 720, left: 720, right: 720 } } }, children }],
  });
  return Packer.toBuffer(doc);
}

// ---------------- Excel (uma aba por bloco, números de verdade) ----------------
const FMT = { money: '"R$" #,##0.00', int: "#,##0", pct: "0.0%" };
export async function renderXlsx(rep) {
  const wb = new ExcelJS.Workbook();
  wb.creator = "Portal MM — Painel de Vendas";
  wb.created = new Date();
  const res = wb.addWorksheet("Resumo");
  res.columns = [{ header: "Item", width: 30 }, { header: "Valor", width: 40 }];
  res.getRow(1).font = { bold: true };
  [[rep.heading, ""], ["Filtros", rep.subtitle], ["", rep.generated], ...(rep.notes || []).map((n) => ["Aviso", n]), ["", ""], ...rep.kpis].forEach((r) => res.addRow(r));
  const used = new Set(["Resumo"]);
  for (const s of rep.sections) {
    let name = s.title.replace(/[\\/?*[\]:]/g, " ").slice(0, 31);
    while (used.has(name)) name = `${name.slice(0, 28)} ${used.size}`;
    used.add(name);
    const ws = wb.addWorksheet(name);
    ws.columns = s.cols.map((c) => ({ header: c.h, width: Math.max(10, Math.round(c.w * 12)), style: FMT[c.kind] ? { numFmt: FMT[c.kind] } : undefined }));
    ws.getRow(1).font = { bold: true };
    ws.getRow(1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF5EDDF" } };
    ws.views = [{ state: "frozen", ySplit: 1 }];
    rowsOf(s, true).forEach((r, i) => ws.addRow(s.cols.map((c) => { const v = c.get(r, i); return v == null ? null : v; })));
    ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: s.cols.length } };
  }
  return wb.xlsx.writeBuffer();
}
