import { request as api, refresh, token, clearToken } from "/api.js";
import * as E2E from "/crypto.js";

const $root = document.getElementById("root"), $modal = document.getElementById("modal"), $toast = document.getElementById("toast");
let me, keys, dialogs = [], current = null, messages = [], older = null, filter = "", view = "chats", tab = "privacy", side = null, socket, timers = [];
const dialogKeys = new Map();

// весь пользовательский текст попадает в DOM только как текст, без innerHTML
function h(tag, props = {}, ...children) {
  const el = Object.assign(document.createElement(tag), props);
  el.append(...children.flat().filter(c => c != null && c !== false));
  return el;
}
const btn = (text, onclick, className = "", type = "button") => h("button", { type, className, onclick: guard(onclick) }, text);
function toast(text) { $toast.textContent = text; setTimeout(() => ($toast.textContent = ""), 4000); }
function guard(fn) {
  return async e => { try { await fn?.(e); } catch (err) { toast(err.message); } };
}
const field = (label, props) => { const input = h("input", { required: true, ...props }); return [h("label", {}, label, input), input]; };
const time = s => new Date(/Z|\+\d\d:\d\d$/.test(s) ? s : s + "Z").toLocaleTimeString("ru", { hour: "2-digit", minute: "2-digit" });

/* ---------- значки ---------- */
const PATHS = {
  shield: "M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6zM9 12l2 2 4-4", lock: "M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 017 0v3",
  trash: "M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13", chat: "M4 5h16v12H9l-5 4z", plus: "M12 5v14M5 12h14", x: "M6 6l12 12M18 6L6 18",
  gear: "M12 9a3 3 0 100 6 3 3 0 000-6M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2",
  search: "M11 4a7 7 0 100 14 7 7 0 000-14M16 16l5 5", dots: "M12 5v.01M12 12v.01M12 19v.01", send: "M21 3L3 10l7 3 3 8zM10 13l5-5",
  copy: "M9 9h11v11H9zM5 15H4V4h11v1", clock: "M12 4a8 8 0 100 16 8 8 0 000-16M12 8v5l3 2", back: "M15 5l-7 7 7 7",
  eye: "M2 12s4-6 10-6 10 6 10 6-4 6-10 6-10-6-10-6M12 9a3 3 0 100 6 3 3 0 000-6", key: "M14 4a6 6 0 11-4.5 10L5 19H3v-3l6-6a6 6 0 015-6M16 8v.01",
  exit: "M10 4H4v16h6M9 12h11M16 8l4 4-4 4"
};
function icon(name) {
  const ns = "http://www.w3.org/2000/svg", svg = document.createElementNS(ns, "svg"), path = document.createElementNS(ns, "path");
  svg.setAttribute("viewBox", "0 0 24 24"); svg.setAttribute("class", "icon"); svg.setAttribute("aria-hidden", "true");
  path.setAttribute("d", PATHS[name]); svg.append(path);
  return svg;
}
function iconBtn(name, label, onclick, className = "ghost") {
  const b = btn("", onclick, "icon-btn " + className);
  b.append(icon(name)); b.title = b.ariaLabel = label;
  return b;
}
const brand = () => h("div", { className: "brand row" }, h("span", { className: "logo" }, icon("shield")), "Veil");

/* ---------- вход и регистрация ---------- */
function secret(label, props) {
  const [row, input] = field(label, { type: "password", ...props });
  const wrap = h("span", { className: "input-wrap" });
  input.replaceWith(wrap);
  wrap.append(input, iconBtn("eye", "Показать пароль", () => (input.type = input.type === "password" ? "text" : "password")));
  return [row, input];
}
function authScreen(register) {
  const [loginRow, login] = field("Логин", { pattern: "[A-Za-z0-9_.\\-]{3,32}", autocomplete: "username", placeholder: "my_login" });
  const [nameRow, name] = field("Имя пользователя", { pattern: "[A-Za-z0-9_]{3,32}", placeholder: "shadow_fox" });
  const [passRow, pass] = secret("Пароль", { minLength: register ? 10 : 1, maxLength: 128, autocomplete: register ? "new-password" : "current-password" });
  const [againRow, again] = secret("Повторите пароль", { autocomplete: "new-password" });
  const bars = h("div", { className: "bars" }, [0, 1, 2, 3].map(() => h("i")));
  const rules = [["Не менее 10 символов", v => v.length >= 10], ["Заглавные и строчные буквы", v => /\p{Ll}/u.test(v) && /\p{Lu}/u.test(v)],
    ["Хотя бы одна цифра", v => /\d/.test(v)], ["Спецсимвол — рекомендуется", v => /[^\p{L}\d]/u.test(v)]].map(([text, test]) => [h("li", {}, text), test]);
  const match = h("small", { className: "hint" });
  const check = () => {
    const score = rules.filter(([li, test]) => !li.classList.toggle("done", test(pass.value)) && test(pass.value)).length;
    const passed = rules.filter(([li]) => li.classList.contains("done")).length;
    bars.className = "bars s" + passed;
    match.textContent = !again.value ? "" : again.value === pass.value ? "✓ Пароли совпадают" : "Пароли не совпадают";
    match.className = "hint " + (again.value === pass.value ? "ok" : "bad");
    return score;
  };
  pass.oninput = again.oninput = check;
  const error = h("p", { className: "alert", role: "alert" });
  const submit = h("button", { className: "primary" }, register ? "Создать аккаунт" : "Войти");
  const form = h("form", { className: "card col" },
    h("div", {}, h("h2", {}, register ? "Создать аккаунт" : "С возвращением"), h("p", { className: "mute" }, register ? "Без номера телефона и почты" : "Войдите по логину и паролю")),
    error, loginRow, register && nameRow, passRow,
    register && [bars, h("ul", { className: "rules" }, rules.map(r => r[0])), againRow, match], submit,
    h("p", { className: "mute switch" }, register ? "Уже есть аккаунт? " : "Нет аккаунта? ", btn(register ? "Войти" : "Зарегистрироваться", () => authScreen(!register), "link")));
  form.onsubmit = async e => {
    e.preventDefault();
    error.textContent = "";
    if (register && pass.value !== again.value) return (error.textContent = "Пароли не совпадают");
    submit.disabled = true;
    try {
      await api("POST", register ? "/auth/register" : "/auth/login", { login: login.value, password: pass.value });
      if (register) await api("PUT", "/me/username", { user_name: name.value }).catch(() => {});
      await start();
    } catch (err) { error.textContent = err.message; submit.disabled = false; }
  };
  $root.replaceChildren(h("div", { className: "auth" },
    h("section", { className: "hero" }, brand(),
      h("div", { className: "col pitch" }, h("h1", {}, "Общайтесь, не оставляя следов"),
        h("p", { className: "lead" }, "Без номера телефона и почты — только уникальное имя пользователя и пароль. Переписка шифруется ещё в вашем браузере."),
        [["shield", "Без персональных данных", "Нужны только имя пользователя и пароль"], ["lock", "Сквозное шифрование", "Ключи создаются в браузере, сервер видит только шифротекст"], ["trash", "Полное удаление переписки", "Стирается сразу у обоих"]]
          .map(([i, t, p]) => h("div", { className: "row" }, h("span", { className: "tile" }, icon(i)), h("div", {}, h("b", {}, t), h("p", { className: "mute" }, p))))),
      h("small", {}, "Veil · приватный веб-мессенджер")),
    h("div", { className: "panel" }, form)));
}

function usernameScreen() {
  const [row, input] = field("Имя пользователя", { pattern: "[A-Za-z0-9_]{3,32}" });
  const form = h("form", { className: "card col" }, h("h2", {}, "Выберите имя"), h("p", { className: "mute" }, "Прошлое имя занято или не задано."), row,
    h("button", { className: "primary" }, "Продолжить"),
    btn("Предложить свободное", async () => (input.value = (await api("GET", "/users/username/suggest")).user_name), "link"));
  form.onsubmit = guard(async e => { e.preventDefault(); await api("PUT", "/me/username", { user_name: input.value }); await start(); });
  $root.replaceChildren(h("div", { className: "panel full" }, form));
}

async function start() {
  me = await api("GET", "/me");
  if (!me.user_name) return usernameScreen();
  keys = await E2E.loadKeys(me.id);
  if (!me.key) {
    keys ??= await E2E.createKeys(me.id);
    await api("POST", "/me/keys", { public_key: keys.publicKey });
    me = await api("GET", "/me");
  }
  if (keys?.publicKey !== me.key.public_key) keys = null; // другое устройство: читать и писать нельзя
  await loadDialogs();
  connect();
}

/* ---------- данные ---------- */
async function keyFor(d) {
  if (!keys || !d.peer.key) return null;
  if (!dialogKeys.has(d.id)) dialogKeys.set(d.id, await E2E.dialogKey(keys.privateKey, d.peer.key.public_key, d.id));
  return dialogKeys.get(d.id);
}
async function decrypt(d, m) {
  const key = await keyFor(d);
  return { ...m, text: key ? await E2E.unseal(key, m) : "Нет ключа на этом устройстве" };
}
async function loadDialogs() {
  dialogs = (await api("GET", "/dialogs")).items;
  for (const d of dialogs) d.preview = d.last_message ? (await decrypt(d, d.last_message)).text : d.status === "pending" ? "Запрос на диалог" : "Нет сообщений";
  current = dialogs.find(d => d.id === current?.id) ?? null;
  render();
}
async function openDialog(d) {
  current = d; messages = []; older = null; filter = ""; side = null; view = "chats";
  await loadMessages();
}
async function loadMessages(before) {
  const d = current;
  if (!d) return render();
  const page = await api("GET", `/dialogs/${d.id}/messages` + (before ? "?before=" + before : ""));
  const batch = await Promise.all(page.items.reverse().map(m => decrypt(d, m)));
  if (current?.id !== d.id) return;
  messages = before ? [...batch, ...messages] : batch;
  older = page.next_before;
  const last = messages.at(-1);
  if (last && d.unread_count) {
    await api("POST", `/dialogs/${d.id}/read`, { last_read_message_id: last.id });
    d.unread_count = 0;
  }
  render(before ? "keep" : "bottom");
}
async function sync() { await loadDialogs(); if (current) { current.unread_count ||= 1; await loadMessages(); } }

function connect() {
  clearInterval(timers[0]);
  socket = new WebSocket(location.origin.replace("http", "ws") + "/api/v1/ws");
  const auth = () => socket.readyState === 1 && socket.send(JSON.stringify({ type: "auth", token }));
  socket.onopen = auth;
  socket.onmessage = guard(async e => {
    if (!["pong", "reauthed"].includes(JSON.parse(e.data).type)) await sync();
  });
  socket.onclose = () => { if (me) timers[1] = setTimeout(guard(async () => { await refresh(); connect(); }), 3000); };
  timers[0] = setInterval(guard(async () => { await refresh(); auth(); }), 8 * 60 * 1000);
}
// убираем с экрана сообщения с истёкшим таймером
setInterval(() => {
  const now = Date.now(), alive = messages.filter(m => !m.expires_at || Date.parse(/Z|\+/.test(m.expires_at) ? m.expires_at : m.expires_at + "Z") > now);
  if (alive.length !== messages.length) { messages = alive; guard(loadDialogs)(); }
}, 5000);

/* ---------- интерфейс ---------- */
const avatar = (name, big) => h("span", { className: `avatar c${[...name].reduce((n, ch) => n + ch.charCodeAt(0), 0) % 5}${big ? " big" : ""}` }, name.slice(0, 2).toUpperCase());
const TTL = [[null, "Выкл"], [3600, "1 ч"], [86400, "24 ч"], [604800, "7 дн"]];
const ttlName = s => TTL.find(t => t[0] === s)?.[1] ?? `${s} с`;
const copy = async (text, done) => { await navigator.clipboard.writeText(text); toast(done); };

function render(scroll) {
  const oldFeed = document.querySelector(".feed"), oldInput = document.querySelector("#text");
  const draft = oldInput && oldInput.dataset.dialog === current?.id ? oldInput.value : "";
  const top = oldFeed?.scrollTop, height = oldFeed?.scrollHeight;
  const focused = document.activeElement?.id;
  const go = v => () => { view = v; current = null; side = null; render(); };
  const nav = (name, label, v) => iconBtn(name, label, go(v), view === v ? "active" : "ghost");
  const rail = h("nav", {}, h("span", { className: "logo" }, icon("shield")), nav("chat", "Диалоги", "chats"), nav("gear", "Настройки", "settings"),
    h("span", { className: "me avatar" }, me.user_name.slice(0, 2).toUpperCase()));
  const body = view === "settings" ? settings() : [sidebar(), chat(draft), side && current && profile(current)];
  $root.replaceChildren(h("div", { className: `app ${view}${current ? " open" : ""}${side ? " with-side" : ""}` }, rail, body));
  const feed = document.querySelector(".feed");
  if (feed) feed.scrollTop = scroll === "bottom" || !oldFeed ? feed.scrollHeight : scroll === "keep" ? feed.scrollHeight - height + top : top;
  if (focused) document.getElementById(focused)?.focus();
}

function sidebar() {
  const list = h("div", { className: "list" });
  const fill = q => list.replaceChildren(...(dialogs.length ? dialogs.filter(d => d.peer.user_name.includes(q.toLowerCase())).map(d =>
    h("button", { className: "item" + (d.id === current?.id ? " on" : ""), onclick: guard(() => openDialog(d)) },
      avatar(d.peer.user_name), h("span", { className: "grow" }, h("b", {}, d.peer.user_name), h("small", {}, d.preview)),
      h("span", { className: "meta" }, h("small", {}, d.last_message ? time(d.last_message.created_at) : ""), d.unread_count > 0 && h("span", { className: "badge" }, d.unread_count))))
    : [h("div", { className: "empty" }, h("span", { className: "tile" }, icon("chat")), h("b", {}, "Пока нет диалогов"), h("small", {}, "Найдите собеседника по имени пользователя"))]));
  fill("");
  return h("aside", { className: "sidebar" },
    h("div", { className: "row" }, h("h2", { className: "grow" }, "Диалоги"), iconBtn("plus", "Новый диалог", newDialog, "primary")),
    h("label", { className: "search" }, icon("search"), h("input", { id: "find", placeholder: "Поиск по диалогам", ariaLabel: "Поиск по диалогам", oninput: e => fill(e.target.value) })),
    list,
    h("div", { className: "my row" }, h("div", { className: "grow" }, h("small", {}, "Моё имя пользователя"), h("code", {}, "@" + me.user_name)),
      iconBtn("copy", "Копировать имя", () => copy(me.user_name, "Имя скопировано"))));
}

function chat(draft) {
  const d = current;
  if (!d) return h("main", {}, h("div", { className: "empty center" }, h("span", { className: "tile" }, icon(keys ? "lock" : "key")),
    h("b", {}, keys ? "Выберите диалог или начните новый" : "Ключ остался в другом браузере"), h("small", {}, keys ? "@" + me.user_name : "Здесь переписку прочитать нельзя")));
  const path = `/dialogs/${d.id}`;
  const feed = h("div", { className: "feed" });
  const fill = () => {
    let day;
    feed.replaceChildren(h("p", { className: "note" }, icon("lock"), "Сервер хранит только шифротекст"),
      ...(older ? [btn("Показать более ранние", () => loadMessages(older), "link")] : []),
      ...messages.filter(m => m.text.toLowerCase().includes(filter)).flatMap(m => {
        const own = m.sender_id === me.id, label = new Date(/Z|\+/.test(m.created_at) ? m.created_at : m.created_at + "Z").toLocaleDateString("ru", { day: "numeric", month: "long" });
        const sep = label !== day && h("small", { className: "day" }, (day = label));
        return [sep, h("div", { className: "msg" + (own ? " own" : "") }, h("div", { className: "bubble" }, m.text),
          h("small", {}, time(m.created_at), own && btn("удалить", async () => { await api("DELETE", `${path}/messages/${m.id}`); await sync(); }, "link del")))].filter(Boolean);
      }));
  };
  fill();
  const find = h("input", { id: "search", className: "find", hidden: !filter, placeholder: "Поиск в диалоге", value: filter, oninput: e => { filter = e.target.value.toLowerCase(); fill(); } });
  const showFind = () => { find.hidden = false; find.focus(); };
  const drop = h("div", { className: "menu", hidden: true });
  const item = (i, text, run, cls = "") => { const b = btn("", () => { drop.hidden = true; return run(); }, cls); b.append(icon(i), text); return b; };
  drop.append(item("clock", "Автоудаление сообщений", () => { side = true; render(); }), item("search", "Поиск в диалоге", showFind),
    item("trash", "Очистить историю", () => confirmDelete(d), "red"));
  const head = h("header", {}, iconBtn("back", "Назад", () => { current = null; side = null; render(); }, "ghost back"),
    h("button", { className: "peer grow", onclick: () => { side = !side; render(); } }, avatar(d.peer.user_name), h("span", {}, h("b", {}, d.peer.user_name), h("code", {}, "@" + d.peer.user_name))),
    h("span", { className: "pill ok" }, icon("lock"), "Сквозное шифрование"),
    d.message_ttl_seconds && h("span", { className: "pill" }, icon("clock"), "Автоудаление: " + ttlName(d.message_ttl_seconds)),
    iconBtn("search", "Поиск", showFind), iconBtn("dots", "Меню", () => (drop.hidden = !drop.hidden)), drop);
  let bottom;
  if (d.status === "pending") {
    bottom = h("div", { className: "composer" }, d.initiated_by_me ? h("p", { className: "mute grow" }, "Ждём, пока собеседник примет запрос") : [
      h("p", { className: "grow" }, "Вам предлагают диалог"),
      btn("Отклонить", async () => { await api("DELETE", path); await loadDialogs(); }),
      btn("Принять", async () => { await api("POST", path + "/accept"); await sync(); }, "primary")]);
  } else {
    const input = h("input", { id: "text", className: "grow", placeholder: "Сообщение…", ariaLabel: "Сообщение", autocomplete: "off", maxLength: 4000, value: draft, disabled: !keys });
    input.dataset.dialog = d.id;
    const send = h("button", { className: "icon-btn primary", disabled: !keys, ariaLabel: "Отправить" }, icon("send"));
    bottom = h("form", { className: "composer" }, input, h("span", { className: "enc ok" }, icon("lock"), "шифруется"), send);
    bottom.onsubmit = guard(async e => {
      e.preventDefault();
      const text = input.value.trim();
      if (!text) return;
      const body = await E2E.seal(await keyFor(d), text, me.id);
      input.value = "";
      try { await api("POST", path + "/messages", { ...body, client_msg_id: crypto.randomUUID() }); }
      catch (err) { input.value = text; throw err; }
      await sync();
    });
  }
  return h("main", {}, head, find, feed, bottom);
}

function segmented(d) {
  return h("div", { className: "seg" }, TTL.map(([value, text]) => btn(text, async () => {
    await api("PATCH", `/dialogs/${d.id}/settings`, { message_ttl_seconds: value });
    await loadDialogs(); toast("Действует на новые сообщения");
  }, d.message_ttl_seconds === value ? "on" : "")));
}
function profile(d) {
  const prints = h("div", { className: "box col" }, h("small", {}, "ОТПЕЧАТКИ КЛЮЧЕЙ — сверьте по другому каналу"));
  for (const [who, key] of [["Ваш", me.key], ["Собеседника", d.peer.key]]) if (key)
    E2E.fingerprint(key.public_key).then(f => prints.append(h("div", {}, h("small", {}, who), h("code", {}, f))));
  const clear = btn("", () => confirmDelete(d), "red row"); clear.append(icon("trash"), "Удалить переписку");
  return h("aside", { className: "profile col" },
    h("div", { className: "row" }, h("b", { className: "grow" }, "Профиль"), iconBtn("x", "Закрыть профиль", () => { side = null; render(); })),
    h("div", { className: "who col" }, avatar(d.peer.user_name, true), h("h2", {}, d.peer.user_name), h("code", {}, "@" + d.peer.user_name)),
    h("small", {}, "АВТОУДАЛЕНИЕ"), segmented(d), prints, clear);
}

/* ---------- настройки ---------- */
function settings() {
  const tabs = [["privacy", "shield", "Приватность"], ["key", "key", "Ключ и доступ"], ["dialogs", "chat", "Диалоги"]];
  const menu = h("aside", { className: "sidebar" }, h("h2", {}, "Настройки"), tabs.map(([id, i, text]) => {
    const b = btn("", () => { tab = id; render(); }, "tab" + (tab === id ? " on" : "")); b.append(icon(i), text); return b;
  }));
  const out = btn("", async () => { await api("POST", "/auth/logout"); leave(); }, "tab"); out.append(icon("exit"), "Выйти"); menu.append(out);
  const line = (title, text, control) => h("div", { className: "line row" }, h("div", { className: "grow" }, h("b", {}, title), h("small", {}, text)), control);
  const group = (title, cls, ...rows) => h("section", { className: "box " + cls }, h("small", {}, title), rows);
  let content;
  if (tab === "privacy") content = [h("h1", {}, "Приватность"), h("p", { className: "mute" }, "Управляйте тем, что хранится и как долго"),
    group("ОПАСНАЯ ЗОНА", "danger-zone", line("Удалить аккаунт", "Имя, ключ и все диалоги будут стёрты без возможности восстановления", btn("Удалить аккаунт", deleteAccount, "outline")))];
  else if (tab === "key") {
    const print = h("code", {}, "…");
    if (me.key) E2E.fingerprint(me.key.public_key).then(f => (print.textContent = f));
    content = [h("h1", {}, "Ключ и доступ"), h("p", { className: "mute" }, "Ключи создаются и хранятся только в вашем браузере"),
      group("ВАШ КЛЮЧ", "", line("Отпечаток публичного ключа", print, btn("Копировать", () => copy(print.textContent, "Отпечаток скопирован")))),
      group("ПАРОЛЬ", "", line("Сменить пароль", "Понадобится текущий пароль", btn("Изменить", changePassword)))];
  } else content = [h("h1", {}, "Настройки диалогов"), h("p", { className: "mute" }, "Автоудаление и история переписки"),
    group("ИСТОРИЯ СООБЩЕНИЙ", "", dialogs.length ? dialogs.map(d => line("@" + d.peer.user_name, segmented(d), btn("Очистить", () => confirmDelete(d), "outline"))) : h("p", { className: "mute" }, "Диалогов пока нет"))];
  return [menu, h("main", { className: "settings-page" }, h("div", { className: "col" }, content))];
}

/* ---------- окна ---------- */
function modal(title, ...content) {
  $modal.replaceChildren(h("div", { className: "col" }, h("div", { className: "row" }, h("h2", { className: "grow" }, title), iconBtn("x", "Закрыть", () => $modal.close())), content));
  if (!$modal.open) $modal.showModal();
}
const actions = (label, run, cls) => h("div", { className: "row end" }, btn("Отмена", () => $modal.close()), btn(label, run, cls));
function newDialog() {
  const results = h("div", { className: "col" });
  let wait;
  const input = h("input", { placeholder: "@ghost_77", ariaLabel: "Имя пользователя", maxLength: 33 });
  input.oninput = () => {
    clearTimeout(wait);
    wait = setTimeout(guard(async () => {
      const q = input.value.replace(/^@/, "");
      if (!/^\w{3,32}$/.test(q)) return results.replaceChildren();
      const { items } = await api("GET", "/users/search?q=" + q);
      results.replaceChildren(...(items.length ? items.map(u => {
        const b = btn("", async () => {
          const d = await api("POST", "/dialogs", { peer_user_name: u.user_name });
          $modal.close(); await loadDialogs(); await openDialog(dialogs.find(x => x.id === d.id));
        }, "found row");
        b.append(avatar(u.user_name), h("span", { className: "grow" }, h("b", {}, "@" + u.user_name), h("small", {}, "Начать диалог")));
        return b;
      }) : [h("p", { className: "mute" }, "Никого не нашли")]));
    }), 400);
  };
  modal("Новый диалог", h("p", { className: "mute" }, "Введите имя пользователя собеседника, хотя бы 3 символа."), input, results);
}
function confirmDelete(d) {
  const whole = h("input", { type: "checkbox" });
  modal(`Удалить переписку с ${d.peer.user_name}?`, h("p", { className: "mute" }, "Сообщения будут стёрты безвозвратно — восстановить их не сможет никто."),
    h("div", { className: "choice" }, h("b", {}, "У меня и у собеседника"), h("small", {}, "Шифротекст удаляется с сервера")),
    h("label", { className: "check" }, whole, "Также удалить сам диалог из списка"),
    actions("Удалить навсегда", async () => { await api("DELETE", `/dialogs/${d.id}` + (whole.checked ? "" : "/messages")); side = null; $modal.close(); await sync(); }, "danger"));
}
function changePassword() {
  const [oldRow, old] = secret("Текущий пароль", {});
  const [newRow, next] = secret("Новый пароль, от 10 символов", {});
  modal("Сменить пароль", oldRow, newRow, actions("Сохранить", async () => { await api("POST", "/me/password", { current_password: old.value, new_password: next.value }); $modal.close(); toast("Пароль изменён"); }, "primary"));
}
function deleteAccount() {
  const [row, pass] = secret("Текущий пароль", {});
  modal("Удалить аккаунт?", row, actions("Удалить навсегда", async () => { await api("DELETE", "/me", { password: pass.value }); await E2E.forgetKeys(me.id); leave(); }, "danger"));
}
function leave() {
  me = null; current = null; side = null; view = "chats"; messages = []; dialogs = []; dialogKeys.clear(); clearToken(); timers.forEach(clearTimeout);
  socket?.close(); $modal.close(); authScreen(false);
}

if (!window.crypto?.subtle) $root.textContent = "Нужен HTTPS или localhost: без него браузер не даёт шифровать.";
else refresh().then(start).catch(() => authScreen(true));
