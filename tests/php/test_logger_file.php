<?php
// The web logger appends to its log file, and turns file logging off when the
// file can't be written.
//
// Run as: php tests/php/test_logger_file.php

$dir = sys_get_temp_dir().'/zm_logger_file_'.getmypid();
mkdir($dir, 0700);
file_put_contents($dir.'/config.php', "<?php\n");
set_include_path($dir);
define('ZM_PATH_LOGS', $dir);
foreach (array('DATABASE', 'WEBLOG', 'SYSLOG') as $t) define('ZM_LOG_LEVEL_'.$t, -6);
define('ZM_LOG_LEVEL_FILE', 0);
define('ZM_LOG_DEBUG', 0);
$_SERVER['REMOTE_ADDR'] = '192.0.2.1';
$_SERVER['DOCUMENT_ROOT'] = '/nowhere';
$dateTimeFormatter = new class { public function format($t) { return 'now'; } };

require_once __DIR__.'/../../web/includes/logger.php';

$failures = 0;
function check($name, $ok) {
  echo ($ok ? 'ok' : 'FAIL')." - $name\n";
  if (!$ok) $GLOBALS['failures']++;
}

$logger = ZM\Logger::fetch();
$logger->initialise(array('id'=>'web_test'));
ZM\Info('first line');
ZM\Error('second line');
ZM\Debug('not logged');
$lines = file($dir.'/web_test.log', FILE_IGNORE_NEW_LINES) ?: array();
check('two lines appended', count($lines) === 2);
check('level, message and caller', isset($lines[1]) and preg_match('/\.ERR .*\[second line\] at .+ line \d+$/', $lines[1]));

unlink($dir.'/web_test.log');
mkdir($dir.'/web_test.log'); // can't be written as a file
@ZM\Info('lost');
check('file logging is turned off', $logger->fileLevel(null) === ZM\Logger::NOLOG);
rmdir($dir.'/web_test.log');
unlink($dir.'/config.php');
rmdir($dir);
exit($failures ? 1 : 0);
