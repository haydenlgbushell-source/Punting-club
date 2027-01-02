// 18+ check at sign-up. Sign-up now asks for an "I'm 18 or over" tick instead
// of a date of birth. A date of birth, if one is still sent (older app
// versions), must also show 18 or over. Returns an error message, or null.
import { ageOn } from './auTime.js';

export function adultCheck(dob, over18, now = new Date()) {
  if (dob) {
    const age = ageOn(dob, now);
    if (age === null) return 'Please check your date of birth.';
    if (age < 18) return 'You must be 18 or over to join Punting Club.';
    if (age > 120) return 'Please check your date of birth.';
    return null;
  }
  return over18 === true ? null : 'Please confirm you are 18 or over to join Punting Club.';
}
