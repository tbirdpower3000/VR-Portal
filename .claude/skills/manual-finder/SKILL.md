---
name: manual-finder
description: Find the right manual for a piece of home or building equipment (furnaces, air conditioners and heat pumps, air handlers, mini-splits, boilers, water heaters, thermostats and controls, and household appliances such as refrigerators, ranges, dishwashers, washers and dryers) and say plainly what was found, where, and how sure it is the right one. Use when asked for an installation, owner's, service or wiring manual, a parts list or a spec sheet for a product; when a model number or a photo of a rating plate is given; and when filling in the equipment list of a site package for the trades companion app.
---

# Manual finder

The person asking is usually standing in front of the equipment, or about to be. They need the right document for
that exact unit, quickly, and they need to know if it is not the right one. A wrong manual is worse than none:
wiring, clearances, gas pressures and refrigerant charges differ between units that look alike.

## 1. Pin down exactly what it is

A manual is found by **model number**, not by brand and looks. Get, in this order:

1. **Model number** (and **serial number** if it can be had: it gives the date of manufacture and settles which
   revision of a manual applies).
2. Brand, and what kind of thing it is.
3. Fuel or power (natural gas, propane, oil, electric; voltage and phase), where it matters.

If only a photo is given, read the **rating plate** (also called the nameplate or data tag). If there is no model
number yet, say where the plate usually is:

| Equipment | Where the rating plate usually is |
|---|---|
| Gas furnace, air handler | Inside the blower or burner compartment, on the cabinet wall or the door |
| Outdoor AC or heat pump | On the side or back of the cabinet, near the refrigerant line connections |
| Mini-split | Side or underside of the indoor head; side of the outdoor unit |
| Boiler | On the jacket, often inside the front panel |
| Tank water heater | Large label on the side of the tank |
| Tankless water heater | Side or bottom of the case, or inside the front cover |
| Thermostat | Back of the unit, or under the faceplate; also in its own settings menu |
| Refrigerator | Inside, on a side wall of the fresh-food compartment, or behind the kick plate |
| Range, oven, cooktop | Door frame, drawer frame, or under the cooktop edge |
| Dishwasher | Edge of the door or the tub frame |
| Washer, dryer | Inside the door or lid frame, or on the back |
| Microwave, hood | Inside the door frame; under or inside the hood |

Copy the model number **exactly**, with every dash and suffix. The suffix often carries the size, the fuel, the
voltage or the revision, and that is what makes one manual right and another wrong.

## 2. Know which document is wanted

Ask, or work it out from the job. They are different documents with different names:

| Wanted for | Document | Also called |
|---|---|---|
| Putting it in | Installation instructions | Installation manual, IOM (installation, operation and maintenance) |
| Using it | Owner's manual | User guide, use and care guide |
| Fixing it | Service manual | Technical manual, tech sheet (often tucked inside the appliance's own cabinet) |
| Tracing a fault | Wiring diagram | Schematic, ladder diagram (often on the inside of a panel door) |
| Ordering parts | Parts list | Illustrated parts list, IPL, exploded view |
| Sizing and submittals | Product data | Spec sheet, submittal sheet, engineering data |

## 3. Where to look, in this order

1. **The maker's own literature site.** It is the only source that is certainly the right, current document.
   Search the maker's site by model number.
2. **The parent company's site**, when the brand is one of a family that shares documents (below).
3. **A distributor's or supply house's literature library.** These carry the makers' own PDFs.
4. **A parts supplier's page for that model.** Good for parts lists and exploded views.
5. **A manual archive.** Useful for old or discontinued units. Treat it as a copy: check it against the model
   number and say that it is from an archive.

Useful searches (put the model number in quotation marks):

- `"<model number>" installation instructions pdf`
- `"<model number>" service manual` · `"<model number>" wiring diagram` · `"<model number>" parts list`
- add `site:<maker's domain>` to keep to the maker's own pages

Other records worth a look when they bear on the job:

- **Recalls:** the consumer product safety regulator for the country (in the United States, the CPSC's recall
  search). Check for anything with gas, heat or a compressor.
- **Matched-system ratings for HVAC** (which outdoor unit goes with which coil and furnace): the AHRI directory.
- **Energy figures:** the ENERGY STAR product finder, or the yellow EnergyGuide label.
- **Anything with a radio** (thermostats, cameras, hubs): the FCC ID on the label leads to the filing, which
  often has the user manual in it.

### Brands that share documents

Many brands are one maker under several names; the same manual may be filed under a sister brand. Ownership
changes, so treat this as a place to start looking, and check it.

| Family | Brands |
|---|---|
| HVAC | Carrier, Bryant, Payne |
| HVAC | Trane, American Standard |
| HVAC | Lennox, Armstrong Air, Ducane |
| HVAC | Goodman, Amana (heating and cooling), Daikin |
| HVAC and water heating | Rheem, Ruud |
| HVAC | York, Coleman, Luxaire |
| Water heaters | A. O. Smith, State, American |
| Appliances | Whirlpool, Maytag, KitchenAid, Amana (appliances), JennAir |
| Appliances | GE, Hotpoint, Café, Monogram, Haier |
| Appliances | Frigidaire, Electrolux |
| Appliances | Bosch, Thermador, Gaggenau |

## 4. Make sure it is the right one

Before handing a document over, check and say:

- **The model number is in it.** In the title, or in the table of models it covers. A manual for the *series* is
  right only if this model is listed.
- **The suffix matches**: size, fuel, voltage, revision letter.
- **The date fits.** A unit made in 2009 should not be given the 2022 revision's wiring diagram without saying so.
  If the serial number was given, use the date it carries.
- **The country fits.** Gas and electrical rules, and so the instructions, differ between countries.

Give each result a plain confidence:

- **Exact**: the maker's own document, this model named in it.
- **Series**: the maker's document for the family; this model is listed among those it covers.
- **Likely**: a sister brand's or an archive's copy that appears to match; say what could not be confirmed.
- **Not found**: say so, and say what would find it (the serial number, a clearer photo of the plate, a call to
  the maker's technical line with the model and serial to hand).

## 5. What to hand back

Short, and usable on a phone with one hand:

```
Unit: <brand> <kind> <model number> (made <year, if known>)

| Document | What it covers | Where | Confidence |
|---|---|---|---|
| Installation instructions | clearances, venting, gas, wiring | <link> | Exact |
| Service manual | fault codes, test points | <link> | Series |
| Parts list | exploded views, part numbers | <link> | Exact |

Not found: wiring diagram (it is usually printed inside the blower door).
Recalls: none listed for this model as of <date>.
```

For the companion app's site package, the same facts go in the equipment list as data (see
`equipment.example.json` beside this file), so the unit's manuals come up when it is picked in the model.

## Rules

- **Never invent a link, a part number, a fault code or a setting.** If it was not read in a document, it is not
  given. "I could not find it" is a complete and useful answer.
- **Link to the document; do not copy it out.** Manuals are their makers' property. Quote only the line that
  answers the question, and say which page.
- **Safety first, plainly.** Gas, combustion venting, refrigerant and mains wiring are work for someone licensed
  for it, and in many places the law says so (in the United States, handling refrigerant needs EPA Section 608
  certification). Give the document; do not coach an unqualified person through the dangerous step. If something
  smells of gas or a carbon monoxide alarm is sounding, the advice is to leave and call the gas utility or the
  emergency number, not to read a manual.
- **Say what is a guess.** A date read from a serial number, a brand family, an archive copy: each is said to be
  what it is.
- Keep the owner's and the customer's details out of searches: a model number is enough.
