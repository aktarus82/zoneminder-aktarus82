//
// ZoneMinder MonitorLink Expression
// Copyright (C) 2022 ZoneMinder Inc
//
// This program is free software; you can redistribute it and/or
// modify it under the terms of the GNU General Public License
// as published by the Free Software Foundation; either version 2
// of the License, or (at your option) any later version.
//
// This program is distributed in the hope that it will be useful,
// but WITHOUT ANY WARRANTY; without even the implied warranty of
// MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
// GNU General Public License for more details.
//
// You should have received a copy of the GNU General Public License
// along with this program; if not, write to the Free Software
// Foundation, Inc., 51 Franklin Street, Fifth Floor, Boston, MA 02110-1301 USA.
//

function tokenize(expr) {
  const tokens = [];

  let first_index = 0;
  let second_index = 0;
  while (second_index < expr.length) {
    const character = expr.at(second_index);

    if (character == '&' || character == '|' || character == ',') {
      if (first_index != second_index) {
        tokens[tokens.length] = {type: 'link', value: expr.substring(first_index, second_index)};
      }
      tokens[tokens.length] = {type: character, value: character};
      first_index = second_index+1;
    } else if (character == '(' || character == ')') {
      if (first_index != second_index) {
        tokens[tokens.length] = {type: 'link', value: expr.substring(first_index, second_index)};
      }
      // Now check for repeats
      let third = second_index+1;

      for (; third<expr.length; third++) {
        if (expr.at(third) != character) break;
      }
      if (third != second_index+1) {
        tokens[tokens.length] = {type: character, value: expr.substring(second_index, third)};
      } else {
        tokens[tokens.length] = {type: character, value: character};
      }
      first_index = third;
      second_index = third - 1;
    }
    second_index++;
  } // end for second_index

  if (second_index) {
    if (second_index != first_index) {
      tokens[tokens.length] = {type: 'link', value: expr.substring(first_index, second_index)};
    }
  }
  return tokens;
}

function count_terms(tokens) {
  let term_count = 0;
  for (let i=0; i<tokens.length; i++) {
    if (tokens[i].type == 'link') term_count++;
  }
  return term_count;
}

// Monitor and zone names are user text, so the option text is set as text, not HTML.
function add_option(select, value, text) {
  select.append($j('<option></option>').val(value).text(text));
}

function expr_to_ui(expr, container) {
  container.html('');
  const tokens = tokenize(expr);
  //const term_count = count_terms(tokens);
  let brackets = 0;
  const used_monitorlinks = [];

  // Every monitorlink should have possible parenthesis on either side of it
  if (tokens.length > 3) {
    if (tokens[0].type != '(') {
      tokens.unshift({type: '(', value: ''});
    }
    if (tokens[tokens.length-1].type != ')') {
      tokens.push({type: ')', value: ''});
    }
    for (let token_index = 1; token_index < tokens.length-1; token_index++) {
      const token = tokens[token_index];

      if (token.type == 'link') {
        if (tokens[token_index-1].type != '(' && tokens[token_index-1].type != ')') {
          console.log("Adding () before ", token, token_index);
          tokens.splice(token_index, 0, {type: '()', value: ''});
          token_index ++;
        }
        if (tokens[token_index+1].type != '(' && tokens[token_index+1].type != ')') {
          console.log("Adding () after ", token, token_index);
          tokens.splice(token_index+1, 0, {type: '()', value: ''});
          token_index ++;
        }
        brackets++;
        used_monitorlinks.push(token.value);
      }
    } // end foreach token
  }
  brackets --;
  // Offer at least as many brackets as the expression already has in a row
  for (let i = 0; i < tokens.length; i++) {
    if ((tokens[i].type == '(' || tokens[i].type == ')') && tokens[i].value.length > brackets) {
      brackets = tokens[i].value.length;
    }
  }

  for (let token_index = 0; token_index < tokens.length; token_index++) {
    const token = tokens[token_index];

    if (token.type == 'link') {
      const select = $j('<select></select>');
      for ( monitor_id in monitors ) {
        const monitor = monitors[monitor_id];
        if (mid && (monitor.Id == mid)) continue;
        add_option(select, monitor.Id, monitor.Name + ' : All Zones');
        for ( zone_id in zones ) {
          const zone = zones[zone_id];
          if ( monitor.Id == zone.MonitorId ) {
            add_option(select, monitor.Id+':'+zone.Id, monitor.Name + ' : ' + zone.Name);
          }
        } // end foreach zone
      } // end foreach monitor
      setSelectValue(select, token.value);
      select.on('change', update_expr);
      token.html = select;
    } else if (token.type == '(' || token.type == ')') {
      const select = $j('<select></select>');
      select.append('<option value=""></option>');
      for (var i = 1; i <= brackets; i++) { // build bracket options
        select.append('<option value="' + token.type.repeat(i) + '">' + token.type.repeat(i) + '</option>');
      }
      setSelectValue(select, token.value);
      select.on('change', update_expr);
      token.html = select;
    } else if (token.type == '()') {
      const select = $j('<select></select>');
      select.append('<option value=""></option>');
      for (let i = 1; i <= brackets; i++) {
        select.append('<option value="' + String('(').repeat(i) + '">' + String('(').repeat(i) + '</option>');
      }
      for (let i = 1; i <= brackets; i++) { // build bracket options
        select.append('<option value="' + String(")").repeat(i) + '">' + String(")").repeat(i) + '</option>');
      }
      setSelectValue(select, token.value);
      select.on('change', update_expr);
      token.html = select;
    } else {
      const select = $j('<select></select>');
      select.append('<option value="|">or</option>');
      select.append('<option value="&">and</option>');
      // ',' is the same as '|' to the parser
      select.val(token.type == ',' ? '|' : token.type);
      select.on('change', update_expr);
      token.html = select;
    }
    container.append(token.html);
  } // end foreach token
  container.append('<br/>');
  const select = $j('<select id="monitorLinks"></select>');
  select.append('<option value="">Add MonitorLink</option>');
  for (monitor_id in monitors) {
    const monitor = monitors[monitor_id];
    if (mid && (monitor.Id == mid)) continue;
    //if (!array_search(monitor.Id, used_monitorlinks))
    add_option(select, monitor.Id, monitor.Name + ' : All Zones');
    for ( zone_id in zones ) {
      const zone = zones[zone_id];
      if ( monitor.Id == zone.MonitorId ) {
        if (!array_search(monitor.Id+':'+zone.Id, used_monitorlinks)) {
          add_option(select, monitor.Id+':'+zone.Id, monitor.Name + ' : ' + zone.Name);
        }
      }
    } // end foreach zone
  } // end foreach monitor
  select.on('change', add_to_expr);
  container.append(select);
} // end expr_to_ui

function array_search(needle, haystack) {
  for (index in haystack) {
    if (haystack[index] == needle) return true;
  }
  return false;
}

function add_to_expr() {
  const expr = $j('[name="newMonitor[LinkedMonitors]"]');
  const oldval = expr.val();
  expr.val(oldval == '' ? $j('#monitorLinks').val() : oldval + '|' + $j('#monitorLinks').val());
  expr_to_ui(expr.val(), $j('#LinkedMonitorsUI'));
}

function update_expr(ev) {
  ui_to_expr($j('#LinkedMonitorsUI'), $j('[name="newMonitor[LinkedMonitors]"]'));
}

function ui_to_expr(container, expr_input) {
  let expr = '';
  const children = container.children();
  for (let i = 0; i < children.length; i++) {
    const value = $j(children[i]).val();
    if (value !== null && value !== undefined) expr += value;
  }
  expr_input.val(expr);
}

// Whether zmc can parse the expression, following MonitorLinkExpression::parse()
// in src/zm_monitorlink_expression.cpp. An empty one, meaning no links, is valid.
// What a link refers to is not checked.
function linked_monitors_valid(expr) {
  if (!expr.trim()) return true;

  // Repeated brackets are one token in the editor but separate ones to zmc, and
  // zmc ignores blanks around operators and brackets.
  const tokens = [];
  for (const token of tokenize(expr)) {
    if (token.type == 'link') {
      if (token.value.trim()) tokens.push('link');
    } else {
      tokens.push(...token.value);
    }
  }

  // zmc drops a comma with nothing on one side
  const terms = [];
  for (let i = 0; i < tokens.length; i++) {
    if (tokens[i] == ',') {
      const before = terms[terms.length-1];
      const after = tokens[i+1];
      if (!before || before == '(' || before == ',' || !after || after == ')' || after == ',') continue;
    }
    terms.push(tokens[i]);
  }

  let index = 0;

  function parse_term() {
    const term = terms[index++];
    if (term == 'link') return true;
    return term == '(' && parse_expression() && terms[index++] == ')';
  }

  // Precedence does not matter for whether it is valid
  function parse_expression() {
    if (!parse_term()) return false;
    while (terms[index] == '&' || terms[index] == '|' || terms[index] == ',') {
      index++;
      if (!parse_term()) return false;
    }
    return true;
  }

  return parse_expression() && index == terms.length;
}
