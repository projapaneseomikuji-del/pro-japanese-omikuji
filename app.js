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

  function playTempleBell() {
    try {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (!AudioContext) return;
      const audio = new AudioContext();
      const now = audio.currentTime;
      [660, 990, 1320].forEach((frequency, index) => {
        const oscillator = audio.createOscillator();
        const gain = audio.createGain();
        oscillator.type = "sine";
        oscillator.frequency.setValueAtTime(frequency, now);
        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.exponentialRampToValueAtTime(index === 0 ? 0.075 : 0.025, now + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 1.7 - index * 0.18);
        oscillator.connect(gain); gain.connect(audio.destination);
        oscillator.start(now); oscillator.stop(now + 1.8);
      });
      window.setTimeout(() => audio.close().catch(() => {}), 2200);
    } catch (_) {}
  }


  // Тихая фоновая мелодия: синтезированные тембры сякухати и кото.
  let musicContext = null;
  let musicTimer = null;
  let musicEnabled = true;
  let musicStep = 0;
  const musicNotes = [523.25, 587.33, 698.46, 783.99, 698.46, 587.33, 523.25, 392.00,
    440.00, 523.25, 587.33, 698.46, 587.33, 523.25, 440.00, 392.00];
  let musicButton;

  function playSoftNote(frequency, startAt, duration, kind) {
    if (!musicContext || musicContext.state !== "running") return;
    const osc = musicContext.createOscillator();
    const gain = musicContext.createGain();
    const filter = musicContext.createBiquadFilter();
    osc.type = kind === "koto" ? "triangle" : "sine";
    osc.frequency.setValueAtTime(frequency, startAt);
    if (kind === "flute") {
      osc.frequency.setValueAtTime(frequency * 0.985, startAt + 0.18);
      filter.type = "lowpass"; filter.frequency.value = 1500;
      gain.gain.setValueAtTime(0.0001, startAt);
      gain.gain.linearRampToValueAtTime(0.012, startAt + 0.22);
      gain.gain.setTargetAtTime(0.0001, startAt + duration * 0.45, duration * 0.5);
    } else {
      filter.type = "lowpass"; filter.frequency.value = 2600;
      gain.gain.setValueAtTime(0.0001, startAt);
      gain.gain.linearRampToValueAtTime(0.018, startAt + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, startAt + duration);
    }
    osc.connect(filter); filter.connect(gain); gain.connect(musicContext.destination);
    osc.start(startAt); osc.stop(startAt + duration + 0.08);
  }

  function scheduleMusicPhrase() {
    if (!musicContext || !musicEnabled || musicContext.state !== "running") return;
    const start = musicContext.currentTime + 0.08;
    const phraseLength = 16;
    for (let i = 0; i < phraseLength; i++) {
      const t = start + i * 1.65;
      const note = musicNotes[(musicStep + i) % musicNotes.length];
      playSoftNote(note, t, 2.35, "flute");
      if (i % 2 === 0) playSoftNote(note * 0.5, t + 0.38, 1.25, "koto");
    }
    musicStep = (musicStep + phraseLength) % musicNotes.length;
  }

  async function startBackgroundMusic() {
    if (!musicEnabled) return;
    try {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (!AudioContext) return;
      if (!musicContext) musicContext = new AudioContext();
      await musicContext.resume();
      if (musicTimer) return;
      scheduleMusicPhrase();
      musicTimer = window.setInterval(scheduleMusicPhrase, 16 * 1650);
      if (musicButton) {
        musicButton.textContent = "♫ Музыка включена";
        musicButton.setAttribute("aria-pressed", "true");
      }
    } catch (_) {}
  }

  function stopBackgroundMusic() {
    musicEnabled = false;
    if (musicTimer) window.clearInterval(musicTimer);
    musicTimer = null;
    if (musicContext && musicContext.state === "running") musicContext.suspend().catch(() => {});
    if (musicButton) {
      musicButton.textContent = "♫ Включить музыку";
      musicButton.setAttribute("aria-pressed", "false");
    }
  }

  function toggleBackgroundMusic() {
    if (musicEnabled) stopBackgroundMusic();
    else { musicEnabled = true; startBackgroundMusic(); }
  }

  musicButton = document.createElement("button");
  musicButton.type = "button";
  musicButton.className = "music-toggle";
  musicButton.textContent = "♫ Включить музыку";
  musicButton.setAttribute("aria-pressed", "false");
  musicButton.addEventListener("click", toggleBackgroundMusic);
  note.insertAdjacentElement("afterend", musicButton);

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

    let shareButton = document.getElementById("shareFortune");
    if (!shareButton) {
      shareButton = document.createElement("button");
      shareButton.id = "shareFortune";
      shareButton.className = "share-button";
      shareButton.type = "button";
      shareButton.textContent = "↗  Поделиться предсказанием";
      shareButton.addEventListener("click", async () => {
        if (shareButton.disabled) return;
        shareButton.disabled = true;
        shareButton.textContent = "Готовим карточку…";
        try {
          const blob = await createShareCard(fortune);
          const file = new File([blob], "pro-japanese-omikuji.png", { type: "image/png" });
          if (navigator.canShare?.({ files: [file] }) && navigator.share) {
            await navigator.share({
              files: [file],
              title: "Моё омикудзи · PRO японский",
              text: "Моё японское предсказание на удачу 🎋"
            });
          } else {
            const url = URL.createObjectURL(blob);
            const link = document.createElement("a");
            link.href = url;
            link.download = "pro-japanese-omikuji.png";
            document.body.appendChild(link);
            link.click();
            link.remove();
            URL.revokeObjectURL(url);
            shareButton.textContent = "Карточка сохранена";
          }
        } catch (error) {
          if (error.name !== "AbortError") {
            note.textContent = "Не удалось создать карточку. Попробуйте ещё раз.";
          }
        } finally {
          shareButton.disabled = false;
          if (shareButton.textContent !== "Карточка сохранена") {
            shareButton.textContent = "↗  Поделиться предсказанием";
          }
        }
      });
    }
    result.append(shareButton);

    let ritualActions = document.getElementById("fortuneRitualActions");
    if (!ritualActions) {
      ritualActions = document.createElement("div");
      ritualActions.id = "fortuneRitualActions";
      ritualActions.className = "ritual-actions";
      const prompt = document.createElement("p");
      prompt.className = "ritual-prompt";
      prompt.textContent = "Что сделать с предсказанием?";
      const choices = document.createElement("div");
      choices.className = "ritual-choices";
      const keep = document.createElement("button");
      keep.type = "button"; keep.className = "ritual-choice"; keep.textContent = "Оставить себе";
      const tie = document.createElement("button");
      tie.type = "button"; tie.className = "ritual-choice ritual-choice-secondary"; tie.textContent = "Привязать";
      const explanation = document.createElement("details");
      explanation.className = "ritual-help";
      const summary = document.createElement("summary"); summary.textContent = "Зачем привязывать?";
      const helpText = document.createElement("p");
      helpText.textContent = "В японских святилищах омикудзи часто привязывают к специальным стойкам или ветвям. Так символически оставляют неудачное предсказание позади и обращаются за поддержкой к божеству. Это не обязательное правило: хорошее предсказание вполне можно забрать с собой.";
      explanation.append(summary, helpText);
      const status = document.createElement("p"); status.className = "ritual-status"; status.setAttribute("aria-live", "polite");
      keep.addEventListener("click", () => { status.textContent = "Предсказание остаётся с вами. Пусть оно принесёт удачу!"; keep.classList.add("is-selected"); tie.classList.remove("is-selected"); });
      tie.addEventListener("click", () => { status.textContent = "Пусть всё плохое останется позади, а впереди будет больше удачи."; tie.classList.add("is-selected"); keep.classList.remove("is-selected"); });
      choices.append(keep, tie);
      ritualActions.append(prompt, choices, explanation, status);
    }
    result.append(ritualActions);
    result.hidden = false;
    result.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  async function createShareCard(fortune) {
    if (document.fonts?.ready) await document.fonts.ready;
    const canvas = document.createElement("canvas");
    canvas.width = 1080;
    canvas.height = 1350;
    const ctx = canvas.getContext("2d");
    const paper = ctx.createLinearGradient(0, 0, 1080, 1350);
    paper.addColorStop(0, "#fbf1e3");
    paper.addColorStop(1, "#ead5b9");
    ctx.fillStyle = paper;
    ctx.fillRect(0, 0, 1080, 1350);

    ctx.strokeStyle = "#b98a4d";
    ctx.lineWidth = 3;
    ctx.strokeRect(42, 42, 996, 1266);
    ctx.strokeStyle = "#d0ad7c";
    ctx.lineWidth = 1;
    ctx.strokeRect(58, 58, 964, 1234);

    ctx.textAlign = "center";
    ctx.fillStyle = "#6f432b";
    ctx.font = "500 30px Arial";
    ctx.fillText("PRO  ЯПОНСКИЙ", 540, 130);
    ctx.fillStyle = "#a92218";
    ctx.font = '52px "Noto Serif JP", serif';
    ctx.fillText("御神籤 · おみくじ", 540, 230);

    ctx.fillStyle = "#a92218";
    ctx.font = 'bold 178px "Noto Serif JP", serif';
    ctx.fillText(fortune.grade, 540, 485);

    ctx.fillStyle = "#452315";
    ctx.font = '600 58px "Cormorant Garamond", Georgia, serif';
    ctx.fillText(fortune.title, 540, 585);

    ctx.strokeStyle = "#c8a77a";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(190, 660);
    ctx.lineTo(890, 660);
    ctx.stroke();

    ctx.fillStyle = "#452315";
    ctx.font = '42px "Noto Serif JP", serif';
    drawWrappedText(ctx, fortune.ja, 540, 760, 760, 68, 3);

    ctx.fillStyle = "#624532";
    ctx.font = '40px "Cormorant Garamond", Georgia, serif';
    drawWrappedText(ctx, fortune.ru, 540, 970, 760, 64, 4);

    ctx.fillStyle = "#a92218";
    ctx.font = '42px "Noto Serif JP", serif';
    ctx.fillText("⛩", 540, 1175);
    ctx.fillStyle = "#946d42";
    ctx.font = "italic 28px Georgia, serif";
    ctx.fillText("良い一年になりますように", 540, 1230);

    return new Promise((resolve, reject) => {
      canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error("Canvas export failed")), "image/png");
    });
  }

  function drawWrappedText(ctx, text, centerX, startY, maxWidth, lineHeight, maxLines) {
    const chars = Array.from(String(text || ""));
    const lines = [];
    let line = "";
    for (const char of chars) {
      const candidate = line + char;
      if (ctx.measureText(candidate).width > maxWidth && line) {
        lines.push(line);
        line = char;
      } else {
        line = candidate;
      }
    }
    if (line) lines.push(line);
    const visible = lines.slice(0, maxLines);
    visible.forEach((item, index) => ctx.fillText(item, centerX, startY + index * lineHeight, maxWidth));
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
        playTempleBell();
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
    }, 2200);
  });

  if (!isTelegram && savedIndex !== null) {
    note.textContent = "У вас уже есть сохранённое предсказание";
    button.querySelector("span:nth-child(2)").textContent = "Открыть моё омикудзи";
  }
})();
