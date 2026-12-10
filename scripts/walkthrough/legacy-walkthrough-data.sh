#!/bin/sh
# Creates the walkthrough data of docs/domain-briefing.md on a running legacy copy.
#
#   WALKTHROUGH_PASSWORD   the password the walkthrough accounts get (choose your own). When it is
#                          not set, the script asks for it on the terminal, so it appears in no
#                          command line, log or process list.
#   LEGACY_CONTAINER       the legacy application's container (default: sem-3-legacy-app)
#
# It adds, and never changes or deletes anything else:
#   two accounts   sem-3-walk-sam@example.org ("sem-3-walk Sam Taylor")
#                  sem-3-walk-kim@example.org ("sem-3-walk Kim Lee")
#   three seminars "sem-3-walk Planning Your Year" (in 10 days, 3 places)
#                  "sem-3-walk Writing for the Web" (in 12 days, 1 place)
#                  "sem-3-walk Desk Yoga" (today, 10 places)
#   one booking    Kim on "sem-3-walk Writing for the Web" (so it is full)
# Run it after a reset; run it twice and it refuses, so nothing is doubled.
set -eu
if [ -z "${WALKTHROUGH_PASSWORD:-}" ]; then
    if ! { : < /dev/tty; } 2>/dev/null; then
        echo "Set WALKTHROUGH_PASSWORD, or run this from a terminal so that it can ask." >&2
        exit 2
    fi
    trap 'stty echo < /dev/tty' EXIT
    trap 'exit 130' INT TERM
    stty -echo < /dev/tty
    printf 'Walkthrough password (not shown): ' > /dev/tty
    IFS= read -r WALKTHROUGH_PASSWORD < /dev/tty || true
    stty echo < /dev/tty
    trap - EXIT INT TERM
    printf '\n' > /dev/tty
    [ -n "$WALKTHROUGH_PASSWORD" ] || { echo "No password given." >&2; exit 2; }
fi
export WALKTHROUGH_PASSWORD
LEGACY_CONTAINER="${LEGACY_CONTAINER:-sem-3-legacy-app}"

docker exec -i -e WALKTHROUGH_PASSWORD "$LEGACY_CONTAINER" php <<'PHP'
<?php
require '/var/www/html/config.php';
$db = new PDO('sqlite:' . $config['db_file']);
$db->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
$tz = $db->query("SELECT value FROM settings WHERE name = 'timezone'")->fetchColumn();
date_default_timezone_set($tz ? $tz : 'Europe/London');
$pw = getenv('WALKTHROUGH_PASSWORD');
if ($db->query("SELECT COUNT(*) FROM accounts WHERE email LIKE 'sem-3-walk-%'")->fetchColumn() > 0) {
    file_put_contents("php://stderr", "The walkthrough data is already there. Reset legacy first to start again.\n");
    exit(1);
}
$db->beginTransaction();
$acc = $db->prepare('INSERT INTO accounts (email, password, name, department, active, created_at) VALUES (?, ?, ?, ?, 1, ?)');
$acc->execute(array('sem-3-walk-sam@example.org', $pw, 'sem-3-walk Sam Taylor', 'sem-3-walk Library', time()));
$acc->execute(array('sem-3-walk-kim@example.org', $pw, 'sem-3-walk Kim Lee', 'sem-3-walk Estates', time()));
$kim = $db->lastInsertId();
$sem = $db->prepare('INSERT INTO seminars (title, description, seminar_date, start_time, room, capacity) VALUES (?, ?, ?, ?, ?, ?)');
$day = function ($n) { return date('Y-m-d', strtotime("today $n days")); };
$sem->execute(array('sem-3-walk Planning Your Year', "Set goals for the year ahead.\nBring your diary.", $day(10), '10:00', 'sem-3-walk Room A', 3));
$sem->execute(array('sem-3-walk Writing for the Web', 'Short, clear pages.', $day(12), '14:30', 'sem-3-walk Room B', 1));
$web = $db->lastInsertId();
$sem->execute(array('sem-3-walk Desk Yoga', '', $day(0), '12:00', 'sem-3-walk Room C', 10));
$db->prepare('INSERT INTO signups (seminar_id, account_id, name, dietary, created_at) VALUES (?, ?, ?, ?, ?)')
   ->execute(array($web, $kim, 'sem-3-walk Kim Lee', 'sem-3-walk no dairy', time()));
$db->commit();
echo "Walkthrough data created: 2 accounts, 3 seminars, 1 booking.\n";
PHP
