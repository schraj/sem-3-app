import { execFileSync } from 'node:child_process';

// Set-up on legacy: legacy has no page that creates an account or a seminar, so the `given…` actions of its driver
// write the rows directly, in the application's container, through PHP and the application's own database settings
// (the means its environment's reset script uses). Question #95 records the assumption this rests on. The script
// only ever inserts rows whose names start with `sem-3-`, and changes or removes only such rows (an account's name, a
// seminar's date, a seminar removed as the administrator removes one): never a seeded one. It is set-up only: no
// reader of the legacy driver uses it.
//
//   LEGACY_CONTAINER  the application's container (default seminars-app, the name in the legacy environment's
//                     compose file; this machine's copy may run under another name)

const CONTAINER = process.env.LEGACY_CONTAINER || 'seminars-app';

const SCRIPT = String.raw`<?php
require '/var/www/html/config.php';
$db = new PDO('sqlite:' . $config['db_file']);
$db->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
$in = json_decode(base64_decode(getenv('SETUP')), true);
function own($s) { if (strpos((string)$s, 'sem-3-') !== 0) throw new Exception('not a sem-3- name: ' . $s); }
function account($db, $a) {
  own($a['email']); own($a['name']);
  $db->prepare('INSERT INTO accounts (email, password, name, department, active, created_at) VALUES (?, ?, ?, ?, 1, ?)')
     ->execute(array($a['email'], $a['password'], $a['name'], $a['department'], time()));
  return $db->lastInsertId();
}
function owned_seminar($db, $id) {
  $st = $db->prepare('SELECT title FROM seminars WHERE id = ?'); $st->execute(array($id));
  own($st->fetchColumn());
}
$db->beginTransaction();
$out = null;
switch ($in['op']) {
  case 'account':
    $out = account($db, $in);
    break;
  case 'seminar':
    own($in['title']);
    // no capacity given: the column is left out, so the database's default applies, as when the administrator adds one
    if ($in['capacity'] === null) {
      $db->prepare('INSERT INTO seminars (title, description, seminar_date, start_time, room) VALUES (?, ?, ?, ?, ?)')
         ->execute(array($in['title'], $in['description'], $in['date'], $in['start'], $in['room']));
    } else {
      $db->prepare('INSERT INTO seminars (title, description, seminar_date, start_time, room, capacity) VALUES (?, ?, ?, ?, ?, ?)')
         ->execute(array($in['title'], $in['description'], $in['date'], $in['start'], $in['room'], $in['capacity']));
    }
    $out = $db->lastInsertId();
    break;
  case 'bookings':
    owned_seminar($db, $in['seminar']);
    for ($i = 0; $i < $in['n']; $i++) {
      $name = $in['prefix'] . ' ' . $i;
      $id = account($db, array('email' => $in['prefix'] . '-' . $i . '@example.org', 'password' => $in['password'],
                               'name' => $name, 'department' => null));
      $db->prepare('INSERT INTO signups (seminar_id, account_id, name, dietary, created_at) VALUES (?, ?, ?, ?, ?)')
         ->execute(array($in['seminar'], $id, $name, '', time()));
    }
    break;
  case 'move':
    owned_seminar($db, $in['seminar']);
    $db->prepare('UPDATE seminars SET seminar_date = ? WHERE id = ?')->execute(array($in['date'], $in['seminar']));
    break;
  case 'remove':
    // as the administrator removes a seminar on legacy: its row goes, its bookings stay
    owned_seminar($db, $in['seminar']);
    $db->prepare('DELETE FROM seminars WHERE id = ?')->execute(array($in['seminar']));
    break;
  case 'rename':
    own($in['email']); own($in['name']);
    $st = $db->prepare('UPDATE accounts SET name = ? WHERE email = ?');
    $st->execute(array($in['name'], $in['email']));
    if ($st->rowCount() != 1) throw new Exception('no single account ' . $in['email']);
    break;
  default:
    throw new Exception('unknown op');
}
$db->commit();
echo json_encode($out);
`;

/** Runs one set-up operation in the legacy container; returns what it gives (a new row's id). */
export function legacySetup(op: Record<string, unknown>): unknown {
  try {
    const out = execFileSync('docker', ['exec', '-i', '-e', 'SETUP', CONTAINER, 'php'], {
      input: SCRIPT,
      env: { ...process.env, SETUP: Buffer.from(JSON.stringify(op)).toString('base64') },
      encoding: 'utf8',
      stdio: ['pipe', 'pipe', 'pipe'],
      timeout: 20_000,
    });
    return JSON.parse(out);
  } catch (e) {
    const err = e as { stderr?: string; stdout?: string; message: string };
    throw new Error(`setup: legacy ${String(op.op)} failed: ${(err.stderr || err.stdout || err.message).trim()}`, { cause: e });
  }
}
