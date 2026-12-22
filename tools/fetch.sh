#!/bin/bash
# Download the raw OpenStreetMap data (24 tiles, coast and nature, city borders). usage: tools/fetch.sh outdir
D=$1; mkdir -p "$D"; UA="map-game-builder/0.1"; API=${API:-https://overpass-api.de/api/interpreter} # or API=https://overpass.openstreetmap.fr/api/interpreter when that one is busy
get() { # name query
  for i in 1 2 3 4 5 6 7 8; do
    c=$(curl -s -m 150 -A "$UA" --data-urlencode "data=$2" $API -o "$D/$1.tmp" -w "%{http_code}")
    if [ "$c" = 200 ] && tail -c 5 "$D/$1.tmp" | grep -q '}' && ! grep -q '"remark"' "$D/$1.tmp"; then mv "$D/$1.tmp" "$D/$1.json"; echo "$1 ok $(wc -c < "$D/$1.json")"; return; fi
    sleep $((4 + i * 3)); done; echo "$1 FAILED $c"; }
export -f get; export D UA API
LAT=(25.803 25.862 25.920 25.978); LON=(-80.390 -80.322 -80.254 -80.185); SOUTH=(25.635 25.691 25.747 25.803); EAST=-80.115; ALL=25.635,-80.390,25.978,-80.115
run() { local n=$1 b=$2; [ -s "$D/$n.json" ] && return
  if [ "$n" = admin ]; then get admin "[out:json][timeout:90];relation[boundary=administrative][admin_level=8]($b);out geom;"
  elif [ "$n" = x_nature ]; then get x_nature "[out:json][timeout:140][bbox:$b];(way[natural~\"coastline|beach|sand|wood|scrub|wetland|bay\"];relation[natural~\"beach|sand|wood|wetland|bay\"];way[man_made=pier];way[railway~\"subway|light_rail|monorail\"];);out body geom;"
  else get "$n" "[out:json][timeout:120][bbox:$b];(way[highway][highway!~\"footway|path|cycleway|steps|proposed|construction\"];way[building];relation[building];way[natural=water];relation[natural=water];way[waterway];way[leisure];way[landuse];way[railway=rail];way[aeroway];way[amenity];node[shop];node[amenity][name];node[name][tourism];way[shop];node[highway=traffic_signals];);out body geom;"; fi; }
export -f run
{ echo "admin $ALL"; echo "x_nature $ALL"; for i in 0 1 2; do for j in 0 1 2; do echo "t$i$j ${LAT[i]},${LON[j]},${LAT[i+1]},${LON[j+1]}"; echo "s$i$j ${SOUTH[i]},${LON[j]},${SOUTH[i+1]},${LON[j+1]}"; done; echo "e$i ${LAT[i]},${LON[3]},${LAT[i+1]},$EAST"; echo "s${i}3 ${SOUTH[i]},${LON[3]},${SOUTH[i+1]},$EAST"; done; } | xargs -P 2 -L 1 bash -c 'run "$0" "$1"'
