'use strict';

// linked_monitors_valid() must accept what MonitorLinkExpression::parse() in
// src/zm_monitorlink_expression.cpp accepts, and refuse the rest.

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.join(__dirname, '../..');
const ctx = vm.createContext({console: console});
vm.runInContext(fs.readFileSync(path.join(root, 'web/js/MonitorLinkExpression.js'), 'utf8'), ctx);

const valid = ['', '  ', '1', '1:2', '(1)', '1|2', '1,2', '(1|2)&3', '((1|2)&3)|4', '(1&(2|3))',
  '1,2,', '1,,2', ',1,2', '(1,),2', '(1) | (2)', '( 1 )', ' 1 , 2 '];
const invalid = ['(1|2', '1|2)', '1|', '&1', '1||2', '1&|2', '()', '&', ',', '(1)(2)', '1(2)', ')1(', '((1|2)', '1,|2'];

for (const expr of valid) assert.strictEqual(ctx.linked_monitors_valid(expr), true, 'valid: "' + expr + '"');
for (const expr of invalid) assert.strictEqual(ctx.linked_monitors_valid(expr), false, 'invalid: "' + expr + '"');

// The monitor form refuses to save an invalid expression
const form = fs.readFileSync(path.join(root, 'web/skins/classic/views/js/monitor.js.php'), 'utf8');
const check = form.match(/if \( (form\.elements\['newMonitor\[LinkedMonitors\]'\] && .*) \)\n\s*errors\[errors\.length\] = .*BadLinkedMonitors/);
assert(check, 'validateForm() checks LinkedMonitors');
const refused = (value) => vm.runInContext(check[1],
    Object.assign(ctx, {form: {elements: value === null ? {} : {'newMonitor[LinkedMonitors]': {value}}}}));
assert(refused('(1|2'));
assert(!refused('(1|2)'));
assert(!refused(null), 'a form without the field is not refused');

console.log((valid.length + invalid.length + 4) + ' passed, 0 failed');
