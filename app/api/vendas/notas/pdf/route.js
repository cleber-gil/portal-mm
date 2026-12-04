import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { notasExportRoute } from "@/lib/sales/notasExport";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

// A4 deitado, para as tabelas largas caberem
const W = 841.89, H = 595.28, M = 32;
const INK = rgb(0.1, 0.1, 0.1), MUTED = rgb(0.42, 0.42, 0.42), LINE = rgb(0.9, 0.9, 0.9);
const GOLD = rgb(0.79, 0.64, 0.36), ZEBRA = rgb(0.97, 0.97, 0.97), HEAD_BG = rgb(0.96, 0.93, 0.87);

// Helvetica padrão só tem WinAnsi: troca o que não cabe
const clean = (s) => String(s ?? "").replace(/ | /g, " ").replace(/[^\x20-\x7E\xA0-\xFF—–…·•“”‘’€]/g, "?");

async function build(rep) {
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
  text("Relatório de vendas por notas fiscais", M, y, { size: 18, f: bold });
  y -= 18;
  text(fit(rep.subtitle, 9, font, W - 2 * M), M, y, { size: 9, color: MUTED });
  y -= 12;
  text(rep.generated, M, y, { size: 8, color: MUTED });
  y -= 22;

  // indicadores em cartões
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
    need(40 + headH + rowH * Math.min(3, Math.max(1, s.rows.length)));
    text(s.title, M, y, { size: 12, f: bold });
    if (s.note) text(s.note, M + bold.widthOfTextAtSize(clean(s.title), 12) + 10, y, { size: 8, color: MUTED });
    y -= 10;
    const total = s.cols.reduce((a, c) => a + c[2], 0);
    const widths = s.cols.map((c) => (c[2] / total) * tableW);
    const header = () => {
      page.drawRectangle({ x: M, y: y - headH, width: tableW, height: headH, color: HEAD_BG });
      let x = M;
      s.cols.forEach(([h, , , isNum], i) => {
        const lbl = fit(h.toUpperCase(), 7.5, bold, widths[i] - 8);
        text(lbl, isNum ? x + widths[i] - 4 - bold.widthOfTextAtSize(lbl, 7.5) : x + 4, y - 12, { size: 7.5, f: bold, color: MUTED });
        x += widths[i];
      });
      y -= headH;
    };
    header();
    if (s.rows.length === 0) {
      text("Nada no período.", M + 4, y - 11, { size: 8.5, color: MUTED });
      y -= rowH;
    }
    s.rows.forEach((row, ri) => {
      if (y - rowH < M) { newPage(); header(); }
      if (ri % 2 === 1) page.drawRectangle({ x: M, y: y - rowH, width: tableW, height: rowH, color: ZEBRA });
      let x = M;
      s.cols.forEach(([, fn, , isNum], i) => {
        const v = fit(fn(row, ri), 8.5, font, widths[i] - 8);
        text(v, isNum ? x + widths[i] - 4 - font.widthOfTextAtSize(v, 8.5) : x + 4, y - 10.5, { size: 8.5 });
        x += widths[i];
      });
      y -= rowH;
    });
    page.drawLine({ start: { x: M, y }, end: { x: M + tableW, y }, thickness: 0.6, color: LINE });
    y -= 24;
  }
  return doc.save();
}

export const GET = notasExportRoute("pdf", build);
