const status = document.querySelector('#status');
// Full-screen notice with one button; pages without the #fail block fall back to the status line.
const fail = (message, label = 'Retry', action = () => location.reload()) => {
  const box = document.querySelector('#fail');
  status.textContent = box ? '' : message;
  if (!box) return;
  box.querySelector('p').textContent = message;
  Object.assign(box.querySelector('button'), {textContent: label, onclick: action});
  box.hidden = false;
};
(async () => {
  if (!window.RufflePlayer || typeof WebAssembly !== 'object')
    return fail('The game engine could not be loaded. Check your connection, or use a current Chrome, Edge or Firefox.');
  if (matchMedia('(pointer: coarse) and (hover: none)').matches)
    fail("Monetary's Realm needs a keyboard and mouse. Open it on a computer.", 'Continue anyway', () => { document.querySelector('#fail').hidden = true; });
  // IIS answers 502 while the game server process is down.
  fetch('/health', {cache: 'no-store'}).then(r => r.status === 502 && Promise.reject()).catch(() => fail('The server is offline or restarting. Try again in a minute.'));
  const player = window.RufflePlayer.newest().createPlayer();
  document.querySelector('#client').append(player);
  // Ruffle draws its own crash page inside the player; ours has a retry and a contact.
  if (player.shadowRoot) new MutationObserver(() => {
    if (player.shadowRoot.querySelector('#panic')) fail('The game could not be loaded. The server may be restarting.');
  }).observe(player.shadowRoot, {childList: true, subtree: true});
  const focus = () => player.focus({preventScroll: true});
  window.addEventListener('focus', focus);
  // Deferred: focusing inside Ruffle's own callback makes its focus handler fail, and it then ignores every key.
  const ready = () => { status.textContent = ''; setTimeout(focus); };
  player.addEventListener('loadedmetadata', ready);
  setTimeout(() => { if (status.textContent) status.textContent = 'Still loading. The server is busy, please wait…'; }, 12000);
  const heldKeys = new Map();
  player.addEventListener('keydown', event => heldKeys.set(event.code, event));
  player.addEventListener('keyup', event => heldKeys.delete(event.code));
  const releaseKeys = () => {
    const keys = [...heldKeys.values()];
    heldKeys.clear();
    for (const event of keys) window.dispatchEvent(new KeyboardEvent('keyup', event));
  };
  // Ruffle ignores key-up after losing focus, so release before its focusout handler runs.
  player.addEventListener('focusout', event => {
    if (!player.contains(event.relatedTarget)) releaseKeys();
  }, true);
  window.addEventListener('blur', releaseKeys);
  const accountEndpoint = new URL('/legacy-api/', location.href).href;
  const audioEndpoint = new URL('/sfx/', location.href).href;
  const socketEndpoint = new URL('/game', location.href);
  socketEndpoint.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
  const movies = {game: '/client.swf', editor: '/native-texture-editor.swf'};
  const mode = document.querySelector('#client').dataset.mode;
  if (!Object.hasOwn(movies, mode)) throw new Error(`Unknown client mode: ${mode}`);
  if (mode === 'game') {
    // Random key linking this page's augment card overlay (server /panel.js) to its game socket.
    const key = Array.from(window.crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join('');
    socketEndpoint.searchParams.set('panel', key);
    window.rotmgPanelKey = key;
  }
  // Options > Graphics > Hardware Acceleration (client-mods Mods.as) saves its choice in the MRGraphics
  // SharedObject, which Ruffle keeps base64-encoded in localStorage; Off draws with the CPU canvas renderer.
  const cpuOnly = (() => {
    try {
      const key = Object.keys(localStorage).find(k => k.split('/').pop() === 'MRGraphics');
      return key !== undefined && atob(localStorage.getItem(key)).includes('MR_RENDER_CPU');
    } catch {
      return false;
    }
  })();
  await player.ruffle().load({
    url: movies[mode],
    autoplay:'on',unmuteOverlay:'hidden',preferredRenderer:cpuOnly ? 'canvas' : 'wgpu-webgl',
    splashScreen:false,contextMenu:'off',
    logLevel:location.search.includes('debug') ? 'info' : 'warn',openUrlMode:'deny',allowScriptAccess:false,
    socketProxy:[{host:'127.0.0.1',port:2050,proxyUrl:socketEndpoint.href}],
    urlRewriteRules:[
      [/^https?:\/\/127\.0\.0\.1:8080\/(?=(?:char|account|fame|guild|log|picture)\/)/,accountEndpoint],
      [/^https?:\/\/realmofthemadgod\.appspot\.com\/sfx\//,audioEndpoint],
      [/^https?:\/\/ssl\.google-analytics\.com\/__utm\.gif/,new URL('/__utm.gif', location.href).href]
    ]
  });
  // In case this Ruffle build never reports the movie's metadata.
  setTimeout(ready, 20000);
})().catch(error => {
  fail('The game could not be started.');
  console.error(error);
});
