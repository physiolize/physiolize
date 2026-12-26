package main

import (
	"encoding/json"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
)

// These cover the two things that decide whether a clinic's computer can be handed a program to
// run: that an update carries Physiolize's signature over this exact file, and that the address it
// comes from is https. The hash alone proves nothing, because it travels in the same answer.

const testSum = "aaaaaaaabbbbbbbbccccccccddddddddeeeeeeeeffffffff0000000011111111"

// newSigningKey makes a throwaway key pair with the same tool Physiolize uses, and gives back the
// key file and the public half to check against.
func newSigningKey(t *testing.T) (keyFile, publicKey string) {
	t.Helper()
	keyFile = filepath.Join(t.TempDir(), "test-signing.key")
	out, err := exec.Command("go", "run", "./tools/licence", "-new-key", "-key", keyFile).CombinedOutput()
	if err != nil {
		t.Skipf("the signing tool did not run here: %v", err)
	}
	lines := strings.Fields(strings.TrimSpace(string(out)))
	if len(lines) == 0 {
		t.Fatalf("no key came back: %s", out)
	}
	return keyFile, lines[len(lines)-1]
}

func sign(t *testing.T, keyFile, version, url, sum string) release {
	t.Helper()
	out, err := exec.Command("go", "run", "./tools/release", "-key", keyFile,
		"-version", version, "-url", url, "-sha256", sum, "-notes", "what changed").Output()
	if err != nil {
		t.Fatalf("signing an update: %v", err)
	}
	var r release
	if err := json.Unmarshal(out, &r); err != nil {
		t.Fatalf("reading the signed update: %v", err)
	}
	return r
}

func TestSignedUpdateIsAccepted(t *testing.T) {
	keyFile, pub := newSigningKey(t)
	r := sign(t, keyFile, "1.8.0", "https://updates.example/physiolize-1.8.0.zip", testSum)
	if err := verifyReleaseWith(pub, r); err != nil {
		t.Fatalf("an update Physiolize signed was refused: %v", err)
	}
}

func TestChangedUpdateIsRefused(t *testing.T) {
	keyFile, pub := newSigningKey(t)
	base := sign(t, keyFile, "1.8.0", "https://updates.example/physiolize-1.8.0.zip", testSum)
	for name, r := range map[string]release{
		"the download address was swapped": {Version: base.Version, URL: "https://somewhere.else/mine.zip", SHA256: base.SHA256, Signature: base.Signature},
		"the hash was swapped":             {Version: base.Version, URL: base.URL, SHA256: strings.Repeat("9", 64), Signature: base.Signature},
		"the version was swapped":          {Version: "9.9.9", URL: base.URL, SHA256: base.SHA256, Signature: base.Signature},
		"there is no signature":            {Version: base.Version, URL: base.URL, SHA256: base.SHA256},
		"the signature is the wrong shape": {Version: base.Version, URL: base.URL, SHA256: base.SHA256, Signature: "not-a-signature"},
	} {
		if err := verifyReleaseWith(pub, r); err == nil {
			t.Errorf("took an update where %s", name)
		}
	}
	// Another key's signature is no better than none.
	otherKey, _ := newSigningKey(t)
	theirs := sign(t, otherKey, base.Version, base.URL, base.SHA256)
	if err := verifyReleaseWith(pub, theirs); err == nil {
		t.Error("took an update signed by somebody else's key")
	}
}

func TestUpdateAddressMustBeHttps(t *testing.T) {
	for _, u := range []string{"http://updates.example/a.zip", "ftp://updates.example/a.zip", "", "updates.example/a.zip", "file:///C:/a.zip"} {
		if err := httpsOnly(u, "the update file"); err == nil {
			t.Errorf("took %q as an update address", u)
		}
	}
	if err := httpsOnly("https://updates.example/a.zip", "the update file"); err != nil {
		t.Errorf("refused a proper https address: %v", err)
	}
}

func TestKeyWithNoEndIsRefused(t *testing.T) {
	a := &App{cfg: Config{JWTSecret: "a-secret-for-the-test"}}
	if _, err := a.parseJWT(a.signJWT(Claims{Sub: "u1", Role: "authenticated"})); err == nil {
		t.Error("took a key with no end on it")
	}
	if _, err := a.parseJWT(a.anonJWT()); err != nil {
		t.Errorf("refused a key this program issued: %v", err)
	}
	if _, err := a.parseJWT("not.a.key"); err == nil {
		t.Error("took something that is not a key")
	}
	_ = os.Getenv("PATH")
}

// A copy taken by an older version still has to go back in full: the patients moved to a new table.
func TestOldCopiesStillRestore(t *testing.T) {
	if got := restoredName("patients"); got != "patient_records" {
		t.Fatalf("patients from an old copy go to %q", got)
	}
	for _, same := range []string{"patient_records", "appointments", "patient_packages"} {
		if got := restoredName(same); got != same {
			t.Fatalf("%q was sent to %q", same, got)
		}
	}
}
