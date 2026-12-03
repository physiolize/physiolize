package main

import (
	"fmt"
	"log"
	"net"
	"net/http"
	"net/http/httputil"
	"net/url"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"time"
)

// Rest is PostgREST: the same API the cloud edition uses, so the app and the database rules
// behave exactly as they do online.
type Rest struct {
	cmd   *exec.Cmd
	port  int
	proxy *httputil.ReverseProxy
}

func StartRest(appDir, dataDir string, cfg Config) (*Rest, error) {
	bin := filepath.Join(appDir, "runtime", exeName("postgrest"))
	if _, err := os.Stat(bin); err != nil {
		return nil, fmt.Errorf("the API program is missing from %s", bin)
	}
	conf := strings.Join([]string{
		fmt.Sprintf(`db-uri = "postgres://authenticator@127.0.0.1:%d/physiolize"`, cfg.PGPort),
		`db-schemas = "public"`,
		`db-anon-role = "anon"`,
		`server-host = "127.0.0.1"`,
		fmt.Sprintf(`server-port = %d`, cfg.RestPort),
		fmt.Sprintf(`jwt-secret = "%s"`, cfg.JWTSecret),
		`db-pool = 10`,
		`log-level = "error"`,
		"",
	}, "\n")
	path := filepath.Join(dataDir, "postgrest.conf")
	if err := os.WriteFile(path, []byte(conf), 0o600); err != nil {
		return nil, err
	}
	logFile, err := os.OpenFile(filepath.Join(dataDir, "logs", "api.log"), os.O_CREATE|os.O_WRONLY|os.O_APPEND, 0o644)
	if err != nil {
		return nil, err
	}
	cmd := exec.Command(bin, path)
	cmd.Stdout, cmd.Stderr = logFile, logFile
	if err := cmd.Start(); err != nil {
		return nil, fmt.Errorf("the API did not start: %w", err)
	}
	target, _ := url.Parse(fmt.Sprintf("http://127.0.0.1:%d", cfg.RestPort))
	r := &Rest{cmd: cmd, port: cfg.RestPort, proxy: httputil.NewSingleHostReverseProxy(target)}
	r.proxy.ErrorHandler = func(w http.ResponseWriter, _ *http.Request, err error) {
		log.Printf("api: %v", err)
		http.Error(w, `{"message":"The system is still starting. Try again in a moment."}`, http.StatusBadGateway)
	}
	if err := waitPort(cfg.RestPort, 60*time.Second); err != nil {
		cmd.Process.Kill()
		return nil, fmt.Errorf("the API did not answer: %w", err)
	}
	log.Printf("api ready on port %d", cfg.RestPort)
	return r, nil
}

func (r *Rest) Stop() {
	if r.cmd != nil && r.cmd.Process != nil {
		_ = r.cmd.Process.Kill()
		_, _ = r.cmd.Process.Wait()
	}
}

func waitPort(port int, limit time.Duration) error {
	deadline := time.Now().Add(limit)
	for time.Now().Before(deadline) {
		c, err := net.DialTimeout("tcp", fmt.Sprintf("127.0.0.1:%d", port), time.Second)
		if err == nil {
			c.Close()
			return nil
		}
		time.Sleep(500 * time.Millisecond)
	}
	return fmt.Errorf("nothing answered on port %d", port)
}

// handleRest passes the app's calls to the API. The app ships with the cloud's public key, which
// means nothing here, so every call carries a key this computer issued: the signed-in person's,
// or the signed-out one that can read nothing.
func (a *App) handleRest(w http.ResponseWriter, req *http.Request) {
	req.URL.Path = strings.TrimPrefix(req.URL.Path, "/rest/v1")
	if req.URL.Path == "" {
		req.URL.Path = "/"
	}
	token := bearer(req)
	if _, err := a.parseJWT(token); err != nil {
		token = a.anonJWT()
	}
	req.Header.Set("Authorization", "Bearer "+token)
	req.Header.Del("apikey")
	a.rest.proxy.ServeHTTP(w, req)
}

func bearer(req *http.Request) string {
	h := req.Header.Get("Authorization")
	if len(h) > 7 && strings.EqualFold(h[:7], "bearer ") {
		return strings.TrimSpace(h[7:])
	}
	return ""
}
