'use strict';

// Switching monitors added a history entry each time, but nothing on the page
// handles popstate. Back then changed the address and nothing else, once for
// every monitor the page had shown.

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

test('switching monitors updates the address without adding history entries', () => {
  const entries = ['?view=console', '?view=watch&mid=1'];
  const g = load({
    document: makeDocument({classList: {add() {}}, innerHTML: ''}),
    history: {
      pushState: (state, title, url) => entries.push(new URL(url).search),
      replaceState: (state, title, url) => entries.splice(-1, 1, new URL(url).search),
    },
  });
  g.monitorStream = false;
  g.streamReStart(1, 2);
  g.streamReStart(2, 1);
  g.streamReStart(1, 2);
  assert.deepStrictEqual(entries, ['?view=console', '?view=watch&mid=2']);
});

done();
