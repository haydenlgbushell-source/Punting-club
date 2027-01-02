// netlify/functions/auth.js — Node.js (CommonJS)
const { createClient } = require('@supabase/supabase-js');
const { isUUID, isString, isEmail, isDate } = require('./validate');
const { corsHeaders, rateLimit, bearerToken, safeEqual } = require('./security');
const { ageOn } = require('../../src/lib/auTime.js');
const { seasonState } = require('../../src/lib/season.js');
const { notifyJoinRequest } = require('./lib/push');
const resetEmail = require('./lib/resetEmail');

// Verify the caller's Supabase access token and return their auth user, or null.
// Used to authorise actions that must only touch the caller's own account.
const requireAuth = async (event) => {
  const token = bearerToken(event);
  if (!token) return null;
  const { data, error } = await supabase.auth.getUser(token);
  if (error || !data?.user) return null;
  return data.user;
};

const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
);

// A fresh, throwaway client for signing a member in (or up) with a password.
// signInWithPassword / signUp store the member's session on the client they're
// called on, and supabase-js then sends that member's token on every later
// query from the same client instead of the service-role key. Done on the
// shared `supabase` client above, that made every query after a login run as
// the member, which Row Level Security now blocks (login said "User profile
// not found"), and on a warm function it leaked one member's session into the
// next person's request. Never call these (or refreshSession) on the shared client.
const sessionClient = () => createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY,
  { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } }
);

// Normalise Australian mobile numbers to 04XXXXXXXX format
const normalisePhone = (raw) => {
  const digits = (raw || '').replace(/\D/g, '');
  if (/^04\d{8}$/.test(digits)) return digits;
  if (/^614\d{8}$/.test(digits)) return '0' + digits.slice(2);
  if (/^4\d{8}$/.test(digits))  return '0' + digits;
  return digits; // return as-is if unrecognised — let DB constraint catch it
};

// Resolve a user's teams: checks team_members first, then falls back to captain_id lookup.
// This handles the case where the team_members insert failed during signup.
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const resolveUserTeams = async (userId) => {
  // First fetch team_members without join to avoid UUID cast errors from stale local_ IDs
  const { data: rawMemberships } = await supabase
    .from('team_members')
    .select('team_id, role, can_bet')
    .eq('user_id', userId);

  // Filter to valid UUIDs only, then fetch team details
  const validTeamIds = (rawMemberships || []).map(m => m.team_id).filter(id => UUID_RE.test(String(id || '')));
  const membershipMeta = {};
  (rawMemberships || []).forEach(m => { membershipMeta[m.team_id] = m; });

  let teamRows = [];
  if (validTeamIds.length > 0) {
    const { data } = await supabase
      .from('teams')
      .select('*, competitions(*)')
      .in('id', validTeamIds);
    teamRows = data || [];
  }

  // Reconstruct memberships with team data
  const memberships = teamRows.map(t => ({
    team_id: t.id,
    role: membershipMeta[t.id]?.role,
    can_bet: membershipMeta[t.id]?.can_bet,
    teams: t,
  }));

  const memberTeamIds = new Set(validTeamIds);

  // Fallback: find teams where user is captain but has no team_members record
  const { data: captainedTeams } = await supabase
    .from('teams')
    .select('*, competitions(*)')
    .eq('captain_id', userId)
    .neq('status', 'suspended');

  const missingMemberships = (captainedTeams || [])
    .filter(t => !memberTeamIds.has(t.id))
    .map(t => ({ teams: t, role: 'captain', can_bet: true }));

  // If user is captain of a team but has no team_members record, auto-insert it
  for (const m of missingMemberships) {
    console.log('Repairing missing team_members record for captain', userId, 'team', m.teams.id);
    const { error: repairErr } = await supabase.from('team_members').insert({
      team_id:      m.teams.id,
      user_id:      userId,
      role:         'captain',
      can_bet:      true,
      deposit_paid: false,
    });
    if (repairErr) console.error('Auto-repair insert failed:', repairErr.message);
  }

  const allMemberships = [
    ...(memberships || []).map(m => ({ ...m.teams, myRole: m.role, myCanBet: m.can_bet })),
    ...missingMemberships.map(m => ({ ...m.teams, myRole: 'captain', myCanBet: true })),
  ];
  return allMemberships;
};

// Check the team part of a sign-up BEFORE any account is made, so a taken
// name or a wrong code never leaves a half-made account behind.
// Returns { compId } or { error }.
async function checkTeamSetup({ teamName, teamCode, competitionCode }) {
  if (teamName) {
    if (!competitionCode) return { error: 'Please choose the competition your team is entering.' };
    const { data: comp } = await supabase.from('competitions').select('id, status, start_date, weeks, max_teams').eq('code', String(competitionCode).toUpperCase()).maybeSingle();
    if (!comp || seasonState(comp).over) return { error: 'That competition isn’t taking new teams. Please choose another one.' };
    const max = parseInt(comp.max_teams, 10);
    if (max > 0) {
      const { count } = await supabase.from('teams').select('id', { count: 'exact', head: true }).eq('competition_id', comp.id);
      if ((count || 0) >= max) return { error: 'That competition is full. Ask the venue whether a spot can be opened up.' };
    }
    const { data: nameDup } = await supabase.from('teams').select('id').ilike('team_name', String(teamName).trim()).eq('competition_id', comp.id).maybeSingle();
    if (nameDup) return { error: `Team name "${String(teamName).trim()}" is already taken in this competition. Please choose a different name.` };
    return { compId: comp.id };
  }
  if (teamCode) {
    const { data: team } = await supabase.from('teams').select('id, competitions(status, start_date, weeks)').eq('team_code', String(teamCode).trim().toUpperCase()).maybeSingle();
    if (!team) return { error: 'Team code not found. Please check it with your captain.' };
    const tc = Array.isArray(team.competitions) ? team.competitions[0] : team.competitions;
    if (tc && seasonState(tc).over) return { error: 'This team’s season has finished, so it isn’t taking new members.' };
  }
  return {};
}

// Create a new team (captain) or request to join one by code, for a user who
// has just been created. Shared by phone sign-up and Google/Apple sign-up.
// Returns { team } or { error }.
async function setUpTeam(user, { firstName, lastName, cleanPhone, teamName, teamCode, buyInMode, competitionCode }) {
  let team = null;

  if (teamName) {
    let compId = null;
    if (competitionCode) {
      const { data: comp } = await supabase.from('competitions').select('id').eq('code', String(competitionCode).toUpperCase()).eq('status', 'active').maybeSingle();
      compId = comp?.id || null;
    }
    if (!compId) return { error: 'Please choose the competition your team is entering.' };
    const { randomBytes } = require('crypto');
    const CODE_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
    const genTeamCode = () => {
      const result = [];
      while (result.length < 6) {
        const byte = randomBytes(1)[0];
        if (byte < 252) result.push(CODE_CHARS[byte % 36]);
      }
      return result.join('');
    };
    let teamCodeGen, attempts = 0;
    do {
      teamCodeGen = genTeamCode();
      const { data: ex } = await supabase.from('teams').select('id').eq('team_code', teamCodeGen).maybeSingle();
      if (!ex) break;
    } while (++attempts < 10);

    // Enforce team name uniqueness within competition (case-insensitive)
    const nameQuery = supabase.from('teams').select('id').ilike('team_name', teamName.trim());
    if (compId) nameQuery.eq('competition_id', compId);
    const { data: nameDup } = await nameQuery.maybeSingle();
    if (nameDup) return { error: `Team name "${teamName.trim()}" is already taken in this competition. Please choose a different name.` };

    const { data: newTeam, error: teamError } = await supabase.from('teams').insert({
      team_code:      teamCodeGen,
      team_name:      teamName.trim(),
      captain_id:     user.id,
      competition_id: compId,
      buy_in_mode:    buyInMode || 'split',
      status:         'pending',
      finalised:      false,
    }).select().single();
    if (teamError) return { error: teamError.message };

    await supabase.from('users').update({ role: 'captain' }).eq('id', user.id);

    // Insert captain into team_members — check result and retry without betting_order if needed
    const { error: memberErr } = await supabase.from('team_members').insert({
      team_id:       newTeam.id,
      user_id:       user.id,
      role:          'captain',
      can_bet:       true,
      deposit_paid:  false,
      betting_order: 1,
    });
    if (memberErr) {
      console.error('team_members insert (with betting_order) failed:', memberErr.message);
      // Retry without betting_order in case the column doesn't exist
      const { error: memberErr2 } = await supabase.from('team_members').insert({
        team_id:      newTeam.id,
        user_id:      user.id,
        role:         'captain',
        can_bet:      true,
        deposit_paid: false,
      });
      if (memberErr2) console.error('team_members insert (minimal) also failed:', memberErr2.message);
    }

    // Increment competition team count
    if (compId) {
      const { error: rpcErr } = await supabase.rpc('increment_competition_teams', { comp_id: compId });
      if (rpcErr) {
        // Fallback: manual increment if RPC not available
        const { data: cd } = await supabase.from('competitions').select('teams_count').eq('id', compId).maybeSingle();
        if (cd) await supabase.from('competitions').update({ teams_count: (cd.teams_count || 0) + 1 }).eq('id', compId);
      }
    }

    // Notify admin of new team signup
    await supabase.from('admin_notifications').insert({
      type:    'new_team',
      title:   `New team registered: ${teamName.trim()}`,
      message: `${firstName} ${lastName} created team "${teamName.trim()}"${competitionCode ? ` for competition ${competitionCode}` : ''}. Phone: ${cleanPhone}.`,
      data:    { teamId: newTeam.id, teamCode: teamCodeGen, teamName: teamName.trim(), competitionCode: competitionCode || null, captainName: `${firstName} ${lastName}`, captainPhone: cleanPhone },
    });

    team = { ...newTeam, teamCode: teamCodeGen, team_code: teamCodeGen };

  } else if (teamCode) {
    const { data: existingTeam } = await supabase.from('teams').select('*').eq('team_code', teamCode.toUpperCase()).maybeSingle();
    if (!existingTeam) return { error: 'Team code not found.' };
    await supabase.from('team_members').insert({
      team_id:      existingTeam.id,
      user_id:      user.id,
      role:         'pending',
      can_bet:      false,
      deposit_paid: false,
    });
    await notifyJoinRequest(supabase, existingTeam.id, user.id);
    team = existingTeam;
  }
  return { team };
}

exports.handler = async (event) => {
  const HEADERS = corsHeaders(event);
  if (event.httpMethod === 'OPTIONS') return { statusCode: 200, headers: HEADERS, body: '' };
  if (event.httpMethod !== 'POST')    return { statusCode: 405, headers: HEADERS, body: 'Method not allowed' };

  let action, payload;
  try {
    const body = JSON.parse(event.body || '{}');
    action  = body.action;
    payload = body;
  } catch(e) {
    return { statusCode: 400, headers: HEADERS, body: JSON.stringify({ error: 'Invalid JSON' }) };
  }

  // Throttle credential-sensitive actions to blunt brute-force / stuffing.
  const RATE_LIMITS = {
    login:          { max: 8,  windowMs: 60_000 },
    signup:         { max: 5,  windowMs: 60_000 },
    admin_login:    { max: 6,  windowMs: 60_000 },
    reset_password: { max: 4,  windowMs: 60_000 },
    complete_reset: { max: 6,  windowMs: 60_000 },
    change_password:{ max: 6,  windowMs: 60_000 },
  };
  if (RATE_LIMITS[action]) {
    const rl = rateLimit(event, `auth:${action}`, RATE_LIMITS[action]);
    if (!rl.ok) {
      return { statusCode: 429, headers: { ...HEADERS, 'Retry-After': String(rl.retryAfter) }, body: JSON.stringify({ error: 'Too many attempts. Please wait a moment and try again.' }) };
    }
  }

  try {

    // ── SIGNUP ──────────────────────────────────────────────────────────────
    if (action === 'signup') {
      const { phone, password, firstName, lastName, email, dob, postcode, teamName, teamCode, buyInMode, competitionCode } = payload;
      if (!firstName || String(firstName).trim().length < 1 || String(firstName).length > 64)
        return { statusCode: 400, headers: HEADERS, body: JSON.stringify({ error: 'First name must be 1–64 characters.' }) };
      if (!lastName  || String(lastName).trim().length < 1  || String(lastName).length > 64)
        return { statusCode: 400, headers: HEADERS, body: JSON.stringify({ error: 'Last name must be 1–64 characters.' }) };
      if (!password  || String(password).length < 8 || String(password).length > 128)
        return { statusCode: 400, headers: HEADERS, body: JSON.stringify({ error: 'Password must be 8–128 characters.' }) };
      // Gambling-related service: members must be 18 or over.
      const age = ageOn(dob);
      if (age === null) return { statusCode: 400, headers: HEADERS, body: JSON.stringify({ error: 'Please enter your date of birth.' }) };
      if (age < 18) return { statusCode: 400, headers: HEADERS, body: JSON.stringify({ error: 'You must be 18 or over to join Punting Club.' }) };
      if (age > 120) return { statusCode: 400, headers: HEADERS, body: JSON.stringify({ error: 'Please check your date of birth.' }) };
      if (teamName && String(teamName).trim().length > 60)
        return { statusCode: 400, headers: HEADERS, body: JSON.stringify({ error: 'Team name must be 60 characters or fewer.' }) };
      const cleanPhone = normalisePhone(phone);
      if (!cleanPhone || cleanPhone.length < 10) {
        return { statusCode: 400, headers: HEADERS, body: JSON.stringify({ error: 'Invalid mobile number. Please use format: 0412 345 678' }) };
      }
      // Always use phone-based email so login always works
      const authEmail = `${cleanPhone}@puntingclub.app`;

      // Check phone not already registered
      const { data: existing } = await supabase.from('users').select('id').eq('phone', cleanPhone).maybeSingle();
      if (existing) return { statusCode: 400, headers: HEADERS, body: JSON.stringify({ error: 'That mobile number already has a Punting Club account. Log in with your mobile and password instead.' }) };

      const teamCheck = await checkTeamSetup({ teamName, teamCode, competitionCode });
      if (teamCheck.error) return { statusCode: 400, headers: HEADERS, body: JSON.stringify({ error: teamCheck.error }) };

      // Create Supabase auth user using phone-derived email (consistent with login)
      const { data: signUpData, error: signUpError } = await sessionClient().auth.signUp({
        email:    authEmail,
        password,
      });
      let authData;
      if (signUpError && /already registered|user already/i.test(signUpError.message)) {
        // Orphaned auth user: Supabase Auth has the account but the users table doesn't.
        // This happens when a previous signup partially failed. Try signing in with the
        // same credentials to recover the auth user ID and complete the registration.
        const { data: recoveredSession, error: recoveryErr } = await sessionClient().auth.signInWithPassword({ email: authEmail, password });
        if (recoveryErr || !recoveredSession?.user) {
          return { statusCode: 400, headers: HEADERS, body: JSON.stringify({ error: 'This mobile number has a partial registration on file. Please contact support or try a different number.' }) };
        }
        authData = { user: recoveredSession.user };
      } else if (signUpError || !signUpData?.user) {
        const msg = signUpError?.message || 'Signup failed — no user returned';
        return { statusCode: 400, headers: HEADERS, body: JSON.stringify({ error: msg }) };
      } else {
        authData = { user: signUpData.user };
      }

      // Insert user profile
      const { data: user, error: userError } = await supabase.from('users').insert({
        id:            authData.user.id,
        phone:         cleanPhone,
        first_name:    firstName,
        last_name:     lastName,
        email:         email || null,
        password_hash: 'supabase_auth',
        dob:           dob || null,
        postcode:      postcode || null,
        role:          'member',
        kyc_status:    'pending',
        active:        true,
      }).select().single();
      if (userError) return { statusCode: 400, headers: HEADERS, body: JSON.stringify({ error: userError.message }) };

      const setup = await setUpTeam(user, { firstName, lastName, cleanPhone, teamName, teamCode, buyInMode, competitionCode });
      if (setup.error) return { statusCode: 400, headers: HEADERS, body: JSON.stringify({ error: setup.error }) };
      const team = setup.team;

      // Sign in to get a session token so frontend can persist the session
      let sessionData = null;
      try {
        const { data: sd, error: signInErr } = await sessionClient().auth.signInWithPassword({ email: authEmail, password });
        if (!signInErr) sessionData = sd;
      } catch(e) {}

      return { statusCode: 200, headers: HEADERS, body: JSON.stringify({ user, team, session: sessionData?.session || null }) };
    }

    // ── GOOGLE / APPLE (Supabase OAuth) ────────────────────────────────────
    // The browser completes the Google/Apple sign-in with Supabase and sends its
    // access token here. Existing members get their profile; new ones are asked
    // to finish sign-up (mobile, date of birth 18+, team) via oauth_register.
    if (action === 'oauth_status') {
      const authUser = await requireAuth(event);
      if (!authUser) return { statusCode: 401, headers: HEADERS, body: JSON.stringify({ error: 'Sign-in expired. Please try again.' }) };
      const { data: user } = await supabase.from('users').select('*').eq('id', authUser.id).maybeSingle();
      if (user) {
        const teams = await resolveUserTeams(user.id);
        return { statusCode: 200, headers: HEADERS, body: JSON.stringify({ status: 'ok', user, teams }) };
      }
      const meta = authUser.user_metadata || {};
      const full = String(meta.full_name || meta.name || '').trim();
      const [given, ...rest] = full.split(/\s+/);
      return { statusCode: 200, headers: HEADERS, body: JSON.stringify({
        status: 'needs_profile',
        provider: authUser.app_metadata?.provider || null,
        prefill: {
          email:     authUser.email || meta.email || '',
          firstName: meta.given_name || meta.first_name || given || '',
          lastName:  meta.family_name || meta.last_name || rest.join(' ') || '',
        },
      }) };
    }

    if (action === 'oauth_register') {
      const authUser = await requireAuth(event);
      if (!authUser) return { statusCode: 401, headers: HEADERS, body: JSON.stringify({ error: 'Sign-in expired. Please sign in with Google or Apple again.' }) };
      const fail = (msg, code = 400) => ({ statusCode: code, headers: HEADERS, body: JSON.stringify({ error: msg }) });

      const { data: existingUser } = await supabase.from('users').select('*').eq('id', authUser.id).maybeSingle();
      if (existingUser) return { statusCode: 200, headers: HEADERS, body: JSON.stringify({ user: existingUser, team: null, alreadyRegistered: true }) };

      const { phone, firstName, lastName, email, dob, postcode, teamName, teamCode, buyInMode, competitionCode } = payload;
      if (!firstName || String(firstName).trim().length < 1 || String(firstName).length > 64) return fail('First name must be 1–64 characters.');
      if (!lastName  || String(lastName).trim().length < 1  || String(lastName).length > 64)  return fail('Last name must be 1–64 characters.');
      const age = ageOn(dob);
      if (age === null) return fail('Please enter your date of birth.');
      if (age < 18) return fail('You must be 18 or over to join Punting Club.');
      if (age > 120) return fail('Please check your date of birth.');
      if (teamName && String(teamName).trim().length > 60) return fail('Team name must be 60 characters or fewer.');
      const cleanPhone = normalisePhone(phone);
      if (!/^04\d{8}$/.test(cleanPhone)) return fail('Invalid mobile number. Please use format: 0412 345 678');
      const emailErr = isEmail(email || authUser.email);
      if (emailErr) return fail(emailErr);

      // A mobile number belongs to one account. If it's already registered the
      // person should log in with it instead (we don't merge accounts silently).
      const { data: phoneTaken } = await supabase.from('users').select('id').eq('phone', cleanPhone).maybeSingle();
      if (phoneTaken) return fail('That mobile number already has a Punting Club account. Log in with your mobile and password instead.', 409);
      const teamCheck = await checkTeamSetup({ teamName, teamCode, competitionCode });
      if (teamCheck.error) return fail(teamCheck.error);

      const { data: user, error: userError } = await supabase.from('users').insert({
        id:            authUser.id,
        phone:         cleanPhone,
        first_name:    String(firstName).trim(),
        last_name:     String(lastName).trim(),
        email:         (email || authUser.email || null),
        password_hash: `oauth:${authUser.app_metadata?.provider || 'unknown'}`,
        dob:           dob || null,
        postcode:      postcode || null,
        role:          'member',
        kyc_status:    'pending',
        active:        true,
      }).select().single();
      if (userError) return fail(userError.message);

      const setup = await setUpTeam(user, { firstName: String(firstName).trim(), lastName: String(lastName).trim(), cleanPhone, teamName, teamCode, buyInMode, competitionCode });
      if (setup.error) return fail(setup.error);
      return { statusCode: 200, headers: HEADERS, body: JSON.stringify({ user, team: setup.team }) };
    }

    // ── LOGIN ────────────────────────────────────────────────────────────────
    if (action === 'login') {
      const { phone, password } = payload;
      if (!phone || !String(phone).trim()) return { statusCode: 400, headers: HEADERS, body: JSON.stringify({ error: 'Mobile number is required.' }) };
      if (!password || !String(password).trim()) return { statusCode: 400, headers: HEADERS, body: JSON.stringify({ error: 'Password is required.' }) };
      const cleanPhone = normalisePhone(phone);
      const authEmail  = `${cleanPhone}@puntingclub.app`;

      // Step 1: Supabase auth
      const { data: authData, error: authError } = await sessionClient().auth.signInWithPassword({ email: authEmail, password });
      if (authError) return { statusCode: 401, headers: HEADERS, body: JSON.stringify({ error: 'Invalid mobile number or password. If you signed up with Google or Apple, use that button instead.' }) };
      if (!authData) return { statusCode: 500, headers: HEADERS, body: JSON.stringify({ error: 'Auth returned null' }) };

      // Step 2: Fetch user profile
      const { data: user, error: userErr } = await supabase.from('users').select('*').eq('phone', cleanPhone).maybeSingle();
      if (userErr) return { statusCode: 500, headers: HEADERS, body: JSON.stringify({ error: userErr.message }) };
      if (!user) return { statusCode: 401, headers: HEADERS, body: JSON.stringify({ error: 'User profile not found. Please contact support.' }) };
      if (user.active === false) return { statusCode: 403, headers: HEADERS, body: JSON.stringify({ error: 'This account has been switched off. Ask the club if you think that’s a mistake.' }) };

      // Step 3: Resolve teams
      const teams = await resolveUserTeams(user.id);

      return { statusCode: 200, headers: HEADERS, body: JSON.stringify({
        user,
        session: authData.session,
        teams,
      })};
    }

    // ── RESET PASSWORD (step 1: email a link) ───────────────────────────────
    // Auth addresses are made from the mobile number and can't get mail, so we
    // get a one-time recovery token from Supabase (generateLink sends nothing)
    // and email a link to the member's real address (users.email) ourselves.
    // The reply is the same whether or not the number is registered, so this
    // can't be used to find out who is a member. See lib/resetEmail.js.
    if (action === 'reset_password') {
      const { phone } = payload;
      if (!phone || !String(phone).trim()) return { statusCode: 400, headers: HEADERS, body: JSON.stringify({ error: 'Mobile number is required.' }) };
      if (!resetEmail.emailConfigured()) {
        return { statusCode: 200, headers: HEADERS, body: JSON.stringify({ success: true, mode: 'admin', message: 'Ask your club admin or captain to reset your password. They can issue you a temporary one.' }) };
      }
      const sameReply = { statusCode: 200, headers: HEADERS, body: JSON.stringify({ success: true, mode: 'email', message: 'If that mobile number has a Punting Club account with an email address, we’ve emailed it a reset link. The link works once and runs out in 1 hour. Check your junk folder too.' }) };
      const cleanPhone = normalisePhone(phone);
      if (!/^04\d{8}$/.test(cleanPhone)) return sameReply;
      try {
        const { data: user } = await supabase.from('users').select('id, first_name, phone, email, active').eq('phone', cleanPhone).maybeSingle();
        if (!user || user.active === false || isEmail(user.email) || !user.email) return sameReply;
        const { data: link, error: linkErr } = await supabase.auth.admin.generateLink({ type: 'recovery', email: `${cleanPhone}@puntingclub.app` });
        const tokenHash = link?.properties?.hashed_token;
        if (linkErr || !tokenHash) { console.error('reset_password: generateLink failed', linkErr?.message); return sameReply; }
        const mail = resetEmail.buildResetEmail({ firstName: user.first_name, phone: cleanPhone, link: resetEmail.resetLink(tokenHash) });
        const sent = await resetEmail.sendEmail({ to: user.email, ...mail });
        if (!sent.ok) console.error('reset_password: email failed', sent.error);
      } catch (e) {
        console.error('reset_password error:', e.message);
      }
      return sameReply;
    }

    // ── RESET PASSWORD (step 2: set the new password from the link) ─────────
    if (action === 'complete_reset') {
      const { token, newPassword } = payload;
      const fail = (msg, code = 400) => ({ statusCode: code, headers: HEADERS, body: JSON.stringify({ error: msg }) });
      if (!token || typeof token !== 'string' || token.length > 200) return fail('This reset link isn’t valid. Ask for a new one from the login screen.');
      if (!newPassword || String(newPassword).length < 8 || String(newPassword).length > 128) return fail('Password must be 8–128 characters.');
      // Throwaway client: verifyOtp stores the member's session on its client.
      const { data: otp, error: otpErr } = await sessionClient().auth.verifyOtp({ token_hash: token, type: 'recovery' });
      const authUser = otp?.user;
      if (otpErr || !authUser) return fail('This reset link has run out or was already used. Ask for a new one from the login screen.');
      const { data: user } = await supabase.from('users').select('id, phone, active').eq('id', authUser.id).maybeSingle();
      if (!user) return fail('We couldn’t find that account. Please contact the club.', 404);
      if (user.active === false) return fail('This account has been switched off. Ask the club if you think that’s a mistake.', 403);
      const { error: pwErr } = await supabase.auth.admin.updateUserById(authUser.id, { password: String(newPassword) });
      if (pwErr) return fail(pwErr.message);
      return { statusCode: 200, headers: HEADERS, body: JSON.stringify({ success: true, phone: user.phone }) };
    }

    // ── VERIFY SESSION ───────────────────────────────────────────────────────
    // Called on page refresh to re-fetch fresh user + team data from DB
    if (action === 'verify_session') {
      const { userId } = payload;
      if (!userId || String(userId).startsWith('local_') || isUUID(userId) !== null) {
        return { statusCode: 404, headers: HEADERS, body: JSON.stringify({ error: 'Invalid session' }) };
      }
      // Authorise: a session may only be verified by its own holder. This closes a
      // PII leak — user IDs are visible in the public leaderboard, so without this
      // anyone could dump any user's profile (dob, postcode, phone, email) by ID.
      const authUser = await requireAuth(event);
      if (!authUser || authUser.id !== userId) {
        return { statusCode: 401, headers: HEADERS, body: JSON.stringify({ error: 'Session verification failed' }) };
      }
      const { data: user, error: userErr } = await supabase
        .from('users').select('*').eq('id', userId).maybeSingle();
      if (userErr || !user) {
        return { statusCode: 404, headers: HEADERS, body: JSON.stringify({ error: 'User not found' }) };
      }
      const teams = await resolveUserTeams(userId);
      return { statusCode: 200, headers: HEADERS, body: JSON.stringify({ user, teams })};
    }

    // ── ADMIN LOGIN ──────────────────────────────────────────────────────────────
    if (action === 'admin_login') {
      const { createHmac } = require('crypto');
      const { id, password } = payload;

      const ADMIN_ACCOUNTS = {
        'admin': { pw: process.env.ADMIN_PW_OWNER, role: 'owner',    name: 'Owner Admin' },
        'cm':    { pw: process.env.ADMIN_PW_CM,    role: 'campaign',  name: 'Campaign Manager' },
        'pub':   { pw: process.env.ADMIN_PW_PUB,   role: 'pub_admin', name: 'Pub Admin (RSL)' },
      };

      const cleanId = String(id || '').trim();
      const acct    = ADMIN_ACCOUNTS[cleanId];

      if (!acct || !acct.pw || !safeEqual(acct.pw, String(password || ''))) {
        return { statusCode: 401, headers: HEADERS, body: JSON.stringify({ error: 'Invalid admin credentials.' }) };
      }

      const secret = process.env.ADMIN_JWT_SECRET;
      if (!secret) {
        return { statusCode: 500, headers: HEADERS, body: JSON.stringify({ error: 'Admin authentication not configured on server.' }) };
      }

      const exp          = Date.now() + 8 * 60 * 60 * 1000; // 8 hours
      const tokenPayload = Buffer.from(JSON.stringify({ id: cleanId, role: acct.role, name: acct.name, exp })).toString('base64');
      const sig          = createHmac('sha256', secret).update(tokenPayload).digest('hex');
      const token        = `${tokenPayload}.${sig}`;

      return { statusCode: 200, headers: HEADERS, body: JSON.stringify({ token, role: acct.role, name: acct.name }) };
    }

    // ── REFRESH SESSION ──────────────────────────────────────────────────────
    // Exchange a refresh token for a fresh access token so the client can keep
    // calling authenticated endpoints without forcing a re-login every hour.
    if (action === 'refresh') {
      const { refreshToken } = payload;
      if (!refreshToken) return { statusCode: 400, headers: HEADERS, body: JSON.stringify({ error: 'refreshToken required' }) };
      // Throwaway client: refreshSession stores the member's new session on the
      // client it runs on, which would make the shared service-role client query
      // as that member and break the next login on a warm function.
      const { data, error } = await sessionClient().auth.refreshSession({ refresh_token: refreshToken });
      if (error || !data?.session) return { statusCode: 401, headers: HEADERS, body: JSON.stringify({ error: 'Session expired' }) };
      return { statusCode: 200, headers: HEADERS, body: JSON.stringify({ access_token: data.session.access_token, refresh_token: data.session.refresh_token }) };
    }

    // ── UPDATE PROFILE ───────────────────────────────────────────────────────
    if (action === 'update_profile') {
      const { userId, firstName, lastName, email, dob, postcode } = payload;
      if (!userId || isUUID(userId) !== null) return { statusCode: 400, headers: HEADERS, body: JSON.stringify({ error: 'Invalid userId.' }) };
      // Authorise: caller must be signed in as the account being edited.
      const authUser = await requireAuth(event);
      if (!authUser) return { statusCode: 401, headers: HEADERS, body: JSON.stringify({ error: 'Please log in again to update your profile.' }) };
      if (authUser.id !== userId) return { statusCode: 403, headers: HEADERS, body: JSON.stringify({ error: 'You can only edit your own profile.' }) };
      if (!firstName || String(firstName).trim().length < 1 || String(firstName).length > 64)
        return { statusCode: 400, headers: HEADERS, body: JSON.stringify({ error: 'First name must be 1–64 characters.' }) };
      if (!lastName || String(lastName).trim().length < 1 || String(lastName).length > 64)
        return { statusCode: 400, headers: HEADERS, body: JSON.stringify({ error: 'Last name must be 1–64 characters.' }) };
      const emailErr = isEmail(email);
      if (emailErr) return { statusCode: 400, headers: HEADERS, body: JSON.stringify({ error: emailErr }) };
      if (postcode && (String(postcode).trim().length < 4 || String(postcode).trim().length > 10))
        return { statusCode: 400, headers: HEADERS, body: JSON.stringify({ error: 'Postcode must be 4–10 characters.' }) };

      const updates = {
        first_name: String(firstName).trim(),
        last_name:  String(lastName).trim(),
        email:      email ? String(email).trim() : null,
        dob:        dob   ? String(dob).trim()   : null,
        postcode:   postcode ? String(postcode).trim() : null,
      };

      const { data: updated, error: updateErr } = await supabase
        .from('users').update(updates).eq('id', userId).select().single();
      if (updateErr) return { statusCode: 400, headers: HEADERS, body: JSON.stringify({ error: updateErr.message }) };
      return { statusCode: 200, headers: HEADERS, body: JSON.stringify({ user: updated }) };
    }

    // ── CHANGE PASSWORD ──────────────────────────────────────────────────────
    if (action === 'change_password') {
      const { userId, currentPassword, newPassword } = payload;
      if (!userId || isUUID(userId) !== null) return { statusCode: 400, headers: HEADERS, body: JSON.stringify({ error: 'Invalid userId.' }) };
      if (!newPassword || String(newPassword).length < 8 || String(newPassword).length > 128)
        return { statusCode: 400, headers: HEADERS, body: JSON.stringify({ error: 'Password must be 8–128 characters.' }) };
      if (!currentPassword || !String(currentPassword).trim())
        return { statusCode: 400, headers: HEADERS, body: JSON.stringify({ error: 'Current password is required.' }) };

      // Prove ownership of the account before changing its password. Without this,
      // any caller could reset any user's password by supplying their user ID.
      const { data: acct, error: acctErr } = await supabase.from('users').select('phone').eq('id', userId).maybeSingle();
      if (acctErr || !acct) return { statusCode: 404, headers: HEADERS, body: JSON.stringify({ error: 'User not found.' }) };
      const { error: verifyErr } = await sessionClient().auth.signInWithPassword({
        email:    `${acct.phone}@puntingclub.app`,
        password: String(currentPassword),
      });
      if (verifyErr) return { statusCode: 401, headers: HEADERS, body: JSON.stringify({ error: 'Current password is incorrect.' }) };

      const { error: pwErr } = await supabase.auth.admin.updateUserById(userId, { password: newPassword });
      if (pwErr) return { statusCode: 400, headers: HEADERS, body: JSON.stringify({ error: pwErr.message }) };
      return { statusCode: 200, headers: HEADERS, body: JSON.stringify({ success: true }) };
    }

    return { statusCode: 400, headers: HEADERS, body: JSON.stringify({ error: `Unknown action: ${action}` }) };

  } catch (err) {
    console.error('Auth function error:', err);
    return { statusCode: 500, headers: HEADERS, body: JSON.stringify({ error: err.message }) };
  }
};
