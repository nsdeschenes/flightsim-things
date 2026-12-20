# Scenery map

The Scenery route owns an offline geographic overview and linked inventory. It reads the existing desktop library query. Settings scan and enrichment results replace inventories in that cache. The view adds no database, IPC, or server state.

Airport identity is the JSON tuple of simulator, folder, and source key. Package identity is the JSON tuple of simulator and folder. Scenery package rows use a separate tagged identity. Airports without codes or matching package metadata stay visible. Positions use longitude then latitude, require both finite values within geographic bounds, and accept zero.

Search, simulator, and location filters drive the map, inventory, counts, and details together. Exactly coincident airports share a marker with individual installation choices in the details. Selecting an installation keeps the camera fixed. Focus airport explicitly moves it. Drag to pan and use the wheel or the zoom buttons to change scale. The **Reset** button on the map restores the initial view without changing the selection or layer. Resizing also restores that view.

## Offline atlas

The map starts offline. React draws the atlas and airport markers in SVG. D3 handles gestures. Both layers use Web Mercator with the same bounds and initial view. The atlas uses the [world-atlas country dataset](https://github.com/topojson/world-atlas#countries-110m.json) for land, borders, and country labels. The source is [Natural Earth](https://www.naturalearthdata.com/about/terms-of-use/), in the public domain.

## OpenStreetMap

Select **OpenStreetMap** to load the visible area. With an airport selected, the map opens at airport scale. The tiles and markers share a Web Mercator projection. If a tile fails to load, the map returns to the offline atlas and keeps the selection. Select **OpenStreetMap** to retry.

The renderer can load remote images only from `https://tile.openstreetmap.org`. Tile requests identify the app and reveal the visible area. Chromium handles caching under the [OpenStreetMap tile usage policy](https://operations.osmfoundation.org/policies/tiles/). The app does not download regions for offline use. Electron opens the two map credit pages in the system browser.
