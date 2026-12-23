<?php
// Creates monitors from the JSON file written by the console's Export button
// (exportMonitorsJSON() in ajax/console.php).

require_once('includes/Monitor.php');
require_once('includes/Zone.php');
require_once('includes/Group.php');
require_once('includes/Group_Monitor.php');
require_once('includes/Control.php');
require_once('includes/Manufacturer.php');
require_once('includes/Model.php');

// The entries of $data that are fields of $object and are not in $exclude.
function importableFields($data, $object, $exclude) {
  $fields = array();
  foreach ($data as $field => $value) {
    if (in_array($field, $exclude, true) or !array_key_exists($field, $object->getDefaults())) continue;
    if (is_bool($value)) $value = $value ? 1 : 0;
    if (is_float($value)) $value = (string)$value; // ZM_Object::set() does not know floats
    if ($value === null or is_scalar($value)) $fields[$field] = $value;
  }
  return $fields;
}

function importName($data, $field) {
  return (isset($data[$field]) and is_string($data[$field])) ? trim($data[$field]) : '';
}

// Rewrite the "<monitor id>" and "<monitor id>:<zone id>" links of an expression
// to the new ids. Returns null if any of them is unknown: dropping only that one
// would change what the rest of the expression means.
function importLinkedMonitors($expression, $monitor_ids, $zone_ids) {
  $known = true;
  $result = preg_replace_callback('/(\d+)(?::(\d+))?/', function($m) use ($monitor_ids, $zone_ids, &$known) {
    $zone = isset($m[2]) ? $m[2] : '';
    if (!isset($monitor_ids[$m[1]]) or ($zone !== '' and !isset($zone_ids[$zone]))) {
      $known = false;
      return '';
    }
    return $monitor_ids[$m[1]].($zone !== '' ? ':'.$zone_ids[$zone] : '');
  }, $expression);
  return $known ? $result : null;
}

// Create one monitor with its zones and groups. Returns the monitor, or null if
// it was not created. Adds what the user should know to $messages.
function importMonitor($data, &$zone_ids, &$messages) {
  $name = importName($data, 'Name');
  // These refer to rows of the exporting install, or are set below.
  $fields = importableFields($data, new ZM\Monitor(), array('Id', 'Deleted', 'ServerId', 'StorageId',
    'Sequence', 'ZoneCount', 'ManufacturerId', 'ModelId', 'ControlId', 'RTSP_User', 'GroupIds',
    'LinkedMonitors', 'initial_scale'));

  // The checks actions/monitor.php makes when a monitor is saved
  $type = isset($fields['Type']) ? $fields['Type'] : 'Ffmpeg';
  if ($type == 'Local' and !empty($fields['Device']) and validDevicePath($fields['Device']) === '') {
    $messages[] = "$name: not imported, invalid device path.";
    return null;
  }
  $path = isset($fields['Path']) ? (string)$fields['Path'] : '';
  if ($type == 'Ffmpeg' and $path !== '' and strpos($path, '://') === false and
      substr($path, 0, 1) !== '/' and stripos($path, 'v4l2:') !== 0) {
    $messages[] = "$name: not imported. ".translate('BadFfmpegPathProtocol');
    return null;
  }
  $monitor = new ZM\Monitor();
  $refused = $monitor->commandFieldChangesNotAllowed($fields);
  if (count($refused)) {
    $messages[] = "$name: not imported, setting ".implode(', ', $refused).' requires System edit permission.';
    return null;
  }

  $manufacturer_name = importName($data, 'Manufacturer');
  if ($manufacturer_name !== '') {
    $manufacturer = ZM\Manufacturer::find_one(array('Name'=>$manufacturer_name));
    if (!$manufacturer) {
      $manufacturer = new ZM\Manufacturer();
      if (!$manufacturer->save(array('Name'=>$manufacturer_name)))
        $messages[] = "$name: unable to add manufacturer $manufacturer_name.";
    }
    $fields['ManufacturerId'] = $manufacturer->Id();
  }
  $model_name = importName($data, 'Model');
  if ($model_name !== '') {
    $model_fields = array('Name'=>$model_name,
      'ManufacturerId'=>isset($fields['ManufacturerId']) ? $fields['ManufacturerId'] : null);
    $model = ZM\Model::find_one($model_fields);
    if (!$model) {
      $model = new ZM\Model();
      if (!$model->save($model_fields)) $messages[] = "$name: unable to add model $model_name.";
    }
    $fields['ModelId'] = $model->Id();
  }
  $control_name = importName($data, 'Control');
  if ($control_name !== '') {
    $control = ZM\Control::find_one(array('Name'=>$control_name));
    if ($control) {
      $fields['ControlId'] = $control->Id();
    } else {
      $messages[] = "$name: there is no control type named $control_name, please choose one.";
    }
  } else if (!empty($data['ControlId'])) {
    $messages[] = "$name: the file does not name the control type, please choose one.";
  }

  if (defined('ZM_SERVER_ID')) $fields['ServerId'] = ZM_SERVER_ID;
  $fields['Sequence'] = 1 + (int)dbFetchOne('SELECT MAX(Sequence) AS MaxSequence FROM Monitors', 'MaxSequence');

  if (!$monitor->insert($fields)) {
    $messages[] = "$name: not imported. ".dbLastError();
    return null;
  }
  $mid = $monitor->Id();
  ZM\AuditAction('create', 'monitor', $mid, 'Imported, Name: '.$monitor->Name());

  $zones = (isset($data['Zones']) and is_array($data['Zones'])) ? $data['Zones'] : array();
  if (!$zones) {
    // The zone a new monitor gets in actions/monitor.php
    $zones[] = array('Name'=>'All', 'Units'=>'Percent', 'Area'=>10000,
      'Coords'=>'0.00,0.00 100.00,0.00 100.00,100.00 0.00,100.00',
      'MinAlarmPixels'=>0.05, 'MaxAlarmPixels'=>75, 'MinFilterPixels'=>0.05,
      'MaxFilterPixels'=>75, 'MinBlobPixels'=>0.05);
  }
  foreach ($zones as $zone_data) {
    if (!is_array($zone_data)) continue;
    $zone = new ZM\Zone();
    $zone_fields = importableFields($zone_data, $zone, array('Id', 'MonitorId'));
    $zone_fields['MonitorId'] = $mid;
    if (!$zone->save($zone_fields)) {
      $messages[] = "$name: unable to add zone ".importName($zone_data, 'Name').'. '.$zone->get_last_error();
    } else if (isset($zone_data['Id']) and is_scalar($zone_data['Id'])) {
      $zone_ids[$zone_data['Id']] = $zone->Id();
    }
  }

  $groups = (isset($data['Groups']) and is_array($data['Groups'])) ? $data['Groups'] : array();
  foreach (array_unique(array_filter($groups, 'is_string')) as $group_name) {
    $group = ZM\Group::find_one(array('Name'=>$group_name));
    if (!$group) {
      $group = new ZM\Group();
      if (!canEdit('Groups') or !$group->save(array('Name'=>$group_name))) {
        $messages[] = "$name: there is no group named $group_name and it could not be added.";
        continue;
      }
    }
    $link = new ZM\Group_Monitor();
    if (!$link->save(array('GroupId'=>$group->Id(), 'MonitorId'=>$mid)))
      $messages[] = "$name: unable to add it to group $group_name.";
  }

  return $monitor;
}

// Create the monitors of an export file. A monitor whose name is in use is left
// alone, so importing a file twice does not duplicate or overwrite anything.
// Returns array('monitors' => the created monitors, 'messages' => plain text for the user).
function importMonitorsJSON($json) {
  $messages = array();
  $data = json_decode($json, true);
  if (!is_array($data) or !isset($data['monitors']) or !is_array($data['monitors'])) {
    return array('monitors'=>array(), 'messages'=>array('The file is not a ZoneMinder monitor export.'));
  }

  $created = array();
  $links = array();
  $monitor_ids = array(); // id in the file => id here
  $zone_ids = array();
  foreach ($data['monitors'] as $monitor_data) {
    $name = is_array($monitor_data) ? importName($monitor_data, 'Name') : '';
    // Compare the name as it would be stored
    $named = new ZM\Monitor();
    if ($name !== '') $named->set(array('Name'=>$name));
    if ($name === '' or trim($named->Name()) === '') {
      $messages[] = 'Skipped a monitor with no Name.';
      continue;
    }
    $monitor_data['Name'] = $named->Name();

    $monitor = ZM\Monitor::find_one(array('Name'=>$monitor_data['Name'], 'Deleted'=>0));
    if ($monitor) {
      $messages[] = $monitor_data['Name'].': skipped, a monitor with this name already exists.';
    } else {
      $monitor = importMonitor($monitor_data, $zone_ids, $messages);
      if (!$monitor) continue;
      $created[] = $monitor;
      if (!empty($monitor_data['LinkedMonitors']) and is_string($monitor_data['LinkedMonitors']))
        $links[] = array($monitor, $monitor_data['LinkedMonitors']);
    }
    if (isset($monitor_data['Id']) and is_scalar($monitor_data['Id']))
      $monitor_ids[$monitor_data['Id']] = $monitor->Id();
  }

  // Only now are the new ids of all the monitors known
  foreach ($links as list($monitor, $expression)) {
    $linked = importLinkedMonitors($expression, $monitor_ids, $zone_ids);
    // Not $monitor->save(): it writes every column, and a trigger has changed ZoneCount since
    if ($linked === null or !dbQuery('UPDATE Monitors SET LinkedMonitors=? WHERE Id=?', array($linked, $monitor->Id())))
      $messages[] = $monitor->Name().': its linked monitors could not be restored, please set them again.';
  }

  return array('monitors'=>$created, 'messages'=>$messages);
}

// What actions/monitor.php does once a new monitor is stored
function startImportedMonitor($monitor) {
  $mid = $monitor->Id();
  $storage_path = $monitor->Storage()->Path();
  if (!file_exists($storage_path.'/'.$mid) and !@mkdir($storage_path.'/'.$mid, 0755))
    ZM\Error('Unable to mkdir '.$storage_path.'/'.$mid);
  $link_name = basename($monitor->Name());
  $link_path = $storage_path.'/'.$link_name;
  if ($link_name !== (string)$mid and !is_link($link_path) and !@symlink($mid, $link_path))
    ZM\Warning('Unable to symlink '.$storage_path.'/'.$mid.' to '.$link_path);

  if ($monitor->Capturing() == 'None' or $monitor->Type() == 'WebSite') return;
  $monitor->zmcControl('start');
  if ($monitor->Controllable()) $monitor->sendControlCommand('start');
  $monitor->zmtrackControl('start');
}
?>
