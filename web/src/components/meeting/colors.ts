/* Flat colors for speakers (no gradients). Index = order the speaker first appears. */
export const SPEAKER_COLORS = [
  { bg: "bg-blue-600", soft: "bg-blue-600/10", text: "text-blue-700" },
  { bg: "bg-orange-500", soft: "bg-orange-500/10", text: "text-orange-700" },
  { bg: "bg-teal-600", soft: "bg-teal-600/10", text: "text-teal-700" },
  { bg: "bg-violet-600", soft: "bg-violet-600/10", text: "text-violet-700" },
  { bg: "bg-rose-600", soft: "bg-rose-600/10", text: "text-rose-700" },
  { bg: "bg-amber-600", soft: "bg-amber-600/10", text: "text-amber-700" },
  { bg: "bg-emerald-600", soft: "bg-emerald-600/10", text: "text-emerald-700" },
  { bg: "bg-slate-600", soft: "bg-slate-600/10", text: "text-slate-700" },
];

export const colorAt = (i: number) => SPEAKER_COLORS[((i % SPEAKER_COLORS.length) + SPEAKER_COLORS.length) % SPEAKER_COLORS.length];

/** Two letters for an avatar: "คุณสมชาย" -> "สม", "ผู้พูด 3" -> "3" */
export const initials = (name: string) => {
  const n = name.replace(/^(คุณ|นาย|นาง|นางสาว|ดร\.)\s*/, "").trim();
  const num = /(\d+)$/.exec(n);
  if (n.startsWith("ผู้พูด") && num) return num[1];
  return n.slice(0, 2) || "?";
};
