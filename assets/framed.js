// Loaded first by index.html and chat.html. The member app is not shown inside
// another site's page; the chat page may also be shown by our home page. Anywhere
// else the page is one link that opens it on its own. See test/framed.mjs.
(function () {
  var LOCAL = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;
  var isChat = /\/chat\.html$/.test(location.pathname);
  function ours(origin) {
    return origin === location.origin || (isChat && (origin === "https://readyplayer.network"
      || (LOCAL.test(location.origin) && LOCAL.test(origin))));
  }
  function atHome() {
    try {
      if (window.parent === window) return true;
      var up = location.ancestorOrigins;
      if (up && up.length) {
        for (var a = 0; a < up.length; a++) if (!ours(up[a])) return false;
        return true;
      }
      // No such list in this browser.
      for (var w = window; w !== w.top; w = w.parent) {
        var o = "";
        try { o = w.parent.location.origin; } catch (e) {}
        if (o === location.origin) continue;
        return w === window && w.parent === w.top && ours(new URL(document.referrer).origin);
      }
      return true;
    } catch (e) { return false; }
  }
  if (atHome()) return;

  window.RP_FRAMED = true; // app.js and chat-embed.js do not start
  var q = new URLSearchParams(location.search);
  var zh = q.get("lang") ? q.get("lang") !== "en" : /^zh\b/i.test(navigator.language || "");
  var dark = q.get("theme") === "dark";
  var text = isChat ? (zh ? "在新页面打开对话 ↗" : "Open the chat in its own page ↗")
    : (zh ? "在新页面打开 ReadyPlayer ↗" : "Open ReadyPlayer in its own page ↗");
  // Without the fragment: it can carry a sign-in.
  var href = (location.origin + location.pathname + location.search)
    .replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
  // After <plaintext> the rest of the page is only text, so none of it runs.
  // (window.stop() here leaves the frame blank in Chrome.)
  document.write('<body style="margin:0;padding:28px 22px;background:' + (dark ? "#121009" : "#faf7ef") + '">'
    + '<a id="rp-open" target="_blank" rel="noopener noreferrer" href="' + href + '" style="font:700 16px/1.6 -apple-system,BlinkMacSystemFont,Segoe UI,PingFang SC,Microsoft YaHei,sans-serif;color:'
    + (dark ? "#f5f0e4" : "#16130e") + '">' + text + "</a><plaintext hidden style=\"display:none\">");
  document.addEventListener("DOMContentLoaded", function () {
    var rest = document.querySelector("plaintext");
    if (rest) rest.remove();
  });
})();
