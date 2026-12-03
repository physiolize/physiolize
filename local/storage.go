package main

import (
	"database/sql"
	"encoding/json"
	"fmt"
	"io"
	"log"
	"mime/multipart"
	"net/http"
	"os"
	"path"
	"path/filepath"
	"strings"
	"time"
)

const maxUpload = 20 << 20

// Files the clinic uploads (x-rays, reports) live in a folder beside the database, and are
// served only to people the clinic's own rules allow to see that patient.
func (a *App) handleStorage(w http.ResponseWriter, r *http.Request) {
	rest := strings.TrimPrefix(r.URL.Path, "/storage/v1")
	switch {
	case r.Method == http.MethodPost && strings.HasPrefix(rest, "/object/sign/"):
		a.signFile(w, r, strings.TrimPrefix(rest, "/object/sign/"))
	case r.Method == http.MethodGet && strings.HasPrefix(rest, "/object/sign/"):
		a.readSigned(w, r, strings.TrimPrefix(rest, "/object/sign/"))
	case (r.Method == http.MethodPost || r.Method == http.MethodPut) && strings.HasPrefix(rest, "/object/"):
		a.uploadFile(w, r, strings.TrimPrefix(rest, "/object/"))
	default:
		writeJSON(w, http.StatusNotFound, map[string]string{"message": "Not found"})
	}
}

// splitPath turns "patient-files/<clinic>/<patient>/<name>" into its parts, refusing anything
// that tries to climb out of the files folder.
func splitPath(p string) (bucket, rel string, ok bool) {
	p = strings.TrimPrefix(path.Clean("/"+strings.TrimPrefix(p, "/")), "/")
	parts := strings.SplitN(p, "/", 2)
	if len(parts) != 2 || parts[1] == "" || strings.Contains(parts[1], "..") {
		return "", "", false
	}
	return parts[0], parts[1], true
}

// mayUse answers with the clinic's own rules, as the person asking.
func (a *App) mayUse(uid, bucket, rel string, write bool) bool {
	if bucket != "patient-files" {
		return false
	}
	parts := strings.Split(rel, "/")
	if len(parts) < 3 {
		return false
	}
	clinic, patient := parts[0], parts[1]
	perm := "clinical.view"
	if write {
		perm = "clinical.edit"
	}
	var allowed bool
	err := a.asUser(uid, func(tx *sql.Tx) error {
		return tx.QueryRow(`select app.has_perm($1::uuid, $2) and app.can_see_patient_id($3::uuid)`, clinic, perm, patient).Scan(&allowed)
	})
	if err != nil {
		log.Printf("file permission check: %v", err)
		return false
	}
	return allowed
}

// asUser runs a query as the signed-in person, so the database applies the same rules as the API.
func (a *App) asUser(uid string, fn func(*sql.Tx) error) error {
	tx, err := a.db.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()
	if _, err := tx.Exec(`select set_config('request.jwt.claim.sub', $1, true)`, uid); err != nil {
		return err
	}
	if _, err := tx.Exec(`set local role authenticated`); err != nil {
		return err
	}
	if err := fn(tx); err != nil {
		return err
	}
	return tx.Commit()
}

func (a *App) filePath(bucket, rel string) string {
	return filepath.Join(a.dataDir, "files", bucket, filepath.FromSlash(rel))
}

func (a *App) uploadFile(w http.ResponseWriter, r *http.Request, p string) {
	c, ok := a.caller(r)
	if !ok {
		writeJSON(w, http.StatusUnauthorized, map[string]string{"message": "Please sign in again"})
		return
	}
	bucket, rel, ok := splitPath(p)
	if !ok || !a.mayUse(c.Sub, bucket, rel, true) {
		writeJSON(w, http.StatusForbidden, map[string]string{"message": "You do not have permission for this file"})
		return
	}
	full := a.filePath(bucket, rel)
	if _, err := os.Stat(full); err == nil && r.Header.Get("x-upsert") != "true" {
		writeJSON(w, http.StatusConflict, map[string]string{"message": "A file with this name already exists"})
		return
	}
	if err := os.MkdirAll(filepath.Dir(full), 0o755); err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"message": err.Error()})
		return
	}
	r.Body = http.MaxBytesReader(w, r.Body, maxUpload+(1<<20))
	body := io.Reader(r.Body)
	if strings.HasPrefix(r.Header.Get("Content-Type"), "multipart/form-data") {
		// The browser client sends the file under an empty field name, which Go's form parser drops,
		// so the multipart stream is read directly and the first part carrying a file is taken.
		mr, err := r.MultipartReader()
		if err != nil {
			writeJSON(w, http.StatusBadRequest, map[string]string{"message": "The file could not be read"})
			return
		}
		var part *multipart.Part
		for {
			p, err := mr.NextPart()
			if err == io.EOF {
				break
			}
			if err != nil {
				writeJSON(w, http.StatusBadRequest, map[string]string{"message": "The file could not be read"})
				return
			}
			if p.FileName() != "" {
				part = p
				break
			}
			p.Close()
		}
		if part == nil {
			writeJSON(w, http.StatusBadRequest, map[string]string{"message": "The file is missing"})
			return
		}
		defer part.Close()
		body = part
	}
	tmp := full + ".part"
	out, err := os.Create(tmp)
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"message": err.Error()})
		return
	}
	if _, err := io.Copy(out, body); err != nil {
		out.Close()
		os.Remove(tmp)
		writeJSON(w, http.StatusBadRequest, map[string]string{"message": "The file is too large or was cut off"})
		return
	}
	out.Close()
	if err := os.Rename(tmp, full); err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"message": err.Error()})
		return
	}
	if _, err := a.db.Exec(`insert into storage.objects (bucket_id, name, owner) values ($1, $2, $3::uuid)
	                        on conflict (bucket_id, name) do update set owner = excluded.owner`, bucket, rel, c.Sub); err != nil {
		log.Printf("recording the file: %v", err)
	}
	writeJSON(w, http.StatusOK, map[string]any{"Key": bucket + "/" + rel, "Id": bucket + "/" + rel, "path": rel})
}

func (a *App) signFile(w http.ResponseWriter, r *http.Request, p string) {
	c, ok := a.caller(r)
	if !ok {
		writeJSON(w, http.StatusUnauthorized, map[string]string{"message": "Please sign in again"})
		return
	}
	bucket, rel, ok := splitPath(p)
	if !ok || !a.mayUse(c.Sub, bucket, rel, false) {
		writeJSON(w, http.StatusForbidden, map[string]string{"message": "You do not have permission for this file"})
		return
	}
	if _, err := os.Stat(a.filePath(bucket, rel)); err != nil {
		writeJSON(w, http.StatusNotFound, map[string]string{"message": "This file is not on this computer"})
		return
	}
	var body struct {
		ExpiresIn int `json:"expiresIn"`
	}
	_ = json.NewDecoder(r.Body).Decode(&body)
	life := time.Duration(body.ExpiresIn) * time.Second
	if life <= 0 || life > time.Hour {
		life = 10 * time.Minute
	}
	now := time.Now()
	token := a.signJWT(Claims{Sub: c.Sub, Role: "file", Email: bucket + "/" + rel, Iat: now.Unix(), Exp: now.Add(life).Unix()})
	writeJSON(w, http.StatusOK, map[string]string{"signedURL": "/object/sign/" + bucket + "/" + rel + "?token=" + token})
}

func (a *App) readSigned(w http.ResponseWriter, r *http.Request, p string) {
	bucket, rel, ok := splitPath(p)
	if !ok {
		writeJSON(w, http.StatusNotFound, map[string]string{"message": "Not found"})
		return
	}
	c, err := a.parseJWT(r.URL.Query().Get("token"))
	if err != nil || c.Role != "file" || c.Email != bucket+"/"+rel {
		writeJSON(w, http.StatusForbidden, map[string]string{"message": "This link has expired"})
		return
	}
	full := a.filePath(bucket, rel)
	f, err := os.Open(full)
	if err != nil {
		writeJSON(w, http.StatusNotFound, map[string]string{"message": "This file is not on this computer"})
		return
	}
	defer f.Close()
	info, err := f.Stat()
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"message": err.Error()})
		return
	}
	w.Header().Set("Cache-Control", "private, max-age=60")
	w.Header().Set("Content-Disposition", fmt.Sprintf("inline; filename=%q", filepath.Base(rel)))
	http.ServeContent(w, r, filepath.Base(rel), info.ModTime(), f)
}
