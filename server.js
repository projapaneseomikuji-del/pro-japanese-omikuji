const express = require("express");
const path = require("path");
const crypto = require("crypto");
const { Pool } = require("pg");

const app = express();
const PORT = process.env.PORT || 3000;
const root = __dirname;

app.use(express.json({ limit: "32kb" }));

const pool = process.env.DATABASE_URL
  ? new Pool({
      connectionString: process.env.DATABASE_URL,
      ssl: process.env.PGSSLMODE === "disable" ? false : { rejectUnauthorized: false }
    })
  : null;

function verifyTelegramInitData(initData) {
  const botToken = process.env.TELEGRAM_BOT_TOKEN;
  if (!botToken) throw new Error("Telegram bot token is not configured.");
  if (typeof initData !== "string" || !initData) throw new Error("Missing Telegram initData.");

  const params = new URLSearchParams(initData);
  const receivedHash = params.get("hash");
  if (!receivedHash) throw new Error("Missing Telegram hash.");

  const authDate = Number(params.get("auth_date"));
  const now = Math.floor(Date.now() / 1000);
  if (!Number.isFinite(authDate) || authDate > now + 60 || now - authDate > 86400) {
    throw new Error("Telegram authorization data has expired.");
  }

  const dataCheckString = [...params.entries()]
    .filter(([key]) => key !== "hash")
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, value]) => `${key}=${value}`)
    .join("\n");

  const secretKey = crypto.createHmac("sha256", "WebAppData").update(botToken).digest();
  const calculatedHash = crypto.createHmac("sha256", secretKey).update(dataCheckString).digest("hex");

  const a = Buffer.from(calculatedHash, "hex");
  const b = Buffer.from(receivedHash, "hex");
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    throw new Error("Telegram authorization could not be verified.");
  }

  let user;
  try { user = JSON.parse(params.get("user") || "{}"); }
  catch (_) { throw new Error("Invalid Telegram user data."); }
  if (!user.id) throw new Error("Telegram user ID is missing.");
  return String(user.id);
}

async function ensureDatabase() {
  if (!pool) throw new Error("DATABASE_URL is not configured.");
  await pool.query(`
    CREATE TABLE IF NOT EXISTS omikuji_users (
      telegram_user_id TEXT PRIMARY KEY,
      fortune_index INTEGER NOT NULL CHECK (fortune_index >= 0 AND fortune_index < 20),
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
}

app.post("/api/fortune", async (req, res) => {
  try {
    const telegramUserId = verifyTelegramInitData(req.body?.initData);
    await ensureDatabase();

    const candidateIndex = crypto.randomInt(0, 20);
    await pool.query(
      "INSERT INTO omikuji_users (telegram_user_id, fortune_index) VALUES ($1, $2) ON CONFLICT (telegram_user_id) DO NOTHING",
      [telegramUserId, candidateIndex]
    );
    const result = await pool.query(
      "SELECT fortune_index FROM omikuji_users WHERE telegram_user_id = $1",
      [telegramUserId]
    );
    res.json({ index: result.rows[0].fortune_index });
  } catch (error) {
    console.error("Fortune API error:", error.message);
    const status = /authorization|initData|Telegram user|hash|expired|Missing Telegram/i.test(error.message) ? 401 : 500;
    res.status(status).json({ error: status === 401 ? "Не удалось подтвердить пользователя Telegram. Закройте и снова откройте приложение." : "Не удалось сохранить предсказание. Попробуйте ещё раз." });
  }
});


const WEB_APP_URL = process.env.WEB_APP_URL || "https://pro-japanese-omikuji-production.up.railway.app";

app.post("/telegram/webhook", async (req, res) => {
  const expectedSecret = process.env.TELEGRAM_WEBHOOK_SECRET;
  if (!expectedSecret || req.get("X-Telegram-Bot-Api-Secret-Token") !== expectedSecret) {
    return res.sendStatus(401);
  }

  try {
    const message = req.body?.message;
    const text = message?.text || "";
    if (message?.chat?.id && /^\/(start|help)(?:\s|$)/i.test(text)) {
      const response = await fetch(`https://api.telegram.org/bot${process.env.TELEGRAM_BOT_TOKEN}/sendMessage`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          chat_id: message.chat.id,
          text: "Омикудзи PRO японский — откройте приложение, чтобы получить своё предсказание.",
          reply_markup: {
            keyboard: [[{
              text: "🎋 Вытянуть омикудзи",
              web_app: { url: WEB_APP_URL }
            }]],
            resize_keyboard: true,
            is_persistent: true,
            input_field_placeholder: "Откройте омикудзи"
          }
        })
      });
      if (!response.ok) throw new Error("Telegram sendMessage failed: " + response.status);
    }
    return res.sendStatus(200);
  } catch (error) {
    console.error("Telegram webhook error:", error.message);
    return res.sendStatus(500);
  }
});

app.get("/health", (_req, res) => res.json({ ok: true }));

app.use(express.static(root));
app.get("*", (_req, res) => res.sendFile(path.join(root, "index.html")));

app.listen(PORT, "0.0.0.0", () => {
  console.log(`PRO японский Mini App listening on port ${PORT}`);
});
