const express = require("express");
const cors = require("cors");
const twilio = require("twilio");

const app = express();
app.use(cors());
app.use(express.json());

// قراءة مفاتيح Twilio من متغيرات البيئة في Render
const accountSid = process.env.TWILIO_ACCOUNT_SID;
const authToken = process.env.TWILIO_AUTH_TOKEN;
const twilioPhone = process.env.TWILIO_PHONE_NUMBER;

const client = accountSid && authToken ? twilio(accountSid, authToken) : null;

// تخزين رموز التحقق مؤقتاً في الذاكرة
const otpStore = new Map();

// تحويل أرقام الهواتف الجزائرية للصيغة الدولية (+213)
function formatAlgerianPhone(rawPhone) {
  let clean = String(rawPhone || "").replace(/\s+/g, "").replace(/[^+\d]/g, "");
  if (clean.startsWith("0") && clean.length === 10) {
    return "+213" + clean.slice(1);
  }
  if (clean.startsWith("213") && !clean.startsWith("+")) {
    return "+" + clean;
  }
  return clean;
}

// فحص حالة السيرفر
app.get("/", (req, res) => {
  res.json({ status: "online", message: "Shop3abdelhadi API is running" });
});

// 1. التحقق من صيغة Player ID
app.post("/api/verify-id", (req, res) => {
  const playerId = String(req.body.playerId || req.body.uid || "").trim();

  if (!/^\d{8,12}$/.test(playerId)) {
    return res.status(400).json({
      success: false,
      message: "معرف اللاعب (Player ID) غير صحيح. يجب أن يتكون من 8 إلى 12 رقماً."
    });
  }

  return res.json({
    success: true,
    playerId,
    message: `تم التحقق من صيغة المعرف (${playerId}) بنجاح.`
  });
});

// 2. إرسال رمز التحقق عبر Twilio SMS
app.post("/api/send-sms-code", async (req, res) => {
  try {
    if (!client || !twilioPhone) {
      return res.status(500).json({
        success: false,
        message: "إعدادات Twilio غير مكتملة في السيرفر (أضف المتغيرات في Render)."
      });
    }

    const formattedPhone = formatAlgerianPhone(req.body.phone);
    if (!/^\+\d{10,15}$/.test(formattedPhone)) {
      return res.status(400).json({
        success: false,
        message: "رقم الهاتف غير صالح. مثال صحيح: 0550123456"
      });
    }

    const code = Math.floor(100000 + Math.random() * 900000).toString();
    const expiresAt = Date.now() + 5 * 60 * 1000;

    await client.messages.create({
      body: `رمز التحقق الخاص بمتجر Shop3abdelhadi هو: ${code}`,
      from: twilioPhone,
      to: formattedPhone
    });

    otpStore.set(formattedPhone, {
      code,
      expiresAt,
      playerId: req.body.playerId || "",
      pack: req.body.pack || ""
    });

    return res.json({
      success: true,
      message: `تم إرسال رمز التحقق عبر SMS إلى الرقم ${formattedPhone}`
    });
  } catch (error) {
    console.error("Twilio Error:", error.message);
    return res.status(500).json({
      success: false,
      message: `فشل إرسال الرسالة عبر Twilio: ${error.message}`
    });
  }
});

// 3. التحقق من الرمز وإتمام الطلب
app.post("/api/verify-and-pay", (req, res) => {
  const formattedPhone = formatAlgerianPhone(req.body.phone);
  const inputCode = String(req.body.code || req.body.otp || "").trim();

  const record = otpStore.get(formattedPhone);

  if (!record) {
    return res.status(400).json({
      success: false,
      message: "لا يوجد رمز تحقق نشط لهذا الرقم. أعد إرسال الرمز."
    });
  }

  if (Date.now() > record.expiresAt) {
    otpStore.delete(formattedPhone);
    return res.status(400).json({
      success: false,
      message: "انتهت صلاحية الرمز. يرجى طلب رمز جديد."
    });
  }

  if (record.code !== inputCode) {
    return res.status(400).json({
      success: false,
      message: "رمز التحقق غير صحيح."
    });
  }

  otpStore.delete(formattedPhone);

  return res.json({
    success: true,
    message: `تم تأكيد الرمز بنجاح! الطلب مسجل للآيدي (${req.body.playerId || record.playerId}) لباقة (${req.body.pack || record.pack} جوهرة).`
  });
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});
