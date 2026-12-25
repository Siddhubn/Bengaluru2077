# Bengaluru street vehicles

The ride uses original procedural geometry, not downloaded vehicle models or photographs. Simulated vehicles are visual interpretations; their appearances do not identify a particular registration, live vehicle, or exact operator unit.

| Model | Visual reference / interpretation |
| --- | --- |
| BMTC electric city bus | Tata Motors identifies the Starbus EV supplied to BMTC as a 12 m low-floor city bus in its [fleet announcement](https://www.tatamotors.com/press-releases/tata-motors-electrifies-bengalurus-urban-commuting-with-100-starbus-evs/). Its [2025 fleet photograph](https://cv.tatamotors.com/news/tata-motors-begins-delivery-of-148-advanced-starbus-evs-to-bmtc-boosting-bengalurus-e-mobility-drive) informed the dual-blue palette, dark glazing and shape. The rendered destination board says BMTC rather than inventing a real route number. |
| BMTC air-conditioned variant | The cyan face, vertical DRLs, Vajra side pattern and rear panel distinguish the SWITCH-inspired version from the Tata body. It is not a certified model replica. The [SWITCH EiV12 manufacturer reference](https://www.switchmobilityev.com/switch-eiv12) supports the low-floor, large-window design direction. |
| Hatchback and compact SUV | Unbranded Indian-market silhouettes. The hatchback uses the manufacturer’s [Swift size reference](https://www.marutisuzuki.com/arena/swift); the SUV is generic. |
| Auto, scooter and player bike | The traffic scooter remains a generic local street type. The Bengaluru auto follows the current green/yellow RE-style reference. The player uses the red/black Hero Xtreme 200R road-test silhouette and its 1.338 m wheelbase. |

Traffic components are baked to vertex-coloured Three.js geometry and instanced per vehicle type, with a separate batch for head and tail lights and for brakes only when needed. BMTC models expose two left-side door states. A separate player model retains animated suspension, wheels, steering, rider legs, paint and brake light. No artwork from the references is shipped.

## Close-range rendering

Every traffic vehicle has a compact mesh and a more detailed mesh at the same world transform. Low, Auto and High enable at most 3, 6 and 10 detailed vehicles within roughly 26, 48 and 76 metres, respectively. A small hysteresis band keeps a vehicle from rapidly changing meshes at the edge. Farther traffic keeps the compact version. Lamps, braking, bus doors and collision footprints stay consistent across both meshes.

Close-range geometry adds softly rounded bodywork, wheel and brake trim, reflections baked into glazing tones, more defined lights and bus fittings. Soft ground contacts use one shared instanced shadow batch rather than a dynamic shadow-map pass. The player's Xtreme 200R has a clear-coated red tank, angular headlamp, black alloy wheels, stepped saddle, central monoshock, engine trim and wheel hardware. The model retains the same animated pivots, ride physics, and controls.

## Bengaluru reference pass

The BMTC bus families are separately shaped from Tata’s Starbus fleet photographs and the SWITCH/Vajra bus reference, rather than sharing one shell and changing its paint. The hatchback takes cues from the [Maruti Swift](https://www.marutisuzuki.com/swift), the SUV from the [Maruti Brezza](https://www.marutisuzuki.com/arena/utility-vehicles/brezza), the auto from [Bajaj RE](https://www.bajajauto.com/three-wheelers/re), the scooter from [Honda Activa 125](https://www.honda2wheelersindia.com/scooter/activa125), and the commuter bike from [TVS Raider](https://www.tvsmotor.com/tvs-raider). The player bike uses the Xtreme 200R silhouette, faceted halogen/LED pilot lamp assembly, red tank and black side shrouds, and right-side muffler. No source photographs are used as textures.

Close models have actual rolling wheel instances. The front wheels steer, cars and buses pitch modestly under acceleration and braking, and two-wheelers lean into their path. Distant vehicles still use compact geometry. Traffic following, speed and acceleration use per-class game profiles and smooth covered junction curves where the local street graph supports them, not live speeds or a reconstruction of individual road users.

### Bengaluru street vehicles, second pass

- [Maruti Suzuki Swift](https://www.marutisuzuki.com/arena/swift) and [Brezza](https://www.marutisuzuki.com/arena/brezza): manufacturer exterior views informed the wheel openings, headlamp and taillamp outlines, stance and upright SUV roof.
- [Bajaj RE](https://www.bajajauto.com/three-wheelers/re) and a [2026 Bengaluru auto photograph](https://commons.wikimedia.org/wiki/File:Namma_yatri_Auto-rickshaw_in_Bengaluru_(2026)_02.jpg): tapered front cowl, open-sided passenger cabin, three-wheel stance and green/yellow canopy treatment. No photograph or real plate is included.
- [TVS Raider](https://www.tvsmotor.com/tvs-raider) and [Honda Activa 110](https://www.honda2wheelersindia.com/scooter/activa110): hooked daytime lights on the traffic motorcycle, wide cowl-mounted lamp and smaller wheels on the scooter. These are reference-built models, not manufacturer assets or exact CAD reproductions.

### Hero Xtreme 200R player upgrade

The original procedural reconstruction follows the 2018 Sports Red/black Xtreme 200R. [Hero's owner manual, technical specifications (pp. 7–8)](https://www.heromotocorp.com/content/dam/hero-aem-website/in/service-owner-manual/Xtreme_200R_%28June_2018%29.pdf#page=10) gives the 1.338 m wheelbase, 100/80-17 front and 130/70-17 rear tyre sizes, 276/220 mm disc diameters, telescopic fork and rectangular swingarm with monoshock. [Autocar India's front, side and rear road-test photographs](https://www.autocarindia.com/auto-images/2018-hero-xtreme-200r-image-gallery-407170) show the muscular red tank, sharp tank extensions and graphics, black engine/alloys, angular headlight with twin pilot lights, stepped single saddle, black grab rails, red tail accents and angular rear lamp. These are reconstructed as mesh geometry and material colors, not downloaded models, manufacturer CAD, licensed textures or photos. The color defaults to Sports Red on migration; existing non-paint preferences and subsequent paint customization are retained.

The front/rear wheel pivots follow the published nominal wheelbase and tyre radii. Wheel rotation uses separate accumulated angles based on accepted travel, including reverse; steering, compression, brake lamp, rider legs and tank customization are retained. Original geometry stays within the 12-mesh/15,000-triangle player budget. [Bengaluru auto reference and LOD details](../AUTORICKSHAW-ART.md).

### Night headlight

The beam uses a single Three.js spotlight mounted at the animated headlamp reflector. Its nominal light cutoff increases from 44 m to 100 m; a narrower 13.5° half-angle and feathered edge focus illumination ahead. Brightness fades in with dusk, increases in tunnels and is moderated in rain. Steering and slope track the bike without swinging the beam excessively on bumps. These are game rendering settings, not measured road-legal lamp range or illuminance. No additional shadow-map pass or network asset is introduced.

### Original 2018 Hero Xtreme 200R visual proportions
The playable Sports Red roadster is original batched procedural geometry based on the [June 2018 Hero Xtreme 200R owner manual](https://www.heromotocorp.com/content/dam/hero-aem-website/in/service-owner-manual/Xtreme_200R_%28June_2018%29.pdf) (vehicle diagrams and specifications, pages 5–11), not the Xtreme 200S or 4V. Nominal dimensions are 2,062 × 778 × 1,072 mm, 1,338 mm wheelbase, 795 mm seat height, 165 mm ground clearance, approximately 26° caster, and 100/80-17 / 130/70 R17 tyres. The model aligns the wheel/axle position, lower body, headlamp, bar height, mudguard and plate carrier to the reference proportions, while retaining the angular tank, red bodywork, halogen headlamp and two pilot lamps, single stepped seat, monoshock, chain and right muffler. The exposed finned single and circular crankcase, low tapered cowl, curved exhaust header, paired alloy spokes, brake fittings, pedals, folding stand and saree guard are modeled rather than scanned. Overall body dimensions are checked at rest excluding rider and mirrors (measurement convention is an approximation). It is a faithful original interpretation, not manufacturer CAD or a physical scan; the existing game physics and controls are unchanged.
