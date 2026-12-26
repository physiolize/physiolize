import { createContext, useCallback, useContext, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { supabase } from './supabase.js';
import { sync } from './sync.js';
import { setLang as setI18nLang, t } from './i18n.js';
import { setHideNames } from './format.js';
import { setBranch } from './branch.js';
import { bookable } from './people.js';
import { nextOn, erpDesign, readDesignFlagFromUrl, readScreenFlagsFromUrl } from './flags.js';
import { startTableCards } from './tableCards.js';

readDesignFlagFromUrl();
readScreenFlagsFromUrl();
// الجداول تبقى كروت على الموبايل في ثيم ERP. بتوقف لوحدها في غيره.
startTableCards();

const Ctx = createContext(null);
const PREFS = 'physiolize:prefs';
export const LIGHT_THEMES = ['blue', 'green', 'pink', 'violet'];
const MEMBERSHIPS = 'physiolize:memberships';

function readCachedMemberships() {
  try { return JSON.parse(localStorage.getItem(MEMBERSHIPS)) || []; } catch { return []; }
}

function readPrefs() {
  try { return JSON.parse(localStorage.getItem(PREFS)) || {}; } catch { return {}; }
}
function writePrefs(p) {
  try { localStorage.setItem(PREFS, JSON.stringify(p)); } catch { /* private mode */ }
}

export function AppProvider({ children }) {
  const [prefs, setPrefsState] = useState(() => ({ lang: 'ar', theme: 'light', clinicId: null, ...readPrefs() }));
  const [session, setSession] = useState(undefined); // undefined = still checking
  const [memberships, setMemberships] = useState(readCachedMemberships);
  // Whose clinic list has been fetched; a new sign-in must fetch its own before choosing a clinic.
  const [loadedFor, setLoadedFor] = useState(null);
  const [recovery, setRecovery] = useState(false);

  const setPrefs = useCallback((patch) => {
    setPrefsState((p) => {
      const next = { ...p, ...patch };
      writePrefs(next);
      return next;
    });
  }, []);

  setI18nLang(prefs.lang);
  setHideNames(nextOn() && prefs.hideNames);
  useEffect(() => {
    document.documentElement.lang = prefs.lang;
    document.documentElement.dir = prefs.lang === 'ar' ? 'rtl' : 'ltr';
    document.title = t('app_name');
  }, [prefs.lang]);
  useEffect(() => {
    // 'light' is what installs before the five themes have saved; it is the clinical blue.
    const theme = prefs.theme === 'light' ? 'blue' : (prefs.theme || 'blue');
    const dark = theme === 'dark' || (theme === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
    document.documentElement.classList.toggle('dark', dark);
    // الشكل واللون بقوا منفصلين:
    //   data-design="erp" = الشكل الجديد (خطوط، أنصاف أقطار، حركة، شريط جانبي)
    //   data-theme        = اللون (أزرق/أخضر/وردي/بنفسجي — نفس الصفحة الرئيسية)
    // كده العيادة تختار لونها وتفضل في التصميم الجديد.
    if (erpDesign()) document.documentElement.dataset.design = 'erp';
    else delete document.documentElement.dataset.design;
    // الجداول كروت على الموبايل في الشكلين الجداد
    if (erpDesign() || nextOn()) document.documentElement.dataset.cards = 'on'; else delete document.documentElement.dataset.cards;
    // نفس ألوان الصفحة الرئيسية في كل التصميمات. لون غير معروف (زي الأبيض
    // والأسود القديم) بيرجع أزرق.
    const picked = LIGHT_THEMES.includes(theme) ? theme : (dark ? (LIGHT_THEMES.includes(prefs.lastLight) ? prefs.lastLight : 'blue') : 'blue');
    document.documentElement.dataset.theme = picked;
  }, [prefs.theme, prefs.lastLight]);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session || null));
    const { data } = supabase.auth.onAuthStateChange((event, s) => {
      if (event === 'PASSWORD_RECOVERY') setRecovery(true);
      // An invited person has no password yet; keep them on the password page until they set one.
      if (s?.user?.app_metadata?.must_set_password) setRecovery(true);
      setSession(s || null);
    });
    return () => data.subscription.unsubscribe();
  }, []);

  const loadMemberships = useCallback(async () => {
    if (!session) return;
    const { data, error } = await supabase
      .from('memberships')
      .select('id, clinic_id, role_key, is_owner, permissions, active, home_route, extra_roles, full_name_en, full_name_ar, photo_path, clinics(id, name_en, name_ar, is_demo, currency, logo_path)')
      .eq('user_id', session.user.id)
      .eq('active', true);
    if (!error) {
      // Clinics this person no longer belongs to are removed from the device.
      const kept = new Set(data.map((m) => m.clinic_id));
      for (const m of readCachedMemberships()) if (!kept.has(m.clinic_id)) await sync.forget(m.clinic_id);
      setMemberships(data);
      try { localStorage.setItem(MEMBERSHIPS, JSON.stringify(data)); } catch { /* ignore */ }
    }
    setLoadedFor(session.user.id);
  }, [session]);

  useEffect(() => {
    if (session) loadMemberships();
  }, [session, loadMemberships]);

  const membershipsLoaded = session === null || (!!session && loadedFor === session.user.id);

  // Choose a clinic: the last one used, or the only one. Someone working in several clinics picks one,
  // so nobody lands in a clinic without knowing it.
  const clinicId = useMemo(() => {
    if (!memberships.length) return null;
    if (prefs.clinicId && memberships.some((m) => m.clinic_id === prefs.clinicId)) return prefs.clinicId;
    return memberships.length === 1 ? memberships[0].clinic_id : null;
  }, [memberships, prefs.clinicId]);
  const needsClinicChoice = memberships.length > 1 && !clinicId;

  // Invitations from clinics to this account, waiting for an answer.
  const [invites, setInvites] = useState([]);
  const loadInvites = useCallback(async () => {
    if (!session || !navigator.onLine) return;
    const { data } = await supabase.rpc('my_invites');
    setInvites(data || []);
  }, [session]);
  useEffect(() => { loadInvites(); }, [loadInvites]);

  // People who review clinic payments.
  const [isAdmin, setIsAdmin] = useState(false);
  useEffect(() => {
    if (!session || !navigator.onLine) { setIsAdmin(false); return; }
    supabase.rpc('am_i_admin').then(({ data }) => setIsAdmin(data === true));
  }, [session]);
  const isDemo = !!session?.user?.app_metadata?.demo;

  useEffect(() => {
    if (session && clinicId) sync.open(clinicId, session.user.id);
    else if (session === null) sync.pause();
  }, [session, clinicId]);
  // الدخول خلص والصفحة مفتوحة (اتقفل من جهاز تاني، أو عدّى وقته): نطلب دخول من جديد والشغل اللي لسه ما اتبعتش محفوظ
  const [ended, setEnded] = useState(false);
  useEffect(() => { sync.onSessionEnd = () => { setEnded(true); setSession(null); }; return () => { sync.onSessionEnd = null; }; }, []);
  useEffect(() => { if (session) setEnded(false); }, [session]);

  const version = useSyncExternalStore((fn) => sync.subscribe(fn), sync.getVersion);

  const me = useMemo(() => {
    if (!session || !clinicId) return null;
    return sync.rows('memberships').find((m) => m.user_id === session.user.id && m.clinic_id === clinicId)
      || null;
  }, [session, clinicId, version]); // eslint-disable-line react-hooks/exhaustive-deps

  const clinic = clinicId ? sync.row('clinics', clinicId) : null;
  // الفرع بيتحسب بس لو لسه موجود وشغال
  const branchId = nextOn() ? prefs.branch?.[clinicId] : null;
  setBranch(branchId && sync.rows('branches').some((b) => b.id === branchId && b.active) ? branchId : null);

  const can = useCallback((perm) => {
    if (!me) return false;
    if (me.is_owner) return true;
    return (me.permissions || []).includes(perm);
  }, [me]);

  // Returns false when there are changes not yet uploaded and the person has not chosen to discard them.
  const signOut = useCallback(async ({ discard = false } = {}) => {
    if (!(await sync.wipeSafe({ discard }))) return false;
    // End the session first, so no screen briefly sees a signed-in user with no clinics.
    await supabase.auth.signOut();
    try { localStorage.removeItem(MEMBERSHIPS); } catch { /* ignore */ }
    setMemberships([]);
    setPrefs({ clinicId: null });
    return true;
  }, [setPrefs]);

  const value = useMemo(() => ({
    session, user: session?.user || null, memberships, membershipsLoaded, loadMemberships,
    clinicId, clinic, me, can, prefs, setPrefs, signOut, recovery, setRecovery,
    lang: prefs.lang, dir: prefs.lang === 'ar' ? 'rtl' : 'ltr',
    setClinic: (id) => setPrefs({ clinicId: id }),
    needsClinicChoice, invites, loadInvites, isAdmin, isDemo, ended,
    version,
  }), [session, memberships, membershipsLoaded, loadMemberships, clinicId, clinic, me, can, prefs, setPrefs, signOut, recovery, version,
    needsClinicChoice, invites, loadInvites, isAdmin, isDemo, ended]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const useApp = () => useContext(Ctx);

// Live rows of a table (soft-deleted rows hidden).
export function useTable(table) {
  useSyncExternalStore((fn) => sync.subscribe(fn), () => sync.tableVersion[table] || 0);
  return sync.rows(table);
}

export function useRow(table, id) {
  useSyncExternalStore((fn) => sync.subscribe(fn), () => sync.tableVersion[table] || 0);
  return sync.row(table, id);
}

export function useSyncState() {
  useSyncExternalStore((fn) => sync.subscribe(fn), sync.getVersion);
  return {
    status: sync.status, online: sync.online, pending: sync.pendingCount, failed: sync.failed,
    lastSync: sync.lastSync, ready: sync.ready, static: sync.static, loadError: sync.loadError, unsent: sync.unsentCount,
  };
}

// Lookups used across many screens.
export function useLookups() {
  const staff = useTable('memberships');
  const services = useTable('services');
  const insurers = useTable('insurers');
  const modalities = useTable('modalities');
  const packages = useTable('packages');
  const patients = useTable('patients');
  return lookups(staff, services, insurers, modalities, packages, patients);
}
// كل الشاشات بتقرا نفس الجداول، فالحساب مرة واحدة لكل نسخة منها مش مرة لكل سطر.
let made = { deps: [], value: null };
function lookups(...deps) {
  if (made.value && deps.every((d, i) => d === made.deps[i])) return made.value;
  const [staff, services, insurers, modalities, packages, patients] = deps;
  const byId = (rows) => Object.fromEntries(rows.map((r) => [r.id, r]));
  made = { deps, value: {
    staff, services, insurers, modalities, packages, patients,
    staffById: byId(staff), serviceById: byId(services), insurerById: byId(insurers),
    modalityById: byId(modalities), packageById: byId(packages), patientById: byId(patients),
    therapists: bookable(staff, patients, sync.rows('appointments')),
  } };
  return made.value;
}
