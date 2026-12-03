package main

import (
	"crypto/ed25519"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"net"
	"os"
	"sort"
	"strings"
	"time"
)

// Each clinic's licence is signed by Physiolize and names the computer it belongs to, so a copy
// of this folder does not run anywhere else. The public key only checks signatures; it cannot make one.
const licencePublicKey = "3cZU3PJ_a0PeoPM7knwaHF2QiMXeJ1xfbgOAE6Dyd7o"

type LicenceBody struct {
	Clinic      string `json:"clinic"`
	Fingerprint string `json:"fp"`
	IssuedAt    string `json:"issued"`
	ExpiresAt   string `json:"expires,omitempty"`
	Note        string `json:"note,omitempty"`
}

type Licence struct {
	Valid  bool
	Body   LicenceBody
	Reason string
}

// Fingerprint names this computer. On Windows it is the machine ID, which stays the same through
// reboots and adapter changes; elsewhere it falls back to the network cards.
func Fingerprint() string {
	host, _ := os.Hostname()
	var base string
	if id := machineID(); id != "" {
		base = "mid:" + id + "|" + strings.ToLower(host)
	} else {
		var parts []string
		if ifaces, err := net.Interfaces(); err == nil {
			for _, i := range ifaces {
				if i.Flags&net.FlagLoopback != 0 || len(i.HardwareAddr) == 0 {
					continue
				}
				if strings.Contains(strings.ToLower(i.Name), "virtual") || strings.HasPrefix(i.Name, "veth") || strings.HasPrefix(i.Name, "docker") {
					continue
				}
				parts = append(parts, i.HardwareAddr.String())
			}
		}
		sort.Strings(parts)
		base = "mac:" + strings.Join(parts, ",") + "|" + strings.ToLower(host)
	}
	sum := sha256.Sum256([]byte(base))
	return strings.ToUpper(hex.EncodeToString(sum[:5]))
}

func CheckLicence(key string) Licence {
	key = strings.TrimSpace(key)
	if key == "" {
		return Licence{Reason: "no licence yet"}
	}
	parts := strings.Split(key, ".")
	if len(parts) != 2 {
		return Licence{Reason: "this licence key is not readable"}
	}
	body, err1 := base64.RawURLEncoding.DecodeString(parts[0])
	sig, err2 := base64.RawURLEncoding.DecodeString(parts[1])
	pub, err3 := base64.RawURLEncoding.DecodeString(licencePublicKey)
	if err1 != nil || err2 != nil || err3 != nil || len(pub) != ed25519.PublicKeySize {
		return Licence{Reason: "this licence key is not readable"}
	}
	if !ed25519.Verify(ed25519.PublicKey(pub), body, sig) {
		return Licence{Reason: "this licence key was not issued by Physiolize"}
	}
	var b LicenceBody
	if err := json.Unmarshal(body, &b); err != nil {
		return Licence{Reason: "this licence key is not readable"}
	}
	if b.Fingerprint != "" && b.Fingerprint != "any" && b.Fingerprint != Fingerprint() {
		return Licence{Body: b, Reason: "this licence belongs to another computer"}
	}
	if b.ExpiresAt != "" {
		t, err := time.Parse("2006-01-02", b.ExpiresAt)
		if err != nil || time.Now().After(t.Add(24*time.Hour)) {
			return Licence{Body: b, Reason: fmt.Sprintf("this licence ended on %s", b.ExpiresAt)}
		}
	}
	return Licence{Valid: true, Body: b}
}
