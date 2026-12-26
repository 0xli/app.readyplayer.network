// app.readyplayer.network/chat.html — the membership manager chat, embedded.
//
// readyplayer.network shows this page in a panel (an iframe). It lives on the
// APP origin on purpose: the member's browser key (beagle-connect:identity) and
// session token (rp-token) are this origin's localStorage, and the apex and the
// app are the same SITE, so the iframe sees the same storage the app does. One
// visitor, one key, whether they chat on the home page or sign in to the app.
// Putting the chat on the apex origin instead is what d96d48c undid: it minted a
// second key there.
//
// Flow: signed in → open the manager chat as that member. Not signed in → sign
// in with this browser's key (the app's "site door"), then open the chat. If
// this browser has signed in with a Beagle client before and holds no site key,
// do NOT mint one silently; offer that Beagle, or a browser key on request.
import { setSiteName, siteIdentity, siteSignIn } from "./vendor/beagle-connect.js";
import { beagleChatUrl, openChat } from "./vendor/beagle-embed.js";

const API = window.RP.api;
const BRIDGE_URL = window.RP.bridgeUrl || "";
const EMBED_ASSETS = window.RP.embedAssets || {};
const TOKEN_KEY = "rp-token";
const UI_KEY = "rp-beagle-ui";
const BEAGLE = { local: "http://127.0.0.1:8766", web: "https://app.beagle.chat" };
const isBeagleOrigin = (o) =>
  o === BEAGLE.web || /^http:\/\/(127\.0\.0\.1|localhost):87\d\d$/.test(o || "");

const q = new URLSearchParams(location.search);
const LANG = q.get("lang") === "en" ? "en" : "zh";
const THEME = q.get("theme") === "light" ? "light" : "dark";
document.documentElement.setAttribute("data-lang", LANG);
document.documentElement.setAttribute("data-theme", THEME);
const t = (cn, en) => (LANG === "zh" ? cn : en);

const $ = (id) => document.getElementById(id);
const store = {
  get: (k) => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } },
  del: (k) => { try { localStorage.removeItem(k); } catch { /* private mode */ } },
};

async function api(method, path, body) {
  const headers = {};
  const tk = store.get(TOKEN_KEY);
  if (tk) headers.authorization = `Bearer ${tk}`;
  if (body !== undefined) headers["content-type"] = "application/json";
  const r = await fetch(`${API}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  let json = null;
  try { json = await r.json(); } catch { /* empty body */ }
  if (r.status === 401) { store.del(TOKEN_KEY); throw Object.assign(new Error("signed out"), { signedOut: true }); }
  if (!r.ok) throw new Error(json?.error || `${method} ${path} → ${r.status}`);
  return json;
}

// Same display-only cookie the app writes, so the apex nav shows the name.
function writeWho(user) {
  try {
    const name = user?.profile?.displayName || user?.displayName || user?.beagle?.displayName || user?.name || "";
    const avatar = typeof user.avatarUrl === "string" && /^https:\/\//i.test(user.avatarUrl) ? user.avatarUrl : null;
    const payload = btoa(unescape(encodeURIComponent(JSON.stringify({ n: name, a: avatar, u: (user.userid || "").slice(0, 8) }))));
    document.cookie = `rp_who=${payload}; Domain=.readyplayer.network; Path=/; Max-Age=${30 * 24 * 3600}; SameSite=Lax; Secure`;
  } catch { /* the nav just says Sign in */ }
}

function profileOf(user) {
  const name = (user?.profile?.displayName || user?.displayName || user?.beagle?.displayName || user?.name || "").trim();
  return name ? { name } : {};
}

/** beagle-web inside the frame must boot with exactly the beagle-connect key. */
function mirrorSiteKey() {
  try {
    const file = JSON.parse(localStorage.getItem("beagle-connect:identity") || "null");
    if (!file || file.format !== "decent-peer-tox-keypair-v1" || typeof file.publicKey !== "string" || typeof file.secretKey !== "string") return false;
    localStorage.setItem("beagle-web:kv:identity", JSON.stringify({ v: { format: file.format, publicKey: file.publicKey, secretKey: file.secretKey } }));
    const prev = JSON.parse(localStorage.getItem("decentlan.tweaks") || "{}");
    localStorage.setItem("decentlan.tweaks", JSON.stringify({ ...prev, theme: THEME, lang: LANG }));
    return true;
  } catch { return false; }
}

function status(message, actions = []) {
  const box = $("status");
  box.hidden = false;
  box.replaceChildren();
  const p = document.createElement("p");
  p.textContent = message;
  box.append(p);
  for (const a of actions) {
    const el = document.createElement(a.href ? "a" : "button");
    el.className = a.primary ? "btn" : "btn line";
    el.textContent = a.label;
    if (a.href) { el.href = a.href; el.target = "_blank"; el.rel = "noopener noreferrer"; }
    else { el.type = "button"; el.addEventListener("click", a.onClick); }
    box.append(el);
  }
}
const hideStatus = () => { $("status").hidden = true; };

async function chatAs(user, mgr) {
  if (user.door === "site") {
    const local = siteIdentity();
    if (!local || local.userid !== user.userid || !mirrorSiteKey()) {
      status(t("这个浏览器里的密钥和你登录的身份对不上。请在会员页退出再登录。",
               "This browser's key does not match the identity you signed in with. Sign out and back in on the member page."),
             [{ label: t("打开会员页 ↗", "Open the member page ↗"), href: "https://app.readyplayer.network/" }]);
      return;
    }
    const prof = profileOf(user);
    if (prof.name) { try { setSiteName(prof.name); } catch { /* best effort */ } }
    try { localStorage.setItem("rp-beagle-active-uid", user.userid); } catch { /* private mode */ }
    hideStatus();
    const res = await openChat($("chat"), {
      address: mgr.address, clientOrigin: "", mode: "in-tab", frameUrl: "./beagle-frame.html",
      bridgeUrl: BRIDGE_URL, assets: EMBED_ASSETS, profile: prof,
    });
    if (!res?.opened) status(t("对话没能打开，请稍后再试。", "The chat did not open. Try again in a moment."));
    return;
  }
  // Signed in with a Beagle client: the conversation belongs in that client,
  // under that identity. Never open it here under a different key.
  const ui = isBeagleOrigin(user.uiOrigin) ? user.uiOrigin : store.get(UI_KEY);
  const links = isBeagleOrigin(ui)
    ? [{ label: t("在你的 Beagle 里打开 ↗", "Open in your Beagle ↗"), href: beagleChatUrl(ui, mgr.address), primary: true }]
    : [{ label: t("桌面版 Beagle ↗", "Desktop Beagle ↗"), href: beagleChatUrl(BEAGLE.local, mgr.address), primary: true },
       { label: t("Beagle 网页版 ↗", "Beagle web ↗"), href: beagleChatUrl(BEAGLE.web, mgr.address) }];
  status(t("你是用 Beagle 登录的，对话在你的 Beagle 里，好友列表也在那里：",
           "You signed in with Beagle, so the chat opens there, with your friends list:"), links);
}

async function signInHere(mgr) {
  status(t("正在连接…", "Connecting…"));
  try {
    const { nonce } = await api("GET", "/api/auth/nonce");
    const who = await siteSignIn({ nonce });
    const res = await api("POST", "/api/auth/sign-in", who);
    store.set(TOKEN_KEY, res.token);
    store.del(UI_KEY);
    writeWho(res.user);
    await chatAs(res.user, mgr);
  } catch (err) {
    const code = err?.code;
    const msg = code === "private-window"
      ? t("无痕窗口关掉后浏览器密钥会丢失。请换普通窗口，或用你的 Beagle 聊：", "A private window loses the browser key when it closes. Use a normal window, or chat from your Beagle:")
      : code === "cannot-store"
        ? t("这个浏览器不让本站保存密钥。请用你的 Beagle 聊：", "This browser will not let the site keep a key. Chat from your Beagle:")
        : t("没能连上。可以稍后再试，或用你的 Beagle 聊：", "Could not connect. Try again later, or chat from your Beagle:");
    status(msg, [
      { label: t("桌面版 Beagle ↗", "Desktop Beagle ↗"), href: beagleChatUrl(BEAGLE.local, mgr.address), primary: true },
      { label: t("Beagle 网页版 ↗", "Beagle web ↗"), href: beagleChatUrl(BEAGLE.web, mgr.address) },
    ]);
  }
}

async function boot() {
  status(t("正在连接…", "Connecting…"));
  let mgr = null;
  try {
    const r = await fetch(`${API}/api/manager`, { signal: AbortSignal.timeout(8000) });
    mgr = await r.json();
  } catch { /* handled below */ }
  if (!mgr?.ok || !mgr.address) {
    status(t("会员经理现在不在线。可以发邮件到 wli@readyplayer.network。", "The manager is offline right now. You can email wli@readyplayer.network."));
    return;
  }

  if (store.get(TOKEN_KEY)) {
    try {
      const mine = await api("GET", "/api/me");
      await chatAs(mine.user, mgr);
      return;
    } catch { /* stale token: fall through */ }
  }

  // Used a Beagle client here before and holds no browser key: ask, do not mint.
  if (isBeagleOrigin(store.get(UI_KEY)) && !siteIdentity()) {
    status(t("你之前是用 Beagle 登录的。在那个 Beagle 里聊，身份和好友列表不变：",
             "You signed in with Beagle before. Chat there to keep the same identity and friends list:"), [
      { label: t("在你的 Beagle 里打开 ↗", "Open in your Beagle ↗"), href: beagleChatUrl(store.get(UI_KEY), mgr.address), primary: true },
      { label: t("在这里用浏览器密钥聊", "Chat here with a browser key"), onClick: () => signInHere(mgr) },
    ]);
    return;
  }
  await signInHere(mgr);
}

if (!window.RP_FRAMED) boot();
