package main

import (
	"database/sql"
	"encoding/json"
	"fmt"
	"log"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"
)

type setupState struct {
	mu     sync.RWMutex
	ready  bool
	clinic string
	name   string
}

var state setupState

func (a *App) refreshState() {
	id, ar, en := "", "", ""
	var err error
	id, ar, en, err = a.db.Clinic()
	if err != nil {
		log.Printf("reading the clinic: %v", err)
		return
	}
	state.mu.Lock()
	defer state.mu.Unlock()
	state.ready = id != ""
	state.clinic = id
	if ar != "" {
		state.name = ar
	} else {
		state.name = en
	}
}

func (a *App) routes() http.Handler {
	a.refreshState()
	mux := http.NewServeMux()
	mux.HandleFunc("/rest/v1/", a.handleRest)
	mux.HandleFunc("/auth/v1/token", a.handleToken)
	mux.HandleFunc("/auth/v1/user", a.handleUser)
	mux.HandleFunc("/auth/v1/logout", a.handleLogout)
	mux.HandleFunc("/auth/v1/recover", a.handleRecover)
	mux.HandleFunc("/auth/v1/signup", a.handleSignup)
	mux.HandleFunc("/storage/v1/", a.handleStorage)
	mux.HandleFunc("/local/v1/status", a.handleStatus)
	mux.HandleFunc("/local/v1/licence", a.handleLicence)
	mux.HandleFunc("/local/v1/setup", a.handleSetup)
	mux.HandleFunc("/local/v1/staff-password", a.handleStaffPassword)
	mux.HandleFunc("/local/v1/backup", a.handleBackupNow)
	mux.HandleFunc("/local/v1/update", a.handleUpdateNow)
	mux.HandleFunc("/", a.handleWeb)
	return a.gate(mux)
}

// gate keeps the system shut until the licence is in place and the clinic has been set up.
func (a *App) gate(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		p := r.URL.Path
		if !a.lic.Valid && p != "/local/v1/licence" && p != "/local/v1/status" {
			a.blockPage(w, r, licencePage(a.lic.Reason))
			return
		}
		state.mu.RLock()
		ready := state.ready
		state.mu.RUnlock()
		if a.lic.Valid && !ready && !strings.HasPrefix(p, "/local/v1/") {
			a.blockPage(w, r, setupPage())
			return
		}
		next.ServeHTTP(w, r)
	})
}

func (a *App) blockPage(w http.ResponseWriter, r *http.Request, page string) {
	if strings.HasPrefix(r.URL.Path, "/rest/") || strings.HasPrefix(r.URL.Path, "/auth/") || strings.HasPrefix(r.URL.Path, "/storage/") {
		writeJSON(w, http.StatusServiceUnavailable, map[string]string{"message": "This computer is not set up yet"})
		return
	}
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(http.StatusOK)
	fmt.Fprint(w, page)
}

// handleWeb serves the app itself, with every unknown address going to it so its own pages work.
func (a *App) handleWeb(w http.ResponseWriter, r *http.Request) {
	root := filepath.Join(a.appDir, "web")
	clean := filepath.Join(root, filepath.FromSlash(strings.TrimPrefix(r.URL.Path, "/")))
	if !strings.HasPrefix(clean, root) {
		http.NotFound(w, r)
		return
	}
	if info, err := os.Stat(clean); err == nil && !info.IsDir() {
		if strings.HasPrefix(r.URL.Path, "/assets/") {
			w.Header().Set("Cache-Control", "public, max-age=604800, immutable")
		}
		http.ServeFile(w, r, clean)
		return
	}
	index := filepath.Join(root, "index.html")
	if _, err := os.Stat(index); err != nil {
		http.Error(w, "The app files are missing from this folder.", http.StatusInternalServerError)
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	http.ServeFile(w, r, index)
}

func (a *App) handleStatus(w http.ResponseWriter, r *http.Request) {
	state.mu.RLock()
	ready, clinic, name := state.ready, state.clinic, state.name
	state.mu.RUnlock()
	last, _ := lastBackup(a.dataDir)
	writeJSON(w, http.StatusOK, map[string]any{
		"version": Version, "fingerprint": Fingerprint(), "addresses": a.addresses(),
		"licence": map[string]any{"valid": a.lic.Valid, "reason": a.lic.Reason, "clinic": a.lic.Body.Clinic, "expires": a.lic.Body.ExpiresAt},
		"ready":   ready, "clinic_id": clinic, "clinic_name": name,
		"last_backup": last, "drive_dir": a.cfg.DriveDir, "auto_update": a.cfg.AutoUpdate,
		"started_at": a.started, "update": updateState(),
	})
}

// handleLicence takes the key the clinic was given and keeps it.
func (a *App) handleLicence(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeJSON(w, http.StatusMethodNotAllowed, map[string]string{"message": "Not allowed"})
		return
	}
	// Before a clinic exists there is nobody to sign in, so the first licence is taken as it comes.
	// After that the licence belongs to the clinic and only its owner may replace it: this program
	// answers every device on the clinic network, not only the computer it runs on.
	state.mu.RLock()
	hasClinic := state.ready
	state.mu.RUnlock()
	if hasClinic {
		if c, owner := a.callerIsOwner(r); c.Sub == "" || !owner {
			writeJSON(w, http.StatusForbidden, map[string]string{"message": "Only the clinic owner can change the licence"})
			return
		}
	}
	var body struct {
		Key string `json:"key"`
	}
	_ = json.NewDecoder(r.Body).Decode(&body)
	lic := CheckLicence(body.Key)
	if !lic.Valid {
		writeJSON(w, http.StatusBadRequest, map[string]string{"message": lic.Reason})
		return
	}
	a.cfg.Licence = strings.TrimSpace(body.Key)
	if err := a.saveConfig(); err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"message": err.Error()})
		return
	}
	a.lic = lic
	log.Printf("licence accepted for %s", lic.Body.Clinic)
	writeJSON(w, http.StatusOK, map[string]any{"ok": true, "clinic": lic.Body.Clinic})
}

// handleSetup opens the clinic and its first account, once.
func (a *App) handleSetup(w http.ResponseWriter, r *http.Request) {
	state.mu.RLock()
	ready := state.ready
	state.mu.RUnlock()
	if ready {
		writeJSON(w, http.StatusConflict, map[string]string{"message": "This computer already holds a clinic"})
		return
	}
	if !a.lic.Valid {
		writeJSON(w, http.StatusForbidden, map[string]string{"message": a.lic.Reason})
		return
	}
	var b struct {
		ClinicAr, ClinicEn, NameAr, NameEn, Email, Password, Phone, Currency, Country string
	}
	if err := json.NewDecoder(r.Body).Decode(&b); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"message": "The details could not be read"})
		return
	}
	clinicEn := strings.TrimSpace(b.ClinicEn)
	clinicAr := strings.TrimSpace(b.ClinicAr)
	nameEn := strings.TrimSpace(b.NameEn)
	nameAr := strings.TrimSpace(b.NameAr)
	email := strings.ToLower(strings.TrimSpace(b.Email))
	if clinicEn == "" && clinicAr == "" {
		writeJSON(w, http.StatusBadRequest, map[string]string{"message": "Write the clinic name"})
		return
	}
	if nameEn == "" && nameAr == "" {
		writeJSON(w, http.StatusBadRequest, map[string]string{"message": "Write your name"})
		return
	}
	if !strings.Contains(email, "@") || len(b.Password) < 10 {
		writeJSON(w, http.StatusBadRequest, map[string]string{"message": "Write an email and a password of at least 10 characters"})
		return
	}
	hash, err := hashPassword(b.Password)
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"message": err.Error()})
		return
	}
	tx, err := a.db.Begin()
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"message": err.Error()})
		return
	}
	defer tx.Rollback()
	var uid string
	if err := tx.QueryRow(`insert into auth.users (email, encrypted_password) values ($1, $2) returning id::text`, email, hash).Scan(&uid); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"message": "This email is already used on this computer"})
		return
	}
	if _, err := tx.Exec(`select set_config('request.jwt.claim.sub', $1, true)`, uid); err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"message": err.Error()})
		return
	}
	currency, country := strings.TrimSpace(b.Currency), strings.TrimSpace(b.Country)
	if currency == "" {
		currency = "EGP"
	}
	if country == "" {
		country = "EG"
	}
	var clinicID string
	if err := tx.QueryRow(`select public.create_clinic($1, $2, $3, $4, $5, $6)::text`,
		firstNonEmpty(clinicEn, clinicAr), nullIf(clinicAr), currency, country, firstNonEmpty(nameEn, nameAr), nullIf(nameAr)).Scan(&clinicID); err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"message": err.Error()})
		return
	}
	if phone := strings.TrimSpace(b.Phone); phone != "" {
		if _, err := tx.Exec(`update public.clinics set phone = $2 where id = $1::uuid`, clinicID, phone); err != nil {
			log.Printf("saving the clinic phone: %v", err)
		}
	}
	if _, err := tx.Exec(`update public.memberships set email = $2 where clinic_id = $1::uuid and user_id = $3::uuid`, clinicID, email, uid); err != nil {
		log.Printf("saving the owner email: %v", err)
	}
	if err := tx.Commit(); err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"message": err.Error()})
		return
	}
	a.refreshState()
	log.Printf("clinic %s set up", clinicID)
	writeJSON(w, http.StatusOK, map[string]any{"ok": true, "clinic_id": clinicID})
}

// handleStaffPassword lets the clinic manager give a staff member their sign-in, since there is
// no email service inside the clinic.
func (a *App) handleStaffPassword(w http.ResponseWriter, r *http.Request) {
	c, callerOwner := a.callerIsOwner(r)
	if c.Sub == "" {
		writeJSON(w, http.StatusUnauthorized, map[string]string{"message": "Please sign in again"})
		return
	}
	var b struct {
		MembershipID string `json:"membership_id"`
		Email        string `json:"email"`
		Password     string `json:"password"`
	}
	_ = json.NewDecoder(r.Body).Decode(&b)
	email := strings.ToLower(strings.TrimSpace(b.Email))
	if !strings.Contains(email, "@") || len(b.Password) < 10 || b.MembershipID == "" {
		writeJSON(w, http.StatusBadRequest, map[string]string{"message": "Write an email and a password of at least 10 characters"})
		return
	}
	var clinicID string
	var targetIsOwner bool
	if err := a.db.QueryRow(`select clinic_id::text, is_owner from public.memberships where id = $1::uuid`, b.MembershipID).
		Scan(&clinicID, &targetIsOwner); err != nil {
		writeJSON(w, http.StatusNotFound, map[string]string{"message": "Staff member not found"})
		return
	}
	allowed := false
	if err := a.asUser(c.Sub, func(tx *sql.Tx) error {
		return tx.QueryRow(`select app.has_perm($1::uuid, 'staff.manage')`, clinicID).Scan(&allowed)
	}); err != nil || !allowed {
		writeJSON(w, http.StatusForbidden, map[string]string{"message": "Only the clinic manager can do this"})
		return
	}
	// An owner's sign-in is changed by an owner alone. Whoever may add staff could otherwise give
	// the owner's own address a password of their choosing and sign in as the owner, which is the
	// whole clinic -- the pay, the settings, the licence -- in one step.
	if targetIsOwner && !callerOwner {
		writeJSON(w, http.StatusForbidden, map[string]string{"message": "Only an owner can change an owner's sign-in"})
		return
	}
	hash, err := hashPassword(b.Password)
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"message": err.Error()})
		return
	}
	var uid string
	if err := a.db.QueryRow(`select local.set_staff_login($1::uuid, $2, $3, $4::uuid)::text`, b.MembershipID, email, hash, c.Sub).Scan(&uid); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"message": cleanPGError(err)})
		return
	}
	// They choose their own password the first time they sign in.
	if _, err := a.db.Exec(`update auth.users set raw_app_meta_data = raw_app_meta_data || '{"must_set_password": true}'::jsonb where id = $1::uuid`, uid); err != nil {
		log.Printf("marking the new password: %v", err)
	}
	if _, err := a.db.Exec(`delete from auth.refresh_tokens where user_id = $1::uuid`, uid); err != nil {
		log.Printf("clearing sign-ins: %v", err)
	}
	writeJSON(w, http.StatusOK, map[string]any{"ok": true})
}

func cleanPGError(err error) string {
	s := err.Error()
	if i := strings.Index(s, "pq: "); i >= 0 {
		s = s[i+4:]
	}
	return s
}

func firstNonEmpty(a, b string) string {
	if a != "" {
		return a
	}
	return b
}

func nullIf(s string) any {
	if strings.TrimSpace(s) == "" {
		return nil
	}
	return s
}

func (a *App) handleBackupNow(w http.ResponseWriter, r *http.Request) {
	// A backup is a copy of every record in the clinic, and asking for one over and over fills the
	// disk, so this is for the people who run the clinic rather than for anybody signed in.
	c, owner := a.callerIsOwner(r)
	if c.Sub == "" {
		writeJSON(w, http.StatusUnauthorized, map[string]string{"message": "Please sign in again"})
		return
	}
	if !owner {
		allowed := false
		if err := a.asUser(c.Sub, func(tx *sql.Tx) error {
			return tx.QueryRow(`select exists (select 1 from public.memberships m
			                     where m.user_id = $1::uuid and m.active
			                       and app.has_perm(m.clinic_id, 'settings.manage'))`, c.Sub).Scan(&allowed)
		}); err != nil || !allowed {
			writeJSON(w, http.StatusForbidden, map[string]string{"message": "Only the clinic manager can take a backup"})
			return
		}
	}
	path, err := a.TakeBackup("on request")
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"message": err.Error()})
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"ok": true, "file": filepath.Base(path), "at": time.Now()})
}
