// ছাত্রকে এক বিভাগ থেকে অন্য বিভাগে নেওয়া। ফি লেজার ও হিফজ সবক student id দিয়ে
// রাখা হয়, তাই সেগুলো নিজে থেকেই সাথে থাকে।
const db = require("./db");

async function transferStudent(fromSlug, id, toSlug, roll) {
  const classes = (await db.get("classlist")) || [];
  const from = classes.find((c) => c.slug === fromSlug);
  const to = classes.find((c) => c.slug === toSlug);
  if (!from || !to || from.slug === to.slug) return { ok: false, error: "বিভাগ সঠিক নয়" };

  const source = (await db.get(`students:${from.slug}`)) || [];
  const student = source.find((s) => s.id === id);
  if (!student) return { ok: false, error: "তালিবুল ইলম পাওয়া যায়নি" };

  const target = (await db.get(`students:${to.slug}`)) || [];
  const rolls = target.map((s) => parseInt(s.roll, 10) || 0);
  const newRoll = String(roll || "").trim() || String(Math.max(0, ...rolls) + 1);
  if (target.some((s) => String(s.roll) === newRoll)) return { ok: false, error: `রোল ${newRoll} আগে থেকেই আছে` };

  const moved = {
    ...student,
    roll: newRoll,
    departmentHistory: [...(student.departmentHistory || []), { from: from.name, to: to.name, oldRoll: student.roll || "", at: Date.now() }],
  };
  // আগে নতুন জায়গায় লেখা হয়, যাতে মাঝপথে ব্যর্থ হলেও ছাত্রের তথ্য না হারায়।
  await db.set(`students:${to.slug}`, [...target.filter((s) => s.id !== id), moved]);
  await db.set(`students:${from.slug}`, source.filter((s) => s.id !== id));
  return { ok: true, student: moved, from, to };
}

// ছাত্র এখন কোন বিভাগে আছে (পুরনো রশিদ যাচাইয়ের জন্য)।
async function locateStudent(id) {
  for (const cls of (await db.get("classlist")) || []) {
    const student = ((await db.get(`students:${cls.slug}`)) || []).find((s) => s.id === id);
    if (student) return { cls, student };
  }
  return null;
}

module.exports = { transferStudent, locateStudent };

// একটা পরীক্ষার তালিকা: বিভাগের বর্তমান ছাত্র + যারা নম্বর পাওয়ার পর অন্য বিভাগে গেছে।
// চলে যাওয়া ছাত্রের রোল পরীক্ষার সময়েরটাই দেখানো হয়।
async function examRoster(exam) {
  const current = (await db.get(`students:${exam.classSlug}`)) || [];
  const classes = (await db.get("classlist")) || [];
  const own = classes.find((c) => c.slug === exam.classSlug);
  if (!own) return current;
  const marked = exam.marksByStudent || {};
  const have = new Set(current.map((s) => s.id));
  const moved = [];
  for (const cls of classes) {
    if (cls.slug === own.slug) continue;
    for (const s of (await db.get(`students:${cls.slug}`)) || []) {
      const left = (s.departmentHistory || []).filter((h) => h.from === own.name).pop();
      if (left && marked[s.id] && !have.has(s.id)) moved.push({ ...s, roll: left.oldRoll });
    }
  }
  // চলে যাওয়া ছাত্র আগে থাকে, যাতে পুরনো রোল দিয়ে খুঁজলে তাকেই পাওয়া যায়।
  return [...moved, ...current];
}

module.exports.examRoster = examRoster;
