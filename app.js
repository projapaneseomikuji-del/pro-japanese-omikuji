(() => {
  const tg = window.Telegram?.WebApp;
  if (tg) {
    tg.ready();
    tg.expand();
    tg.setHeaderColor?.("#f4e5d0");
    tg.setBackgroundColor?.("#f4e5d0");
  }

  const button = document.getElementById("drawButton");
  const note = document.getElementById("note");
  const page = document.querySelector(".page");
  let busy = false;

  button.addEventListener("click", () => {
    if (busy) return;
    busy = true;
    page.classList.add("is-drawing");
    note.textContent = "Ваше омикудзи готовится…";
    if (tg?.HapticFeedback) tg.HapticFeedback.impactOccurred("light");

    window.setTimeout(() => {
      page.classList.remove("is-drawing");
      note.textContent = "Интерфейс готов. Следующий этап — подключение ваших предсказаний.";
      busy = false;
    }, 1100);
  });
})();