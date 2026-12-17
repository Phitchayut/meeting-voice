import { BadRequestException, Injectable, NotFoundException, OnModuleInit } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { promises as fs } from 'fs';
import { join } from 'path';
import { cfg } from './config';

/** How a summary is laid out. Picked when a person presses "สรุป". */
export interface Template {
  id: string;
  name: string;
  /** when to use it, shown to people */
  note: string;
  tone: 'ทางการ' | 'กันเอง';
  /** split by วาระ (true) or by ประเด็น (false) when the meeting has no agenda */
  byAgenda: boolean;
  /** list who joined */
  attendees: boolean;
  /** extra parts after the agenda items, e.g. คำถามที่ยังค้าง */
  sections: string[];
  /** free text for the AI, e.g. "สั้นที่สุด ไม่เกิน 3 ประเด็น" */
  instructions: string;
  /** name who said what ("คุณเอเสนอว่า...") or write it as the meeting ("ที่ประชุมหารือ...", the usual way) */
  speakers: boolean;
  /** how the Word file looks: 'standard' (blue/orange report) or 'tonnamm' (the DEV-Tonnamm form) */
  layout: 'standard' | 'tonnamm';
  isDefault?: boolean;
}

/** The DEV-Tonnamm form: ประเด็นที่ N > ประเด็นหารือ (point + details) > มติที่ประชุม (numbered). */
const TONNAMM: Template = {
  id: 'dev-tonnamm',
  name: 'DEV-Tonnamm',
  note: 'รายงานการประชุมแบบฟอร์มทีม DEV: ประเด็นหารือ และมติที่ประชุม',
  tone: 'ทางการ',
  byAgenda: false,
  attendees: true,
  sections: [],
  instructions:
    'ทุกประเด็นต้องมีทั้งประเด็นหารือและมติที่ประชุม ประเด็นหารือแต่ละข้อให้บรรทัดแรกเป็นเรื่องที่หารือสั้นๆ แล้วใส่รายละเอียดย่อยในบรรทัดถัดไป ' +
    'มติที่ประชุมเขียนเป็นข้อๆ ขึ้นต้นด้วย "ที่ประชุม..." เช่น "ที่ประชุมรับทราบ" หรือ "ที่ประชุมมีมติเห็นชอบ..." ถ้าไม่มีมติให้เขียนว่า "ที่ประชุมรับทราบ"',
  speakers: false,
  layout: 'tonnamm',
};

const SEED: Template[] = ([
  {
    id: 'general',
    name: 'ประชุมทั่วไป',
    note: 'ใช้ได้กับประชุมส่วนใหญ่',
    tone: 'ทางการ',
    byAgenda: false,
    attendees: true,
    sections: ['คำถามที่ยังค้าง', 'ตัวเลขและวันที่สำคัญ'],
    instructions: '',
    isDefault: true,
  },
  {
    id: 'minutes',
    name: 'รายงานการประชุม (ตามวาระ)',
    note: 'ประชุมที่มีวาระ เช่น กรรมการ อนุกรรมการ',
    tone: 'ทางการ',
    byAgenda: true,
    attendees: true,
    sections: [],
    instructions: 'เขียนมติให้เป็นประโยคทางการ เช่น "ที่ประชุมมีมติอนุมัติ..." หรือ "ที่ประชุมรับทราบ"',
  },
  {
    id: 'training',
    name: 'อบรม / สัมมนา',
    note: 'สรุปเนื้อหาให้คนที่ไม่ได้เข้าร่วม',
    tone: 'ทางการ',
    byAgenda: false,
    attendees: false,
    sections: ['คำถามจากผู้ฟังและคำตอบ', 'สิ่งที่นำไปใช้ได้'],
    instructions: 'เน้นเนื้อหาความรู้ ไม่ต้องมีมติถ้าไม่มีการตัดสินใจ',
  },
  {
    id: 'short',
    name: 'สั้น ส่งต่อทางไลน์',
    note: 'อ่านจบใน 1 นาที',
    tone: 'กันเอง',
    byAgenda: false,
    attendees: false,
    sections: [],
    instructions: 'ทุกส่วนให้สั้นที่สุด ภาพรวมไม่เกิน 2 ประโยค ประเด็นไม่เกิน 3 ข้อ แต่ละข้อไม่เกิน 2 บรรทัด',
  },
] as Omit<Template, 'speakers' | 'layout'>[]).map((t) => ({ speakers: false, layout: 'standard' as const, ...t }));
SEED.push(TONNAMM);

/** Templates saved before the speakers / layout options existed get the defaults. */
const withDefaults = (t: Partial<Template>): Template => ({ speakers: false, layout: 'standard', ...t }) as Template;

const clean = (b: Partial<Template>, base?: Template): Template => {
  const name = String(b.name ?? base?.name ?? '').trim().slice(0, 80);
  if (!name) throw new BadRequestException('ใส่ชื่อ Template');
  const sections = (Array.isArray(b.sections) ? b.sections : (base?.sections ?? []))
    .map((s) => String(s).trim().slice(0, 120))
    .filter(Boolean)
    .slice(0, 12);
  return {
    id: base?.id ?? randomUUID(),
    name,
    note: String(b.note ?? base?.note ?? '').trim().slice(0, 200),
    tone: b.tone === 'กันเอง' ? 'กันเอง' : b.tone === 'ทางการ' ? 'ทางการ' : (base?.tone ?? 'ทางการ'),
    byAgenda: typeof b.byAgenda === 'boolean' ? b.byAgenda : (base?.byAgenda ?? false),
    attendees: typeof b.attendees === 'boolean' ? b.attendees : (base?.attendees ?? true),
    sections,
    instructions: String(b.instructions ?? base?.instructions ?? '').trim().slice(0, 1000),
    speakers: typeof b.speakers === 'boolean' ? b.speakers : (base?.speakers ?? false),
    layout: b.layout === 'tonnamm' || b.layout === 'standard' ? b.layout : (base?.layout ?? 'standard'),
    isDefault: base?.isDefault,
  };
};

@Injectable()
export class TemplatesService implements OnModuleInit {
  private list: Template[] = [];
  private get file() {
    return join(cfg.dataDir, 'templates.json');
  }

  async onModuleInit() {
    try {
      this.list = (JSON.parse(await fs.readFile(this.file, 'utf8')) as Partial<Template>[]).map(withDefaults);
      // a template shipped after this list was first saved (added once; deleting it later is respected)
      if (!this.list.some((t) => t.id === TONNAMM.id) && !(await this.wasRemoved(TONNAMM.id))) {
        this.list.push({ ...TONNAMM });
        await this.save();
      }
    } catch {
      this.list = SEED.map((t) => ({ ...t }));
      await this.save();
    }
  }

  private async save() {
    await fs.mkdir(cfg.dataDir, { recursive: true });
    await fs.writeFile(this.file, JSON.stringify(this.list, null, 2));
  }

  /** ids of shipped templates a person deleted, so they are not added back */
  private get removedFile() {
    return join(cfg.dataDir, 'templates-removed.json');
  }
  private async wasRemoved(id: string) {
    try {
      return (JSON.parse(await fs.readFile(this.removedFile, 'utf8')) as string[]).includes(id);
    } catch {
      return false;
    }
  }

  all() {
    return this.list;
  }

  /** The template asked for, or the default one. */
  pick(id?: string): Template {
    return this.list.find((t) => t.id === id) ?? this.list.find((t) => t.isDefault) ?? this.list[0] ?? SEED[0];
  }

  async create(b: Partial<Template>) {
    const t = clean(b);
    this.list.push(t);
    await this.save();
    return t;
  }

  async update(id: string, b: Partial<Template>) {
    const i = this.list.findIndex((t) => t.id === id);
    if (i < 0) throw new NotFoundException('ไม่พบ Template');
    this.list[i] = clean(b, this.list[i]);
    await this.save();
    return this.list[i];
  }

  async setDefault(id: string) {
    if (!this.list.some((t) => t.id === id)) throw new NotFoundException('ไม่พบ Template');
    this.list = this.list.map((t) => ({ ...t, isDefault: t.id === id }));
    await this.save();
    return this.list;
  }

  async remove(id: string) {
    const t = this.list.find((x) => x.id === id);
    if (!t) throw new NotFoundException('ไม่พบ Template');
    if (t.isDefault) throw new BadRequestException('ลบ Template ค่าเริ่มต้นไม่ได้ ตั้งตัวอื่นเป็นค่าเริ่มต้นก่อน');
    if (this.list.length <= 1) throw new BadRequestException('ต้องมี Template อย่างน้อย 1 แบบ');
    this.list = this.list.filter((x) => x.id !== id);
    await this.save();
    if (SEED.some((s) => s.id === id)) {
      const removed = new Set<string>();
      try {
        for (const r of JSON.parse(await fs.readFile(this.removedFile, 'utf8')) as string[]) removed.add(r);
      } catch {
        /* none yet */
      }
      removed.add(id);
      await fs.writeFile(this.removedFile, JSON.stringify([...removed]));
    }
    return { ok: true };
  }
}
