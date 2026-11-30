import { dicts, type Lang } from "./i18n";

const STEAM_URL = "https://store.steampowered.com/app/784150";

function initialLang(): Lang {
  try {
    const saved = localStorage.getItem("lang");
    if (saved === "ru" || saved === "en") return saved;
  } catch {
    // localStorage недоступен — берём язык браузера
  }
  return /^(ru|uk|be)/.test(navigator.language || "") ? "ru" : "en";
}

let lang: Lang = initialLang();

function render(): void {
  const t = dicts[lang];
  document.documentElement.lang = lang;
  document.title = t.title;
  document.getElementById("title")!.textContent = t.title;
  document.getElementById("lang")!.textContent = lang === "ru" ? "EN" : "RU";

  const footer = document.getElementById("footer")!;
  footer.replaceChildren();
  const p1 = document.createElement("p");
  p1.append(`${t.footer} `);
  const a = document.createElement("a");
  a.href = STEAM_URL;
  a.target = "_blank";
  a.rel = "noopener";
  a.textContent = t.steam;
  p1.append(a);
  const p2 = document.createElement("p");
  p2.textContent = t.takedown;
  footer.append(p1, p2);
}

document.getElementById("lang")!.addEventListener("click", () => {
  lang = lang === "ru" ? "en" : "ru";
  try {
    localStorage.setItem("lang", lang);
  } catch {
    // не критично
  }
  render();
});

render();
