# Project documentation

These notes describe the checked-in application and its source data, including the limits of modeled geography. Commands in the notes are run from the repository root unless explicitly stated otherwise.

- **[Architecture and project status](architecture/ARCHITECTURE.md)**: routing, application components, data flow, [current scope and limitations](architecture/STATUS.md), [implementation plan](architecture/IMPLEMENTATION_PLAN.md), [performance](architecture/PERFORMANCE.md), and [regression checks](RELEASE-REGRESSION.md).
- **[Experiences](experiences/)**: [City Free Ride](experiences/CITY-RIDE.md), [motorcycle physics](experiences/PHYSICS.md), [Buildings](experiences/CITY-BUILDINGS.md), [Digital Twin](experiences/DIGITAL-TWIN.md), [City Signal](experiences/CITY-SIGNAL.md), and the [Hebbal](experiences/HEBBAL-RIDE.md) and [West](experiences/WEST-RIDE.md) ride pilots.
- **[Data and source provenance](data/)**: [data sources](data/DATA_SOURCES.md), [atlas data and reproduction](data/Map-data.md), [geometry](data/TWIN-GEOMETRY.md), [grade coverage](data/GRADE-COVERAGE.md), [underpass coverage](data/UNDERPASS-COVERAGE.md), and infrastructure/vehicle source notes.
- **Existing focused field notes:** `docs/` also retains the individual corridor, neighborhood, cockpit, capacity and [game PWA](GAME-PWA.md) references at their existing paths.

## Development tools

- [`scripts/atlas/`](../scripts/atlas/) contains the standalone atlas preparation, packing, verification and browser benchmarking tools.
- [`scripts/legacy/`](../scripts/legacy/) contains the historical prototype ride verification script, retained for reproducibility rather than used as a current release gate.
- [`scripts/`](../scripts/) contains the remaining ride/building packing, smoke test and deployment-verification tools; [`tests/`](../tests/) contains the active automated unit/regression suites.
