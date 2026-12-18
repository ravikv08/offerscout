/** Resume -> ATS-safe single-column .docx (Calibri, real bullets, right-aligned dates). */
import { AlignmentType, BorderStyle, Document, LevelFormat, Packer, Paragraph, TabStopType, TextRun } from "docx";
import type { Resume } from "../types";

const FONT = "Calibri";
const SZ = 20; // 10pt
const RIGHT = 12240 - 2 * 720;

const H = (t: string) =>
  new Paragraph({
    spacing: { before: 140, after: 50 },
    border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: "444444", space: 1 } },
    children: [new TextRun({ text: t.toUpperCase(), bold: true, font: FONT, size: 22, color: "1F3864" })],
  });
const P = (t: string) => new Paragraph({ spacing: { after: 40 }, children: [new TextRun({ text: t, font: FONT, size: SZ })] });
const B = (t: string, level = 0) => new Paragraph({ numbering: { reference: "bul", level }, spacing: { after: 20 }, children: [new TextRun({ text: t, font: FONT, size: SZ })] });

export function resumeToDocx(r: Resume): Document {
  const kids: Paragraph[] = [
    new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 20 }, children: [new TextRun({ text: r.name.toUpperCase(), bold: true, font: FONT, size: 32 })] }),
  ];
  if (r.headline) kids.push(new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 20 }, children: [new TextRun({ text: r.headline, bold: true, font: FONT, size: 21, color: "1F3864" })] }));
  for (const line of r.contact) kids.push(new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 20 }, children: [new TextRun({ text: line, font: FONT, size: 19 })] }));
  if (r.summary) kids.push(H("Summary"), P(r.summary));
  if (r.experience.length) kids.push(H("Professional Experience"));
  for (const e of r.experience) {
    kids.push(
      new Paragraph({
        spacing: { before: 90, after: 20 },
        keepNext: true,
        tabStops: [{ type: TabStopType.RIGHT, position: RIGHT }],
        children: [new TextRun({ text: `${e.company}  |  ${e.title}`, bold: true, font: FONT, size: 21 }), new TextRun({ text: `\t${e.dates}`, bold: true, font: FONT, size: SZ })],
      }),
    );
    e.bullets.forEach((b) => kids.push(B(b)));
  }
  if (r.projects.length) {
    kids.push(H("Projects"));
    r.projects.forEach((p) => kids.push(B(p)));
  }
  if (r.skills.length) {
    kids.push(H("Technical Skills"));
    r.skills.forEach((s) => kids.push(new Paragraph({ spacing: { after: 20 }, children: [new TextRun({ text: `${s.label}: `, bold: true, font: FONT, size: SZ }), new TextRun({ text: s.items, font: FONT, size: SZ })] })));
  }
  if (r.education.length) {
    kids.push(H("Education"));
    r.education.forEach((ed) => {
      kids.push(B(ed.text));
      (ed.sub || []).forEach((s) => kids.push(B(s, 1)));
    });
  }
  return new Document({
    creator: r.name,
    title: `${r.name} Resume`,
    styles: { default: { document: { run: { font: FONT, size: SZ } } } },
    numbering: {
      config: [
        {
          reference: "bul",
          levels: [
            { level: 0, format: LevelFormat.BULLET, text: "•", alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 300, hanging: 200 } } } },
            { level: 1, format: LevelFormat.BULLET, text: "–", alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 700, hanging: 200 } } } },
          ],
        },
      ],
    },
    sections: [{ properties: { page: { size: { width: 12240, height: 15840 }, margin: { top: 600, bottom: 600, left: 720, right: 720 } } }, children: kids }],
  });
}

export async function resumeToDocxBuffer(r: Resume): Promise<Buffer> {
  return Packer.toBuffer(resumeToDocx(r));
}
