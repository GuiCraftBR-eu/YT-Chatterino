(() => {
  const extension = globalThis.browser || globalThis.chrome;
  let mounted, busy = false, enabled = false;

  function chatPanel() {
    let selector;
    if (location.hostname.endsWith("youtube.com")) {
      selector = "ytd-live-chat-frame#chat, ytm-live-chat-frame, ytd-live-chat-frame";
    } else if (location.hostname.endsWith("twitch.tv")) {
      selector = '[data-a-target="right-column-chat-bar"], [data-test-selector="chat-room-component-layout"], .chat-room';
    } else {
      selector = '#chatroom, #channel-chatroom, [data-testid="chatroom"]';
    }
    return [...document.querySelectorAll(selector)].find(panel => panel.clientHeight >= 60 && panel.clientWidth >= 120);
  }

  function restore() {
    if (!mounted) return;
    const {frame, panel, position, priority} = mounted;
    frame.remove();
    if (position !== null && panel.style.position === "relative") {
      if (position) panel.style.setProperty("position", position, priority);
      else panel.style.removeProperty("position");
    }
    mounted = null;
  }

  function mount(panel, session) {
    restore();
    const frame = document.createElement("iframe");
    frame.title = "YT-Chatterino live chat";
    frame.src = extension.runtime.getURL("chat.html") + "#" + session;
    frame.referrerPolicy = "no-referrer";
    frame.allow = "clipboard-write";
    frame.style.cssText = "position:absolute;inset:0;width:100%;height:100%;z-index:2147483647;border:0;visibility:hidden;background:#080808";
    const position = getComputedStyle(panel).position === "static" ? panel.style.position : null;
    const priority = panel.style.getPropertyPriority("position");
    if (position !== null) panel.style.setProperty("position", "relative", "important");
    panel.append(frame);
    mounted = {panel, frame, session, position, priority, url:location.href};
  }

  async function update() {
    if (mounted && (mounted.url !== location.href || !mounted.frame.isConnected)) restore();
    if (busy || !enabled || !isLiveCandidate()) return;
    const panel = chatPanel();
    if (!panel) { restore(); return; }
    busy = true;
    const url = location.href;
    try {
      const state = await extension.runtime.sendMessage({type:"browser-chat-probe", url});
      if (!enabled || url !== location.href || !panel.isConnected || !state?.session) { restore(); return; }
      if (mounted?.session !== state.session || mounted?.panel !== panel) mount(panel, state.session);
      mounted.frame.style.visibility = state.visible ? "visible" : "hidden";
    } catch (_) { restore(); }
    finally { busy = false; }
  }
  extension.runtime.onMessage.addListener(message => {
    if (message?.type !== "browser-chat-restore") return;
    restore();
  });
  setInterval(update, 650);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) update(); });
  addEventListener("pagehide", restore);
  extension.storage.onChanged.addListener((changes, area) => {
    if (area !== "local" || !changes.replaceLiveChat) return;
    enabled = changes.replaceLiveChat.newValue === true;
    if (enabled) update();
    else restore();
  });
  extension.storage.local.get("replaceLiveChat").then(settings => {
    enabled = settings.replaceLiveChat === true;
    update();
  }).catch(() => {});
})();
