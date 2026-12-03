package main

import (
	"database/sql"
	"fmt"
	"log"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"sort"
	"strings"
	"time"

	_ "github.com/lib/pq"
)

// Postgres is the clinic's database, running from the folder next to the program.
type Postgres struct {
	bin  string // folder holding initdb, pg_ctl and postgres
	data string
	port int
}

func exeName(name string) string {
	if runtime.GOOS == "windows" {
		return name + ".exe"
	}
	return name
}

// StartPostgres prepares the database folder on the first run and starts the server.
// It listens on this computer only: the clinic's devices reach the system through the web server.
func StartPostgres(appDir, dataDir string, port int) (*Postgres, error) {
	p := &Postgres{bin: filepath.Join(appDir, "runtime", "pgsql", "bin"), data: filepath.Join(dataDir, "db"), port: port}
	if _, err := os.Stat(filepath.Join(p.bin, exeName("postgres"))); err != nil {
		return nil, fmt.Errorf("the database files are missing from %s", p.bin)
	}
	if _, err := os.Stat(filepath.Join(p.data, "PG_VERSION")); err != nil {
		if err := p.initdb(); err != nil {
			return nil, err
		}
	}
	if err := p.write(); err != nil {
		return nil, err
	}
	if err := p.ctl("start", "-w", "-t", "120", "-o", fmt.Sprintf("-p %d", port)); err != nil {
		return nil, fmt.Errorf("the database did not start: %w", err)
	}
	if err := p.ensureDatabase(); err != nil {
		p.Stop()
		return nil, err
	}
	log.Printf("database ready on port %d", port)
	return p, nil
}

func (p *Postgres) initdb() error {
	log.Print("preparing the database for the first time")
	if err := os.MkdirAll(filepath.Dir(p.data), 0o755); err != nil {
		return err
	}
	cmd := exec.Command(filepath.Join(p.bin, exeName("initdb")), "-D", p.data, "-U", "postgres",
		"-A", "trust", "-E", "UTF8", "--locale=C")
	cmd.Env = p.env()
	if out, err := cmd.CombinedOutput(); err != nil {
		return fmt.Errorf("preparing the database failed: %v: %s", err, lastLines(string(out)))
	}
	return nil
}

// Only this computer may talk to the database directly; everything else goes through the web server.
func (p *Postgres) write() error {
	conf := strings.Join([]string{
		"listen_addresses = '127.0.0.1'",
		fmt.Sprintf("port = %d", p.port),
		"max_connections = 50",
		"shared_buffers = 128MB",
		"log_min_messages = warning",
		"timezone = 'UTC'",
		"",
	}, "\n")
	if err := os.WriteFile(filepath.Join(p.data, "postgresql.auto.conf"), []byte(conf), 0o600); err != nil {
		return err
	}
	hba := "local all all trust\nhost all all 127.0.0.1/32 trust\nhost all all ::1/128 trust\n"
	return os.WriteFile(filepath.Join(p.data, "pg_hba.conf"), []byte(hba), 0o600)
}

func (p *Postgres) ctl(args ...string) error {
	full := append([]string{"-D", p.data, "-l", filepath.Join(p.data, "server.log")}, args...)
	cmd := exec.Command(filepath.Join(p.bin, exeName("pg_ctl")), full...)
	cmd.Env = p.env()
	out, err := cmd.CombinedOutput()
	if err != nil {
		return fmt.Errorf("%v: %s", err, lastLines(string(out)))
	}
	return nil
}

func (p *Postgres) env() []string {
	env := append(os.Environ(), "PGPORT="+fmt.Sprint(p.port), "PGUSER=postgres", "PGDATABASE=postgres")
	if runtime.GOOS != "windows" {
		env = append(env, "LD_LIBRARY_PATH="+filepath.Join(filepath.Dir(p.bin), "lib"))
	}
	return env
}

func (p *Postgres) Stop() {
	if err := p.ctl("stop", "-m", "fast", "-w", "-t", "60"); err != nil {
		log.Printf("stopping the database: %v", err)
	}
}

// ensureDatabase creates the clinic database on the first run.
func (p *Postgres) ensureDatabase() error {
	db, err := sql.Open("postgres", fmt.Sprintf("postgres://postgres@127.0.0.1:%d/postgres?sslmode=disable", p.port))
	if err != nil {
		return err
	}
	defer db.Close()
	for i := 0; i < 60; i++ {
		if err = db.Ping(); err == nil {
			break
		}
		time.Sleep(time.Second)
	}
	if err != nil {
		return fmt.Errorf("the database did not answer: %w", err)
	}
	var n int
	if err := db.QueryRow("select count(*) from pg_database where datname = 'physiolize'").Scan(&n); err != nil {
		return err
	}
	if n == 0 {
		if _, err := db.Exec("create database physiolize"); err != nil {
			return err
		}
	}
	return nil
}

func lastLines(s string) string {
	lines := strings.Split(strings.TrimSpace(s), "\n")
	if len(lines) > 6 {
		lines = lines[len(lines)-6:]
	}
	return strings.Join(lines, " | ")
}

// DB is the clinic database, used by the server itself for the things the API cannot do.
type DB struct{ *sql.DB }

func OpenDB(port int) (*DB, error) {
	db, err := sql.Open("postgres", fmt.Sprintf("postgres://postgres@127.0.0.1:%d/physiolize?sslmode=disable", port))
	if err != nil {
		return nil, err
	}
	db.SetMaxOpenConns(10)
	for i := 0; i < 30; i++ {
		if err = db.Ping(); err == nil {
			return &DB{db}, nil
		}
		time.Sleep(time.Second)
	}
	return nil, fmt.Errorf("the clinic database did not answer: %w", err)
}

// Migrate applies the same migrations the cloud edition uses, then the clinic-edition changes.
func (d *DB) Migrate(appDir string) error {
	dir := filepath.Join(appDir, "sql")
	boot, err := os.ReadFile(filepath.Join(dir, "00_bootstrap.sql"))
	if err != nil {
		return fmt.Errorf("the setup files are missing: %w", err)
	}
	if _, err := d.Exec(string(boot)); err != nil {
		return fmt.Errorf("preparing the database: %w", err)
	}
	entries, err := os.ReadDir(filepath.Join(dir, "migrations"))
	if err != nil {
		return fmt.Errorf("the database updates are missing: %w", err)
	}
	var names []string
	for _, e := range entries {
		if !e.IsDir() && strings.HasSuffix(e.Name(), ".sql") {
			names = append(names, e.Name())
		}
	}
	sort.Strings(names)
	for _, name := range names {
		var done int
		if err := d.QueryRow("select count(*) from local.migrations where name = $1", name).Scan(&done); err != nil {
			return err
		}
		if done > 0 {
			continue
		}
		body, err := os.ReadFile(filepath.Join(dir, "migrations", name))
		if err != nil {
			return err
		}
		log.Printf("applying %s", name)
		tx, err := d.Begin()
		if err != nil {
			return err
		}
		if _, err := tx.Exec(string(body)); err != nil {
			tx.Rollback()
			return fmt.Errorf("database update %s failed: %w", name, err)
		}
		if _, err := tx.Exec("insert into local.migrations (name) values ($1)", name); err != nil {
			tx.Rollback()
			return err
		}
		if err := tx.Commit(); err != nil {
			return err
		}
	}
	local, err := os.ReadFile(filepath.Join(dir, "99_local.sql"))
	if err != nil {
		return err
	}
	if _, err := d.Exec(string(local)); err != nil {
		return fmt.Errorf("applying the clinic settings: %w", err)
	}
	return nil
}

// Clinic returns the clinic this computer holds, if the system has been set up.
func (d *DB) Clinic() (id, nameAr, nameEn string, err error) {
	err = d.QueryRow(`select id::text, coalesce(name_ar, ''), coalesce(name_en, '') from public.clinics order by created_at limit 1`).
		Scan(&id, &nameAr, &nameEn)
	if err == sql.ErrNoRows {
		return "", "", "", nil
	}
	return
}
