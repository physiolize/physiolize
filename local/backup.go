package main

import (
	"archive/zip"
	"database/sql"
	"encoding/json"
	"fmt"
	"io"
	"log"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"time"
)

// A clinic with no server of its own needs its own safety copy. Every day the whole database and
// the uploaded files are written into one file, kept here and copied to the clinic's cloud folder.

type backupManifest struct {
	Version    string         `json:"version"`
	TakenAt    time.Time      `json:"taken_at"`
	Reason     string         `json:"reason"`
	Clinic     string         `json:"clinic"`
	Migrations []string       `json:"migrations"`
	Rows       map[string]int `json:"rows"`
}

func (a *App) backupLoop() {
	// A clinic computer is not always on, so the day's copy is taken at the first chance after the hour.
	for {
		time.Sleep(10 * time.Minute)
		last, err := lastBackup(a.dataDir)
		if err != nil {
			log.Printf("looking for the last backup: %v", err)
		}
		now := time.Now()
		due := last.IsZero() || now.Sub(last) >= 24*time.Hour
		if due && now.Hour() >= a.cfg.BackupHour {
			if _, err := a.TakeBackup("daily"); err != nil {
				log.Printf("daily backup: %v", err)
			}
		}
	}
}

func lastBackup(dataDir string) (time.Time, error) {
	entries, err := os.ReadDir(filepath.Join(dataDir, "backups"))
	if err != nil {
		return time.Time{}, err
	}
	var newest time.Time
	for _, e := range entries {
		if e.IsDir() || !strings.HasSuffix(e.Name(), ".physiobak") {
			continue
		}
		info, err := e.Info()
		if err != nil {
			continue
		}
		if info.ModTime().After(newest) {
			newest = info.ModTime()
		}
	}
	return newest, nil
}

// TakeBackup writes one file holding every row and every uploaded file.
func (a *App) TakeBackup(reason string) (string, error) {
	start := time.Now()
	dir := filepath.Join(a.dataDir, "backups")
	name := fmt.Sprintf("physiolize-%s.physiobak", start.Format("2006-01-02-1504"))
	tmp := filepath.Join(dir, name+".part")
	out, err := os.Create(tmp)
	if err != nil {
		return "", err
	}
	zw := zip.NewWriter(out)
	man := backupManifest{Version: Version, TakenAt: start, Reason: reason, Rows: map[string]int{}}
	state.mu.RLock()
	man.Clinic = state.name
	state.mu.RUnlock()

	tables, err := a.tables()
	if err != nil {
		out.Close()
		os.Remove(tmp)
		return "", err
	}
	for _, t := range tables {
		var data string
		var count int
		row := a.db.QueryRow(fmt.Sprintf(`select coalesce(json_agg(t)::text, '[]'), count(*) from (select * from public.%s) t`, quoteIdent(t)))
		if err := row.Scan(&data, &count); err != nil {
			out.Close()
			os.Remove(tmp)
			return "", fmt.Errorf("copying %s: %w", t, err)
		}
		f, err := zw.Create("data/" + t + ".json")
		if err != nil {
			out.Close()
			os.Remove(tmp)
			return "", err
		}
		if _, err := io.WriteString(f, data); err != nil {
			out.Close()
			os.Remove(tmp)
			return "", err
		}
		man.Rows[t] = count
	}
	if err := a.db.Select(&man.Migrations, `select name from local.migrations order by name`); err != nil {
		log.Printf("listing the applied updates: %v", err)
	}
	if err := addFolder(zw, filepath.Join(a.dataDir, "files"), "files"); err != nil {
		log.Printf("copying the uploaded files: %v", err)
	}
	mf, err := zw.Create("manifest.json")
	if err == nil {
		enc := json.NewEncoder(mf)
		enc.SetIndent("", "  ")
		err = enc.Encode(man)
	}
	if err != nil {
		out.Close()
		os.Remove(tmp)
		return "", err
	}
	if err := zw.Close(); err != nil {
		out.Close()
		os.Remove(tmp)
		return "", err
	}
	if err := out.Close(); err != nil {
		return "", err
	}
	final := filepath.Join(dir, name)
	if err := os.Rename(tmp, final); err != nil {
		return "", err
	}
	log.Printf("backup written: %s (%s, %d tables)", name, time.Since(start).Round(time.Millisecond), len(tables))
	a.copyToDrive(final)
	a.trimOld(dir)
	return final, nil
}

// copyToDrive puts a copy in the clinic's cloud folder, which carries it off the computer by itself.
func (a *App) copyToDrive(file string) {
	dir := a.cfg.DriveDir
	if dir == "" {
		dir = guessDriveDir()
	}
	if dir == "" {
		return
	}
	if err := os.MkdirAll(dir, 0o755); err != nil {
		log.Printf("the cloud folder could not be used: %v", err)
		return
	}
	dst := filepath.Join(dir, filepath.Base(file))
	in, err := os.Open(file)
	if err != nil {
		log.Printf("copying to the cloud folder: %v", err)
		return
	}
	defer in.Close()
	tmp := dst + ".part"
	o, err := os.Create(tmp)
	if err != nil {
		log.Printf("copying to the cloud folder: %v", err)
		return
	}
	if _, err := io.Copy(o, in); err != nil {
		o.Close()
		os.Remove(tmp)
		log.Printf("copying to the cloud folder: %v", err)
		return
	}
	o.Close()
	if err := os.Rename(tmp, dst); err != nil {
		log.Printf("copying to the cloud folder: %v", err)
		return
	}
	a.trimOld(dir)
	log.Printf("backup copied to %s", dir)
}

func guessDriveDir() string {
	home, err := os.UserHomeDir()
	if err != nil {
		return ""
	}
	for _, name := range []string{"Google Drive", "My Drive", "GoogleDrive", "OneDrive"} {
		p := filepath.Join(home, name)
		if info, err := os.Stat(p); err == nil && info.IsDir() {
			return filepath.Join(p, "Physiolize Backups")
		}
	}
	return ""
}

// trimOld keeps the recent copies and lets the older ones go, so the disk does not fill up.
func (a *App) trimOld(dir string) {
	entries, err := os.ReadDir(dir)
	if err != nil {
		return
	}
	var files []os.DirEntry
	for _, e := range entries {
		if !e.IsDir() && strings.HasSuffix(e.Name(), ".physiobak") {
			files = append(files, e)
		}
	}
	sort.Slice(files, func(i, j int) bool { return files[i].Name() > files[j].Name() })
	for i, f := range files {
		if i >= a.cfg.KeepDays {
			if err := os.Remove(filepath.Join(dir, f.Name())); err != nil {
				log.Printf("removing an old backup: %v", err)
			}
		}
	}
}

func addFolder(zw *zip.Writer, root, prefix string) error {
	return filepath.Walk(root, func(p string, info os.FileInfo, err error) error {
		if err != nil || info.IsDir() {
			return err
		}
		rel, err := filepath.Rel(root, p)
		if err != nil {
			return err
		}
		w, err := zw.Create(prefix + "/" + filepath.ToSlash(rel))
		if err != nil {
			return err
		}
		f, err := os.Open(p)
		if err != nil {
			return err
		}
		defer f.Close()
		_, err = io.Copy(w, f)
		return err
	})
}

func (a *App) tables() ([]string, error) {
	rows, err := a.db.Query(`select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
	                         where n.nspname = 'public' and c.relkind = 'r' order by 1`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []string
	for rows.Next() {
		var t string
		if err := rows.Scan(&t); err != nil {
			return nil, err
		}
		out = append(out, t)
	}
	return out, rows.Err()
}

func quoteIdent(s string) string { return `"` + strings.ReplaceAll(s, `"`, `""`) + `"` }

// Select fills a list of strings from a one-column query.
func (d *DB) Select(dst *[]string, query string, args ...any) error {
	rows, err := d.Query(query, args...)
	if err != nil {
		return err
	}
	defer rows.Close()
	for rows.Next() {
		var s string
		if err := rows.Scan(&s); err != nil {
			return err
		}
		*dst = append(*dst, s)
	}
	return rows.Err()
}

// restoredName gives the table a saved file goes back to. Copies taken before 24 December 2026 keep
// the patients under their old name; since then "patients" is a view over patient_records.
func restoredName(saved string) string {
	if saved == "patients" {
		return "patient_records"
	}
	return saved
}

// RunRestore puts a backup file back. It replaces everything the clinic has now, so the program
// takes a copy of the present state first.
func (a *App) RunRestore(file string) error {
	fmt.Printf("\n  Restoring %s\n  Everything the clinic has now will be replaced.\n  Type RESTORE to continue: ", filepath.Base(file))
	var answer string
	fmt.Scanln(&answer)
	if strings.TrimSpace(answer) != "RESTORE" {
		fmt.Println("  Nothing was changed.")
		return nil
	}
	pg, err := StartPostgres(a.appDir, a.dataDir, a.cfg.PGPort)
	if err != nil {
		return err
	}
	defer pg.Stop()
	a.db, err = OpenDB(a.cfg.PGPort)
	if err != nil {
		return err
	}
	defer a.db.Close()
	if err := a.db.Migrate(a.appDir); err != nil {
		return err
	}
	if _, err := a.TakeBackup("before restoring"); err != nil {
		log.Printf("copy before restoring: %v", err)
	}
	zr, err := zip.OpenReader(file)
	if err != nil {
		return fmt.Errorf("the backup file could not be opened: %w", err)
	}
	defer zr.Close()

	tables, err := a.tables()
	if err != nil {
		return err
	}
	tx, err := a.db.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()
	// The rows come back exactly as they were, so the checks between tables are set aside while they load.
	if _, err := tx.Exec(`set local session_replication_role = replica`); err != nil {
		return err
	}
	for _, t := range tables {
		if _, err := tx.Exec(fmt.Sprintf(`truncate table public.%s cascade`, quoteIdent(t))); err != nil {
			return fmt.Errorf("clearing %s: %w", t, err)
		}
	}
	restored := 0
	for _, f := range zr.File {
		if !strings.HasPrefix(f.Name, "data/") || !strings.HasSuffix(f.Name, ".json") {
			continue
		}
		table := restoredName(strings.TrimSuffix(strings.TrimPrefix(f.Name, "data/"), ".json"))
		rc, err := f.Open()
		if err != nil {
			return err
		}
		body, err := io.ReadAll(rc)
		rc.Close()
		if err != nil {
			return err
		}
		// Columns the database fills in itself (identity keys) need an explicit override to take the
		// saved values back unchanged.
		override := ""
		var hasIdentity bool
		if err := tx.QueryRow(`select exists (select 1 from information_schema.columns
			where table_schema = 'public' and table_name = $1 and is_identity = 'YES')`, table).Scan(&hasIdentity); err == nil && hasIdentity {
			override = "overriding system value "
		}
		if _, err := tx.Exec(fmt.Sprintf(
			`insert into public.%s %sselect * from json_populate_recordset(null::public.%s, $1::json)`,
			quoteIdent(table), override, quoteIdent(table)), string(body)); err != nil {
			return fmt.Errorf("putting back %s: %w", table, err)
		}
		restored++
	}
	if err := tx.Commit(); err != nil {
		return err
	}
	// New records must not reuse a saved key: each counter is moved past the largest value restored.
	if _, err := a.db.Exec(`do $$
declare r record;
begin
  for r in select pg_get_serial_sequence(format('public.%I', c.table_name), c.column_name) as seq,
                  c.table_name, c.column_name
           from information_schema.columns c
           where c.table_schema = 'public' and (c.is_identity = 'YES' or c.column_default like 'nextval%')
  loop
    if r.seq is not null then
      execute format('select setval(%L, coalesce((select max(%I) from public.%I), 1), (select count(*) > 0 from public.%I))',
                     r.seq, r.column_name, r.table_name, r.table_name);
    end if;
  end loop;
end $$`); err != nil {
		log.Printf("resetting the counters: %v", err)
	}
	for _, f := range zr.File {
		if !strings.HasPrefix(f.Name, "files/") || strings.HasSuffix(f.Name, "/") {
			continue
		}
		dst := filepath.Join(a.dataDir, filepath.FromSlash(f.Name))
		if err := os.MkdirAll(filepath.Dir(dst), 0o755); err != nil {
			return err
		}
		rc, err := f.Open()
		if err != nil {
			return err
		}
		o, err := os.Create(dst)
		if err != nil {
			rc.Close()
			return err
		}
		_, err = io.Copy(o, rc)
		o.Close()
		rc.Close()
		if err != nil {
			return err
		}
	}
	fmt.Printf("\n  Done: %d tables are back.\n\n", restored)
	return nil
}

var _ = sql.ErrNoRows
