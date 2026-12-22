// Offline-first data layer.
//
// Every table the signed-in user may read is copied to IndexedDB on this device, so the app
// opens and works without internet. Changes are applied on the device straight away and put
// in an outbox; the outbox is sent to Supabase in order whenever there is a connection.
// Row level security on the server stays the final judge: a change the server refuses is
// kept aside as "failed" so the person can fix or discard it.

import { openDB } from 'idb';
import { supabase } from './supabase.js';
import { nextOn, readScreenFlagsFromUrl } from './flags.js';
import { currentBranch, BRANCHED } from './branch.js';

export const TABLES = [
  { name: 'clinics', scope: 'self' },
  // Pay columns are private; they are read through the staff_pay() function instead.
  { name: 'memberships', columns: 'id,clinic_id,user_id,full_name_en,full_name_ar,email,phone,role_key,permissions,is_owner,needs_cosign,branch_ids,home_route,photo_path,active,created_at,updated_at' },
  { name: 'branches' },
  { name: 'insurers' },
  { name: 'services' },
  { name: 'packages' },
  { name: 'modalities' },
  { name: 'coupons' },
  { name: 'assessment_templates', scope: 'templates' },
  { name: 'patients' },
  { name: 'medical_history', key: 'patient_id' },
  { name: 'patient_files' },
  { name: 'assessments' },
  { name: 'measurements' },
  { name: 'treatment_plans' },
  { name: 'appointments' },
  { name: 'treatment_sessions' },
  { name: 'discharges' },
  { name: 'patient_packages' },
  { name: 'package_usages' },
  { name: 'patient_contacts' },
  { name: 'invoices' },
  { name: 'payments' },
  { name: 'installments' },
  { name: 'insurance_claims' },
  { name: 'inventory_items' },
  { name: 'inventory_movements' },
  { name: 'expense_categories' },
  { name: 'expenses' },
  { name: 'payroll_entries' },
  { name: 'staff_advances' },
  { name: 'clinic_hours' },
  { name: 'clinic_holidays' },
  { name: 'staff_hours' },
  { name: 'cash_closings' },
  { name: 'revenue_entries' },
  { name: 'drawer_moves' },
  { name: 'month_closings' },
  // أكتر من دكتور في الجلسة (كل العيادات)
  { name: 'appointment_staff' },
  // موديول الأطفال: الجداول دي فاضية في أي عيادة مش «عيادة أطفال»
  { name: 'guardians' },
  { name: 'patient_guardians' },
  { name: 'consents' },
  { name: 'assessment_tools', scope: 'templates' },
  { name: 'dev_assessments' },
  { name: 'dev_assessment_results' },
  { name: 'classification_records' },
  { name: 'milestone_items', scope: 'templates' },
  { name: 'patient_milestones' },
  { name: 'goals' },
  { name: 'goal_reviews' },
  { name: 'care_plans' },
  { name: 'care_plan_lines' },
];
// جداول الشاشات الجديدة: بتتطلب من السيرفر بس لما المفتاح مفتوح على الجهاز ده.
readScreenFlagsFromUrl();
if (nextOn()) TABLES.push({ name: 'note_addenda' }, { name: 'text_snippets' }, { name: 'care_templates' },
  ...['patient_cases', 'resources', 'staff_blocks', 'waitlist', 'patient_links', 'patient_credits', 'package_changes', 'insurance_approvals', 'leads', 'message_log',
    'service_rates', 'staff_attendance', 'booking_settings', 'booking_requests', 'patient_merges'].map((name) => ({ name })),
  // بصمة الرابط السيرفر ما بيطلعهاش، فالأعمدة مكتوبة بالاسم
  { name: 'intake_links', columns: 'id,clinic_id,patient_id,expires_at,submitted_at,data,reviewed_at,reviewed_by,created_by,created_at,updated_at,deleted_at' });
const KEY = Object.fromEntries(TABLES.map((t) => [t.name, t.key || 'id']));
const COLS = Object.fromEntries(TABLES.map((t) => [t.name, t.columns || '*']));
const PAGE = 1000;
const QUEUED_RPCS = new Set(['cosign_note', 'return_note', 'use_package_session']);
const OVERLAP_MS = 2 * 60 * 1000; // re-read rows committed late by slow transactions

let dbPromise;
const idb = () => {
  dbPromise ||= openDB('physiolize', 1, {
    upgrade(db) {
      db.createObjectStore('snapshots');
      const ob = db.createObjectStore('outbox', { keyPath: 'seq', autoIncrement: true });
      ob.createIndex('clinic', 'clinicId');
      db.createObjectStore('meta');
    },
  });
  return dbPromise;
};

const isNetworkError = (e) =>
  !e || e.name === 'TypeError' || /fetch|network|Failed to fetch|Load failed|NetworkError/i.test(e.message || '') || e.status === 0;

const uuid = () => (crypto.randomUUID ? crypto.randomUUID()
  : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (crypto.getRandomValues(new Uint8Array(1))[0] & 15);
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  }));
export const newId = uuid;

class SyncEngine {
  constructor() {
    this.clinicId = null;
    this.userId = null;
    this.loadError = false;
    this.channel = null;
    this.maps = {};          // table -> { key: row }
    this.cursors = {};       // table -> last updated_at seen
    this.outbox = [];        // pending and failed operations, oldest first
    this.static = { permission_catalog: [], role_templates: [] };
    this.status = 'idle';    // idle | loading | syncing | offline | error
    this.online = typeof navigator === 'undefined' ? true : navigator.onLine;
    this.lastSync = null;
    this.ready = false;
    this.version = 0;
    this.tableVersion = {};
    this.listeners = new Set();
    this.failureListeners = new Set();
    this.cache = {};
    this.busy = false;
    this.timer = null;
    if (typeof window !== 'undefined') {
      window.addEventListener('online', () => { this.online = true; this.emit(); this.syncNow(); });
      window.addEventListener('offline', () => { this.online = false; this.status = 'offline'; this.emit(); });
      document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') this.syncNow(); });
    }
  }

  subscribe(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  emit(tables) {
    this.version++;
    for (const t of tables || Object.keys(this.maps)) this.tableVersion[t] = (this.tableVersion[t] || 0) + 1;
    for (const fn of this.listeners) fn();
  }
  getVersion = () => this.version;

  // Rows of a table as an array, hiding soft-deleted rows. Cached per table version.
  rows(table) {
    const v = this.tableVersion[table] || 0;
    const c = this.cache[table];
    if (c && c.v === v) return c.rows;
    const rows = Object.values(this.maps[table] || {}).filter((r) => !r.deleted_at);
    this.cache[table] = { v, rows };
    return rows;
  }
  row(table, id) { return id ? (this.maps[table] || {})[id] : undefined; }

  get pendingCount() { return this.outbox.filter((o) => !o.error).length; }
  get unsentCount() { return this.outbox.length; }
  snapKey(clinicId = this.clinicId) { return `${this.userId || 'anon'}|${clinicId}`; }
  get failed() { return this.outbox.filter((o) => o.error); }

  async open(clinicId, userId) {
    if (this.clinicId === clinicId && this.userId === userId && this.ready) return;
    this.clinicId = clinicId;
    this.userId = userId;
    this.ready = false;
    this.loadError = false;
    this.maps = {};
    this.cursors = {};
    this.cache = {};
    this.status = 'loading';
    this.emit();
    const db = await idb();
    // A different person on this device never sees the last person's copy.
    const lastUser = await db.get('meta', 'lastUser');
    if (lastUser && lastUser !== userId) await db.clear('snapshots');
    await db.put('meta', userId, 'lastUser');
    const snap = await db.get('snapshots', this.snapKey());
    if (snap) {
      this.maps = snap.maps || {};
      this.cursors = snap.cursors || {};
      this.lastSync = snap.lastSync || null;
    }
    const meta = await db.get('meta', 'static');
    if (meta) this.static = meta;
    this.outbox = (await db.getAllFromIndex('outbox', 'clinic', clinicId)).filter((o) => !o.userId || o.userId === userId);
    this.outbox.sort((a, b) => a.seq - b.seq);
    for (const op of this.outbox) if (!op.error) this.applyLocal(op);
    this.ready = !!snap;
    this.emit();
    clearInterval(this.timer);
    this.timer = setInterval(() => this.syncNow(), 30000);
    this.listen();
    const ok = await this.syncNow();
    if (!snap && !ok) {
      // First load failed: say so instead of showing an empty clinic.
      this.loadError = true;
      this.emit();
      return;
    }
    this.ready = true;
    this.emit();
  }

  retryOpen() {
    const { clinicId, userId } = this;
    this.clinicId = null;
    return this.open(clinicId, userId);
  }

  // Bookings show up on the other reception PCs within seconds.
  listen() {
    if (this.channel) supabase.removeChannel(this.channel);
    this.channel = null;
    if (!this.clinicId || !supabase.channel) return;
    let t;
    this.channel = supabase.channel(`appointments-${this.clinicId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'appointments', filter: `clinic_id=eq.${this.clinicId}` },
        () => { clearTimeout(t); t = setTimeout(() => this.syncNow(), 1500); })
      .subscribe();
  }

  // Drop this device's copy of a clinic the person no longer belongs to.
  async forget(clinicId) {
    const db = await idb();
    await db.delete('snapshots', this.snapKey(clinicId));
    if (this.clinicId === clinicId) await this.close();
  }

  async close() {
    clearInterval(this.timer);
    if (this.channel) { supabase.removeChannel(this.channel); this.channel = null; }
    this.clinicId = null;
    this.ready = false;
    this.maps = {};
    this.outbox = [];
    this.emit();
  }

  // Remove every copy of clinic data from this device (sign out).
  async wipe() {
    await this.close();
    const db = await idb();
    await db.clear('snapshots');
    await db.clear('outbox');
    await db.clear('meta');
    try {
      for (const k of Object.keys(localStorage)) if (k.startsWith('physiolize:draft:')) localStorage.removeItem(k);
    } catch { /* ignore */ }
  }

  // Sign-out keeps unsent changes unless the person chose to discard them.
  async wipeSafe({ discard = false } = {}) {
    if (this.outbox.length && !discard) return false;
    await this.wipe();
    return true;
  }

  async persist() {
    const db = await idb();
    await db.put('snapshots', { maps: this.maps, cursors: this.cursors, lastSync: this.lastSync }, this.snapKey());
  }

  async syncNow({ full = false } = {}) {
    if (!this.clinicId || this.busy) return false;
    if (!navigator.onLine) { this.online = false; this.status = 'offline'; this.emit(); return false; }
    let ok = false;
    this.busy = true;
    this.status = 'syncing';
    this.emit();
    try {
      await this.push();
      await this.pull(full);
      this.online = true;
      this.status = this.failed.length ? 'error' : 'idle';
      this.lastSync = new Date().toISOString();
      await this.persist();
      ok = true;
    } catch (e) {
      if (isNetworkError(e)) { this.online = false; this.status = 'offline'; }
      else { this.status = 'error'; console.error(e); }
    } finally {
      this.busy = false;
      this.emit();
    }
    // تغيير اتكتب واحنا بنبعت: يتبعت على طول بدل ما يستنى الدورة الجاية
    if (ok && nextOn() && this.outbox.some((o) => !o.error)) setTimeout(() => this.syncNow(), 0);
    return ok;
  }

  async refreshAll() {
    this.maps = {};
    this.cursors = {};
    this.cache = {};
    for (const op of this.outbox) if (!op.error) this.applyLocal(op);
    await this.syncNow({ full: true });
  }

  async pull(full) {
    const c = this.clinicId;
    const touched = [];
    const results = await Promise.all(TABLES.map(async (t) => {
      const all = [];
      const cur = full ? null : this.cursors[t.name];
      const since = cur ? new Date(Date.parse(cur) - OVERLAP_MS).toISOString() : null;
      for (let from = 0; ; from += PAGE) {
        let q = supabase.from(t.name).select(COLS[t.name]).order('updated_at', { ascending: true }).range(from, from + PAGE - 1);
        if (t.scope === 'self') q = q.eq('id', c);
        else if (t.scope === 'templates') q = q.or(`clinic_id.is.null,clinic_id.eq.${c}`);
        else q = q.eq('clinic_id', c);
        if (since) q = q.gte('updated_at', since);
        const { data, error } = await q;
        if (error) {
          if (isNetworkError(error)) throw error;
          return { t, rows: [], error };
        }
        all.push(...data);
        if (data.length < PAGE) break;
      }
      return { t, rows: all };
    }));
    for (const { t, rows } of results) {
      if (!rows.length) continue;
      const key = KEY[t.name];
      const map = (this.maps[t.name] ||= {});
      for (const r of rows) {
        map[r[key]] = r;
        if (!this.cursors[t.name] || r.updated_at > this.cursors[t.name]) this.cursors[t.name] = r.updated_at;
      }
      touched.push(t.name);
    }
    if (!this.static.role_templates.length || full) {
      const [pc, rt] = await Promise.all([
        supabase.from('permission_catalog').select('*'),
        supabase.from('role_templates').select('*'),
      ]);
      if (!pc.error && !rt.error) {
        this.static = { permission_catalog: pc.data, role_templates: rt.data };
        const db = await idb();
        await db.put('meta', this.static, 'static');
      }
    }
    // Local changes not yet accepted by the server stay visible on top of server data.
    for (const op of this.outbox) if (!op.error) this.applyLocal(op);
    if (touched.length) this.emit(touched);
  }

  async push() {
    const db = await idb();
    for (const op of [...this.outbox]) {
      if (op.error) continue;
      try {
        const server = await this.send(op);
        this.outbox = this.outbox.filter((o) => o.seq !== op.seq);
        await db.delete('outbox', op.seq);
        if (server && op.table) {
          const key = KEY[op.table];
          (this.maps[op.table] ||= {})[server[key]] = server;
          this.emit([op.table]);
        } else if (server === null && op.op === 'insert') {
          // Saved, but this user may not read it back (for example a patient assigned to someone else).
          delete (this.maps[op.table] || {})[op.row[KEY[op.table]]];
          this.emit([op.table]);
        }
      } catch (e) {
        if (isNetworkError(e)) throw e;
        op.error = e.message || String(e);
        await db.put('outbox', op);
        await this.revert(op);
        for (const fn of this.failureListeners) fn(op);
        this.emit(op.table ? [op.table] : undefined);
      }
    }
  }

  async send(op) {
    const key = KEY[op.table] || 'id';
    if (op.op === 'insert') {
      const { error } = await supabase.from(op.table).insert(op.row);
      if (error && error.code !== '23505') throw error;
      const { data, error: e2 } = await supabase.from(op.table).select(COLS[op.table] || '*').eq(key, op.row[key]).maybeSingle();
      if (e2) throw e2;
      // 23505 is fine only when this same row was saved on an earlier try. Otherwise another row already
      // holds a unique value (a coupon code, a day's cash close): that is a real refusal.
      if (error && !data) throw Object.assign(new Error(error.message), { code: '23505' });
      return data;
    }
    if (op.op === 'update') {
      const { error, count } = await supabase.from(op.table).update(op.patch, { count: 'exact' }).eq(key, op.id);
      if (error) throw error;
      if (!count) throw new Error('not_allowed');
      const { data, error: e2 } = await supabase.from(op.table).select(COLS[op.table] || '*').eq(key, op.id).maybeSingle();
      if (e2) throw e2;
      return data;
    }
    if (op.op === 'rpc') {
      const { error } = await supabase.rpc(op.fn, op.args);
      if (error) throw error;
      if (op.table && op.id) {
        const { data } = await supabase.from(op.table).select(COLS[op.table] || '*').eq(key, op.id).maybeSingle();
        return data;
      }
      return undefined;
    }
    return undefined;
  }

  // The server refused a change: show the server's version again instead of the change that did not happen.
  async revert(op) {
    if (!op.table) return;
    const key = KEY[op.table];
    const id = op.op === 'insert' ? op.row[key] : op.id;
    const map = (this.maps[op.table] ||= {});
    try {
      const { data } = await supabase.from(op.table).select(COLS[op.table] || '*').eq(key, id).maybeSingle();
      if (data) map[id] = data; else delete map[id];
    } catch {
      if (op.op === 'insert') delete map[id];
    }
  }

  onFailure(fn) { this.failureListeners.add(fn); return () => this.failureListeners.delete(fn); }

  /** Pushes now and waits until the change to this row has reached the server (or failed). */
  async waitSent(table, id, timeoutMs = 15000) {
    const key = KEY[table];
    const mine = (o) => o.table === table && (o.op === 'insert' ? o.row[key] === id : o.id === id);
    const end = Date.now() + timeoutMs;
    while (Date.now() < end) {
      if (!this.pendingWrites) {
        const left = this.outbox.filter(mine);
        if (left.some((o) => o.error)) return { ok: false, error: left.find((o) => o.error).error };
        if (!left.length) return { ok: true };
        if (!this.busy) await this.syncNow();
      }
      await new Promise((r) => setTimeout(r, 250));
    }
    return { ok: false, error: 'timeout' };
  }

  applyLocal(op) {
    if (!op.table) return;
    const key = KEY[op.table];
    const map = (this.maps[op.table] ||= {});
    if (op.op === 'insert') map[op.row[key]] = { ...(map[op.row[key]] || {}), ...op.row, _pending: true };
    else if (op.op === 'update' && map[op.id]) map[op.id] = { ...map[op.id], ...op.patch, _pending: true };
    else if (op.op === 'rpc' && op.local && map[op.id]) map[op.id] = { ...map[op.id], ...op.local, _pending: true };
  }

  async enqueue(op) {
    // Counted until the change is safely on the device, so leaving the page can be held back.
    this.pendingWrites = (this.pendingWrites || 0) + 1;
    try {
      const db = await idb();
      op.clinicId = this.clinicId;
      op.userId = this.userId;
      op.at = new Date().toISOString();
      op.seq = await db.add('outbox', op);
      this.outbox.push(op);
      this.applyLocal(op);
      this.emit(op.table ? [op.table] : undefined);
    } finally {
      this.pendingWrites -= 1;
    }
    if (navigator.onLine) this.syncNow();
    return op;
  }

  insert(table, row) {
    const key = KEY[table];
    const full = { ...row };
    if (key === 'id' && !full.id) full.id = uuid();
    if (table !== 'clinics' && !full.clinic_id) full.clinic_id = this.clinicId;
    if (currentBranch() && BRANCHED.has(table) && full.branch_id === undefined) full.branch_id = currentBranch();
    const now = new Date().toISOString();
    if (!full.created_at) full.created_at = now;
    // Stock moves change the item's quantity on the server; mirror that on the device straight away.
    if (table === 'inventory_movements') {
      const item = (this.maps.inventory_items || {})[full.item_id];
      if (item) this.maps.inventory_items[full.item_id] = { ...item, quantity: Number(item.quantity) + Number(full.change) };
      this.emit(['inventory_items']);
    }
    this.enqueue({ op: 'insert', table, row: full });
    return full;
  }

  update(table, id, patch) {
    return this.enqueue({ op: 'update', table, id, patch });
  }

  softDelete(table, id) {
    return this.update(table, id, { deleted_at: new Date().toISOString() });
  }

  // Server functions. Some can wait in the outbox; the rest need a connection now.
  async rpc(fn, args, { table, id, local } = {}) {
    if (QUEUED_RPCS.has(fn)) return this.enqueue({ op: 'rpc', fn, args, table, id, local });
    const { data, error } = await supabase.rpc(fn, args);
    if (error) throw error;
    return data;
  }

  /** Waits for this device's own changes to reach the server, then reads the server again. */
  async settle(ms = 15000) {
    const until = Date.now() + ms;
    while (Date.now() < until && navigator.onLine) {
      if (!this.busy && await this.syncNow() && !this.pendingCount && !this.pendingWrites) return true;
      await new Promise((r) => { setTimeout(r, 150); });
    }
    return false;
  }

  // Closing and reopening happen on the server at once, so a salary or a payment still waiting on
  // this device must get there first. Otherwise the closing overtakes it and it is refused.
  async direct(fn, args) {
    if (!navigator.onLine) throw new Error('online_only');
    if (!await this.settle()) throw new Error(navigator.onLine ? 'changes_waiting' : 'online_only');
    const data = await this.rpc(fn, args);
    await this.settle();
    return data;
  }

  async discard(seq) {
    const db = await idb();
    const op = this.outbox.find((o) => o.seq === seq);
    this.outbox = this.outbox.filter((o) => o.seq !== seq);
    await db.delete('outbox', seq);
    if (op?.op === 'insert') delete (this.maps[op.table] || {})[op.row[KEY[op.table]]];
    // Bring back the server's version of anything this change touched.
    if (op?.table) delete this.cursors[op.table];
    this.emit(op?.table ? [op.table] : undefined);
    await this.syncNow();
  }

  async retry(seq) {
    const db = await idb();
    const op = this.outbox.find((o) => o.seq === seq);
    if (!op) return;
    delete op.error;
    await db.put('outbox', op);
    this.emit();
    await this.syncNow();
  }
}

export const sync = new SyncEngine();

// Ask before leaving if a change is still being written to this device.
if (typeof window !== 'undefined') {
  window.addEventListener('beforeunload', (e) => {
    if (sync.pendingWrites > 0) { e.preventDefault(); e.returnValue = ''; }
  });
}
