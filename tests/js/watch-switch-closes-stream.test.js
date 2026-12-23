'use strict';

// Switching monitors replaced the zms <img> while it was still loading. If zms
// missed CMD_QUIT the connection stayed open, and after six of them the browser
// had none left to load any page from the server.

const assert = require('assert');
const {loadWatch, runner} = require('./watch-sandbox.js');

const {test, done} = runner();

function load(overrides) {
  const g = loadWatch(Object.assign({
    URL,
    zmPanZoom: {action() {}, init() {}},
    monitorData: [{id: 1, name: 'One', streamHTML: 'new'}, {id: 2, name: 'Two', streamHTML: 'new'}],
  }, overrides));
  g.eventListTable = {bootstrapTable() {}};
  ['controlWhatDisplay', 'applyMonitorControllable', 'streamPrepareStart', 'observeStreamElements']
      .forEach((name) => g[name] = () => {});
  return g;
}

function makeDocument(monitorDiv) {
  const link = {classList: {add() {}, remove() {}}};
  return {
    getElementById: (id) => (id === 'monitor' ? monitorDiv :
      id.startsWith('nav-item-cycle') ? {querySelector: () => link} : null),
    querySelector: () => ({removeEventListener() {}}),
    querySelectorAll: () => [],
    addEventListener() {},
    location: {href: 'http://localhost/zm/index.php?view=watch&mid=1'},
  };
}

function switchFrom(nodeName) {
  const log = [];
  const g = load({
    history: {pushState() {}, replaceState() {}},
    document: makeDocument({classList: {add() {}}, set innerHTML(html) {
      log.push('replaced');
    }}),
  });
  const element = {nodeName, removeAttribute: (name) => log.push('removed ' + name)};
  g.monitorStream = {kill: () => log.push('kill'), getElement: () => element, destroyVolumeSlider() {}};
  g.streamReStart(1, 2);
  return log;
}

test('the old zms image stops loading after CMD_QUIT and before it is replaced', () => {
  assert.deepStrictEqual(switchFrom('IMG'), ['kill', 'removed src', 'replaced']);
});

test('other players are left to kill()', () => {
  assert.deepStrictEqual(switchFrom('VIDEO-STREAM'), ['kill', 'replaced']);
});

done();
