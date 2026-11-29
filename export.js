import { STR, ISSUES } from "./i18n.js";

function download(name, content, type) {
  const blob = new Blob([content], { type });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
const stamp = (r) => `${r.domain}-${r.createdAt.slice(0, 10)}`;

export function exportCSV(r, lang) {
  const T = STR[lang];
  const q = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const rows = [[lang === "ar" ? "القسم" : "Section", lang === "ar" ? "درجة القسم" : "Section score", lang === "ar" ? "الأولوية" : "Severity", lang === "ar" ? "المشكلة" : "Issue", lang === "ar" ? "الحل" : "Fix", "URL", lang === "ar" ? "ملاحظة" : "Note"]];
  for (const s of r.sections) for (const i of s.issues) {
    const [title, fix] = i.lh ? [i.lh.title, i.lh.desc] : (ISSUES[i.id]?.[lang] || [i.id, ""]);
    const base = [T.sec[s.id][0], s.score ?? "", T["sev_" + i.sev], title, fix];
    if (!i.pages?.length) rows.push([...base, r.origin, i.note || i.lh?.display || ""]);
    else for (const p of i.pages) rows.push([...base, p.url, p.note || ""]);
  }
  download(`mazen-tool-${stamp(r)}.csv`, "﻿" + rows.map((row) => row.map(q).join(",")).join("\r\n"), "text/csv;charset=utf-8");
}

export function exportJSON(r) {
  download(`mazen-tool-${stamp(r)}.json`, JSON.stringify(r, null, 2), "application/json");
}

export function exportPDF() {
  // open every issue so the printed report is complete, then use the browser's "Save as PDF"
  document.querySelectorAll(".idetail").forEach((d) => (d.hidden = false));
  document.querySelectorAll(".reveal, .section").forEach((d) => d.classList.add("in"));
  document.querySelectorAll("details.passed").forEach((d) => (d.open = true));
  setTimeout(() => window.print(), 50);
}
