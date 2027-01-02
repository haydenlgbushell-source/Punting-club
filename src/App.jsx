import React, { useState, useRef, useCallback, useEffect, useLayoutEffect } from 'react';
import { ErrorBoundary } from './components/ErrorBoundary.jsx';
import Modal from './components/Modal.jsx';
import MobileTabBar from './components/MobileTabBar.jsx';
import Badge from './components/Badge.jsx';
import LegDot from './components/LegDot.jsx';
import PermissionBadge from './components/PermissionBadge.jsx';
import BetSlipCard from './components/BetSlipCard.jsx';
import SlipPhotos from './components/SlipPhotos.jsx';
import PasswordInput, { PasswordStrength } from './components/PasswordInput.jsx';
import { ForgotPassword, ResetPasswordModal } from './components/PasswordReset.jsx';
import SupportChat from './components/SupportChat.jsx';
import { mapLeaderboardRows } from './lib/leaderboardRows.js';
import FaqView from './components/views/FaqView.jsx';
import CompetitionView from './components/views/CompetitionView.jsx';
import HomeView from './components/views/HomeView.jsx';
import LeaderboardView from './components/views/LeaderboardView.jsx';
import WeeklySummaryView from './components/views/WeeklySummaryView.jsx';
import MyTeamView from './components/views/MyTeamView.jsx';
import StillToBetCard from './components/StillToBetCard.jsx';
import { AppContext } from './context/AppContext.jsx';
import { genCode, parseAnalysisJSON, validatePhone, calcCurrentWeek } from './utils.js';
import {
  apiSignUp, apiLogin, apiVerifySession, apiAdminLogin,
  apiGetActiveCompetitions, apiCreateCompetition, apiUpdateCompStatus, apiDeleteCompetition, apiAdvanceWeek,
  apiGetAllTeams, apiUpdateTeam, apiDeleteTeam, apiFinaliseTeam,
  apiGetTeamMembers, apiApproveMember, apiRejectMember, apiUpdateMember, apiTransferCaptain, apiLeaveTeam, apiSaveBettingOrder, apiReopenTeam,
  apiSubmitBet, apiSaveBetSlip, apiGetAllBets, apiUpdateBetResult, apiUpdateBetLeg, apiRejectBet, apiCorrectBet, apiJoinExistingTeam, apiGetTeamPreview,
  apiGetLeaderboard, apiGetAllUsers, apiUpdateKyc, apiDeleteUser, apiSetUserActive, apiGetAuditLog, apiUpdateCompetition,
  apiCreateAdditionalTeam, apiGetAllCompetitions, apiGetTeam,
  apiSetAnyoneCanBet,
  apiRequestCompetition, apiGetCompetitionRequests, apiUpdateCompetitionRequest, apiGetCompetitionByCode,
  apiGetAdminNotifications, apiMarkNotificationRead, apiMarkAllNotificationsRead,
  apiUpdateProfile, apiChangePassword, apiAdminResetPassword, apiOAuthStatus, apiOAuthRegister,
  apiGenerateRecap, apiTriggerResultsCheck, postWithAuth,
  apiGetBetBoard, apiSendBetReminders,
} from './api.js';
import { buildSlipPrompt } from './lib/slipPrompt.js';
import { pushState, enablePush, disablePush, registerServiceWorker, resyncPush } from './lib/push.js';
import { betStatus } from './lib/betMath.js';
import { seasonState, seasonLabel, openCompetitions, seasonStartLabel } from './lib/season.js';
import { weeklyBudget } from './lib/weeklyLimit.js';
import BetBudget, { money } from './components/BetBudget.jsx';
import { oauthEnabled, oauthProviders, startOAuth, isOAuthReturn, finishOAuthFromUrl } from './lib/supabaseClient.js';
import { nextCutoff, formatAuDateTime, formatCutoff } from './lib/auTime.js';
import { whatsappUrl, smsUrl, shareOrCopy } from './lib/share.js';
import { Trophy, Zap, Users, TrendingUp, ArrowRight, Menu, X, Sparkles, RotateCcw, CheckCircle, AlertCircle, Clock, ChevronDown, ChevronUp, Shield, Eye, Edit3, Lock, UserCheck, Activity, Database, Bell, Search, Filter, MoreVertical, Download, RefreshCw, Hash, DollarSign, FileText, Share2, Crown, LogOut, Home, BookOpen, BarChart3, ChevronRight, Building2, Smartphone, XCircle, MinusCircle, Loader2, User, MapPin, Star, CalendarRange, LayoutDashboard, Settings2, HelpCircle, Camera, Image as ImageIcon, ChevronLeft, MessageCircle, MessageSquare } from 'lucide-react';

// ─── MAIN COMPONENT ───────────────────────────────────────────────────────────
// Admin choices for how a competition's jackpot is split (see src/lib/jackpot.js).
const PAYOUT_OPTIONS = [
  ['winner_takes_all', '🥇 Winner Takes All',  'The top team takes the whole jackpot'],
  ['top2',             '🥇🥈 1st + Runner-Up', '1st takes 70%, 2nd takes 30%'],
  ['top3',             '🥇🥈🥉 Top 3',         '1st 60%, 2nd 25%, 3rd 15%'],
];

export default function PuntingClub() {
  // Nav
  const [activeNav, setActiveNav] = useState('home');
  const [navHistory, setNavHistory] = useState([]);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [showAccountSheet, setShowAccountSheet] = useState(false);
  // Push notifications on this device: 'unsupported' | 'ios-install' | 'denied' | 'on' | 'off'
  const [pushStatus, setPushStatus] = useState('off');
  const [pushBusy, setPushBusy] = useState(false);

  // Auth
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [currentUser, setCurrentUser] = useState(null);
  const [loginPhone, setLoginPhone] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [showLoginModal, setShowLoginModal] = useState(false);
  const [showForgot, setShowForgot] = useState(false);
  // Emailed reset links open /?reset=TOKEN (see netlify/functions/lib/resetEmail.js).
  const [resetToken, setResetToken] = useState(() => {
    try { return (new URLSearchParams(window.location.search).get('reset') || '').trim() || null; } catch (_) { return null; }
  });

  // Signup
  const [showSignupModal, setShowSignupModal] = useState(false);
  const [apiLoading, setApiLoading] = useState(false);
  const [apiError, setApiError]     = useState(null);
  const [signupMode, setSignupMode] = useState(null); // 'create' | 'join'
  const [signupStep, setSignupStep] = useState(1);     // 1 = about you, 2 = team + password
  useEffect(() => { if (!showSignupModal) setSignupStep(1); }, [showSignupModal]);
  // Set while a Google/Apple user finishes sign-up: { provider, email }
  const [oauthPending, setOauthPending] = useState(null);
  const [oauthBusy, setOauthBusy] = useState(false);

  // Create / join additional team (logged-in users)
  const [showCreateTeamModal, setShowCreateTeamModal] = useState(false);
  const [teamModalTab, setTeamModalTab]               = useState('create'); // 'create' | 'join'
  const [createTeamForm, setCreateTeamForm]           = useState({ teamName: '', competitionCode: '', buyInMode: 'split' });
  const [createTeamLoading, setCreateTeamLoading]     = useState(false);
  const [createTeamError, setCreateTeamError]         = useState(null);
  const [joinTeamCode, setJoinTeamCode]               = useState('');
  // Team behind a code someone is joining with: { code, teamName, competitionName, buyIn } or { code, error }.
  const [teamPreview, setTeamPreview]                 = useState(null);
  const [arrivedByInvite, setArrivedByInvite]         = useState(false); // opened sign-up from an invite link
  const [joinTeamLoading, setJoinTeamLoading]         = useState(false);
  const [joinTeamError, setJoinTeamError]             = useState(null);
  const [joinTeamSuccess, setJoinTeamSuccess]         = useState(null);

  // Active competitions from Supabase (for signup dropdown)
  const [activeCompetitions, setActiveCompetitions] = useState([]);
  const [currentTeamId, setCurrentTeamId] = useState(null);
  const [formData, setFormData] = useState({
    firstName: '', lastName: '', phone: '', dob: '', postcode: '', over18: false,
    email: '', password: '', confirmPassword: '',
    teamName: '', teamCode: '', buyInMode: 'captain', // captain | split
    competitionCode: '',
  });

  // Leaderboard
  const [leaderboardTeams, setLeaderboardTeams] = useState([]);
  const [selectedTeamIdx, setSelectedTeamIdx] = useState(null);
  const [leaderboardView, setLeaderboardView] = useState('current'); // 'current' | 'season'
  // Per-competition fetch timestamps — used to avoid redundant network calls
  const leaderboardFetchedAt = useRef({}); // compCode → Date.now()
  const LEADERBOARD_TTL_MS = 3 * 60 * 1000; // 3 minutes

  // My Team
  const [pendingMembers, setPendingMembers] = useState([]);
  const [teamMembers, setTeamMembers] = useState([]);
  const [bettingOrder, setBettingOrder] = useState([]); // [{ user_id, name }] in rotation order
  // Rotation from team members: active members who can bet, in the captain's saved
  // order (team_members.betting_order), then anyone new at the end.
  const orderFromMembers = (members) => (members || [])
    .filter(m => m.role !== 'pending' && m.role !== 'view-only' && (m.can_bet || m.canBet) && m.user_id)
    .map((m, i) => ({ user_id: m.user_id, name: m.name || 'Member', pos: m.betting_order ?? 1e6 + i }))
    .sort((a, b) => a.pos - b.pos)
    .map(({ user_id, name }) => ({ user_id, name }));
  const [showInviteModal, setShowInviteModal] = useState(false);
  const [showOrderModal, setShowOrderModal] = useState(false);
  const [anyoneCanBetSaved, setAnyoneCanBetSaved] = useState({}); // teamId → value just saved by the captain
  const [teamFinalised, setTeamFinalised] = useState(false);
  const [showFinaliseModal, setShowFinaliseModal] = useState(false);
  const [depositPerMember, setDepositPerMember] = useState(null); // calculated on finalise
  const [showCreateComp, setShowCreateComp] = useState(false);
  const [newComp, setNewComp] = useState({ name:'', pub:'', buyIn:'$1,000', maxTeams:'', startDate:'', endDate:'', isPrivate: false, payoutStructure:'winner_takes_all' });
  const [phoneError, setPhoneError] = useState('');

  // Competition request (public home page)
  const [showRequestCompModal, setShowRequestCompModal] = useState(false);
  const [requestCompStep, setRequestCompStep] = useState(1);
  const [requestCompForm, setRequestCompForm] = useState({
    contactName: '', contactPhone: '', contactEmail: '',
    pubName: '', compName: '', estimatedTeams: '',
    preferredStartDate: '', preferredEndDate: '',
    buyIn: '', isPrivate: false, notes: '',
  });
  const [requestCompLoading, setRequestCompLoading] = useState(false);
  const [requestCompSuccess, setRequestCompSuccess] = useState(false);
  const [requestCompError, setRequestCompError] = useState(null);

  // Admin competition requests
  const [adminCompRequests, setAdminCompRequests] = useState([]);

  // Private competition code lookup in signup
  const [privateCompLookup, setPrivateCompLookup] = useState(null);
  const [privateCompLookupLoading, setPrivateCompLookupLoading] = useState(false);
  const [privateCompLookupError, setPrivateCompLookupError] = useState(null);

  // Which competition is being viewed on leaderboard / weekly / team pages
  const [viewedCompetitionCode, setViewedCompetitionCode] = useState(null);
  // Which specific team the user is viewing within the current competition (null = first team)
  const [viewedTeamId, setViewedTeamId] = useState(null);
  // Controls the profile-chip team-switcher dropdown
  const [showTeamSwitcher, setShowTeamSwitcher] = useState(false);

  // Admin state
  const [isAdminLoggedIn, setIsAdminLoggedIn] = useState(false);
  const [showAdminPanel, setShowAdminPanel] = useState(false);
  const [adminUser, setAdminUser] = useState(null);
  const [adminLoginId, setAdminLoginId] = useState('');
  const [adminLoginPw, setAdminLoginPw] = useState('');
  const [adminToken, setAdminToken] = useState(null);
  const [showAdminLogin, setShowAdminLogin] = useState(false);
  const [betBoard, setBetBoard] = useState(null); // admin: each open comp's teams, still-to-bet first
  const [betBoardState, setBetBoardState] = useState({ loading: false, error: null });
  const [reminding, setReminding] = useState(null); // team id, or 'all', while a reminder sends
  const [adminTab, setAdminTab] = useState('dashboard'); // dashboard | teams | users | bets | competitions | security
  const [adminTeams, setAdminTeams] = useState([]);
  const [adminUsers, setAdminUsers] = useState([]);
  const [adminBets, setAdminBets] = useState([]);
  const [adminComps, setAdminComps] = useState([]);
  const [adminSearch, setAdminSearch] = useState('');
  const [adminBetFilter, setAdminBetFilter] = useState('review'); // review | pending | settled | all
  const [adminAuditLog, setAdminAuditLog] = useState([]);
  const [editingBetField, setEditingBetField] = useState(null); // { betId, field } being inline-edited in admin
  const [expandedBetId, setExpandedBetId] = useState(null); // bet whose legs are shown in admin
  const [legNotes, setLegNotes] = useState({}); // {legId: resultNote string}
  const [expandedCompId, setExpandedCompId] = useState(null); // which comp shows team list
  const [expandedTeamId, setExpandedTeamId] = useState(null); // which team shows member list in admin
  const [editingCompId, setEditingCompId] = useState(null);   // comp being edited inline
  const [editCompForm, setEditCompForm] = useState({});        // edit form values
  const [adminLoadError, setAdminLoadError] = useState(null);
  const [adminLoading, setAdminLoading] = useState(false);
  const [triggeringResults, setTriggeringResults] = useState(false);
  const [adminNotifs, setAdminNotifs] = useState([]);
  const [showNotifPanel, setShowNotifPanel] = useState(false);

  // Profile editing
  const [showProfileModal, setShowProfileModal] = useState(false);
  const [profileTab, setProfileTab] = useState('details'); // 'details' | 'password'
  const [profileForm, setProfileForm] = useState({ firstName: '', lastName: '', email: '', dob: '', postcode: '' });
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileError, setProfileError] = useState(null);
  const [profileSuccess, setProfileSuccess] = useState(null);
  const [pwForm, setPwForm] = useState({ currentPassword: '', newPassword: '', confirmPassword: '' });

  // Bet Analyzer
  const [showBetAnalyzer, setShowBetAnalyzer] = useState(false);
  const [uploadedImages, setUploadedImages] = useState([]);
  const [analyzedBet, setAnalyzedBet] = useState(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [selectedTeamForBet, setSelectedTeamForBet] = useState('');
  const [showBetResults, setShowBetResults] = useState(false);
  const [submittingBet, setSubmittingBet] = useState(false);
  const fileInputRef = useRef(null);
  const cameraInputRef = useRef(null);

  // Result checking
  const [lastChecked] = useState(null);
  const [resultLog] = useState([]);

  // Captain join-request notifications
  const [joinRequestNotifs, setJoinRequestNotifs] = useState([]);
  const [showJoinRequestNotif, setShowJoinRequestNotif] = useState(false);
  const knownPendingIdsRef = useRef(new Set()); // IDs already shown to captain

  // Toast notifications
  const [toasts, setToasts] = useState([]);
  const dismissToast = useCallback((id) => {
    setToasts(prev => prev.filter(t => t.id !== id));
  }, []);
  const showToast = useCallback((message, type = 'info') => {
    const id = Date.now() + Math.random();
    // Cap at the 3 most recent so bursts don't stack off-screen
    setToasts(prev => [...prev.slice(-2), { id, message, type }]);
    setTimeout(() => setToasts(prev => prev.filter(t => t.id !== id)), 3800);
  }, []);

  // Scroll to top on page navigation
  useLayoutEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, [activeNav]);

  // ── AUTH ──────────────────────────────────────────────────────────────────
  const handleLogin = useCallback(async (e) => {
    e.preventDefault();
    if (!loginPhone.trim()) { setApiError('Please enter your mobile number.'); return; }
    const loginPhoneCheck = validatePhone(loginPhone);
    if (!loginPhoneCheck.valid) {
      setApiError('Please enter a valid Australian mobile number. Example: 0412 345 678');
      return;
    }
    if (!loginPassword.trim()) { setApiError('Please enter your password.'); return; }
    setApiLoading(true);
    setApiError(null);

    try {
      // Try Supabase auth first
      const result = await apiLogin(loginPhone, loginPassword);
      const user   = result.user;
      const teams  = result.teams || [];
      const myTeam = teams.find(t => t.myRole !== 'pending') || teams[0];
      // competitions may be nested as object or array depending on join
      const compCode = myTeam?.competitions?.code || (Array.isArray(myTeam?.competitions) ? myTeam.competitions[0]?.code : null);
      const sessionUser = { ...user, teamId: myTeam?.id, teamCode: myTeam?.team_code, teamName: myTeam?.team_name, role: myTeam?.myRole || user.role, firstName: user.first_name, lastName: user.last_name, competitionCode: compCode, allTeamIds: teams.filter(t => t.myRole !== 'pending').map(t => t.id) };
      setCurrentUser(sessionUser);
      setCurrentTeamId(myTeam?.id || null);
      setIsLoggedIn(true);
      setShowLoginModal(false);
      setLoginPhone(''); setLoginPassword('');
      if (myTeam?.id) setActiveNav('team');
      // Persist session so refresh doesn't log out
      try { localStorage.setItem('pc_session', JSON.stringify({ user, teamId: myTeam?.id, teamCode: myTeam?.team_code, teamName: myTeam?.team_name, role: myTeam?.myRole || user.role, competitionCode: compCode, token: result.session?.access_token || 'ok', refreshToken: result.session?.refresh_token || null, allTeamIds: teams.filter(t => t.myRole !== 'pending').map(t => t.id) })); } catch(e) {}
      if (myTeam?.id) {
        try {
          const members = await apiGetTeamMembers(myTeam.id);
          const mapped = members.map(m => ({ ...m, name: `${m.users?.first_name} ${m.users?.last_name}`.trim(), phone: m.users?.phone, depositPaid: m.deposit_paid, canBet: m.can_bet, betting_order: m.betting_order ?? null }));
          // Always ensure the logged-in user appears in the list
          const selfInList = mapped.some(m => m.user_id === user.id);
          if (!selfInList) {
            mapped.unshift({ user_id: user.id, role: myTeam.myRole || user.role, can_bet: true, canBet: true, deposit_paid: false, depositPaid: false, name: `${user.first_name} ${user.last_name}`.trim(), phone: user.phone });
          }
          setTeamMembers(mapped);
          const approved = mapped.filter(m => m.role !== 'pending');
          if (approved.length > 0) setBettingOrder(orderFromMembers(mapped));
        } catch(e) { 
          // Fallback: at minimum show the logged-in user
          setTeamMembers([{ user_id: user.id, role: myTeam.myRole || user.role, can_bet: true, canBet: true, deposit_paid: false, depositPaid: false, name: `${user.first_name} ${user.last_name}`.trim(), phone: user.phone }]);
          console.warn('Could not load team members:', e.message); 
        }
      }
    } catch (err) {
      // Show the actual server error so we know what went wrong
      setApiError('Login failed: ' + (err.message || 'Unknown error'));
    } finally {
      setApiLoading(false);
    }
  }, [loginPhone, loginPassword]);

  const handleOpenProfile = () => {
    setProfileForm({
      firstName: currentUser?.firstName || '',
      lastName:  currentUser?.lastName  || '',
      email:     currentUser?.email     || '',
      dob:       currentUser?.dob       || '',
      postcode:  currentUser?.postcode  || '',
    });
    setProfileTab('details');
    setProfileError(null);
    setProfileSuccess(null);
    setPwForm({ currentPassword: '', newPassword: '', confirmPassword: '' });
    setShowProfileModal(true);
  };

  const handleProfileSave = async (e) => {
    e.preventDefault();
    if (!profileForm.firstName.trim()) { setProfileError('First name is required.'); return; }
    if (!profileForm.lastName.trim())  { setProfileError('Last name is required.');  return; }
    setProfileSaving(true);
    setProfileError(null);
    setProfileSuccess(null);
    try {
      await apiUpdateProfile(currentUser.id, {
        firstName: profileForm.firstName.trim(),
        lastName:  profileForm.lastName.trim(),
        email:     profileForm.email.trim() || null,
        dob:       profileForm.dob || null,
        postcode:  profileForm.postcode.trim() || null,
      });
      setCurrentUser(prev => ({
        ...prev,
        firstName: profileForm.firstName.trim(),
        lastName:  profileForm.lastName.trim(),
        email:     profileForm.email.trim() || null,
      }));
      // Update localStorage session
      try {
        const sess = JSON.parse(localStorage.getItem('pc_session') || '{}');
        if (sess.user) {
          sess.user.first_name = profileForm.firstName.trim();
          sess.user.last_name  = profileForm.lastName.trim();
          sess.user.email      = profileForm.email.trim() || null;
          localStorage.setItem('pc_session', JSON.stringify(sess));
        }
      } catch(_) {}
      setProfileSuccess('Profile updated successfully!');
      showToast('Profile updated!', 'success');
    } catch (err) {
      setProfileError(err.message);
    } finally {
      setProfileSaving(false);
    }
  };

  const handlePasswordChange = async (e) => {
    e.preventDefault();
    if (!pwForm.currentPassword) { setProfileError('Please enter your current password.'); return; }
    if (!pwForm.newPassword || pwForm.newPassword.length < 8) { setProfileError('Password must be at least 8 characters.'); return; }
    if (pwForm.newPassword !== pwForm.confirmPassword) { setProfileError('Passwords do not match.'); return; }
    setProfileSaving(true);
    setProfileError(null);
    setProfileSuccess(null);
    try {
      await apiChangePassword(currentUser.id, pwForm.currentPassword, pwForm.newPassword);
      setPwForm({ currentPassword: '', newPassword: '', confirmPassword: '' });
      setProfileSuccess('Password changed successfully!');
      showToast('Password changed!', 'success');
    } catch (err) {
      setProfileError(err.message);
    } finally {
      setProfileSaving(false);
    }
  };

  const handleLogout = () => {
    // Stop this device getting the signed-out member's notifications.
    if (pushStatus === 'on') disablePush().catch(() => {}).finally(() => setPushStatus('off'));
    setIsLoggedIn(false);
    setCurrentUser(null);
    setCurrentTeamId(null);
    setTeamMembers([]);
    setPendingMembers([]);
    setBettingOrder([]);
    setLeaderboardTeams([]);
    setTeamFinalised(false);
    setDepositPerMember(null);
    setActiveNav('home');
    setNavHistory([]);
    setViewedCompetitionCode(null);
    setShowBetAnalyzer(false);
    setUploadedImages([]); setAnalyzedBet(null); setSelectedTeamForBet('');
    setPendingMembers([]); setJoinRequestNotifs([]);
    try { localStorage.removeItem('pc_session'); } catch(e) {}
  };

  // Navigate to a page, pushing current page onto the history stack
  const navigateTo = (key) => {
    if (key === activeNav) return;
    setNavHistory(prev => [...prev, activeNav]);
    setActiveNav(key);
  };

  // Go back to the previous page in history
  const goBack = () => {
    setNavHistory(prev => {
      if (prev.length === 0) return prev;
      const next = [...prev];
      const previous = next.pop();
      setActiveNav(previous);
      return next;
    });
  };

  // ── CREATE ADDITIONAL TEAM ────────────────────────────────────────────────
  const handleCreateAdditionalTeam = async (e) => {
    e.preventDefault();
    if (!createTeamForm.teamName.trim()) { setCreateTeamError('Please enter a team name.'); return; }
    if (!createTeamForm.competitionCode) { setCreateTeamError('Please choose the competition your team is entering.'); return; }
    setCreateTeamLoading(true);
    setCreateTeamError(null);
    try {
      const team = await apiCreateAdditionalTeam({
        userId:          currentUser.id,
        teamName:        createTeamForm.teamName.trim(),
        competitionCode: createTeamForm.competitionCode || null,
        buyInMode:       createTeamForm.buyInMode || 'split',
      });
      // Switch to the new team — preserve allTeamIds so competition switcher keeps working
      const updatedAllTeamIds = [...new Set([...(currentUser.allTeamIds || [currentUser.teamId]).filter(Boolean), team.id])];
      const newCompCode = createTeamForm.competitionCode || null;
      const enrichedUser = { ...currentUser, teamId: team.id, teamCode: team.team_code, teamName: team.team_name, role: 'captain', allTeamIds: updatedAllTeamIds, competitionCode: newCompCode || currentUser.competitionCode };
      setCurrentUser(enrichedUser);
      setCurrentTeamId(team.id);
      if (newCompCode) setViewedCompetitionCode(newCompCode);
      setTeamMembers([{ user_id: currentUser.id, role: 'captain', can_bet: true, canBet: true, deposit_paid: false, depositPaid: false, name: `${currentUser.firstName} ${currentUser.lastName}`, users: { id: currentUser.id, first_name: currentUser.firstName, last_name: currentUser.lastName } }]);
      // Keep the existing login tokens — overwriting them logged the user out of every API call.
      let prevSess = {};
      try { prevSess = JSON.parse(localStorage.getItem('pc_session') || '{}'); } catch(_) {}
      try { localStorage.setItem('pc_session', JSON.stringify({ user: currentUser, teamId: team.id, teamCode: team.team_code, teamName: team.team_name, role: 'captain', competitionCode: newCompCode || currentUser.competitionCode, token: prevSess.token || null, refreshToken: prevSess.refreshToken || null, allTeamIds: updatedAllTeamIds })); } catch(_) {}
      // Reload competitions so the new team shows in the switcher and on the ladder.
      apiGetActiveCompetitions().then(c => setActiveCompetitions(c || [])).catch(() => {});
      setShowCreateTeamModal(false);
      setCreateTeamForm({ teamName: '', competitionCode: '', buyInMode: 'split' });
      setActiveNav('team');
    } catch (err) {
      setCreateTeamError(err.message);
    } finally {
      setCreateTeamLoading(false);
    }
  };

  // ── JOIN EXISTING TEAM (logged-in user) ──────────────────────────────────
  const handleJoinExistingTeam = async (e) => {
    e.preventDefault();
    const code = joinTeamCode.trim().toUpperCase();
    if (!code) { setJoinTeamError('Please enter a team code.'); return; }
    setJoinTeamLoading(true);
    setJoinTeamError(null);
    setJoinTeamSuccess(null);
    try {
      const result = await apiJoinExistingTeam(currentUser.id, code);
      setJoinTeamSuccess(`Request sent to join "${result.teamName}"${result.competitionName ? ` (${result.competitionName})` : ''}. The captain needs to approve your request.`);
      setJoinTeamCode('');
    } catch (err) {
      setJoinTeamError(err.message);
    } finally {
      setJoinTeamLoading(false);
    }
  };

  // ── SIGNUP ────────────────────────────────────────────────────────────────
  // Save tokens (and optionally the user) to the app's session store, then reload
  // so the normal session-restore path loads teams, members and leaderboard.
  const saveSessionAndReload = (tokens, user) => {
    try {
      localStorage.setItem('pc_session', JSON.stringify({ ...(user ? { user } : {}), token: tokens.accessToken, refreshToken: tokens.refreshToken }));
    } catch (_) {}
    if (user) window.location.replace(window.location.pathname);
  };
  const readTokens = () => {
    try { const s = JSON.parse(localStorage.getItem('pc_session') || '{}'); return { accessToken: s.token, refreshToken: s.refreshToken }; }
    catch { return {}; }
  };

  const signInWith = async (provider) => {
    setApiError(null);
    setOauthBusy(true);
    try { await startOAuth(provider); }
    catch (err) { setOauthBusy(false); setApiError(err.message || 'Could not start sign-in.'); }
  };

  // Returning from Google/Apple (/?oauth=1&code=…)
  useEffect(() => {
    if (!isOAuthReturn()) return;
    (async () => {
      try {
        const tokens = await finishOAuthFromUrl();
        saveSessionAndReload(tokens, null);           // token only, so the next call is authenticated
        const status = await apiOAuthStatus();
        if (status.status === 'ok' && status.user) { saveSessionAndReload(tokens, status.user); return; }
        // New member: finish sign-up (mobile, DOB, team) in the normal sign-up form.
        setFormData(f => ({ ...f, firstName: status.prefill?.firstName || f.firstName, lastName: status.prefill?.lastName || f.lastName, email: status.prefill?.email || f.email, password: '', confirmPassword: '' }));
        setOauthPending({ provider: status.provider, email: status.prefill?.email || '' });
        setSignupMode(m => m || 'create');
        setShowSignupModal(true);
      } catch (err) {
        try { localStorage.removeItem('pc_session'); } catch (_) {}
        showToast(`Sign-in failed: ${err.message}`, 'error');
      }
    })();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Step 1 of sign-up: browser checks the visible fields, then we check mobile and age.
  const handleSignupNext = (e) => {
    e.preventDefault();
    setApiError(null);
    const phoneCheck = validatePhone(formData.phone);
    if (!phoneCheck.valid) { setApiError('Please enter a valid Australian mobile number, like 0412 345 678.'); return; }
    if (!formData.over18) { setApiError('Please confirm you are 18 or over to join.'); return; }
    setSignupStep(2);
  };

  const handleSubmitSignup = useCallback(async (e) => {
    e.preventDefault();

    // Basic validation
    if (!formData.firstName?.trim()) { setApiError('Please enter your first name.'); return; }
    if (!formData.lastName?.trim())  { setApiError('Please enter your last name.'); return; }
    if (!formData.phone?.trim()) { setApiError('Please enter your mobile number.'); return; }
    const phoneValidation = validatePhone(formData.phone);
    if (!phoneValidation.valid) {
      setPhoneError('Enter a valid Australian mobile (e.g. 0412 345 678)');
      setApiError('Please enter a valid Australian mobile number. Examples: 0412 345 678 or +61 412 345 678');
      return;
    }
    setPhoneError('');
    if (!oauthPending) {
      if (!formData.password)          { setApiError('Please enter a password.'); return; }
      if (formData.password.length < 8) { setApiError('Password must be at least 8 characters.'); return; }
    }
    if (!formData.over18) { setApiError('Please confirm you are 18 or over to join Punting Club.'); return; }
    if (signupMode === 'create' && !formData.teamName?.trim()) { setApiError('Please enter a team name.'); return; }
    if (signupMode === 'create' && !formData.competitionCode) { setApiError('Please choose the competition your team is entering.'); return; }
    if (signupMode === 'join'   && !formData.teamCode?.trim()) { setApiError('Please enter a team code.'); return; }

    setApiLoading(true);
    setApiError(null);

    if (oauthPending) {
      try {
        const result = await apiOAuthRegister({
          phone:           validatePhone(formData.phone).normalised || formData.phone.trim(),
          firstName:       formData.firstName.trim(),
          lastName:        formData.lastName.trim(),
          email:           formData.email?.trim() || null,
          over18:          !!formData.over18,
          teamName:        signupMode === 'create' ? formData.teamName.trim() : null,
          teamCode:        signupMode === 'join'   ? formData.teamCode.trim().toUpperCase() : null,
          buyInMode:       formData.buyInMode || 'split',
          competitionCode: formData.competitionCode || null,
        });
        setOauthPending(null);
        saveSessionAndReload(readTokens(), result.user);
      } catch (err) {
        setApiError(err.message);
      } finally {
        setApiLoading(false);
      }
      return;
    }

    try {
      // Try Supabase first — if it works, great
      const result = await apiSignUp({
        phone:           validatePhone(formData.phone).normalised || formData.phone.trim(),
        password:        formData.password,
        firstName:       formData.firstName.trim(),
        lastName:        formData.lastName.trim(),
        email:           formData.email?.trim() || null,
        over18:          !!formData.over18,
        teamName:        signupMode === 'create' ? formData.teamName.trim() : null,
        teamCode:        signupMode === 'join'   ? formData.teamCode.trim().toUpperCase() : null,
        buyInMode:       formData.buyInMode || 'split',
        competitionCode: formData.competitionCode || null,
      });

      const { user, team } = result;
      const teamCode = team?.team_code || team?.teamCode || '';
      const teamName = team?.team_name || team?.teamName || formData.teamName;

      setShowSignupModal(false); setArrivedByInvite(false);
      setSignupMode(null);
      setFormData({ firstName:'', lastName:'', phone:'', dob:'', postcode:'', over18:false, email:'', password:'', confirmPassword:'', teamName:'', teamCode:'', buyInMode:'captain', competitionCode:'' });

      if (signupMode === 'create' && team) {
        const enrichedUser = { ...user, role:'captain', teamId: team.id, teamCode, teamName, firstName: formData.firstName.trim(), lastName: formData.lastName.trim(), competitionCode: formData.competitionCode || null };
        setCurrentUser(enrichedUser);
        setCurrentTeamId(team.id);
        setIsLoggedIn(true);
        setActiveNav('team');
        // Persist session
        try { localStorage.setItem('pc_session', JSON.stringify({ user: { ...user, first_name: formData.firstName.trim(), last_name: formData.lastName.trim() }, teamId: team.id, teamCode, teamName, role: 'captain', competitionCode: formData.competitionCode || null, token: result.session?.access_token || 'ok', refreshToken: result.session?.refresh_token || null })); } catch(e) {}
        // Add captain to teamMembers immediately
        const captainPhone = validatePhone(formData.phone).normalised || formData.phone.trim();
        setTeamMembers([{
          user_id:     user.id,
          role:        'captain',
          can_bet:     true,
          canBet:      true,
          deposit_paid: false,
          depositPaid: false,
          name:        `${formData.firstName.trim()} ${formData.lastName.trim()}`,
          phone:       captainPhone,
          users:       { id: user.id, first_name: formData.firstName.trim(), last_name: formData.lastName.trim(), phone: captainPhone },
        }]);
        // Also try to load full member list from DB
        if (team.id) {
          apiGetTeamMembers(team.id).then(members => {
            if (members?.length > 0) {
              setTeamMembers(members.map(m => ({ ...m, name: `${m.users?.first_name} ${m.users?.last_name}`.trim(), phone: m.users?.phone, depositPaid: m.deposit_paid, canBet: m.can_bet })));
            }
          }).catch(() => {});
        }
        // Push new team into admin panel immediately
        const captainName = `${formData.firstName.trim()} ${formData.lastName.trim()}`;
        setAdminTeams(prev => [{
          id: team.id, name: teamName, status: 'pending', captain: captainName,
          captainPhone: validatePhone(formData.phone).normalised || formData.phone.trim(),
          members: 1, memberList: [{ name: captainName, role: 'captain', depositPaid: false, canBet: true }],
          depositsPaid: 0, compCode: formData.competitionCode || '', teamCode,
          createdAt: new Date().toLocaleDateString('en-AU'), totalBet: '$0', flagged: false,
        }, ...prev]);
        showToast(`👑 Team "${teamName}" created! Code: ${teamCode} — share with your mates.`, 'success');
      } else if (result?.user && result?.team) {
        // Joined existing team — log in immediately
        const joinedUser = { ...result.user, teamId: result.team.id, teamCode: result.team.team_code, teamName: result.team.team_name, role: 'pending', firstName: formData.firstName.trim(), lastName: formData.lastName.trim(), competitionCode: result.team.competition_id || null };
        setCurrentUser(joinedUser);
        setCurrentTeamId(result.team.id);
        setIsLoggedIn(true);
        setActiveNav('team');
        try { localStorage.setItem('pc_session', JSON.stringify({ user: result.user, teamId: result.team.id, teamCode: result.team.team_code, teamName: result.team.team_name, role: 'pending', competitionCode: null, token: result.session?.access_token || 'ok', refreshToken: result.session?.refresh_token || null })); } catch(e) {}
        showToast(`Request sent to join "${result.team.team_name}" — waiting for captain approval.`, 'info');
      }

    } catch (apiErr) {
      setApiError('Sign up failed: ' + (apiErr.message || 'Unknown error'));
    } finally {
      setApiLoading(false);
    }
  }, [formData, signupMode, oauthPending]);

  // ── MEMBER MANAGEMENT ────────────────────────────────────────────────────
  // Dismiss a single member from the join-request notification popup
  const dismissJoinNotif = (userId) => {
    setJoinRequestNotifs(prev => {
      const next = prev.filter(m => m.user_id !== userId);
      if (next.length === 0) setShowJoinRequestNotif(false);
      return next;
    });
  };

  const approveMember = async (userId) => {
    try {
      await apiApproveMember(currentTeamId, userId);
      setPendingMembers(prev => prev.filter(m => m.user_id !== userId));
      dismissJoinNotif(userId);
      // Reload members from DB and rebuild betting order
      const members = await apiGetTeamMembers(currentTeamId);
      const mapped = members.map(m => ({ ...m, name: `${m.users?.first_name || ''} ${m.users?.last_name || ''}`.trim(), phone: m.users?.phone, depositPaid: m.deposit_paid, canBet: m.can_bet, betting_order: m.betting_order ?? null }));
      setTeamMembers(mapped);
      setBettingOrder(orderFromMembers(mapped));
      showToast('Member approved!', 'success');
    } catch (err) { showToast(`Failed to approve member: ${err.message}`, 'error'); }
  };

  const rejectMember = async (userId) => {
    try {
      await apiRejectMember(currentTeamId, userId);
      setPendingMembers(prev => prev.filter(m => m.user_id !== userId));
      dismissJoinNotif(userId);
    } catch (err) { showToast(`Failed to reject member: ${err.message}`, 'error'); }
  };

  // Reload the team's members and rotation after a change on the server.
  const reloadTeamMembers = async () => {
    const members = await apiGetTeamMembers(currentTeamId);
    const mapped = members.map(m => ({ ...m, name: `${m.users?.first_name || ''} ${m.users?.last_name || ''}`.trim(), phone: m.users?.phone, depositPaid: m.deposit_paid, canBet: m.can_bet, betting_order: m.betting_order ?? null }));
    setTeamMembers(mapped);
    setBettingOrder(orderFromMembers(mapped));
  };

  // Captain hands the role to someone else and stays on as a member.
  const makeCaptain = async (userId) => {
    try {
      await apiTransferCaptain(currentTeamId, userId);
      await reloadTeamMembers();
      setCurrentUser(u => (u ? { ...u, role: 'member' } : u));
      showToast('Captain handed over. You’re still on the team as a member.', 'success');
    } catch (err) { showToast(`Couldn’t hand over: ${err.message}`, 'error'); }
  };

  // Captain takes someone off the team. Their past bets stay on the record.
  const removeMember = async (userId) => {
    try {
      await apiRejectMember(currentTeamId, userId);
      await reloadTeamMembers();
      showToast('Removed from the team.', 'success');
    } catch (err) { showToast(`Couldn’t remove them: ${err.message}`, 'error'); }
  };

  // A member leaves the team they're looking at, then the app reopens on another team (or none).
  const leaveTeam = async () => {
    try {
      await apiLeaveTeam(currentTeamId);
      try {
        const sess = JSON.parse(localStorage.getItem('pc_session') || '{}');
        const rest = (sess.allTeamIds || []).filter(id => id !== currentTeamId);
        localStorage.setItem('pc_session', JSON.stringify({ ...sess, teamId: rest[0] || null, allTeamIds: rest, teamFinalised: false, depositPerMember: null }));
      } catch (_) { /* ignore */ }
      showToast('You’ve left the team.', 'success');
      setTimeout(() => window.location.reload(), 600);
    } catch (err) { showToast(`Couldn’t leave: ${err.message}`, 'error'); }
  };

  const updateMemberRole = async (userId, role) => {
    const before = teamMembers;
    const next = teamMembers.map(m => m.user_id === userId ? { ...m, role, can_bet: role !== 'view-only', canBet: role !== 'view-only' } : m);
    setTeamMembers(next);
    setBettingOrder(prev => {
      const fresh = orderFromMembers(next);
      // keep the existing order, drop anyone who can no longer bet, append newcomers
      const kept = prev.filter(p => fresh.some(f => f.user_id === p.user_id));
      return [...kept, ...fresh.filter(f => !kept.some(k => k.user_id === f.user_id))];
    });
    try {
      await apiUpdateMember(currentTeamId, userId, { role, can_bet: role !== 'view-only' });
    } catch (err) {
      setTeamMembers(before);
      showToast(`Failed to update role: ${err.message}`, 'error');
    }
  };

  const toggleCanBet = async (userId) => {
    const member = teamMembers.find(m => m.user_id === userId);
    if (member?.role === 'view-only') return;
    const newVal = !member?.can_bet;
    setTeamMembers(prev => prev.map(m => m.user_id === userId ? { ...m, can_bet: newVal, canBet: newVal } : m));
    try { await apiUpdateMember(currentTeamId, userId, { can_bet: newVal }); }
    catch (err) { showToast(`Failed to update betting permission: ${err.message}`, 'error'); }
  };

  const toggleDepositPaid = async (userId) => {
    const member = teamMembers.find(m => m.user_id === userId);
    if (!member) return;
    const newVal = !(member.deposit_paid ?? member.depositPaid);
    setTeamMembers(prev => prev.map(m => m.user_id === userId ? { ...m, deposit_paid: newVal, depositPaid: newVal } : m));
    try { await apiUpdateMember(currentTeamId, userId, { deposit_paid: newVal }); }
    catch (err) {
      setTeamMembers(prev => prev.map(m => m.user_id === userId ? { ...m, deposit_paid: !newVal, depositPaid: !newVal } : m));
      showToast(`Failed to update deposit: ${err.message}`, 'error');
    }
  };

  // Next Wednesday 12:00 midday cutoff (Sydney time, daylight-saving aware)
  const nextWedCutoff = nextCutoff();

  // ── LEADERBOARD REFRESH ───────────────────────────────────────────────────
  const LEADERBOARD_COLORS = ['from-yellow-400 to-yellow-600','from-gray-300 to-gray-500','from-amber-600 to-amber-800','from-brand-500 to-brand-700','from-brand-500 to-brand-700','from-brand-500 to-brand-700','from-brand-500 to-brand-700','from-brand-500 to-brand-700'];

  const mapLeaderboardData = useCallback((data) => mapLeaderboardRows(data, LEADERBOARD_COLORS), []); // eslint-disable-line react-hooks/exhaustive-deps

  const refreshLeaderboard = useCallback(async (compCode, comps, { force = false } = {}) => {
    const code = compCode || currentUser?.competitionCode;
    const competitions = comps || activeCompetitions;
    if (!code) return;
    const comp = competitions.find(c => c.code === code);
    if (!comp?.id) return;

    // Skip the network call if cached data is fresh and a force-refresh wasn't requested
    if (!force) {
      const lastFetch = leaderboardFetchedAt.current[code] || 0;
      if (Date.now() - lastFetch < LEADERBOARD_TTL_MS) return null;
    }

    const weekNum = calcCurrentWeek(comp.start_date);
    try {
      const data = await apiGetLeaderboard(comp.id, weekNum, comp.start_date);
      if (data?.length) {
        const mapped = mapLeaderboardData(data);
        setLeaderboardTeams(mapped);
        leaderboardFetchedAt.current[code] = Date.now();
        return mapped;
      }
    } catch(e) { console.error('Leaderboard refresh failed:', e); }
    return null;
  }, [currentUser?.competitionCode, activeCompetitions, mapLeaderboardData, LEADERBOARD_TTL_MS]);

  // ── RESULT CHECKING ───────────────────────────────────────────────────────
  // Results are settled server-side only: the scheduled check-results function
  // runs every 3 hours, and admins can trigger a run via "Update Scores"
  // (triggerResultsCheck). Browsers never call the settler directly.

  // The competition list depends on who is logged in (private competitions and
  // invite codes only come back for your own teams), so reload it when that changes.
  const signedInKey = isLoggedIn ? `${currentUser?.id || ''}:${(currentUser?.allTeamIds || []).join(',')}:${currentUser?.teamId || ''}` : '';
  const firstSignedInKey = useRef(true);
  useEffect(() => {
    if (firstSignedInKey.current) { firstSignedInKey.current = false; return; }
    leaderboardFetchedAt.current = {}; // the ladder shows more of your own team once you're in
    apiGetActiveCompetitions().then(c => setActiveCompetitions(c || [])).catch(() => {});
  }, [signedInKey]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── LOAD DATA ON MOUNT ─────────────────────────────────────────────────────
  useEffect(() => {
    // Load active competitions for signup dropdown
    apiGetActiveCompetitions()
      .then(data => setActiveCompetitions(data || []))
      .catch(err => console.error('Failed to load competitions:', err));

    // Restore session from localStorage so refresh doesn't log out
    // (skipped on a Google/Apple return — that flow sets the session itself)
    if (isOAuthReturn()) return;
    try {
      const saved = localStorage.getItem('pc_session');
      if (saved) {
        const sess = JSON.parse(saved);
        const userId = sess?.user?.id;
        const teamId = sess?.teamId;
        if (userId && !String(userId).startsWith('local_') && (!teamId || !String(teamId).startsWith('local_'))) {
          // Optimistically restore from cache for instant UI
          const restoredUser = { ...sess.user, teamId: sess.teamId, teamCode: sess.teamCode, teamName: sess.teamName, role: sess.role, competitionCode: sess.competitionCode, firstName: sess.user.first_name, lastName: sess.user.last_name, allTeamIds: sess.allTeamIds || [sess.teamId].filter(Boolean) };
          setCurrentUser(restoredUser);
          setCurrentTeamId(sess.teamId || null);
          setIsLoggedIn(true);
          if (sess.teamId) setActiveNav('team');
          // Restore finalised state from cache
          if (sess.teamFinalised) { setTeamFinalised(true); setDepositPerMember(sess.depositPerMember || null); }
          // Verify with server and refresh all data (handles stale cache, role changes, new teams)
          apiVerifySession(userId).then(result => {
            if (!result?.user) {
              // User no longer exists in DB — clear session
              try { localStorage.removeItem('pc_session'); } catch(_) {}
              setIsLoggedIn(false); setCurrentUser(null); setCurrentTeamId(null);
              return;
            }
            const { user, teams } = result;
            // Keep the team the person was last looking at, if they're still on it.
            const myTeam = (teams || []).find(t => t.id === sess.teamId && t.myRole !== 'pending')
              || (teams || []).find(t => t.myRole !== 'pending') || (teams || [])[0];
            const compCode = myTeam?.competitions?.code || (Array.isArray(myTeam?.competitions) ? myTeam.competitions[0]?.code : null);
            const allTeamIds = (teams || []).filter(t => t.myRole !== 'pending').map(t => t.id);
            const freshUser = { ...user, teamId: myTeam?.id, teamCode: myTeam?.team_code, teamName: myTeam?.team_name, role: myTeam?.myRole || user.role, firstName: user.first_name, lastName: user.last_name, competitionCode: compCode, allTeamIds };
            setCurrentUser(freshUser);
            setCurrentTeamId(myTeam?.id || null);
            // Restore finalised state from live team data
            if (myTeam?.finalised) { setTeamFinalised(true); setDepositPerMember(myTeam.deposit_per_member || null); }
            else { setTeamFinalised(false); setDepositPerMember(null); }
            // Re-read the tokens now: if the access token had expired, the call
            // above refreshed it and saved a new pair. Writing back the pair read
            // at page load would put a used-up refresh token back, so the next
            // refresh fails and the member is logged out.
            let latest = sess;
            try { latest = JSON.parse(localStorage.getItem('pc_session') || '{}'); } catch(_) {}
            try { localStorage.setItem('pc_session', JSON.stringify({ user, teamId: myTeam?.id, teamCode: myTeam?.team_code, teamName: myTeam?.team_name, role: myTeam?.myRole || user.role, competitionCode: compCode, token: latest.token || sess.token || 'ok', refreshToken: latest.refreshToken || sess.refreshToken || null, allTeamIds, teamFinalised: myTeam?.finalised || false, depositPerMember: myTeam?.deposit_per_member || null })); } catch(_) {}
          }).catch((err) => {
            if (err?.status === 401 || err?.status === 404) {
              // Login expired or account gone — don't leave a "logged in" screen where every action fails.
              try { localStorage.removeItem('pc_session'); } catch(_) {}
              setIsLoggedIn(false); setCurrentUser(null); setCurrentTeamId(null);
              setShowLoginModal(true);
              showToast('Your login has expired — please log in again.', 'warning');
            }
            // Otherwise the server is unreachable — keep the cached session for now.
          });
        } else {
          // local_ fallback ID — no longer valid now that functions are deployed, clear it
          try { localStorage.removeItem('pc_session'); } catch(_) {}
        }
      }
    } catch(e) { try { localStorage.removeItem('pc_session'); } catch(_) {} }
  }, []);

  // Push notifications: register the service worker and read this device's state.
  useEffect(() => {
    if (!isLoggedIn) return;
    registerServiceWorker();
    pushState().then(setPushStatus).catch(() => setPushStatus('unsupported'));
    resyncPush();
  }, [isLoggedIn]);

  const togglePush = async () => {
    if (pushBusy) return;
    setPushBusy(true);
    try {
      if (pushStatus === 'on') { await disablePush(); showToast('Notifications off on this device', 'info'); }
      else { await enablePush(); showToast('Notifications on: you’ll hear about team bets and winners', 'success'); }
    } catch (e) {
      showToast(e.message || 'Could not change notifications', 'error');
    } finally {
      setPushStatus(await pushState().catch(() => 'unsupported'));
      setPushBusy(false);
    }
  };

  // Take the reset token out of the address bar once it's been read, so it
  // isn't left in history or shared by accident.
  useEffect(() => {
    if (!resetToken) return;
    try {
      const params = new URLSearchParams(window.location.search);
      params.delete('reset');
      const qs = params.toString();
      window.history.replaceState(null, '', window.location.pathname + (qs ? `?${qs}` : '') + window.location.hash);
    } catch (_) { /* ignore */ }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Tapping a notification opens /?nav=team, /?nav=leaderboard or /?nav=weekly (Results).
  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const nav = params.get('nav');
      if (!['team', 'leaderboard', 'weekly'].includes(nav)) return;
      setActiveNav(nav);
      params.delete('nav');
      const qs = params.toString();
      window.history.replaceState(null, '', window.location.pathname + (qs ? `?${qs}` : '') + window.location.hash);
    } catch (_) { /* ignore malformed URLs */ }
  }, []);

  // Invite links: /?join=TEAMCODE opens "join team" (logged in) or sign-up with
  // the code filled in, then removes the parameter from the address bar.
  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const code = (params.get('join') || '').trim().toUpperCase();
      if (!/^[A-Z0-9]{4,10}$/.test(code)) return;
      const hasSession = !!JSON.parse(localStorage.getItem('pc_session') || '{}')?.user?.id;
      if (hasSession) {
        setJoinTeamCode(code); setJoinTeamError(null); setJoinTeamSuccess(null);
        setTeamModalTab('join'); setShowCreateTeamModal(true);
      } else {
        setFormData(f => ({ ...f, teamCode: code }));
        setSignupMode('join'); setArrivedByInvite(true); setShowSignupModal(true);
      }
      params.delete('join');
      const qs = params.toString();
      window.history.replaceState(null, '', window.location.pathname + (qs ? `?${qs}` : '') + window.location.hash);
    } catch (_) { /* ignore malformed URLs */ }
  }, []);

  // Look up the team behind the code being joined, so the person can see
  // which team (and buy-in) they're asking to join before they send it.
  const previewCode = (showSignupModal && signupMode === 'join' ? formData.teamCode
    : showCreateTeamModal && teamModalTab === 'join' ? joinTeamCode : '').trim().toUpperCase();
  useEffect(() => {
    if (!/^[A-Z0-9]{6,10}$/.test(previewCode)) { setTeamPreview(null); return; }
    let live = true;
    const t = setTimeout(() => {
      apiGetTeamPreview(previewCode)
        .then(p => { if (live) setTeamPreview({ code: previewCode, ...p }); })
        .catch(e => { if (live) setTeamPreview({ code: previewCode, error: e.message || 'Team code not found.' }); });
    }, 250);
    return () => { live = false; clearTimeout(t); };
  }, [previewCode]);
  const signupBuyIn = (() => {
    const c = privateCompLookup?.code === formData.competitionCode ? privateCompLookup
      : activeCompetitions.find(x => x.code === formData.competitionCode);
    return c?.buy_in ? Number(c.buy_in) : null;
  })();
  const teamPreviewCard = teamPreview && teamPreview.code === previewCode ? (
    teamPreview.error
      ? <p className="text-red-700 text-xs mt-1">✗ {teamPreview.error}</p>
      : teamPreview.seasonFinished
      ? <p className="text-red-700 text-xs mt-1">✗ {teamPreview.teamName}'s season has finished, so it isn't taking new members.</p>
      : (
        <div className="bg-brand-50 border border-brand-200 rounded-xl px-3.5 py-3">
          <p className="text-xs font-semibold text-brand-700">You're asking to join</p>
          <p className="font-display text-lg font-extrabold text-slate-900 leading-tight">{teamPreview.teamName}</p>
          <p className="text-xs text-slate-600 mt-0.5">
            {[teamPreview.competitionName, teamPreview.buyIn ? `$${Number(teamPreview.buyIn).toLocaleString('en-AU')} buy-in per team, shared by members` : null].filter(Boolean).join(' · ')}
          </p>
          <p className="text-xs text-slate-500 mt-1">The captain approves you before you're in.</p>
        </div>
      )
  ) : null;

  // ── Admin data loader (reusable) ────────────────────────────────────────
  const mapTeam = (t) => {
    const captain = t.users ? `${t.users.first_name} ${t.users.last_name}`.trim() : t.captain_id;
    // Explicitly filter to this team's members only (guards against any cross-team data)
    const members = Array.isArray(t.team_members)
      ? t.team_members.filter(m => !m.team_id || m.team_id === t.id)
      : [];
    return {
      id: t.id, name: t.team_name, status: t.status || 'pending',
      captain, captainPhone: t.users?.phone || '',
      // Join requests aren't members yet (they show under "pending").
      members: members.filter(m => m.role !== 'pending').length,
      memberList: members.map(m => ({
        userId: m.user_id,
        name: m.users ? `${m.users.first_name} ${m.users.last_name}`.trim() : '',
        role: m.role, phone: m.users?.phone, kyc: m.users?.kyc_status,
        depositPaid: m.deposit_paid, canBet: m.can_bet,
      })),
      depositsPaid: members.filter(m => m.role !== 'pending' && m.deposit_paid).length,
      compCode: t.competitions?.code || '', compName: t.competitions?.name || '',
      teamCode: t.team_code,
      createdAt: new Date(t.created_at).toLocaleDateString('en-AU'),
      totalBet: '$0', flagged: t.flagged || false,
    };
  };

  const mapUser = (u) => {
    // Someone can be on several teams: list them all.
    const memberships = (u.team_members || []).filter(m => m?.teams);
    const label = (m) => `${m.teams.team_name}${m.role === 'pending' ? ' (asked to join)' : ''}`;
    return {
      id: u.id, name: `${u.first_name} ${u.last_name}`.trim(), phone: u.phone,
      role: u.role, kyc: u.kyc_status, kyc_status: u.kyc_status,
      team: memberships.map(label).join(', '),
      teamCode: memberships.map(m => m.teams.team_code).filter(Boolean).join(', '),
      teamCount: memberships.length,
      dob: u.dob, postcode: u.postcode, active: u.active !== false, flagged: u.flagged || false,
      joinedAt: new Date(u.created_at).toLocaleDateString('en-AU'),
    };
  };

  const refreshAdminData = useCallback(async (token) => {
    // mapTeam and mapUser are inlined here to avoid stale closure
    setAdminLoading(true);
    setAdminLoadError(null);
    try {
      const [teams, users, bets, comps, audit, requests, dbNotifs] = await Promise.allSettled([
        apiGetAllTeams(token),
        apiGetAllUsers(token),
        apiGetAllBets(undefined, token),
        apiGetAllCompetitions(token),
        apiGetAuditLog(100, token),
        apiGetCompetitionRequests(token),
        apiGetAdminNotifications(token),
      ]);
      if (teams.status === 'fulfilled' && teams.value) {
        setAdminTeams(teams.value.map(mapTeam));
      } else if (teams.status === 'rejected') {
        setAdminLoadError('Teams: ' + teams.reason?.message);
      }
      if (users.status === 'fulfilled' && users.value) {
        setAdminUsers(users.value.map(mapUser));
      } else if (users.status === 'rejected') {
        setAdminLoadError(e => e ? e + ' | Users: ' + users.reason?.message : 'Users: ' + users.reason?.message);
      }
      if (bets.status === 'fulfilled' && bets.value) {
        setAdminBets(bets.value.map(b => ({
          id: b.id, team: b.teams?.team_name, status: b.overall_status,
          type: b.bet_type, week: b.week_number, toWin: `$${((b.estimated_return || 0) / 100).toFixed(2)}`,
          stake: `$${((b.stake || 0) / 100).toFixed(2)}`, odds: b.combined_odds, aiConfidence: b.ai_confidence,
          valid: b.submission_valid !== false,
          flagged: b.flagged, submittedAt: new Date(b.submitted_at).toLocaleDateString('en-AU'),
          bookmaker: b.bookmaker || null, betReference: b.bet_reference || null, slipCount: (b.slip_paths || []).length,
          legs: (b.bet_legs || []).map(l => ({ ...l, legNumber: l.leg_number, resultNote: l.result_note, eventDate: l.event_date, startTime: l.start_time, resultSourceUrl: l.result_source_url || null, needsReview: !!l.needs_review })),
        })));
      }
      if (comps.status === 'fulfilled' && comps.value) {
        setAdminComps(comps.value.map(c => ({ ...c, buyIn: `$${(c.buy_in||0).toLocaleString()}`, maxTeams: c.max_teams, startDate: c.start_date, endDate: c.end_date })));
      }
      if (audit.status === 'fulfilled' && audit.value) {
        setAdminAuditLog(audit.value.map(e => ({ ts: formatAuDateTime(e.created_at), adminRole: e.admin_role, action: e.action, target: e.target, detail: e.detail })));
      }
      if (requests.status === 'fulfilled' && requests.value) {
        setAdminCompRequests(requests.value);
      }
      if (dbNotifs.status === 'fulfilled' && dbNotifs.value) {
        setAdminNotifs(dbNotifs.value.map(n => ({
          id:      n.id,
          dbId:    n.id,
          type:    n.type === 'new_team' ? 'info' : n.type === 'competition_request' ? 'warning' : 'info',
          notifType: n.type,
          msg:     n.title,
          detail:  n.message,
          data:    n.data || {},
          time:    new Date(n.created_at).toLocaleString('en-AU', { day:'numeric', month:'short', hour:'2-digit', minute:'2-digit' }),
          read:    n.read,
        })));
      }
    } finally {
      setAdminLoading(false);
    }
  }, []);

  // Load admin data when admin logs in
  useEffect(() => {
    if (!isAdminLoggedIn || !adminToken) return;
    refreshAdminData(adminToken);
  }, [isAdminLoggedIn, adminToken, refreshAdminData]);

  // "Still to bet this week" on the admin dashboard.
  const refreshBetBoard = useCallback(async (token) => {
    if (!token) return;
    setBetBoardState({ loading: true, error: null });
    try {
      setBetBoard(await apiGetBetBoard(token));
      setBetBoardState({ loading: false, error: null });
    } catch (e) {
      setBetBoardState({ loading: false, error: e.message });
    }
  }, []);
  useEffect(() => {
    if (!isAdminLoggedIn || !adminToken) return;
    refreshBetBoard(adminToken);
  }, [isAdminLoggedIn, adminToken, refreshBetBoard]);
  const sendBetReminders = async (teamId) => {
    setReminding(teamId || 'all');
    try {
      const { teams, sent } = await apiSendBetReminders(teamId, adminToken);
      if (!teams) showToast('That team has bet now, so no reminder was needed.', 'info');
      else if (!sent) showToast(teams === 1 ? 'No one in that team has alerts switched on, so nothing was sent. Try WhatsApp instead.' : 'No one in those teams has alerts switched on, so nothing was sent.', 'info');
      else showToast(`Reminder sent to ${sent} phone${sent === 1 ? '' : 's'}${teams > 1 ? ` across ${teams} teams` : ''}.`, 'success');
    } catch (e) {
      showToast(`Could not send the reminder: ${e.message}`, 'error');
    } finally {
      setReminding(null);
      refreshBetBoard(adminToken);
    }
  };

  // Close notification panel on outside click
  useEffect(() => {
    if (!showNotifPanel) return;
    const handler = (e) => {
      if (!e.target.closest('[data-notif-panel]')) setShowNotifPanel(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [showNotifPanel]);

  // Initialise viewedCompetitionCode from the user's primary competition
  useEffect(() => {
    if (currentUser?.competitionCode && !viewedCompetitionCode) {
      setViewedCompetitionCode(currentUser.competitionCode);
    }
  }, [currentUser?.competitionCode]); // eslint-disable-line react-hooks/exhaustive-deps

  // Load leaderboard when the viewed competition (or available competitions) changes
  useEffect(() => {
    const code = viewedCompetitionCode || currentUser?.competitionCode || (openCompetitions(activeCompetitions)[0] || activeCompetitions[0])?.code;
    if (!code || !activeCompetitions.length) return;
    refreshLeaderboard(code, activeCompetitions);
  }, [viewedCompetitionCode, currentUser?.competitionCode, activeCompetitions]); // eslint-disable-line react-hooks/exhaustive-deps

  // Re-fetch leaderboard from DB when user navigates to leaderboard or weekly summary tab
  // (picks up results written by the scheduled check-results function)
  useEffect(() => {
    const code = viewedCompetitionCode || currentUser?.competitionCode || (openCompetitions(activeCompetitions)[0] || activeCompetitions[0])?.code;
    if ((activeNav === 'leaderboard' || activeNav === 'weekly') && code) {
      refreshLeaderboard(code, activeCompetitions);
    }
  }, [activeNav]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── BET SUBMISSION ────────────────────────────────────────────────────────

  // ── TEAM FINALISATION ─────────────────────────────────────────────────────
  // Competition of the team being viewed (falls back to the user's primary one).
  const teamCompetition = () =>
    activeCompetitions.find(c => c.id && c.id === viewedMyTeam?.competition_id) ||
    activeCompetitions.find(c => c.code === currentUser?.competitionCode) || null;
  // Buy-in is stored in whole dollars on the competition.
  const teamBuyIn = () => {
    const comp = teamCompetition();
    return comp ? (parseInt(String(comp.buy_in ?? '').replace(/[^0-9]/g, ''), 10) || 1000) : 1000;
  };
  // Members who share the buy-in: everyone approved (pending requests don't pay).
  const activeMembers = () => teamMembers.filter(m => m.role !== 'pending');

  const finaliseTeam = async () => {
    const teamId = currentTeamId || currentUser?.teamId;
    if (!teamId) { showToast('No team selected.', 'warning'); return; }
    const perMember = Math.ceil(teamBuyIn() / Math.max(1, activeMembers().length));
    try {
      await apiFinaliseTeam(teamId, perMember);
    } catch (err) {
      showToast(`Could not finalise the team: ${err.message}`, 'error');
      return;
    }
    setDepositPerMember(perMember);
    setTeamFinalised(true);
    setShowFinaliseModal(false);
    try {
      const saved = localStorage.getItem('pc_session');
      if (saved) { const s = JSON.parse(saved); localStorage.setItem('pc_session', JSON.stringify({ ...s, teamFinalised: true, depositPerMember: perMember })); }
    } catch(_) {}
    showToast('Team finalised — deposits are now due.', 'success');
  };

  const unfinaliseTeam = async () => {
    const teamId = currentTeamId || currentUser?.teamId;
    try {
      if (teamId) await apiReopenTeam(teamId);
    } catch (err) {
      showToast(`Could not re-open the team: ${err.message}`, 'error');
      return;
    }
    setTeamFinalised(false);
    setDepositPerMember(null);
    try {
      const saved = localStorage.getItem('pc_session');
      if (saved) { const s = JSON.parse(saved); localStorage.setItem('pc_session', JSON.stringify({ ...s, teamFinalised: false, depositPerMember: null })); }
    } catch(_) {}
  };

  // Download rows as a CSV file (values quoted/escaped properly).
  const downloadCsv = (filename, header, rows) => {
    const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const csv = [header.map(esc).join(','), ...rows.map(r => r.map(esc).join(','))].join('\r\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  // ── ADMIN AUTH ────────────────────────────────────────────────────────────
  const handleAdminLogin = async (e) => {
    e.preventDefault();
    try {
      const result = await apiAdminLogin(adminLoginId.trim(), adminLoginPw);
      const a = { role: result.role, name: result.name, id: adminLoginId.trim() };
      setAdminToken(result.token);
      setAdminUser(a);
      setIsAdminLoggedIn(true);
      setShowAdminPanel(true);
      setShowAdminLogin(false);
      setAdminLoginId(''); setAdminLoginPw('');
      addAuditEntry(result.role, 'Admin Login', result.name, 'Logged in to admin panel');
    } catch(err) {
      showToast(err.message || 'Invalid admin credentials.', 'error');
    }
  };

  const handleAdminLogout = () => {
    if (adminUser) addAuditEntry(adminUser.role, 'Admin Logout', adminUser.name, '');
    setIsAdminLoggedIn(false); setAdminUser(null); setAdminToken(null); setShowAdminPanel(false);
  };

  const addAuditEntry = (role, action, target, detail) => {
    const entry = { ts: formatAuDateTime(new Date()), adminRole: role, action, target, detail };
    setAdminAuditLog(prev => [entry, ...prev.slice(0, 99)]);
  };

  // ── ADMIN TEAM ACTIONS ────────────────────────────────────────────────────
  const verifyTeam = async (id) => {
    const t = adminTeams.find(x => x.id === id);
    setAdminTeams(prev => prev.map(t => t.id === id ? { ...t, status: 'verified' } : t));
    addAuditEntry(adminUser?.role, 'Team Verified', t?.name || id, 'Team status set to verified');
    setAdminNotifs(prev => [{ id: Date.now(), type:'success', msg:`${t?.name} verified`, time:'just now', read:false }, ...prev]);
    try { await apiUpdateTeam(id, { status: 'verified' }, adminToken); } catch(err) { showToast(`Not saved — ${err.message}. Refresh to see the current data.`, 'error'); }
  };
  const suspendTeam = async (id) => {
    const t = adminTeams.find(x => x.id === id);
    setAdminTeams(prev => prev.map(t => t.id === id ? { ...t, status: 'suspended', flagged: true } : t));
    addAuditEntry(adminUser?.role, 'Team Suspended', t?.name || id, 'Team suspended by admin');
    try { await apiUpdateTeam(id, { status: 'suspended', flagged: true }, adminToken); } catch(err) { showToast(`Not saved — ${err.message}. Refresh to see the current data.`, 'error'); }
  };
  const flagTeam = async (id) => {
    const t = adminTeams.find(x => x.id === id);
    const newFlagged = !t?.flagged;
    setAdminTeams(prev => prev.map(t => t.id === id ? { ...t, flagged: newFlagged } : t));
    try { await apiUpdateTeam(id, { flagged: newFlagged }, adminToken); } catch(err) { showToast(`Not saved — ${err.message}. Refresh to see the current data.`, 'error'); }
  };
  const deleteTeam = async (id) => {
    const t = adminTeams.find(x => x.id === id);
    if (!window.confirm(`Delete team "${t?.name}"? This will permanently remove the team, all members, and all bets. This cannot be undone.`)) return;
    try {
      await apiDeleteTeam(id, adminToken);
      setAdminTeams(prev => prev.filter(x => x.id !== id));
      addAuditEntry(adminUser?.role, 'Team Deleted', t?.name || id, 'Team permanently deleted by admin');
      showToast(`${t?.name} deleted`, 'success');
    } catch (err) { showToast(`Failed to delete team: ${err.message}`, 'error'); }
  };

  // ── ADMIN MEMBER APPROVE / DECLINE ────────────────────────────────────────
  const adminApproveMember = async (teamId, userId, teamName, memberName) => {
    try {
      await apiApproveMember(teamId, userId, adminToken);
      setAdminTeams(prev => prev.map(t => t.id === teamId ? {
        ...t,
        memberList: t.memberList.map(m => m.userId === userId ? { ...m, role: 'member', canBet: true } : m),
        members: t.memberList.filter(m => m.userId === userId || m.role !== 'pending').length,
      } : t));
      addAuditEntry(adminUser?.role, 'Member Approved', `${memberName} → ${teamName}`, 'Admin approved member');
      showToast(`${memberName} approved`, 'success');
    } catch (err) { showToast(`Failed to approve: ${err.message}`, 'error'); }
  };

  const adminDeclineMember = async (teamId, userId, teamName, memberName) => {
    try {
      await apiRejectMember(teamId, userId, adminToken);
      setAdminTeams(prev => prev.map(t => t.id === teamId ? {
        ...t,
        memberList: t.memberList.filter(m => m.userId !== userId),
        members: t.memberList.filter(m => m.userId !== userId && m.role !== 'pending').length,
      } : t));
      addAuditEntry(adminUser?.role, 'Member Declined', `${memberName} → ${teamName}`, 'Admin declined member request');
      showToast(`${memberName} declined`, 'info');
    } catch (err) { showToast(`Failed to decline: ${err.message}`, 'error'); }
  };

  // ── ADMIN USER / KYC ACTIONS ──────────────────────────────────────────────
  const setKycStatus = async (userId, status) => {
    const u = adminUsers.find(x => x.id === userId || x.phone === userId);
    setAdminUsers(prev => prev.map(u => (u.id === userId || u.phone === userId) ? { ...u, kyc_status: status, kyc: status, active: status !== 'rejected' } : u));
    addAuditEntry(adminUser?.role, `KYC ${status}`, u?.name || u?.first_name || userId, `KYC status updated to ${status}`);
    setAdminNotifs(prev => [{ id: Date.now(), type: status === 'verified' ? 'success' : 'error', msg:`${u?.name || u?.first_name} KYC ${status}`, time:'just now', read:false }, ...prev]);
    try { await apiUpdateKyc(u?.id || userId, status, adminToken); } catch(err) { showToast(`Not saved — ${err.message}. Refresh to see the current data.`, 'error'); }
  };
  const resetPassword = async (phone) => {
    const u = adminUsers.find(x => x.phone === phone);
    if (!u?.id) { showToast('User not found.', 'error'); return; }
    if (!window.confirm(`Issue a temporary password for ${u.name}? Their current password will stop working.`)) return;
    try {
      const { tempPassword } = await apiAdminResetPassword(u.id, adminToken);
      addAuditEntry(adminUser?.role, 'Password Reset', u.name, 'Temporary password issued');
      try { await navigator.clipboard?.writeText(tempPassword); } catch (_) { /* clipboard may be blocked */ }
      window.prompt(`Temporary password for ${u.name} (copied). Give it to them directly — they should change it in their profile after logging in.`, tempPassword);
    } catch (err) {
      showToast(`Password reset failed: ${err.message}`, 'error');
    }
  };
  const setUserActive = async (userId, active) => {
    const u = adminUsers.find(x => x.id === userId);
    const msg = active
      ? `Switch ${u?.name || 'this account'} back on?\n\nThey can log in and bet again.`
      : `Switch off ${u?.name || 'this account'}?\n\nThey can't log in or bet, and they come out of their team's betting order. Their bets and team history stay. You can switch them back on at any time.`;
    if (!window.confirm(msg)) return;
    try {
      await apiSetUserActive(userId, active, adminToken);
      setAdminUsers(prev => prev.map(x => x.id === userId ? { ...x, active } : x));
      showToast(active ? 'Account switched back on' : 'Account switched off', 'success');
    } catch (err) {
      showToast(err.message || 'Could not change the account', 'error');
    }
  };

  const deleteUser = async (userId) => {
    const u = adminUsers.find(x => x.id === userId);
    if (!window.confirm(`Delete user "${u?.name || userId}" (${u?.phone || ''})?\n\nOnly for accounts with no bets and no team to captain, such as a duplicate sign-up. This removes the account for good so they can register again. To stop someone playing, use Switch off instead.`)) return;
    try {
      await apiDeleteUser(userId, adminToken);
      setAdminUsers(prev => prev.filter(x => x.id !== userId));
      showToast(`User deleted. They can now re-register.`, 'success');
    } catch(err) {
      showToast(`Delete failed: ${err.message}`, 'error');
    }
  };

  // ── ADMIN BET ACTIONS ─────────────────────────────────────────────────────
  const confirmBetResult = async (id, result) => {
    const b = adminBets.find(x => x.id === id);
    setAdminBets(prev => prev.map(b => b.id === id ? { ...b, status: result, overall_status: result, flagged: false } : b));
    addAuditEntry(adminUser?.role, `Bet ${result}`, `${b?.team || b?.teams?.team_name} ${id}`, `Result manually set to ${result}`);
    setAdminNotifs(prev => [{ id: Date.now(), type: result === 'won' ? 'success' : 'warning', msg:`Bet marked ${result}`, time:'just now', read:false }, ...prev]);
    try { await apiUpdateBetResult(id, result, adminToken); } catch(err) { showToast(`Not saved — ${err.message}. Refresh to see the current data.`, 'error'); }
  };
  const correctBetField = async (id, field, value) => {
    const b = adminBets.find(x => x.id === id);
    setAdminBets(prev => prev.map(b => b.id === id ? { ...b, [field]: value, flagged: false } : b));
    addAuditEntry(adminUser?.role, 'Bet Corrected', `${b?.team || b?.teams?.team_name} ${id}`, `${field} changed to ${value}`);
    try { await apiCorrectBet(id, field, value, adminToken); } catch(err) { showToast(`Not saved — ${err.message}. Refresh to see the current data.`, 'error'); }
  };
  const rejectBet = async (id, reason) => {
    const b = adminBets.find(x => x.id === id);
    setAdminBets(prev => prev.map(bet => bet.id === id ? { ...bet, status: 'rejected', overall_status: 'rejected', flagged: false } : bet));
    addAuditEntry(adminUser?.role, 'Bet Rejected', `${b?.team || b?.teams?.team_name} ${id}`, reason);
    try { await apiRejectBet(id, reason, adminToken); } catch(err) { showToast(`Not saved — ${err.message}. Refresh to see the current data.`, 'error'); }
  };

  const overrideLegResult = async (betId, legId, status, resultNote) => {
    const b = adminBets.find(x => x.id === betId);
    const leg = b?.legs?.find(l => l.id === legId);
    setAdminBets(prev => prev.map(bet => bet.id !== betId ? bet : {
      ...bet,
      legs: (bet.legs || []).map(l => l.id !== legId ? l : { ...l, status, result_note: resultNote, resultNote }),
    }));
    addAuditEntry(adminUser?.role, 'Leg Override', `${b?.team} — Leg ${leg?.leg_number}`, `${leg?.selection} → ${status}${resultNote ? ': ' + resultNote : ''}`);
    try { await apiUpdateBetLeg(legId, status, resultNote, adminToken); } catch(err) { showToast(`Not saved — ${err.message}. Refresh to see the current data.`, 'error'); }
  };

  // Trigger a full server-side scores/results update (fires the background settler)
  const triggerResultsCheck = async () => {
    if (triggeringResults) return;
    setTriggeringResults(true);
    try {
      await apiTriggerResultsCheck(adminToken);
      addAuditEntry(adminUser?.role, 'Results Check Triggered', 'All pending bets', 'Manual scores update started');
      showToast('Scores update started — results settle in the background and refresh shortly.', 'success');
    } catch (err) {
      showToast(`Failed to start scores update: ${err.message}`, 'error');
    } finally {
      setTriggeringResults(false);
    }
  };

  // ── ADMIN COMPETITION ACTIONS ─────────────────────────────────────────────
  const createCompetition = async (comp) => {
    if (!comp.name?.trim()) { showToast('Please enter a competition name.', 'warning'); return; }
    if (!comp.pub?.trim())  { showToast('Please enter a pub/club name.', 'warning'); return; }

    const weeksCalc = comp.startDate && comp.endDate
      ? Math.round((new Date(comp.endDate) - new Date(comp.startDate)) / (7 * 86400000))
      : null;
    if (!weeksCalc || weeksCalc < 1) { showToast('Please set valid start and end dates.', 'warning'); return; }

    try {
      const saved = await apiCreateCompetition({ ...comp, weeks: weeksCalc }, adminToken);
      const enriched = { ...saved, teams: saved.teams || 0, team_count: 0 };
      setAdminComps(prev => [...prev, enriched]);
      if (saved.status === 'active') setActiveCompetitions(prev => [...prev, enriched]);
      addAuditEntry(adminUser?.role, 'Competition Created', saved.name, `Code: ${saved.code}`);
      showToast(`Competition "${saved.name}" created! Code: ${saved.code}`, 'success');
    } catch (err) {
      showToast(`Failed to create competition: ${err.message}`, 'error');
    }
  };
  const updateCompetition = async (id, fields) => {
    try {
      let updated;
      try {
        updated = await apiUpdateCompetition(id, fields, adminToken);
      } catch (err) {
        // Moving the start date re-sorts every bet into weeks: check with the admin first.
        if (err.code !== 'confirm_move_weeks' || !window.confirm(`${err.message}\n\nChange the start date anyway?`)) throw err;
        updated = await apiUpdateCompetition(id, { ...fields, confirmMoveWeeks: true }, adminToken);
      }
      if (updated?.finalisedAtOldBuyIn) {
        showToast(`Buy-in changed. ${updated.finalisedAtOldBuyIn} team${updated.finalisedAtOldBuyIn === 1 ? ' has' : 's have'} already split the old buy-in, so their captains need to re-open and re-finalise.`, 'info');
      }
      setAdminComps(prev => prev.map(c => (c.id === id || c.code === id) ? { ...c, ...updated } : c));
      addAuditEntry(adminUser?.role, 'Competition Updated', id, Object.keys(fields).join(', '));
      const active = await apiGetActiveCompetitions();
      setActiveCompetitions(active);
      setEditingCompId(null);
      if (!updated?.finalisedAtOldBuyIn) showToast('Competition updated', 'success');
    } catch (err) {
      showToast(`Update failed: ${err.message}`, 'error');
    }
  };
  const updateCompStatus = async (id, status) => {
    setAdminComps(prev => prev.map(c => c.id === id ? { ...c, status } : c));
    addAuditEntry(adminUser?.role, `Competition ${status}`, id, '');
    try {
      await apiUpdateCompStatus(id, status, adminToken);
      const active = await apiGetActiveCompetitions();
      setActiveCompetitions(active);
      showToast(status === 'closed' ? 'Competition closed.' : `Competition set to ${status}.`, 'success');
    } catch(err) {
      // Put the old status back so the screen matches the database.
      const before = adminComps.find(c => c.id === id)?.status;
      setAdminComps(prev => prev.map(c => c.id === id ? { ...c, status: before } : c));
      showToast(`Could not change the competition: ${err.message}`, 'error');
    }
  };

  const deleteCompetition = async (id, name) => {
    try {
      await apiDeleteCompetition(id, adminToken);
      setAdminComps(prev => prev.filter(c => c.id !== id));
      setActiveCompetitions(prev => prev.filter(c => c.id !== id));
      addAuditEntry(adminUser?.role, 'Competition Deleted', name, '');
      showToast(`"${name}" deleted`, 'success');
    } catch(err) { showToast(`Delete failed: ${err.message}`, 'error'); }
  };

  const advanceWeek = async (id, direction = 'forward') => {
    const label = direction === 'forward' ? 'Week Advanced' : 'Week Rolled Back';
    try {
      const updated = await apiAdvanceWeek(id, adminToken, direction);
      setAdminComps(prev => prev.map(c => c.id === id ? { ...c, start_date: updated.start_date } : c));
      const active = await apiGetActiveCompetitions();
      setActiveCompetitions(active);
      await refreshLeaderboard(undefined, undefined, { force: true });
      addAuditEntry(adminUser?.role, label, id, `New start_date: ${updated.start_date}`);
      showToast(`${label} — leaderboard updated`, 'success');
    } catch(err) {
      showToast(`Failed: ${err.message}`, 'error');
    }
  };

  const markNotifRead = async (id) => {
    setAdminNotifs(prev => prev.map(n => n.id === id ? { ...n, read: true } : n));
    try { await apiMarkNotificationRead(id, adminToken); } catch(e) { /* non-critical */ }
  };
  const markAllNotifsRead = async () => {
    setAdminNotifs(prev => prev.map(n => ({ ...n, read: true })));
    try { await apiMarkAllNotificationsRead(adminToken); } catch(e) { /* non-critical */ }
  };
  const unreadNotifs = adminNotifs.filter(n => !n.read).length;

  // canAdmin: owner can do everything; campaign can edit bets/kyc; pub_admin can only see their comp
  const canAdmin = (action) => {
    if (!adminUser) return false;
    if (adminUser.role === 'owner') return true;
    if (adminUser.role === 'campaign') return ['bets','kyc','disputes','password'].includes(action);
    if (adminUser.role === 'pub_admin') return ['competitions','leaderboard'].includes(action);
    return false;
  };

  const MAX_IMAGE_BYTES = 25 * 1024 * 1024; // raw file limit before shrinking
  const MAX_IMAGES = 5;

  // Shrink a photo/screenshot to Claude's working size (1568px long edge) as JPEG.
  // Keeps uploads well under Netlify's 6 MB request limit (5 raw phone photos
  // could be 30 MB+) and opens anything the browser can display (incl. HEIC on iPhone).
  const shrinkImage = (file, maxEdge = 1568, quality = 0.85) => new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        const scale = Math.min(1, maxEdge / Math.max(img.naturalWidth, img.naturalHeight));
        const w = Math.max(1, Math.round(img.naturalWidth * scale));
        const h = Math.max(1, Math.round(img.naturalHeight * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w; canvas.height = h;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h); // transparent PNGs → white, not black
        ctx.drawImage(img, 0, 0, w, h);
        resolve({ src: canvas.toDataURL('image/jpeg', quality), name: file.name, mediaType: 'image/jpeg' });
      } catch (e) { reject(e); }
      finally { URL.revokeObjectURL(url); }
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error(`"${file.name}" couldn't be opened. Try a screenshot (PNG or JPG).`)); };
    img.src = url;
  });

  const handleImageUpload = (e) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    const errors = [];
    const valid = [];
    for (const f of files) {
      if (f.type && !f.type.startsWith('image/')) { errors.push(`"${f.name}" is not an image.`); continue; }
      if (f.size > MAX_IMAGE_BYTES) { errors.push(`"${f.name}" is too large (${(f.size / 1024 / 1024).toFixed(1)} MB). Try a screenshot instead.`); continue; }
      valid.push(f);
    }
    if (errors.length) showToast(errors[0], 'error');
    if (!valid.length) return;

    const slots = MAX_IMAGES - uploadedImages.length;
    if (slots <= 0) { showToast(`Maximum ${MAX_IMAGES} images allowed.`, 'warning'); return; }
    if (valid.length > slots) showToast(`Only ${slots} more image${slots > 1 ? 's' : ''} can be added (max ${MAX_IMAGES}).`, 'warning');

    Promise.allSettled(valid.slice(0, slots).map(f => shrinkImage(f))).then(results => {
      const ok = results.filter(r => r.status === 'fulfilled').map(r => r.value);
      const failed = results.find(r => r.status === 'rejected');
      if (failed) showToast(failed.reason?.message || 'An image could not be read.', 'error');
      if (ok.length) setUploadedImages(prev => [...prev, ...ok].slice(0, MAX_IMAGES));
    });
  };

  const analyzeBetSlips = async () => {
    if (!uploadedImages.length) { showToast('Please upload at least one bet slip image.', 'warning'); return; }
    setAnalyzing(true);
    try {
      const imgCount = Math.min(uploadedImages.length, MAX_IMAGES);
      // Scale the output budget with the number of slips so a multi-image bet
      // (many legs) isn't truncated mid-JSON — the old fixed 1024 cut off large
      // multis and surfaced as a bogus "couldn't read the image" error.
      const maxTokens = Math.min(3072 + imgCount * 1536, 8192);
      const slipPrompt = buildSlipPrompt(imgCount);
      const { res, data } = await postWithAuth('claude', { purpose:'slip', max_tokens: maxTokens, messages:[{ role:'user', content:[
        { type:'text', text: slipPrompt },
        ...uploadedImages.slice(0, MAX_IMAGES).map(img => ({ type:'image', source:{ type:'base64', media_type: img.mediaType, data: img.src.split(',')[1] } }))
      ]}] });
      if (res.status === 401) { showToast('Please log in to analyse a bet slip.', 'warning'); return; }
      if (!res.ok || data.error || data.type === 'error') {
        const errMsg = data.error?.message || data.error || `API error ${res.status}`;
        showToast(`Analysis failed: ${errMsg}`, 'error');
        return;
      }
      const responseText = (data.content || []).filter(b => b.type === 'text').map(b => b.text).join('');
      if (responseText) {
        const parsed = parseAnalysisJSON(responseText);
        if (!parsed) {
          console.error('[analyze] unparseable response (stop_reason=' + data.stop_reason + '):', responseText);
          const msg = data.stop_reason === 'max_tokens'
            ? 'That bet slip has a lot of legs — try uploading fewer images at once.'
            : 'Couldn’t read the bet slip automatically. Try a tighter crop or fewer images.';
          showToast(msg, 'error');
          return;
        }
        // A slip over the whole weekly limit can never be submitted. (What's left
        // for the chosen team is checked on the next step and by the server.)
        const stakeNum = parseFloat((parsed.stake || '0').replace(/[^0-9.]/g,''));
        const { limitCents } = betBudgetFor(null);
        if (Math.round(stakeNum * 100) > limitCents) {
          showToast(`This slip's stake is ${money(Math.round(stakeNum * 100))}, over the ${money(limitCents)} weekly limit.`, 'warning');
          return;
        }
        const enrichedBet = { ...parsed, betType: parsed.betType || 'Multi', legs: parsed.legs || [], timestamp: new Date().toLocaleTimeString(), images: uploadedImages.length };
        setAnalyzedBet(enrichedBet);
        // Auto-select the user's own team
        if (myTeamName) setSelectedTeamForBet(myTeamName);
      } else {
        showToast('Analysis failed: no response from AI.', 'error');
        console.error('Claude response:', data);
      }
    } catch(err) { console.error(err); showToast(`Error analyzing bet slip: ${err.message}`, 'error'); }
    finally { setAnalyzing(false); }
  };

  // Competition whose limits apply to the bet being entered (the one on screen,
  // same as currentWeekNum and the ladder).
  const viewedCompForLimit = activeCompetitions.find(c => c.code === (viewedCompetitionCode || currentUser?.competitionCode || (openCompetitions(activeCompetitions)[0] || activeCompetitions[0])?.code)) || null;
  // Money a team has left this week — same rule the server enforces (src/lib/weeklyLimit.js).
  const betBudgetFor = (team) => weeklyBudget(viewedCompForLimit, (team?.bets || []).map(b => ({
    stakeCents: b.stakeCents ?? Math.round(parseFloat(String(b.stake || '0').replace(/[^0-9.]/g, '')) * 100),
    submittedAt: b.submittedAtIso,
    rejected: b.rejected,
  })));

  const submitBet = async ({ allowDuplicate = false } = {}) => {
    if (submittingBet) return;
    if (!selectedTeamForBet) { showToast('Please select a team before submitting.', 'warning'); return; }
    if (!currentUser?.id) { showToast('Please log in to submit a bet.', 'warning'); return; }
    const team = leaderboardTeams.find(t => t.team === selectedTeamForBet);
    if (!team?.id) { showToast('Could not find that team — refresh and try again.', 'error'); return; }

    // Friendly pre-check of the weekly limit (the server enforces it too).
    const budget = betBudgetFor(team);
    const newStake = parseFloat((analyzedBet?.stake || '0').replace(/[^0-9.]/g, ''));
    if (Math.round(newStake * 100) > budget.leftCents) {
      showToast(budget.leftCents <= 0
        ? `${team.team} has used this week's ${money(budget.limitCents)} limit.`
        : `${team.team} only has ${money(budget.leftCents)} left this week, and this slip is ${money(Math.round(newStake * 100))}.`, 'warning');
      return;
    }

    setSubmittingBet(true);
    try {
      const saved = await apiSubmitBet({
        teamId:          team.id,
        weekNumber:      currentWeekNum + 1,
        // Backend enum is lowercase multi|single; the AI returns "Multi"/"Single"
        // (and occasionally variants like "Same Game Multi"). Normalise here.
        betType:         /single/i.test(analyzedBet.betType || '') ? 'single' : 'multi',
        stake:           Math.round(newStake * 100),
        combinedOdds:    analyzedBet.combinedOdds,
        estimatedReturn: Math.round(parseFloat((analyzedBet.estimatedReturn || '0').replace(/[^0-9.]/g,'')) * 100),
        submissionValid: analyzedBet.submissionValid !== false,
        legs:            analyzedBet.legs || [],
        bookmaker:       analyzedBet.bookmaker || null,
        betReference:    analyzedBet.betReference || null,
        allowDuplicate,
      });
      // Keep the slip photo(s) with the bet, so a disputed result can be checked.
      // One photo per request keeps each well under the upload size limit. The
      // bet is already saved, so a photo that fails only gets a warning.
      let photosKept = 0;
      if (saved?.id) {
        for (const [i, img] of uploadedImages.slice(0, MAX_IMAGES).entries()) {
          try {
            const r = await apiSaveBetSlip(saved.id, i, img.src.split(',')[1]);
            if (r?.saved) photosKept++;
          } catch (e) { console.warn('Slip photo not kept:', e.message); }
        }
      }
      // Only close and clear the slip once it's actually saved.
      setShowBetAnalyzer(false);
      resetBetAnalyzer();
      setActiveNav('team');
      showToast(uploadedImages.length && !photosKept ? 'Bet submitted! The slip photo couldn’t be kept, so hang on to your screenshot.' : 'Bet submitted!', uploadedImages.length && !photosKept ? 'warning' : 'success');
      await refreshLeaderboard(viewedCompetitionCode || undefined, undefined, { force: true });
    } catch (err) {
      if (/^Duplicate bet/i.test(err.message) && !allowDuplicate) {
        setSubmittingBet(false);
        if (window.confirm(`${err.message}\n\nSubmit it anyway?`)) return submitBet({ allowDuplicate: true });
        return;
      }
      console.error('Bet save failed:', err.message);
      showToast(`Bet not saved: ${err.message} Your slip is still here — try again.`, 'error');
    } finally {
      setSubmittingBet(false);
    }
  };

  const resetBetAnalyzer = () => { setUploadedImages([]); setAnalyzedBet(null); setSelectedTeamForBet(''); };

  // Share a bet slip via Web Share API or clipboard fallback
  const shareBet = async (bet) => {
    const statusLabel = (() => {
      const st = betStatus(bet.legs, bet.overallStatus);
      return { won: '✅ WON', lost: '❌ LOST', void: '↩️ REFUNDED', rejected: 'REJECTED', in_progress: 'LIVE', pending: '⏳ PENDING' }[st] || st.toUpperCase();
    })();
    const legsText = (bet.legs || []).map((l, i) =>
      `  ${i + 1}. ${l.selection}${l.market ? ` (${l.market})` : ''} @ ${l.odds}${l.status && l.status !== 'pending' ? ` — ${l.status.toUpperCase()}` : ''}`
    ).join('\n');
    const text = [
      `🏆 PUNTING CLUB — ${myTeamName}`,
      `📅 Week ${bet.weekNumber} ${bet.type || 'Multi'}`,
      `💰 Stake: ${bet.stake}  |  Odds: ${bet.combinedOdds || bet.odds || '—'}  |  Return: ${bet.estimatedReturn || '—'}`,
      `Result: ${statusLabel}`,
      legsText ? `\nLegs:\n${legsText}` : '',
      `\n🔗 ${typeof window !== 'undefined' ? window.location.origin : 'https://puntingclub.com'}`,
    ].filter(Boolean).join('\n');

    if (navigator.share) {
      try {
        await navigator.share({ title: `${myTeamName} — Week ${bet.weekNumber} Bet`, text });
        return;
      } catch (_) { /* user cancelled or not supported */ }
    }
    try {
      await navigator.clipboard.writeText(text);
      showToast('Bet copied to clipboard!', 'success');
    } catch (_) {
      showToast('Could not copy — try selecting the text manually.', 'warning');
    }
  };

  // Make a team the one whose people (members, pending requests, betting order) we
  // show. Clears the old team's people straight away so they never linger on the
  // new team's screen; the load effect below fetches the new team's people.
  const selectTeam = useCallback((team) => {
    if (!team?.id || team.id === currentTeamId) return;
    setTeamMembers([]);
    setPendingMembers([]);
    setBettingOrder([]);
    setJoinRequestNotifs([]);
    setShowJoinRequestNotif(false);
    setTeamFinalised(false);
    setDepositPerMember(null);
    setCurrentTeamId(team.id);
    setCurrentUser(u => u ? { ...u, teamId: team.id, teamCode: team.team_code || u.teamCode, teamName: team.team_name || u.teamName } : u);
    // Remember the choice so a refresh opens the same team.
    try {
      const sess = JSON.parse(localStorage.getItem('pc_session') || '{}');
      if (sess.user) {
        const compCode = activeCompetitions.find(c => (c.teams || []).some(t => t.id === team.id))?.code || sess.competitionCode;
        localStorage.setItem('pc_session', JSON.stringify({ ...sess, teamId: team.id, teamCode: team.team_code || sess.teamCode, teamName: team.team_name || sess.teamName, competitionCode: compCode, teamFinalised: false, depositPerMember: null }));
      }
    } catch (_) { /* ignore */ }
  }, [currentTeamId, activeCompetitions]);

  // Switch which competition is displayed on leaderboard / weekly / team pages
  const switchViewedCompetition = useCallback(async (code) => {
    setViewedCompetitionCode(code);
    setViewedTeamId(null); // reset per-team selection when switching competitions
    // Show the user's first team in the new competition
    const comp = activeCompetitions.find(c => c.code === code);
    const myTeamInComp = (comp?.teams || []).find(t => (currentUser?.allTeamIds || []).includes(t.id));
    selectTeam(myTeamInComp);
    await refreshLeaderboard(code, activeCompetitions, { force: true });
  }, [activeCompetitions, currentUser?.allTeamIds, selectTeam, refreshLeaderboard]);

  // Switch between teams within the same competition
  const switchViewedTeam = useCallback((teamId) => {
    setViewedTeamId(teamId);
    const comp = activeCompetitions.find(c => (c.teams || []).some(t => t.id === teamId));
    selectTeam((comp?.teams || []).find(t => t.id === teamId) || { id: teamId });
  }, [activeCompetitions, selectTeam]);

  // Switch the actively managed team from the profile chip (cross-competition)
  const switchActiveTeam = useCallback(async (team) => {
    setViewedCompetitionCode(team.compCode);
    setViewedTeamId(team.id);
    selectTeam(team);
    await refreshLeaderboard(team.compCode, activeCompetitions, { force: true });
  }, [selectTeam, activeCompetitions, refreshLeaderboard]);

  // ── DERIVED ───────────────────────────────────────────────────────────────
  // Effective competition being viewed (leaderboard / weekly / team)
  const effectiveViewedCode = viewedCompetitionCode || currentUser?.competitionCode || (openCompetitions(activeCompetitions)[0] || activeCompetitions[0])?.code;
  // Competitions this user has a team in (drives the switcher)
  const userCompetitions = activeCompetitions.filter(c =>
    (c.teams || []).some(t => (currentUser?.allTeamIds || []).includes(t.id))
  );
  // All user teams in the currently viewed competition (for multi-team toggle)
  const teamsInViewedComp = (() => {
    const comp = activeCompetitions.find(c => c.code === effectiveViewedCode);
    return (comp?.teams || []).filter(t => (currentUser?.allTeamIds || []).includes(t.id));
  })();
  // User's team entry inside the currently viewed competition (respects viewedTeamId selection)
  const viewedMyTeam = (() => {
    if (viewedTeamId) {
      return teamsInViewedComp.find(t => t.id === viewedTeamId) || teamsInViewedComp[0] || null;
    }
    return teamsInViewedComp.find(t => t.id === currentTeamId) || teamsInViewedComp[0] || null;
  })();
  const myTeamName = (isLoggedIn && viewedMyTeam?.team_name) || currentUser?.teamName || '';
  // Match by id first (names can repeat across competitions); never fall back to another team.
  const myTeamData = (viewedMyTeam?.id && leaderboardTeams.find(t => t.id === viewedMyTeam.id)) || (myTeamName && leaderboardTeams.find(t => t.team === myTeamName)) || null;
  // What my team has left to bet this week (null until the ladder has loaded).
  const myBetBudget = myTeamData ? betBudgetFor(myTeamData) : null;
  // Role the current user holds in the actively viewed team — syncs automatically when teamMembers loads
  const viewedRole = (() => {
    if (!currentUser?.id || teamMembers.length === 0) return currentUser?.role || 'member';
    const me = teamMembers.find(m => m.user_id === currentUser.id);
    return me?.role || currentUser?.role || 'member';
  })();
  // All teams across every competition the user belongs to (drives the profile-chip switcher)
  const allUserTeams = userCompetitions.flatMap(c =>
    (c.teams || [])
      .filter(t => (currentUser?.allTeamIds || []).includes(t.id))
      .map(t => ({ ...t, compName: c.name, compCode: c.code }))
  );

  // Enrich leaderboard with member names for current user's team
  const enrichedLeaderboardTeams = leaderboardTeams.map(t => {
    if ((viewedMyTeam?.id ? t.id === viewedMyTeam.id : t.team === myTeamName) && viewedMyTeam?.id === currentTeamId && teamMembers.length > 0) {
      return { ...t, memberList: teamMembers.map(m => ({ name: m.name || `${m.users?.first_name || ''} ${m.users?.last_name || ''}`.trim(), role: m.role })) };
    }
    return t;
  });
  // Week number derived from the currently viewed competition's start date, fallback to 0.
  // Uses effectiveViewedCode so that bet submission always targets the competition on screen.
  const currentWeekNum = (() => {
    const comp = activeCompetitions.find(c => c.code === effectiveViewedCode);
    if (!comp?.start_date) return 0;
    return calcCurrentWeek(comp.start_date) - 1; // 0-indexed for betting order rotation
  })();
  const currentWeekBettorIdx = currentWeekNum;
  // Season finished (closed by an admin, or past its last week): no turns, no bets.
  const viewedSeason = seasonState(activeCompetitions.find(c => c.code === effectiveViewedCode));
  const seasonOver = viewedSeason.over;
  // Before the start date nobody can bet (the server refuses too).
  const seasonNotStarted = viewedSeason.notStarted;
  const seasonStartsOn = seasonNotStarted ? seasonStartLabel(activeCompetitions.find(c => c.code === effectiveViewedCode)) : null;
  const openBetAnalyzer = (open = true) => {
    if (open && seasonNotStarted) { showToast(`The season hasn’t started yet. Betting opens ${seasonStartsOn}.`, 'info'); return; }
    setShowBetAnalyzer(open);
  };
  // Teams can skip the rotation: then nobody has "a turn" and anyone with
  // betting rights places the week's bet.
  const anyoneCanBet = !!(viewedMyTeam?.id && viewedMyTeam.id in anyoneCanBetSaved
    ? anyoneCanBetSaved[viewedMyTeam.id]
    : viewedMyTeam?.anyone_can_bet);
  const currentBettor = anyoneCanBet ? null : (bettingOrder[currentWeekBettorIdx % Math.max(1, bettingOrder.length)]?.name || null);
  const saveAnyoneCanBet = async (value) => {
    const teamId = viewedMyTeam?.id || currentTeamId;
    if (!teamId) return;
    try {
      await apiSetAnyoneCanBet(teamId, value);
      setAnyoneCanBetSaved(m => ({ ...m, [teamId]: value }));
      showToast(value ? 'Anyone in the team can now bet each week.' : 'Back to taking turns each week.', 'success');
    } catch (e) {
      showToast(`Could not change how your team bets: ${e.message}`, 'error');
    }
  };
  // Invites are for the team on screen, which may not be the user's first team.
  const inviteCode = (isLoggedIn && viewedMyTeam?.team_code) || currentUser?.teamCode || '';
  const shareableLink = `${typeof window !== 'undefined' ? window.location.origin : 'https://puntingclub.com'}/?join=${inviteCode}`;
  const inviteText = `Join my team ${myTeamName || ''} on Punting Club. Tap the link to ask to join, or use team code ${inviteCode}.`.replace(/\s+/g, ' ');

  // The team shown (from the competition on screen) and the team whose people
  // are loaded must be the same one, or the screen mixes two teams.
  useEffect(() => {
    if (isLoggedIn && viewedMyTeam?.id && viewedMyTeam.id !== currentTeamId) selectTeam(viewedMyTeam);
  }, [isLoggedIn, viewedMyTeam?.id, currentTeamId, selectTeam]); // eslint-disable-line react-hooks/exhaustive-deps

  // Load the people for the active team: on login and every time the team changes.
  // Ignores a slow reply for a team the user has already switched away from.
  useEffect(() => {
    if (!isLoggedIn || !currentTeamId) return;
    let stale = false;
    const teamId = currentTeamId;
    // Deposits are per team: read this team's finalised state and amount.
    apiGetTeam(teamId)
      .then(team => {
        if (stale || !team) return;
        setTeamFinalised(!!team.finalised);
        setDepositPerMember(team.finalised ? (team.deposit_per_member || null) : null);
      })
      .catch(() => { /* not a member yet (pending): nothing to show */ });
    apiGetTeamMembers(teamId)
      .then(members => {
        if (stale) return;
        const mapped = (members || []).map(m => ({
          ...m,
          phone:         m.users?.phone || m.user_id,
          name:          `${m.users?.first_name || ''} ${m.users?.last_name || ''}`.trim() || 'Member',
          role:          m.role,
          canBet:        m.can_bet,
          depositPaid:   m.deposit_paid,
          betting_order: m.betting_order ?? null,
        }));
        setTeamMembers(mapped);
        const pending = mapped.filter(m => m.role === 'pending');
        setPendingMembers(pending);
        // Populate betting order from active members who can bet (excludes pending + view-only)
        setBettingOrder(orderFromMembers(mapped));
        // Show join-request popup for captains if there are already pending members
        const myRole = mapped.find(m => m.user_id === currentUser?.id)?.role;
        if (myRole === 'captain' && pending.length > 0) {
          setJoinRequestNotifs(pending.map(m => ({ user_id: m.user_id, name: m.name, phone: m.phone })));
          setShowJoinRequestNotif(true);
        }
        // Seed known IDs so polling doesn't re-notify for these
        knownPendingIdsRef.current = new Set(pending.map(m => m.user_id));
      })
      .catch(err => {
        if (stale) return;
        console.warn('Could not load team members:', err);
        showToast('Could not load this team’s members. Refresh the page to try again.', 'warning');
      });
    return () => { stale = true; };
  }, [isLoggedIn, currentTeamId]); // eslint-disable-line react-hooks/exhaustive-deps

  // Poll for new join requests every 30 s (captains only)
  useEffect(() => {
    if (!isLoggedIn || viewedRole !== 'captain' || !currentTeamId) return;
    const poll = async () => {
      try {
        const members = await apiGetTeamMembers(currentTeamId);
        const pending = members.filter(m => m.role === 'pending');
        const newOnes = pending.filter(m => !knownPendingIdsRef.current.has(m.user_id));
        if (newOnes.length > 0) {
          const notifs = newOnes.map(m => ({
            user_id: m.user_id,
            name: `${m.users?.first_name || ''} ${m.users?.last_name || ''}`.trim() || 'Someone',
            phone: m.users?.phone || '',
          }));
          setJoinRequestNotifs(prev => [...prev, ...notifs]);
          setShowJoinRequestNotif(true);
          newOnes.forEach(m => knownPendingIdsRef.current.add(m.user_id));
          // Keep pendingMembers in sync
          setPendingMembers(pending.map(m => ({
            ...m,
            phone: m.users?.phone || m.user_id,
            name: `${m.users?.first_name || ''} ${m.users?.last_name || ''}`.trim() || 'Member',
          })));
        }
      } catch (_) {}
    };
    const id = setInterval(poll, 30000);
    return () => clearInterval(id);
  }, [isLoggedIn, viewedRole, currentTeamId]);

  const allDepositsConfirmed = teamMembers.every(m => m.depositPaid || m.deposit_paid);

  // ── RENDER ────────────────────────────────────────────────────────────────
  const appContextValue = {
    // Auth
    isLoggedIn, currentUser, viewedRole,
    // Nav
    navigateTo, goBack, navHistory,
    // Modals
    setShowSignupModal, setSignupMode, setShowBetAnalyzer: openBetAnalyzer, setShowLoginModal, showToast, seasonNotStarted, seasonStartsOn,
    // Competitions
    activeCompetitions, effectiveViewedCode, switchViewedCompetition, switchViewedTeam,
    teamsInViewedComp, viewedMyTeam, userCompetitions,
    // Leaderboard / team data
    leaderboardTeams, enrichedLeaderboardTeams, teamMembers,
    myTeamName, myTeamData, myBetBudget, allDepositsConfirmed, currentWeekNum, nextWedCutoff,
    currentBettor, currentWeekBettorIdx, anyoneCanBet, seasonOver, pushStatus, pushBusy, togglePush,
    // Result checking
    lastChecked, resultLog,
    // Team actions
    approveMember, rejectMember, toggleDepositPaid, updateMemberRole, makeCaptain, removeMember, leaveTeam,
    unfinaliseTeam, shareBet,
    // Util
    calcCurrentWeek,
  };

  return (
    <AppContext.Provider value={appContextValue}>
    <div className="min-h-screen bg-[#F4F6F4] text-slate-900 font-sans overflow-x-hidden pb-20 md:pb-0">

      {/* ── NAV ─────────────────────────────────────────────────────────── */}
      <nav className="sticky top-0 w-full bg-brand-950 border-b border-white/[0.06] z-50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6">
          <div className="flex justify-between items-center h-16">

            {/* Logo */}
            <div className="flex items-center gap-2.5 cursor-pointer group flex-shrink-0" onClick={() => { setActiveNav('home'); setNavHistory([]); }}>
              <div className="w-8 h-8 rounded-lg bg-gold-500 flex items-center justify-center">
                <Sparkles className="w-4 h-4 text-brand-950" />
              </div>
              <span className="font-display text-xl font-bold tracking-wide text-white">PUNTING CLUB</span>
            </div>

            {/* Desktop Nav Links */}
            <div className="hidden md:flex items-center gap-0.5 mx-4">
              {/* Logged in: the four main screens (Rules and FAQ are in the account menu). */}
              {(isLoggedIn ? [
                ['home',        'Home'],
                ['leaderboard', 'Ladder'],
                ['weekly',      'Results'],
                ['team',        'My team'],
              ] : [
                ['home',        'Home'],
                ['leaderboard', 'Ladder'],
                ['weekly',      'Results'],
                ['competition', 'Rules'],
                ['faq',         'FAQ'],
              ]).map(([key, label]) => (
                <button
                  key={key}
                  onClick={() => navigateTo(key)}
                  className={`relative h-16 px-3 text-sm font-semibold transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                    activeNav === key ? 'text-white' : 'text-white/60 hover:text-white'
                  }`}
                >
                  {label}
                  {activeNav === key && (
                    <span className="absolute bottom-0 left-3 right-3 h-[3px] rounded-t bg-gold-500" />
                  )}
                  {key === 'team' && pendingMembers.length > 0 && viewedRole === 'captain' && (
                    <span className="min-w-[18px] h-[18px] px-1 bg-gold-500 rounded-full text-brand-950 text-[10px] flex items-center justify-center font-bold leading-none">{pendingMembers.length}</span>
                  )}
                </button>
              ))}
              {/* Admin: shown here once signed in as admin; the sign-in link is in the footer */}
              {isAdminLoggedIn && (
                <button onClick={() => setShowAdminPanel(p => !p)} className={`relative px-3.5 py-2 rounded-lg text-sm font-medium transition-all duration-200 flex items-center gap-1.5 border ${showAdminPanel ? 'text-red-400 bg-red-500/10 border-red-500/20' : 'text-red-500/50 hover:text-red-400 hover:bg-red-500/5 border-transparent'}`}>
                  <Shield className="w-3.5 h-3.5" />Admin
                  {unreadNotifs > 0 && <span className="absolute -top-1 -right-1 w-4 h-4 bg-red-500 rounded-full text-white text-[10px] flex items-center justify-center font-bold">{unreadNotifs}</span>}
                </button>
              )}
            </div>

            {/* Desktop Right: User / Auth */}
            <div className="hidden md:flex items-center gap-2 flex-shrink-0">
              {isLoggedIn ? (
                <>
                  {/* User Profile Chip with team switcher */}
                  <div className="relative mr-1">
                    <div
                      onClick={() => allUserTeams.length > 1 ? setShowTeamSwitcher(p => !p) : handleOpenProfile()}
                      className="flex items-center gap-2.5 pl-3.5 pr-3 py-1.5 rounded-xl border border-white/15 hover:border-white/30 cursor-pointer transition-colors"
                      title={allUserTeams.length > 1 ? 'Switch team' : 'Edit profile'}
                    >
                      <div className="leading-tight min-w-0 max-w-[140px]">
                        <p className="text-white text-xs font-semibold leading-tight flex items-center gap-1 truncate">
                          {myTeamName || currentUser?.teamName}
                          {viewedRole === 'captain' && <Crown className="w-3 h-3 text-gold-400 flex-shrink-0" />}
                        </p>
                        <p className="text-white/50 text-[11px] leading-tight truncate">
                          {currentUser?.firstName} · {viewedRole === 'captain' ? 'Captain' : viewedRole === 'viewer' ? 'View only' : 'Member'}
                        </p>
                      </div>
                      {allUserTeams.length > 1 && <ChevronDown className={`w-3 h-3 text-white/50 flex-shrink-0 transition-transform duration-200 ${showTeamSwitcher ? 'rotate-180' : ''}`} />}
                    </div>
                    {/* Team switcher dropdown */}
                    {showTeamSwitcher && allUserTeams.length > 1 && (
                      <>
                        <div className="fixed inset-0 z-40" onClick={() => setShowTeamSwitcher(false)} />
                        <div className="absolute top-full right-0 mt-1.5 bg-white border border-gray-200 rounded-2xl shadow-2xl z-50 min-w-[200px] overflow-hidden">
                          <div className="px-3 pt-2.5 pb-1.5">
                            <p className="text-gray-600 text-[10px] font-semibold uppercase tracking-wider">Switch Team</p>
                          </div>
                          {allUserTeams.map(t => {
                            const isActive = viewedMyTeam?.id === t.id;
                            return (
                              <button
                                key={t.id}
                                onClick={() => { switchActiveTeam(t); setShowTeamSwitcher(false); }}
                                className={`w-full text-left px-3 py-2 text-xs flex items-center gap-2.5 transition-all ${isActive ? 'bg-brand-50 text-brand-700' : 'text-slate-600 hover:bg-gray-100 hover:text-slate-900'}`}
                              >
                                <div className="flex-1 min-w-0">
                                  <div className="font-semibold truncate">{t.team_name}</div>
                                  <div className="text-gray-600 text-[10px] truncate">{t.compName}</div>
                                </div>
                                {isActive && <span className="w-1.5 h-1.5 rounded-full bg-brand-500 flex-shrink-0" />}
                              </button>
                            );
                          })}
                          <div className="border-t border-gray-200 px-3 py-2">
                            <button onClick={() => { handleOpenProfile(); setShowTeamSwitcher(false); }} className="text-gray-500 hover:text-brand-700 text-[10px] transition-colors">Edit profile</button>
                          </div>
                        </div>
                      </>
                    )}
                  </div>
                  <button
                    onClick={() => setShowAccountSheet(true)}
                    aria-label="Your account"
                    title="Your account"
                    className="w-9 h-9 rounded-full bg-gold-500 hover:bg-gold-400 flex items-center justify-center text-brand-950 text-sm font-black flex-shrink-0 transition-colors"
                  >
                    {currentUser?.firstName?.[0]?.toUpperCase() || '?'}
                  </button>
                </>
              ) : (
                <>
                  <button onClick={() => setShowLoginModal(true)} className="text-white/80 hover:text-white px-4 py-2 rounded-full text-sm font-semibold transition-colors">Log in</button>
                  <button onClick={() => { setSignupMode('create'); setShowSignupModal(true); }} className="bg-gold-500 hover:bg-gold-400 text-brand-950 px-4 py-2 rounded-full text-sm font-bold transition-colors">Sign up</button>
                </>
              )}
            </div>

            {/* Mobile: avatar opens the account sheet when logged in */}
            {isLoggedIn && (
              <button
                onClick={() => setShowAccountSheet(true)}
                className="md:hidden w-9 h-9 rounded-full bg-gold-500 text-brand-950 text-sm font-black flex items-center justify-center"
                aria-label="Account and teams"
              >
                {currentUser?.firstName?.[0]?.toUpperCase() || '?'}
              </button>
            )}

            {/* Mobile Hamburger (visitors) */}
            {!isLoggedIn && <button
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              className="md:hidden text-gray-400 hover:text-brand-300 p-2 rounded-lg hover:bg-white/5 transition-all duration-200"
              aria-label={mobileMenuOpen ? 'Close menu' : 'Open menu'}
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>}
          </div>

          {/* Mobile Menu */}
          {mobileMenuOpen && !isLoggedIn && (
            <div className="md:hidden border-t border-white/[0.06] bg-brand-950 pb-4">
              {/* Nav Links */}
              <div className="pt-2 space-y-0.5">
                {[
                  ['home',        'Home',        <Home className="w-4 h-4 flex-shrink-0" />],
                  ['competition', 'Rules',       <BookOpen className="w-4 h-4 flex-shrink-0" />],
                  ['leaderboard', 'Leaderboard', <Trophy className="w-4 h-4 flex-shrink-0" />],
                  ['weekly',      'Results',     <BarChart3 className="w-4 h-4 flex-shrink-0" />],
                  ['team',        'My Team',     <Users className="w-4 h-4 flex-shrink-0" />],
                  ['faq',         'FAQ',         <HelpCircle className="w-4 h-4 flex-shrink-0" />],
                ].map(([key, label, icon]) => (
                  <button
                    key={key}
                    onClick={() => { navigateTo(key); setMobileMenuOpen(false); }}
                    className={`relative flex w-full items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-all duration-200 cursor-pointer ${
                      activeNav === key ? 'text-gold-400 bg-white/5' : 'text-gray-400 hover:text-white hover:bg-white/5'
                    }`}
                  >
                    <span className={`transition-colors ${activeNav === key ? 'text-gold-400' : 'text-gray-600'}`}>{icon}</span>
                    {label}
                    {key === 'team' && pendingMembers.length > 0 && viewedRole === 'captain' && (
                      <span className="ml-auto w-5 h-5 bg-brand-500 rounded-full text-white text-xs flex items-center justify-center font-bold">{pendingMembers.length}</span>
                    )}
                  </button>
                ))}
              </div>

              {/* Mobile User / Auth */}
              <div className="mt-3 pt-3 border-t border-white/[0.06] space-y-2">
                {isLoggedIn ? (
                  <>
                    <div onClick={() => { handleOpenProfile(); setMobileMenuOpen(false); }} className="flex items-center gap-3 px-3 py-2 mx-0 rounded-lg cursor-pointer hover:bg-white/[0.04] transition-all duration-200">
                      <div className="w-9 h-9 rounded-full bg-gradient-to-br from-brand-500 to-brand-700 flex items-center justify-center text-white text-sm font-black flex-shrink-0">
                        {currentUser?.firstName?.[0]?.toUpperCase() || '?'}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-brand-300 text-sm font-bold leading-tight flex items-center gap-1 truncate">
                          {myTeamName || currentUser?.teamName}
                          {viewedRole === 'captain' && <Crown className="w-3 h-3 flex-shrink-0" />}
                        </p>
                        <p className="text-gray-500 text-xs leading-tight flex items-center gap-1">
                          {currentUser?.firstName} · <PermissionBadge role={viewedRole} /> · <span className="text-brand-300/60">Edit profile</span>
                        </p>
                      </div>
                    </div>
                    {/* Mobile team switcher — shown when user belongs to multiple teams */}
                    {allUserTeams.length > 1 && (
                      <div className="px-3 pb-1">
                        <p className="text-gray-600 text-[10px] font-semibold uppercase tracking-wider mb-1.5">Switch Team</p>
                        <div className="flex flex-wrap gap-1.5">
                          {allUserTeams.map(t => {
                            const isActive = viewedMyTeam?.id === t.id;
                            return (
                              <button
                                key={t.id}
                                onClick={() => { switchActiveTeam(t); setMobileMenuOpen(false); }}
                                className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-all ${isActive ? 'bg-brand-500/20 text-brand-300 border-brand-500/40' : 'text-gray-400 border-white/10 hover:border-white/20 hover:text-gray-200'}`}
                              >
                                {t.team_name}
                                {isActive && <span className="ml-1 opacity-60">·</span>}
                                <span className="ml-1 text-[10px] opacity-50">{t.compName}</span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}
                    {viewedRole === 'captain' && (
                    <button onClick={() => { setCreateTeamForm({ teamName: currentUser?.teamName || '', competitionCode: '', buyInMode: 'split' }); setCreateTeamError(null); setPrivateCompLookup(null); setPrivateCompLookupError(null); setShowCreateTeamModal(true); setMobileMenuOpen(false); }} className="w-full bg-brand-500/10 border border-brand-200 text-brand-300 px-4 py-2.5 rounded-lg text-sm font-semibold transition-all">+ Enter Another Competition</button>
                    )}
                    <button onClick={() => { handleLogout(); setMobileMenuOpen(false); }} className="w-full flex items-center justify-center gap-2 bg-red-500/10 border border-red-500/25 text-red-400 px-4 py-2.5 rounded-lg text-sm font-semibold transition-all"><LogOut className="w-4 h-4" />Logout</button>
                  </>
                ) : (
                  <>
                    <button onClick={() => { window.dispatchEvent(new Event('pc:open-support')); setMobileMenuOpen(false); }} className="w-full text-left px-3 py-2.5 rounded-lg text-sm font-medium text-gray-300 hover:text-white hover:bg-white/5">Help chat</button>
                    <button onClick={() => { setShowLoginModal(true); setMobileMenuOpen(false); }} className="w-full border border-white/10 text-gray-300 hover:text-white hover:border-white/20 px-4 py-2.5 rounded-lg text-sm font-medium transition-all">Login</button>
                    <button onClick={() => { setSignupMode('create'); setShowSignupModal(true); setMobileMenuOpen(false); }} className="w-full bg-gold-500 hover:bg-gold-400 text-brand-950 px-4 py-2.5 rounded-lg text-sm font-bold shadow-lg shadow-gold-500/20">Sign Up</button>
                  </>
                )}
              </div>
            </div>
          )}
        </div>
      </nav>

      {/* ── CAPTAIN JOIN REQUEST BANNER (non-blocking) ───────────────────── */}
      {showJoinRequestNotif && joinRequestNotifs.length > 0 && activeNav !== 'team' && (
        <div className="px-3 sm:px-6 pt-3">
          <div role="status" className="max-w-5xl mx-auto bg-amber-50 border border-amber-200 text-amber-900 rounded-xl px-4 py-2.5 flex items-center gap-3">
            <Users className="w-4 h-4 flex-shrink-0" />
            <p className="flex-1 min-w-0 text-sm truncate">
              {joinRequestNotifs.length === 1
                ? <><strong>{joinRequestNotifs[0].name || 'Someone'}</strong> wants to join your team</>
                : <><strong>{joinRequestNotifs.length} people</strong> want to join your team</>}
            </p>
            <button
              onClick={() => { setShowJoinRequestNotif(false); navigateTo('team'); }}
              className="text-sm font-bold whitespace-nowrap hover:underline"
            >Review</button>
            <button onClick={() => setShowJoinRequestNotif(false)} aria-label="Dismiss" className="p-1 -mr-1 opacity-70 hover:opacity-100">
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}


      {/* ── HOME ──────────────────────────────────────────────────────────── */}
      {activeNav === 'home' && (
        <HomeView
          setCreateTeamForm={setCreateTeamForm}
          setCreateTeamError={setCreateTeamError}
          setJoinTeamCode={setJoinTeamCode}
          setJoinTeamError={setJoinTeamError}
          setJoinTeamSuccess={setJoinTeamSuccess}
          setTeamModalTab={setTeamModalTab}
          setPrivateCompLookup={setPrivateCompLookup}
          setPrivateCompLookupError={setPrivateCompLookupError}
          setShowCreateTeamModal={setShowCreateTeamModal}
          setRequestCompStep={setRequestCompStep}
          setRequestCompForm={setRequestCompForm}
          setRequestCompSuccess={setRequestCompSuccess}
          setRequestCompError={setRequestCompError}
          setShowRequestCompModal={setShowRequestCompModal}
        />
      )}

      {/* ── COMPETITION / HOW TO PLAY ─────────────────────────────────────── */}
      {(activeNav === 'competition' || activeNav === 'howto') && (
        <CompetitionView navHistory={navHistory} goBack={goBack} setSignupMode={setSignupMode} setShowSignupModal={setShowSignupModal} />
      )}

      {/* ── LEADERBOARD ───────────────────────────────────────────────────── */}
      {activeNav === 'leaderboard' && (
        <ErrorBoundary variant="section" label="Leaderboard">
          <LeaderboardView />
        </ErrorBoundary>
      )}

      {/* ── WEEKLY SUMMARY ────────────────────────────────────────────────── */}
      {activeNav === 'weekly' && (
        <ErrorBoundary variant="section" label="Results">
          <WeeklySummaryView />
        </ErrorBoundary>
      )}

      {/* ── MY TEAM ───────────────────────────────────────────────────────── */}
      {activeNav === 'team' && (
        <ErrorBoundary variant="section" label="My Team">
          <MyTeamView
            teamFinalised={teamFinalised}
            depositPerMember={depositPerMember}
            bettingOrder={bettingOrder}
            pendingMembers={pendingMembers}
            setShowInviteModal={setShowInviteModal}
            setShowOrderModal={setShowOrderModal}
            setShowFinaliseModal={setShowFinaliseModal}
          />
        </ErrorBoundary>
      )}

      {/* ── FAQ ───────────────────────────────────────────────────────────────── */}
      {activeNav === 'faq' && (
        <FaqView navHistory={navHistory} goBack={goBack} navigateTo={navigateTo} />
      )}

      {/* ══════════════════════════════════════════════════════════════════
          ADMIN PANEL
      ══════════════════════════════════════════════════════════════════ */}
      {showAdminPanel && isAdminLoggedIn && <ErrorBoundary variant="section" label="Admin Panel">{(() => {
        // ── Admin sub-components (inline) ──────────────────────────────
        const AdminCard = ({ title, value, sub, icon, color = 'text-brand-700' }) => (
          <div className="rounded-xl p-5 flex items-start gap-4 hover:scale-[1.01] transition-transform" style={{backgroundColor:"#FFFFFF",border:"1px solid #E5E7EB"}}>
            <div className={`${color} flex-shrink-0 mt-0.5`}>{icon}</div>
            <div className="min-w-0 flex-1">
              <p className="text-slate-600 text-xs font-bold uppercase tracking-widest mb-1">{title}</p>
              <p className={`text-3xl font-black ${color} leading-none mb-1`}>{value}</p>
              {sub && <p className="text-slate-500 text-xs leading-relaxed">{sub}</p>}
            </div>
          </div>
        );

        const StatusPill = ({ s }) => {
          const m = { verified:'bg-green-500/20 text-green-700 border-green-500/40', pending:'bg-brand-500/20 text-brand-700 border-brand-500/40', suspended:'bg-red-500/20 text-red-700 border-red-500/40', rejected:'bg-red-500/20 text-red-700 border-red-500/40', active:'bg-green-500/20 text-green-700 border-green-500/40', won:'bg-green-500/20 text-green-700 border-green-500/40', lost:'bg-red-500/20 text-red-700 border-red-500/40' };
          return <span className={`border text-xs font-bold px-2 py-0.5 rounded-full capitalize whitespace-nowrap ${m[s] || 'bg-gray-500/20 text-slate-600 border-gray-500/40'}`}>{s}</span>;
        };

        const tabs = [
          { id:'dashboard',    label:'Dashboard',    icon:<LayoutDashboard className="w-4 h-4" />, roles:['owner','campaign','pub_admin'] },
          { id:'teams',        label:'Teams',        icon:<Trophy className="w-4 h-4" />,          roles:['owner','campaign','pub_admin'] },
          { id:'users',        label:'Users & KYC',  icon:<UserCheck className="w-4 h-4" />,       roles:['owner','campaign'] },
          { id:'bets',         label:'Bets',         icon:<FileText className="w-4 h-4" />,        roles:['owner','campaign'] },
          { id:'competitions', label:'Competitions', icon:<Building2 className="w-4 h-4" />,       roles:['owner','pub_admin'] },
          { id:'security',     label:'Security',     icon:<Shield className="w-4 h-4" />,          roles:['owner'] },
          { id:'audit',        label:'Audit Log',    icon:<Activity className="w-4 h-4" />,        roles:['owner','campaign'] },
        ].filter(t => t.roles.includes(adminUser.role));

        const filteredTeams = adminTeams.filter(t => adminSearch === '' || t.name.toLowerCase().includes(adminSearch.toLowerCase()) || t.captain.toLowerCase().includes(adminSearch.toLowerCase()));
        const filteredUsers = adminUsers.filter(u => adminSearch === '' || u.name.toLowerCase().includes(adminSearch.toLowerCase()) || u.phone.includes(adminSearch));
        const betNeedsReview = (b) => b.flagged || !b.valid || (b.aiConfidence != null && b.aiConfidence < 70) || (b.legs || []).some(l => l.needsReview);
        const betIsSettled = (b) => ['won', 'lost', 'void', 'rejected'].includes(b.status);
        const searchedBets = adminBets.filter(b => adminSearch === '' || (b.team || '').toLowerCase().includes(adminSearch.toLowerCase()) || String(b.id).toLowerCase().includes(adminSearch.toLowerCase()));
        const betFilters = [
          ['review', 'Needs review', searchedBets.filter(betNeedsReview)],
          ['pending', 'Pending', searchedBets.filter(b => !betIsSettled(b))],
          ['settled', 'Settled', searchedBets.filter(betIsSettled)],
          ['all', 'All', searchedBets],
        ];
        const filteredBets = (betFilters.find(f => f[0] === adminBetFilter) || betFilters[3])[2];

        return (
          <section className="text-slate-900" style={{position:"fixed",inset:0,zIndex:60,backgroundColor:"#F4F6F4",overflowY:"auto",WebkitFontSmoothing:"antialiased",MozOsxFontSmoothing:"grayscale"}}>
            {/* Admin top bar */}
            <div style={{backgroundColor:"#FFFFFF",borderBottom:"1px solid #E5E7EB",position:"sticky",top:0,zIndex:10}} className="px-4 sm:px-6 py-3 flex items-center justify-between gap-2">
              <div className="flex items-center gap-4">
                <div className="flex items-center gap-2.5">
                  <span className="w-7 h-7 rounded-lg bg-brand-900 flex items-center justify-center"><Shield className="w-4 h-4 text-gold-400" /></span>
                  <span className="font-display font-bold text-brand-900 text-lg tracking-wide">ADMIN</span>
                  <span style={{backgroundColor:"#FBF6E6",border:"1px solid #E9B22D",color:"#7A5A06",fontSize:"11px",padding:"2px 10px",borderRadius:"999px",fontWeight:700,textTransform:"capitalize"}}>{adminUser.role}</span>
                </div>
                <div className="hidden sm:flex items-center gap-2 text-slate-500 text-sm">
                  <span>·</span>
                  <span>{adminUser.name}</span>
                </div>
                <button
                  onClick={() => setShowAdminPanel(false)}
                  style={{backgroundColor:"#FFFFFF",border:"1px solid #D1D5DB",color:"#334155",padding:"4px 12px",borderRadius:"8px",fontSize:"12px",fontWeight:600,cursor:"pointer",display:"flex",alignItems:"center",gap:"6px",whiteSpace:"nowrap"}}
                  title="Return to user view (stay logged in as admin)"
                >
                  ← Site
                </button>
              </div>
              <div className="flex items-center gap-3">
                <div className="relative" data-notif-panel>
                  <button onClick={() => setShowNotifPanel(p => !p)} className="relative p-2 text-slate-600 hover:text-slate-900 rounded-lg hover:bg-gray-50 transition-colors">
                    <Bell className="w-4 h-4" />
                    {unreadNotifs > 0 && <span className="absolute top-1.5 right-1.5 w-2 h-2 bg-red-500 rounded-full animate-pulse"/>}
                  </button>
                  {showNotifPanel && (
                    <div style={{position:'absolute',top:'calc(100% + 8px)',right:0,width:'340px',backgroundColor:'#FFFFFF',border:'1px solid #E5E7EB',borderRadius:'12px',boxShadow:'0 20px 50px rgba(15,31,23,0.18)',zIndex:100,maxHeight:'480px',display:'flex',flexDirection:'column'}}>
                      <div style={{padding:'12px 16px',borderBottom:'1px solid #E5E7EB',display:'flex',alignItems:'center',justifyContent:'space-between',flexShrink:0}}>
                        <span style={{fontWeight:700,fontSize:'13px',color:'#0f172a'}}>Notifications {unreadNotifs > 0 && <span style={{backgroundColor:'#ef4444',color:'white',borderRadius:'999px',padding:'1px 7px',fontSize:'11px',marginLeft:'6px'}}>{unreadNotifs}</span>}</span>
                        {unreadNotifs > 0 && (
                          <button onClick={() => { markAllNotifsRead(); }} style={{fontSize:'11px',color:'#1F4F38',background:'none',border:'none',cursor:'pointer',padding:0}}>Mark all read</button>
                        )}
                      </div>
                      <div style={{overflowY:'auto',flex:1}}>
                        {adminNotifs.length === 0 && (
                          <div style={{padding:'32px 16px',textAlign:'center',color:'#4b5563',fontSize:'13px'}}>No notifications yet</div>
                        )}
                        {adminNotifs.map(n => (
                          <div
                            key={n.id}
                            onClick={() => {
                              markNotifRead(n.id);
                              setShowNotifPanel(false);
                              if (n.notifType === 'new_team') setAdminTab('teams');
                              else if (n.notifType === 'competition_request') setAdminTab('competitions');
                            }}
                            style={{
                              padding:'12px 16px',
                              borderBottom:'1px solid rgba(255,255,255,0.05)',
                              cursor:'pointer',
                              backgroundColor: n.read ? 'transparent' : 'rgba(255,255,255,0.03)',
                              transition:'background 0.15s',
                            }}
                            onMouseEnter={e => e.currentTarget.style.backgroundColor='rgba(255,255,255,0.06)'}
                            onMouseLeave={e => e.currentTarget.style.backgroundColor= n.read ? 'transparent' : 'rgba(255,255,255,0.03)'}
                          >
                            <div style={{display:'flex',alignItems:'flex-start',gap:'10px'}}>
                              <span style={{flexShrink:0,marginTop:'1px',display:'flex',alignItems:'center'}}>{n.notifType === 'new_team' ? <Trophy style={{width:15,height:15,color:'#f59e0b'}} /> : n.notifType === 'competition_request' ? <Building2 style={{width:15,height:15,color:'#1F4F38'}} /> : <Bell style={{width:15,height:15,color:'#9ca3af'}} />}</span>
                              <div style={{flex:1,minWidth:0}}>
                                <p style={{fontSize:'12px',fontWeight:n.read ? 500 : 700,color: n.read ? '#9ca3af' : '#0f172a',marginBottom:'2px',lineHeight:'1.4'}}>{n.msg}</p>
                                {n.detail && <p style={{fontSize:'11px',color:'#6b7280',lineHeight:'1.4',overflow:'hidden',display:'-webkit-box',WebkitLineClamp:2,WebkitBoxOrient:'vertical'}}>{n.detail}</p>}
                                <p style={{fontSize:'10px',color:'#4b5563',marginTop:'4px'}}>{n.time}</p>
                              </div>
                              {!n.read && <span style={{width:'7px',height:'7px',borderRadius:'50%',backgroundColor:'#3b82f6',flexShrink:0,marginTop:'5px'}}/>}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
                <div className="hidden sm:block text-slate-700 text-xs">{new Date().toLocaleDateString('en-AU', {weekday:'short', day:'numeric', month:'short'})}</div>
                {adminLoading && <span className="text-xs text-brand-700 animate-pulse">Loading...</span>}
                {adminLoadError && <span className="text-xs text-red-700 max-w-xs truncate" title={adminLoadError}>⚠ {adminLoadError}</span>}
                <button onClick={() => refreshAdminData(adminToken)} className="text-slate-500 hover:text-slate-800 p-1.5 rounded-lg hover:bg-gray-50" title="Refresh data">
                  <RefreshCw className={`w-3.5 h-3.5 ${adminLoading ? 'animate-spin' : ''}`} />
                </button>
                <button onClick={handleAdminLogout} style={{backgroundColor:"#FFFFFF",border:"1px solid #D1D5DB",color:"#B42318",padding:"6px 14px",borderRadius:"8px",fontSize:"13px",fontWeight:600,cursor:"pointer"}}>Logout</button>
              </div>
            </div>

            <div className="flex">
              {/* Sidebar */}
              <aside style={{backgroundColor:"#FFFFFF",borderRight:"1px solid #E5E7EB",paddingTop:"20px",width:"220px",flexShrink:0,position:"sticky",top:"52px",alignSelf:"flex-start",height:"calc(100vh - 52px)",overflowY:"auto"}} className="hidden md:flex flex-col">
                <div className="px-3 mb-3">
                  <p className="text-slate-500 text-xs font-bold uppercase tracking-widest px-1 mb-2">Navigation</p>
                </div>
                <nav className="space-y-0.5 px-2">
                  {tabs.map(t => (
                    <button key={t.id} onClick={() => setAdminTab(t.id)} style={adminTab === t.id ? {backgroundColor:"#DCEDE2",border:"1px solid transparent",color:"#123424",fontWeight:700} : {border:"1px solid transparent",color:"#475569"}} className={`w-full text-left px-3 py-2.5 rounded-lg text-sm flex items-center gap-3 transition-all hover:bg-gray-50 hover:text-slate-900`}>
                      <span className="text-base w-5 text-center flex-shrink-0">{t.icon}</span>
                      <span>{t.label}</span>
                      {adminTab === t.id && <span className="ml-auto w-1.5 h-1.5 rounded-full bg-gold-500 flex-shrink-0"/>}
                    </button>
                  ))}
                </nav>
                {/* Notif list */}
                {adminNotifs.filter(n => !n.read).length > 0 && (
                  <div className="mt-6 px-2">
                    <p className="text-slate-500 text-xs uppercase tracking-wider px-2 mb-2">Alerts</p>
                    <div className="space-y-1">
                      {adminNotifs.filter(n => !n.read).slice(0, 3).map(n => (
                        <div key={n.id} onClick={() => markNotifRead(n.id)} className={`px-2 py-2 rounded-lg cursor-pointer text-xs border ${n.type === 'warning' ? 'border-brand-500/20 bg-brand-500/5 text-brand-700' : n.type === 'error' ? 'border-red-500/20 bg-red-500/5 text-red-700' : n.type === 'success' ? 'border-green-500/20 bg-green-500/5 text-green-700' : 'border-brand-500/20 bg-brand-500/5 text-brand-700'}`}>
                          <p className="font-semibold leading-tight">{n.msg}</p>
                          <p className="text-slate-500 mt-0.5">{n.time}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </aside>

              {/* Main content */}
              <main style={{flex:1,minWidth:0,overflowX:"hidden"}} className="p-6 lg:p-8 max-w-5xl">

                {/* Mobile tab bar */}
                <div style={{WebkitOverflowScrolling:"touch",scrollbarWidth:"none"}} className="md:hidden flex gap-1 overflow-x-auto pb-2 mb-4">
                  {tabs.map(t => (
                    <button key={t.id} onClick={() => setAdminTab(t.id)} className={`flex-shrink-0 px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1 ${adminTab === t.id ? 'bg-brand-100 text-brand-900 border border-brand-200' : 'bg-white text-slate-600 border border-gray-200'}`}>
                      {t.icon} {t.label}
                    </button>
                  ))}
                </div>

                {/* Global search */}
                <div className="relative mb-5">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" />
                  <input value={adminSearch} onChange={e => setAdminSearch(e.target.value)} placeholder="Search teams, users, bets…" className="w-full bg-white border border-gray-300 rounded-lg pl-9 pr-4 py-2.5 text-sm text-slate-900 placeholder-slate-400 focus:outline-none focus:border-red-500/40" />
                  {adminSearch && <button onClick={() => setAdminSearch('')} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-900"><X className="w-4 h-4"/></button>}
                </div>

                {/* ── DASHBOARD ───────────────────────────────────────────── */}
                {adminTab === 'dashboard' && (
                  <div className="space-y-6">
                    <div className="flex items-center justify-between">
                      <div>
                        <h2 className="text-2xl font-black mb-1">Dashboard</h2>
                        <p className="text-slate-500 text-sm">Overview · {(() => { const ac = adminComps.find(c => c.status === 'active') || adminComps[0]; if (!ac?.start_date) return ''; const label = seasonLabel(ac); return label ? `${label} · ` : ''; })()}{new Date().toLocaleDateString('en-AU', { weekday:'long', day:'numeric', month:'long' })}</p>
                      </div>
                      <div className="flex items-center gap-2 text-xs text-slate-500 bg-white border border-gray-300 px-3 py-2 rounded-lg">
                        <span className="w-2 h-2 rounded-full bg-green-400 animate-pulse inline-block"/>
                        Live
                      </div>
                    </div>

                    <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                      <AdminCard title="Total Teams"    value={adminTeams.length}  sub={`${adminTeams.filter(t=>t.status==='verified').length} verified · ${adminTeams.filter(t=>t.status==='pending').length} pending`}  icon={<Users className="w-7 h-7"/>}      color="text-brand-700" />
                      <AdminCard title="Total Users"    value={adminUsers.length}  sub={`${adminUsers.filter(u=>u.kyc==='pending').length} KYC pending · ${adminUsers.filter(u=>u.kyc==='verified').length} verified`}    icon={<UserCheck className="w-7 h-7"/>}  color="text-brand-700"  />
                      <AdminCard title="Bets This Week" value={adminBets.length}   sub={`${adminBets.filter(b=>b.flagged).length} flagged · ${adminBets.filter(b=>b.status==='won'||b.overall_status==='won').length} won`} icon={<FileText className="w-7 h-7"/>}   color="text-green-700" />
                      <AdminCard title="Competitions"   value={adminComps.length}  sub={`${adminComps.filter(c=>c.status==='active').length} active · ${adminComps.filter(c=>c.status==='pending').length} pending`}       icon={<Trophy className="w-7 h-7"/>}     color="text-brand-700"/>
                    </div>

                    <StillToBetCard
                      board={betBoard}
                      loading={betBoardState.loading}
                      error={betBoardState.error}
                      onRefresh={() => refreshBetBoard(adminToken)}
                      canRemind={canAdmin('bets')}
                      onRemind={sendBetReminders}
                      reminding={reminding}
                    />

                    {/* Pending notifications panel on dashboard */}
                    {adminNotifs.filter(n => !n.read).length > 0 && (
                      <div className="bg-white border border-brand-500/20 rounded-xl p-5">
                        <div className="flex items-center justify-between mb-3">
                          <h3 className="font-bold text-brand-700 flex items-center gap-2"><Bell className="w-4 h-4"/>Unread Notifications <span className="bg-brand-500 text-white text-xs font-bold px-1.5 py-0.5 rounded-full">{adminNotifs.filter(n => !n.read).length}</span></h3>
                          <button onClick={markAllNotifsRead} className="text-xs text-brand-700 hover:text-brand-800">Mark all read</button>
                        </div>
                        <div className="space-y-2">
                          {adminNotifs.filter(n => !n.read).slice(0, 5).map(n => (
                            <div
                              key={n.id}
                              onClick={() => { markNotifRead(n.id); if (n.notifType === 'new_team') setAdminTab('teams'); else if (n.notifType === 'competition_request') setAdminTab('competitions'); }}
                              className="flex items-start gap-3 bg-gray-50 rounded-lg px-3 py-2.5 cursor-pointer hover:bg-gray-100 transition-colors"
                            >
                              <span className="flex-shrink-0 flex items-center">{n.notifType === 'new_team' ? <Trophy className="w-4 h-4 text-brand-700" /> : n.notifType === 'competition_request' ? <Building2 className="w-4 h-4 text-brand-700" /> : <Bell className="w-4 h-4 text-slate-600" />}</span>
                              <div className="flex-1 min-w-0">
                                <p className="text-sm font-semibold text-slate-900">{n.msg}</p>
                                {n.detail && <p className="text-xs text-slate-500 mt-0.5 truncate">{n.detail}</p>}
                                <p className="text-xs text-slate-500 mt-1">{n.time}</p>
                              </div>
                              <span className="text-xs text-brand-700 flex-shrink-0 mt-0.5">{n.notifType === 'new_team' ? 'View →' : 'Review →'}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Flagged + KYC side by side on desktop */}
                    <div className="grid lg:grid-cols-2 gap-4">
                    {/* Flagged items */}
                    {(adminBets.some(b=>b.flagged) || adminTeams.some(t=>t.flagged) || adminUsers.some(u=>u.flagged)) && (
                      <div className="bg-red-50 border border-red-500/30 rounded-xl p-5">
                        <h3 className="font-bold text-red-700 mb-3 flex items-center gap-2"><AlertCircle className="w-4 h-4"/>Flagged Items Requiring Attention</h3>
                        <div className="space-y-2">
                          {adminBets.filter(b=>b.flagged).map(b => (
                            <div key={b.id} className="flex items-center justify-between bg-gray-50 rounded-lg px-3 py-2">
                              <div>
                                <p className="text-sm font-semibold text-red-700">Bet {b.id} — {b.team}</p>
                                <p className="text-xs text-slate-500">Stake: {b.stake} · AI confidence: {b.aiConfidence != null ? `${b.aiConfidence}%` : 'N/A'} · {b.valid ? '' : '⚠ Invalid submission'}</p>
                              </div>
                              <div className="flex gap-2">
                                <button onClick={() => confirmBetResult(b.id,'won')}  className="bg-green-500/20 border border-green-500/40 text-green-700 px-2 py-1 rounded text-xs font-semibold">Won</button>
                                <button onClick={() => confirmBetResult(b.id,'lost')} className="bg-red-500/20 border border-red-500/40 text-red-700 px-2 py-1 rounded text-xs font-semibold">Lost</button>
                                <button onClick={() => rejectBet(b.id,'Invalid stake')} className="bg-gray-500/20 border border-gray-500/40 text-slate-600 px-2 py-1 rounded text-xs font-semibold">Reject</button>
                              </div>
                            </div>
                          ))}
                          {adminUsers.filter(u=>u.flagged).map(u => (
                            <div key={u.phone} className="flex items-center justify-between bg-gray-50 rounded-lg px-3 py-2">
                              <div>
                                <p className="text-sm font-semibold text-red-700">{u.name}</p>
                                <p className="text-xs text-slate-500">KYC: {u.kyc} · {u.phone}</p>
                              </div>
                              <div className="flex gap-2">
                                <button onClick={() => setKycStatus(u.phone,'verified')} className="bg-green-500/20 border border-green-500/40 text-green-700 px-2 py-1 rounded text-xs">Verify</button>
                                <button onClick={() => setKycStatus(u.phone,'rejected')} className="bg-red-500/20 border border-red-500/40 text-red-700 px-2 py-1 rounded text-xs">Reject</button>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* KYC pending */}
                    {adminUsers.some(u => u.kyc === 'pending') && (
                      <div className="bg-white border border-brand-500/20 rounded-xl p-5">
                        <h3 className="font-bold text-brand-700 mb-3 flex items-center gap-2"><Clock className="w-4 h-4"/>KYC Pending Review</h3>
                        <div className="space-y-2">
                          {adminUsers.filter(u => u.kyc === 'pending').map(u => (
                            <div key={u.phone} className="flex items-center justify-between bg-gray-50 rounded-lg px-3 py-2.5">
                              <div>
                                <p className="text-sm font-semibold">{u.name}</p>
                                <p className="text-xs text-slate-500">{u.phone} · {u.team} {u.dob ? ` · DOB: ${u.dob}` : ''}</p>
                              </div>
                              <div className="flex gap-2">
                                <button onClick={() => setKycStatus(u.phone,'verified')} className="bg-green-500/20 border border-green-500/40 text-green-700 px-2.5 py-1 rounded-lg text-xs font-semibold">✓ Verify</button>
                                <button onClick={() => setKycStatus(u.phone,'rejected')} className="bg-red-500/20 border border-red-500/40 text-red-700 px-2.5 py-1 rounded-lg text-xs font-semibold">✗ Reject</button>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                    </div>{/* end two-col grid */}

                    {/* Recent activity */}
                    <div className="rounded-xl p-5" style={{backgroundColor:"#FFFFFF",border:"1px solid #E5E7EB"}}>
                      <div className="flex items-center justify-between mb-4">
                        <h3 className="font-bold text-slate-900 flex items-center gap-2"><Activity className="w-4 h-4 text-brand-700"/>Recent Activity</h3>
                        <button onClick={() => setAdminTab('audit')} className="text-xs text-brand-700 hover:text-brand-800">View all →</button>
                      </div>
                      <div className="space-y-0">
                        {adminAuditLog.slice(0, 8).map((e, i) => (
                          <div key={i} className="flex items-start gap-3 py-2.5 border-b border-gray-300 last:border-0">
                            <div className="w-7 h-7 rounded-lg bg-brand-500/10 border border-brand-500/20 flex items-center justify-center flex-shrink-0 mt-0.5">
                              <div className="w-2 h-2 rounded-full bg-brand-500"/>
                            </div>
                            <div className="flex-1 min-w-0">
                              <p className="text-sm text-slate-900 font-medium"><span className="text-brand-700">{e.action}</span>{e.target ? ` — ${e.target}` : ''}</p>
                              {e.detail && <p className="text-xs text-slate-500 mt-0.5 truncate">{e.detail}</p>}
                            </div>
                            <div className="text-right flex-shrink-0 ml-2">
                              <p className="text-xs text-slate-500 whitespace-nowrap">{e.ts}</p>
                              <span className="text-xs text-slate-700 capitalize bg-white px-1.5 py-0.5 rounded mt-0.5 inline-block">{e.adminRole}</span>
                            </div>
                          </div>
                        ))}
                        {adminAuditLog.length === 0 && <p className="text-slate-500 text-sm text-center py-4">No activity yet</p>}
                      </div>
                    </div>
                  </div>
                )}

                {/* ── TEAMS ───────────────────────────────────────────────── */}
                {adminTab === 'teams' && (
                  <div className="space-y-4">
                    <div className="flex items-center justify-between">
                      <div>
                        <h2 className="text-xl font-black">Teams</h2>
                        <p className="text-slate-500 text-sm">{adminTeams.length} registered · {adminTeams.filter(t=>t.status==='pending').length} pending</p>
                      </div>
                      <button onClick={() => refreshAdminData(adminToken)} className="bg-white border border-gray-300 text-slate-600 hover:text-slate-900 px-3 py-1.5 rounded-lg text-xs flex items-center gap-1.5">
                        <RefreshCw className="w-3 h-3" /> Refresh
                      </button>
                    </div>
                    <div className="space-y-2">
                      {filteredTeams.length === 0 && (
                        <div className="text-center py-12 text-slate-500">
                          <Trophy className="w-10 h-10 text-slate-700 mb-2 mx-auto" />
                          <p className="font-semibold">No teams registered yet</p>
                          <p className="text-sm mt-1">Teams will appear here after signup.</p>
                        </div>
                      )}
                      {filteredTeams.map(t => {
                        const isExpanded = expandedTeamId === t.id;
                        const pendingCount = (t.memberList || []).filter(m => m.role === 'pending').length;
                        return (
                        <div key={t.id} className={`bg-white border rounded-xl overflow-hidden ${t.flagged ? 'border-red-500/40' : t.status === 'verified' ? 'border-green-500/15' : t.status === 'suspended' ? 'border-red-500/20' : 'border-gray-300'}`}>
                          {/* ── Team header row ── */}
                          <div className="p-4">
                            <div className="flex items-start justify-between gap-3">
                              <div className="flex-1 min-w-0">
                                <div className="flex items-center gap-2 mb-1 flex-wrap">
                                  <p className="font-bold text-sm">{t.name}</p>
                                  <StatusPill s={t.status} />
                                  {t.flagged && <span className="text-red-700 text-xs font-bold">🚩 Flagged</span>}
                                  {pendingCount > 0 && (
                                    <span className="bg-brand-500/20 border border-brand-500/40 text-brand-700 text-xs font-bold px-2 py-0.5 rounded-full">
                                      {pendingCount} pending
                                    </span>
                                  )}
                                </div>
                                <div className="grid grid-cols-2 sm:grid-cols-4 gap-x-4 gap-y-1 text-xs text-slate-500">
                                  <span>Captain: <span className="text-slate-700">{t.captain}</span></span>
                                  <span>Members: <span className="text-slate-700">{t.members}</span></span>
                                  <span>Deposits: <span className={t.depositsPaid === t.members ? 'text-green-700' : 'text-brand-700'}>{t.depositsPaid}/{t.members}</span></span>
                                  <span>Comp: <span className="text-slate-700">{t.compCode || '—'}</span></span>
                                  <span>Created: <span className="text-slate-700">{t.createdAt}</span></span>
                                  <span>Total Bet: <span className="text-green-700 font-semibold">{t.totalBet}</span></span>
                                </div>
                              </div>
                              <div className="flex flex-col gap-1.5 flex-shrink-0">
                                {t.status === 'pending' && canAdmin('bets') && (
                                  <button onClick={() => verifyTeam(t.id)} className="bg-green-500/20 border border-green-500/40 text-green-700 px-2.5 py-1 rounded-lg text-xs font-semibold">✓ Verify</button>
                                )}
                                {t.status !== 'suspended' && canAdmin('bets') && (
                                  <button onClick={() => suspendTeam(t.id)} className="bg-red-500/20 border border-red-500/40 text-red-700 px-2.5 py-1 rounded-lg text-xs font-semibold">Suspend</button>
                                )}
                                {t.status === 'suspended' && canAdmin('bets') && (
                                  <button onClick={() => verifyTeam(t.id)} className="bg-brand-500/20 border border-brand-500/40 text-brand-700 px-2.5 py-1 rounded-lg text-xs font-semibold">Restore</button>
                                )}
                                <button onClick={() => flagTeam(t.id)} className="bg-brand-500/10 border border-brand-500/20 text-brand-700 hover:text-brand-800 px-2.5 py-1 rounded-lg text-xs">🚩</button>
                                {adminUser?.role === 'owner' && (
                                  <button onClick={() => deleteTeam(t.id)} className="bg-red-900/30 border border-red-700/40 text-red-500 hover:text-red-800 hover:bg-red-900/50 px-2.5 py-1 rounded-lg text-xs font-semibold transition-all">🗑 Delete</button>
                                )}
                                <button
                                  onClick={() => setExpandedTeamId(isExpanded ? null : t.id)}
                                  className="bg-white hover:bg-gray-50 border border-gray-300 text-slate-600 hover:text-slate-900 px-2.5 py-1 rounded-lg text-xs font-semibold transition-all"
                                >
                                  {isExpanded ? '▲ Hide' : '▼ Members'}
                                </button>
                              </div>
                            </div>
                          </div>

                          {/* ── Expanded member list ── */}
                          {isExpanded && (
                            <div className="border-t border-gray-300 bg-gray-50">
                              <div className="px-4 py-3 flex items-center justify-between">
                                <span className="text-xs font-bold text-slate-600 uppercase tracking-wider">Team Members ({t.memberList?.length || 0})</span>
                                {pendingCount > 0 && (
                                  <span className="text-xs text-brand-700 font-semibold">{pendingCount} awaiting approval</span>
                                )}
                              </div>
                              {(!t.memberList || t.memberList.length === 0) ? (
                                <p className="px-4 pb-4 text-slate-500 text-sm">No members found.</p>
                              ) : (
                                <div className="divide-y divide-gray-200">
                                  {t.memberList.map((m, mi) => {
                                    const isPending = m.role === 'pending';
                                    const roleBg = m.role === 'captain'
                                      ? 'bg-brand-500/15 text-brand-700 border-brand-200'
                                      : isPending
                                      ? 'bg-brand-500/15 text-brand-700 border-brand-500/30'
                                      : m.role === 'view-only'
                                      ? 'bg-gray-500/15 text-gray-400 border-gray-500/30'
                                      : 'bg-brand-500/15 text-brand-700 border-brand-200';
                                    const kycBg = (m.kyc === 'verified' || m.kyc === 'approved')
                                      ? 'text-green-700'
                                      : m.kyc === 'rejected'
                                      ? 'text-red-700'
                                      : 'text-brand-700';
                                    return (
                                      <div key={mi} className={`flex items-center gap-3 px-4 py-3 ${isPending ? 'bg-brand-500/5' : ''}`}>
                                        {/* Avatar initial */}
                                        <div className="w-8 h-8 rounded-full bg-white border border-gray-300 flex items-center justify-center text-xs font-bold text-slate-700 flex-shrink-0">
                                          {(m.name || '?')[0].toUpperCase()}
                                        </div>
                                        {/* Info */}
                                        <div className="flex-1 min-w-0">
                                          <div className="flex items-center gap-2 flex-wrap">
                                            <span className="text-sm font-semibold text-slate-900 truncate">{m.name || 'Unknown'}</span>
                                            <span className={`text-xs font-bold px-1.5 py-0.5 rounded border ${roleBg}`}>{m.role}</span>
                                          </div>
                                          <div className="flex items-center gap-3 mt-0.5 flex-wrap">
                                            <span className="text-xs text-slate-500">{m.phone || 'No phone'}</span>
                                            <span className={`text-xs font-semibold ${kycBg}`}>KYC: {m.kyc || 'unknown'}</span>
                                            <span className={`text-xs ${m.depositPaid ? 'text-green-700' : 'text-slate-500'}`}>
                                              {m.depositPaid ? '✓ Deposit paid' : '— No deposit'}
                                            </span>
                                            <span className={`text-xs ${m.canBet ? 'text-brand-700' : 'text-slate-500'}`}>
                                              {m.canBet ? '✓ Can bet' : '— No betting'}
                                            </span>
                                          </div>
                                        </div>
                                        {/* Pending approval actions */}
                                        {isPending && canAdmin('bets') && (
                                          <div className="flex gap-2 flex-shrink-0">
                                            <button
                                              onClick={() => adminApproveMember(t.id, m.userId, t.name, m.name)}
                                              className="bg-green-500/20 hover:bg-green-500/35 border border-green-500/40 text-green-700 px-3 py-1.5 rounded-lg text-xs font-bold transition-all"
                                            >
                                              ✓ Approve
                                            </button>
                                            <button
                                              onClick={() => adminDeclineMember(t.id, m.userId, t.name, m.name)}
                                              className="bg-red-500/20 hover:bg-red-500/35 border border-red-500/40 text-red-700 px-3 py-1.5 rounded-lg text-xs font-bold transition-all"
                                            >
                                              ✕ Decline
                                            </button>
                                          </div>
                                        )}
                                        {/* Remove approved non-captain member */}
                                        {!isPending && m.role !== 'captain' && canAdmin('bets') && (
                                          <button
                                            onClick={() => adminDeclineMember(t.id, m.userId, t.name, m.name)}
                                            className="bg-red-500/10 hover:bg-red-500/25 border border-red-500/30 text-red-700 px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex-shrink-0"
                                          >
                                            Remove
                                          </button>
                                        )}
                                      </div>
                                    );
                                  })}
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* ── USERS & KYC ─────────────────────────────────────────── */}
                {adminTab === 'users' && (
                  <div className="space-y-4">
                    <div className="flex items-center justify-between">
                      <div>
                        <h2 className="text-xl font-black">Users & KYC</h2>
                        <p className="text-slate-500 text-sm">{adminUsers.length} users · {adminUsers.filter(u=>u.kyc==='pending').length} awaiting KYC · {adminUsers.filter(u=>!u.active).length} suspended</p>
                      </div>
                      <div className="flex gap-2">
                        <button onClick={() => { downloadCsv(`punting-club-users-${new Date().toISOString().slice(0,10)}.csv`, ['Name','Phone','Email','KYC','Team','DOB','Postcode','Joined'], adminUsers.map(u => [u.name, u.phone, u.email, u.kyc, u.team, u.dob, u.postcode, u.joinedAt])); addAuditEntry(adminUser.role,'Data Export','Users CSV','Downloaded user list'); }} className="bg-white border border-gray-300 text-slate-600 px-3 py-2 rounded-lg text-xs flex items-center gap-1"><Download className="w-3 h-3"/>Export</button>
                      </div>
                    </div>

                    {/* KYC legend */}
                    <div className="flex gap-3 flex-wrap">
                      {[['verified','green'],['pending','amber'],['rejected','red']].map(([s,c]) => (
                        <div key={s} className="flex items-center gap-1.5 text-xs text-slate-500">
                          <div className={`w-2 h-2 rounded-full ${{ green: 'bg-green-400', amber: 'bg-amber-400', red: 'bg-red-400' }[c]}`}/>
                          <span className="capitalize">{s}: {adminUsers.filter(u=>u.kyc===s).length}</span>
                        </div>
                      ))}
                    </div>

                    <div className="space-y-2">
                      {filteredUsers.length === 0 && (
                        <div className="text-center py-12 text-slate-500">
                          <User className="w-10 h-10 text-slate-700 mb-2 mx-auto" />
                          <p className="font-semibold">No users yet</p>
                          <p className="text-sm mt-1">Users will appear here after they sign up.</p>
                        </div>
                      )}
                      {filteredUsers.map(u => (
                        <div key={u.phone} className={`bg-white border rounded-xl p-4 ${u.flagged ? 'border-red-500/40' : !u.active ? 'border-red-500/15 opacity-60' : 'border-gray-300'}`}>
                          <div className="flex items-start justify-between gap-3">
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center gap-2 flex-wrap mb-1.5">
                                <p className="font-bold text-sm">{u.name}</p>
                                <StatusPill s={u.kyc} />
                                <span className="bg-brand-500/10 border border-brand-500/20 text-brand-700 text-xs px-1.5 py-0.5 rounded capitalize">{u.role}</span>
                                {!u.active && <span className="text-red-700 text-xs font-bold">Switched off</span>}
                                {u.flagged && <span className="text-red-700 text-xs">🚩</span>}
                              </div>
                              <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-4 gap-y-0.5 text-xs text-slate-500">
                                <span className="flex items-center gap-1"><Smartphone className="w-3 h-3" /> {u.phone}</span>
                                <span className="flex items-center gap-1"><Trophy className="w-3 h-3" /> {u.team}</span>
                                {u.dob && <span className="flex items-center gap-1"><CalendarRange className="w-3 h-3" /> DOB: {u.dob}</span>}
                                {u.postcode && <span>📍 {u.postcode}</span>}
                                <span>📆 Joined: {u.joinedAt}</span>
                              </div>
                            </div>
                            <div className="flex flex-col gap-1.5 flex-shrink-0">
                              {u.kyc === 'pending' && (
                                <>
                                  <button onClick={() => setKycStatus(u.phone,'verified')} className="bg-green-500/20 border border-green-500/40 text-green-700 px-2.5 py-1 rounded-lg text-xs font-semibold">✓ Verify KYC</button>
                                  <button onClick={() => setKycStatus(u.phone,'rejected')} className="bg-red-500/20 border border-red-500/40 text-red-700 px-2.5 py-1 rounded-lg text-xs font-semibold">✗ Reject</button>
                                </>
                              )}
                              {u.kyc === 'verified' && (
                                <button onClick={() => setKycStatus(u.phone,'pending')} className="bg-brand-500/10 border border-brand-500/20 text-brand-700 px-2.5 py-1 rounded-lg text-xs">Re-review</button>
                              )}
                              <button onClick={() => resetPassword(u.phone)} className="bg-brand-500/10 border border-brand-500/20 text-brand-700 px-2.5 py-1 rounded-lg text-xs">Reset Pwd</button>
                              {adminUser?.role === 'owner' && (
                                <button onClick={() => setUserActive(u.id, !u.active)} className={`px-2.5 py-1 rounded-lg text-xs font-semibold border ${u.active ? 'bg-amber-50 border-amber-300 text-amber-800' : 'bg-green-50 border-green-300 text-green-800'}`}>{u.active ? 'Switch off' : 'Switch on'}</button>
                              )}
                              {adminUser?.role === 'owner' && (
                                <button onClick={() => deleteUser(u.id)} className="bg-red-900/30 border border-red-700/40 text-red-500 hover:text-red-800 hover:bg-red-900/50 px-2.5 py-1 rounded-lg text-xs font-semibold transition-all">🗑 Delete</button>
                              )}
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>

                    {/* GDPR note */}
                    <div className="bg-brand-500/10 border border-brand-500/20 rounded-xl p-4 flex gap-3">
                      <Shield className="w-4 h-4 text-brand-700 flex-shrink-0 mt-0.5" />
                      <div>
                        <p className="text-brand-700 text-xs font-bold mb-1">Handling personal information</p>
                        <p className="text-slate-500 text-xs">Members' phone numbers, dates of birth and postcodes are personal information under the Australian Privacy Act. Only download what you need, don't share exports, and delete exported files when finished. A member can ask to be removed — the owner can delete their account here.</p>
                      </div>
                    </div>
                  </div>
                )}

                {/* ── BETS ────────────────────────────────────────────────── */}
                {adminTab === 'bets' && (
                  <div className="space-y-4">
                    <div className="flex items-start justify-between gap-3 flex-wrap">
                      <div>
                        <h2 className="text-xl font-black">Bet Management</h2>
                        <p className="text-slate-500 text-sm">{adminBets.filter(b=>b.flagged).length} flagged · {adminBets.filter(b=>!b.valid).length} invalid submission</p>
                      </div>
                      {canAdmin('bets') && (
                        <button
                          onClick={triggerResultsCheck}
                          disabled={triggeringResults}
                          className="flex items-center gap-1.5 bg-brand-600 hover:bg-brand-500 disabled:opacity-60 text-white px-3.5 py-2 rounded-lg text-xs font-bold transition-colors"
                          title="Search live sports data and settle all pending bet legs"
                        >
                          {triggeringResults
                            ? <><Loader2 className="w-3.5 h-3.5 animate-spin" /> Updating…</>
                            : <><RefreshCw className="w-3.5 h-3.5" /> Update Scores</>}
                        </button>
                      )}
                    </div>

                    {/* Status filter: open on the bets that need a person */}
                    <div className="flex flex-wrap gap-2" role="tablist" aria-label="Filter bets">
                      {betFilters.map(([key, label, list]) => (
                        <button
                          key={key}
                          role="tab"
                          aria-selected={adminBetFilter === key}
                          onClick={() => setAdminBetFilter(key)}
                          className={`px-3 py-1.5 rounded-full text-xs font-bold border transition-colors ${adminBetFilter === key ? 'bg-white text-gray-900 border-white' : 'text-slate-600 border-gray-300 hover:text-slate-900'}`}
                        >
                          {label} <span className={key === 'review' && list.length ? 'text-red-500' : 'opacity-60'}>{list.length}</span>
                        </button>
                      ))}
                    </div>
                    {filteredBets.length === 0 && (
                      <p className="text-slate-600 text-sm bg-white border border-gray-300 rounded-xl p-4">
                        {adminBetFilter === 'review' ? 'Nothing needs a look right now.' : 'No bets match this filter.'}
                      </p>
                    )}

                    {/* AI confidence legend */}
                    <div className="bg-white border border-gray-300 rounded-xl p-4 flex flex-wrap gap-4 text-xs">
                      <div><span className="text-slate-500">AI Confidence: </span><span className="text-green-700 font-bold">90-100%</span><span className="text-slate-500"> = High</span></div>
                      <div><span className="text-brand-700 font-bold">70-89%</span><span className="text-slate-500"> = Review recommended</span></div>
                      <div><span className="text-red-700 font-bold">&lt;70%</span><span className="text-slate-500"> = Manual review required</span></div>
                    </div>

                    <div className="space-y-3">
                      {filteredBets.map(b => (
                        <div key={b.id} className={`bg-white border rounded-xl overflow-hidden ${b.flagged ? 'border-red-500/40' : !b.valid ? 'border-brand-200' : 'border-gray-300'}`}>
                          <div className="px-4 py-3 flex items-start justify-between gap-3">
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center gap-2 flex-wrap mb-1.5">
                                <span className="text-slate-500 text-xs font-mono" title={b.id}>#{String(b.id).slice(-6)}</span>
                                <p className="font-bold text-sm">{b.team}</p>
                                <StatusPill s={b.status} />
                                {b.flagged && <span className="text-red-700 text-xs font-bold">🚩 Flagged</span>}
                                {!b.valid && <span className="text-brand-700 text-xs font-bold">⚠ Invalid</span>}
                              </div>
                              <div className="grid grid-cols-2 sm:grid-cols-4 gap-x-4 gap-y-0.5 text-xs text-slate-500 mb-2">
                                <span>Type: <span className="text-slate-700">{b.type}</span></span>
                                <span>Stake: {editingBetField?.betId === b.id && editingBetField?.field === 'stake' ? (
                                  <input defaultValue={b.stake} onBlur={e => { correctBetField(b.id,'stake',e.target.value); setEditingBetField(null); }} className="bg-black border border-brand-500/50 rounded px-1 text-brand-700 w-20 text-xs" autoFocus />
                                ) : <span className="text-brand-700 cursor-pointer" onClick={() => canAdmin('bets') && setEditingBetField({ betId: b.id, field: 'stake' })}>{b.stake} {canAdmin('bets') && <span className="text-slate-700">✎</span>}</span>}</span>
                                <span>Odds: {editingBetField?.betId === b.id && editingBetField?.field === 'odds' ? (
                                  <input defaultValue={b.odds} onBlur={e => { correctBetField(b.id,'combined_odds',e.target.value); setEditingBetField(null); }} className="bg-black border border-brand-500/50 rounded px-1 text-brand-700 w-20 text-xs" autoFocus />
                                ) : <span className="text-slate-700 cursor-pointer" onClick={() => canAdmin('bets') && setEditingBetField({ betId: b.id, field: 'odds' })}>{b.odds} {canAdmin('bets') && <span className="text-slate-700">✎</span>}</span>}</span>
                                <span>To Win: {editingBetField?.betId === b.id && editingBetField?.field === 'toWin' ? (
                                  <input defaultValue={b.toWin} onBlur={e => { correctBetField(b.id,'estimated_return',e.target.value); setEditingBetField(null); }} className="bg-black border border-green-500/50 rounded px-1 text-green-700 w-24 text-xs" autoFocus />
                                ) : <span className="text-green-700 cursor-pointer" onClick={() => canAdmin('bets') && setEditingBetField({ betId: b.id, field: 'toWin' })}>{b.toWin} {canAdmin('bets') && <span className="text-slate-700">✎</span>}</span>}</span>
                                <span>Week: <span className="text-slate-700">{b.week}</span></span>
                                <span>Submitted: <span className="text-slate-700">{b.submittedAt}</span></span>
                                <span>AI Confidence: <span className={b.aiConfidence >= 90 ? 'text-green-700' : b.aiConfidence >= 70 ? 'text-brand-700' : 'text-red-700'}>{b.aiConfidence}%</span></span>
                                {b.bookmaker && <span>Bookmaker: <span className="text-slate-700">{b.bookmaker}</span></span>}
                                {b.betReference && <span>Ref: <span className="text-slate-700 font-mono">{b.betReference}</span></span>}
                              </div>
                              {b.slipCount > 0 && <SlipPhotos betId={b.id} adminToken={adminToken} />}
                            </div>
                          </div>
                          {/* Actions */}
                          {canAdmin('bets') && b.status === 'pending' && (
                            <div className="border-t border-gray-300 bg-gray-50 px-4 py-2.5 flex items-center gap-2 flex-wrap">
                              <p className="text-slate-500 text-xs mr-1">Set result:</p>
                              <button onClick={() => confirmBetResult(b.id,'won')}  className="bg-green-500/20 border border-green-500/40 text-green-700 px-3 py-1 rounded-lg text-xs font-semibold">✓ Confirm Won</button>
                              <button onClick={() => confirmBetResult(b.id,'lost')} className="bg-red-500/20 border border-red-500/40 text-red-700 px-3 py-1 rounded-lg text-xs font-semibold">✗ Confirm Lost</button>
                              <button onClick={() => { const r = prompt('Rejection reason:','Invalid stake'); if(r) rejectBet(b.id,r); }} className="bg-gray-500/20 border border-gray-500/40 text-slate-600 px-3 py-1 rounded-lg text-xs font-semibold">Reject</button>
                              <span className="ml-auto text-slate-500 text-xs italic">Click any value above to edit</span>
                            </div>
                          )}
                          {canAdmin('bets') && (b.status === 'won' || b.status === 'lost') && (
                            <div className="border-t border-gray-300 bg-gray-50 px-4 py-2 flex items-center gap-2">
                              <p className="text-slate-500 text-xs">Result confirmed.</p>
                              <button onClick={() => confirmBetResult(b.id, 'pending')} className="text-brand-700 text-xs hover:text-brand-800">Reopen dispute</button>
                            </div>
                          )}
                          {/* Per-leg override */}
                          {canAdmin('bets') && b.legs?.length > 0 && (
                            <div className="border-t border-gray-300">
                              <button
                                onClick={() => setExpandedBetId(expandedBetId === b.id ? null : b.id)}
                                className="w-full px-4 py-2 text-left text-xs text-slate-500 hover:text-brand-800 flex items-center gap-1.5 transition-colors"
                              >
                                <Edit3 className="w-3 h-3" />
                                {expandedBetId === b.id ? '▲ Hide leg overrides' : `▼ Override individual legs (${b.legs.length})${b.legs.some(l => l.needsReview && l.status === 'pending') ? ' · ⚑ needs review' : ''}`}
                              </button>
                              {expandedBetId === b.id && (
                                <div className="px-4 pb-4 space-y-2 bg-gray-50">
                                  <p className="text-brand-700 text-xs font-semibold mb-2">⚠ Manual Override — use when AI couldn't find a result</p>
                                  {b.legs.map(leg => {
                                    const legColor = leg.status === 'won' ? 'text-green-700' : leg.status === 'lost' ? 'text-red-700' : leg.status === 'void' ? 'text-slate-600' : 'text-brand-700';
                                    return (
                                      <div key={leg.id} className="bg-white border border-gray-300 rounded-lg p-3">
                                        <div className="flex items-start justify-between gap-2 mb-2">
                                          <div>
                                            <span className="text-slate-500 text-xs">Leg {leg.leg_number} · </span>
                                            <span className="text-slate-900 text-xs font-semibold">{leg.selection}</span>
                                            <span className="text-slate-500 text-xs"> · {leg.market}</span>
                                          </div>
                                          <span className={`text-xs font-bold ${legColor}`}>
                                            {leg.needsReview && leg.status === 'pending' ? '⚑ NEEDS REVIEW' : leg.status?.toUpperCase()}
                                          </span>
                                        </div>
                                        <div className="text-slate-500 text-xs mb-2 truncate">{leg.event}</div>
                                        {(leg.resultNote || leg.result_evidence) && (
                                          <div className="text-slate-500 text-xs mb-2">
                                            {leg.resultNote}
                                            {leg.result_evidence && <span className="block italic text-slate-500">“{leg.result_evidence}”</span>}
                                            {/^https?:\/\//.test(leg.resultSourceUrl || '') && (
                                              <a href={leg.resultSourceUrl} target="_blank" rel="noopener noreferrer" className="text-brand-700 underline">View source</a>
                                            )}
                                          </div>
                                        )}
                                        <div className="flex items-center gap-1.5 flex-wrap mb-2">
                                          {['won','lost','pending','void'].map(s => (
                                            <button
                                              key={s}
                                              onClick={() => overrideLegResult(b.id, leg.id, s, legNotes[leg.id] || leg.resultNote || '')}
                                              className={`px-2.5 py-1 rounded text-xs font-semibold border transition-all ${
                                                leg.status === s
                                                  ? s === 'won' ? 'bg-green-500/30 border-green-400 text-green-700' : s === 'lost' ? 'bg-red-500/30 border-red-400 text-red-700' : 'bg-gray-500/30 border-gray-400 text-slate-700'
                                                  : 'bg-white/5 border-white/10 text-gray-500 hover:border-white/30 hover:text-white'
                                              }`}
                                            >
                                              {s === 'won' ? '✓ Won' : s === 'lost' ? '✗ Lost' : s === 'void' ? '— Void' : '⏳ Pending'}
                                            </button>
                                          ))}
                                        </div>
                                        <input
                                          type="text"
                                          placeholder="Result note (optional)"
                                          defaultValue={leg.resultNote || ''}
                                          onChange={e => setLegNotes(prev => ({ ...prev, [leg.id]: e.target.value }))}
                                          className="w-full bg-white border border-gray-300 rounded px-2 py-1 text-xs text-slate-700 placeholder-slate-400 focus:outline-none focus:border-brand-500/50"
                                        />
                                      </div>
                                    );
                                  })}
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>

                    {/* Rejected bets log — sourced from adminBets state */}
                    {adminBets.filter(b => b.status === 'rejected').length > 0 && (
                      <div className="bg-white border border-gray-300 rounded-xl p-4">
                        <h3 className="font-bold text-slate-600 mb-3 text-sm">Rejected Bets Archive</h3>
                        {adminBets.filter(b => b.status === 'rejected').map((b, i) => (
                          <div key={i} className="text-xs text-slate-500 py-1.5 border-b border-gray-300 last:border-0">
                            <span className="text-slate-600">{b.team}</span> · {b.stake} · <span className="text-red-700">Rejected</span> · {b.submittedAt}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* ── COMPETITIONS ─────────────────────────────────────────── */}
                {adminTab === 'competitions' && (() => {
                  return (
                    <div className="space-y-4">
                      <div className="flex items-center justify-between">
                        <div>
                          <h2 className="text-xl font-black">Competitions</h2>
                          <p className="text-slate-500 text-sm">{adminComps.length} competitions · {adminComps.filter(c=>c.status==='active').length} active</p>
                        </div>
                        {(adminUser.role === 'owner' || adminUser.role === 'pub_admin') && (
                          <button onClick={() => setShowCreateComp(!showCreateComp)} className="bg-brand-500/20 border border-brand-500/40 text-brand-700 px-3 py-2 rounded-lg text-xs font-semibold">+ New Competition</button>
                        )}
                      </div>

                      {/* Create form */}
                      {showCreateComp && (
                        <div className="bg-white border border-brand-500/30 rounded-xl p-5 space-y-3">
                          <h3 className="font-bold text-brand-700">Create New Competition</h3>
                          <div className="grid sm:grid-cols-2 gap-3">
                            {[['Competition Name','name','text','RSL Summer Cup'],['Pub / Club Name','pub','text','RSL Club Sydney'],['Buy-In Amount','buyIn','text','$1,000'],['Max Teams','maxTeams','number','Leave empty for no limit'],['Start Date','startDate','date',''],['End Date','endDate','date','']].map(([l,k,t,p]) => (
                              <div key={k}>
                                <label className="block text-xs font-semibold text-brand-700 mb-1">{l}</label>
                                <input type={t} value={newComp[k]} onChange={e => setNewComp(prev => ({...prev, [k]: e.target.value}))} className="w-full bg-white border border-gray-300 rounded-lg px-3 py-2 text-sm text-slate-900 focus:outline-none focus:border-brand-500/50 placeholder-slate-400" placeholder={p} />
                              </div>
                            ))}
                            <div>
                              <label className="block text-xs font-semibold text-brand-700 mb-1">Season Length</label>
                              {(() => {
                                const weeks = newComp.startDate && newComp.endDate
                                  ? Math.round((new Date(newComp.endDate) - new Date(newComp.startDate)) / (7 * 86400000))
                                  : null;
                                return (
                                  <div className="w-full bg-gray-50 border border-gray-300 rounded-lg px-3 py-2 text-sm text-slate-600">
                                    {weeks !== null && weeks > 0 ? <span className="text-slate-900">{weeks} week{weeks !== 1 ? 's' : ''}</span> : <span className="text-slate-500 italic">Set start & end dates above</span>}
                                  </div>
                                );
                              })()}
                            </div>
                          </div>
                          {/* Payout Structure */}
                          <div>
                            <label className="block text-xs font-semibold text-brand-700 mb-2">Payout Structure</label>
                            <div className="grid grid-cols-1 gap-2">
                              {PAYOUT_OPTIONS.map(([v, l, d]) => (
                                <button key={v} type="button"
                                  onClick={() => setNewComp(p => ({...p, payoutStructure: v}))}
                                  className={`p-2.5 rounded-lg border text-left text-xs transition-all ${newComp.payoutStructure === v ? 'border-brand-500 bg-brand-500/15 text-brand-700' : 'border-gray-300 text-slate-600 hover:border-gray-400'}`}
                                >
                                  <div className="font-bold mb-0.5">{l}</div>
                                  <div className="text-slate-500 text-xs">{d}</div>
                                </button>
                              ))}
                            </div>
                          </div>
                          {/* Private/Public toggle */}
                          <div>
                            <label className="block text-xs font-semibold text-brand-700 mb-2">Visibility</label>
                            <div className="grid grid-cols-2 gap-2">
                              {[['false','🌐 Public','Visible to all users in competition list'],['true','🔒 Private','Only joinable via the competition code']].map(([v,l,d]) => (
                                <button key={v} type="button"
                                  onClick={() => setNewComp(p => ({...p, isPrivate: v === 'true'}))}
                                  className={`p-2.5 rounded-lg border text-left text-xs transition-all ${String(newComp.isPrivate) === v ? 'border-brand-500 bg-brand-500/15 text-brand-700' : 'border-gray-300 text-slate-600 hover:border-gray-400'}`}
                                >
                                  <div className="font-bold mb-0.5">{l}</div>
                                  <div className="text-slate-500 text-xs">{d}</div>
                                </button>
                              ))}
                            </div>
                          </div>
                          <div className="bg-brand-500/10 border border-brand-500/20 rounded-lg p-3 text-xs text-slate-600">
                            <strong className="text-brand-700">Note:</strong> Competition requires approval from Owner Admin before going live. A unique QR code and join link will be auto-generated.
                          </div>
                          <div className="flex gap-3">
                            <button onClick={() => setShowCreateComp(false)} className="flex-1 border border-gray-300 text-slate-600 py-2 rounded-lg text-sm">Cancel</button>
                            <button onClick={async () => { await createCompetition(newComp); setShowCreateComp(false); setNewComp({ name:'', pub:'', buyIn:'$1,000', maxTeams:'', startDate:'', endDate:'', isPrivate: false, payoutStructure:'winner_takes_all' }); }} className="flex-1 bg-brand-700 hover:bg-brand-600 text-white font-bold py-2 rounded-lg text-sm">Create Competition</button>
                          </div>
                        </div>
                      )}

                      {/* Competition Requests */}
                      {adminCompRequests.length > 0 && (
                        <div className="space-y-2">
                          <div className="flex items-center gap-2 mb-1">
                            <h3 className="text-sm font-bold text-brand-700">📬 Competition Requests</h3>
                            <span className="bg-brand-600 text-white text-xs font-bold px-1.5 py-0.5 rounded-full">{adminCompRequests.filter(r => r.status === 'requested').length}</span>
                          </div>
                          {adminCompRequests.map(req => (
                            <div key={req.id} className={`bg-white border rounded-xl p-4 ${req.status === 'requested' ? 'border-brand-200' : req.status === 'approved' ? 'border-green-500/20' : 'border-red-500/20 opacity-60'}`}>
                              <div className="flex items-start justify-between gap-3">
                                <div className="flex-1 min-w-0">
                                  <div className="flex items-center gap-2 flex-wrap mb-1">
                                    <p className="font-bold text-sm">{req.comp_name}</p>
                                    <span className={`text-xs px-2 py-0.5 rounded-full border font-semibold ${req.status === 'requested' ? 'bg-brand-500/20 text-brand-700 border-brand-500/40' : req.status === 'approved' ? 'bg-green-500/20 text-green-700 border-green-500/40' : 'bg-red-500/20 text-red-700 border-red-500/40'}`}>
                                      {req.status === 'requested' ? '⏳ Pending' : req.status === 'approved' ? '✓ Approved' : '✗ Declined'}
                                    </span>
                                    {req.is_private && <span className="text-xs bg-purple-500/20 text-purple-700 border border-purple-500/30 px-2 py-0.5 rounded-full">🔒 Private</span>}
                                  </div>
                                  <div className="text-xs text-slate-500 space-y-0.5">
                                    <p className="flex items-center gap-1"><Building2 className="w-3 h-3" /> {req.pub_name}</p>
                                    <p className="flex items-center gap-1"><User className="w-3 h-3" /> {req.contact_name} · {req.contact_phone} · {req.contact_email}</p>
                                    {req.preferred_start_date && <p className="flex items-center gap-1"><CalendarRange className="w-3 h-3" /> {req.preferred_start_date} → {req.preferred_end_date}</p>}
                                    {req.estimated_teams && <p className="flex items-center gap-1"><Users className="w-3 h-3" /> ~{req.estimated_teams} teams · {req.buy_in ? `$${Number(req.buy_in).toLocaleString()} buy-in` : 'buy-in TBD'}</p>}
                                    {req.notes && <p className="text-slate-600 italic mt-1">"{req.notes}"</p>}
                                  </div>
                                </div>
                                {req.status === 'requested' && canAdmin('competitions') && (
                                  <div className="flex flex-col gap-1.5 flex-shrink-0">
                                    <button
                                      onClick={async () => {
                                        try {
                                          await apiUpdateCompetitionRequest(req.id, 'approved', adminToken);
                                          setAdminCompRequests(prev => prev.map(r => r.id === req.id ? {...r, status:'approved'} : r));
                                          showToast(`Request from ${req.contact_name} approved`, 'success');
                                        } catch(err) { showToast(`Error: ${err.message}`, 'error'); }
                                      }}
                                      className="bg-green-500/20 border border-green-500/40 text-green-700 px-2.5 py-1 rounded-lg text-xs font-semibold"
                                    >✓ Approve</button>
                                    <button
                                      onClick={async () => {
                                        try {
                                          await apiUpdateCompetitionRequest(req.id, 'declined', adminToken);
                                          setAdminCompRequests(prev => prev.map(r => r.id === req.id ? {...r, status:'declined'} : r));
                                          showToast(`Request declined`, 'success');
                                        } catch(err) { showToast(`Error: ${err.message}`, 'error'); }
                                      }}
                                      className="bg-red-500/20 border border-red-500/40 text-red-700 px-2.5 py-1 rounded-lg text-xs font-semibold"
                                    >✗ Decline</button>
                                  </div>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}

                      {/* Comp list */}
                      <div className="space-y-3">
                        {adminComps.length === 0 && (
                          <div className="text-center py-12 text-slate-500">
                            <Building2 className="w-10 h-10 text-slate-700 mb-2 mx-auto" />
                            <p className="font-semibold">No competitions yet</p>
                            <p className="text-sm mt-1">Create your first competition using the form above.</p>
                          </div>
                        )}
                        {adminComps.map(c => {
                          const registeredTeams = c.teams || [];
                          const teamCount = registeredTeams.length || c.team_count || c.teams_count || 0;
                          const maxTeams  = c.max_teams || c.maxTeams || 0; // 0 = no limit
                          const buyIn     = c.buy_in ? `$${Number(c.buy_in).toLocaleString()}` : c.buyIn || '$1,000';
                          const compKey   = c.code || c.id;
                          const showTeams = expandedCompId === compKey;
                          const setShowTeams = (v) => setExpandedCompId(v ? compKey : null);
                          return (
                          <div key={c.code || c.id} className={`bg-white border rounded-xl overflow-hidden ${c.status === 'active' ? 'border-green-500/20' : c.status === 'pending' ? 'border-brand-500/20' : 'border-gray-300'}`}>
                            <div className="p-4">
                              <div className="flex items-start justify-between gap-3">
                                <div className="flex-1 min-w-0">
                                  <div className="flex items-center gap-2 flex-wrap mb-1.5">
                                    <p className="font-bold text-base">{c.name}</p>
                                    <StatusPill s={c.status} />
                                    <span className="font-mono text-xs bg-gray-50 border border-gray-300 text-brand-700 px-2 py-0.5 rounded">{c.code}</span>
                                    {c.is_private && <span className="text-xs bg-purple-500/20 text-purple-700 border border-purple-500/30 px-2 py-0.5 rounded-full">🔒 Private</span>}
                                  </div>
                                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-4 gap-y-1 text-xs text-slate-500 mb-2">
                                    <span className="flex items-center gap-1"><Building2 className="w-3 h-3" /> {c.pub}</span>
                                    <span className="flex items-center gap-1"><CalendarRange className="w-3 h-3" /> {c.weeks} weeks</span>
                                    <span>💰 Buy-in: {buyIn}</span>
                                    {c.start_date && <span>🗓 {c.start_date} → {c.end_date}</span>}
                                  </div>
                                  {/* Team registration bar */}
                                  <div className="mt-2">
                                    <div className="flex items-center justify-between mb-1">
                                      <span className="text-xs text-slate-600 font-semibold flex items-center gap-1">
                                        <Users className="w-3 h-3" /> {maxTeams ? `${teamCount} / ${maxTeams}` : `${teamCount} (no limit)`} teams registered
                                      </span>
                                      {teamCount > 0 && (
                                        <button onClick={() => setShowTeams(!showTeams)} className="text-xs text-brand-700 hover:text-brand-800">
                                          {showTeams ? 'Hide teams ▲' : 'View teams ▼'}
                                        </button>
                                      )}
                                    </div>
                                    <div className="w-full bg-white rounded-full h-1.5">
                                      <div className={`h-1.5 rounded-full transition-all ${c.status === 'active' ? 'bg-green-500' : 'bg-brand-600'}`}
                                        style={{width: maxTeams ? `${Math.min(100, (teamCount / maxTeams) * 100)}%` : '0%'}} />
                                    </div>
                                  </div>
                                </div>
                                {canAdmin('competitions') && (
                                  <div className="flex flex-col gap-1.5 flex-shrink-0">
                                    {c.status === 'pending' && <button onClick={() => updateCompStatus(c.id || c.code, 'active')} className="bg-green-500/20 border border-green-500/40 text-green-700 px-2.5 py-1 rounded-lg text-xs font-semibold">✓ Approve</button>}
                                    {c.status === 'active'  && <button onClick={() => updateCompStatus(c.id || c.code, 'closed')} className="bg-red-500/20 border border-red-500/40 text-red-700 px-2.5 py-1 rounded-lg text-xs">Close</button>}
                                    {c.status === 'active' && c.id && (
                                      <button
                                        onClick={() => { if (window.confirm(`Force week rollover for "${c.name}"?\n\nThis moves the start date back a week, so every bet already placed moves one week earlier on the ladder and Results. Saved match reports keep their old week numbers.`)) advanceWeek(c.id, 'forward'); }}
                                        className="bg-brand-500/20 border border-brand-500/40 text-brand-700 px-2.5 py-1 rounded-lg text-xs font-semibold"
                                      >⏭ Advance Week</button>
                                    )}
                                    {c.status === 'active' && c.id && (
                                      <button
                                        onClick={() => { if (window.confirm(`Roll back one week for "${c.name}"?\n\nEvery bet already placed moves one week later on the ladder and Results.`)) advanceWeek(c.id, 'back'); }}
                                        className="bg-gray-500/10 border border-gray-500/20 text-slate-500 px-2.5 py-1 rounded-lg text-xs"
                                      >↩ Rollback</button>
                                    )}
                                    {c.status === 'active' && c.id && (
                                      <button
                                        onClick={async () => {
                                          try {
                                            await apiGenerateRecap(c.id, null, adminToken);
                                            showToast(`Recap generation started for ${c.name}`, 'success');
                                          } catch(err) { showToast(`Error: ${err.message}`, 'error'); }
                                        }}
                                        className="bg-purple-500/20 border border-purple-500/40 text-purple-700 px-2.5 py-1 rounded-lg text-xs font-semibold"
                                      >✨ Generate Recap</button>
                                    )}
                                    <button onClick={() => { navigator.clipboard?.writeText(`Join ${c.name}! Code: ${c.code}`); showToast('Copied!', 'success'); }} className="bg-brand-500/10 border border-brand-500/20 text-brand-700 px-2.5 py-1 rounded-lg text-xs">📋 Share</button>
                                    <button onClick={() => { setEditingCompId(editingCompId === c.id ? null : c.id); setEditCompForm({ name: c.name, payoutStructure: c.payout_structure || '', pub: c.pub, buyIn: c.buy_in ? `$${Number(c.buy_in).toLocaleString()}` : '', maxTeams: c.max_teams ? String(c.max_teams) : '', startDate: c.start_date || '', endDate: c.end_date || '', isPrivate: c.is_private || false, weeklyLimit: c.weekly_limit_cents ? String(c.weekly_limit_cents / 100) : '50', finalWeekLimit: c.final_week_limit_cents ? String(c.final_week_limit_cents / 100) : '' }); }} className="bg-brand-500/10 border border-brand-200 text-brand-700 px-2.5 py-1 rounded-lg text-xs">✏ Edit</button>
                                    {adminUser?.role === 'owner' && (
                                      <button
                                        onClick={() => {
                                          const teamCount = (c.teams || []).length || c.team_count || 0;
                                          const msg = teamCount > 0
                                            ? `Delete "${c.name}"?\n\nThis will permanently delete the competition and its ${teamCount} team(s), all bets, and all bet legs. This cannot be undone.`
                                            : `Delete "${c.name}"? This cannot be undone.`;
                                          if (window.confirm(msg)) deleteCompetition(c.id, c.name);
                                        }}
                                        className="bg-red-500/10 border border-red-500/30 text-red-700 hover:bg-red-500/20 px-2.5 py-1 rounded-lg text-xs font-semibold"
                                      >🗑 Delete</button>
                                    )}
                                  </div>
                                )}
                              </div>
                            </div>
                            {/* Inline edit form */}
                            {editingCompId === c.id && (
                              <div className="border-t border-brand-500/20 bg-gray-50 px-4 py-4">
                                <p className="text-xs font-bold text-brand-700 mb-3">Edit Competition</p>
                                <div className="grid sm:grid-cols-2 gap-3 mb-3">
                                  {[['Competition Name','name','text'],['Pub / Club Name','pub','text'],['Buy-In Amount','buyIn','text'],['Max Teams','maxTeams','number'],['Start Date','startDate','date'],['End Date','endDate','date'],['Weekly Bet Limit ($)','weeklyLimit','text'],['Final Week Limit ($, optional)','finalWeekLimit','text']].map(([l,k,t]) => (
                                    <div key={k}>
                                      <label className="block text-xs text-slate-500 mb-1">{l}</label>
                                      <input type={t} value={editCompForm[k] || ''} onChange={e => setEditCompForm(prev => ({...prev, [k]: e.target.value}))} className="w-full bg-white border border-gray-300 rounded-lg px-3 py-2 text-sm text-slate-900 focus:outline-none focus:border-brand-500/50" />
                                    </div>
                                  ))}
                                </div>
                                {editCompForm.startDate && editCompForm.endDate && (() => {
                                  const w = Math.round((new Date(editCompForm.endDate) - new Date(editCompForm.startDate)) / (7 * 86400000));
                                  return w > 0 ? <p className="text-xs text-slate-500 mb-3">Season length: <span className="text-slate-900">{w} weeks</span></p> : null;
                                })()}
                                {/* Payout split in edit form */}
                                <div className="mb-3">
                                  <label className="block text-xs text-slate-500 mb-1.5">Payout Structure</label>
                                  <div className="grid sm:grid-cols-3 gap-2">
                                    {PAYOUT_OPTIONS.map(([v, l, d]) => (
                                      <button key={v} type="button"
                                        onClick={() => setEditCompForm(prev => ({ ...prev, payoutStructure: v }))}
                                        className={`p-2.5 rounded-lg border text-left text-xs transition-all ${editCompForm.payoutStructure === v ? 'border-brand-500 bg-brand-500/15 text-brand-700' : 'border-gray-300 text-slate-600 hover:border-gray-400'}`}
                                      >
                                        <div className="font-bold mb-0.5">{l}</div>
                                        <div className="text-slate-500 text-xs">{d}</div>
                                      </button>
                                    ))}
                                  </div>
                                  {!editCompForm.payoutStructure && <p className="text-xs text-brand-700 mt-1.5">Not set yet. Members see "your host confirms the split" until you pick one.</p>}
                                </div>
                                {/* Private toggle in edit form */}
                                <div>
                                  <label className="block text-xs text-slate-500 mb-1.5">Visibility</label>
                                  <div className="grid grid-cols-2 gap-2">
                                    {[['false','🌐 Public'],['true','🔒 Private']].map(([v,l]) => (
                                      <button key={v} type="button"
                                        onClick={() => setEditCompForm(p => ({...p, isPrivate: v === 'true'}))}
                                        className={`py-2 rounded-lg border text-xs font-semibold transition-all ${String(editCompForm.isPrivate) === v ? 'border-brand-500 bg-brand-500/15 text-brand-700' : 'border-gray-300 text-slate-600 hover:border-gray-400'}`}
                                      >{l}</button>
                                    ))}
                                  </div>
                                </div>
                                <div className="flex gap-2">
                                  <button onClick={() => setEditingCompId(null)} className="flex-1 border border-gray-300 text-slate-600 py-2 rounded-lg text-sm">Cancel</button>
                                  <button onClick={() => updateCompetition(c.id, { payoutStructure: editCompForm.payoutStructure || undefined, name: editCompForm.name, pub: editCompForm.pub, buyIn: editCompForm.buyIn, maxTeams: editCompForm.maxTeams, startDate: editCompForm.startDate, endDate: editCompForm.endDate, isPrivate: editCompForm.isPrivate, weeklyLimit: editCompForm.weeklyLimit, finalWeekLimit: editCompForm.finalWeekLimit })} className="flex-1 bg-brand-600 text-white font-bold py-2 rounded-lg text-sm">Save Changes</button>
                                </div>
                              </div>
                            )}
                            {/* Registered teams list */}
                            {showTeams && teamCount > 0 && (
                              <div className="border-t border-gray-300 bg-gray-50 px-4 py-3">
                                <p className="text-xs text-slate-500 uppercase tracking-wider mb-2">Registered Teams</p>
                                <div className="space-y-1.5">
                                  {registeredTeams.map((t, ti) => (
                                    <div key={ti} className="flex items-center justify-between bg-white rounded-lg px-3 py-2">
                                      <div className="flex items-center gap-2">
                                        <span className="text-xs font-mono text-brand-700 bg-brand-500/10 px-1.5 py-0.5 rounded">{t.team_code}</span>
                                        <span className="text-sm font-semibold text-slate-900">{t.team_name}</span>
                                      </div>
                                      <StatusPill s={t.status || 'pending'} />
                                    </div>
                                  ))}
                                </div>
                              </div>
                            )}
                          </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })()}

                {/* ── SECURITY ─────────────────────────────────────────────── */}
                {adminTab === 'security' && (
                  <div className="space-y-4">
                    <div>
                      <h2 className="text-xl font-black">Security & Compliance</h2>
                      <p className="text-slate-500 text-sm">What protections are actually in place</p>
                    </div>

                    <div className="grid sm:grid-cols-2 gap-3">
                      {[
                        { title:'Encryption in transit', status:'Active', icon:'🔐', detail:'All traffic uses HTTPS (Netlify). The database (Supabase) encrypts stored data at rest.', color:'green' },
                        { title:'Database access', status:'Active', icon:'🗄', detail:'Row Level Security is on for all tables. Only the server functions (service key) can read or write data.', color:'green' },
                        { title:'Admin sessions', status:'Active', icon:'🔑', detail:'Admin logins issue signed 8-hour tokens checked on every admin action. Admin accounts are shared — use strong, unique passwords.', color:'amber' },
                        { title:'Rate limiting', status:'Partial', icon:'⚡', detail:'Login, sign-up and AI endpoints are throttled per server instance. This slows brute-force attempts but is not a hard global limit.', color:'amber' },
                        { title:'Two-factor login', status:'Not set up', icon:'📲', detail:'There is no 2FA for admins or members yet.', color:'amber' },
                        { title:'Audit log', status:'Active', icon:'📝', detail:'Admin actions (results, KYC, deletions, resets, exports) are recorded in the audit log.', color:'green' },
                      ].map(item => (
                        <div key={item.title} className={`bg-white border rounded-xl p-4 ${item.color === 'green' ? 'border-green-500/20' : item.color === 'amber' ? 'border-brand-500/20' : 'border-brand-500/20'}`}>
                          <div className="flex items-start gap-3">
                            <span className="text-2xl">{item.icon}</span>
                            <div>
                              <div className="flex items-center gap-2 mb-1">
                                <p className="font-bold text-sm">{item.title}</p>
                                <span className={`text-xs font-bold px-2 py-0.5 rounded-full border ${item.color === 'green' ? 'bg-green-500/20 text-green-700 border-green-500/40' : item.color === 'amber' ? 'bg-brand-500/20 text-brand-700 border-brand-500/40' : 'bg-brand-500/20 text-brand-700 border-brand-500/40'}`}>{item.status}</span>
                              </div>
                              <p className="text-slate-500 text-xs leading-relaxed">{item.detail}</p>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>

                    <div className="rounded-xl p-5" style={{backgroundColor:"#FFFFFF",border:"1px solid #E5E7EB"}}>
                      <h3 className="font-bold text-slate-900 mb-4">Admin Access Control</h3>
                      <div className="space-y-3">
                        {[
                          { role:'Owner Admin',    id:'admin', perms:['All features', 'User management', 'KYC', 'Bet management', 'Competition creation', 'Security', 'Audit log', 'WhatsApp push'] },
                          { role:'Campaign Manager', id:'cm',  perms:['Bet confirmation', 'Bet correction', 'Dispute resolution', 'KYC review', 'Password resets', 'Audit log'] },
                          { role:'Pub Admin',      id:'pub',   perms:['View own competition', 'Competition creation request', 'Team leaderboard', 'Push messages (restricted)'] },
                        ].map(a => (
                          <div key={a.id} className="bg-gray-50 rounded-xl p-4">
                            <div className="flex items-center gap-2 mb-2">
                              <Shield className="w-4 h-4 text-red-700" />
                              <p className="font-bold text-sm">{a.role}</p>
                              <span className="font-mono text-xs text-slate-500">ID: {a.id}</span>
                            </div>
                            <div className="flex flex-wrap gap-1.5">
                              {a.perms.map(p => <span key={p} className="bg-white border border-gray-300 text-slate-600 text-xs px-2 py-0.5 rounded">{p}</span>)}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>

                    <div className="bg-red-50 border border-red-500/30 rounded-xl p-5">
                      <h3 className="font-bold text-red-700 mb-3 flex items-center gap-2"><AlertCircle className="w-4 h-4"/>Privacy requests</h3>
                      <p className="text-slate-600 text-sm mb-3">Under the Australian Privacy Act members can ask what information you hold about them, or ask to be removed.</p>
                      <div className="flex gap-3 flex-wrap">
                        <button onClick={() => { downloadCsv(`punting-club-users-${new Date().toISOString().slice(0,10)}.csv`, ['Name','Phone','Email','KYC','Team','DOB','Postcode','Joined'], adminUsers.map(u => [u.name, u.phone, u.email, u.kyc, u.team, u.dob, u.postcode, u.joinedAt])); addAuditEntry(adminUser?.role || 'owner','Data Export','All Users','Downloaded user list'); }} className="bg-white border border-gray-300 text-slate-700 px-4 py-2 rounded-lg text-sm">Download member data (CSV)</button>
                        <button onClick={() => setAdminTab('users')} className="bg-red-500/10 border border-red-500/30 text-red-700 px-4 py-2 rounded-lg text-sm">Delete a member → Users tab</button>
                      </div>
                    </div>
                  </div>
                )}

                {/* ── AUDIT LOG ─────────────────────────────────────────────── */}
                {adminTab === 'audit' && (
                  <div className="space-y-4">
                    <div className="flex items-center justify-between">
                      <div>
                        <h2 className="text-xl font-black">Audit Log</h2>
                        <p className="text-slate-500 text-sm">{adminAuditLog.length} entries · Full admin action history</p>
                      </div>
                      <button onClick={() => downloadCsv(`punting-club-audit-${new Date().toISOString().slice(0,10)}.csv`, ['Timestamp','Role','Action','Target','Detail'], adminAuditLog.map(e => [e.ts, e.adminRole, e.action, e.target, e.detail]))} className="bg-white border border-gray-300 text-slate-600 px-3 py-2 rounded-lg text-xs flex items-center gap-1"><Download className="w-3 h-3"/>Export</button>
                    </div>
                    <div className="bg-white border border-gray-300 rounded-xl overflow-hidden">
                      <div className="grid grid-cols-12 text-xs font-semibold text-slate-500 uppercase tracking-wider px-4 py-2 border-b border-gray-300">
                        <div className="col-span-3">Time</div>
                        <div className="col-span-2">Role</div>
                        <div className="col-span-3">Action</div>
                        <div className="col-span-4">Target / Detail</div>
                      </div>
                      <div className="divide-y divide-gray-200">
                        {adminAuditLog.length === 0 && (
                          <div className="text-center py-10 text-slate-500">
                            <p className="text-2xl mb-2">📋</p>
                            <p className="font-semibold text-sm">No audit entries yet</p>
                            <p className="text-xs mt-1">Admin actions will be logged here automatically.</p>
                          </div>
                        )}
                        {adminAuditLog.map((e, i) => (
                          <div key={i} className="grid grid-cols-12 text-xs px-4 py-2.5 hover:bg-gray-50">
                            <div className="col-span-3 text-slate-500 font-mono">{e.ts}</div>
                            <div className="col-span-2"><span className={`capitalize font-semibold ${e.adminRole === 'owner' ? 'text-red-700' : e.adminRole === 'campaign' ? 'text-brand-700' : 'text-green-700'}`}>{e.adminRole}</span></div>
                            <div className="col-span-3 text-slate-900 font-medium">{e.action}</div>
                            <div className="col-span-4 text-slate-600 truncate">{e.target}{e.detail ? ` — ${e.detail}` : ''}</div>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                )}

              </main>
            </div>
          </section>
        );
      })()}</ErrorBoundary>}

      {/* ── FOOTER ───────────────────────────────────────────────────────── */}
      <footer className="mt-10 border-t border-gray-200 bg-white px-4 sm:px-6 py-8">
        <div className="max-w-5xl mx-auto flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div className="flex items-center gap-2">
            <span className="w-7 h-7 rounded-lg bg-brand-900 flex items-center justify-center"><Sparkles className="w-3.5 h-3.5 text-gold-400" /></span>
            <span className="font-display text-lg font-bold tracking-wide text-brand-900">PUNTING CLUB</span>
          </div>
          <nav className="flex flex-wrap gap-x-5 gap-y-2 text-sm text-slate-600">
            {[['Rules','competition'],['Ladder','leaderboard'],['Results','weekly'],['FAQ','faq']].map(([label, nav]) => (
              <button key={nav+label} onClick={() => navigateTo(nav)} className="hover:text-brand-700">{label}</button>
            ))}
            <button onClick={() => window.dispatchEvent(new Event('pc:open-support'))} className="hover:text-brand-700">Help chat</button>
            <a href="mailto:support@puntingclub.com" className="hover:text-brand-700">support@puntingclub.com</a>
          </nav>
        </div>
        <div className="max-w-5xl mx-auto mt-6 pt-5 border-t border-gray-100 text-xs text-slate-500 space-y-1.5">
          <p>
            Gamble responsibly. Must be 18+. Need help? Call <a href="tel:1800858858" className="underline">Gambling Help 1800 858 858</a> (24/7, free) or visit{' '}
            <a href="https://www.gamblinghelponline.org.au" target="_blank" rel="noopener noreferrer" className="underline">gamblinghelponline.org.au</a>.
            Self-exclude from all licensed betting providers at <a href="https://www.betstop.gov.au" target="_blank" rel="noopener noreferrer" className="underline">BetStop</a>.
          </p>
          <p className="flex items-center gap-3">
            <span>© {new Date().getFullYear()} Punting Club</span>
            {!isAdminLoggedIn && <button onClick={() => setShowAdminLogin(true)} className="text-slate-400 hover:text-slate-600">Admin</button>}
          </p>
        </div>
      </footer>

      {/* ═══════════════════════════════════════════════════════════════════
          MODALS
      ═══════════════════════════════════════════════════════════════════ */}

      {/* LOGIN */}
      {showLoginModal && (
        <Modal title={showForgot ? 'Forgot password' : 'Login'} onClose={() => { setShowLoginModal(false); setShowForgot(false); setLoginPhone(''); setLoginPassword(''); setApiError(null); }}>
          {showForgot ? <ForgotPassword initialPhone={loginPhone} onBack={() => setShowForgot(false)} /> : (
          <form onSubmit={handleLogin} className="p-5 space-y-4">
            {apiError && (
              <div className="bg-red-500/10 border border-red-500/30 rounded-lg px-3 py-2.5 text-red-700 text-sm flex items-start gap-2">
                <span className="flex-shrink-0 mt-0.5">✗</span>{apiError}
              </div>
            )}
            {oauthEnabled && (
              <div className="space-y-2">
                {oauthProviders.includes('google') && (
                  <button type="button" onClick={() => signInWith('google')} disabled={oauthBusy} className="w-full bg-white hover:bg-gray-100 text-gray-800 font-semibold py-2.5 rounded-lg text-sm flex items-center justify-center gap-2 disabled:opacity-60">
                    <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>
                    Continue with Google
                  </button>
                )}
                {oauthProviders.includes('apple') && (
                  <button type="button" onClick={() => signInWith('apple')} disabled={oauthBusy} className="w-full bg-black hover:bg-gray-800 text-white font-semibold py-2.5 rounded-lg text-sm flex items-center justify-center gap-2 border border-black disabled:opacity-60">
                    <svg width="16" height="18" viewBox="0 0 814 1000" aria-hidden="true" fill="currentColor"><path d="M788 341c-6 4-108 62-108 190 0 148 130 200 134 202-1 3-21 72-69 142-43 62-88 124-156 124s-86-40-164-40c-77 0-104 41-167 41s-106-57-156-127C44 790 0 669 0 554 0 370 120 272 238 272c63 0 115 41 155 41 38 0 97-44 168-44 27 0 125 2 189 94zM554 169c29-35 51-84 51-133 0-7-1-14-2-19-48 2-105 32-140 72-27 31-53 80-53 130 0 8 1 15 2 18 3 0 8 1 13 1 43 0 97-29 129-69z"/></svg>
                    Continue with Apple
                  </button>
                )}
                <div className="flex items-center gap-3 text-slate-500 text-xs py-1"><div className="flex-1 h-px bg-white" />or use your mobile<div className="flex-1 h-px bg-white" /></div>
              </div>
            )}
            
            <div>
              <label className="block text-xs font-semibold text-brand-700 mb-1.5">Mobile Number</label>
              <input type="tel" required value={loginPhone} onChange={e => { setLoginPhone(e.target.value); setApiError(null); }} className="w-full bg-white border border-gray-300 rounded-lg px-3 py-2.5 text-sm text-slate-900 focus:outline-none focus:border-brand-500/50 placeholder-slate-400" placeholder="0412 345 678" />
              <p className="text-slate-500 text-xs mt-1">The mobile number you registered with</p>
            </div>
            <div>
              <label className="block text-xs font-semibold text-brand-700 mb-1.5">Password</label>
              <PasswordInput required value={loginPassword} onChange={e => setLoginPassword(e.target.value)} autoComplete="current-password" className="w-full bg-white border border-gray-300 rounded-lg px-3 py-2.5 text-sm text-slate-900 focus:outline-none focus:border-brand-500/50 placeholder-slate-400" placeholder="Your password" />
              <button
                type="button"
                onClick={() => { setApiError(null); setShowForgot(true); }}
                className="inline-block mt-1.5 text-xs font-semibold text-brand-700 hover:underline"
              >Forgot password?</button>
            </div>
            <button type="submit" disabled={apiLoading} className="w-full bg-gold-500 hover:bg-gold-400 text-brand-950 font-bold py-2.5 rounded-lg transition-all disabled:opacity-60 flex items-center justify-center gap-2">{apiLoading ? <><Loader2 className="w-4 h-4 animate-spin" /> Logging in...</> : 'Log In'}</button>
            <div className="text-center">
              <p className="text-slate-500 text-xs mb-1.5">Don't have an account?</p>
              <button type="button" onClick={() => { setShowLoginModal(false); setSignupMode('create'); setShowSignupModal(true); }} className="text-brand-700 hover:text-brand-800 text-sm font-semibold">Create Account</button>
            </div>
          </form>
          )}
        </Modal>
      )}

      {/* RESET PASSWORD (from the emailed link) */}
      {resetToken && (
        <ResetPasswordModal
          token={resetToken}
          onClose={() => setResetToken(null)}
          onDone={(phone) => {
            setResetToken(null);
            showToast('Password changed. Log in with your new password.', 'success');
            if (!isLoggedIn) { setLoginPhone(phone || ''); setLoginPassword(''); setApiError(null); setShowForgot(false); setShowLoginModal(true); }
          }}
        />
      )}

      {/* REQUEST A COMPETITION MODAL */}
      {showRequestCompModal && (
        <Modal title="Request a Competition" onClose={() => setShowRequestCompModal(false)} maxWidth="max-w-lg">
          {requestCompSuccess ? (
            <div className="p-6 text-center space-y-4">
              <div className="text-5xl mb-2">🎉</div>
              <h3 className="text-xl font-black text-slate-900">Request Submitted!</h3>
              <p className="text-slate-600 text-sm">Your competition request has been sent to our team. We'll be in touch within 1–2 business days.</p>
              <button onClick={() => setShowRequestCompModal(false)} className="w-full bg-brand-600 text-white font-bold py-3 rounded-xl text-sm mt-2">Done</button>
            </div>
          ) : (
            <div className="p-5 space-y-4">
              {requestCompError && (
                <div className="bg-red-500/10 border border-red-500/30 rounded-lg px-3 py-2.5 text-red-700 text-sm">✗ {requestCompError}</div>
              )}

              {/* Step indicator */}
              <div className="flex items-center gap-2 mb-2">
                {[1,2,3].map(s => (
                  <div key={s} className="flex items-center gap-2">
                    <div className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold border ${requestCompStep >= s ? 'bg-brand-600 border-brand-500 text-white' : 'border-gray-300 text-slate-500'}`}>{s}</div>
                    {s < 3 && <div className={`h-0.5 flex-1 w-8 ${requestCompStep > s ? 'bg-brand-600' : 'bg-white'}`} />}
                  </div>
                ))}
                <span className="text-xs text-slate-500 ml-1">{requestCompStep === 1 ? (isLoggedIn ? 'Venue Details' : 'Your Details') : requestCompStep === 2 ? 'Competition Setup' : 'Preferences'}</span>
              </div>

              {requestCompStep === 1 && (
                <div className="space-y-3">
                  {isLoggedIn ? (
                    <>
                      <p className="text-slate-600 text-xs">Which pub or club is hosting this competition?</p>
                      <div>
                        <label className="block text-xs font-semibold text-brand-700 mb-1">Pub / Club Name *</label>
                        <input type="text" value={requestCompForm.pubName} onChange={e => setRequestCompForm(p => ({...p, pubName: e.target.value}))} className="w-full bg-white border border-gray-300 rounded-lg px-3 py-2 text-sm text-slate-900 focus:outline-none focus:border-brand-500/50 placeholder-slate-400" placeholder="RSL Club Sydney" />
                      </div>
                    </>
                  ) : (
                    <>
                      <p className="text-slate-600 text-xs">Tell us about yourself and your venue.</p>
                      <div>
                        <label className="block text-xs font-semibold text-brand-700 mb-1">Your Name *</label>
                        <input type="text" value={requestCompForm.contactName} onChange={e => setRequestCompForm(p => ({...p, contactName: e.target.value}))} className="w-full bg-white border border-gray-300 rounded-lg px-3 py-2 text-sm text-slate-900 focus:outline-none focus:border-brand-500/50 placeholder-slate-400" placeholder="John Smith" />
                      </div>
                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label className="block text-xs font-semibold text-brand-700 mb-1">Phone *</label>
                          <input type="tel" value={requestCompForm.contactPhone} onChange={e => setRequestCompForm(p => ({...p, contactPhone: e.target.value}))} className="w-full bg-white border border-gray-300 rounded-lg px-3 py-2 text-sm text-slate-900 focus:outline-none focus:border-brand-500/50 placeholder-slate-400" placeholder="0412 345 678" />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-brand-700 mb-1">Email *</label>
                          <input type="email" value={requestCompForm.contactEmail} onChange={e => setRequestCompForm(p => ({...p, contactEmail: e.target.value}))} className="w-full bg-white border border-gray-300 rounded-lg px-3 py-2 text-sm text-slate-900 focus:outline-none focus:border-brand-500/50 placeholder-slate-400" placeholder="john@rsl.com.au" />
                        </div>
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-brand-700 mb-1">Pub / Club Name *</label>
                        <input type="text" value={requestCompForm.pubName} onChange={e => setRequestCompForm(p => ({...p, pubName: e.target.value}))} className="w-full bg-white border border-gray-300 rounded-lg px-3 py-2 text-sm text-slate-900 focus:outline-none focus:border-brand-500/50 placeholder-slate-400" placeholder="RSL Club Sydney" />
                      </div>
                    </>
                  )}
                  <button
                    onClick={() => {
                      if (isLoggedIn) {
                        if (!requestCompForm.pubName.trim()) { setRequestCompError('Please enter your pub or club name.'); return; }
                      } else {
                        if (!requestCompForm.contactName.trim() || !requestCompForm.contactPhone.trim() || !requestCompForm.contactEmail.trim() || !requestCompForm.pubName.trim()) {
                          setRequestCompError('Please fill in all required fields.'); return;
                        }
                      }
                      setRequestCompError(null); setRequestCompStep(2);
                    }}
                    className="w-full bg-brand-600 text-white font-bold py-2.5 rounded-xl text-sm"
                  >Next →</button>
                </div>
              )}

              {requestCompStep === 2 && (
                <div className="space-y-3">
                  <p className="text-slate-600 text-xs">Tell us about the competition you have in mind.</p>
                  <div>
                    <label className="block text-xs font-semibold text-brand-700 mb-1">Competition Name *</label>
                    <input type="text" value={requestCompForm.compName} onChange={e => setRequestCompForm(p => ({...p, compName: e.target.value}))} className="w-full bg-white border border-gray-300 rounded-lg px-3 py-2 text-sm text-slate-900 focus:outline-none focus:border-brand-500/50 placeholder-slate-400" placeholder="RSL Summer Cup 2026" />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-brand-700 mb-1">Preferred Start Date</label>
                      <input type="date" value={requestCompForm.preferredStartDate} onChange={e => setRequestCompForm(p => ({...p, preferredStartDate: e.target.value}))} className="w-full bg-white border border-gray-300 rounded-lg px-3 py-2 text-sm text-slate-900 focus:outline-none focus:border-brand-500/50" />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-brand-700 mb-1">Preferred End Date</label>
                      <input type="date" value={requestCompForm.preferredEndDate} onChange={e => setRequestCompForm(p => ({...p, preferredEndDate: e.target.value}))} className="w-full bg-white border border-gray-300 rounded-lg px-3 py-2 text-sm text-slate-900 focus:outline-none focus:border-brand-500/50" />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-brand-700 mb-1">Estimated Teams</label>
                      <input type="number" min="2" max="200" value={requestCompForm.estimatedTeams} onChange={e => setRequestCompForm(p => ({...p, estimatedTeams: e.target.value}))} className="w-full bg-white border border-gray-300 rounded-lg px-3 py-2 text-sm text-slate-900 focus:outline-none focus:border-brand-500/50 placeholder-slate-400" placeholder="10" />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-brand-700 mb-1">Buy-In Amount</label>
                      <input type="text" value={requestCompForm.buyIn} onChange={e => setRequestCompForm(p => ({...p, buyIn: e.target.value}))} className="w-full bg-white border border-gray-300 rounded-lg px-3 py-2 text-sm text-slate-900 focus:outline-none focus:border-brand-500/50 placeholder-slate-400" placeholder="$1,000" />
                    </div>
                  </div>
                  <div className="flex gap-2">
                    <button onClick={() => { setRequestCompError(null); setRequestCompStep(1); }} className="flex-1 border border-gray-300 text-slate-600 py-2.5 rounded-xl text-sm">← Back</button>
                    <button
                      onClick={() => {
                        if (!requestCompForm.compName.trim()) { setRequestCompError('Please enter a competition name.'); return; }
                        setRequestCompError(null); setRequestCompStep(3);
                      }}
                      className="flex-1 bg-brand-600 text-white font-bold py-2.5 rounded-xl text-sm"
                    >Next →</button>
                  </div>
                </div>
              )}

              {requestCompStep === 3 && (
                <div className="space-y-3">
                  <p className="text-slate-600 text-xs">Final details about your competition setup.</p>

                  <div>
                    <label className="block text-xs font-semibold text-brand-700 mb-2">Competition Type</label>
                    <div className="grid grid-cols-2 gap-2">
                      {[['public', '🌐 Public', 'Anyone can see and join the competition'], ['private', '🔒 Private', 'Only accessible via a secret code you share']].map(([v, label, desc]) => (
                        <button key={v} type="button"
                          onClick={() => setRequestCompForm(p => ({...p, isPrivate: v === 'private'}))}
                          className={`p-3 rounded-lg border text-left text-xs transition-all ${(v === 'private') === requestCompForm.isPrivate ? 'border-brand-500 bg-brand-500/15 text-brand-700' : 'border-gray-300 text-slate-600 hover:border-gray-400'}`}
                        >
                          <div className="font-bold mb-0.5">{label}</div>
                          <div className="text-slate-500">{desc}</div>
                        </button>
                      ))}
                    </div>
                    {requestCompForm.isPrivate && (
                      <p className="text-xs text-brand-700 mt-2 bg-brand-500/10 border border-brand-500/20 rounded-lg p-2">
                        🔑 A private access code will be generated when the competition is approved. Team captains use this code to register.
                      </p>
                    )}
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-brand-700 mb-1">Additional Notes</label>
                    <textarea
                      value={requestCompForm.notes}
                      onChange={e => setRequestCompForm(p => ({...p, notes: e.target.value}))}
                      className="w-full bg-white border border-gray-300 rounded-lg px-3 py-2 text-sm text-slate-900 focus:outline-none focus:border-brand-500/50 placeholder-slate-400 resize-none"
                      rows={3}
                      placeholder="Any other details, special requirements, or questions..."
                    />
                  </div>

                  <div className="flex gap-2">
                    <button onClick={() => { setRequestCompError(null); setRequestCompStep(2); }} className="flex-1 border border-gray-300 text-slate-600 py-2.5 rounded-xl text-sm">← Back</button>
                    <button
                      disabled={requestCompLoading}
                      onClick={async () => {
                        setRequestCompLoading(true);
                        setRequestCompError(null);
                        try {
                          await apiRequestCompetition(requestCompForm);
                          setRequestCompSuccess(true);
                        } catch (err) {
                          setRequestCompError(err.message || 'Failed to submit request. Please try again.');
                        } finally {
                          setRequestCompLoading(false);
                        }
                      }}
                      className="flex-1 bg-brand-700 hover:bg-brand-600 text-white font-bold py-2.5 rounded-xl text-sm disabled:opacity-60"
                    >
                      {requestCompLoading ? <><Loader2 className="w-4 h-4 animate-spin inline mr-1" />Submitting...</> : 'Submit Request'}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </Modal>
      )}

      {/* SIGNUP */}
      {showSignupModal && (
        <Modal title={oauthPending ? 'Finish setting up your account' : signupMode === 'create' ? 'Create a Team' : 'Join a Team'} onClose={() => { if (oauthPending) { setOauthPending(null); try { localStorage.removeItem('pc_session'); } catch (_) {} } setShowSignupModal(false); setArrivedByInvite(false); setSignupMode(null); setApiError(null); }}>
          <form onSubmit={signupStep === 1 ? handleSignupNext : handleSubmitSignup} className="p-5 space-y-3">
            {apiError && (
              <div className="bg-red-500/10 border border-red-500/30 rounded-lg px-3 py-2.5 text-red-700 text-sm flex items-start gap-2">
                <span className="flex-shrink-0 mt-0.5">✗</span>{apiError}
              </div>
            )}
{oauthPending ? (
              <div className="bg-green-500/10 border border-green-500/30 rounded-lg px-3 py-2.5 text-green-700 text-xs">
                Signed in with {oauthPending.provider === 'apple' ? 'Apple' : 'Google'}{oauthPending.email ? ` as ${oauthPending.email}` : ''}. Add your mobile and date of birth, then create or join a team.
              </div>
            ) : (
              oauthEnabled && signupStep === 1 && (
              <div className="space-y-2">
                {oauthProviders.includes('google') && (
                  <button type="button" onClick={() => signInWith('google')} disabled={oauthBusy} className="w-full bg-white hover:bg-gray-100 text-gray-800 font-semibold py-2.5 rounded-lg text-sm flex items-center justify-center gap-2 disabled:opacity-60">
                    <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>
                    Continue with Google
                  </button>
                )}
                {oauthProviders.includes('apple') && (
                  <button type="button" onClick={() => signInWith('apple')} disabled={oauthBusy} className="w-full bg-black hover:bg-gray-800 text-white font-semibold py-2.5 rounded-lg text-sm flex items-center justify-center gap-2 border border-black disabled:opacity-60">
                    <svg width="16" height="18" viewBox="0 0 814 1000" aria-hidden="true" fill="currentColor"><path d="M788 341c-6 4-108 62-108 190 0 148 130 200 134 202-1 3-21 72-69 142-43 62-88 124-156 124s-86-40-164-40c-77 0-104 41-167 41s-106-57-156-127C44 790 0 669 0 554 0 370 120 272 238 272c63 0 115 41 155 41 38 0 97-44 168-44 27 0 125 2 189 94zM554 169c29-35 51-84 51-133 0-7-1-14-2-19-48 2-105 32-140 72-27 31-53 80-53 130 0 8 1 15 2 18 3 0 8 1 13 1 43 0 97-29 129-69z"/></svg>
                    Continue with Apple
                  </button>
                )}
                <div className="flex items-center gap-3 text-slate-500 text-xs py-1"><div className="flex-1 h-px bg-white" />or use your mobile<div className="flex-1 h-px bg-white" /></div>
              </div>
            )
            )}
            {signupStep === 1 && signupMode === 'join' && teamPreviewCard}
            {/* Progress */}
            <div>
              <div className="flex gap-1.5" aria-hidden="true">
                <span className="flex-1 h-1 rounded-full bg-brand-700" />
                <span className={`flex-1 h-1 rounded-full ${signupStep === 2 ? 'bg-brand-700' : 'bg-gray-200'}`} />
              </div>
              <p className="text-xs text-slate-500 mt-1.5">Step {signupStep} of 2 · {signupStep === 1 ? 'About you' : signupMode === 'create' ? 'Your team and password' : 'Team code and password'}</p>
            </div>
            {signupStep === 1 && (
              <>
            <div className="grid grid-cols-2 gap-3">
              {[['firstName','First Name','text','John','given-name'],['lastName','Last Name','text','Smith','family-name']].map(([f,l,t,p,ac]) => (
                <div key={f}>
                  <label className="block text-xs font-semibold text-brand-700 mb-1">{l} *</label>
                  <input type={t} required autoComplete={ac} value={formData[f]} onChange={e => setFormData(p => ({...p, [f]: e.target.value}))} className="w-full bg-white border border-gray-300 rounded-lg px-3 py-2 text-sm text-slate-900 focus:outline-none focus:border-brand-500/50 placeholder-slate-400" placeholder={p} />
                </div>
              ))}
            </div>

            {/* Phone with live validation */}
            <div>
              <label className="block text-xs font-semibold text-brand-700 mb-1.5">Mobile Number <span className="text-red-700">*</span></label>
              <input
                type="tel"
                required
                value={formData.phone}
                onChange={e => {
                  const v = e.target.value;
                  setFormData(p => ({...p, phone: v}));
                  if (v.length > 5) {
                    const res = validatePhone(v);
                    setPhoneError(res.valid ? '' : 'Enter a valid Australian mobile (e.g. 0412 345 678)');
                  } else {
                    setPhoneError('');
                  }
                }}
                className={`w-full bg-white border rounded-lg px-3 py-2.5 text-sm text-slate-900 focus:outline-none placeholder-slate-400 ${phoneError ? 'border-red-500/60 focus:border-red-500' : formData.phone.length > 5 && !phoneError ? 'border-green-500/50 focus:border-green-500' : 'border-gray-300 focus:border-brand-500/50'}`}
                placeholder="0412 345 678"
              />
              {phoneError
                ? <p className="text-red-700 text-xs mt-1">⚠ {phoneError}</p>
                : formData.phone.length > 5 && !phoneError
                  ? <p className="text-green-700 text-xs mt-1">✓ Valid mobile number</p>
                  : <p className="text-slate-500 text-xs mt-1">Australian mobile numbers only (04XX XXX XXX)</p>
              }
            </div>
            {[['email','Email','email','john@example.com','email']].map(([f,l,t,p,ac]) => (
              <div key={f}>
                <label className="block text-xs font-semibold text-brand-700 mb-1">{l} *</label>
                <input type={t} required autoComplete={ac} value={formData[f]} onChange={e => setFormData(prev => ({...prev, [f]: e.target.value}))} className="w-full bg-white border border-gray-300 rounded-lg px-3 py-2 text-sm text-slate-900 focus:outline-none focus:border-brand-500/50 placeholder-slate-400" placeholder={p} />
                {f === 'phone' && <p className="text-slate-500 text-xs mt-0.5">This is your username for login</p>}
              </div>
            ))}

            <label className="flex items-start gap-3 bg-brand-50 border border-brand-100 rounded-lg px-3 py-3 cursor-pointer">
              <input type="checkbox" required checked={!!formData.over18} onChange={e => setFormData(p => ({...p, over18: e.target.checked}))} className="mt-0.5 w-5 h-5 accent-brand-700 flex-shrink-0" />
              <span className="text-sm text-slate-800"><span className="font-semibold">I'm 18 or over</span><span className="block text-xs text-slate-500 mt-0.5">Punting Club is for adults only.</span></span>
            </label>

            <button type="submit" className="w-full bg-brand-700 hover:bg-brand-800 text-white font-bold py-3 rounded-xl transition-all text-sm">
              Next
            </button>
              </>
            )}
            {signupStep === 2 && (
              <>
            <button type="button" onClick={() => { setSignupStep(1); setApiError(null); }} className="text-sm font-semibold text-slate-600 hover:text-slate-900 flex items-center gap-1">
              <ChevronLeft className="w-4 h-4" /> Back
            </button>
            {/* Toggle (hidden when they came from an invite link: they're joining) */}
            {!arrivedByInvite && <div className="flex gap-2 p-1 bg-gray-100 rounded-lg">
              {[['create','Create Team'],['join','Join Team']].map(([m,l]) => (
                <button key={m} type="button" onClick={() => setSignupMode(m)} className={`flex-1 py-2 rounded-md text-xs font-bold transition-all ${signupMode === m ? 'bg-brand-600 text-white' : 'text-slate-600 hover:text-slate-900'}`}>{l}</button>
              ))}
            </div>}

            {signupMode === 'create' && (
              <>
                <div>
                  <label className="block text-xs font-semibold text-brand-700 mb-1">Team Name *</label>
                  <input type="text" required value={formData.teamName} onChange={e => setFormData(p => ({...p, teamName: e.target.value}))} className="w-full bg-white border border-gray-300 rounded-lg px-3 py-2 text-sm text-slate-900 focus:outline-none focus:border-brand-500/50 placeholder-slate-400" placeholder="The Legends" />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-brand-700 mb-1.5">Buy-In Payment</label>
                  <div className="grid grid-cols-2 gap-2">
                    {[['captain', signupBuyIn ? `Captain pays the full $${signupBuyIn.toLocaleString('en-AU')}` : 'Captain pays the full buy-in'],['split','Split between members']].map(([v,l]) => (
                      <button key={v} type="button" onClick={() => setFormData(p => ({...p, buyInMode: v}))} className={`p-3 rounded-lg border text-left text-xs transition-all ${formData.buyInMode === v ? 'border-brand-500 bg-brand-500/15 text-brand-700' : 'border-gray-300 text-slate-600 hover:border-gray-400'}`}>
                        <div className="font-bold mb-0.5 flex items-center gap-1.5">{v === 'captain' ? <><Crown className="w-3.5 h-3.5 text-gold-600" /> Captain Pays</> : <><Users className="w-3.5 h-3.5" /> Split</>}</div>
                        <div className="text-slate-500 text-xs">{l}</div>
                      </button>
                    ))}
                  </div>
                </div>
              </>
            )}

            {signupMode === 'join' && (
              <div>
                <label className="block text-xs font-semibold text-brand-700 mb-1">Team Code *</label>
                <input type="text" required value={formData.teamCode} onChange={e => setFormData(p => ({...p, teamCode: e.target.value.toUpperCase()}))} className="w-full bg-white border border-gray-300 rounded-lg px-3 py-2 text-sm text-slate-900 focus:outline-none focus:border-brand-500/50 placeholder-slate-400 tracking-widest" placeholder="ABC123" maxLength={6} />
                {teamPreviewCard ? <div className="mt-2">{teamPreviewCard}</div> : <p className="text-slate-500 text-xs mt-0.5">Ask your captain for this code</p>}
              </div>
            )}

            {/* Competition — public dropdown + private code entry */}
            {signupMode === 'create' && (
              <div className="space-y-2">
                <label className="block text-xs font-semibold text-brand-700">
                  Competition *
                </label>
                {/* Public competitions dropdown */}
                {openCompetitions(activeCompetitions).filter(c => !c.is_private).length > 0 && (
                  <select
                    value={formData.competitionCode}
                    onChange={e => { setFormData(p => ({...p, competitionCode: e.target.value})); setPrivateCompLookup(null); setPrivateCompLookupError(null); }}
                    className="w-full bg-white border border-gray-300 rounded-lg px-3 py-2.5 text-sm text-slate-900 focus:outline-none focus:border-brand-500/50"
                  >
                    <option value="">— Choose a competition —</option>
                    {openCompetitions(activeCompetitions).filter(c => !c.is_private).map(c => (
                      <option key={c.code} value={c.code}>
                        {c.name} · {c.pub} · {c.weeks}wks · ${c.buy_in?.toLocaleString()} buy-in
                      </option>
                    ))}
                  </select>
                )}
                {formData.competitionCode && (() => {
                  const sel = activeCompetitions.find(c => c.code === formData.competitionCode);
                  return sel ? (
                    <div className="bg-brand-500/10 border border-brand-500/20 rounded-lg px-3 py-2">
                      <p className="text-brand-700 text-xs font-semibold">✓ Joining: {sel.name}</p>
                      <p className="text-slate-500 text-xs mt-0.5">{sel.pub} · {sel.weeks} weeks · Buy-in: ${sel.buy_in?.toLocaleString()}</p>
                    </div>
                  ) : null;
                })()}
                {/* Private competition code entry */}
                <div>
                  <label className="block text-xs text-slate-500 mb-1">Have a private competition code?</label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={formData.privateCompCode || ''}
                      onChange={e => { setFormData(p => ({...p, privateCompCode: e.target.value.toUpperCase(), competitionCode: ''})); setPrivateCompLookup(null); setPrivateCompLookupError(null); }}
                      className="flex-1 bg-white border border-gray-300 rounded-lg px-3 py-2 text-sm text-slate-900 focus:outline-none focus:border-brand-500/50 placeholder-slate-400 tracking-widest"
                      placeholder="PRIV-CODE"
                      maxLength={10}
                    />
                    <button
                      type="button"
                      disabled={!formData.privateCompCode || privateCompLookupLoading}
                      onClick={async () => {
                        setPrivateCompLookupLoading(true);
                        setPrivateCompLookupError(null);
                        setPrivateCompLookup(null);
                        try {
                          const comp = await apiGetCompetitionByCode(formData.privateCompCode);
                          if (!comp.is_private) { setPrivateCompLookupError('This is a public competition — select it from the dropdown above.'); return; }
                          setPrivateCompLookup(comp);
                          setFormData(p => ({...p, competitionCode: comp.code}));
                        } catch (err) {
                          setPrivateCompLookupError(err.message || 'Code not found');
                        } finally {
                          setPrivateCompLookupLoading(false);
                        }
                      }}
                      className="bg-brand-500/20 border border-brand-500/40 text-brand-700 px-3 py-2 rounded-lg text-xs font-semibold disabled:opacity-40"
                    >{privateCompLookupLoading ? '...' : 'Find'}</button>
                  </div>
                  {privateCompLookupError && <p className="text-red-700 text-xs mt-1">✗ {privateCompLookupError}</p>}
                  {privateCompLookup && (
                    <div className="mt-2 bg-purple-500/10 border border-purple-500/30 rounded-lg px-3 py-2">
                      <p className="text-purple-700 text-xs font-semibold">🔒 Private: {privateCompLookup.name}</p>
                      <p className="text-slate-500 text-xs mt-0.5">{privateCompLookup.pub} · {privateCompLookup.weeks} weeks · Buy-in: ${privateCompLookup.buy_in?.toLocaleString()}</p>
                    </div>
                  )}
                </div>
                {!formData.competitionCode && openCompetitions(activeCompetitions).filter(c => !c.is_private).length === 0 && !privateCompLookup && (
                  <div className="bg-white border border-gray-300 rounded-lg px-3 py-2.5 text-slate-600 text-sm">
                    No public competitions available — enter a private code above or contact your pub/admin
                  </div>
                )}
              </div>
            )}

            {!oauthPending && (
            <div className="border-t border-gray-300 pt-3 space-y-3">
              <div>
                <label className="block text-xs font-semibold text-brand-700 mb-1">Password *</label>
                <PasswordInput required minLength={8} value={formData.password} onChange={e => setFormData(p => ({...p, password: e.target.value}))} autoComplete="new-password" className="w-full bg-white border border-gray-300 rounded-lg px-3 py-2 text-sm text-slate-900 focus:outline-none focus:border-brand-500/50 placeholder-slate-400" placeholder="Min 8 characters" />
                <PasswordStrength value={formData.password} />
              </div>
            </div>
            )}

            {signupMode === 'create' && signupBuyIn && (
              <div className="bg-brand-500/10 border border-brand-500/20 rounded-lg p-3 text-xs text-slate-700">
                <strong className="text-brand-700">Buy-in:</strong> ${signupBuyIn.toLocaleString('en-AU')} per team
              </div>
            )}

            <button type="submit" disabled={apiLoading} className="w-full bg-brand-700 hover:bg-brand-800 text-white font-bold py-3 rounded-xl transition-all text-sm disabled:opacity-60 flex items-center justify-center gap-2">
              {apiLoading
                ? <><Loader2 className="w-4 h-4 animate-spin" /> {signupMode === 'create' ? 'Creating...' : 'Joining...'}</>
                : signupMode === 'create' ? 'Create Team & Register' : 'Request to Join Team'}
            </button>
              </>
            )}
          </form>
        </Modal>
      )}

      {/* INVITE */}
      {showInviteModal && (
        <Modal title={`Invite to ${myTeamName || 'your team'}`} onClose={() => setShowInviteModal(false)}>
          <div className="p-5 space-y-4">
            <p className="text-slate-600 text-sm leading-relaxed">Anyone with the link can ask to join. {viewedRole === 'captain' ? 'You approve' : 'Your captain approves'} each person before they're in.</p>
            {teamFinalised && viewedRole === 'captain' && (
              <p className="bg-amber-50 border border-amber-200 text-amber-900 rounded-xl px-3.5 py-2.5 text-xs leading-relaxed">Your team is already finalised. After you approve someone new, re-open the team and finalise it again so the deposits are split between everyone.</p>
            )}
            <button
              type="button"
              onClick={async () => {
                const how = await shareOrCopy({ title: 'Join my Punting Club team', text: inviteText, url: shareableLink }).catch(() => null);
                if (how === 'copied') showToast('Invite copied. Paste it into a message.', 'success');
              }}
              className="w-full h-14 rounded-2xl bg-gold-500 hover:bg-gold-400 text-brand-950 font-extrabold text-base flex items-center justify-center gap-2"
            >
              <Share2 className="w-5 h-5" /> Share invite link
            </button>
            <div className="grid grid-cols-2 gap-2.5">
              <a href={whatsappUrl(`${inviteText} ${shareableLink}`)} target="_blank" rel="noopener noreferrer" className="h-14 rounded-2xl border border-gray-200 bg-white hover:bg-gray-50 text-slate-900 text-sm font-semibold flex items-center justify-center gap-2">
                <MessageCircle className="w-5 h-5 text-green-700" /> WhatsApp
              </a>
              <a href={smsUrl(`${inviteText} ${shareableLink}`)} className="h-14 rounded-2xl border border-gray-200 bg-white hover:bg-gray-50 text-slate-900 text-sm font-semibold flex items-center justify-center gap-2">
                <MessageSquare className="w-5 h-5 text-blue-700" /> Messages
              </a>
            </div>
            <div className="flex items-center gap-2 bg-gray-100 rounded-xl pl-3.5 pr-1.5 py-1.5">
              <span className="flex-1 min-w-0 truncate text-sm text-slate-700">{shareableLink.replace(/^https?:\/\//, '')}</span>
              <button type="button" onClick={() => { navigator.clipboard?.writeText(shareableLink); showToast('Invite link copied', 'success'); }} className="h-10 px-4 rounded-lg bg-brand-800 hover:bg-brand-700 text-white text-sm font-bold">Copy</button>
            </div>
            <div className="flex items-center justify-between text-sm text-slate-600">
              <span>Or tell them the team code</span>
              <span className="font-display text-2xl font-bold tracking-[0.15em] text-slate-900">{inviteCode}</span>
            </div>
          </div>
        </Modal>
      )}

      {/* BETTING ORDER */}
      {showOrderModal && (
        <Modal title="How your team bets" onClose={() => setShowOrderModal(false)}>
          <div className="p-5 space-y-4">
            <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="How your team bets">
              {[[false, 'Take turns', 'One person bets each week, in order'], [true, 'Anyone can bet', 'Whoever is free places the bet']].map(([v, title, sub]) => (
                <button key={title} type="button" role="radio" aria-checked={anyoneCanBet === v} onClick={() => { if (anyoneCanBet !== v) saveAnyoneCanBet(v); }}
                  className={`text-left rounded-xl border p-3 transition-colors ${anyoneCanBet === v ? 'border-brand-700 bg-brand-50 ring-1 ring-brand-700' : 'border-gray-300 bg-white hover:bg-gray-50'}`}>
                  <span className="block text-sm font-bold text-slate-900">{title}</span>
                  <span className="block text-xs text-slate-500 mt-0.5">{sub}</span>
                </button>
              ))}
            </div>
            {anyoneCanBet ? (
              <p className="text-slate-600 text-sm">Anyone with betting rights can place the team's bet each week, up to the weekly limit. Teammates are told when a bet goes in.</p>
            ) : (<>
            <p className="text-slate-600 text-sm">Set the order for who places the bet each week. Use the arrows to reorder.</p>
            <div className="space-y-2">
              {bettingOrder.map((entry, i) => (
                <div key={entry.user_id} className="flex items-center gap-3 bg-gray-50 border border-gray-300 rounded-lg px-3 py-2.5">
                  <span className="text-brand-700 font-bold text-sm w-6">{i+1}.</span>
                  <span className="flex-1 text-sm font-semibold">{entry.name}</span>
                  <div className="flex gap-1">
                    <button onClick={() => setBettingOrder(prev => { const a = [...prev]; if (i > 0) [a[i-1],a[i]] = [a[i],a[i-1]]; return a; })} disabled={i === 0} className="text-slate-500 hover:text-brand-800 disabled:opacity-20 px-1.5 py-1 text-xs">↑</button>
                    <button onClick={() => setBettingOrder(prev => { const a = [...prev]; if (i < a.length-1) [a[i],a[i+1]] = [a[i+1],a[i]]; return a; })} disabled={i === bettingOrder.length-1} className="text-slate-500 hover:text-brand-800 disabled:opacity-20 px-1.5 py-1 text-xs">↓</button>
                  </div>
                </div>
              ))}
            </div>
            <div className="bg-white border border-gray-300 rounded-lg p-3 text-xs text-slate-600">
              <strong className="text-brand-700">Note:</strong> Only members with "Can Bet" permission will appear. Change roles in the Members section.
            </div>
            <button onClick={async () => { try { await apiSaveBettingOrder(currentTeamId, bettingOrder.map(e => e.user_id)); showToast('Betting order saved!', 'success'); setShowOrderModal(false); } catch(e) { showToast(`Could not save the betting order: ${e.message}`, 'error'); } }} className="w-full bg-brand-700 hover:bg-brand-600 text-white font-bold py-2.5 rounded-xl text-sm">Save Order</button>
            </>)}
          </div>
        </Modal>
      )}

      {/* FINALISE TEAM MODAL */}
      {showFinaliseModal && (
        <Modal title="Finalise Team Roster" onClose={() => setShowFinaliseModal(false)}>
          <div className="p-5 space-y-4">

            {/* What finalising does */}
            <div className="bg-brand-500/10 border border-brand-500/20 rounded-xl p-4 flex gap-3">
              
              <div>
                <p className="font-bold text-brand-700 text-sm mb-1">What does finalising do?</p>
                <ul className="text-slate-600 text-xs space-y-1">
                  <li>• Locks in the current member count</li>
                  <li>• Calculates the equal deposit amount per member</li>
                  <li>• Allows you to track who has paid</li>
                  <li>• You can re-open and recalculate if membership changes</li>
                </ul>
              </div>
            </div>

            {/* Current roster summary */}
            <div className="bg-white border border-gray-300 rounded-xl p-4">
              <p className="text-xs text-slate-500 uppercase tracking-wider mb-3">Current Roster</p>
              <div className="space-y-1.5">
                {teamMembers.map(m => (
                  <div key={m.phone} className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <div className="w-5 h-5 rounded-full bg-brand-500/20 flex items-center justify-center text-brand-700 text-xs font-bold">{m.name.charAt(0)}</div>
                      <span className="text-sm">{m.name}</span>
                      <PermissionBadge role={m.role} />
                    </div>
                    <span className={`text-xs font-semibold ${m.depositPaid ? 'text-green-700' : 'text-red-700'}`}>
                      {m.depositPaid ? '✓ Confirmed' : '⚠ Unconfirmed'}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* Deposit calculation preview */}
            <div className="bg-green-50 border border-green-500/30 rounded-xl p-4">
              <p className="text-xs text-slate-500 uppercase tracking-wider mb-3">Deposit Calculation Preview</p>
              {(() => {
                const totalBuyIn = teamBuyIn();
                const confirmedMembers = activeMembers().filter(m => m.depositPaid).length;
                const allMembers = Math.max(1, activeMembers().length);
                const perMemberAll = Math.ceil(totalBuyIn / allMembers);
                const perMemberConfirmed = confirmedMembers > 0 ? Math.ceil(totalBuyIn / confirmedMembers) : totalBuyIn;
                return (
                  <div className="space-y-2">
                    <div className="flex justify-between text-sm">
                      <span className="text-slate-600">Total buy-in:</span>
                      <span className="font-bold text-slate-900">${totalBuyIn.toLocaleString()}</span>
                    </div>
                    <div className="flex justify-between text-sm">
                      <span className="text-slate-600">Total members:</span>
                      <span className="font-bold text-slate-900">{allMembers}</span>
                    </div>
                    <div className="flex justify-between text-sm">
                      <span className="text-slate-600">Deposit confirmed:</span>
                      <span className="font-bold text-slate-900">{confirmedMembers}</span>
                    </div>
                    <div className="border-t border-gray-300 pt-2 mt-2">
                      <div className="flex justify-between">
                        <span className="text-slate-600 text-sm">Per member (all {allMembers}):</span>
                        <span className="font-black text-brand-700 text-lg">${perMemberAll.toLocaleString()}</span>
                      </div>
                      {confirmedMembers !== allMembers && (
                        <div className="flex justify-between mt-1">
                          <span className="text-slate-500 text-xs">Per member (confirmed {confirmedMembers} only):</span>
                          <span className="font-bold text-green-700">${perMemberConfirmed.toLocaleString()}</span>
                        </div>
                      )}
                    </div>
                    <p className="text-slate-500 text-xs mt-1">* Calculated on all {allMembers} members. Update deposit status below if needed before finalising.</p>
                  </div>
                );
              })()}
            </div>

            {/* Warning if unconfirmed members */}
            {teamMembers.some(m => !m.depositPaid) && (
              <div className="bg-brand-500/10 border border-brand-500/20 rounded-lg p-3 flex gap-2">
                <AlertCircle className="w-4 h-4 text-brand-700 flex-shrink-0 mt-0.5" />
                <p className="text-brand-700 text-xs">{teamMembers.filter(m => !m.depositPaid).length} member(s) not yet confirmed. You can still finalise — the deposit will be split equally across <strong>all</strong> members regardless.</p>
              </div>
            )}

            <div className="flex gap-3">
              <button onClick={() => setShowFinaliseModal(false)} className="flex-1 border border-gray-300 text-slate-600 py-2.5 rounded-xl text-sm font-semibold">Cancel</button>
              <button onClick={finaliseTeam} className="flex-1 bg-gold-500 hover:bg-gold-400 text-brand-950 font-black py-2.5 rounded-xl text-sm flex items-center justify-center gap-2">
                <CheckCircle className="w-4 h-4" />Confirm & Finalise
              </button>
            </div>
          </div>
        </Modal>
      )}

      {/* BET ANALYZER */}
      {showBetAnalyzer && (
        <Modal title="Submit this week’s bet" maxWidth="max-w-2xl" onClose={() => { setShowBetAnalyzer(false); resetBetAnalyzer(); }}>
          <div className="p-4 space-y-4">
            {!analyzedBet ? (() => {
              // Show what's left before anyone goes to the trouble of uploading a slip.
              const sheetBudget = myTeamData ? betBudgetFor(myTeamData) : null;
              const limitUsed = !!sheetBudget && sheetBudget.leftCents <= 0;
              return (
              <>
                {sheetBudget ? (
                  <BetBudget budget={sheetBudget} teamName={myTeamName ? `Submitting for ${myTeamName}` : null} nextCutoff={nextWedCutoff} />
                ) : myTeamName && (
                  <div className="flex items-center gap-2 bg-brand-500/10 border border-brand-500/20 rounded-lg px-3 py-2">
                    <Users className="w-4 h-4 text-brand-700 flex-shrink-0" />
                    <span className="text-sm text-brand-700">Submitting for <strong className="text-brand-700">{myTeamName}</strong></span>
                  </div>
                )}
                {!limitUsed && (<>
                <div className="border-2 border-dashed border-brand-200 bg-brand-50/60 rounded-2xl p-3 sm:p-4">
                  <input ref={fileInputRef} type="file" multiple accept="image/*" onChange={handleImageUpload} className="hidden" />
                  <input ref={cameraInputRef} type="file" accept="image/*" capture="environment" onChange={handleImageUpload} className="hidden" />
                  <div className="grid grid-cols-2 gap-3">
                    <button type="button" onClick={() => cameraInputRef.current?.click()} className="bg-white border border-brand-100 hover:border-brand-300 rounded-xl py-4 px-2 flex flex-col items-center gap-2 font-semibold text-sm text-brand-800">
                      <span className="w-10 h-10 rounded-xl bg-brand-700 text-white flex items-center justify-center"><Camera className="w-5 h-5" /></span>
                      Take photo
                    </button>
                    <button type="button" onClick={() => fileInputRef.current?.click()} className="bg-white border border-brand-100 hover:border-brand-300 rounded-xl py-4 px-2 flex flex-col items-center gap-2 font-semibold text-sm text-brand-800">
                      <span className="w-10 h-10 rounded-xl bg-brand-700 text-white flex items-center justify-center"><ImageIcon className="w-5 h-5" /></span>
                      Choose screenshots
                    </button>
                  </div>
                  <p className="text-slate-500 text-xs mt-3 text-center">Up to {MAX_IMAGES} images · bets close {formatCutoff(nextWedCutoff)}</p>
                </div>
                {uploadedImages.length > 0 && (
                  <div className="grid grid-cols-2 gap-3">
                    {uploadedImages.map((img, i) => (
                      <div key={i} className="relative rounded-xl overflow-hidden border border-gray-300">
                        <img src={img.src} alt={`Slip ${i+1}`} className="w-full h-28 object-cover" />
                        <button onClick={() => setUploadedImages(p => p.filter((_,j) => j !== i))} className="absolute top-1.5 right-1.5 bg-red-600/80 hover:bg-red-700 text-white p-1 rounded-full"><X className="w-3 h-3" /></button>
                      </div>
                    ))}
                  </div>
                )}
                <button onClick={analyzeBetSlips} disabled={analyzing || !uploadedImages.length} className="w-full bg-brand-700 hover:bg-brand-800 disabled:from-gray-300 disabled:to-gray-300 text-white disabled:text-gray-500 font-bold py-3 rounded-xl transition-all text-sm">
                  {analyzing ? <><Loader2 className="w-4 h-4 animate-spin inline mr-1.5" />Analyzing… (10–15 seconds)</> : 'Analyze Bet Slip'}
                </button>
                </>)}
              </>
              );
            })() : (
              <>
                <div className="bg-green-50 border border-green-500/40 rounded-xl px-4 py-3 flex items-center gap-3">
                  <div className="w-8 h-8 bg-green-500 rounded-full flex items-center justify-center text-sm font-bold flex-shrink-0">✓</div>
                  <div>
                    <p className="text-green-700 font-bold text-sm">Analysis Complete</p>
                    <p className="text-green-300/60 text-xs">Review the details below, then submit.</p>
                  </div>
                </div>
                <BetSlipCard bet={{ ...analyzedBet, type: analyzedBet.betType, overallStatus: 'pending' }} />
                {/* Bookmaker and their bet reference, read from the slip. Kept with the slip photo for disputes. */}
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="slip-bookmaker" className="block text-xs font-semibold text-brand-700 mb-1.5">Bookmaker</label>
                    <input id="slip-bookmaker" value={analyzedBet.bookmaker || ''} maxLength={40} placeholder="e.g. TAB"
                      onChange={e => setAnalyzedBet(b => ({ ...b, bookmaker: e.target.value }))}
                      className="w-full bg-white border border-gray-300 rounded-lg px-3 py-2.5 text-sm text-slate-900 focus:outline-none focus:border-brand-500/50" />
                  </div>
                  <div>
                    <label htmlFor="slip-ref" className="block text-xs font-semibold text-brand-700 mb-1.5">Bet reference</label>
                    <input id="slip-ref" value={analyzedBet.betReference || ''} maxLength={60} placeholder="From the slip"
                      onChange={e => setAnalyzedBet(b => ({ ...b, betReference: e.target.value }))}
                      className="w-full bg-white border border-gray-300 rounded-lg px-3 py-2.5 text-sm text-slate-900 font-mono focus:outline-none focus:border-brand-500/50" />
                  </div>
                  <p className="col-span-2 text-[11px] text-slate-500 -mt-1">We keep your slip photo with the bet so a disputed result can be checked. Only your team and the club can see it.</p>
                </div>
                {(() => {
                  const myTeams = leaderboardTeams.filter(t => currentUser?.allTeamIds?.includes(t.id) || t.team === myTeamName);
                  const selectedTeam = myTeams.find(t => t.team === selectedTeamForBet);
                  const teamBudget = selectedTeam ? betBudgetFor(selectedTeam) : null;
                  const stakeCents = Math.round(parseFloat(String(analyzedBet?.stake || '0').replace(/[^0-9.]/g, '')) * 100) || 0;
                  const over = !!teamBudget && stakeCents > teamBudget.leftCents;
                  return (
                    <div>
                      <label className="block text-xs font-semibold text-brand-700 mb-1.5">Submit for team *</label>
                      <select value={selectedTeamForBet} onChange={e => setSelectedTeamForBet(e.target.value)} className="w-full bg-white border border-gray-300 rounded-lg px-3 py-2.5 text-sm text-slate-900 focus:outline-none focus:border-brand-500/50">
                        <option value="">Choose a team…</option>
                        {myTeams.map(t => <option key={t.team} value={t.team}>{t.team}</option>)}
                      </select>
                      {teamBudget && (
                        <div className={`mt-2 rounded-lg px-3 py-2 text-xs ${over ? 'bg-red-50 border border-red-200 text-red-700' : 'bg-gray-50 border border-gray-200 text-slate-600'}`}>
                          {over ? (
                            <span><strong>Over the limit.</strong> This slip is {money(stakeCents)} but {selectedTeam.team} has {money(teamBudget.leftCents)} left this week.</span>
                          ) : (
                            <span className="flex items-center justify-between gap-2">
                              <span>{money(teamBudget.leftCents)} left this week</span>
                              <span className="font-semibold tabular-nums">{money(teamBudget.leftCents - stakeCents)} left after this bet</span>
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })()}
                <div className="flex gap-3">
                  <button onClick={resetBetAnalyzer} disabled={submittingBet} className="flex-1 border border-brand-500/40 hover:bg-brand-500/10 disabled:opacity-60 text-brand-700 font-bold py-2.5 rounded-xl text-sm">Upload New</button>
                  <button onClick={() => submitBet()} disabled={submittingBet} aria-busy={submittingBet} className="flex-1 bg-gold-500 hover:bg-gold-400 disabled:opacity-60 disabled:cursor-wait text-brand-950 font-bold py-2.5 rounded-xl text-sm">{submittingBet ? 'Saving…' : 'Submit Bet ✓'}</button>
                </div>
              </>
            )}
          </div>
        </Modal>
      )}



      {/* ── ADMIN LOGIN MODAL ─────────────────────────────────────────────── */}
      {showAdminLogin && (
        <Modal title="Admin Access" onClose={() => { setShowAdminLogin(false); setAdminLoginId(''); setAdminLoginPw(''); }}>
          <form onSubmit={handleAdminLogin} className="p-5 space-y-4">
            <div className="bg-red-50 border border-red-500/20 rounded-xl p-3 flex items-center gap-2">
              <Shield className="w-4 h-4 text-red-700 flex-shrink-0" />
              <p className="text-red-300/80 text-xs">Restricted access. All logins are audited.</p>
            </div>
            <div>
              <label className="block text-xs font-semibold text-brand-700 mb-1.5">Admin ID</label>
              <input type="text" required value={adminLoginId} onChange={e => setAdminLoginId(e.target.value)} className="w-full bg-white border border-gray-300 rounded-lg px-3 py-2.5 text-sm text-slate-900 focus:outline-none focus:border-red-500/50 placeholder-slate-400" placeholder="Admin ID" autoComplete="off" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-brand-700 mb-1.5">Password</label>
              <PasswordInput required value={adminLoginPw} onChange={e => setAdminLoginPw(e.target.value)} autoComplete="current-password" className="w-full bg-white border border-gray-300 rounded-lg px-3 py-2.5 text-sm text-slate-900 focus:outline-none focus:border-red-500/50 placeholder-slate-400" placeholder="Admin password" />
            </div>
            <button type="submit" className="w-full bg-gradient-to-r from-red-600 to-red-700 hover:from-red-700 hover:to-red-800 text-white font-bold py-2.5 rounded-xl transition-all text-sm flex items-center justify-center gap-2">
              <Shield className="w-4 h-4"/>Login to Admin Panel
            </button>
          </form>
        </Modal>
      )}

      {/* ── CREATE / JOIN TEAM MODAL ──────────────────────────────────────── */}
      {showCreateTeamModal && (
        <div className="fixed inset-0 bg-brand-950/60 backdrop-blur-sm z-[80] flex items-center justify-center p-4">
          <div className="bg-white text-slate-900 border border-brand-500/40 rounded-2xl w-full max-w-md shadow-2xl">
            {/* Header */}
            <div className="flex items-center justify-between px-6 py-4 border-b border-gray-300">
              <h2 className="text-lg font-bold text-slate-900">{teamModalTab === 'create' ? 'Start a Team' : 'Join a Team'}</h2>
              <button onClick={() => { setShowCreateTeamModal(false); setPrivateCompLookup(null); setPrivateCompLookupError(null); }} className="text-slate-500 hover:text-slate-900"><X className="w-5 h-5" /></button>
            </div>

            {/* Tabs */}
            <div className="flex border-b border-gray-300">
              {[['create','Create New'],['join','Join Existing']].map(([tab, label]) => (
                <button key={tab} onClick={() => { setTeamModalTab(tab); setCreateTeamError(null); setJoinTeamError(null); setJoinTeamSuccess(null); }}
                  className={`flex-1 py-3 text-sm font-semibold transition-colors ${teamModalTab === tab ? 'text-brand-700 border-b-2 border-brand-500' : 'text-slate-500 hover:text-slate-800'}`}
                >{label}</button>
              ))}
            </div>

            {/* ── Create tab ── */}
            {teamModalTab === 'create' && (
              <form onSubmit={handleCreateAdditionalTeam} className="px-6 py-5 space-y-4">
                {createTeamError && (
                  <div className="bg-red-500/10 border border-red-500/30 rounded-lg px-3 py-2 text-red-700 text-sm">{createTeamError}</div>
                )}

                <div>
                  <label className="block text-xs font-semibold text-brand-700 mb-1">Team Name *</label>
                  <input
                    type="text"
                    value={createTeamForm.teamName}
                    onChange={e => setCreateTeamForm(p => ({ ...p, teamName: e.target.value }))}
                    className="w-full bg-white border border-gray-300 rounded-lg px-3 py-2.5 text-sm text-slate-900 focus:outline-none focus:border-brand-500/50 placeholder-slate-400"
                    placeholder="e.g. The Golden Eagles"
                    maxLength={50}
                    required
                  />
                  {currentUser?.teamName && (
                    <p className="text-xs text-slate-500 mt-1">
                      Pick a new name, or reuse your old one: <button type="button" className="text-brand-700 hover:underline" onClick={() => setCreateTeamForm(p => ({ ...p, teamName: currentUser.teamName }))}>{currentUser.teamName}</button>
                    </p>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-semibold text-brand-700 mb-1">Competition *</label>
                  {openCompetitions(activeCompetitions).filter(c => !c.is_private).length > 0 ? (
                    <>
                      <select
                        value={createTeamForm.competitionCode}
                        onChange={e => { setCreateTeamForm(p => ({ ...p, competitionCode: e.target.value, privateCompCode: '' })); setPrivateCompLookup(null); setPrivateCompLookupError(null); }}
                        className="w-full bg-white border border-gray-300 rounded-lg px-3 py-2.5 text-sm text-slate-900 focus:outline-none focus:border-brand-500/50"
                      >
                        <option value="">— Choose a competition —</option>
                        {openCompetitions(activeCompetitions).filter(c => !c.is_private).map(c => (
                          <option key={c.code} value={c.code}>
                            {c.name} · {c.pub} · {c.weeks}wks · ${c.buy_in?.toLocaleString()} buy-in
                          </option>
                        ))}
                      </select>
                      {createTeamForm.competitionCode && !privateCompLookup && (() => {
                        const sel = activeCompetitions.find(c => c.code === createTeamForm.competitionCode);
                        return sel ? (
                          <div className="mt-2 bg-brand-500/10 border border-brand-500/20 rounded-lg px-3 py-2">
                            <p className="text-brand-700 text-xs font-semibold">✓ Joining: {sel.name}</p>
                            <p className="text-slate-500 text-xs mt-0.5">{sel.pub} · {sel.weeks} weeks · Buy-in: ${sel.buy_in?.toLocaleString()}</p>
                          </div>
                        ) : null;
                      })()}
                    </>
                  ) : (
                    <div className="bg-white border border-gray-300 rounded-lg px-3 py-2.5 text-slate-600 text-sm">No public competitions available</div>
                  )}
                  <div className="mt-3">
                    <label className="block text-xs text-slate-500 mb-1">Have a private competition code?</label>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={createTeamForm.privateCompCode || ''}
                        onChange={e => { setCreateTeamForm(p => ({ ...p, privateCompCode: e.target.value.toUpperCase(), competitionCode: '' })); setPrivateCompLookup(null); setPrivateCompLookupError(null); }}
                        className="flex-1 bg-white border border-gray-300 rounded-lg px-3 py-2 text-sm text-slate-900 focus:outline-none focus:border-purple-500/50 placeholder-slate-400 uppercase"
                        placeholder="Enter code"
                        maxLength={10}
                      />
                      <button
                        type="button"
                        disabled={!createTeamForm.privateCompCode || privateCompLookupLoading}
                        onClick={async () => {
                          setPrivateCompLookupLoading(true);
                          setPrivateCompLookupError(null);
                          setPrivateCompLookup(null);
                          try {
                            const comp = await apiGetCompetitionByCode(createTeamForm.privateCompCode);
                            if (!comp.is_private) { setPrivateCompLookupError('This is a public competition — select it from the dropdown above.'); return; }
                            setPrivateCompLookup(comp);
                            setCreateTeamForm(p => ({ ...p, competitionCode: comp.code }));
                          } catch (err) {
                            setPrivateCompLookupError(err.message || 'Code not found');
                          } finally {
                            setPrivateCompLookupLoading(false);
                          }
                        }}
                        className="bg-purple-500/20 hover:bg-purple-500/30 border border-purple-500/40 text-purple-700 px-3 py-2 rounded-lg text-xs font-semibold disabled:opacity-40 transition-all"
                      >{privateCompLookupLoading ? '...' : 'Find'}</button>
                    </div>
                    {privateCompLookupError && <p className="text-red-700 text-xs mt-1">✗ {privateCompLookupError}</p>}
                    {privateCompLookup && (
                      <div className="mt-2 bg-purple-500/10 border border-purple-500/30 rounded-lg px-3 py-2">
                        <p className="text-purple-700 text-xs font-semibold">🔒 Private: {privateCompLookup.name}</p>
                        <p className="text-slate-500 text-xs mt-0.5">{privateCompLookup.pub} · {privateCompLookup.weeks} weeks · Buy-in: ${privateCompLookup.buy_in?.toLocaleString()}</p>
                      </div>
                    )}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-brand-700 mb-1">Buy-In Mode</label>
                  <div className="flex gap-2">
                    {[['split','Members split equally'],['captain','Captain pays all']].map(([val, label]) => (
                      <button key={val} type="button"
                        onClick={() => setCreateTeamForm(p => ({ ...p, buyInMode: val }))}
                        className={`flex-1 py-2 px-3 rounded-lg text-xs font-semibold border transition-all ${createTeamForm.buyInMode === val ? 'bg-brand-500/20 border-brand-500 text-brand-700' : 'bg-white border-gray-300 text-slate-500 hover:border-gray-400'}`}
                      >{label}</button>
                    ))}
                  </div>
                </div>

                <div className="bg-brand-500/10 border border-brand-500/20 rounded-lg px-3 py-2 text-xs text-slate-600">
                  You can be in up to <span className="text-slate-900 font-semibold">3 teams</span> per competition. Team names must be unique within each competition.
                </div>

                <button type="submit" disabled={createTeamLoading}
                  className="w-full bg-gold-500 hover:bg-gold-400 disabled:opacity-50 text-brand-950 font-bold py-3 rounded-xl text-sm transition-all">
                  {createTeamLoading ? 'Creating…' : 'Create Team'}
                </button>
              </form>
            )}

            {/* ── Join tab ── */}
            {teamModalTab === 'join' && (
              <form onSubmit={handleJoinExistingTeam} className="px-6 py-5 space-y-4">
                {joinTeamError && (
                  <div className="bg-red-500/10 border border-red-500/30 rounded-lg px-3 py-2 text-red-700 text-sm">{joinTeamError}</div>
                )}
                {joinTeamSuccess && (
                  <div className="bg-green-500/10 border border-green-500/30 rounded-lg px-3 py-2 text-green-700 text-sm">✓ {joinTeamSuccess}</div>
                )}

                <div>
                  <label className="block text-xs font-semibold text-brand-700 mb-1">Team Code *</label>
                  <input
                    type="text"
                    value={joinTeamCode}
                    onChange={e => setJoinTeamCode(e.target.value.toUpperCase())}
                    className="w-full bg-white border border-gray-300 rounded-lg px-3 py-2.5 text-sm text-slate-900 font-mono tracking-widest focus:outline-none focus:border-brand-500/50 placeholder-slate-400"
                    placeholder="e.g. ABC123"
                    maxLength={8}
                    autoComplete="off"
                    spellCheck={false}
                  />
                  {teamPreviewCard ? <div className="mt-2">{teamPreviewCard}</div> : <p className="text-slate-500 text-xs mt-1">Ask the team captain for their 6-character team code.</p>}
                </div>

                <div className="bg-brand-500/10 border border-brand-500/20 rounded-lg px-3 py-2 text-xs text-slate-600">
                  Your request will be <span className="text-brand-700 font-semibold">pending captain approval</span> before you can bet. You can be in up to <span className="text-slate-900 font-semibold">3 teams</span> per competition.
                </div>

                <button type="submit" disabled={joinTeamLoading || !!joinTeamSuccess}
                  className="w-full bg-gradient-to-r from-brand-500 to-brand-700 hover:from-brand-600 hover:to-brand-800 disabled:opacity-50 text-white font-bold py-3 rounded-xl text-sm transition-all">
                  {joinTeamLoading ? 'Sending request…' : joinTeamSuccess ? 'Request sent ✓' : 'Request to Join'}
                </button>

                {joinTeamSuccess && (
                  <button type="button" onClick={() => setShowCreateTeamModal(false)}
                    className="w-full border border-gray-300 text-slate-600 hover:text-slate-900 py-2 rounded-xl text-sm transition-colors">
                    Close
                  </button>
                )}
              </form>
            )}
          </div>
        </div>
      )}

      {/* ── TOAST NOTIFICATIONS ───────────────────────────────────────────── */}
      {/* Always mounted so screen readers announce new toasts (live region). */}
      {(
        <div role="status" aria-live="polite" className="fixed bottom-6 left-1/2 -translate-x-1/2 z-[300] flex flex-col-reverse gap-2 items-center w-full max-w-sm px-4 pointer-events-none">
          {toasts.map(t => (
            <div key={t.id} className={`pointer-events-auto w-full flex items-start gap-3 px-4 py-3 rounded-xl shadow-2xl text-sm font-semibold bc-toast
              ${t.type === 'success' ? 'bg-green-950/95 border border-green-500/50 text-green-200' :
                t.type === 'error'   ? 'bg-red-950/95 border border-red-500/50 text-red-200' :
                t.type === 'warning' ? 'bg-brand-950/95 border border-brand-500/50 text-brand-400' :
                'bg-slate-900/95 border border-white/15 text-gray-200'}`}>
              <span className="flex-shrink-0 mt-0.5">
                {t.type === 'success' ? '✓' : t.type === 'error' ? '✗' : t.type === 'warning' ? '⚠' : 'ℹ'}
              </span>
              <span className="flex-1 leading-snug">{t.message}</span>
              <button onClick={() => dismissToast(t.id)} aria-label="Dismiss notification" className="flex-shrink-0 -mr-1 -mt-0.5 p-0.5 opacity-60 hover:opacity-100 transition-opacity">
                <X className="w-4 h-4" />
              </button>
            </div>
          ))}
        </div>
      )}

      {/* PROFILE EDIT MODAL */}
      {showProfileModal && (
        <Modal title="My Profile" onClose={() => { setShowProfileModal(false); setProfileError(null); setProfileSuccess(null); }}>
          {/* Tabs */}
          <div className="flex border-b border-gray-300">
            {[['details', 'Personal Details'], ['password', 'Change Password']].map(([tab, label]) => (
              <button
                key={tab}
                onClick={() => { setProfileTab(tab); setProfileError(null); setProfileSuccess(null); }}
                className={`flex-1 py-3 text-sm font-semibold transition-colors ${profileTab === tab ? 'text-brand-700 border-b-2 border-brand-500' : 'text-slate-500 hover:text-slate-800'}`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="p-5">
            {/* Feedback */}
            {profileError && (
              <div className="mb-4 bg-red-500/10 border border-red-500/30 rounded-lg px-3 py-2.5 text-red-700 text-sm flex items-start gap-2">
                <span className="flex-shrink-0 mt-0.5">✗</span>{profileError}
              </div>
            )}
            {profileSuccess && (
              <div className="mb-4 bg-green-500/10 border border-green-500/30 rounded-lg px-3 py-2.5 text-green-700 text-sm flex items-center gap-2">
                <CheckCircle className="w-4 h-4 flex-shrink-0" />{profileSuccess}
              </div>
            )}

            {/* Personal Details Tab */}
            {profileTab === 'details' && (
              <form onSubmit={handleProfileSave} className="space-y-4">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-brand-700 mb-1">First Name *</label>
                    <input
                      type="text" required value={profileForm.firstName}
                      onChange={e => setProfileForm(p => ({ ...p, firstName: e.target.value }))}
                      className="w-full bg-white border border-gray-300 rounded-lg px-3 py-2 text-sm text-slate-900 focus:outline-none focus:border-brand-500/50 placeholder-slate-400"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-brand-700 mb-1">Last Name *</label>
                    <input
                      type="text" required value={profileForm.lastName}
                      onChange={e => setProfileForm(p => ({ ...p, lastName: e.target.value }))}
                      className="w-full bg-white border border-gray-300 rounded-lg px-3 py-2 text-sm text-slate-900 focus:outline-none focus:border-brand-500/50 placeholder-slate-400"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-brand-700 mb-1">Email</label>
                  <input
                    type="email" value={profileForm.email}
                    onChange={e => setProfileForm(p => ({ ...p, email: e.target.value }))}
                    className="w-full bg-white border border-gray-300 rounded-lg px-3 py-2 text-sm text-slate-900 focus:outline-none focus:border-brand-500/50 placeholder-slate-400"
                    placeholder="Optional"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-brand-700 mb-1">Date of Birth</label>
                    <input
                      type="date" value={profileForm.dob}
                      onChange={e => setProfileForm(p => ({ ...p, dob: e.target.value }))}
                      className="w-full bg-white border border-gray-300 rounded-lg px-3 py-2 text-sm text-slate-900 focus:outline-none focus:border-brand-500/50"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-brand-700 mb-1">Postcode</label>
                    <input
                      type="text" maxLength={10} value={profileForm.postcode}
                      onChange={e => setProfileForm(p => ({ ...p, postcode: e.target.value }))}
                      className="w-full bg-white border border-gray-300 rounded-lg px-3 py-2 text-sm text-slate-900 focus:outline-none focus:border-brand-500/50 placeholder-slate-400"
                      placeholder="2000"
                    />
                  </div>
                </div>
                <div className="pt-1">
                  <p className="text-slate-500 text-xs mb-3">Mobile number cannot be changed. Contact support if needed.</p>
                  <button
                    type="submit" disabled={profileSaving}
                    className="w-full bg-gold-500 hover:bg-gold-400 text-brand-950 font-bold py-2.5 rounded-lg transition-all disabled:opacity-60 flex items-center justify-center gap-2"
                  >
                    {profileSaving ? <><Loader2 className="w-4 h-4 animate-spin" /> Saving...</> : 'Save Changes'}
                  </button>
                </div>
              </form>
            )}

            {/* Change Password Tab */}
            {profileTab === 'password' && (
              <form onSubmit={handlePasswordChange} className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-brand-700 mb-1">Current Password *</label>
                  <PasswordInput
                    required value={pwForm.currentPassword}
                    onChange={e => setPwForm(p => ({ ...p, currentPassword: e.target.value }))}
                    className="w-full bg-white border border-gray-300 rounded-lg px-3 py-2.5 text-sm text-slate-900 focus:outline-none focus:border-brand-500/50 placeholder-slate-400"
                    placeholder="Enter your current password"
                    autoComplete="current-password"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-brand-700 mb-1">New Password *</label>
                  <PasswordInput
                    required minLength={8} value={pwForm.newPassword}
                    onChange={e => setPwForm(p => ({ ...p, newPassword: e.target.value }))}
                    autoComplete="new-password"
                    className="w-full bg-white border border-gray-300 rounded-lg px-3 py-2.5 text-sm text-slate-900 focus:outline-none focus:border-brand-500/50 placeholder-slate-400"
                    placeholder="Min 8 characters"
                  />
                  <PasswordStrength value={pwForm.newPassword} />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-brand-700 mb-1">Confirm New Password *</label>
                  <PasswordInput
                    required minLength={8} value={pwForm.confirmPassword}
                    onChange={e => setPwForm(p => ({ ...p, confirmPassword: e.target.value }))}
                    autoComplete="new-password"
                    className={`w-full bg-white border rounded-lg px-3 py-2.5 text-sm text-slate-900 focus:outline-none placeholder-slate-400 ${pwForm.confirmPassword ? (pwForm.newPassword === pwForm.confirmPassword ? 'border-green-500/50 focus:border-green-500' : 'border-red-500/50 focus:border-red-500') : 'border-gray-300 focus:border-brand-500/50'}`}
                    placeholder="Re-enter new password"
                  />
                  {pwForm.confirmPassword && (
                    pwForm.newPassword === pwForm.confirmPassword
                      ? <p className="text-green-700 text-xs mt-1">✓ Passwords match</p>
                      : <p className="text-red-700 text-xs mt-1">✗ Passwords don't match</p>
                  )}
                </div>
                <button
                  type="submit" disabled={profileSaving}
                  className="w-full bg-gold-500 hover:bg-gold-400 text-brand-950 font-bold py-2.5 rounded-lg transition-all disabled:opacity-60 flex items-center justify-center gap-2"
                >
                  {profileSaving ? <><Loader2 className="w-4 h-4 animate-spin" /> Updating...</> : 'Change Password'}
                </button>
              </form>
            )}
          </div>
        </Modal>
      )}

      {/* BET SUBMITTED CONFIRMATION */}
      {showBetResults && analyzedBet && (
        <div className="fixed inset-0 bg-white z-[100] overflow-y-auto">
          <div className="min-h-screen flex flex-col">
            <div className="bg-white border-b border-gray-300 px-4 py-4 flex justify-between items-center sticky top-0 z-10">
              <h1 className="text-xl font-black">Bet Submitted ✓</h1>
              <button onClick={() => { setShowBetResults(false); resetBetAnalyzer(); }} className="text-slate-600 hover:text-slate-900"><X className="w-6 h-6" /></button>
            </div>
            <div className="flex-1 p-4 max-w-2xl mx-auto w-full">
              <div className="bg-green-50 border-2 border-green-500/50 rounded-xl p-5 mb-5 flex items-center gap-4">
                <div className="w-12 h-12 bg-green-500 rounded-full flex items-center justify-center flex-shrink-0"><CheckCircle className="w-7 h-7 text-slate-900" /></div>
                <div>
                  <h2 className="text-xl font-bold text-green-700">Successfully Submitted!</h2>
                  <p className="text-green-300/70 text-sm">Bet submitted for <strong>{selectedTeamForBet}</strong></p>
                </div>
              </div>
              <BetSlipCard bet={{ ...analyzedBet, type: analyzedBet.betType, overallStatus: 'pending' }} />
              <div className="flex flex-col sm:flex-row gap-3 mt-5">
                <button onClick={() => { setShowBetResults(false); setShowBetAnalyzer(true); resetBetAnalyzer(); }} className="flex-1 border border-brand-500/40 text-brand-700 font-bold py-3 rounded-xl text-sm hover:bg-brand-500/10">Submit Another</button>
                <button onClick={() => { setShowBetResults(false); navigateTo('leaderboard'); resetBetAnalyzer(); }} className="flex-1 bg-brand-700 hover:bg-brand-600 text-white font-bold py-3 rounded-xl text-sm">View Leaderboard</button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── SUPPORT CHAT ──────────────────────────────────────────────────────── */}
      {/* ── ACCOUNT SHEET (phones) ───────────────────────────────────────── */}
      {showAccountSheet && isLoggedIn && (
        <Modal title="Your account" onClose={() => setShowAccountSheet(false)}>
          <div className="p-5 space-y-4">
            <button
              onClick={() => { setShowAccountSheet(false); handleOpenProfile(); }}
              className="w-full flex items-center gap-3 text-left"
            >
              <span className="w-11 h-11 rounded-full bg-gold-500 text-brand-950 font-black flex items-center justify-center">{currentUser?.firstName?.[0]?.toUpperCase() || '?'}</span>
              <span className="min-w-0 flex-1">
                <span className="block font-bold text-slate-900 truncate">{[currentUser?.firstName, currentUser?.lastName].filter(Boolean).join(' ')}</span>
                <span className="block text-xs text-slate-500">Edit profile and password</span>
              </span>
              <ChevronRight className="w-4 h-4 text-slate-400" />
            </button>

            {allUserTeams.length > 0 && (
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-2">Your teams</p>
                <div className="space-y-2">
                  {allUserTeams.map(t => {
                    const isActive = viewedMyTeam?.id === t.id;
                    return (
                      <button
                        key={t.id}
                        onClick={() => { switchActiveTeam(t); setShowAccountSheet(false); navigateTo('team'); }}
                        className={`w-full grid grid-cols-[0.5rem_minmax(0,1fr)_auto] items-center gap-3 px-3 py-2.5 rounded-xl border text-left ${isActive ? 'border-gold-500 bg-amber-50' : 'border-gray-200 hover:border-gray-300'}`}
                      >
                        <span className={`w-2 h-8 rounded-full ${isActive ? 'bg-gold-500' : 'bg-gray-200'}`} />
                        <span className="min-w-0">
                          <span className="block font-semibold text-sm text-slate-900 truncate">{t.team_name}</span>
                          <span className="block text-xs text-slate-500 truncate">{t.compName}</span>
                        </span>
                        {isActive ? <CheckCircle className="w-4 h-4 text-gold-600" /> : <span />}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="rounded-xl border border-gray-200 px-3 py-3">
              <div className="flex items-center gap-3">
                <Bell className="w-5 h-5 text-slate-500 flex-shrink-0" />
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold text-sm text-slate-900">Notifications</span>
                  <span className="block text-xs text-slate-500">When a teammate bets, or any team in your comp wins</span>
                </span>
                {(pushStatus === 'on' || pushStatus === 'off') && (
                  <button
                    type="button"
                    role="switch"
                    aria-checked={pushStatus === 'on'}
                    aria-label="Notifications on this device"
                    disabled={pushBusy}
                    onClick={togglePush}
                    className={`relative w-11 h-6 rounded-full transition-colors flex-shrink-0 ${pushStatus === 'on' ? 'bg-brand-600' : 'bg-gray-300'} ${pushBusy ? 'opacity-60' : ''}`}
                  >
                    <span className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform ${pushStatus === 'on' ? 'translate-x-5' : ''}`} />
                  </button>
                )}
              </div>
              {pushStatus === 'ios-install' && (
                <p className="mt-2 text-xs text-slate-600">On iPhone, add Punting Club to your Home Screen first: tap <strong>Share</strong>, then <strong>Add to Home Screen</strong>, and open it from there.</p>
              )}
              {pushStatus === 'denied' && (
                <p className="mt-2 text-xs text-slate-600">Notifications are blocked for this site. Allow them in your browser or phone settings, then come back here.</p>
              )}
              {pushStatus === 'unsupported' && (
                <p className="mt-2 text-xs text-slate-600">This browser can’t show notifications. Try Chrome on Android, or Safari on iPhone from the Home Screen.</p>
              )}
            </div>

            <div className="divide-y divide-gray-100 border-t border-gray-100">
              {viewedRole === 'captain' && (
                <button onClick={() => { setShowAccountSheet(false); setCreateTeamForm({ teamName: currentUser?.teamName || '', competitionCode: '', buyInMode: 'split' }); setCreateTeamError(null); setPrivateCompLookup(null); setPrivateCompLookupError(null); setJoinTeamCode(''); setJoinTeamError(null); setJoinTeamSuccess(null); setTeamModalTab('create'); setShowCreateTeamModal(true); }} className="w-full flex items-center justify-between py-3 text-sm font-semibold text-slate-800">
                  Enter another competition <ChevronRight className="w-4 h-4 text-slate-400" />
                </button>
              )}
              <button onClick={() => { setShowAccountSheet(false); navigateTo('competition'); }} className="w-full flex items-center justify-between py-3 text-sm font-semibold text-slate-800">
                Rules <ChevronRight className="w-4 h-4 text-slate-400" />
              </button>
              <button onClick={() => { setShowAccountSheet(false); navigateTo('faq'); }} className="w-full flex items-center justify-between py-3 text-sm font-semibold text-slate-800">
                FAQ <ChevronRight className="w-4 h-4 text-slate-400" />
              </button>
              <button onClick={() => { setShowAccountSheet(false); window.dispatchEvent(new Event('pc:open-support')); }} className="w-full flex items-center justify-between py-3 text-sm font-semibold text-slate-800">
                Help chat <ChevronRight className="w-4 h-4 text-slate-400" />
              </button>
              <button onClick={() => { setShowAccountSheet(false); handleLogout(); }} className="w-full flex items-center gap-2 py-3 text-sm font-semibold text-red-700">
                <LogOut className="w-4 h-4" /> Log out
              </button>
            </div>
          </div>
        </Modal>
      )}

      {/* ── BOTTOM TAB BAR (phones) ──────────────────────────────────────── */}
      <MobileTabBar
        activeNav={activeNav}
        onNavigate={navigateTo}
        onBet={() => isLoggedIn ? openBetAnalyzer(true) : (setSignupMode('create'), setShowSignupModal(true))}
        teamBadge={viewedRole === 'captain' ? pendingMembers.length : 0}
        isLoggedIn={isLoggedIn}
        onJoin={() => { setSignupMode('join'); setShowSignupModal(true); }}
      />

      <SupportChat />
    </div>
    </AppContext.Provider>
  );

}
