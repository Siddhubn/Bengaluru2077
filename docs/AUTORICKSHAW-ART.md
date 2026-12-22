# Bengaluru passenger autorickshaw reconstruction

The traffic auto is a new procedural interpretation of the twin-headlamp
Bajaj RE passenger body seen on Bengaluru streets in 2026. The former single
central lamp and tall, box-like body were removed. This is not a scan of a
particular registered auto, manufacturer CAD, or a claim that every city auto
is the same model.

## References

- [Current Bajaj RE passenger product and exterior photographs](https://www.bajajauto.com/three-wheelers/re):
  twin round lamps in a moulded black fascia, forward raked glass, two amber
  indicators in the yellow brow, green tapered apron, low side steps,
  curved roof, single front tyre, exposed rear wheel wells and side entry.
- [Manufacturer RE4S CNG brochure, dimensions](https://www.bajajauto.com/sw-tz/-/media/globalbajajauto/common-media/brochure/3wheelers/bajaj-re-4s-cng-without-door-brochure.pdf#page=2):
  length 2.658 m, width 1.30 m, height 1.70 m and wheelbase 2.00 m.
- [Bengaluru front-view photo, 11 August 2026](https://commons.wikimedia.org/wiki/File:Namma_yatri_Auto-rickshaw_in_Bengaluru_(2026)_02.jpg),
  Gpkp, CC BY-SA 4.0: green body, dark leading roof edge, yellow windshield brow
  and black lamp mask. [Bengaluru roof detail, 24 July 2026](https://commons.wikimedia.org/wiki/File:Namma_yatri_Auto-rickshaw_in_Bengaluru_(2026).jpg),
  Gpkp, CC BY-SA 4.0: yellow canopy behind the dark rolled front edge. These
  are visual references only; no photo pixels, decals, company logos, plates,
  or third-party mesh assets are bundled.

## Integration

Both compact and close traffic LODs have a crowned canvas canopy, windshield,
twin headlamps, front wheel fender, genuine side-entrance openings with seats
and driver, and separate rear lamp clusters. Close detail adds inset lamp
reflectors, side mirrors, wheel arches, rear engine slots and glazing
reflections. The geometry uses the existing colour-baked instanced batches and
three separately articulated wheels when close. The 2 m axle spacing and
1.7 m canopy height follow the manufacturer's nominal body dimensions; the
rolling radius remains the simulation's existing 0.242 m calibration.
The existing 1.31 x 2.64 m traffic collision envelope, following, acceleration,
braking, steering, traffic spawn and route logic remain unchanged.
