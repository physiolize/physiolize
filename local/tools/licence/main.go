// The tool that issues clinic licences. It stays with Physiolize and is never part of the
// package a clinic receives: the private key it uses is what makes a licence impossible to forge.
package main

import (
	"crypto/ed25519"
	"crypto/rand"
	"encoding/base64"
	"encoding/json"
	"flag"
	"fmt"
	"os"
	"time"
)

func main() {
	gen := flag.Bool("new-key", false, "make a new signing key pair")
	keyFile := flag.String("key", "licence-signing.key", "the private signing key")
	clinic := flag.String("clinic", "", "the clinic's name")
	fp := flag.String("fingerprint", "", "the computer's fingerprint, or 'any'")
	expires := flag.String("expires", "", "last day, as 2027-12-31; empty means for life")
	note := flag.String("note", "", "a note kept inside the licence")
	flag.Parse()

	if *gen {
		pub, priv, err := ed25519.GenerateKey(rand.Reader)
		must(err)
		must(os.WriteFile(*keyFile, []byte(base64.RawURLEncoding.EncodeToString(priv)), 0o600))
		fmt.Println("private key written to", *keyFile)
		fmt.Println("public key (put this in licence.go):")
		fmt.Println(base64.RawURLEncoding.EncodeToString(pub))
		return
	}
	if *clinic == "" || *fp == "" {
		fmt.Fprintln(os.Stderr, "need -clinic and -fingerprint (or -new-key)")
		os.Exit(2)
	}
	raw, err := os.ReadFile(*keyFile)
	must(err)
	priv, err := base64.RawURLEncoding.DecodeString(string(raw))
	must(err)
	body, err := json.Marshal(map[string]string{
		"clinic": *clinic, "fp": *fp, "issued": time.Now().Format("2006-01-02"),
		"expires": *expires, "note": *note,
	})
	must(err)
	sig := ed25519.Sign(ed25519.PrivateKey(priv), body)
	fmt.Println(base64.RawURLEncoding.EncodeToString(body) + "." + base64.RawURLEncoding.EncodeToString(sig))
}

func must(err error) {
	if err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
}
