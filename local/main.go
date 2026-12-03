// Physiolize clinic edition: one program that runs the whole system on the clinic's own computer.
// It starts the database, serves the app to every device on the clinic network, keeps the files,
// and takes a backup every day. Nothing leaves the clinic except the backup copy the clinic chooses.
package main

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"log"
	"net"
	"net/http"
	"os"
	"os/signal"
	"path/filepath"
	"runtime"
	"strings"
	"syscall"
	"time"
)

const Version = "1.6.0"

type Config struct {
	HTTPPort   int    `json:"http_port"`
	PGPort     int    `json:"pg_port"`
	RestPort   int    `json:"rest_port"`
	JWTSecret  string `json:"jwt_secret"`
	InstallID  string `json:"install_id"`
	Licence    string `json:"licence"`
	DriveDir   string `json:"drive_dir"`
	BackupHour int    `json:"backup_hour"`
	KeepDays   int    `json:"keep_days"`
	UpdateURL  string `json:"update_url"`
	AutoUpdate bool   `json:"auto_update"`
}

type App struct {
	cfg     Config
	cfgPath string
	appDir  string // where the program and the app files live
	dataDir string // where the clinic's data lives
	db      *DB
	pg      *Postgres
	rest    *Rest
	lic     Licence
	started time.Time
	logf    *os.File
}

func main() {
	var dataFlag, restore string
	var showPrint, showVersion bool
	flag.StringVar(&dataFlag, "data", "", "folder for the clinic's data")
	flag.StringVar(&restore, "restore", "", "restore a backup file and exit")
	flag.BoolVar(&showPrint, "fingerprint", false, "print this computer's fingerprint and exit")
	flag.BoolVar(&showVersion, "version", false, "print the version and exit")
	flag.Parse()

	if showVersion {
		fmt.Println(Version)
		return
	}
	if showPrint {
		fmt.Println(Fingerprint())
		return
	}

	app, err := NewApp(dataFlag)
	if err != nil {
		fatal(err)
	}
	if restore != "" {
		if err := app.RunRestore(restore); err != nil {
			fatal(err)
		}
		return
	}
	if err := app.Run(); err != nil {
		fatal(err)
	}
}

// nonASCII returns the first run in s that is not a plain ASCII character, or "" when all are.
func nonASCII(s string) string {
	for _, r := range s {
		if r > 127 {
			return string(r)
		}
	}
	return ""
}

func fatal(err error) {
	fmt.Fprintf(os.Stderr, "\nPhysiolize could not start: %v\n\n", err)
	// A double-clicked window must not vanish before the message is read.
	if runtime.GOOS == "windows" {
		fmt.Fprintln(os.Stderr, "Press Enter to close.")
		fmt.Scanln()
	}
	os.Exit(1)
}

func NewApp(dataFlag string) (*App, error) {
	exe, err := os.Executable()
	if err != nil {
		return nil, err
	}
	appDir := filepath.Dir(exe)
	// PostgreSQL on Windows cannot run from a folder whose path has non-English letters (Arabic,
	// accents) — it fails to find its own programs. Catch it here with a message anyone can act on,
	// instead of the database's cryptic error.
	if bad := nonASCII(appDir); bad != "" {
		return nil, fmt.Errorf("the folder path contains characters the database cannot handle (%q).\n  Move the Physiolize folder to a simple English path such as C:\\Physiolize\n  (not on the Desktop, not inside OneDrive, no Arabic letters or accents in the path).\n  ضع مجلد Physiolize في مسار انجليزي بسيط مثل C:\\Physiolize بدون حروف عربية وبعيدا عن سطح المكتب وOneDrive", bad)
	}
	if strings.Contains(strings.ToLower(appDir), "onedrive") {
		return nil, fmt.Errorf("the Physiolize folder is inside OneDrive, which syncs and locks the database files.\n  Move it to C:\\Physiolize instead.\n  انقل مجلد Physiolize الى C:\\Physiolize لانه حاليا داخل OneDrive")
	}
	dataDir := dataFlag
	if dataDir == "" {
		dataDir = os.Getenv("PHYSIOLIZE_DATA")
	}
	if dataDir == "" {
		dataDir = defaultDataDir()
	}
	for _, d := range []string{dataDir, filepath.Join(dataDir, "files"), filepath.Join(dataDir, "backups"), filepath.Join(dataDir, "logs")} {
		if err := os.MkdirAll(d, 0o755); err != nil {
			return nil, err
		}
	}
	a := &App{appDir: appDir, dataDir: dataDir, cfgPath: filepath.Join(dataDir, "config.json"), started: time.Now()}
	if err := a.loadConfig(); err != nil {
		return nil, err
	}
	return a, nil
}

func defaultDataDir() string {
	switch runtime.GOOS {
	case "windows":
		base := os.Getenv("ProgramData")
		if base == "" {
			base = `C:\ProgramData`
		}
		return filepath.Join(base, "Physiolize")
	default:
		home, _ := os.UserHomeDir()
		return filepath.Join(home, ".physiolize")
	}
}

func (a *App) loadConfig() error {
	a.cfg = Config{HTTPPort: 8787, PGPort: 54330, RestPort: 3001, BackupHour: 2, KeepDays: 14,
		UpdateURL: "https://physiolize.github.io/physiolize/local/latest.json", AutoUpdate: true}
	b, err := os.ReadFile(a.cfgPath)
	if err == nil {
		if err := json.Unmarshal(b, &a.cfg); err != nil {
			return fmt.Errorf("config.json is damaged: %w", err)
		}
	} else if !errors.Is(err, os.ErrNotExist) {
		return err
	}
	if a.cfg.JWTSecret == "" {
		a.cfg.JWTSecret = randomHex(32)
	}
	if a.cfg.InstallID == "" {
		a.cfg.InstallID = randomHex(8)
	}
	if a.cfg.KeepDays <= 0 {
		a.cfg.KeepDays = 14
	}
	return a.saveConfig()
}

func (a *App) saveConfig() error {
	b, err := json.MarshalIndent(a.cfg, "", "  ")
	if err != nil {
		return err
	}
	return os.WriteFile(a.cfgPath, b, 0o600)
}

func randomHex(n int) string {
	b := make([]byte, n)
	if _, err := rand.Read(b); err != nil {
		panic(err)
	}
	return hex.EncodeToString(b)
}

// Run starts the database, the API and the web server, and keeps them up until the program is closed.
func (a *App) Run() error {
	a.openLog()
	log.Printf("Physiolize %s starting; data in %s", Version, a.dataDir)
	a.lic = CheckLicence(a.cfg.Licence)

	var err error
	a.pg, err = StartPostgres(a.appDir, a.dataDir, a.cfg.PGPort)
	if err != nil {
		return err
	}
	defer a.pg.Stop()

	a.db, err = OpenDB(a.cfg.PGPort)
	if err != nil {
		return err
	}
	defer a.db.Close()

	if err := a.db.Migrate(a.appDir); err != nil {
		return err
	}

	a.rest, err = StartRest(a.appDir, a.dataDir, a.cfg)
	if err != nil {
		return err
	}
	defer a.rest.Stop()

	go a.backupLoop()
	go a.updateLoop()

	srv := &http.Server{
		Addr:              fmt.Sprintf(":%d", a.cfg.HTTPPort),
		Handler:           a.routes(),
		ReadHeaderTimeout: 20 * time.Second,
	}
	errc := make(chan error, 1)
	go func() {
		log.Printf("ready on %s", strings.Join(a.addresses(), "  "))
		fmt.Printf("\n  Physiolize is running.\n  On this computer:   http://localhost:%d\n", a.cfg.HTTPPort)
		for _, u := range a.addresses() {
			if !strings.Contains(u, "localhost") {
				fmt.Printf("  On the clinic Wi-Fi: %s\n", u)
			}
		}
		fmt.Printf("\n  Leave this window open while the clinic is working.\n\n")
		errc <- srv.ListenAndServe()
	}()

	stop := make(chan os.Signal, 1)
	signal.Notify(stop, os.Interrupt, syscall.SIGTERM)
	select {
	case err := <-errc:
		if !errors.Is(err, http.ErrServerClosed) {
			return err
		}
	case <-stop:
		log.Print("shutting down")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	_ = srv.Shutdown(ctx)
	return nil
}

func (a *App) openLog() {
	p := filepath.Join(a.dataDir, "logs", "server.log")
	f, err := os.OpenFile(p, os.O_CREATE|os.O_WRONLY|os.O_APPEND, 0o644)
	if err != nil {
		return
	}
	a.logf = f
	log.SetOutput(f)
	log.SetFlags(log.LstdFlags)
}

// The addresses the clinic's devices can use.
func (a *App) addresses() []string {
	out := []string{fmt.Sprintf("http://localhost:%d", a.cfg.HTTPPort)}
	ifaces, err := net.Interfaces()
	if err != nil {
		return out
	}
	for _, i := range ifaces {
		if i.Flags&net.FlagUp == 0 || i.Flags&net.FlagLoopback != 0 {
			continue
		}
		addrs, _ := i.Addrs()
		for _, addr := range addrs {
			ip, ok := addr.(*net.IPNet)
			if !ok || ip.IP.To4() == nil {
				continue
			}
			out = append(out, fmt.Sprintf("http://%s:%d", ip.IP.String(), a.cfg.HTTPPort))
		}
	}
	return out
}
