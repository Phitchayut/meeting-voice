/**
 * Word file in the DEV-Tonnamm form ("[Template] รายงานการประชุม.docx"):
 *
 *   รายงานการประชุม<หัวข้อ>                      (bold)
 *   วันและเวลาที่ประชุม: ...
 *   สถานที่ประชุม: ...
 *   ผู้เข้าร่วม: ...                               (line under it)
 *   สรุปประเด็น                                    (bold)
 *   ประเด็นที่ 1 <ชื่อ>                             (Heading 1, bold)
 *     ประเด็นหารือ                                (Heading 2, bold)
 *       • หารือ                 o รายละเอียด
 *     มติที่ประชุม                                 (Heading 2, bold, underlined)
 *       1. มติ  2. มติ                             (numbers start again in every ประเด็น)
 *
 * TH Sarabun New 16 pt, black, Letter page, 1 inch margins, as in the form.
 */
import { AlignmentType, BorderStyle, Document, HeadingLevel, LevelFormat, Packer, Paragraph, TextRun } from 'docx';
import { DocxInfo } from './summary-docx';
import { MeetingSummary, resolutions, splitPoint } from './summary-format';

const FONT = process.env.DOCX_FONT ?? 'TH Sarabun New';
const SIZE = 32; // half-points = 16 pt

const r = (text: string, o: { bold?: boolean; underline?: boolean } = {}) =>
  new TextRun({ text, font: FONT, size: SIZE, bold: o.bold, underline: o.underline ? {} : undefined });

/** "วันพุธที่ 9 ธันวาคม 2569" from a date, when the summary has no "when" */
const thaiDay = (ms: number) =>
  new Date(ms).toLocaleDateString('th-TH', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).replace(/^วัน(\S+)ที่\s*/, 'วัน$1ที่ ');

export async function summaryDocxTonnamm(s: MeetingSummary | undefined, _text: string, info: DocxInfo): Promise<Buffer> {
  if (!s) throw new Error('สรุปนี้ไม่อยู่ในรูปแบบที่ใช้กับแบบฟอร์ม DEV-Tonnamm ได้');
  const unit = s.kind === 'agenda' ? 'วาระที่' : 'ประเด็นที่';
  // the form reads "รายงานการประชุม<หัวข้อ>"; a title that already starts with "(รายงาน)การประชุม" is not doubled
  const topic = (s.title || info.title).replace(/^(รายงาน)?การประชุม\s*/, '');
  const body: Paragraph[] = [
    new Paragraph({ children: [r(`รายงานการประชุม${topic}`, { bold: true })] }),
    new Paragraph({ children: [r('วันและเวลาที่ประชุม', { bold: true }), r(': '), r(s.when || thaiDay(info.createdAt))] }),
    new Paragraph({ children: [r('สถานที่ประชุม', { bold: true }), r(': '), r(s.place || 'ไม่ระบุ')] }),
    new Paragraph({
      children: [r('ผู้เข้าร่วม', { bold: true }), r(': '), r(s.attendees.join(', ') || 'ไม่ระบุ')],
      border: { bottom: { style: BorderStyle.SINGLE, size: 6, space: 1, color: 'auto' } },
    }),
    new Paragraph({ children: [r('สรุปประเด็น', { bold: true })] }),
  ];

  s.agendas.forEach((a, k) => {
    body.push(new Paragraph({ heading: HeadingLevel.HEADING_1, children: [r(`${unit} ${a.no} ${a.title}`.trim(), { bold: true })] }));

    body.push(new Paragraph({ heading: HeadingLevel.HEADING_2, children: [r('ประเด็นหารือ', { bold: true })] }));
    const points = a.discussion.length ? a.discussion : ['ไม่มีการหารือ'];
    for (const d of points) {
      const { head, details } = splitPoint(d);
      body.push(new Paragraph({ style: 'ListParagraph', numbering: { reference: 'talk', level: 0 }, children: [r(head)] }));
      for (const x of details) body.push(new Paragraph({ style: 'ListParagraph', numbering: { reference: 'talk', level: 1 }, children: [r(x)] }));
    }

    body.push(new Paragraph({ heading: HeadingLevel.HEADING_2, children: [r('มติที่ประชุม', { bold: true, underline: true })] }));
    const res = resolutions(a.resolution);
    for (const m of res.length ? res : ['ที่ประชุมรับทราบ']) {
      // `instance` starts the numbers again at 1 for each ประเด็น
      body.push(new Paragraph({ style: 'ListParagraph', numbering: { reference: 'res', level: 0, instance: k + 1 }, children: [r(m)] }));
    }

    if (a.actions.length) {
      body.push(new Paragraph({ heading: HeadingLevel.HEADING_2, children: [r('งานที่ต้องดำเนินการ', { bold: true })] }));
      for (const t of a.actions) {
        const who = [t.owner && t.owner !== 'ไม่ระบุ' ? `ผู้รับผิดชอบ: ${t.owner}` : '', t.due && t.due !== 'ไม่ระบุ' ? `กำหนด: ${t.due}` : '']
          .filter(Boolean)
          .join(' ');
        body.push(new Paragraph({ style: 'ListParagraph', numbering: { reference: 'talk', level: 0 }, children: [r(who ? `${t.task} (${who})` : t.task)] }));
      }
    }
  });

  for (const sec of s.sections) {
    body.push(new Paragraph({ heading: HeadingLevel.HEADING_1, children: [r(sec.title, { bold: true })] }));
    for (const it of sec.items.length ? sec.items : ['ไม่ระบุ']) {
      body.push(new Paragraph({ style: 'ListParagraph', numbering: { reference: 'talk', level: 0 }, children: [r(it)] }));
    }
  }

  const doc = new Document({
    creator: 'Meeting Transcriber',
    title: `รายงานการประชุม${s.title || info.title}`,
    styles: {
      default: { document: { run: { font: FONT, size: SIZE }, paragraph: { spacing: { after: 160 } } } },
      paragraphStyles: [
        {
          id: 'Heading1',
          name: 'heading 1',
          basedOn: 'Normal',
          next: 'Normal',
          quickFormat: true,
          run: { font: FONT, size: SIZE, bold: true, color: '000000' },
          paragraph: { spacing: { before: 320, after: 40 }, keepNext: true, keepLines: true, outlineLevel: 0 },
        },
        {
          id: 'Heading2',
          name: 'heading 2',
          basedOn: 'Normal',
          next: 'Normal',
          quickFormat: true,
          run: { font: FONT, size: SIZE, color: '000000' },
          paragraph: { spacing: { before: 120, after: 40 }, keepNext: true, keepLines: true, outlineLevel: 1 },
        },
        {
          id: 'ListParagraph',
          name: 'List Paragraph',
          basedOn: 'Normal',
          quickFormat: true,
          run: { font: FONT, size: SIZE },
          paragraph: { indent: { left: 720 }, contextualSpacing: true },
        },
      ],
    },
    numbering: {
      config: [
        {
          reference: 'talk',
          levels: [
            { level: 0, format: LevelFormat.BULLET, text: '•', alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 720, hanging: 360 } } } },
            { level: 1, format: LevelFormat.BULLET, text: 'o', alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 1440, hanging: 360 } } } },
          ],
        },
        {
          reference: 'res',
          levels: [{ level: 0, format: LevelFormat.DECIMAL, text: '%1.', alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 720, hanging: 360 } } } }],
        },
      ],
    },
    sections: [
      {
        properties: { page: { size: { width: 12240, height: 15840 }, margin: { top: 1440, right: 1440, bottom: 1440, left: 1440 } } },
        children: body,
      },
    ],
  });
  return Packer.toBuffer(doc);
}
