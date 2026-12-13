package main

import (
	"crypto/pbkdf2"
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"database/sql"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"log"
	"net"
	"net/http"
	"strings"
	"sync"
	"time"
)

const (
	accessLife  = time.Hour
	refreshLife = 30 * 24 * time.Hour
	kdfRounds   = 210000
)

type userRow struct {
	ID       string
	Email    string
	Hash     sql.NullString
	AppMeta  []byte
	UserMeta []byte
	Created  time.Time
	Updated  time.Time
}

// hashPassword stores a password so that the stored form cannot be turned back into it.
func hashPassword(pw string) (string, error) {
	salt := make([]byte, 16)
	if _, err := rand.Read(salt); err != nil {
		return "", err
	}
	key, err := pbkdf2.Key(sha256.New, pw, salt, kdfRounds, 32)
	if err != nil {
		return "", err
	}
	return fmt.Sprintf("pbkdf2$sha256$%d$%s$%s", kdfRounds, b64(salt), b64(key)), nil
}

func checkPassword(stored, pw string) bool {
	parts := strings.Split(stored, "$")
	if len(parts) != 5 || parts[0] != "pbkdf2" || parts[1] != "sha256" {
		return false
	}
	var rounds int
	fmt.Sscanf(parts[2], "%d", &rounds)
	salt, err1 := base64.RawURLEncoding.DecodeString(parts[3])
	want, err2 := base64.RawURLEncoding.DecodeString(parts[4])
	if err1 != nil || err2 != nil || rounds <= 0 {
		return false
	}
	got, err := pbkdf2.Key(sha256.New, pw, salt, rounds, len(want))
	if err != nil {
		return false
	}
	return subtle.ConstantTimeCompare(got, want) == 1
}

// Too many wrong passwords in a row from one place must not be free.
type attempts struct {
	mu sync.Mutex
	m  map[string][]time.Time
}

var tries = &attempts{m: map[string][]time.Time{}}

func (a *attempts) blocked(key string) bool {
	a.mu.Lock()
	defer a.mu.Unlock()
	cut := time.Now().Add(-15 * time.Minute)
	kept := a.m[key][:0]
	for _, t := range a.m[key] {
		if t.After(cut) {
			kept = append(kept, t)
		}
	}
	a.m[key] = kept
	return len(kept) >= 10
}

func (a *attempts) failed(key string) {
	a.mu.Lock()
	defer a.mu.Unlock()
	a.m[key] = append(a.m[key], time.Now())
}

func (a *attempts) passed(key string) {
	a.mu.Lock()
	defer a.mu.Unlock()
	delete(a.m, key)
}

func authError(w http.ResponseWriter, status int, msg string) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	json.NewEncoder(w).Encode(map[string]any{"error": "invalid_grant", "error_description": msg, "message": msg, "msg": msg})
}

func (a *App) userByEmail(email string) (*userRow, error) {
	u := &userRow{}
	err := a.db.QueryRow(`select id::text, coalesce(email,''), encrypted_password, raw_app_meta_data, raw_user_meta_data, created_at, updated_at
	                      from auth.users where lower(email) = lower($1)`, strings.TrimSpace(email)).
		Scan(&u.ID, &u.Email, &u.Hash, &u.AppMeta, &u.UserMeta, &u.Created, &u.Updated)
	if err != nil {
		return nil, err
	}
	return u, nil
}

func (a *App) userByID(id string) (*userRow, error) {
	u := &userRow{}
	err := a.db.QueryRow(`select id::text, coalesce(email,''), encrypted_password, raw_app_meta_data, raw_user_meta_data, created_at, updated_at
	                      from auth.users where id = $1::uuid`, id).
		Scan(&u.ID, &u.Email, &u.Hash, &u.AppMeta, &u.UserMeta, &u.Created, &u.Updated)
	if err != nil {
		return nil, err
	}
	return u, nil
}

func (u *userRow) json() map[string]any {
	app := map[string]any{}
	meta := map[string]any{}
	_ = json.Unmarshal(u.AppMeta, &app)
	_ = json.Unmarshal(u.UserMeta, &meta)
	return map[string]any{
		"id": u.ID, "aud": "authenticated", "role": "authenticated", "email": u.Email,
		"email_confirmed_at": u.Created, "confirmed_at": u.Created,
		"app_metadata": app, "user_metadata": meta, "identities": []any{},
		"created_at": u.Created, "updated_at": u.Updated,
	}
}

// session is what the app keeps after signing in: a key for the API and a way to renew it.
func (a *App) session(u *userRow) (map[string]any, error) {
	app := map[string]any{}
	meta := map[string]any{}
	_ = json.Unmarshal(u.AppMeta, &app)
	_ = json.Unmarshal(u.UserMeta, &meta)
	now := time.Now()
	access := a.signJWT(Claims{Sub: u.ID, Role: "authenticated", Aud: "authenticated", Email: u.Email,
		AppMeta: app, UserMeta: meta, Iat: now.Unix(), Exp: now.Add(accessLife).Unix()})
	raw := make([]byte, 32)
	if _, err := rand.Read(raw); err != nil {
		return nil, err
	}
	refresh := hex.EncodeToString(raw)
	sum := sha256.Sum256([]byte(refresh))
	if _, err := a.db.Exec(`insert into auth.refresh_tokens (token_hash, user_id, expires_at) values ($1, $2::uuid, $3)`,
		hex.EncodeToString(sum[:]), u.ID, now.Add(refreshLife)); err != nil {
		return nil, err
	}
	return map[string]any{
		"access_token": access, "token_type": "bearer",
		"expires_in": int(accessLife.Seconds()), "expires_at": now.Add(accessLife).Unix(),
		"refresh_token": refresh, "user": u.json(),
	}, nil
}

func (a *App) handleToken(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Email        string `json:"email"`
		Password     string `json:"password"`
		RefreshToken string `json:"refresh_token"`
	}
	_ = json.NewDecoder(r.Body).Decode(&body)
	switch r.URL.Query().Get("grant_type") {
	case "password":
		key := strings.ToLower(strings.TrimSpace(body.Email)) + "|" + clientIP(r)
		if tries.blocked(key) {
			authError(w, http.StatusTooManyRequests, "Too many wrong passwords. Wait a few minutes and try again.")
			return
		}
		u, err := a.userByEmail(body.Email)
		if err != nil || !u.Hash.Valid || !checkPassword(u.Hash.String, body.Password) {
			tries.failed(key)
			authError(w, http.StatusBadRequest, "Wrong email or password")
			return
		}
		tries.passed(key)
		s, err := a.session(u)
		if err != nil {
			authError(w, http.StatusInternalServerError, err.Error())
			return
		}
		writeJSON(w, http.StatusOK, s)
	case "refresh_token":
		sum := sha256.Sum256([]byte(body.RefreshToken))
		hash := hex.EncodeToString(sum[:])
		var uid string
		err := a.db.QueryRow(`delete from auth.refresh_tokens where token_hash = $1 and expires_at > now() returning user_id::text`, hash).Scan(&uid)
		if err != nil {
			authError(w, http.StatusBadRequest, "Please sign in again")
			return
		}
		u, err := a.userByID(uid)
		if err != nil {
			authError(w, http.StatusBadRequest, "Please sign in again")
			return
		}
		s, err := a.session(u)
		if err != nil {
			authError(w, http.StatusInternalServerError, err.Error())
			return
		}
		writeJSON(w, http.StatusOK, s)
	default:
		authError(w, http.StatusBadRequest, "Unsupported sign-in method")
	}
}

// The person signed in on this request, or nothing.
func (a *App) caller(r *http.Request) (Claims, bool) {
	c, err := a.parseJWT(bearer(r))
	if err != nil || c.Sub == "" || c.Role != "authenticated" {
		return Claims{}, false
	}
	return c, true
}

// callerIsOwner says whether the signed-in person owns the clinic on this computer. The clinic
// edition answers every device on the clinic network, so the few pages that change the program
// itself -- the licence, the updates, the backups -- ask for the owner and not merely for whoever
// happens to be signed in at the front desk.
func (a *App) callerIsOwner(r *http.Request) (Claims, bool) {
	c, ok := a.caller(r)
	if !ok {
		return Claims{}, false
	}
	owner := false
	if err := a.asUser(c.Sub, func(tx *sql.Tx) error {
		return tx.QueryRow(`select exists (select 1 from public.memberships m
		                     where m.user_id = $1::uuid and m.active and m.is_owner)`, c.Sub).Scan(&owner)
	}); err != nil {
		log.Printf("checking the owner: %v", err)
		return c, false
	}
	return c, owner
}

func (a *App) handleUser(w http.ResponseWriter, r *http.Request) {
	c, ok := a.caller(r)
	if !ok {
		authError(w, http.StatusUnauthorized, "Please sign in again")
		return
	}
	u, err := a.userByID(c.Sub)
	if err != nil {
		authError(w, http.StatusUnauthorized, "Please sign in again")
		return
	}
	if r.Method == http.MethodGet {
		writeJSON(w, http.StatusOK, u.json())
		return
	}
	var body struct {
		Password string         `json:"password"`
		Data     map[string]any `json:"data"`
	}
	_ = json.NewDecoder(r.Body).Decode(&body)
	if body.Password != "" {
		if len(body.Password) < 10 {
			authError(w, http.StatusBadRequest, "Use at least 10 characters")
			return
		}
		hash, err := hashPassword(body.Password)
		if err != nil {
			authError(w, http.StatusInternalServerError, err.Error())
			return
		}
		if _, err := a.db.Exec(`update auth.users set encrypted_password = $2, updated_at = now() where id = $1::uuid`, c.Sub, hash); err != nil {
			authError(w, http.StatusInternalServerError, err.Error())
			return
		}
	}
	if body.Data != nil {
		b, _ := json.Marshal(body.Data)
		if _, err := a.db.Exec(`update auth.users set raw_user_meta_data = raw_user_meta_data || $2::jsonb, updated_at = now() where id = $1::uuid`, c.Sub, string(b)); err != nil {
			authError(w, http.StatusInternalServerError, err.Error())
			return
		}
	}
	u, err = a.userByID(c.Sub)
	if err != nil {
		authError(w, http.StatusInternalServerError, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, u.json())
}

func (a *App) handleLogout(w http.ResponseWriter, r *http.Request) {
	if c, ok := a.caller(r); ok {
		if _, err := a.db.Exec(`delete from auth.refresh_tokens where user_id = $1::uuid`, c.Sub); err != nil {
			log.Printf("signing out: %v", err)
		}
	}
	w.WriteHeader(http.StatusNoContent)
}

// There is no email service in the clinic, so a forgotten password is set by the clinic manager.
func (a *App) handleRecover(w http.ResponseWriter, _ *http.Request) {
	authError(w, http.StatusBadRequest, "Ask the clinic manager to set a new password for you from the Staff page.")
}

func (a *App) handleSignup(w http.ResponseWriter, _ *http.Request) {
	authError(w, http.StatusForbidden, "Accounts are created by the clinic manager from the Staff page.")
}

func clientIP(r *http.Request) string {
	host, _, err := net.SplitHostPort(r.RemoteAddr)
	if err != nil {
		return r.RemoteAddr
	}
	return host
}

func writeJSON(w http.ResponseWriter, status int, body any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(body)
}
