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
const code = 'a'.repeat(64), frames = new Map(), calls = [], playback = [];
const server = http.createServer();
const anchor = {key:'twitch:creator', creator:'twitch:creator', name:'Creator', platform:'twitch', url:'https://www.twitch.tv/creator',
  headerText:'1,234 - 01:02:03 - Chess - Live title'};
const youtube = {key:'abcdefgh123', creator:'youtube:UC1234567890123456789012', name:'Creator Live', platform:'youtube',
  url:'https://www.youtube.com/watch?v=abcdefgh123'};
const kick = {key:'kick:creator', creator:'kick:creator', name:'Creator', platform:'kick', url:'https://kick.com/creator'};
const vods = new Map([
  ['https://www.twitch.tv/videos/12345', 'twitch'],
  ['https://www.youtube.com/watch?v=VODabcdefgh', 'youtube'],
  ['https://kick.com/creator/videos/01a1b308-7f68-76ba-83ad-c88cc3a54dcf', 'kick'],
]);
const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aHWMAAAAASUVORK5CYII=';
let pinText = 'Pinned Kappa';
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
    if (data.type === 'hello') { ws.send('{"type":"ready","browserChat":true,"browserReplay":true}'); return; }
    if (data.type === 'state' && vods.get(data.url) === 'youtube') {
      playback.push(data);
      ws.send(JSON.stringify({type:'replay-available',tab:data.tab,url:data.url})); return;
    }
    if (data.type !== 'browser-chat') return;
    calls.push(data);
    const {tab, session, request, url, op} = data;
    const reply = (status, body) => ws.send(JSON.stringify({type:'browser-chat-result', tab, session, request, status, body}));
    if (op === 'close') { frames.delete(tab); return; }
    if (op === 'open') {
      if (data.code !== code) { reply(401, {error:'Pair again on your PC.'}); return; }
      frames.set(tab, {session, url, linked:false, searches:0, replay:data.replay === true});
      reply(200, {ok:true});
      return;
    }
    const frame = frames.get(tab);
    if (!frame || frame.session !== session || frame.url !== url) { reply(403, {}); return; }
    const api = new URL(data.path, 'http://localhost');
    switch (api.pathname) {
    case '/api/config': reply(200, {language:'en', alertIcons:{prime:png}}); break;
    case '/api/state': {
      const replayPlatform = vods.get(url);
      const replay = frame.replay && replayPlatform;
      const source = replay ? {key:'vod:' + replayPlatform, name:'Creator archives', headerText:'VOD - Chess', platform:replayPlatform, readOnly:true} :
        url === anchor.url ? anchor : url === kick.url ? kick : url === youtube.url ? youtube : null;
      const sources = frame.linked && source === anchor ? [anchor, youtube, kick] : source ? [source] : [];
      const matches = source === anchor && !frame.linked ? [youtube].map(s => ({...s,key:s.creator})) : [];
      const reset = api.searchParams.get('after') === '0' || api.searchParams.get('revision') !== String(frame.revision || 1);
      reply(200, {sources, matches, searching:false, linked:sources.map(s => s.creator), anchor:source?.creator,
        live:!!source && !replay, replay:!!replay, ready:!!source,
        appearance:{message_font_size:13, username_font_size:12, show_timestamps:true},
        panels:source === anchor ? [{...panels[0],text:pinText,body:{...panels[0].body,text:pinText}}, ...panels.slice(1)] : [],
        messages:source && reset ? [
          {seq:1, source:source.key, name:'Viewer', color:'#91cbff', time:replay ? '0:01:15' : '12:00', text:replay ? 'Replay message' : 'Live message'},
          {seq:2, source:source.key, name:'Prime member', special:'alert', alertKind:'prime', text:'Prime subscription'},
        ] : [],
        reset, after:source ? 2 : 0, revision:frame.revision || 1});
      break;
    }
    case '/api/link': frame.linked = true; frame.revision = 2; reply(200, {ok:true}); break;
    case '/api/discover': ++frame.searches; reply(200, {ok:true,searching:false}); break;
    case '/api/completion': {
      const prefix = api.searchParams.get('prefix');
      const choices = ['Kappa', 'KappaPride'].filter(name => name.toLowerCase().startsWith(prefix.toLowerCase()));
      reply(200, {suggestions:choices.map(name => ({name,url:'https://static-cdn.jtvnw.net/emoticons/v2/25/default/dark/3.0'}))});
      break;
    }
    case '/api/predict': reply(200, {status:'needs_confirmation'}); break;
    case '/api/vote': reply(200, {status:'confirmed'}); break;
    default: reply(404, {});
    }
  });
});

const original = '<span id="original-chat">Original chat</span>';
const label = 'iframe[title="YT-Chatterino chat"]';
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
      await context.route(pattern, route => {
        const platform = vods.get(route.request().url());
        const video = '<video controls style="width:480px;height:270px"></video>';
        const media = platform === 'youtube' ? '<div id="movie_player" class="ad-showing">' + video + '</div>' : platform ? video : '';
        const siteChat = platform === 'kick' ? '' : markup;
        return route.fulfill({contentType:'text/html',body:style + siteChat + media});
      });
    }
    await context.route('https://static-cdn.jtvnw.net/**', route =>
      route.fulfill({contentType:'image/png', body:Buffer.from(png.split(',')[1],'base64')}));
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
    assert.equal(await chat.locator('.stream-title > span:last-child').innerText(), anchor.headerText);
    assert.equal(await chat.locator('html').evaluate(el => getComputedStyle(el).backgroundColor), 'rgb(0, 0, 0)');
    assert.equal(await chat.locator('.event-icon').getAttribute('src'), png);
    const input = chat.locator('#message');
    await input.fill('Kap');
    const suggestion = chat.getByRole('option',{name:'Kappa',exact:true});
    await suggestion.waitFor();
    assert(await suggestion.locator('img').getAttribute('src'));
    await input.press('ArrowDown');
    await input.press('Tab');
    assert.equal(await input.inputValue(), 'KappaPride ');
    await input.press('Tab');
    assert.equal(await input.inputValue(), 'Kappa ');
    await input.fill('');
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
    await chat.getByRole('button',{name:'Chat actions'}).click();
    await chat.getByRole('button',{name:'Live channels'}).click();
    await chat.getByRole('button',{name:'Search again'}).click();
    await chat.getByRole('button',{name:'Search again'}).click();
    assert.equal(calls.filter(call => call.path === '/api/discover').length, 2);
    await chat.getByRole('button',{name:'Link',exact:true}).click();
    await chat.locator('#channel option').nth(2).waitFor({state:'attached'});
    assert.equal(await chat.locator('#channel option').count(), 3);
    await chat.locator('#related-close').click();

    const frameUrl = await page.locator(label).getAttribute('src');
    const opened = calls.filter(call => call.op === 'open').length;
    await chat.getByRole('button',{name:'Chat actions'}).click();
    await chat.getByRole('button',{name:'Website chat'}).click();
    await page.locator(label).waitFor({state:'hidden'});
    await page.locator('#original-chat').waitFor({state:'visible'});
    pinText = 'Pinned Kappa updated while hidden';
    await chat.getByText('updated while hidden', {exact:false}).waitFor({state:'attached'});
    await page.getByRole('button',{name:'YT-Chatterino',exact:true}).click();
    await page.locator(label).waitFor({state:'visible',timeout:1800});
    assert.equal(await page.locator(label).getAttribute('src'), frameUrl);
    assert.equal(calls.filter(call => call.op === 'open').length, opened);
    for (const heading of ['Pinned message','Golden Kappa Train','What next?','Will they win?'])
      assert(await chat.getByText(heading).isVisible());

    await page.evaluate(() => history.pushState(null,'','/offline'));
    await page.locator(label).waitFor({state:'hidden'});
    await page.locator('#original-chat').waitFor({state:'visible'});
    for (const url of [youtube.url, kick.url]) {
      await page.goto(url);
      await page.locator(label).waitFor({state:'visible'});
      await page.frameLocator(label).getByText('Live message').waitFor();
    }
    for (const [url, platform] of vods) {
      await page.goto(url);
      if (platform === 'youtube') {
        await page.getByRole('button',{name:'YT-Chatterino',exact:true}).waitFor();
        assert.equal(playback.length, 0);
        await page.locator('#movie_player').evaluate(el => el.classList.remove('ad-showing'));
      }
      await page.locator(label).waitFor({state:'visible'});
      const replay = page.frameLocator(label);
      await replay.getByText('Replay message').waitFor();
      assert.equal(await replay.locator('.stream-title > span:last-child').innerText(), 'VOD - Chess');
      assert.equal(await replay.locator('#send-form').isVisible(), false);
      assert.equal(await replay.locator('#engagements').isVisible(), false);
      assert(calls.some(call => call.op === 'open' && call.replay && call.url === url), platform);
    }
    await worker.evaluate(() => chrome.storage.local.set({replaceLiveChat:false}));
    await page.goto(anchor.url);
    assert.equal(await page.locator(label).count(), 0);
    await page.getByRole('button',{name:'YT-Chatterino',exact:true}).click();
    await page.frameLocator(label).getByText('Live message').waitFor();
    assert.equal(await worker.evaluate(() => chrome.storage.local.get('replaceLiveChat').then(data => data.replaceLiveChat)), false);
    console.log('PASS: desktop styling and icons, visual emote completion, repeat search, warm engagement, on-page activation and three read-only VOD layouts');
  } finally {
    if (context) await context.close();
    await new Promise(resolve => server.close(resolve));
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
