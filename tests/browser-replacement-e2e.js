// Run the unpacked extension end to end against a scoped, isolated app bridge.
const {chromium} = require('playwright');
const Faye = require('faye-websocket');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');

const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'ytchat-replacement-'));
const extension = path.join(temp, 'extension');
fs.cpSync(path.resolve('browser-extension'), extension, {recursive:true});
const background = path.join(extension, 'background.js');
fs.writeFileSync(background, fs.readFileSync(background, 'utf8').replace('[37367, 37368]', '[38496, 38497]'));
const code = 'a'.repeat(64), frames = new Map(), calls = [];
const server = http.createServer();
const anchor = {key:'twitch:creator', creator:'twitch:creator', name:'Creator', platform:'twitch', url:'https://www.twitch.tv/creator'};
const youtube = {key:'abcdefgh123', creator:'youtube:UC1234567890123456789012', name:'Creator Live', platform:'youtube',
  url:'https://www.youtube.com/watch?v=abcdefgh123'};
const kick = {key:'kick:creator', creator:'kick:creator', name:'Creator', platform:'kick', url:'https://kick.com/creator'};
const panels = [
  {source:anchor.key, kind:'pin', name:'Moderator', text:'Pinned Kappa', body:{text:'Pinned Kappa', emotes:[
    {name:'Kappa', url:'https://static-cdn.jtvnw.net/emoticons/v2/25/default/dark/3.0', start:7, end:12}]}},
  {source:anchor.key, kind:'hype', golden:true, text:'Level 2', options:'220/1000'},
  {source:anchor.key, kind:'poll', text:'What next?', state:'open', choices:[{id:'1', label:'Chess'}]},
  {source:anchor.key, kind:'prediction', text:'Will they win?', state:'open', choices:[{id:'outcome-0', label:'Yes'}]},
];
server.on('upgrade', (req, socket, head) => {
  if (!Faye.isWebSocket(req)) { socket.destroy(); return; }
  const ws = new Faye(req, socket, head);
  ws.on('message', event => {
    const data = JSON.parse(event.data);
    if (data.type === 'hello') { ws.send('{"type":"ready","browserChat":true}'); return; }
    if (data.type !== 'browser-chat') return;
    calls.push(data);
    const {tab, session, request, url, op} = data;
    const reply = (status, body) => ws.send(JSON.stringify({type:'browser-chat-result', tab, session, request, status, body}));
    if (op === 'close') { frames.delete(tab); return; }
    if (op === 'open') {
      if (data.code !== code) { reply(401, {error:'Pair again on your PC.'}); return; }
      frames.set(tab, {session, url, linked:false});
      reply(200, {ok:true});
      return;
    }
    const frame = frames.get(tab);
    if (!frame || frame.session !== session || frame.url !== url) { reply(403, {}); return; }
    const api = new URL(data.path, 'http://localhost');
    switch (api.pathname) {
    case '/api/config': reply(200, {language:'en'}); break;
    case '/api/state': {
      const source = url === anchor.url ? anchor : url === kick.url ? kick : url === youtube.url ? youtube : null;
      const sources = frame.linked && source === anchor ? [anchor, youtube, kick] : source ? [source] : [];
      const matches = source === anchor && !frame.linked ? [youtube].map(s => ({...s,key:s.creator})) : [];
      reply(200, {sources, matches, searching:false, linked:sources.map(s => s.creator), anchor:source?.creator,
        live:!!source, panels:source === anchor ? panels : [],
        messages:source ? [{seq:1, source:source.key, name:'Viewer', color:'#91cbff', text:'Live message'}] : [],
        reset:true, after:source ? 1 : 0, revision:1});
      break;
    }
    case '/api/link': frame.linked = true; reply(200, {ok:true}); break;
    case '/api/predict': reply(200, {status:'needs_confirmation'}); break;
    case '/api/vote': reply(200, {status:'confirmed'}); break;
    default: reply(404, {});
    }
  });
});

const original = '<span id="original-chat">Original chat</span>';
const label = 'iframe[title="YT-Chatterino live chat"]';
const style = '<style>.site-chat { width:340px; height:620px; border:1px solid }</style>';

(async () => {
  await new Promise(resolve => server.listen(38496, '127.0.0.1', resolve));
  let context;
  try {
    context = await chromium.launchPersistentContext(path.join(temp,'profile'), {
      headless:true, channel:'chromium', args:[`--disable-extensions-except=${extension}`, `--load-extension=${extension}`]
    });
    const [worker] = context.serviceWorkers().length ? context.serviceWorkers() : [await context.waitForEvent('serviceworker')];
    const routes = [
      ['https://www.twitch.tv/**', '<div data-a-target="right-column-chat-bar" style="width:0;height:600px"></div>' +
        '<div data-test-selector="chat-room-component-layout" class="site-chat">' + original + '</div>'],
      ['https://www.youtube.com/**', '<ytd-live-chat-frame style="display:block" id="chat" class="site-chat">' + original + '</ytd-live-chat-frame>'],
      ['https://kick.com/**', '<aside id="channel-chatroom" class="site-chat">' + original + '</aside>'],
    ];
    for (const [pattern, markup] of routes) {
      await context.route(pattern, route => route.fulfill({contentType:'text/html',body:style + markup}));
    }
    const page = await context.newPage();
    await page.goto(anchor.url);
    await page.locator('#original-chat').waitFor();
    assert.equal(await page.locator(label).count(), 0);
    await worker.evaluate(() => chrome.storage.local.set({replaceLiveChat:true,browserChatCode:'b'.repeat(64)}));
    for (let i = 0; i < 50 && !calls.some(call => call.op === 'open'); ++i)
      await new Promise(resolve => setTimeout(resolve, 100));
    assert(calls.some(call => call.op === 'open' && call.code !== code));
    assert.equal(await page.locator(label).isVisible(), false);
    await worker.evaluate(code => chrome.storage.local.set({browserChatCode:code}), code);
    await page.locator(label).waitFor({state:'visible'});
    const chat = page.frameLocator(label);
    await chat.getByText('Live message').waitFor();
    await chat.getByText('Pinned message').waitFor();
    await chat.locator('.engagement.pin img[alt="Kappa"]').waitFor();
    await chat.getByText('Golden Kappa Train').waitFor();
    await chat.getByText('Will they win?').waitFor();
    await chat.getByRole('button', {name:'Vote', exact:true}).click();
    await chat.getByText('Vote confirmed.').waitFor();
    assert.equal(calls.find(call => call.path === '/api/vote').body.source, anchor.key);
    await chat.getByLabel('Channel Points').fill('25');
    await chat.getByRole('button', {name:'Predict', exact:true}).click();
    await chat.getByRole('button', {name:'Confirm', exact:true}).click();
    await chat.getByText('Check the website chat to confirm the result.').waitFor();
    assert.equal(calls.find(call => call.path === '/api/predict')?.body.points, 25);
    await chat.getByRole('button',{name:'Live channels'}).click();
    await chat.getByRole('button',{name:'Link',exact:true}).click();
    await chat.locator('#channel option').nth(2).waitFor({state:'attached'});
    assert.equal(await chat.locator('#channel option').count(), 3);
    await chat.locator('#related-close').click();

    await page.evaluate(() => history.pushState(null,'','/offline'));
    await page.locator(label).waitFor({state:'hidden'});
    await page.locator('#original-chat').waitFor({state:'visible'});
    for (const url of [youtube.url, kick.url]) {
      await page.goto(url);
      await page.locator(label).waitFor({state:'visible'});
      await page.frameLocator(label).getByText('Live message').waitFor();
    }
    await page.frameLocator(label).getByRole('button',{name:'Website chat'}).click();
    await page.locator(label).waitFor({state:'detached'});
    await page.locator('#original-chat').waitFor({state:'visible'});
    await worker.evaluate(() => chrome.storage.local.set({replaceLiveChat:false}));
    await page.goto(anchor.url);
    assert.equal(await page.locator(label).count(), 0);
    console.log('PASS: opt-in, authenticated desktop bridge, mixed roster, pinned emotes, Golden Kappa, vote, prediction, and website chat restoration on all three platforms');
  } finally {
    if (context) await context.close();
    await new Promise(resolve => server.close(resolve));
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
