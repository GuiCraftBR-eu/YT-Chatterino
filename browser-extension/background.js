/* Playback state and visible chat panels are sent only to the app on this computer. */
const api = globalThis.browser || globalThis.chrome;
const states = new Map();
const liveStates = new Map();
const youtubeFrames = new Map();
const pendingVotes = new Set();
const pendingPolls = new Set();
const client = crypto.randomUUID();
const endpoints = [37367, 37368].map(port => ({port, socket:null, retry:null, ready:false}));
const desktop = endpoints[0];
const browserChats = new Map();
const browserChatChoices = new Map();
const confirmedReplays = new Map();
let browserChatSettings = {}, pairingFailed = false;
const browserSettingsLoaded = api.storage.local.get(["replaceLiveChat", "browserChatCode"])
  .then(settings => { browserChatSettings = settings; }).catch(() => {});

function chatUrl(raw, replay) { return replay ? vodUrl(raw) : liveUrl(raw); }
function chatState(tab, replay) { return (replay ? states : liveStates).get(tab); }
function showBrowserChat(tab, url) {
  const choice = browserChatChoices.get(tab);
  return choice?.url === url ? choice.show : browserChatSettings.replaceLiveChat === true;
}
function sendChatVisibility(tab, chat) {
  api.tabs.sendMessage(tab, {type:"browser-chat-visibility", session:chat.session,
    visible:chat.rendered && chat.ready && showBrowserChat(tab, chat.url)}, {frameId:0}).catch(() => {});
}

function closeBrowserChat(tab) {
  const chat = browserChats.get(tab);
  if (!chat) return;
  browserChats.delete(tab);
  if (chat.port) chat.port.disconnect();
  sendTo(desktop, {type:"browser-chat", op:"close", tab, session:chat.session, request:0});
}
api.storage.onChanged.addListener((changes, area) => {
  if (area !== "local") return;
  for (const key of ["replaceLiveChat", "browserChatCode"]) {
    if (!changes[key]) continue;
    browserChatSettings[key] = changes[key].newValue;
    pairingFailed = false;
    if (key === "replaceLiveChat") browserChatChoices.clear();
    for (const tab of browserChats.keys()) closeBrowserChat(tab);
  }
});

api.runtime.onConnect.addListener(port => {
  const tab = port.sender?.tab?.id, chat = browserChats.get(tab);
  if (!chat || chat.port || port.name !== "live-chat:" + chat.session ||
      !Number.isInteger(port.sender.frameId) || port.sender.frameId <= 0 ||
      port.sender.url?.split("#")[0] !== api.runtime.getURL("chat.html") ||
      (port.sender.tab.url && chatUrl(port.sender.tab.url, chat.replay) !== chat.url) ||
      chatState(tab, chat.replay)?.url !== chat.url || !desktop.ready || !desktop.browserChat) {
    port.disconnect(); return;
  }
  chat.port = port;
  sendTo(desktop, {type:"browser-chat", op:"open", tab, session:chat.session, request:0,
    url:chat.url, replay:chat.replay, code:browserChatSettings.browserChatCode});
  port.onDisconnect.addListener(() => { if (browserChats.get(tab) === chat) closeBrowserChat(tab); });
  port.onMessage.addListener(message => {
    if (!chat.opened || browserChats.get(tab) !== chat || chatState(tab, chat.replay)?.url !== chat.url) return;
    if (message?.type === "website-chat") {
      browserChatChoices.set(tab, {url:chat.url, show:false});
      sendChatVisibility(tab, chat);
      return;
    }
    if (message?.type === "state-rendered") {
      if (!chat.rendered && chat.ready) {
        chat.rendered = true;
        sendChatVisibility(tab, chat);
      }
      return;
    }
    if (!Number.isSafeInteger(message?.request) || message.request <= 0 || message.request > 2147483647 ||
        !["GET","POST"].includes(message.method) || typeof message.path !== "string" || message.path.length > 1024 ||
        !message.path.startsWith("/api/")) return;
    const payload = {type:"browser-chat", op:"request", tab, session:chat.session, url:chat.url,
      request:message.request, method:message.method, path:message.path, body:message.body, replay:chat.replay};
    if (JSON.stringify(payload).length > 8000 || chat.pending.size >= 8 || chat.pending.has(message.request)) return;
    chat.pending.set(message.request, {path:message.path, at:Date.now()});
    sendTo(desktop, payload);
  });
});

function browserChatResponse(data) {
  const chat = browserChats.get(data.tab);
  if (!chat?.port || chat.session !== data.session) return;
  if (data.request === 0) {
    chat.opened = data.status === 200;
    if (data.status === 401) pairingFailed = true;
    chat.port.postMessage({type:"open", status:data.status, body:data.body});
    if (!chat.opened) closeBrowserChat(data.tab);
    return;
  }
  const pending = chat.pending.get(data.request);
  if (!pending) return;
  chat.pending.delete(data.request);
  if (data.status === 401) pairingFailed = true;
  if (pending.path.startsWith("/api/state?") && data.status === 200) {
    const ready = (data.body?.ready ?? data.body?.live) === true;
    if (chat.ready && !ready) {
      chat.rendered = false; chat.ready = false;
      sendChatVisibility(data.tab, chat);
    } else chat.ready = ready;
    chat.updated = Date.now();
  }
  chat.port.postMessage({type:"reply", request:data.request, status:data.status, body:data.body});
  if (data.status === 401) closeBrowserChat(data.tab);
}
function status() {
  if (endpoints.some(endpoint => endpoint.ready)) return "Connected";
  if (!states.size && !liveStates.size) return "Waiting for a stream";
  return endpoints.some(endpoint => endpoint.socket) ? "Connecting…" : "Waiting for the app";
}
function vodUrl(raw) {
  let u; try { u = new URL(raw); } catch (_) { return ""; }
  if (u.protocol !== "https:" || u.username || u.password || (u.port && u.port !== "443")) return "";
  const host = u.hostname.toLowerCase();
  if (["www.youtube.com", "youtube.com", "m.youtube.com"].includes(host) && u.pathname === "/watch") {
    const id = u.searchParams.get("v") || "";
    return /^[A-Za-z0-9_-]{11}$/.test(id) ? "https://www.youtube.com/watch?v=" + id : "";
  }
  if (["www.twitch.tv", "twitch.tv", "m.twitch.tv"].includes(host)) {
    const match = u.pathname.match(/^\/videos\/([0-9]{1,20})\/?$/);
    return match ? "https://www.twitch.tv/videos/" + match[1] : "";
  }
  if (["kick.com", "www.kick.com"].includes(host)) {
    const match = u.pathname.match(/^\/([A-Za-z0-9_-]{1,80})\/videos\/([a-f0-9-]{36})\/?$/i);
    return match ? "https://kick.com/" + match[1].toLowerCase() + "/videos/" + match[2].toLowerCase() : "";
  }
  return "";
}
function liveUrl(raw) {
  let u; try { u = new URL(raw); } catch (_) { return ""; }
  if (u.protocol !== "https:" || u.username || u.password || (u.port && u.port !== "443")) return "";
  const host = u.hostname.toLowerCase();
  if (["www.youtube.com", "youtube.com", "m.youtube.com"].includes(host)) {
    const match = u.pathname.match(/^\/live\/([A-Za-z0-9_-]{11})\/?$/);
    const id = u.pathname === "/watch" ? (u.searchParams.get("v") || "") : (match?.[1] || "");
    return /^[A-Za-z0-9_-]{11}$/.test(id) ? "https://www.youtube.com/watch?v=" + id : "";
  }
  const twitch = ["www.twitch.tv", "twitch.tv", "m.twitch.tv"].includes(host);
  const kick = ["www.kick.com", "kick.com"].includes(host);
  if (!twitch && !kick) return "";
  const match = u.pathname.match(twitch ? /^\/(?:popout\/)?([A-Za-z0-9_]{1,25})(?:\/chat)?\/?$/ : /^\/([A-Za-z0-9_-]{1,80})\/?$/);
  if (!match || ["directory","downloads","jobs","login","p","settings","signup","subscriptions","turbo","videos","wallet","categories","browse","search"].includes(match[1].toLowerCase())) return "";
  return (twitch ? "https://www.twitch.tv/" : "https://kick.com/") + match[1].toLowerCase();
}
function youtubeChatUrl(raw) {
  let url; try { url = new URL(raw); } catch (_) { return ""; }
  if (url.protocol !== "https:" || url.username || url.password || (url.port && url.port !== "443") ||
      !["www.youtube.com", "youtube.com", "m.youtube.com"].includes(url.hostname.toLowerCase()) || url.pathname !== "/live_chat") return "";
  return url;
}
function youtubeChatId(raw) {
  const url = youtubeChatUrl(raw);
  if (!url) return "";
  const id = url.searchParams.get("v") || "";
  return /^[A-Za-z0-9_-]{11}$/.test(id) ? id : "";
}
function panel(value) {
  if (!value || typeof value !== "object" || typeof value.text !== "string") return {};
  const text=value.text.slice(0,800), native_emotes=[];
  for (const e of Array.isArray(value.native_emotes) ? value.native_emotes.slice(0,12) : []) {
    if (!e || !Number.isInteger(e.start) || !Number.isInteger(e.end) || e.start < 0 || e.end <= e.start ||
        e.end > text.length || typeof e.code !== "string" || text.slice(e.start,e.end) !== e.code || !Array.isArray(e.urls)) continue;
    let url; try { url=new URL(e.urls[0]); } catch (_) { continue; }
    if (url.protocol !== "https:" || url.username || url.password || (url.port && url.port !== "443") || url.href.length > 240) continue;
    native_emotes.push({start:e.start,end:e.end,code:e.code,urls:[url.href]});
  }
  return {text,name:typeof value.name === "string" ? value.name.slice(0,100) : "",native_emotes,
       options:typeof value.options === "string" ? value.options.slice(0,800) : "",
       state:["open","voted","ended","unavailable"].includes(value.state) ? value.state : "unavailable",
       choices:Array.isArray(value.choices) ? value.choices.slice(0,10).filter(c => c &&
         typeof c.id === "string" && /^[a-z0-9_-]{1,128}$/i.test(c.id) &&
         typeof c.label === "string" && c.label.length > 0 && c.label.length <= 100)
         .map(c => ({id:c.id,label:c.label})) : []};
}
function sendTo(endpoint, data) {
  if (endpoint.socket?.readyState === WebSocket.OPEN && endpoint.ready) endpoint.socket.send(JSON.stringify(data));
}
function send(data) { for (const endpoint of endpoints) sendTo(endpoint, data); }
function connectEndpoint(endpoint) {
  if (endpoint.socket || endpoint.retry || (!states.size && !liveStates.size)) return;
  let ws;
  try { ws = new WebSocket(`ws://127.0.0.1:${endpoint.port}/`); }
  catch (_) { endpoint.retry=setTimeout(()=>{endpoint.retry=null;connectEndpoint(endpoint);},3000); return; }
  endpoint.socket = ws;
  ws.onopen = () => ws.send(JSON.stringify({type:"hello", client}));
  ws.onmessage = event => {
    let data; try { data = JSON.parse(event.data); } catch (_) { return; }
    if (endpoint.socket !== ws) return;
    if (data.type === "browser-chat-result" && endpoint === desktop) {
      browserChatResponse(data); return;
    }
    if (data.type === "replay-available" && endpoint === desktop && desktop.browserReplay) {
      const tab = data.tab, url = states.get(tab)?.url;
      if (Number.isInteger(tab) && url && url === data.url) {
        confirmedReplays.set(tab, url);
        api.tabs.sendMessage(tab, {type:"browser-replay-available", url}, {frameId:0}).catch(() => {});
      }
      return;
    }
    if (data.type === "sync-request" && endpoint.ready) {
      for (const state of states.values()) sendTo(endpoint, {...state, seek:false});
      for (const state of liveStates.values()) sendTo(endpoint, state);
      for (const tab of new Set([...states.keys(), ...liveStates.keys()]))
        api.tabs.sendMessage(tab,{type:"sync-now"}).catch(()=>{});
      return;
    }
    if (data.type === "open-panel" && endpoint.ready) {
      const tab=data.tab, channel=typeof data.channel === "string" ? data.channel.toLowerCase() : "";
      if (!Number.isInteger(tab) || !/^[a-z0-9_]{1,25}$/.test(channel) ||
          !["poll","prediction"].includes(data.kind) || liveStates.get(tab)?.url !== "https://www.twitch.tv/"+channel) return;
      api.tabs.update(tab,{active:true}).then(info=>api.windows.update(info.windowId,{focused:true})).catch(()=>{});
      api.tabs.sendMessage(tab,{type:"open-panel",kind:data.kind,channel}).catch(()=>{});
      return;
    }
    if (data.type === "vote-poll" && endpoint.ready) {
      const tab=data.tab;
      const platform=data.platform || "twitch";
      const channel=typeof data.channel === "string" ? (platform === "youtube" ? data.channel : data.channel.toLowerCase()) : "";
      const request=typeof data.request === "string" ? data.request : "";
      const allowed=platform === "twitch" ? /^[a-z0-9_]{1,25}$/.test(channel) :
        platform === "kick" ? /^[a-z0-9_-]{1,80}$/.test(channel) :
        platform === "youtube" && /^[A-Za-z0-9_-]{11}$/.test(channel);
      if (!Number.isInteger(tab) || !allowed ||
          !/^[a-f0-9-]{36}$/i.test(request) || pendingVotes.has(request)) return;
      let ownsPoll=false;
      const finish = status => {
        pendingVotes.delete(request);
        if (ownsPoll) pendingPolls.delete(pollKey);
        sendTo(endpoint, {type:"poll-result",request,tab,status});
      };
      const pollKey=platform + ":" + tab + ":" + data.question;
      const state=liveStates.get(tab);
      const origin=platform === "kick" ? "https://kick.com/" : platform === "youtube" ?
        "https://www.youtube.com/watch?v=" : "https://www.twitch.tv/";
      if (!state || state.url !== origin+channel) { finish("tab_closed"); return; }
      const frame=youtubeFrames.get(tab);
      if (platform === "youtube" && (!frame || frame.video !== channel || Date.now()-frame.at > 5000)) {
        finish("tab_closed"); return;
      }
      const poll=state.chat?.poll;
      if (!poll || poll.text !== data.question) { finish("changed"); return; }
      if (poll.state === "ended") { finish("ended"); return; }
      if (poll.state === "voted") { finish("already_voted"); return; }
      if (poll.state !== "open" || !poll.choices?.some(c => c.id === data.choice && c.label === data.label)) {
        finish("unavailable"); return;
      }
      // Separate app windows can address the same tab; do not submit twice.
      if (pendingPolls.has(pollKey)) { sendTo(endpoint, {type:"poll-result",request,tab,status:"unavailable"}); return; }
      pendingVotes.add(request);
      pendingPolls.add(pollKey);
      ownsPoll=true;
      const message={type:"vote-poll",platform,channel,question:poll.text,choice:data.choice,label:data.label};
      const action=platform === "youtube" ? api.tabs.sendMessage(tab,message,{frameId:frame.frameId}) : api.tabs.sendMessage(tab,message);
      action
        .then(result => finish(["confirmed","already_voted","ended","changed","unavailable","uncertain"].includes(result?.status)
          ? result.status : "uncertain"), () => finish("uncertain"));
      return;
    }
    if (data.type === "place-prediction" && endpoint.ready) {
      const tab=data.tab, channel=typeof data.channel === "string" ? data.channel.toLowerCase() : "";
      const request=typeof data.request === "string" ? data.request : "";
      if (!Number.isInteger(tab) || !/^[a-z0-9_]{1,25}$/.test(channel) || !/^[a-f0-9-]{36}$/i.test(request) ||
          !Number.isInteger(data.points) || data.points < 1 || data.points > 250000 || pendingVotes.has(request)) return;
      const key="prediction:" + tab + ":" + data.question;
      const finish=status => {
        pendingVotes.delete(request); pendingPolls.delete(key);
        sendTo(endpoint, {type:"poll-result",request,tab,status});
      };
      const state=liveStates.get(tab), prediction=state?.chat?.prediction;
      if (!state || state.url !== "https://www.twitch.tv/" + channel) {
        sendTo(endpoint,{type:"poll-result",request,tab,status:"tab_closed"}); return;
      }
      if (!prediction || prediction.text !== data.question) {
        sendTo(endpoint,{type:"poll-result",request,tab,status:"changed"}); return;
      }
      if (prediction.state !== "open" || !prediction.choices?.some(c => c.id === data.choice && c.label === data.label) || pendingPolls.has(key)) {
        sendTo(endpoint,{type:"poll-result",request,tab,status:"unavailable"}); return;
      }
      pendingVotes.add(request); pendingPolls.add(key);
      api.tabs.sendMessage(tab,{type:"place-prediction",channel,question:prediction.text,choice:data.choice,label:data.label,points:data.points})
        .then(result => finish(["needs_confirmation","changed","unavailable","uncertain"].includes(result?.status) ? result.status : "uncertain"),
          () => finish("uncertain"));
      return;
    }
    if (data.type === "kick-role" && endpoint.ready) {
      const tab=data.tab, channel=typeof data.channel === "string" ? data.channel.toLowerCase() : "";
      const request=typeof data.request === "string" ? data.request : "";
      const username=typeof data.username === "string" ? data.username : "";
      const uid=typeof data.uid === "string" ? data.uid : "";
      if (!Number.isInteger(tab) || !/^[a-z0-9_-]{1,80}$/.test(channel) || !/^[a-f0-9-]{36}$/i.test(request) ||
          !/^[a-z0-9_]{1,25}$/i.test(username) || !/^[0-9]{1,20}$/.test(uid) ||
          !["mod","unmod","vip","unvip","og","unog"].includes(data.verb) || pendingVotes.has(request)) return;
      const key="kick-role:" + tab + ":" + username.toLowerCase();
      if (liveStates.get(tab)?.url !== "https://kick.com/" + channel) {
        sendTo(endpoint,{type:"poll-result",request,tab,status:"tab_closed"}); return;
      }
      if (pendingPolls.has(key)) { sendTo(endpoint,{type:"poll-result",request,tab,status:"unavailable"}); return; }
      pendingVotes.add(request); pendingPolls.add(key);
      const finish=status => {
        pendingVotes.delete(request); pendingPolls.delete(key);
        sendTo(endpoint,{type:"poll-result",request,tab,status});
      };
      api.tabs.sendMessage(tab,{type:"kick-role",platform:"kick",channel,username,uid,verb:data.verb})
        .then(result => finish(["confirmed","already_set","changed","unavailable","uncertain"].includes(result?.status) ? result.status : "uncertain"), () => finish("uncertain"));
      return;
    }
    if (data.type !== "ready") return;
    endpoint.ready = true;
    endpoint.browserChat = data.browserChat === true;
    endpoint.browserReplay = data.browserReplay === true;
    if (endpoint === desktop) pairingFailed = false;
    for (const state of states.values()) sendTo(endpoint, {...state, seek:true});
    for (const state of liveStates.values()) sendTo(endpoint, state);
  };
  ws.onerror = () => { endpoint.ready = false; };
  ws.onclose = () => {
    if (endpoint.socket !== ws) return;
    endpoint.socket = null; endpoint.ready = false;
    if (endpoint === desktop) {
      confirmedReplays.clear();
      for (const tab of browserChats.keys()) closeBrowserChat(tab);
    }
    if (states.size || liveStates.size) endpoint.retry = setTimeout(() => {
      endpoint.retry = null; connectEndpoint(endpoint);
    }, 3000);
  };
}
function connect() { for (const endpoint of endpoints) connectEndpoint(endpoint); }
function disconnectAll() {
  for (const endpoint of endpoints) {
    clearTimeout(endpoint.retry); endpoint.retry=null; endpoint.ready=false;
    if (endpoint.socket) { const ws=endpoint.socket; endpoint.socket=null; ws.onclose=null; ws.close(); }
  }
}
function closeTab(tab) {
  closeBrowserChat(tab);
  browserChatChoices.delete(tab);
  confirmedReplays.delete(tab);
  youtubeFrames.delete(tab);
  const hadVod = states.delete(tab), hadLive = liveStates.delete(tab);
  if (!hadVod && !hadLive) return;
  send({type:"closed", tab});
  if (!states.size && !liveStates.size) {
    disconnectAll();
  }
}
api.runtime.onMessage.addListener((message, sender, respond) => {
  if (message.type === "vod-status" && sender.url === api.runtime.getURL("popup.html")) {
    respond({status:status(), count:new Set([...states.keys(), ...liveStates.keys()]).size,
      replacementReady:desktop.ready && desktop.browserChat, pairingFailed,
      replaced:[...browserChats].some(([tab, chat]) => chat.ready && chat.rendered && showBrowserChat(tab, chat.url))}); return;
  }
  if (!sender.tab || !Number.isInteger(sender.tab.id)) return;
  const tab = sender.tab.id;
  if (message.type === "youtube-chat-state") {
    if (!Number.isInteger(sender.frameId) || sender.frameId <= 0) return;
    const frameUrl=youtubeChatUrl(sender.url), reportedUrl=youtubeChatUrl(message.url);
    if (!frameUrl || !reportedUrl || frameUrl.href !== reportedUrl.href) return;
    let video=youtubeChatId(sender.url);
    if (!video) {
      if (frameUrl.searchParams.has("v") || !frameUrl.searchParams.get("continuation")) return;
      const watch=liveUrl(message.referrer);
      if (!watch.startsWith("https://www.youtube.com/watch?v=")) return;
      video=watch.slice("https://www.youtube.com/watch?v=".length);
      if (message.video !== video) return;
    }
    const state=liveStates.get(tab);
    if (!state || state.url !== "https://www.youtube.com/watch?v=" + video ||
        (sender.tab.url && liveUrl(sender.tab.url) !== state.url)) return;
    const chat={available:true,poll:panel(message.poll)};
    youtubeFrames.set(tab,{video,frameId:sender.frameId,chat,at:Date.now()});
    const updated={...state,chat}; liveStates.set(tab,updated); send(updated); return;
  }
  if (sender.frameId !== 0) return;
  if (message.type === "browser-chat-probe" || message.type === "browser-chat-enable") {
    browserSettingsLoaded.then(() => {
      const knownReplay = confirmedReplays.get(tab);
      const replay = message.replay === true || (!!knownReplay && knownReplay === vodUrl(message.url));
      const url = chatUrl(message.url, replay);
      const sameOrigin = url && new URL(sender.url).origin === new URL(message.url).origin;
      if (!sameOrigin || (sender.tab.url && chatUrl(sender.tab.url, replay) !== url)) { respond({}); return; }
      if (message.type === "browser-chat-enable") {
        browserChatChoices.set(tab, {url, show:true});
        if (!browserChatSettings.browserChatCode || pairingFailed) {
          api.tabs.create({url:api.runtime.getURL("popup.html") + "#pair"}).catch(() => {});
          respond({setup:true}); return;
        }
      }
      if (chatState(tab, replay)?.url !== url || !desktop.ready || !desktop.browserChat || (replay && !desktop.browserReplay) ||
          pairingFailed || !browserChatSettings.browserChatCode) {
        closeBrowserChat(tab); respond({}); return;
      }
      let chat = browserChats.get(tab);
      const now = Date.now();
      if (chat && (chat.url !== url || chat.replay !== replay || [...chat.pending.values()].some(request => now - request.at > 55000) ||
          (chat.port && !chat.opened && now - chat.started > 10000))) {
        closeBrowserChat(tab); chat = null;
      }
      if (!chat && !showBrowserChat(tab, url)) { respond({}); return; }
      if (!chat) {
        chat = {session:crypto.randomUUID(), url, replay, ready:false, rendered:false, started:now, pending:new Map()};
        browserChats.set(tab, chat);
      }
      respond({session:chat.session, replay:chat.replay, visible:chat.ready && chat.rendered && showBrowserChat(tab, url) && now - chat.updated < 5000});
    }).catch(() => respond({}));
    return true;
  }
  if (message.type === "vod-close") { closeTab(tab); return; }
  if (message.type === "vod-end" || message.type === "live-end") {
    if (message.type === "live-end") youtubeFrames.delete(tab);
    else confirmedReplays.delete(tab);
    const chat = browserChats.get(tab);
    if (chat && chat.replay === (message.type === "vod-end")) closeBrowserChat(tab);
    const map = message.type === "vod-end" ? states : liveStates;
    if (map.delete(tab)) send({type:message.type === "vod-end" ? "vod-closed" : "live-closed", tab});
    if (!states.size && !liveStates.size) disconnectAll();
    return;
  }
  if (message.type === "live-state") {
    let pageOrigin, currentOrigin;
    try { pageOrigin=new URL(sender.url).origin; currentOrigin=new URL(message.url).origin; } catch (_) { return; }
    // Content scripts survive same-origin SPA navigation; sender.url can still
    // refer to the page on which the script was originally injected.
    const url=pageOrigin === currentOrigin ? liveUrl(message.url) : "";
    if (!url) return;
    if (browserChatChoices.has(tab) && browserChatChoices.get(tab).url !== url) browserChatChoices.delete(tab);
    if (browserChats.has(tab) && browserChats.get(tab).url !== url) closeBrowserChat(tab);
    const name=typeof message.name === "string" ? message.name.trim().slice(0,100) : "";
    const state={type:"live-state",tab,url,live:message.live === true && !!name,name};
    if ((url.startsWith("https://www.twitch.tv/") || url.startsWith("https://kick.com/")) && message.chat && typeof message.chat === "object") {
      const hype=panel(message.chat.hype);
      if (hype.text && message.chat.hype?.kind === "golden_kappa") hype.kind="golden_kappa";
      state.chat={available:message.chat.available === true,pin:panel(message.chat.pin),
        poll:panel(message.chat.poll),prediction:panel(message.chat.prediction),hype};
      youtubeFrames.delete(tab);
    } else if (url.startsWith("https://www.youtube.com/watch?v=")) {
      const frame=youtubeFrames.get(tab);
      if (frame && url === "https://www.youtube.com/watch?v=" + frame.video && Date.now()-frame.at <= 5000) state.chat=frame.chat;
      else youtubeFrames.delete(tab);
    } else {
      youtubeFrames.delete(tab);
    }
    liveStates.set(tab,state); connect(); send(state); return;
  }
  if (message.type !== "vod-state") return;
  let pageOrigin, currentOrigin;
  try { pageOrigin = new URL(sender.url).origin; currentOrigin = new URL(message.url).origin; } catch (_) { closeTab(tab); return; }
  const url = pageOrigin === currentOrigin ? vodUrl(message.url) : "", seconds = Number(message.seconds);
  if (!url || !Number.isFinite(seconds) || seconds < 0 || seconds > 604800 || typeof message.paused !== "boolean") {
    closeTab(tab); return;
  }
  const previous = states.get(tab);
  if (previous?.url !== url) confirmedReplays.delete(tab);
  if (browserChatChoices.has(tab) && browserChatChoices.get(tab).url !== url) browserChatChoices.delete(tab);
  if (browserChats.has(tab) && browserChats.get(tab).url !== url) closeBrowserChat(tab);
  const state = {type:"state", tab, url, seconds, paused:message.paused, seek:message.seek === true || previous?.url !== url};
  states.set(tab, state); connect(); send(state);
  if (state.seek) states.set(tab, {...state, seek:false});
});
api.tabs.onRemoved.addListener(closeTab);

api.tabs.onUpdated.addListener((tab, info) => { if (info.status === "loading") closeTab(tab); });
