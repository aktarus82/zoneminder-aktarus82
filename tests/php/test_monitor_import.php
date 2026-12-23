<?php
// Monitors exported from the console as JSON can be imported on another install:
// web/includes/monitor_import.php and exportMonitorsJSON() in web/ajax/console.php.
//
// Runs the real model classes against an in-memory SQLite database.
// php tests/php/test_monitor_import.php [root]

namespace ZM {
  function Debug($s) {}
  function Info($s) {}
  function Warning($s) {}
  function Error($s) { echo "  Error: $s\n"; }
  function AuditAction($action, $type, $id, $details) { $GLOBALS['audit'][] = "$action $type $id"; }
}

namespace {
  error_reporting(E_ALL & ~E_DEPRECATED);
  ob_start(); // exportMonitorsJSON() sends headers

  $passes = 0;
  $failures = 0;
  function check($name, $got, $want) {
    global $passes, $failures;
    if ($got === $want) {
      $passes++;
      echo "  ok $name\n";
    } else {
      $failures++;
      echo "  FAIL $name\n    got:  ".var_export($got, true)."\n    want: ".var_export($want, true)."\n";
    }
  }

  define('ZM_VERSION', '1.39.0');
  define('ZM_OPT_CONTROL', 1);
  $db_error = '';
  function newDb() {
    global $db, $object_cache;
    $object_cache = array();
    $db = new PDO('sqlite::memory:');
    $db->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
    foreach (array('Zone'=>'Zones', 'Group'=>'Groups', 'Group_Monitor'=>'Groups_Monitors', 'Monitor'=>'Monitors',
      'Manufacturer'=>'Manufacturers', 'Model'=>'Models', 'Control'=>'Controls') as $class=>$table) {
      $property = new ReflectionProperty("ZM\\$class", 'defaults');
      $property->setAccessible(true);
      $class = "ZM\\$class";
      $columns = array_diff(array_keys($property->getValue(new $class())), array('Id', 'GroupIds', 'initial_scale'));
      $columns = array_map(function($c) {
        return "`$c`".(in_array($c, array('Deleted', 'Sequence', 'MonitorId', 'GroupId')) ? ' INTEGER' : '');
      }, $columns);
      $db->exec("CREATE TABLE `$table` (`Id` INTEGER PRIMARY KEY, ".implode(', ', $columns).')');
    }
    // As in db/triggers.sql
    $db->exec('CREATE TRIGGER Zone_Insert AFTER INSERT ON Zones BEGIN
      UPDATE Monitors SET ZoneCount=(SELECT COUNT(*) FROM Zones WHERE MonitorId=NEW.MonitorId) WHERE Id=NEW.MonitorId; END');
  }
  function dbQuery($sql, $params = array()) {
    global $db, $db_error;
    try {
      $statement = $db->prepare($sql);
      $statement->execute($params);
      return $statement;
    } catch (PDOException $e) {
      $db_error = $e->getMessage();
      return null;
    }
  }
  function dbFetchAll($sql, $col = null, $params = array()) {
    $rows = dbQuery(str_replace('M.Deleted=false', 'M.Deleted=0', $sql), $params)->fetchAll(PDO::FETCH_ASSOC);
    return $col ? array_column($rows, $col) : $rows;
  }
  function dbFetchOne($sql, $col = null, $params = array()) {
    $rows = dbFetchAll($sql, null, $params);
    if (!$rows) return false;
    return $col ? $rows[0][$col] : $rows[0];
  }
  function dbInsertId() { return $GLOBALS['db']->lastInsertId(); }
  function dbLastError() { return $GLOBALS['db_error']; }
  function dbError($sql) { return $sql; }

  class TestUser {
    public $system = true;
    function canEdit($area) { return $this->system; }
  }
  $user = new TestUser();
  $groups_editable = true;
  function canEdit($area, $id = 0) { return $area != 'Groups' or $GLOBALS['groups_editable']; }
  function canView($area, $id = 0) { return true; }
  function visibleMonitor($id) { return true; }
  function editableMonitor($id) { return true; }
  function translate($s) { return $s; }
  function ajaxError($s) { echo $s; }

  $root = isset($argv[1]) ? $argv[1] : dirname(__DIR__, 2);
  $functions = file_get_contents($root.'/web/includes/functions.php');
  foreach (array('validDevicePath', 'extract_auth_values_from_url', 'validHtmlStr') as $function) {
    if (!preg_match('/^function '.$function.'\(.*?\n\}/ms', $functions, $m)) die("no $function\n");
    eval($m[0]);
  }

  // The includes require these two, which are replaced by the functions above
  $stubs = sys_get_temp_dir().'/zm_import_test_'.getmypid();
  mkdir($stubs);
  foreach (array('database.php', 'functions.php') as $stub) file_put_contents("$stubs/$stub", '<?php');
  set_include_path($stubs.PATH_SEPARATOR.$root.'/web'.PATH_SEPARATOR.$root.'/web/includes');
  require_once('Object.php');
  require_once('includes/monitor_import.php');
  foreach (array('database.php', 'functions.php') as $stub) unlink("$stubs/$stub");
  rmdir($stubs);

  if (!preg_match('/^function exportStripCredentials.*(?=^\?>)/ms', file_get_contents($root.'/web/ajax/console.php'), $m))
    die("no export functions\n");
  eval(str_replace('exit();', 'return;', $m[0]));
  function export($mids = null) {
    $_REQUEST = $mids === null ? array() : array('mids'=>$mids);
    ob_start();
    exportMonitorsJSON();
    return ob_get_clean();
  }
  function find($name) { return ZM\Monitor::find_one(array('Name'=>$name)); }

  // --- The exporting install
  newDb();
  dbQuery("INSERT INTO Manufacturers (Id, Name) VALUES (7, 'Acme')");
  dbQuery("INSERT INTO Models (Id, Name, ManufacturerId) VALUES (70, 'Eye', 7)");
  dbQuery("INSERT INTO Controls (Id, Name) VALUES (30, 'Acme PTZ')");
  dbQuery("INSERT INTO `Groups` (Id, Name) VALUES (4, 'Outside')");
  $common = array('Type'=>'Ffmpeg', 'Width'=>1920, 'Height'=>1080, 'Deleted'=>0);
  (new ZM\Monitor())->insert($common + array('Id'=>11, 'Name'=>'Door', 'Path'=>'rtsp://192.0.2.1/a', 'User'=>'admin',
    'Pass'=>'p%4"é', 'ManufacturerId'=>7, 'ModelId'=>70, 'ControlId'=>30, 'Controllable'=>1, 'ServerId'=>3,
    'StorageId'=>5, 'MaxFPS'=>'12.500', 'LinkedMonitors'=>'12:21|12', 'Sequence'=>1, 'EventStartCommand'=>'/bin/x'));
  (new ZM\Monitor())->insert($common + array('Id'=>12, 'Name'=>'Yard', 'Path'=>'rtsp://192.0.2.2/a', 'Sequence'=>2,
    'SectionLengthWarn'=>0, 'Capturing'=>'None'));
  (new ZM\Zone())->insert(array('Id'=>20, 'MonitorId'=>11, 'Name'=>'Mat', 'Coords'=>'0.00,0.00 50.00,0.00 50.00,50.00'));
  (new ZM\Zone())->insert(array('Id'=>21, 'MonitorId'=>12, 'Name'=>'Gate', 'Type'=>'Privacy', 'Coords'=>'1.00,1.00 9.00,1.00 9.00,9.00'));
  dbQuery('INSERT INTO Groups_Monitors (GroupId, MonitorId) VALUES (4, 11)');

  $all = export();
  $names = function($json) { return array_column(json_decode($json, true)['monitors'], 'Name'); };
  check('all monitors are exported when none are given', $names($all), array('Door', 'Yard'));
  check('only the given monitors are exported', $names(export(array('12'))), array('Yard'));
  check('an id that is not a number selects nothing', $names(export(array('12 or 1', array(11)))), array());
  $only_door = export(array('11'));

  // --- A new install, where the ids are different
  newDb();
  dbQuery("INSERT INTO Manufacturers (Id, Name) VALUES (7, 'Other'), (8, 'Acme')");
  dbQuery("INSERT INTO Controls (Id, Name) VALUES (30, 'Other PTZ'), (31, 'Acme PTZ')");
  (new ZM\Monitor())->insert($common + array('Id'=>12, 'Name'=>'Unrelated', 'Sequence'=>6));
  $import = importMonitorsJSON($all);
  check('import has nothing to report', $import['messages'], array());
  check('import returns the created monitors', count($import['monitors']), 2);
  ZM\ZM_Object::_clear_cache('ZM\Monitor');
  $door = find('Door');
  $yard = find('Yard');
  check('Path', $door->Path(), 'rtsp://192.0.2.1/a');
  check('User', $door->User(), 'admin');
  check('Pass', $door->Pass(), 'p%4"é');
  check('MaxFPS', $door->MaxFPS(), '12.500');
  check('Capturing', $yard->Capturing(), 'None');
  check('a false field stays false', (int)$yard->SectionLengthWarn(), 0);
  check('EventStartCommand', $door->EventStartCommand(), '/bin/x');
  check('manufacturer matched by name', (int)$door->ManufacturerId(), 8);
  check('model added under it', array($door->Model()->Name(), (int)$door->Model()->ManufacturerId()), array('Eye', 8));
  check('control matched by name', (int)$door->ControlId(), 31);
  check('server and storage are not copied', array((int)$door->ServerId(), (int)$door->StorageId()), array(0, 0));
  check('added after the existing monitors', array((int)$door->Sequence(), (int)$yard->Sequence()), array(7, 8));
  $gate = ZM\Zone::find(array('MonitorId'=>$yard->Id()));
  check('zone', array(count($gate), $gate[0]->Name(), $gate[0]->Type(), $gate[0]->Coords()),
    array(1, 'Gate', 'Privacy', '1.00,1.00 9.00,1.00 9.00,9.00'));
  check('links use the new ids', $door->LinkedMonitors(), $yard->Id().':'.$gate[0]->Id().'|'.$yard->Id());
  check('ZoneCount set by the trigger is kept', (int)$door->ZoneCount(), 1);
  check('group added', dbFetchAll('SELECT G.Name FROM Groups_Monitors AS M JOIN `Groups` AS G ON G.Id=M.GroupId WHERE M.MonitorId='.$door->Id(), 'Name'), array('Outside'));
  check('the existing monitor is untouched', ZM\Monitor::find_one(array('Id'=>12))->Name(), 'Unrelated');

  $again = importMonitorsJSON($all);
  check('a second import creates nothing', array(count($again['monitors']), count($again['messages'])), array(0, 2));
  check('and leaves three monitors', (int)dbFetchOne('SELECT COUNT(*) AS n FROM Monitors', 'n'), 3);

  // --- Things that cannot be carried over are reported
  newDb();
  $groups_editable = false;
  $import = importMonitorsJSON($only_door);
  check('the monitor is still created', count($import['monitors']), 1);
  check('unknown control, group and link are reported', count($import['messages']), 3);
  check('an incomplete link is dropped', (string)find('Door')->LinkedMonitors(), '');

  // --- Input that is refused
  newDb();
  $try = function($monitor) {
    $import = importMonitorsJSON(json_encode(array('monitors'=>array($monitor))));
    return array(count($import['monitors']), count($import['messages']));
  };
  check('not JSON', count(importMonitorsJSON('hello')['messages']), 1);
  check('other JSON', count(importMonitorsJSON('{"monitors":3}')['messages']), 1);
  check('entry that is not a monitor', $try('x'), array(0, 1));
  check('no name', $try(array('Type'=>'Ffmpeg')), array(0, 1));
  check('device path with shell characters', $try(array('Name'=>'a', 'Type'=>'Local', 'Device'=>'/dev/video0;id')), array(0, 1));
  check('ffmpeg path without protocol', $try(array('Name'=>'a', 'Type'=>'Ffmpeg', 'Path'=>'cam/1')), array(0, 1));
  $user->system = false;
  check('command without System edit', $try(array('Name'=>'a', 'EventEndCommand'=>'id')), array(0, 1));
  check('no command needs no System edit', $try(array('Name'=>'b', 'EventEndCommand'=>'')), array(1, 0));
  check('a monitor without zones gets the default one', count(ZM\Zone::find(array('MonitorId'=>find('b')->Id()))), 1);
  check('unknown and non-scalar fields are ignored',
    $try(array('Name'=>'c', 'Id'=>999, 'table'=>'Users', 'Notes'=>array('x'))), array(1, 0));
  check('the id in the file is not used', find('c')->Id() == 999, false);

  echo "\n$passes passed, $failures failed\n";
  exit($failures ? 1 : 0);
}
