const express = require("express");
const app = express();
app.use(express.json());

app.use((req, res, next) => {
  res.header("Access-Control-Allow-Origin", "*");
  res.header("Access-Control-Allow-Headers", "Content-Type");
  res.header("Access-Control-Allow-Methods", "POST, OPTIONS");
  if (req.method === "OPTIONS") return res.sendStatus(200);
  next();
});

const otpStore = new Map();

app.post("/api/verify-id", async (req, res) => {
  const uid = String(req.body?.uid || "").trim();
  if (!/^\d{6,14}$/.test(uid)) {
    return res.json({ valid: false, message: "هذا الآيدي خاطئ." });
  }
  return res.json({
    valid: false,
    message: "يلزم ربط خدمة الاستعلام بالآيدي داخل الخادم لإرجاع اسم الحساب الحقيقي."
  });
});

app.post("/api/send-sms-code", async (req, res) => {
  const phone = String(req.body?.phone || "").trim();
  if (!/^0\d{9}$/.test(phone)) {
    return res.json({ sent: false, message: "رقم الهاتف غير صحيح." });
  }
  const code = String(Math.floor(100000 + Math.random() * 900000));
  otpStore.set(phone, { code, expiresAt: Date.now() + 5 * 60 * 1000 });
  return res.json({
    sent: false,
    message: "تم توليد الرمز؛ يلزم ربط مزوّد SMS داخل الخادم لإرساله فعلياً إلى الهاتف."
  });
});

app.post("/api/verify-and-pay", async (req, res) => {
  const { phone, code } = req.body || {};
  const record = otpStore.get(String(phone || "").trim());
  if (!record || Date.now() > record.expiresAt || record.code !== String(code || "").trim()) {
    return res.json({ paid: false, message: "رمز التحقق غير صحيح أو منتهي الصلاحية." });
  }
  otpStore.delete(String(phone || "").trim());
  return res.json({
    paid: false,
    message: "تم التحقق من الرمز؛ يلزم ربط بوابة الدفع ومزوّد الشحن لإتمام العملية فعلياً."
  });
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log("Server running on port", PORT));
