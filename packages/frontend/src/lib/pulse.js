// Heart-rate limits for the watch page and its spoken readout. They match the console's heart-rate rule
// (normal 55–100 bpm). A value outside the range is shown as such and the console asks for a check; it is
// not a diagnosis.
export const PULSE_NORMAL = [55, 100];

/** 'within', 'above' or 'below' the normal range. */
export function pulseStatus(bpm) {
  if (bpm > PULSE_NORMAL[1]) return 'above';
  if (bpm < PULSE_NORMAL[0]) return 'below';
  return 'within';
}

export const PULSE_LABEL = { within: 'Within normal limits', above: 'Above normal limits', below: 'Below normal limits' };
export const PULSE_BADGE = { within: 'nominal', above: 'warning', below: 'warning' };

/** The English sentence the computer speaks, for example: "Heart rate is within normal limits. 79 beats per minute." */
export function pulseSentence(bpm) {
  const what = { within: 'within normal limits', above: 'above normal limits', below: 'below normal limits' }[pulseStatus(bpm)];
  return `Heart rate is ${what}. ${Math.round(bpm)} beats per minute.`;
}
