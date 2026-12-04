import { AlignmentType, BorderStyle, Document, HeadingLevel, Packer, PageOrientation, Paragraph, ShadingType, Table, TableCell, TableRow, TextRun, WidthType } from "docx";
import { notasExportRoute } from "@/lib/sales/notasExport";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

const GOLD = "C9A35B", HEAD_BG = "F5EDDF", ZEBRA = "F7F7F7", MUTED = "6B6B6B", LINE = "E6E6E6";
const border = { style: BorderStyle.SINGLE, size: 4, color: LINE };
const borders = { top: border, bottom: border, left: border, right: border, insideHorizontal: border, insideVertical: border };

const cell = (txt, { bold = false, right = false, fill, color, size = 17, width } = {}) =>
  new TableCell({
    width: width ? { size: width, type: WidthType.PERCENTAGE } : undefined,
    shading: fill ? { type: ShadingType.CLEAR, color: "auto", fill } : undefined,
    margins: { top: 50, bottom: 50, left: 90, right: 90 },
    children: [new Paragraph({ alignment: right ? AlignmentType.RIGHT : AlignmentType.LEFT, children: [new TextRun({ text: String(txt ?? ""), bold, color, size, font: "Calibri" })] })],
  });

function table(s) {
  const total = s.cols.reduce((a, c) => a + c[2], 0);
  const pct = s.cols.map((c) => (c[2] / total) * 100);
  const head = new TableRow({ tableHeader: true, children: s.cols.map(([h, , , n], i) => cell(h, { bold: true, right: !!n, fill: HEAD_BG, color: MUTED, size: 15, width: pct[i] })) });
  const rows = s.rows.length
    ? s.rows.map((r, ri) => new TableRow({ children: s.cols.map(([, fn, , n], i) => cell(fn(r, ri), { right: !!n, fill: ri % 2 ? ZEBRA : undefined, width: pct[i] })) }))
    : [new TableRow({ children: [new TableCell({ columnSpan: s.cols.length, children: [new Paragraph({ children: [new TextRun({ text: "Nada no período.", color: MUTED, size: 17 })] })] })] })];
  return new Table({ width: { size: 100, type: WidthType.PERCENTAGE }, borders, rows: [head, ...rows] });
}

async function build(rep) {
  const kpiRows = [];
  for (let i = 0; i < rep.kpis.length; i += 4) {
    const slice = rep.kpis.slice(i, i + 4);
    while (slice.length < 4) slice.push(["", ""]);
    kpiRows.push(new TableRow({
      children: slice.map(([label, value], j) => new TableCell({
        width: { size: 25, type: WidthType.PERCENTAGE },
        shading: i === 0 && j === 0 ? { type: ShadingType.CLEAR, color: "auto", fill: HEAD_BG } : undefined,
        margins: { top: 100, bottom: 100, left: 140, right: 140 },
        children: [
          new Paragraph({ children: [new TextRun({ text: value, bold: true, size: 30, font: "Calibri" })] }),
          new Paragraph({ children: [new TextRun({ text: label, color: MUTED, size: 16, font: "Calibri" })] }),
        ],
      })),
    }));
  }
  const children = [
    new Paragraph({ border: { top: { style: BorderStyle.SINGLE, size: 24, color: GOLD, space: 6 } }, children: [new TextRun({ text: rep.title, bold: true, size: 20, color: MUTED })] }),
    new Paragraph({ heading: HeadingLevel.HEADING_1, spacing: { after: 80 }, children: [new TextRun({ text: "Relatório de vendas por notas fiscais", bold: true, size: 36, color: "1A1A1A" })] }),
    new Paragraph({ children: [new TextRun({ text: rep.subtitle, color: MUTED, size: 18 })] }),
    new Paragraph({ spacing: { after: 240 }, children: [new TextRun({ text: rep.generated, color: MUTED, size: 16 })] }),
    new Table({ width: { size: 100, type: WidthType.PERCENTAGE }, borders, rows: kpiRows }),
  ];
  for (const s of rep.sections) {
    children.push(new Paragraph({
      heading: HeadingLevel.HEADING_2, spacing: { before: 360, after: 120 }, keepNext: true,
      children: [new TextRun({ text: s.title, bold: true, size: 26, color: "1A1A1A" }), ...(s.note ? [new TextRun({ text: `   ${s.note}`, color: MUTED, size: 16 })] : [])],
    }));
    children.push(table(s));
  }
  const doc = new Document({
    styles: { default: { document: { run: { font: "Calibri" } } } },
    sections: [{ properties: { page: { size: { orientation: PageOrientation.LANDSCAPE }, margin: { top: 720, bottom: 720, left: 720, right: 720 } } }, children }],
  });
  return Packer.toBuffer(doc);
}

export const GET = notasExportRoute("docx", build);
