// ---------- অভিভাবক পোর্টাল — লগইন সহায়ক ----------
// লগইন = তালিবুল ইলমের রেজিস্ট্রেশন নম্বর + ভর্তির সময় দেওয়া পিতা/মাতার মোবাইল নম্বর।
// একই মোবাইল নম্বরে একাধিক সন্তান থাকলে একবার লগইনেই সবাইকে দেখা যায়।

const db = require("./db");

// ০১৭১২-৩৪৫৬৭৮ / +880 1712 345678 / বাংলা সংখ্যা — সব একই রূপে (শেষ ১০ ডিজিট)।
function normPhone(p) {
  const digits = db.bnToEnDigits(String(p || "")).replace(/\D/g, "");
  return digits.length >= 10 ? digits.slice(-10) : "";
}

function normCode(s) {
  return db.bnToEnDigits(String(s || "")).trim().toLowerCase();
}

// { ids: [studentId...], primaryId } অথবা null (কারণ আলাদা করে বলা হয় না)।
async function findForLogin(registration, phone) {
  const reg = normCode(registration);
  const ph = normPhone(phone);
  if (!reg || !ph) return null;

  const classes = (await db.get("classlist")) || [];
  const matches = [];
  for (const cls of classes) {
    const roster = (await db.get(`students:${cls.slug}`)) || [];
    for (const s of roster) {
      if (normPhone(s.fatherPhone) === ph || normPhone(s.motherPhone) === ph) {
        matches.push(s);
      }
    }
  }
  const primary = matches.find((s) => normCode(s.registration) === reg);
  if (!primary) return null;
  const ids = [primary.id, ...matches.filter((s) => s.id !== primary.id).map((s) => s.id)];
  return { ids, primaryId: primary.id };
}

// ---------- ব্রুট-ফোর্স সুরক্ষা ----------
// IP ধরে ব্লক করলে একই মোবাইল নেটওয়ার্কের (CGNAT) নির্দোষ অভিভাবকরাও আটকে যান,
// তাই এখানে রেজিস্ট্রেশন নম্বর ধরে গোনা হয়: ৫ বার ভুল হলে ১৫ মিনিট ওই নম্বরে লগইন বন্ধ।
const MAX_FAILS = 5;
const BLOCK_MS = 15 * 60 * 1000;
const fails = new Map(); // reg -> { count, blockedUntil }

function checkBlocked(registration) {
  const key = normCode(registration);
  const e = fails.get(key);
  if (!e || !e.blockedUntil) return { blocked: false };
  const remainingMs = e.blockedUntil - Date.now();
  if (remainingMs <= 0) {
    fails.delete(key);
    return { blocked: false };
  }
  return { blocked: true, remainingMs };
}

function recordFail(registration) {
  const key = normCode(registration);
  if (!key) return;
  if (fails.size > 5000) for (const [k, v] of fails) if (v.blockedUntil && v.blockedUntil <= Date.now()) fails.delete(k);
  const e = fails.get(key) || { count: 0, blockedUntil: null };
  e.count += 1;
  if (e.count >= MAX_FAILS) e.blockedUntil = Date.now() + BLOCK_MS;
  fails.set(key, e);
}

function clearFails(registration) {
  fails.delete(normCode(registration));
}

module.exports = { normPhone, findForLogin, checkBlocked, recordFail, clearFails };
