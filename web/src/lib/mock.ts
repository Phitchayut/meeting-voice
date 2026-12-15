/* Sample data for the back office. Not real people or meetings. */

export type MockStatus = "เสร็จแล้ว" | "กำลังทำ" | "มีปัญหา" | "ยกเลิก";

export interface MockMeeting {
  id: string;
  title: string;
  date: string; // ISO
  minutes: number;
  speakers: number;
  owner: string;
  dept: string;
  status: MockStatus;
  summary: boolean;
}

export const DEPTS = ["ฝ่ายพัฒนาวิชาชีพ", "ฝ่ายทะเบียน", "ฝ่ายเทคโนโลยี", "สำนักผู้บริหาร", "ฝ่ายกฎหมาย"];

export const mockMeetings: MockMeeting[] = [
  { id: "M-1048", title: "ประชุมคณะทำงานหลักสูตร CPD ปี 2570", date: "2026-12-11T09:30", minutes: 72, speakers: 5, owner: "สมชาย ก.", dept: "ฝ่ายพัฒนาวิชาชีพ", status: "เสร็จแล้ว", summary: true },
  { id: "M-1047", title: "ประชุมทีมพัฒนาระบบสมาชิก", date: "2026-12-11T08:45", minutes: 48, speakers: 4, owner: "พิชยุตม์ ช.", dept: "ฝ่ายเทคโนโลยี", status: "กำลังทำ", summary: false },
  { id: "M-1046", title: "ประชุมคณะกรรมการบริหาร ครั้งที่ 12/2569", date: "2026-12-09T13:00", minutes: 194, speakers: 9, owner: "สมหญิง ข.", dept: "สำนักผู้บริหาร", status: "เสร็จแล้ว", summary: true },
  { id: "M-1045", title: "อบรมผู้สอบบัญชีรับอนุญาต รุ่น 3", date: "2026-12-08T09:00", minutes: 126, speakers: 2, owner: "สมศักดิ์ ค.", dept: "ฝ่ายพัฒนาวิชาชีพ", status: "ยกเลิก", summary: false },
  { id: "M-1044", title: "ทบทวนระเบียบการขึ้นทะเบียน", date: "2026-12-07T10:00", minutes: 55, speakers: 6, owner: "อรอุมา ง.", dept: "ฝ่ายทะเบียน", status: "เสร็จแล้ว", summary: true },
  { id: "M-1043", title: "ประชุมร่วมสำนักงานกฎหมาย", date: "2026-12-05T14:00", minutes: 63, speakers: 3, owner: "ธนพล จ.", dept: "ฝ่ายกฎหมาย", status: "มีปัญหา", summary: false },
  { id: "M-1042", title: "วางแผนงบประมาณไตรมาส 1", date: "2026-12-04T09:30", minutes: 88, speakers: 7, owner: "สมหญิง ข.", dept: "สำนักผู้บริหาร", status: "เสร็จแล้ว", summary: true },
  { id: "M-1041", title: "สัมมนามาตรฐานรายงานทางการเงินใหม่", date: "2026-12-03T13:30", minutes: 141, speakers: 4, owner: "สมชาย ก.", dept: "ฝ่ายพัฒนาวิชาชีพ", status: "เสร็จแล้ว", summary: false },
  { id: "M-1040", title: "ประชุมย่อยทีมดูแลเว็บไซต์", date: "2026-12-02T15:00", minutes: 31, speakers: 3, owner: "พิชยุตม์ ช.", dept: "ฝ่ายเทคโนโลยี", status: "เสร็จแล้ว", summary: true },
  { id: "M-1039", title: "ตรวจรับงานระบบชำระค่าสมาชิก", date: "2026-12-01T10:30", minutes: 46, speakers: 5, owner: "ธนพล จ.", dept: "ฝ่ายเทคโนโลยี", status: "เสร็จแล้ว", summary: true },
  { id: "M-1038", title: "ประชุมคณะอนุกรรมการจรรยาบรรณ", date: "2026-11-28T09:00", minutes: 102, speakers: 8, owner: "อรอุมา ง.", dept: "ฝ่ายกฎหมาย", status: "เสร็จแล้ว", summary: true },
  { id: "M-1037", title: "ประชุมเตรียมงานวันนักบัญชี", date: "2026-11-27T14:00", minutes: 58, speakers: 6, owner: "สมศักดิ์ ค.", dept: "สำนักผู้บริหาร", status: "เสร็จแล้ว", summary: false },
];

export const weekly = [
  { week: "3 พ.ย.", meetings: 9, hours: 11.5 },
  { week: "10 พ.ย.", meetings: 12, hours: 14.0 },
  { week: "17 พ.ย.", meetings: 10, hours: 12.2 },
  { week: "24 พ.ย.", meetings: 14, hours: 17.8 },
  { week: "1 ธ.ค.", meetings: 13, hours: 16.4 },
  { week: "8 ธ.ค.", meetings: 11, hours: 15.9 },
];

export interface Template {
  id: string;
  name: string;
  note: string;
  tone: "ทางการ" | "กันเอง";
  sections: string[];
  isDefault?: boolean;
}

export const mockTemplates: Template[] = [
  { id: "t1", name: "ประชุมทั่วไป", note: "ใช้ได้กับประชุมส่วนใหญ่", tone: "ทางการ", isDefault: true, sections: ["ภาพรวม (2-4 ประโยค)", "ประเด็นที่คุย", "มติและข้อตกลง", "งานที่ต้องทำ (งาน · ผู้รับผิดชอบ · กำหนดส่ง)", "คำถามที่ยังค้าง"] },
  { id: "t2", name: "รายงานการประชุมกรรมการ", note: "รูปแบบรายงานทางการ", tone: "ทางการ", sections: ["ผู้มาประชุม / ผู้ไม่มาประชุม", "วาระที่ 1 เรื่องที่ประธานแจ้ง", "วาระที่ 2 รับรองรายงานการประชุม", "วาระที่ 3 เรื่องเพื่อพิจารณา", "วาระที่ 4 เรื่องอื่นๆ", "มติที่ประชุม"] },
  { id: "t3", name: "อบรม / สัมมนา", note: "สรุปเนื้อหาให้ผู้ไม่ได้เข้าร่วม", tone: "ทางการ", sections: ["หัวข้อและวิทยากร", "ประเด็นสำคัญ", "ตัวอย่างที่ยกมา", "คำถามจากผู้ฟังและคำตอบ"] },
  { id: "t4", name: "สั้น 5 บรรทัด", note: "ส่งต่อทางไลน์", tone: "กันเอง", sections: ["สรุป 5 บรรทัด", "สิ่งที่ต้องทำต่อ"] },
];

export interface Term {
  word: string;
  wrong: string;
  group: "คำย่อ" | "ชื่อคน" | "ชื่อหน่วยงาน" | "ศัพท์บัญชี";
  used: number;
}

export const mockTerms: Term[] = [
  { word: "CPD", wrong: "CBD, ซีพีดี", group: "คำย่อ", used: 182 },
  { word: "สภาวิชาชีพบัญชี", wrong: "สภาวิชาชีพบัญชีย์", group: "ชื่อหน่วยงาน", used: 141 },
  { word: "TFRS", wrong: "ทีเอฟอาร์เอส", group: "คำย่อ", used: 77 },
  { word: "ผู้สอบบัญชีรับอนุญาต", wrong: "ผู้สอบบัญชีรับอนุมัติ", group: "ศัพท์บัญชี", used: 64 },
  { word: "งบการเงินรวม", wrong: "งบการเงินร่วม", group: "ศัพท์บัญชี", used: 52 },
  { word: "คุณสมชาย", wrong: "คุณสมชัย", group: "ชื่อคน", used: 38 },
  { word: "TAS", wrong: "แทส", group: "คำย่อ", used: 29 },
  { word: "กลต.", wrong: "กอลอตอ", group: "ชื่อหน่วยงาน", used: 21 },
];

export interface MockUser {
  name: string;
  email: string;
  dept: string;
  role: "ผู้ดูแลระบบ" | "ผู้ใช้งาน" | "ผู้ดูอย่างเดียว";
  meetings: number;
  last: string;
}

export const mockUsers: MockUser[] = [
  { name: "พิชยุตม์ ช.", email: "phichayut@example.com", dept: "ฝ่ายเทคโนโลยี", role: "ผู้ดูแลระบบ", meetings: 14, last: "วันนี้ 10:12" },
  { name: "สมชาย ก.", email: "somchai@example.com", dept: "ฝ่ายพัฒนาวิชาชีพ", role: "ผู้ใช้งาน", meetings: 22, last: "วันนี้ 09:40" },
  { name: "สมหญิง ข.", email: "somying@example.com", dept: "สำนักผู้บริหาร", role: "ผู้ใช้งาน", meetings: 31, last: "เมื่อวาน" },
  { name: "สมศักดิ์ ค.", email: "somsak@example.com", dept: "สำนักผู้บริหาร", role: "ผู้ใช้งาน", meetings: 9, last: "3 วันก่อน" },
  { name: "อรอุมา ง.", email: "onuma@example.com", dept: "ฝ่ายทะเบียน", role: "ผู้ดูอย่างเดียว", meetings: 0, last: "1 สัปดาห์ก่อน" },
  { name: "ธนพล จ.", email: "thanaphon@example.com", dept: "ฝ่ายกฎหมาย", role: "ผู้ใช้งาน", meetings: 6, last: "2 วันก่อน" },
];

export const fmtMin = (m: number) => (m >= 60 ? `${Math.floor(m / 60)} ชม. ${m % 60} นาที` : `${m} นาที`);
export const fmtDay = (iso: string) =>
  new Date(iso).toLocaleDateString("th-TH", { day: "numeric", month: "short", year: "2-digit" });

export const statusClass: Record<MockStatus, string> = {
  "เสร็จแล้ว": "bg-emerald-500/10 text-emerald-700",
  "กำลังทำ": "bg-brand/15 text-orange-700",
  "มีปัญหา": "bg-red-500/10 text-red-700",
  "ยกเลิก": "bg-muted text-muted-foreground",
};
