<?php
// logState() skips a log level it has no thresholds for and still counts the
// others.
//
// Run as: php tests/php/test_log_state_unexpected_level.php

namespace ZM {
  class Logger { const INFO = 0; const WARNING = -1; const ERROR = -2; const FATAL = -3; const PANIC = -4; }
  function Error($s) {}
}

namespace {
  foreach (array('FAT', 'ERR', 'WAR') as $l) {
    define('ZM_LOG_ALERT_'.$l.'_COUNT', 1);
    define('ZM_LOG_ALARM_'.$l.'_COUNT', 10);
  }
  define('ZM_LOG_CHECK_PERIOD', 900);
  function dbFetchAll($sql) { return $GLOBALS['rows']; }

  $src = file_get_contents(__DIR__.'/../../web/includes/functions.php');
  if (!preg_match('/^function logState\(\) \{.*?^\}/ms', $src, $m)) { echo "FAIL - logState not found\n"; exit(1); }
  eval($m[0]);

  $failures = 0;
  function check($name, $rows, $want) {
    $GLOBALS['rows'] = $rows;
    try { $got = @logState(); } catch (\Throwable $e) { $got = get_class($e).': '.$e->getMessage(); }
    $ok = $got === $want;
    if (!$ok) $GLOBALS['failures']++;
    echo ($ok ? 'ok' : 'FAIL')." - $name".($ok ? '' : " (got $got)")."\n";
  }
  check('no rows', array(), 'ok');
  check('errors over the alarm count', array(array('Level'=>-2, 'LevelCount'=>10)), 'alarm');
  check('unexpected level is skipped', array(array('Level'=>7, 'LevelCount'=>99), array('Level'=>-1, 'LevelCount'=>2)), 'alert');
  exit($failures ? 1 : 0);
}
