(() => {
  const tg = window.Telegram?.WebApp;
  if (tg) {
    tg.ready();
    tg.expand();
    tg.setHeaderColor?.("#f4e5d0");
    tg.setBackgroundColor?.("#f4e5d0");
  }

  const data = window.OMIKUJI_DATA;
  const button = document.getElementById("drawButton");
  const note = document.getElementById("note");
  const page = document.querySelector(".page");
  let busy = false;

  const telegramUserId = tg?.initDataUnsafe?.user?.id;
  const isTelegram = Boolean(telegramUserId && tg?.initData);
  const storageKey = "proJapaneseOmikuji:" + (telegramUserId || "browser");
  let savedIndex = isTelegram ? null : readSavedIndex();

  function readSavedIndex() {
    try {
      const value = localStorage.getItem(storageKey);
      if (value === null) return null;
      const index = Number(value);
      return Number.isInteger(index) && index >= 0 && index < data.fortunes.length ? index : null;
    } catch (_) {
      return null;
    }
  }

  async function getOrCreateTelegramFortune() {
    const response = await fetch("/api/fortune", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ initData: tg.initData })
    });
    const result = await response.json();
    if (!response.ok || !Number.isInteger(result.index) || result.index < 0 || result.index >= data.fortunes.length) {
      throw new Error(result.error || "Не удалось получить предсказание.");
    }
    return result.index;
  }

  function showFortune(index) {
    const fortune = data.fortunes[index];
    const categories = data.categories[fortune.grade] || [];
    let result = document.getElementById("fortuneResult");

    if (!result) {
      result = document.createElement("section");
      result.id = "fortuneResult";
      result.className = "fortune-result";
      result.setAttribute("aria-live", "polite");
      page.insertBefore(result, document.querySelector(".footer"));
    }

    result.innerHTML = "";
    const top = document.createElement("div");
    top.className = "result-top";
    const eyebrow = document.createElement("p");
    eyebrow.className = "result-eyebrow";
    eyebrow.textContent = "御神籤 · おみくじ";
    const grade = document.createElement("div");
    grade.className = "result-grade";
    grade.textContent = fortune.grade;
    const title = document.createElement("h2");
    title.textContent = fortune.title;
    top.append(eyebrow, grade, title);

    const main = document.createElement("div");
    main.className = "result-main";
    const ja = document.createElement("p");
    ja.className = "fortune-ja";
    ja.lang = "ja";
    ja.textContent = fortune.ja;
    const ru = document.createElement("p");
    ru.className = "fortune-ru";
    ru.textContent = fortune.ru;
    main.append(ja, ru);

    const heading = document.createElement("h3");
    heading.className = "categories-heading";
    heading.textContent = "運勢 · Предсказания";
    const list = document.createElement("div");
    list.className = "category-list";

    categories.forEach(([kanji, label, japanese, russian]) => {
      const item = document.createElement("article");
      item.className = "category-item";
      const name = document.createElement("div");
      name.className = "category-name";
      const symbol = document.createElement("strong");
      symbol.textContent = kanji;
      const translation = document.createElement("span");
      translation.textContent = label;
      name.append(symbol, translation);
      const jp = document.createElement("p");
      jp.className = "category-ja";
      jp.lang = "ja";
      jp.textContent = japanese;
      const ruText = document.createElement("p");
      ruText.className = "category-ru";
      ruText.textContent = russian;
      item.append(name, jp, ruText);
      list.append(item);
    });

    const wish = document.createElement("p");
    wish.className = "closing-wish";
    wish.textContent = "良い一年になりますように · Пусть год будет благополучным";
    result.append(top, main, heading, list, wish);
    result.hidden = false;
    result.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  button.addEventListener("click", () => {
    if (busy) return;
    busy = true;
    button.disabled = true;
    page.classList.add("is-drawing");
    note.textContent = "Ваше омикудзи готовится…";
    if (tg?.HapticFeedback) tg.HapticFeedback.impactOccurred("light");

    window.setTimeout(async () => {
      page.classList.remove("is-drawing");
      try {
        if (savedIndex === null) {
          if (isTelegram) {
            savedIndex = await getOrCreateTelegramFortune();
          } else {
            savedIndex = Math.floor(Math.random() * data.fortunes.length);
            try { localStorage.setItem(storageKey, String(savedIndex)); } catch (_) {}
          }
        }
        showFortune(savedIndex);
        note.textContent = isTelegram
          ? "Ваше предсказание сохранено"
          : "Ваше предсказание сохранено на этом устройстве";
        button.querySelector("span:nth-child(2)").textContent = "Моё предсказание";
      } catch (error) {
        note.textContent = error.message || "Не удалось получить предсказание. Попробуйте ещё раз.";
      } finally {
        busy = false;
        button.disabled = false;
      }
    }, 1100);
  });

  if (!isTelegram && savedIndex !== null) {
    note.textContent = "У вас уже есть сохранённое предсказание";
    button.querySelector("span:nth-child(2)").textContent = "Открыть моё омикудзи";
  }
})();
