# Bengaluru street vehicles

The ride uses original procedural geometry, not downloaded vehicle models or photographs. Simulated vehicles are visual interpretations; their appearances do not identify a particular registration, live vehicle, or exact operator unit.

| Model | Visual reference / interpretation |
| --- | --- |
| BMTC electric city bus | Tata Motors identifies the Starbus EV supplied to BMTC as a 12 m low-floor city bus in its [fleet announcement](https://www.tatamotors.com/press-releases/tata-motors-electrifies-bengalurus-urban-commuting-with-100-starbus-evs/). Its [2025 fleet photograph](https://cv.tatamotors.com/news/tata-motors-begins-delivery-of-148-advanced-starbus-evs-to-bmtc-boosting-bengalurus-e-mobility-drive) informed the dual-blue palette, dark glazing and shape. The rendered destination board says BMTC rather than inventing a real route number. |
| BMTC air-conditioned variant | The cyan face, vertical DRLs, Vajra side pattern and rear panel distinguish the SWITCH-inspired version from the Tata body. It is not a certified model replica. The [SWITCH EiV12 manufacturer reference](https://www.switchmobilityev.com/switch-eiv12) supports the low-floor, large-window design direction. |
| Hatchback and compact SUV | Unbranded Indian-market silhouettes. The hatchback uses the manufacturer’s [Swift size reference](https://www.marutisuzuki.com/arena/swift); the SUV is generic. |
| Auto, scooter and roadster | These are generic local street types rather than particular vehicle identities. The player's scale and silhouette take cues from the [Royal Enfield Hunter 350 reference](https://www.royalenfield.com/in/en/motorcycles/hunter-350/), including the compact length and 1.37 m wheelbase. |

Traffic components are baked to vertex-coloured Three.js geometry and instanced per vehicle type, with a separate batch for head and tail lights and for brakes only when needed. BMTC models expose two left-side door states. A separate player model retains animated suspension, wheels, steering, rider legs, paint and brake light. No artwork from the references is shipped.

## Close-range rendering

Every traffic vehicle has a compact mesh and a more detailed mesh at the same world transform. Low, Auto and High enable at most 3, 6 and 10 detailed vehicles within roughly 26, 48 and 76 metres, respectively. A small hysteresis band keeps a vehicle from rapidly changing meshes at the edge. Farther traffic keeps the compact version. Lamps, braking, bus doors and collision footprints stay consistent across both meshes.

Close-range geometry adds softly rounded bodywork, wheel and brake trim, reflections baked into glazing tones, more defined lights and bus fittings. Soft ground contacts use one shared instanced shadow batch rather than a dynamic shadow-map pass. The player's roadster has a clear-coated tank, revised instrument and engine trim, shaped mudguard, suspension coils, wheel hardware and rider detail. The model retains the same animated pivots, ride physics, and controls.

## Bengaluru reference pass

The BMTC bus families are separately shaped from Tata’s Starbus fleet photographs and the SWITCH/Vajra bus reference, rather than sharing one shell and changing its paint. The hatchback takes cues from the [Maruti Swift](https://www.marutisuzuki.com/swift), the SUV from the [Maruti Brezza](https://www.marutisuzuki.com/arena/utility-vehicles/brezza), the auto from [Bajaj RE](https://www.bajajauto.com/three-wheelers/re), the scooter from [Honda Activa 125](https://www.honda2wheelersindia.com/scooter/activa125), and the commuter bike from [TVS Raider](https://www.tvsmotor.com/tvs-raider). The player roadster uses the Hunter 350 silhouette, circular LED assembly, contrasting tank panels and right-side muffler as reference. No source photographs are used as textures.

Close models have actual rolling wheel instances. The front wheels steer, cars and buses pitch modestly under acceleration and braking, and two-wheelers lean into their path. Distant vehicles still use compact geometry. Traffic following, speed and acceleration use per-class game profiles and smooth covered junction curves where the local street graph supports them, not live speeds or a reconstruction of individual road users.

### Bengaluru street vehicles, second pass

- [Maruti Suzuki Swift](https://www.marutisuzuki.com/arena/swift) and [Brezza](https://www.marutisuzuki.com/arena/brezza): manufacturer exterior views informed the wheel openings, headlamp and taillamp outlines, stance and upright SUV roof.
- [Bajaj RE](https://www.bajajauto.com/three-wheelers/re) and a [2026 Bengaluru auto photograph](https://commons.wikimedia.org/wiki/File:Namma_yatri_Auto-rickshaw_in_Bengaluru_(2026)_02.jpg): tapered front cowl, open-sided passenger cabin, three-wheel stance and green/yellow canopy treatment. No photograph or real plate is included.
- [Royal Enfield Hunter 350](https://www.royalenfield.com/in/en/motorcycles/hunter-350/), [TVS Raider](https://www.tvsmotor.com/tvs-raider) and [Honda Activa 110](https://www.honda2wheelersindia.com/scooter/activa110): round LED and tank treatment for the player bike, hooked daytime lights on the traffic motorcycle, wide cowl-mounted lamp and smaller wheels on the scooter. These are reference-built models, not manufacturer assets or exact CAD reproductions.

### Player roadster close-up update

The visual model uses the [Royal Enfield Hunter 350 exterior and technical specifications](https://www.royalenfield.com/in/en/motorcycles/hunter-350/) as a reference for the roadster stance, fork and twin shocks, single-cylinder casing, chain layout and compact round lighting. It is original modeled geometry, not a licensed replica, photograph, texture pack or inferred mechanical specification.

The player now has separate machined-metal finish, shaped wire-free alloy rims, a road tyre tread and shoulders, brake carriers and caliper, rear chain/sprocket, stepped exhaust shield, curved mudguard and clearer lamp/helmet details. Wheel axle centers, suspension pivots and the ride model remain the same. The motorcycle uses 11 mesh draws and under 15,000 triangles, including the rider; no new network assets are required.
