// Markdown mínimo e seguro para as respostas do Joca: monta elementos React
// (nunca HTML cru), então nada que a IA escreva vira script na página.
import { Fragment } from "react";

function inline(text, keyBase) {
  // **negrito** e `código`
  const out = [];
  const re = /(\*\*[^*]+\*\*|`[^`]+`)/g;
  let last = 0;
  let m;
  let i = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const t = m[0];
    out.push(
      t.startsWith("**") ? <b key={`${keyBase}-${i++}`}>{t.slice(2, -2)}</b> : <code key={`${keyBase}-${i++}`}>{t.slice(1, -1)}</code>
    );
    last = m.index + t.length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

const isTableRow = (l) => /^\s*\|.*\|\s*$/.test(l);
const isSep = (l) => /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(l);
const cells = (l) => l.trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim());

export default function Markdown({ text }) {
  const lines = String(text || "").replace(/\r/g, "").split("\n");
  const blocks = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) {
      i++;
      continue;
    }
    if (isTableRow(line) && i + 1 < lines.length && isSep(lines[i + 1])) {
      const head = cells(line);
      const rows = [];
      i += 2;
      while (i < lines.length && isTableRow(lines[i])) rows.push(cells(lines[i++]));
      blocks.push({ t: "table", head, rows });
      continue;
    }
    if (/^\s*([-*•]|\d+[.)])\s+/.test(line)) {
      const ordered = /^\s*\d/.test(line);
      const items = [];
      while (i < lines.length && /^\s*([-*•]|\d+[.)])\s+/.test(lines[i])) items.push(lines[i++].replace(/^\s*([-*•]|\d+[.)])\s+/, ""));
      blocks.push({ t: ordered ? "ol" : "ul", items });
      continue;
    }
    if (/^#{1,4}\s+/.test(line)) {
      blocks.push({ t: "h", text: line.replace(/^#{1,4}\s+/, "") });
      i++;
      continue;
    }
    const para = [];
    while (i < lines.length && lines[i].trim() && !isTableRow(lines[i]) && !/^\s*([-*•]|\d+[.)])\s+/.test(lines[i]) && !/^#{1,4}\s+/.test(lines[i])) {
      para.push(lines[i++]);
    }
    blocks.push({ t: "p", lines: para });
  }

  return (
    <div className="joca-md">
      {blocks.map((b, k) => {
        if (b.t === "table")
          return (
            <div className="joca-table" key={k}>
              <table>
                <thead>
                  <tr>{b.head.map((h, j) => <th key={j}>{inline(h, `${k}h${j}`)}</th>)}</tr>
                </thead>
                <tbody>
                  {b.rows.map((r, ri) => (
                    <tr key={ri}>{r.map((c, j) => <td key={j}>{inline(c, `${k}r${ri}c${j}`)}</td>)}</tr>
                  ))}
                </tbody>
              </table>
            </div>
          );
        if (b.t === "ul" || b.t === "ol") {
          const L = b.t;
          return <L key={k}>{b.items.map((it, j) => <li key={j}>{inline(it, `${k}i${j}`)}</li>)}</L>;
        }
        if (b.t === "h") return <p key={k} className="joca-h">{inline(b.text, `${k}`)}</p>;
        return (
          <p key={k}>
            {b.lines.map((l, j) => (
              <Fragment key={j}>
                {j ? <br /> : null}
                {inline(l, `${k}l${j}`)}
              </Fragment>
            ))}
          </p>
        );
      })}
    </div>
  );
}
