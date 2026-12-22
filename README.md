# GTA 7: Grand Theft Gardens

A browser driving game on the real streets of Miami-Dade, from Hialeah Gardens and Miami Gardens to Downtown, Miami Beach, Coral Gables, Pinecrest and Key Biscayne.

## Play
Online: https://bjmedina.github.io/grand-theft-gardens/

On your own computer:

    node tools/serve.mjs 5190

Then open http://localhost:5190. No install or build step. The whole map's aerial photos are bundled; sharper ones stream from USGS where the host allows it.

## Files
- `src/map.js`: map decoding, collisions, routing
- `src/world.js`: builds 512 m chunks, sky, time of day
- `src/aerial.js`: aerial photos on ground and roofs
- `src/ground.js`: close-up asphalt, concrete, lawns and grass blades
- `src/sky.js`, `src/post.js`: photo skies, contact shadows, glow and color
- `src/props.js`: fences, signs, bus stops, billboards and other street clutter
- `src/weather.js`: thunderstorms and wet streets
- `src/cars.js`: car bodies, paint, wheels and lights
- `src/picker.js`: the start screen: map, search and favourite spots
- `src/canal.js`: canals, the bay and the ocean, with banks, seawalls and surf
- `src/towers.js`: every building over 34 m, always loaded, so the skyline shows from far away
- `src/beach.js`: umbrellas, lifeguard huts, palms, boats
- `src/places.js`: schools, Vicky Bakery and other places built by hand
- `src/facades.js`: per-building style, roofs, porches, walkways, shop names
- `src/trees.js`: palms and shade trees
- `src/walls.js`: photo-scanned walls, windows, doors and shopfronts
- `src/landmarks.js`: stadiums, Freedom Tower, lighthouse, Opa-locka City Hall, flamingos and other landmarks
- `src/models.js`: people, critters, boats
- `src/audio.js`: engine, horn, made-up stations, and NTS 1 and 2 played live from nts.live
- `src/main.js`: driving, traffic, people, police, jobs, HUD

## Rebuild the map
    tools/fetch.sh raw                      # download OpenStreetMap data
    python3 tools/bake.py raw data          # write data/city.json, data/towers.json and data/b/*.json (needs: pip install shapely)
    python3 tools/water.py                  # measure canal widths from the saved aerials
    python3 tools/leaves.py rawleaves       # rebuild the leaf atlas from ambientCG and Poly Haven downloads
    python3 tools/aerial.py -17 -2 -7 7     # save sharp aerials around Hialeah Gardens (repeat for other boxes)
    python3 tools/coarse.py tilecache       # save a medium-sharp aerial of the whole map
    python3 tools/pack.py                   # pack buildings and photos into data/pack, which is what the game loads

## Hosting
Everything is static files, so any web host works. The game needs index.html, style.css, src, vendor, assets, data/city.json, data/tiles.json, data/schools.json, data/water.json, data/towers.json, data/croquetas.json and data/pack. The larger source data the packs are made from is not in the repository; the commands above rebuild it.

## Credits
Map data © OpenStreetMap contributors (ODbL). The map files in `data/` are derived from OpenStreetMap and are available under the same license, https://opendatacommons.org/licenses/odbl/. Aerial photos: USGS (public domain). Wall and ground textures: Poly Haven and ambientCG (CC0). Live radio: NTS (https://www.nts.live), streamed from its own servers. three.js (MIT). Bungee and Saira Condensed fonts (OFL).

A fan-made parody, not affiliated with Rockstar Games, Take-Two, or any of the places shown.
