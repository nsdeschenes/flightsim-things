# Changelog
## 0.4.0

### New Features ✨

- (interface) Show airport enrichment progress across pages by @nsdeschenes in [#33](https://github.com/nsdeschenes/flightsim-things/pull/33)
- (ui) Bring the Blood desktop layout to Electron by @nsdeschenes in [#61](https://github.com/nsdeschenes/flightsim-things/pull/61)

### Bug Fixes 🐛

- (desktop) Keep inventory, key status, and flight validation consistent by @nsdeschenes in [#36](https://github.com/nsdeschenes/flightsim-things/pull/36)

### Internal Changes 🔧

#### Ci

- Install only root tools for script checks by @nsdeschenes in [#37](https://github.com/nsdeschenes/flightsim-things/pull/37)
- Use one Mac per desktop run on macOS 26 by @nsdeschenes in [#35](https://github.com/nsdeschenes/flightsim-things/pull/35)

#### Db

- Batch inventory inserts within the scan transaction by @nsdeschenes in [#57](https://github.com/nsdeschenes/flightsim-things/pull/57)
- Read previous airport paths in one query during rescans by @nsdeschenes in [#58](https://github.com/nsdeschenes/flightsim-things/pull/58)
- Read both simulator libraries in three queries by @nsdeschenes in [#59](https://github.com/nsdeschenes/flightsim-things/pull/59)
- Keep raw add-on manifests out of inventory payloads by @nsdeschenes in [#55](https://github.com/nsdeschenes/flightsim-things/pull/55)
- Read just airport identities and codes before enrichment by @nsdeschenes in [#54](https://github.com/nsdeschenes/flightsim-things/pull/54)
- Read only the saved path before scans and demo startup by @nsdeschenes in [#53](https://github.com/nsdeschenes/flightsim-things/pull/53)

#### Dev

- Check local edits incrementally against workspace source by @nsdeschenes in [#43](https://github.com/nsdeschenes/flightsim-things/pull/43)
- Defer Electron extraction in Codex worktrees by @nsdeschenes in [#39](https://github.com/nsdeschenes/flightsim-things/pull/39)
- Add a serial type and unit check for constrained worktrees by @nsdeschenes in [#41](https://github.com/nsdeschenes/flightsim-things/pull/41)

#### Scenery

- Load the atlas on navigation intent by @nsdeschenes in [#56](https://github.com/nsdeschenes/flightsim-things/pull/56)
- Skip text matching on empty searches by @nsdeschenes in [#52](https://github.com/nsdeschenes/flightsim-things/pull/52)
- Reuse atlas paths while the camera is still by @nsdeschenes in [#51](https://github.com/nsdeschenes/flightsim-things/pull/51)

#### Test

- Run browser specs before building shared packages by @nsdeschenes in [#45](https://github.com/nsdeschenes/flightsim-things/pull/45)
- Run focused unit tests directly from source by @nsdeschenes in [#44](https://github.com/nsdeschenes/flightsim-things/pull/44)
- Run browser-only Vite specs once per target by @nsdeschenes in [#40](https://github.com/nsdeschenes/flightsim-things/pull/40)

#### Other

- (build) Reuse shared packages per runner and skip the production renderer in dev by @nsdeschenes in [#42](https://github.com/nsdeschenes/flightsim-things/pull/42)
- (flights) Stop searching after twelve airport suggestions by @nsdeschenes in [#50](https://github.com/nsdeschenes/flightsim-things/pull/50)
- (interface) Prefetch desktop queries on link intent by @nsdeschenes in [#32](https://github.com/nsdeschenes/flightsim-things/pull/32)
- (release) Bound installer hashing and Windows header reads by @nsdeschenes in [#38](https://github.com/nsdeschenes/flightsim-things/pull/38)
- (scan) Skip redundant stats for known package directories by @nsdeschenes in [#49](https://github.com/nsdeschenes/flightsim-things/pull/49)

### Other

- Streamline airport scans, shared UI and test fixtures by @nsdeschenes in [#47](https://github.com/nsdeschenes/flightsim-things/pull/47)
- Fix airport rescans, desktop launch and misleading test passes by @nsdeschenes in [#46](https://github.com/nsdeschenes/flightsim-things/pull/46)

## 0.3.0

### New Features ✨

#### Interface

- Bring Flight Desk to the add-on library by @nsdeschenes in [#30](https://github.com/nsdeschenes/flightsim-things/pull/30)
- Show simulators after scanning their saved paths by @nsdeschenes in [#24](https://github.com/nsdeschenes/flightsim-things/pull/24)
- Add aviation display fonts by @nsdeschenes in [#18](https://github.com/nsdeschenes/flightsim-things/pull/18)

#### Other

- (addons) Scan locally installed simulator packages by @nsdeschenes in [#20](https://github.com/nsdeschenes/flightsim-things/pull/20)
- (dev) Add demo addon data by @nsdeschenes in [#19](https://github.com/nsdeschenes/flightsim-things/pull/19)
- (flights) Track flights and import SimBrief plans by @nsdeschenes in [#28](https://github.com/nsdeschenes/flightsim-things/pull/28)
- (scenery) Redesign the offline atlas and add OpenStreetMap by @nsdeschenes in [#29](https://github.com/nsdeschenes/flightsim-things/pull/29)
- (settings) Configure an OpenAI key and reasoning effort for GPT-6 Luna by @nsdeschenes in [#27](https://github.com/nsdeschenes/flightsim-things/pull/27)

### Bug Fixes 🐛

- (interface) Preserve selected sidebar colors on hover by @nsdeschenes in [#23](https://github.com/nsdeschenes/flightsim-things/pull/23)

### Internal Changes 🔧

- (deps) Update workspace dependencies and enforce the 24-hour release age by @nsdeschenes in [#26](https://github.com/nsdeschenes/flightsim-things/pull/26)
- (pullfrog) Add workflow for OpenCode reviews by @pullfrog in [#21](https://github.com/nsdeschenes/flightsim-things/pull/21)
- (quality) Add React Doctor and Fallow checks by @nsdeschenes in [#25](https://github.com/nsdeschenes/flightsim-things/pull/25)
- (release) Limit artifact uploads to release builds by @nsdeschenes in [#22](https://github.com/nsdeschenes/flightsim-things/pull/22)

## 0.2.0

### New Features ✨

#### Interface

- Add the indigo StyleX design system by @nsdeschenes in [#16](https://github.com/nsdeschenes/flightsim-things/pull/16)
- Cache desktop data with TanStack Query by @nsdeschenes in [#10](https://github.com/nsdeschenes/flightsim-things/pull/10)
- Add addon, scenery, and settings routes by @nsdeschenes in [#7](https://github.com/nsdeschenes/flightsim-things/pull/7)

#### Other

- (prototype) Add a TanStack scenery explorer by @nsdeschenes in [#9](https://github.com/nsdeschenes/flightsim-things/pull/9)
- (scenery) Integrate the offline map into the application by @nsdeschenes in [#15](https://github.com/nsdeschenes/flightsim-things/pull/15)

### Documentation 📚

- (interface) Add agent guidelines by @nsdeschenes in [#11](https://github.com/nsdeschenes/flightsim-things/pull/11)

### Internal Changes 🔧

#### Interface

- Migrate to TanStack file routes by @nsdeschenes in [#14](https://github.com/nsdeschenes/flightsim-things/pull/14)
- Migrate forms to TanStack Form by @nsdeschenes in [#13](https://github.com/nsdeschenes/flightsim-things/pull/13)
- Replace native controls with Base UI by @nsdeschenes in [#12](https://github.com/nsdeschenes/flightsim-things/pull/12)

#### Other

- (effect) Migrate backend packages to Effect v4 by @nsdeschenes in [#8](https://github.com/nsdeschenes/flightsim-things/pull/8)

## 0.1.0

### New Features ✨

- (addons) Scan MSFS Community folders and persist addons by @nsdeschenes in [#2](https://github.com/nsdeschenes/flightsim-things/pull/2)
- (airports) Enrich installed airports with OpenAIP by @nsdeschenes in [#3](https://github.com/nsdeschenes/flightsim-things/pull/3)
- Initialize desktop foundation and Craft releases by @nsdeschenes in [#1](https://github.com/nsdeschenes/flightsim-things/pull/1)

### Bug Fixes 🐛

- (ci) Exclude generated changelog from formatting by @nsdeschenes in [#5](https://github.com/nsdeschenes/flightsim-things/pull/5)

### Other

- Init repo by @nsdeschenes in [c3e45713](https://github.com/nsdeschenes/flightsim-things/commit/c3e457130724cfefe45b58549d4ef1f7a210c9e9)

