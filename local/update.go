package main

import (
	"archive/zip"
	"crypto/ed25519"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"log"
	"net/http"
	"net/url"
	"os"
	"os/exec"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"time"
)

// Updates arrive on their own: the computer asks Physiolize whether a newer version exists, takes a
// backup, and swaps the program in the quiet hours. The clinic's data is never part of an update.

// Physiolize's own key. An update is a program that will run on the clinic's computer with the
// clinic's records within reach, so the clinic takes one only when Physiolize has put its name to
// it. The hash that comes with an update proves nothing on its own: it arrives in the same answer
// as the address to download from, so whoever writes that answer -- anybody carrying a plain http
// connection, anybody who can reach config.json -- used to choose what the computer would run at
// two in the morning, and the clinic would check the file against their own hash and install it.
// This is the public half of the same key pair that signs licences; tools/release signs with the
// private half. To keep them apart, make a second pair with tools/licence -new-key and put its
// public half here instead.
const updatePublicKey = "3cZU3PJ_a0PeoPM7knwaHF2QiMXeJ1xfbgOAE6Dyd7o"

type release struct {
	Version   string `json:"version"`
	URL       string `json:"url"`
	SHA256    string `json:"sha256"`
	Notes     string `json:"notes"`
	Signature string `json:"signature"`
}

// What the signature covers: the version, where the file is, and what the file must hash to.
// Changing any of the three breaks the signature, so the three travel together or not at all.
func (r release) signed() []byte {
	return []byte(r.Version + "\n" + r.URL + "\n" + strings.ToLower(r.SHA256))
}

func verifyRelease(rel release) error { return verifyReleaseWith(updatePublicKey, rel) }

// Split from the line above only so the tests can put their own key pair in place of Physiolize's.
func verifyReleaseWith(publicKey string, rel release) error {
	pub, err := base64.RawURLEncoding.DecodeString(publicKey)
	if err != nil || len(pub) != ed25519.PublicKeySize {
		return fmt.Errorf("this program carries no update key")
	}
	sig, err := base64.RawURLEncoding.DecodeString(strings.TrimSpace(rel.Signature))
	if err != nil || len(sig) != ed25519.SignatureSize {
		return fmt.Errorf("this update carries no signature from Physiolize")
	}
	if !ed25519.Verify(ed25519.PublicKey(pub), rel.signed(), sig) {
		return fmt.Errorf("this update was not signed by Physiolize")
	}
	return nil
}

// Both addresses must be https. Over a plain connection whoever carries the traffic writes the
// answer, and a signature is the only thing left standing between them and the clinic's computer.
func httpsOnly(raw, what string) error {
	u, err := url.Parse(strings.TrimSpace(raw))
	if err != nil || u.Scheme != "https" || u.Host == "" {
		return fmt.Errorf("%s must be an https address", what)
	}
	return nil
}

type updateInfo struct {
	Checked   time.Time `json:"checked_at"`
	Available string    `json:"available"`
	Notes     string    `json:"notes"`
	Applied   string    `json:"applied"`
	Error     string    `json:"error"`
}

var (
	updMu sync.RWMutex
	upd   updateInfo
)

func updateState() updateInfo {
	updMu.RLock()
	defer updMu.RUnlock()
	return upd
}

func setUpdate(fn func(*updateInfo)) {
	updMu.Lock()
	defer updMu.Unlock()
	fn(&upd)
}

func (a *App) updateLoop() {
	time.Sleep(2 * time.Minute)
	for {
		if a.cfg.AutoUpdate {
			rel, err := a.checkUpdate()
			if err != nil {
				log.Printf("checking for updates: %v", err)
			} else if rel != nil && quietHour(time.Now()) {
				if err := a.applyUpdate(*rel); err != nil {
					log.Printf("applying the update: %v", err)
					setUpdate(func(u *updateInfo) { u.Error = err.Error() })
				}
			}
		}
		time.Sleep(6 * time.Hour)
	}
}

// The clinic is asleep between one and five in the morning; an update then disturbs nobody.
func quietHour(t time.Time) bool { return t.Hour() >= 1 && t.Hour() < 5 }

func (a *App) checkUpdate() (*release, error) {
	if a.cfg.UpdateURL == "" {
		return nil, nil
	}
	if err := httpsOnly(a.cfg.UpdateURL, "the update list"); err != nil {
		return nil, err
	}
	client := &http.Client{Timeout: 30 * time.Second}
	resp, err := client.Get(a.cfg.UpdateURL + "?v=" + Version)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("the update list answered %d", resp.StatusCode)
	}
	var rel release
	if err := json.NewDecoder(io.LimitReader(resp.Body, 1<<20)).Decode(&rel); err != nil {
		return nil, err
	}
	setUpdate(func(u *updateInfo) {
		u.Checked = time.Now()
		u.Error = ""
		if newerThan(rel.Version, Version) {
			u.Available, u.Notes = rel.Version, rel.Notes
		} else {
			u.Available, u.Notes = "", ""
		}
	})
	if !newerThan(rel.Version, Version) {
		return nil, nil
	}
	if rel.URL == "" || len(rel.SHA256) != 64 {
		return nil, fmt.Errorf("the update list is incomplete")
	}
	if err := httpsOnly(rel.URL, "the update file"); err != nil {
		return nil, err
	}
	if err := verifyRelease(rel); err != nil {
		setUpdate(func(u *updateInfo) { u.Available, u.Notes = "", ""; u.Error = err.Error() })
		return nil, err
	}
	return &rel, nil
}

func newerThan(a, b string) bool {
	pa, pb := strings.Split(a, "."), strings.Split(b, ".")
	for i := 0; i < 3; i++ {
		var x, y int
		if i < len(pa) {
			x, _ = strconv.Atoi(strings.TrimPrefix(pa[i], "v"))
		}
		if i < len(pb) {
			y, _ = strconv.Atoi(strings.TrimPrefix(pb[i], "v"))
		}
		if x != y {
			return x > y
		}
	}
	return false
}

// applyUpdate downloads the new version, checks it is exactly the file Physiolize published,
// backs the clinic up, puts the new files in place and starts them.
func (a *App) applyUpdate(rel release) error {
	// Checked once when the list was read and once more here: nothing is downloaded, let alone
	// written over the program, until Physiolize's signature on this exact file has been seen.
	if err := httpsOnly(rel.URL, "the update file"); err != nil {
		return err
	}
	if err := verifyRelease(rel); err != nil {
		return err
	}
	log.Printf("updating to %s", rel.Version)
	tmpDir, err := os.MkdirTemp("", "physiolize-update")
	if err != nil {
		return err
	}
	defer os.RemoveAll(tmpDir)

	pkg := filepath.Join(tmpDir, "update.zip")
	if err := download(rel.URL, pkg, rel.SHA256); err != nil {
		return err
	}
	if _, err := a.TakeBackup("before updating to " + rel.Version); err != nil {
		return fmt.Errorf("the backup before updating failed, so the update was left: %w", err)
	}
	zr, err := zip.OpenReader(pkg)
	if err != nil {
		return err
	}
	defer zr.Close()
	exe, err := os.Executable()
	if err != nil {
		return err
	}
	exe, _ = filepath.EvalSymlinks(exe)
	for _, f := range zr.File {
		name := strings.TrimPrefix(filepath.ToSlash(f.Name), "./")
		if strings.Contains(name, "..") || strings.HasSuffix(name, "/") {
			continue
		}
		dst := filepath.Join(a.appDir, filepath.FromSlash(name))
		if err := os.MkdirAll(filepath.Dir(dst), 0o755); err != nil {
			return err
		}
		// A running program cannot be written over, but it can be moved aside.
		if sameFile(dst, exe) {
			old := dst + ".old"
			os.Remove(old)
			if err := os.Rename(dst, old); err != nil {
				return fmt.Errorf("the program file is in use: %w", err)
			}
		}
		rc, err := f.Open()
		if err != nil {
			return err
		}
		out, err := os.OpenFile(dst, os.O_CREATE|os.O_TRUNC|os.O_WRONLY, 0o755)
		if err != nil {
			rc.Close()
			return err
		}
		_, err = io.Copy(out, rc)
		out.Close()
		rc.Close()
		if err != nil {
			return err
		}
	}
	setUpdate(func(u *updateInfo) { u.Applied = rel.Version; u.Available = "" })
	log.Printf("update %s in place; restarting", rel.Version)
	cmd := exec.Command(exe, os.Args[1:]...)
	cmd.Dir = a.appDir
	if err := cmd.Start(); err != nil {
		return fmt.Errorf("the new version did not start: %w", err)
	}
	// The new program waits for this one to let go of the port.
	go func() {
		time.Sleep(2 * time.Second)
		os.Exit(0)
	}()
	return nil
}

func sameFile(a, b string) bool {
	ai, err1 := os.Stat(a)
	bi, err2 := os.Stat(b)
	if err1 != nil || err2 != nil {
		return strings.EqualFold(filepath.Clean(a), filepath.Clean(b))
	}
	return os.SameFile(ai, bi)
}

func download(url, dst, want string) error {
	client := &http.Client{Timeout: 30 * time.Minute}
	resp, err := client.Get(url)
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return fmt.Errorf("the download answered %d", resp.StatusCode)
	}
	out, err := os.Create(dst)
	if err != nil {
		return err
	}
	sum := sha256.New()
	if _, err := io.Copy(io.MultiWriter(out, sum), io.LimitReader(resp.Body, 1<<30)); err != nil {
		out.Close()
		return err
	}
	out.Close()
	got := hex.EncodeToString(sum.Sum(nil))
	if !strings.EqualFold(got, want) {
		return fmt.Errorf("the downloaded file is not the one Physiolize published")
	}
	return nil
}

func (a *App) handleUpdateNow(w http.ResponseWriter, r *http.Request) {
	c, owner := a.callerIsOwner(r)
	if c.Sub == "" {
		writeJSON(w, http.StatusUnauthorized, map[string]string{"message": "Please sign in again"})
		return
	}
	if !owner {
		writeJSON(w, http.StatusForbidden, map[string]string{"message": "Only the clinic owner can install an update"})
		return
	}
	rel, err := a.checkUpdate()
	if err != nil {
		writeJSON(w, http.StatusBadGateway, map[string]string{"message": err.Error()})
		return
	}
	if rel == nil {
		writeJSON(w, http.StatusOK, map[string]any{"ok": true, "up_to_date": true, "version": Version})
		return
	}
	if r.Method != http.MethodPost {
		writeJSON(w, http.StatusOK, map[string]any{"ok": true, "available": rel.Version, "notes": rel.Notes})
		return
	}
	go func() {
		if err := a.applyUpdate(*rel); err != nil {
			log.Printf("applying the update: %v", err)
			setUpdate(func(u *updateInfo) { u.Error = err.Error() })
		}
	}()
	writeJSON(w, http.StatusOK, map[string]any{"ok": true, "updating": rel.Version})
}
