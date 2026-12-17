/**
 * The meeting summary as a Word file (.docx), laid out like Thai meeting minutes (รายงานการประชุม):
 * title, overview, attendees, each agenda item (discussion, resolution box, action table),
 * all actions in one table, sign-off lines, page numbers.
 * Font: DOCX_FONT (default TH Sarabun New, the common font for Thai official papers).
 */
import {
  AlignmentType,
  BorderStyle,
  Document,
  Footer,
  HeadingLevel,
  LevelFormat,
  Packer,
  PageNumber,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  VerticalAlign,
  WidthType,
} from 'docx';
import { MeetingSummary, resolutions, splitPoint } from './summary-format';

const FONT = process.env.DOCX_FONT ?? 'TH Sarabun New';
const BLUE = '1D4ED8';
const ORANGE = 'EA580C';
const ORANGE_BG = 'FFF1E6';
const BLUE_BG = 'EAF1FF';
const GREY = '6B7280';
/** sizes in half-points: 32 = 16 pt */
const BODY = 32;

export interface DocxInfo {
  title: string;
  createdAt: number;
  durationSec?: number;
  templateName?: string;
  editedAt?: number;
}

const run = (text: string, o: { bold?: boolean; color?: string; size?: number; italics?: boolean } = {}) =>
  new TextRun({ text, font: FONT, size: o.size ?? BODY, bold: o.bold, color: o.color, italics: o.italics });

const para = (text: string, o: { bold?: boolean; color?: string; after?: number } = {}) =>
  new Paragraph({ children: [run(text, o)], spacing: { after: o.after ?? 80 } });

const heading = (text: string) =>
  new Paragraph({
    heading: HeadingLevel.HEADING_1,
    children: [run(text, { bold: true, color: BLUE, size: 36 })],
    spacing: { before: 280, after: 120 },
    border: { bottom: { style: BorderStyle.SINGLE, size: 8, color: BLUE, space: 2 } },
    keepNext: true,
  });

const label = (text: string, color = BLUE) =>
  new Paragraph({ children: [run(text, { bold: true, color })], spacing: { before: 120, after: 40 }, keepNext: true });

const bullet = (text: string) =>
  new Paragraph({ children: [run(text)], numbering: { reference: 'dots', level: 0 }, spacing: { after: 40 } });

const subBullet = (text: string) =>
  new Paragraph({ children: [run(text)], numbering: { reference: 'dots', level: 1 }, spacing: { after: 40 } });

const numbered = (text: string, ref: string) =>
  new Paragraph({ children: [run(text)], numbering: { reference: ref, level: 0 }, spacing: { after: 40 } });

/** the resolution (มติ) in a flat orange box with a thick left line */
const resolutionBox = (text: string) =>
  new Paragraph({
    children: [run('มติที่ประชุม: ', { bold: true, color: ORANGE }), run(text || 'ไม่มีมติ')],
    shading: { type: ShadingType.CLEAR, fill: ORANGE_BG, color: 'auto' },
    border: { left: { style: BorderStyle.SINGLE, size: 24, color: ORANGE, space: 8 } },
    indent: { left: 160, right: 160 },
    spacing: { before: 120, after: 120 },
  });

function cell(text: string, o: { head?: boolean; width: number; center?: boolean; fill?: string }) {
  return new TableCell({
    width: { size: o.width, type: WidthType.PERCENTAGE },
    verticalAlign: VerticalAlign.CENTER,
    shading: o.head ? { type: ShadingType.CLEAR, fill: BLUE, color: 'auto' } : o.fill ? { type: ShadingType.CLEAR, fill: o.fill, color: 'auto' } : undefined,
    margins: { top: 40, bottom: 40, left: 100, right: 100 },
    children: [
      new Paragraph({
        alignment: o.center ? AlignmentType.CENTER : AlignmentType.LEFT,
        children: [run(text, { bold: o.head, color: o.head ? 'FFFFFF' : undefined, size: 30 })],
      }),
    ],
  });
}

const line = { style: BorderStyle.SINGLE, size: 4, color: 'C7D2FE' };

function actionTable(rows: { no: string; task: string; owner: string; due: string; from?: string }[]) {
  const withFrom = rows.some((r) => r.from);
  const w = withFrom ? [8, 14, 44, 18, 16] : [8, 52, 22, 18];
  const head = withFrom ? ['ที่', 'วาระ', 'งานที่ต้องทำ', 'ผู้รับผิดชอบ', 'กำหนดส่ง'] : ['ที่', 'งานที่ต้องทำ', 'ผู้รับผิดชอบ', 'กำหนดส่ง'];
  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    borders: { top: line, bottom: line, left: line, right: line, insideHorizontal: line, insideVertical: line },
    rows: [
      new TableRow({ tableHeader: true, children: head.map((h, i) => cell(h, { head: true, width: w[i], center: true })) }),
      ...rows.map((r, k) => {
        const fill = k % 2 ? BLUE_BG : undefined;
        const vals = withFrom ? [r.no, r.from ?? '', r.task, r.owner, r.due] : [r.no, r.task, r.owner, r.due];
        return new TableRow({
          cantSplit: true,
          children: vals.map((v, i) => cell(v, { width: w[i], center: i === 0 || (withFrom && i === 1), fill })),
        });
      }),
    ],
  });
}

const fmtDur = (s: number) => {
  const h = Math.floor(s / 3600);
  const m = Math.round((s % 3600) / 60);
  return h ? `${h} ชั่วโมง ${m} นาที` : `${m} นาที`;
};

export async function summaryDocx(s: MeetingSummary | undefined, text: string, info: DocxInfo): Promise<Buffer> {
  const unit = s?.kind === 'agenda' ? 'วาระที่' : 'ประเด็นที่';
  const date = new Date(info.createdAt).toLocaleDateString('th-TH', { year: 'numeric', month: 'long', day: 'numeric' });
  const body: (Paragraph | Table)[] = [
    new Paragraph({ alignment: AlignmentType.CENTER, children: [run('รายงานการประชุม', { bold: true, size: 44, color: BLUE })], spacing: { after: 60 } }),
    new Paragraph({ alignment: AlignmentType.CENTER, children: [run(s?.title || info.title, { bold: true, size: 36 })], spacing: { after: 60 } }),
    ...(s?.when || s?.place
      ? [new Paragraph({ alignment: AlignmentType.CENTER, children: [run([s.when, s.place].filter(Boolean).join('  ·  '), { color: GREY })], spacing: { after: 60 } })]
      : []),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      children: [
        run(`วันที่ ${date}`, { color: GREY }),
        ...(info.durationSec ? [run(`  ·  ความยาว ${fmtDur(info.durationSec)}`, { color: GREY })] : []),
        ...(info.templateName ? [run(`  ·  รูปแบบ ${info.templateName}`, { color: GREY })] : []),
      ],
      spacing: { after: 200 },
      border: { bottom: { style: BorderStyle.SINGLE, size: 12, color: ORANGE, space: 6 } },
    }),
  ];

  if (!s) {
    // the AI did not answer in parts: keep its text, line by line
    for (const l of text.split('\n')) {
      const t = l.replace(/^#+\s*/, '').replace(/\*\*/g, '').trim();
      if (!t) continue;
      if (/^#/.test(l)) body.push(heading(t));
      else if (/^[-*]\s/.test(l)) body.push(bullet(t.replace(/^[-*]\s*/, '')));
      else body.push(para(t));
    }
  } else {
    body.push(heading('ภาพรวม'), para(s.overview || 'ไม่ระบุ'));

    if (s.attendees.length) {
      body.push(heading('ผู้เข้าร่วมประชุม'), ...s.attendees.map((a) => numbered(a, 'people')));
    }

    for (const a of s.agendas) {
      body.push(heading(`${unit} ${a.no}  ${a.title}`));
      if (a.discussion.length) {
        body.push(label('สาระสำคัญ'));
        for (const d of a.discussion) {
          const { head, details } = splitPoint(d);
          body.push(bullet(head), ...details.map(subBullet));
        }
      }
      const res = resolutions(a.resolution);
      body.push(resolutionBox(res.length > 1 ? res.map((r, i) => `${i + 1}) ${r}`).join('  ') : (res[0] ?? '')));
      if (a.actions.length) {
        body.push(label('งานที่ต้องทำ'), actionTable(a.actions.map((t, i) => ({ no: String(i + 1), ...t }))));
      }
    }

    for (const sec of s.sections) {
      body.push(heading(sec.title), ...(sec.items.length ? sec.items.map(bullet) : [para('ไม่ระบุ')]));
    }

    const all = s.agendas.flatMap((a) => a.actions.map((t) => ({ ...t, from: a.no })));
    if (all.length) {
      body.push(heading('สรุปงานที่ต้องติดตาม'), actionTable(all.map((t, i) => ({ ...t, no: String(i + 1) }))));
    }
  }

  // sign-off, as in Thai meeting minutes
  body.push(
    new Paragraph({ spacing: { before: 600 }, children: [] }),
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      borders: { top: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' }, bottom: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' }, left: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' }, right: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' }, insideHorizontal: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' }, insideVertical: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' } },
      rows: [
        new TableRow({
          cantSplit: true,
          children: ['ผู้จดรายงานการประชุม', 'ผู้ตรวจรายงานการประชุม'].map(
            (who) =>
              new TableCell({
                width: { size: 50, type: WidthType.PERCENTAGE },
                children: [
                  new Paragraph({ alignment: AlignmentType.CENTER, children: [run('ลงชื่อ ......................................................')] }),
                  new Paragraph({ alignment: AlignmentType.CENTER, children: [run('(......................................................)')] }),
                  new Paragraph({ alignment: AlignmentType.CENTER, children: [run(who)] }),
                ],
              }),
          ),
        }),
      ],
    }),
  );

  const doc = new Document({
    creator: 'Meeting Transcriber',
    title: `รายงานการประชุม ${info.title}`,
    styles: { default: { document: { run: { font: FONT, size: BODY } } } },
    numbering: {
      config: [
        {
          reference: 'dots',
          levels: [
            { level: 0, format: LevelFormat.BULLET, text: '•', alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 540, hanging: 270 } } } },
            { level: 1, format: LevelFormat.BULLET, text: '–', alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 1080, hanging: 270 } } } },
          ],
        },
        { reference: 'people', levels: [{ level: 0, format: LevelFormat.DECIMAL, text: '%1.', alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 540, hanging: 360 } } } }] },
      ],
    },
    sections: [
      {
        properties: { page: { margin: { top: 1200, bottom: 1200, left: 1300, right: 1100 } } },
        footers: {
          default: new Footer({
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                children: [
                  new TextRun({ children: ['หน้า ', PageNumber.CURRENT, ' / ', PageNumber.TOTAL_PAGES], font: FONT, size: 24, color: GREY }),
                  run('   ·   สรุปโดย AI จากบันทึกอัตโนมัติ ควรตรวจทานก่อนใช้', { size: 24, color: GREY }),
                ],
              }),
            ],
          }),
        },
        children: body,
      },
    ],
  });
  return Packer.toBuffer(doc);
}
