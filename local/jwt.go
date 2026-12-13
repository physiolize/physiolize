package main

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"errors"
	"strings"
	"time"
)

// The keys the API trusts are made here and signed with this installation's own secret,
// so a key from another clinic's computer means nothing on this one.
type Claims struct {
	Sub      string         `json:"sub"`
	Role     string         `json:"role"`
	Email    string         `json:"email,omitempty"`
	AppMeta  map[string]any `json:"app_metadata,omitempty"`
	UserMeta map[string]any `json:"user_metadata,omitempty"`
	Exp      int64          `json:"exp"`
	Iat      int64          `json:"iat"`
	Aud      string         `json:"aud,omitempty"`
}

func b64(b []byte) string { return base64.RawURLEncoding.EncodeToString(b) }

func (a *App) signJWT(c Claims) string {
	header := b64([]byte(`{"alg":"HS256","typ":"JWT"}`))
	body, _ := json.Marshal(c)
	unsigned := header + "." + b64(body)
	mac := hmac.New(sha256.New, []byte(a.cfg.JWTSecret))
	mac.Write([]byte(unsigned))
	return unsigned + "." + b64(mac.Sum(nil))
}

func (a *App) parseJWT(token string) (Claims, error) {
	var c Claims
	parts := strings.Split(token, ".")
	if len(parts) != 3 {
		return c, errors.New("not a key")
	}
	mac := hmac.New(sha256.New, []byte(a.cfg.JWTSecret))
	mac.Write([]byte(parts[0] + "." + parts[1]))
	sig, err := base64.RawURLEncoding.DecodeString(parts[2])
	if err != nil || !hmac.Equal(sig, mac.Sum(nil)) {
		return c, errors.New("this key was not issued here")
	}
	body, err := base64.RawURLEncoding.DecodeString(parts[1])
	if err != nil {
		return c, err
	}
	if err := json.Unmarshal(body, &c); err != nil {
		return c, err
	}
	// A key with no end on it is not accepted. Every key this program issues carries one, so this
	// refuses only something built by hand -- and a missing claim used to mean "never expires".
	if c.Exp <= 0 || time.Now().Unix() > c.Exp {
		return c, errors.New("this key has expired")
	}
	return c, nil
}

func (a *App) anonJWT() string {
	now := time.Now()
	return a.signJWT(Claims{Role: "anon", Aud: "authenticated", Iat: now.Unix(), Exp: now.Add(time.Hour).Unix()})
}
