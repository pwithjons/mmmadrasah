// অনুপস্থিত ছাত্রের অভিভাবককে SMS। SMS_URL_TEMPLATE সেট না থাকলে কিছুই হয় না।
// টেমপ্লেটে {number} আর {message} থাকবে (আপনার SMS কোম্পানির GET API লিংক)।
const db = require("./db");

const TEMPLATE = process.env.SMS_URL_TEMPLATE;

// "০১৭১২-৩৪৫৬৭৮" বা "+880..." থেকে 8801XXXXXXXXX বানায়; ভুল নম্বর হলে null।
function normalizePhone(raw) {
  const d = db.bnToEnDigits(raw).replace(/\D/g, "").replace(/^(88)?0?/, "");
  return /^1[3-9]\d{8}$/.test(d) ? `880${d}` : null;
}

async function send(number, message) {
  const url = TEMPLATE.replace("{number}", number).replace("{message}", encodeURIComponent(message));
  const res = await fetch(url, { signal: AbortSignal.timeout(10000) });
  if (!res.ok) throw new Error(`SMS API ${res.status}`);
}

// শুধু আজকের হাজিরায় পাঠায়, আর এক ছাত্রকে দিনে একবার।
async function notifyAbsent(students, records, date) {
  if (!TEMPLATE || date !== new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Dhaka" })) return;
  const settings = (await db.get("settings")) || {};
  for (const s of students) {
    if (records[s.id] !== "absent") continue;
    const number = normalizePhone(s.fatherPhone) || normalizePhone(s.motherPhone);
    const key = `sms:absent:${date}:${s.id}`;
    if (!number || (await db.get(key))) continue;
    try {
      await send(number, `${s.name} আজ (${date}) মাদ্রাসায় অনুপস্থিত। ${settings.schoolName || ""}`.trim());
      await db.set(key, Date.now());
    } catch (e) {
      console.error("[sms] পাঠানো যায়নি:", e.message);
    }
  }
}

module.exports = { notifyAbsent, normalizePhone };
