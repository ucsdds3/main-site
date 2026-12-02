#!/usr/bin/env bash
# Concurrency tests for the points shop. CI only: needs a real Postgres (PGHOST, PGUSER,
# PGPASSWORD, PGDATABASE env vars) with the migrations applied.
#
# Why: two requests at the same moment must never oversell stock, spend the same points
# twice, or overwrite stock that a checkout just used. shop_functions.sql runs on a single
# connection so it cannot prove that; this script uses two psql sessions at once.
#
# How: each session opens a transaction, calls one shop function and then sleeps for 2
# seconds BEFORE committing, so it keeps its row locks. We do not guess when that happens:
# we poll pg_stat_activity until the first session is really sleeping (each session tags its
# query with a unique marker comment so we can find it), and only then start the second
# session, which has to wait for the first one. We then check what it saw.
# Case 4 is different: it starts two sessions at the very same moment, with no sleep.
#
# It commits its own fixtures (unique emails and slugs) and deletes them again, even on failure.
set -euo pipefail

TAG="shoprace$$"
EXEC_EMAIL="${TAG}-exec@ucsd.edu"
A_EMAIL="${TAG}-a@ucsd.edu"
B_EMAIL="${TAG}-b@ucsd.edu"
C_EMAIL="${TAG}-c@ucsd.edu"
D_EMAIL="${TAG}-d@ucsd.edu"
E_EMAIL="${TAG}-e@ucsd.edu"
F_EMAIL="${TAG}-f@ucsd.edu"
WORK="$(mktemp -d)"

q() { psql -X -q -v ON_ERROR_STOP=1 -At "$@"; }

cleanup() {
  local rc=$?
  set +e
  # Orders first (their lines go with them), then variants, items, members.
  q -c "delete from public.\"ShopOrders\" where member_id in (select id from public.\"Members\" where email like '${TAG}%');
        delete from public.\"ItemVariants\" where item_id in (select id from public.\"Items\" where slug like '${TAG}%');
        delete from public.\"Items\" where slug like '${TAG}%';
        delete from public.\"Members\" where email like '${TAG}%';" >/dev/null 2>&1
  rm -rf "$WORK"
  if [ $rc -ne 0 ]; then echo "shop_race.sh FAILED (exit $rc)" >&2; fi
  exit $rc
}
trap cleanup EXIT

fail() { echo "FAIL race: $*" >&2; exit 1; }

# Fixtures (committed, so every session can see them):
#   members: an Executive, A and B (500 points), C (exactly 100 points), D (500 points),
#            E and F (2000 points, for the deadlock case)
#   items:   stock1 (1 unit, 100 points), points1 and points2 (plenty of stock, 100 points each),
#            stock5 (5 units, 10 points), dl1 and dl2 (plenty of stock, 100 points each)
q <<SQL >/dev/null
insert into public."Members" (email, full_name, admin_level, points, experience, deleted) values
  ('${EXEC_EMAIL}', 'Race Exec', 'Executive', 0, 0, false),
  ('${A_EMAIL}', 'Race A', 'Member', 500, 0, false),
  ('${B_EMAIL}', 'Race B', 'Member', 500, 0, false),
  ('${C_EMAIL}', 'Race C', 'Member', 100, 0, false),
  ('${D_EMAIL}', 'Race D', 'Member', 500, 0, false),
  ('${E_EMAIL}', 'Race E', 'Member', 2000, 0, false),
  ('${F_EMAIL}', 'Race F', 'Member', 2000, 0, false);
insert into public."Items" (name, slug, category, points_cost, active) values
  ('${TAG} stock1', '${TAG}-stock1', 'tees', 100, true),
  ('${TAG} points1', '${TAG}-points1', 'tees', 100, true),
  ('${TAG} points2', '${TAG}-points2', 'tees', 100, true),
  ('${TAG} stock5', '${TAG}-stock5', 'tees', 10, true),
  ('${TAG} dl1', '${TAG}-dl1', 'tees', 100, true),
  ('${TAG} dl2', '${TAG}-dl2', 'tees', 100, true);
insert into public."ItemVariants" (item_id, size_label, stock, sort_order)
  select id, 'One size',
         case when slug = '${TAG}-stock1' then 1 when slug = '${TAG}-stock5' then 5 else 50 end, 1
  from public."Items" where slug like '${TAG}-%';
SQL

variant_of() {
  q -c "select v.id from public.\"ItemVariants\" v join public.\"Items\" i on i.id = v.item_id where i.slug = '${TAG}-$1'"
}

# Run one SQL call (a single expression returning jsonb) as <email> inside a transaction.
# Writes the returned status to <outfile>. <marker> is a unique word that is put in the
# sleeping statement's text so wait_sleeping can find this exact session.
# <hold> is how many seconds to keep the locks before committing (default 2; 0 = no sleep).
call_as() {
  local email="$1" expr="$2" out="$3" marker="$4" hold="${5:-2}"
  psql -X -q -v ON_ERROR_STOP=1 -At > "$out" <<SQL
begin;
set local role authenticated;
select set_config('request.jwt.claims', '{"email":"${email}"}', true) as claims \gset
select (${expr}) ->> 'status';
select pg_sleep(${hold}) /* ${marker} */;
commit;
SQL
}

# Wait (up to about 10 seconds) until a backend whose query text contains <marker> is
# sleeping in pg_sleep. That means the session has already run its shop function and is
# holding its locks. Fails the whole test clearly if that never happens.
wait_sleeping() {
  local marker="$1" n=0 found
  while [ "$n" -lt 100 ]; do
    found="$(q -c "select count(*) from pg_stat_activity where pid <> pg_backend_pid() and wait_event = 'PgSleep' and query like '%/* ${marker} */%'")"
    if [ "$found" != "0" ]; then return 0; fi
    sleep 0.1
    n=$((n + 1))
  done
  fail "session '$marker' never reached its sleep within 10 seconds"
}

# The status is the one line made only of lowercase letters and underscores.
status_of() { grep -E '^[a-z_]+$' "$1" | head -n1 || true; }

# count_of <status1> <status2> <wanted>: how many of the two statuses equal <wanted>
count_of() {
  local n=0
  [ "$1" = "$3" ] && n=$((n + 1))
  [ "$2" = "$3" ] && n=$((n + 1))
  echo "$n"
}

# ---- Case 1: two buyers race for the last unit.
V1="$(variant_of stock1)"
call_as "$A_EMAIL" "public.place_order('[{\"variant_id\": ${V1}, \"quantity\": 1, \"unit_cost\": 100}]'::jsonb)" "$WORK/c1a" "c1a" &
PID_A=$!
wait_sleeping "c1a"
call_as "$B_EMAIL" "public.place_order('[{\"variant_id\": ${V1}, \"quantity\": 1, \"unit_cost\": 100}]'::jsonb)" "$WORK/c1b" "c1b" &
PID_B=$!
wait "$PID_A" "$PID_B"

SA="$(status_of "$WORK/c1a")"; SB="$(status_of "$WORK/c1b")"
echo "case 1: A=$SA B=$SB"
[ "$(count_of "$SA" "$SB" ok)" -eq 1 ] || fail "case 1: expected exactly one ok, got '$SA' and '$SB'"
[ "$(count_of "$SA" "$SB" out_of_stock)" -eq 1 ] || fail "case 1: expected one out_of_stock, got '$SA' and '$SB'"
STOCK="$(q -c "select stock from public.\"ItemVariants\" where id = $V1")"
[ "$STOCK" = "0" ] || fail "case 1: stock should be 0, is '$STOCK'"
LINES="$(q -c "select count(*) from public.\"ShopOrderItems\" where variant_id = $V1")"
[ "$LINES" = "1" ] || fail "case 1: expected exactly 1 order line, found $LINES"

# ---- Case 2: one member with points for exactly one item places two orders at once.
VP1="$(variant_of points1)"
VP2="$(variant_of points2)"
call_as "$C_EMAIL" "public.place_order('[{\"variant_id\": ${VP1}, \"quantity\": 1, \"unit_cost\": 100}]'::jsonb)" "$WORK/c2a" "c2a" &
PID_A=$!
wait_sleeping "c2a"
call_as "$C_EMAIL" "public.place_order('[{\"variant_id\": ${VP2}, \"quantity\": 1, \"unit_cost\": 100}]'::jsonb)" "$WORK/c2b" "c2b" &
PID_B=$!
wait "$PID_A" "$PID_B"

SA="$(status_of "$WORK/c2a")"; SB="$(status_of "$WORK/c2b")"
echo "case 2: first=$SA second=$SB"
[ "$(count_of "$SA" "$SB" ok)" -eq 1 ] || fail "case 2: expected exactly one ok, got '$SA' and '$SB'"
[ "$(count_of "$SA" "$SB" insufficient_points)" -eq 1 ] || fail "case 2: expected one insufficient_points, got '$SA' and '$SB'"
BAL="$(q -c "select points from public.\"Members\" where email = '${C_EMAIL}'")"
[ "$BAL" = "0" ] || fail "case 2: balance should be 0, is '$BAL'"
ORDERS="$(q -c "select count(*) from public.\"ShopOrders\" where member_id = (select id from public.\"Members\" where email = '${C_EMAIL}')")"
[ "$ORDERS" = "1" ] || fail "case 2: expected exactly 1 order, found $ORDERS"

# ---- Case 3: an admin saves stock using the number their screen showed BEFORE a checkout
# finished. The admin call must wait for the checkout, notice that the stock moved, and
# change nothing (no lost update).
V5="$(variant_of stock5)"
call_as "$D_EMAIL" "public.place_order('[{\"variant_id\": ${V5}, \"quantity\": 2, \"unit_cost\": 10}]'::jsonb)" "$WORK/c3a" "c3a" &
PID_A=$!
wait_sleeping "c3a"
call_as "$EXEC_EMAIL" "public.set_variant_stock(${V5}, 50, 5)" "$WORK/c3b" "c3b" &
PID_B=$!
wait "$PID_A" "$PID_B"

SA="$(status_of "$WORK/c3a")"; SB="$(status_of "$WORK/c3b")"
echo "case 3: checkout=$SA admin=$SB"
[ "$SA" = "ok" ] || fail "case 3: checkout should be ok, got '$SA'"
[ "$SB" = "stock_changed" ] || fail "case 3: admin save should be stock_changed, got '$SB'"
STOCK="$(q -c "select stock from public.\"ItemVariants\" where id = $V5")"
[ "$STOCK" = "3" ] || fail "case 3: stock should be 3 (5 minus the checkout's 2), is '$STOCK'"

# ---- Case 4: deadlock guard. Two members order the same two variants, listed in OPPOSITE
# order, at the very same moment (no sleep, so both really overlap). If checkouts locked
# stock rows in the order the lines were listed, each would hold one row and wait for the
# other (a deadlock). place_order must lock in a fixed order, so both always succeed.
# Five rounds, because a deadlock only happens when the timing lines up.
VD1="$(variant_of dl1)"
VD2="$(variant_of dl2)"
for round in 1 2 3 4 5; do
  call_as "$E_EMAIL" "public.place_order('[{\"variant_id\": ${VD1}, \"quantity\": 1, \"unit_cost\": 100}, {\"variant_id\": ${VD2}, \"quantity\": 1, \"unit_cost\": 100}]'::jsonb)" "$WORK/c4a$round" "c4a$round" 0 &
  PID_A=$!
  call_as "$F_EMAIL" "public.place_order('[{\"variant_id\": ${VD2}, \"quantity\": 1, \"unit_cost\": 100}, {\"variant_id\": ${VD1}, \"quantity\": 1, \"unit_cost\": 100}]'::jsonb)" "$WORK/c4b$round" "c4b$round" 0 &
  PID_B=$!
  # A deadlock makes psql exit with an error, so look at the exit codes too.
  RA=0; RB=0
  wait "$PID_A" || RA=$?
  wait "$PID_B" || RB=$?
  SA="$(status_of "$WORK/c4a$round")"; SB="$(status_of "$WORK/c4b$round")"
  echo "case 4 round $round: E=$SA F=$SB"
  [ "$RA" -eq 0 ] && [ "$RB" -eq 0 ] || fail "case 4 round $round: a session errored (deadlock?), exit codes $RA and $RB"
  [ "$SA" = "ok" ] && [ "$SB" = "ok" ] || fail "case 4 round $round: both should be ok, got '$SA' and '$SB'"
done
for V in "$VD1" "$VD2"; do
  STOCK="$(q -c "select stock from public.\"ItemVariants\" where id = $V")"
  [ "$STOCK" = "40" ] || fail "case 4: stock of variant $V should be 40 (50 minus 10 orders), is '$STOCK'"
done

echo "shop_race.sh: all concurrency checks passed"
