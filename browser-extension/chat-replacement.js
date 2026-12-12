(() => {
  const extension = globalThis.browser || globalThis.chrome;
  const portuguese = (navigator.language || "").toLowerCase().startsWith("pt");
  let mounted, controls, fallback, enabled = false, enabledHere = false;
  let busy = false, pendingActivation = false, currentKey = "", verifiedVideo = "";

  function chatMode() {
    if (isVodPage()) {
      const youtube = location.hostname.endsWith("youtube.com");
      if (!youtube || youtubeHasReplayChat() || (verifiedVideo && new URLSearchParams(location.search).get("v") === verifiedVideo))
        return "replay";
    }
    return isLiveCandidate() ? "live" : "";
  }

  function viewKey(mode) {
    const video = new URLSearchParams(location.search).get("v") || "";
    return mode ? mode + ":" + location.pathname + "?" + video : "";
  }

  function chatPanel(replay) {
    let selector;
    if (location.hostname.endsWith("youtube.com")) {
      selector = "ytd-live-chat-frame#chat, ytm-live-chat-frame, ytd-live-chat-frame";
    } else if (location.hostname.endsWith("twitch.tv")) {
      selector = '[data-a-target="right-column-chat-bar"], [data-test-selector="video-chat-room"], ' +
        '[data-test-selector="chat-room-component-layout"], .video-chat, .chat-room';
    } else {
      selector = '#chatroom, #channel-chatroom, [data-testid="chatroom"]';
    }
    const panel = [...document.querySelectorAll(selector)].find(el => el.clientHeight >= 60 && el.clientWidth >= 120);
    if (panel || !replay || !document.body) return panel;
    if (!fallback) {
      fallback = document.createElement("aside");
      fallback.setAttribute("aria-label", "YT-Chatterino");
      fallback.style.cssText = "position:fixed;top:72px;right:0;bottom:8px;width:min(340px,90vw);z-index:2147483646;pointer-events:none";
      document.body.append(fallback);
    }
    return fallback;
  }

  function restore() {
    mounted?.frame.remove();
    mounted = null;
    if (!controls) return;
    const {button, panel, position, priority} = controls;
    button.remove();
    if (position !== null && panel.style.position === "relative") {
      if (position) panel.style.setProperty("position", position, priority);
      else panel.style.removeProperty("position");
    }
    controls = null;
  }

  function show(visible) {
    if (mounted) mounted.frame.style.visibility = visible ? "visible" : "hidden";
    if (controls) controls.button.style.display = visible ? "none" : "";
  }

  function attachButton(panel) {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = "YT-Chatterino";
    button.title = portuguese ? "Abrir chat do YT-Chatterino" : "Open YT-Chatterino chat";
    button.style.cssText = "position:absolute;top:5px;inset-inline-end:44px;z-index:2147483646;" +
      "font:600 12px 'Segoe UI',sans-serif;color:#efeff1;background:#181818;border:1px solid #444;" +
      "border-radius:3px;padding:4px 7px;cursor:pointer;pointer-events:auto";
    const position = getComputedStyle(panel).position === "static" ? panel.style.position : null;
    const priority = panel.style.getPropertyPriority("position");
    if (position !== null) panel.style.setProperty("position", "relative", "important");
    panel.append(button);
    controls = {button, panel, position, priority};
    button.addEventListener("click", event => {
      if (!event.isTrusted) return;
      enabledHere = pendingActivation = true;
      report(true);
      update();
    });
  }

  function mount(panel, session) {
    mounted?.frame.remove();
    const frame = document.createElement("iframe");
    frame.title = "YT-Chatterino chat";
    frame.src = extension.runtime.getURL("chat.html") + "#" + session;
    frame.referrerPolicy = "no-referrer";
    frame.allow = "clipboard-write";
    frame.style.cssText = "position:absolute;inset:0;width:100%;height:100%;z-index:2147483647;border:0;visibility:hidden;background:#000;pointer-events:auto";
    panel.append(frame);
    mounted = {frame, session};
  }

  async function update() {
    const mode = chatMode(), key = viewKey(mode);
    if (key !== currentKey) {
      const samePage = key.slice(key.indexOf(":")) === currentKey.slice(currentKey.indexOf(":"));
      restore(); fallback?.remove(); fallback = null;
      currentKey = key;
      if (!samePage) enabledHere = pendingActivation = false;
    }
    if (busy || !mode || document.hidden) return;
    const panel = chatPanel(mode === "replay");
    if (!panel) {
      if (!controls?.panel.isConnected) restore();
      return;
    }
    if (controls?.panel !== panel || !controls.button.isConnected) { restore(); attachButton(panel); }
    if (panel !== fallback && fallback) { fallback.remove(); fallback = null; }
    if (!enabled && !enabledHere && !mounted) return;
    const activate = pendingActivation;
    pendingActivation = false;
    busy = true;
    try {
      const state = await extension.runtime.sendMessage({
        type:activate ? "browser-chat-enable" : "browser-chat-probe", url:location.href, replay:mode === "replay"
      });
      if (key !== viewKey(chatMode()) || !panel.isConnected) return;
      if (state?.replay && mode !== "replay") {
        verifiedVideo = new URLSearchParams(location.search).get("v") || "";
        return;
      }
      if (!state?.session) { mounted?.frame.remove(); mounted = null; show(false); return; }
      if (mounted?.session !== state.session || !mounted.frame.isConnected) mount(panel, state.session);
      show(state.visible === true);
    } catch (_) { mounted?.frame.remove(); mounted = null; show(false); }
    finally {
      busy = false;
      if (pendingActivation) update();
    }
  }
  extension.runtime.onMessage.addListener(message => {
    if (message?.type === "browser-chat-visibility" && message.session === mounted?.session)
      show(message.visible === true);
    if (message?.type === "browser-replay-available" && location.hostname.endsWith("youtube.com")) {
      const video = new URL(message.url).searchParams.get("v");
      if (video && video === new URLSearchParams(location.search).get("v")) {
        verifiedVideo = video;
        update();
      }
    }
  });
  setInterval(update, 650);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) update(); });
  addEventListener("pagehide", () => { restore(); fallback?.remove(); fallback = null; });
  extension.storage.onChanged.addListener((changes, area) => {
    if (area !== "local" || !changes.replaceLiveChat) return;
    enabled = changes.replaceLiveChat.newValue === true;
    enabledHere = false;
    update();
  });
  extension.storage.local.get("replaceLiveChat").then(settings => {
    enabled = settings.replaceLiveChat === true;
    update();
  }).catch(() => {});
})();
