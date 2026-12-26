# Project documentation

These notes describe the checked-in application and its source data, including the limits of modeled geography. Commands in the notes are run from the repository root unless explicitly stated otherwise.

- **[Architecture and project status](architecture/ARCHITECTURE.md)**: routing, application components, data flow, [current scope and limitations](architecture/STATUS.md), [implementation plan](architecture/IMPLEMENTATION_PLAN.md), [performance](architecture/PERFORMANCE.md), and [regression checks](RELEASE-REGRESSION.md).
- **[Experiences](experiences/)**: [City Free Ride](experiences/CITY-RIDE.md), [motorcycle physics](experiences/PHYSICS.md), [Buildings](experiences/CITY-BUILDINGS.md), [Digital Twin](experiences/DIGITAL-TWIN.md), [City Signal](experiences/CITY-SIGNAL.md), and the [Hebbal](experiences/HEBBAL-RIDE.md) and [West](experiences/WEST-RIDE.md) ride pilots.
- **[Data and source provenance](data/)**: [data sources](data/DATA_SOURCES.md), [atlas data and reproduction](data/Map-data.md), [geometry](data/TWIN-GEOMETRY.md), [grade coverage](data/GRADE-COVERAGE.md), [underpass coverage](data/UNDERPASS-COVERAGE.md), and infrastructure/vehicle source notes.
- **Existing focused field notes:** `docs/` also retains the individual corridor, neighborhood, cockpit, capacity and [game PWA](GAME-PWA.md) references at their existing paths.
- **[Bengaluru area appearance inventory](areas/README.md)**: ward, locality, road-tile and polygon coverage crosswalk, source provenance, individual GitHub scope issues, and reconstruction acceptance criteria.

## Static atlas and compatibility

- [`atlas/`](../atlas/) is the canonical public Atlas and City Signal source, including its relative modules and map packs. The production build stages it into the existing `public/atlas/` URL space.
- The GitHub Pages repository root remains the publication source. The [project showcase](https://siddhubn.github.io/namooru-RCB/) uses the shared [PARKit/SNAP-Space showcase template](TEMPLATE.md), with byte-identical CSS, script and favicon at the root. Live Preview opens the public Atlas and film under `atlas/`; Play Game opens the passcode-protected Vercel ride. Old shared-view links retain their query and fragment. Three original root media URLs remain byte-identical compatibility aliases.

## Development tools

- [`scripts/atlas/`](../scripts/atlas/) contains the standalone atlas preparation, packing, verification and browser benchmarking tools.
- [`scripts/legacy/`](../scripts/legacy/) contains the historical prototype ride verification script, retained for reproducibility rather than used as a current release gate.
- [`scripts/`](../scripts/) contains the remaining ride/building packing, smoke test and deployment-verification tools; [`tests/`](../tests/) contains the active automated unit/regression suites.
