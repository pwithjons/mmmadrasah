// দিনে একবার অটো ব্যাকআপ। লোকাল ফাইল মোডে data/backups/-এ শেষ ৭টা থাকে।
// TELEGRAM_BACKUP=true হলে ফাইলটা TELEGRAM_CHAT_ID-তে পাঠানো হয়।
const fs = require("fs");
const path = require("path");
const db = require("./db");

const KEEP = 7;
let doneDate = null;
let retryAt = 0;
let running = null;

const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Dhaka" });

async function run() {
  const date = today();
  const local = !db.useUpstash && !db.usePostgres;
  const { TELEGRAM_BOT_TOKEN: token, TELEGRAM_CHAT_ID: chat, TELEGRAM_BACKUP } = process.env;
  const send = TELEGRAM_BACKUP === "true" && token && chat;
  if (!local && !send) return; // রাখার মতো কোনো জায়গা সেট করা নেই
  if ((await db.get("backup:lastDate")) === date) return;

  const dump = {};
  for (const key of await db.keys("")) {
    if (key.startsWith("session:") || key === "backup:lastDate") continue;
    dump[key] = await db.get(key);
  }
  const json = JSON.stringify(dump);
  const name = `backup-${date}.json`;

  if (local) {
    const dir = path.join(db.DATA_DIR, "backups");
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, name), json, "utf-8");
    const old = fs.readdirSync(dir).filter((f) => /^backup-[\d-]+\.json$/.test(f)).sort().slice(0, -KEEP);
    for (const f of old) fs.unlinkSync(path.join(dir, f));
  }
  if (send) {
    const form = new FormData();
    form.append("chat_id", chat);
    form.append("caption", `ডেটা ব্যাকআপ ${date}`);
    form.append("document", new Blob([json], { type: "application/json" }), name);
    const res = await fetch(`https://api.telegram.org/bot${token}/sendDocument`, {
      method: "POST",
      body: form,
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) throw new Error(`Telegram ${res.status}`);
  }
  await db.set("backup:lastDate", date);
}

// প্রতি রিকোয়েস্টে ডাকা যায়; দিনে একবারই আসল কাজ হয়। ব্যর্থ হলে ১ ঘণ্টা পর আবার।
async function runDaily() {
  if (doneDate === today() || Date.now() < retryAt) return;
  if (!running) {
    running = run()
      .then(() => { doneDate = today(); })
      .catch((e) => {
        retryAt = Date.now() + 3600 * 1000;
        console.error("[backup] ব্যর্থ:", e.message);
      })
      .finally(() => { running = null; });
  }
  await running;
}

module.exports = { runDaily };
