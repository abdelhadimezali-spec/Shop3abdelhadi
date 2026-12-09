const express = require("express");
const path = require("path");
const fs = require("fs");

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());
app.use(express.urlencoded({ extended: true }));

app.use((req, res, next) => {
  res.header("Access-Control-Allow-Origin", "*");
  res.header("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.header("Access-Control-Allow-Headers", "Content-Type, Authorization");
  if (req.method === "OPTIONS") {
    return res.sendStatus(200);
  }
  next();
});

app.use(express.static(__dirname));

const PACKS = {
  100: 240,
  200: 480,
  500: 1200,
  1000: 2400
};

const otpStore = new Map();

async function sendSmsViaTwilio(to, body) {
  const { TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_PHONE_NUMBER } = process.env;

  if (!TWILIO_ACCOUNT_SID || !TWILIO_AUTH_TOKEN || !TWILIO_PHONE_NUMBER) {
    return { sent: false, reason: "twilio_env_missing" };
  }

  const twilio = require("twilio");
  const client = twilio(TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN);

  await client.messages.create({
    from: TWILIO_PHONE_NUMBER,
    to,
    body
  });

  return { sent: true };
}

// التحقق من معرف اللاعب (يطابق checkIdBtn في index.html)
app.post("/api/check-id", (req, res) => {
  const playerId = req.body && req.body.playerId ? String(req.body.playerId).trim() : "";

  if (!playerId) {
    return res.status(400).json({
      message: "يرجى إدخال معرف اللاعب أولاً."
    });
  }

  if (!/^\d{5,15}$/.test(playerId)) {
    return res.status(400).json({
      message: "معرف اللاعب غير صالح، يجب أن يتكون من أرقام."
    });
  }

  const nickname = `Player_${playerId}`;
  return res.json({
    ok: true,
    playerId,
    nickname,
    playerName: nickname
  });
});

// إرسال رمز التحقق OTP (يطابق sendOtpBtn في index.html)
app.post("/api/send-otp", async (req, res) => {
  try {
    const phone = req.body && req.body.phone ? String(req.body.phone).trim() : "";
    const playerId = req.body && req.body.playerId ? String(req.body.playerId).trim() : "";
    const requestedDiamonds = Number(req.body && req.body.diamonds) || 100;
    const diamonds = PACKS[requestedDiamonds] ? requestedDiamonds : 100;
    const price = PACKS[diamonds];
    const nickname =
      req.body && req.body.nickname
        ? String(req.body.nickname).trim()
        : `Player_${playerId}`;

    if (!playerId) {
      return res.status(400).json({ message: "يرجى إدخال معرف اللاعب أولاً." });
    }
    if (!phone) {
      return res.status(400).json({ message: "يرجى إدخال رقم الهاتف بصيغة دولية مثل +213..." });
    }

    const code = String(Math.floor(100000 + Math.random() * 900000));
    otpStore.set(phone, {
      code,
      playerId,
      nickname,
      diamonds,
      price,
      expiresAt: Date.now() + 5 * 60 * 1000
    });

    const smsResult = await sendSmsViaTwilio(
      phone,
      `Abdelhadi Shop: رمز التحقق OTP الخاص بك هو ${code} لشحن ${diamonds} جوهرة (${price} دج) للمعرف ${playerId}.`
    );

    if (smsResult.sent) {
      return res.json({
        ok: true,
        message: "تم إرسال رمز التحقق بنجاح، تفقد رسائل SMS."
      });
    }

    return res.json({
      ok: true,
      message: `تم إنشاء رمز التحقق بنجاح (وضع التجربة - أضف متغيرات Twilio لإرسال SMS حقيقي): ${code}`
    });
  } catch (err) {
    return res.status(500).json({
      message: err.message || "فشل إرسال رمز OTP."
    });
  }
});

// التحقق من رمز OTP وتنفيذ الشحن (يطابق verifyOtpBtn و receiptBox في index.html)
app.post("/api/verify-otp", (req, res) => {
  const phone = req.body && req.body.phone ? String(req.body.phone).trim() : "";
  const code = req.body && req.body.code ? String(req.body.code).trim() : "";
  const playerId = req.body && req.body.playerId ? String(req.body.playerId).trim() : "";
  const requestedDiamonds = Number(req.body && req.body.diamonds);

  if (!code) {
    return res.status(400).json({ message: "يرجى إدخال رمز OTP." });
  }

  const record = otpStore.get(phone);
  if (!record || record.code !== code) {
    return res.status(400).json({ message: "رمز OTP غير صحيح أو منتهي الصلاحية." });
  }

  if (Date.now() > record.expiresAt) {
    otpStore.delete(phone);
    return res.status(400).json({ message: "رمز OTP غير صحيح أو منتهي الصلاحية." });
  }

  otpStore.delete(phone);

  const finalDiamonds = PACKS[requestedDiamonds] ? requestedDiamonds : record.diamonds || 100;
  const finalPrice = PACKS[finalDiamonds];
  const targetPlayerId = playerId || record.playerId;
  const targetNickname =
    req.body && req.body.nickname
      ? String(req.body.nickname).trim()
      : record.nickname || `Player_${targetPlayerId}`;

  return res.json({
    ok: true,
    message: `تم تأكيد الرمز بنجاح! طلب شحن ${finalDiamonds} جوهرة (${finalPrice} دج) قيد التنفيذ للمعرف ${targetPlayerId}.`,
    order: {
      playerId: targetPlayerId,
      nickname: targetNickname,
      diamonds: finalDiamonds,
      price: finalPrice,
      phone
    }
  });
});

// عرض index.html عند فتح الرابط الرئيسي
app.get("/", (req, res) => {
  const indexPath = path.join(__dirname, "index.html");
  if (fs.existsSync(indexPath)) {
    return res.sendFile(indexPath);
  }
  return res.status(404).send("index.html not found");
});

app.get("*", (req, res) => {
  const indexPath = path.join(__dirname, "index.html");
  if (fs.existsSync(indexPath)) {
    return res.sendFile(indexPath);
  }
  return res.status(404).send("Not Found");
});

app.listen(PORT, "0.0.0.0", () => {
  console.log(`Abdelhadi Shop server running on port ${PORT}`);
});
