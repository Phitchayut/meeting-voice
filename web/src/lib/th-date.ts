const MONTHS_SHORT = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
const MONTHS_LONG = [
  "มกราคม", "กุมภาพันธ์", "มีนาคม", "เมษายน", "พฤษภาคม", "มิถุนายน",
  "กรกฎาคม", "สิงหาคม", "กันยายน", "ตุลาคม", "พฤศจิกายน", "ธันวาคม",
];

/** ปี พ.ศ. จากวันที่ (ค.ศ. + 543) */
export const buddhistYear = (d: Date) => d.getFullYear() + 543;

/** 12 พ.ย. 2569 */
export const formatThaiDate = (d: Date) => `${d.getDate()} ${MONTHS_SHORT[d.getMonth()]} ${buddhistYear(d)}`;

/** พฤศจิกายน 2569 (หัวปฏิทิน) */
export const formatThaiMonth = (d: Date) => `${MONTHS_LONG[d.getMonth()]} ${buddhistYear(d)}`;

export const isSameDay = (a: Date, b: Date) =>
  a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();

export const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
