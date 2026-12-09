// Test set: real symptoms with the expected UC service and urgency (human-checked labels).
export default [
  {"id":"seed-1","text":"kitchen switch se chingari aa rahi hai, burning smell","expected_service":"switch_socket_repair","expected_urgency":"urgent","source_url":""},
  {"id":"seed-2","text":"AC is running but blowing warm air since yesterday","expected_service":"ac_not_cooling","expected_urgency":"soon","source_url":""},
  {"id":"seed-3","text":"water dripping from the indoor AC unit onto the floor","expected_service":"ac_water_leak","expected_urgency":"soon","source_url":""},
  {"id":"seed-4","text":"bathroom tap keeps dripping even when closed tight","expected_service":"tap_repair","expected_urgency":"can_wait","source_url":""},
  {"id":"seed-5","text":"washing machine shows E18 error and water is not draining","expected_service":"washing_machine_repair","expected_urgency":"soon","source_url":""}
]
;
