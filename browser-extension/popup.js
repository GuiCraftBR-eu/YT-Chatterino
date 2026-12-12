const api = globalThis.browser || globalThis.chrome;
const statusLabel = document.getElementById("status");
const pt = (navigator.language || "").toLowerCase().startsWith("pt");
const replace = document.getElementById("replace-chat"), form = document.getElementById("pair-browser");
const input = document.getElementById("browser-code"), forget = document.getElementById("forget-code");
const pairStatus = document.getElementById("pair-status");
const fromSite = location.hash === "#pair";
let hasCode = false;
const translations = {"Waiting for the app":"Aguardando o aplicativo", "Connecting…":"Conectando…",
  "Connected":"Conectado", "Waiting for a stream":"Aguardando uma transmissão"};
if (pt) {
  document.documentElement.lang = "pt-BR";
  document.getElementById("intro").textContent = "Abra uma live ou VOD compatível no navegador e selecione o chat pelo botão + no YT-Chatterino.";
  document.getElementById("privacy").textContent = "Os endereços, o estado de reprodução e os painéis ficam neste computador. No modo de substituição, o aplicativo pareado fornece o chat e usa as contas conectadas para realizar ações.";
  document.getElementById("replace-label").textContent = "Substituir automaticamente chat ao vivo e replay de VOD";
  document.getElementById("pair-help").textContent = "No aplicativo, abra Configuração da extensão e escolha Parear chat do navegador. Cole o código aqui e mantenha o aplicativo aberto.";
  document.getElementById("code-label").textContent = "Código de pareamento";
  document.getElementById("save-code").textContent = "Salvar código";
  forget.textContent = "Esquecer código";
}
async function loadSettings() {
  const settings = await api.storage.local.get(["replaceLiveChat", "browserChatCode"]);
  replace.checked = settings.replaceLiveChat === true;
  form.hidden = !replace.checked && !fromSite;
  hasCode = !!settings.browserChatCode;
  forget.hidden = !hasCode;
}
replace.addEventListener("change", async () => {
  await api.storage.local.set({replaceLiveChat:replace.checked});
  await loadSettings(); await refresh();
});
form.addEventListener("submit", async event => {
  event.preventDefault();
  const code = input.value.trim().toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(code)) return;
  await api.storage.local.set({browserChatCode:code});
  input.value = "";
  await loadSettings(); await refresh();
});
forget.addEventListener("click", async () => {
  await api.storage.local.remove("browserChatCode");
  await loadSettings(); await refresh();
});
async function refresh() {
  const result = await api.runtime.sendMessage({type:"vod-status"});
  const state = result?.status || "Waiting for a stream";
  statusLabel.textContent = (pt ? (translations[state] || state) : state) + (result?.count ? ` · ${result.count}` : "");
  pairStatus.textContent = !hasCode ? "" : result?.pairingFailed
    ? (pt ? "Código recusado. Gere outro código no aplicativo." : "Code rejected. Generate a new code in the desktop app.")
    : result?.replaced ? (pt ? "Chat do navegador ativo." : "Replacement chat is active.")
    : result?.replacementReady ? (pt ? "Código salvo. Aguardando o chat." : "Code saved. Waiting for chat.")
    : (pt ? "Código salvo. Abra o YT-Chatterino 2.6.3 e uma live ou VOD." : "Code saved. Open YT-Chatterino 2.6.3 and a stream or VOD.");
}
loadSettings().then(refresh).catch(() => {}); setInterval(() => refresh().catch(() => {}), 1000);
