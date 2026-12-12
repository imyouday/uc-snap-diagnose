// UC repair service map: the AI must pick one of these ids. Symptoms guide matching (English + Hinglish).
export const SERVICES = [
  // AC
  { id: "ac_not_cooling", group: "AC repair", name: "AC repair · not cooling", pro: "AC technician", symptoms: "AC on but warm air, not cooling, weak cooling, cooling stopped, ice on pipes, gas leak or refill, thanda nahi kar raha, gas khatam" },
  { id: "ac_water_leak", group: "AC repair", name: "AC repair · water leakage", pro: "AC technician", symptoms: "water dripping from indoor unit, AC se paani tapak raha, drain pipe blocked" },
  { id: "ac_power_noise", group: "AC repair", name: "AC repair · not turning on / noise", pro: "AC technician", symptoms: "AC won't start, remote not working, loud noise, vibration, trips MCB, smells burnt" },
  { id: "ac_service", group: "AC service", name: "AC service (cleaning)", pro: "AC technician", symptoms: "routine cleaning only: dusty filters, bad smell, yearly service, foam jet. If the AC is not cooling, not working or broken, use AC repair instead" },
  // Appliances
  { id: "washing_machine_repair", group: "Appliance repair", name: "Washing machine repair", pro: "Appliance technician", symptoms: "not spinning, not draining, error code (E18 etc.), water leaking, loud drum noise, door won't open" },
  { id: "refrigerator_repair", group: "Appliance repair", name: "Refrigerator repair", pro: "Appliance technician", symptoms: "fridge not cooling, ice build-up, water under fridge, compressor noise, fridge band" },
  { id: "water_purifier_repair", group: "Appliance repair", name: "Water purifier (RO) repair", pro: "RO technician", symptoms: "RO not giving water, bad taste, leaking, filter change, purifier beeping" },
  { id: "geyser_repair", group: "Appliance repair", name: "Geyser repair", pro: "Appliance technician", symptoms: "no hot water, water not heating, thermostat or heating element, indicator light (red/green) not on, geyser leaking or overflowing, tripping, too hot, shock from geyser, garam paani nahi, gijar" },
  { id: "microwave_repair", group: "Appliance repair", name: "Microwave repair", pro: "Appliance technician", symptoms: "microwave not heating, sparks inside, turntable not rotating, display dead" },
  { id: "chimney_repair", group: "Appliance repair", name: "Kitchen chimney repair", pro: "Appliance technician", symptoms: "chimney not sucking smoke, motor noise, oil dripping, chimney not starting" },
  { id: "tv_repair", group: "Appliance repair", name: "TV repair", pro: "Appliance technician", symptoms: "TV no display, lines on screen, no sound, not turning on" },
  // Electrician
  { id: "switch_socket_repair", group: "Electrician", name: "Electrician · switch & socket repair", pro: "Electrician", symptoms: "sparking switch, burnt socket, loose switch, plug not working, switch se chingari, board jal gaya" },
  { id: "fan_repair", group: "Electrician", name: "Electrician · fan repair / install", pro: "Electrician", symptoms: "fan slow, fan noise, regulator not working, fan not running, install new fan" },
  { id: "light_fitting", group: "Electrician", name: "Electrician · lights & fixtures", pro: "Electrician", symptoms: "tube light flickering, light not working, install light, holder burnt" },
  { id: "wiring_mcb", group: "Electrician", name: "Electrician · wiring & MCB fault", pro: "Electrician", symptoms: "MCB keeps tripping, power gone in one room, wiring smell, short circuit, shock from wall, earthing problem" },
  { id: "inverter_repair", group: "Electrician", name: "Electrician · inverter & stabiliser", pro: "Electrician", symptoms: "inverter not charging, battery backup low, inverter beeping, stabiliser issue" },
  // Plumber
  { id: "tap_repair", group: "Plumber", name: "Plumber · tap & mixer repair", pro: "Plumber", symptoms: "dripping tap, broken tap, mixer leaking, low pressure from tap, nal tapak raha" },
  { id: "pipe_leak", group: "Plumber", name: "Plumber · pipe leakage", pro: "Plumber", symptoms: "pipe leaking, water under sink, wet patch from pipe, burst pipe, paani leak ho raha" },
  { id: "drain_blockage", group: "Plumber", name: "Plumber · drain & sink blockage", pro: "Plumber", symptoms: "sink blocked, water not draining, bathroom drain clogged, bad smell from drain" },
  { id: "toilet_repair", group: "Plumber", name: "Plumber · toilet & flush repair", pro: "Plumber", symptoms: "flush not working, toilet leaking, continuous running water, commode blocked" },
  { id: "water_motor_repair", group: "Plumber", name: "Plumber · water motor & tank", pro: "Plumber", symptoms: "motor not pumping, tank overflow, no water in taps, motor noise" },
  // Carpenter
  { id: "door_lock_repair", group: "Carpenter", name: "Carpenter · door, lock & hinge", pro: "Carpenter", symptoms: "door not closing, lock stuck, hinge broken, door jammed, handle loose" },
  { id: "furniture_repair", group: "Carpenter", name: "Carpenter · furniture repair", pro: "Carpenter", symptoms: "drawer stuck, cupboard door broken, bed creaking, chair broken, channel broken" },
  // Walls
  { id: "waterproofing_inspection", group: "Waterproofing", name: "Wall dampness & seepage inspection", pro: "Waterproofing expert", symptoms: "damp patch, seepage, paint peeling, white salt on wall (shora), ceiling leak in rain, seelan" },
  // Fallback
  { id: "inspection_visit", group: "Inspection", name: "Technician inspection visit", pro: "Technician", symptoms: "not sure what it is, several issues, anything that doesn't fit the list" },
];

export const SERVICE_IDS = new Set(SERVICES.map((s) => s.id));
export const byId = (id) => SERVICES.find((s) => s.id === id);
