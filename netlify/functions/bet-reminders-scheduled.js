// netlify/functions/bet-reminders-scheduled.js
// Reminds teams with no bet in yet before the Wednesday-midday cutoff:
//   • Tuesday 7 pm Sydney: whoever's turn it is
//   • Wednesday 9 am Sydney: them again, plus the captain
// The cron in netlify.toml is in UTC and fires at both possible UTC hours
// (daylight saving moves Sydney between UTC+10 and UTC+11). reminderSlot()
// checks the Sydney clock, so only the right one of each pair sends.

const { createClient } = require('@supabase/supabase-js');
const { reminderSlot } = require('../../src/lib/betBoard.js');
const { sendBetReminders } = require('./lib/betBoard');
const { configured } = require('./lib/push');

exports.handler = async () => {
  const slot = reminderSlot(new Date());
  if (!slot) { console.log('[bet-reminders] Not a reminder hour in Sydney, skipping.'); return { statusCode: 200 }; }
  if (!configured()) { console.log('[bet-reminders] Push keys not set, skipping.'); return { statusCode: 200 }; }
  try {
    const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
    const { teams, sent } = await sendBetReminders(supabase, { slot });
    console.log(`[bet-reminders] ${slot}: ${teams} team(s) still to bet, ${sent} notification(s) sent.`);
  } catch (e) {
    console.error('[bet-reminders] Failed:', e.message);
    return { statusCode: 500 };
  }
  return { statusCode: 200 };
};
