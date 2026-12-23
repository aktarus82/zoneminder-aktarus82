'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const file = process.argv[2] ||
  path.join(__dirname, '../../web/skins/classic/views/js/console.js');
const src = fs.readFileSync(file, 'utf8');

function load(canCreateMonitors) {
  const state = {selections: [], options: null, link: null, modal: null};
  const stub = {
    bootstrapTable(cmd) {
      if (cmd === 'getSelections') return state.selections;
      if (typeof cmd === 'object') state.options = cmd;
      return stub;
    },
    on: () => stub, find: () => stub, parent: () => stub, sortable: () => stub,
    ready() {}, show() {}, each() {}, attr() {}, length: 0,
  };
  const sandbox = {
    $j: () => stub,
    document: {
      createElement: () => (state.link = {click() {}}),
      body: {appendChild() {}, removeChild() {}},
    },
    window: {}, thisUrl: '/zm/index.php', getCookie: () => 'x', consoleRefreshTimeout: 0,
    showDonatePopup: false, icons: {}, setInterval() {}, console, canCreateMonitors,
    getModal: (id) => (state.modal = id),
  };
  vm.createContext(sandbox);
  vm.runInContext(src, sandbox);
  sandbox.initPage();
  state.buttons = state.options.buttons();
  return state;
}

const admin = load(true);
admin.buttons.exportMonitors.event();
assert.strictEqual(admin.link.href, '/zm/index.php?request=console&task=export', 'no selection exports all');

admin.selections = [{_id: 4}, {_id: 7}];
admin.buttons.exportMonitors.event();
assert.strictEqual(admin.link.href, '/zm/index.php?request=console&task=export&mids[]=4&mids[]=7',
    'a selection exports those monitors');

admin.buttons.importMonitors.event();
assert.strictEqual(admin.modal, 'importMonitors', 'Import opens its dialog');

assert.strictEqual('importMonitors' in load(false).buttons, false,
    'no Import button for a user who cannot create monitors');

console.log('ok console export and import buttons');
