# Bengaluru street vehicles

The ride uses original procedural geometry, not downloaded vehicle models or photographs. Simulated vehicles are visual interpretations; their appearances do not identify a particular registration, live vehicle, or exact operator unit.

| Model | Visual reference / interpretation |
| --- | --- |
| BMTC electric city bus | Tata Motors identifies the Starbus EV supplied to BMTC as a 12 m low-floor city bus in its [fleet announcement](https://www.tatamotors.com/press-releases/tata-motors-electrifies-bengalurus-urban-commuting-with-100-starbus-evs/). Its [2025 fleet photograph](https://cv.tatamotors.com/news/tata-motors-begins-delivery-of-148-advanced-starbus-evs-to-bmtc-boosting-bengalurus-e-mobility-drive) informed the dual-blue palette, dark glazing and shape. The rendered destination board says BMTC rather than inventing a real route number. |
| BMTC air-conditioned variant | The contrasting blue finish and black upper body are a fleet-style interpretation, not a certified model replica. The [SWITCH EiV12 manufacturer reference](https://www.switchmobilityev.com/switch-eiv12) supports the low-floor, large-window design direction. |
| Hatchback and compact SUV | Unbranded Indian-market silhouettes. The hatchback uses the manufacturer’s [Swift size reference](https://www.marutisuzuki.com/arena/swift); the SUV is generic. |
| Auto, scooter and roadster | These are generic local street types rather than particular vehicle identities. The player's scale and silhouette take cues from the [Royal Enfield Hunter 350 reference](https://www.royalenfield.com/in/en/motorcycles/hunter-350/), including the compact length and 1.37 m wheelbase. |

Traffic components are baked to vertex-coloured Three.js geometry and instanced per vehicle type, with a separate batch for head and tail lights and for brakes only when needed. BMTC models expose two left-side door states. A separate player model retains animated suspension, wheels, steering, rider legs, paint and brake light. No artwork from the references is shipped.
