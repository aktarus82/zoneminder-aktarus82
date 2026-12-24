'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = process.argv[2] || path.join(__dirname, '../..');

let passed = 0;
let failed = 0;
async function test(name, fn) {
  try {
    await fn();
    console.log('  ok ' + name);
    passed++;
  } catch (e) {
    console.error('  FAIL ' + name);
    console.error('    ' + (e.stack || e.message));
    failed++;
  }
}

async function scenario(monitors) {
  const markers = [];
  const els = {};
  const el = (id) => els[id] || (els[id] = {style: {}, innerHTML: '', classList: {add() {}}});
  const L = {
    fit: null,
    map: () => ({invalidateSize() {}, fitBounds(b) {
      L.fit = b;
    }}),
    latLng: (a, b) => ({a, b}),
    tileLayer: () => ({addTo() {}}),
    icon: (o) => o,
    marker: (ll, o) => {
      const m = {ll, o, addTo() {
        markers.push(m);
        return m;
      }, bindPopup(p) {
        m.popup = p;
        return m;
      }};
      return m;
    },
  };
  const ctx = {
    L, document: {getElementById: el}, console: {log() {}},
    location: {port: '', protocol: 'http:', host: 'zm'},
    ZM_OPT_GEOLOCATION_TILE_PROVIDER: 'x', ZM_OPT_GEOLOCATION_ACCESS_TOKEN: 't',
    serverId: 0, thisUrl: 'index.php', zmAuth: {appendTo: (u) => u},
  };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(root, 'web/js/Server.js'), 'utf8'), ctx);
  ctx.Servers = [new ctx.Server({Id: 0, Hostname: 'h', Protocol: 'http', PathToZMS: '/zms'})];
  ctx.Servers[0].getFromApi = () => Promise.resolve({json: () => Promise.resolve({monitors})});
  vm.runInContext(fs.readFileSync(path.join(root, 'web/js/Map.js'), 'utf8') + ';this.ZMMap = ZMMap', ctx);
  new ctx.ZMMap().addMonitors();
  await new Promise((r) => setTimeout(r, 20));
  return {markers, els, L};
}

const mon = (o, events = '3') => ({
  Monitor: Object.assign({Id: '1', Name: 'a', Latitude: '10.1', Longitude: '20.2', Width: 640, Height: 480, ServerId: null}, o),
  Monitor_Status: {CaptureFPS: '5', Status: 'Connected'},
  Event_Summary: {TotalEvents: events},
});

(async () => {
  const at = (id, lat, lon, status = 'Connected', events = '3') => {
    const m = mon({Id: id, Name: 'cam' + id, Latitude: lat, Longitude: lon}, events);
    m.Monitor_Status.Status = status;
    return m;
  };
  const icon = (marker) => marker.o.icon.iconUrl.match(/icon-(\w+)/)[1];

  await test('monitors in the same place share a pin that lists them all', async () => {
    const r = await scenario([at('1', '50.0', '6.0'), at('2', '50.0', '6.0'), at('3', '51.0', '6.0')]);
    assert.strictEqual(r.markers.length, 2);
    assert(r.markers[0].popup.includes('cam1') && r.markers[0].popup.includes('cam2'));
    assert(!r.markers[0].popup.includes('cam3'));
    assert(r.markers[1].popup.includes('cam3'));
    assert.strictEqual(r.L.fit.length, 2);
  });

  await test('monitors up to 10 m apart share a pin, further ones do not', async () => {
    // 0.00001 degrees of latitude is about 1.1 m
    let r = await scenario([at('1', '50.00000', '6.0'), at('2', '50.00008', '6.0')]);
    assert.strictEqual(r.markers.length, 1);
    r = await scenario([at('1', '50.00000', '6.0'), at('2', '50.00010', '6.0')]);
    assert.strictEqual(r.markers.length, 2);
    // 0.00012 degrees of longitude is 13 m at the equator, 6.7 m at 60 degrees north
    r = await scenario([at('1', '0.1', '6.0'), at('2', '0.1', '6.00012')]);
    assert.strictEqual(r.markers.length, 2);
    r = await scenario([at('1', '60.0', '6.0'), at('2', '60.0', '6.00012')]);
    assert.strictEqual(r.markers.length, 1);
  });

  await test('a shared pin shows its worst monitor, and every monitor is counted', async () => {
    let r = await scenario([at('1', '50', '6'), at('2', '50', '6', 'NotRunning', '4')]);
    assert.strictEqual(icon(r.markers[0]), 'disconnected');
    assert.strictEqual(r.els['progress-connected'].innerHTML, '50.00%');
    assert.strictEqual(r.els['progress-disconnected'].innerHTML, '50.00%');
    r = await scenario([at('1', '50', '6', 'NotRunning', '0'), at('2', '50', '6')]);
    assert.strictEqual(icon(r.markers[0]), 'error');
  });
  console.log('');
  console.log(passed + ' passed, ' + failed + ' failed');
  process.exit(failed ? 1 : 0);
})();
