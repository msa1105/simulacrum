# Runs inside Android, once for each core, as a real-time task pinned to that core: sh speed.sh <core> <microseconds>.
# The phone's programs may use a core freely, but every 12.5 ms this task takes the core away for a time in proportion
# to what they just used: <microseconds> for a full 12.5 ms of use. Work that fills a core therefore gets on at the slower
# chip's pace, and an idle phone costs the PC nothing. A short burst on an idle core is paid for after it, not during.
# (12.5 ms and not a round 20: Android counts processor time by looking every 4 ms, and a cycle in step with that
# is always caught at the same moment, which made the phone's own figures wrong.)
C=$1 B=$2 P=12500
# Waiting is a read from a pipe nobody writes to: the shell has no sleep of its own, and starting one costs 5 ms.
[ -p /data/local/tmp/simulacrum-speed.wait ] || exit
exec 3<>/data/local/tmp/simulacrum-speed.wait
nap() { s=00000$1; read -t 0.${s: -6} x <&3; }
# Nanoseconds this core has spent running anything, kept to its last nine digits: the shell counts in 32 bits.
used() { while read -r n x x x x x x v x; do [ "$n" = cpu$C ] && break; done </proc/schedstat; v=000000000$v; u=$((10#${v: -9})); }
# The kernel adds a task's time to that count only when the task stops, so a reading taken on waking holds all of this
# task's last turn and none of this one. The last turn's length by the clock comes off it, and the rest is the phone's.
used; last=$u owed=0 own=0 t=${EPOCHREALTIME#*.}
while :; do
  nap $((P - 10#$t % P)); w=${EPOCHREALTIME#*.}
  used; d=$(( (u - last + 1000000000) % 1000000000 / 1000 - own - 100 )); last=$u
  [ $d -gt 0 ] && owed=$((owed + d * B / (P - B)))
  [ $owed -gt 200000 ] && owed=200000
  b=$owed; [ $b -gt $B ] && b=$B
  if [ $b -gt 300 ]; then
    owed=$((owed - b))
    # Every core's copy keeps time by the same clock, so they take their cores together and nothing dodges by moving.
    # (A wake a moment early counts as on time.)
    while t=${EPOCHREALTIME#*.}; t=$((10#$t % P)); [ $t -lt $b ] || [ $t -gt $((P - 1000)) ]; do :; done
  fi
  t=${EPOCHREALTIME#*.}; own=$(( (10#$t - 10#$w + 1000000) % 1000000 ))
done
