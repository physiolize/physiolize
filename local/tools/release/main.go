// The tool that signs a Physiolize update, and prints the answer the update address should give.
// It stays with Physiolize and is never part of the package a clinic receives: the private key it
// uses is what stops anybody else from handing a clinic a program to run.
//
//	go run ./tools/release -version 1.8.0 -url https://.../physiolize-1.8.0.zip -file dist.zip -notes "..."
package main

import (
	"crypto/ed25519"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"flag"
	"fmt"
	"io"
	"net/url"
	"os"
	"strings"
)

func main() {
	keyFile := flag.String("key", "licence-signing.key", "the private signing key")
	version := flag.String("version", "", "the new version, as 1.8.0")
	link := flag.String("url", "", "the https address the clinic downloads the zip from")
	file := flag.String("file", "", "the zip itself, to take its sha256 from")
	sum := flag.String("sha256", "", "the zip's sha256, if it is already known")
	notes := flag.String("notes", "", "what changed, shown to the clinic")
	flag.Parse()

	if *version == "" || *link == "" || (*file == "" && *sum == "") {
		fmt.Fprintln(os.Stderr, "need -version, -url and either -file or -sha256")
		os.Exit(2)
	}
	if u, err := url.Parse(*link); err != nil || u.Scheme != "https" || u.Host == "" {
		fmt.Fprintln(os.Stderr, "-url must be an https address: a clinic refuses anything else")
		os.Exit(2)
	}
	hash := strings.ToLower(strings.TrimSpace(*sum))
	if *file != "" {
		f, err := os.Open(*file)
		must(err)
		defer f.Close()
		h := sha256.New()
		_, err = io.Copy(h, f)
		must(err)
		got := hex.EncodeToString(h.Sum(nil))
		if hash != "" && hash != got {
			fmt.Fprintf(os.Stderr, "the file hashes to %s, not the -sha256 given\n", got)
			os.Exit(1)
		}
		hash = got
	}
	if len(hash) != 64 {
		fmt.Fprintln(os.Stderr, "the sha256 must be 64 characters")
		os.Exit(2)
	}

	raw, err := os.ReadFile(*keyFile)
	must(err)
	priv, err := base64.RawURLEncoding.DecodeString(strings.TrimSpace(string(raw)))
	must(err)
	if len(priv) != ed25519.PrivateKeySize {
		fmt.Fprintln(os.Stderr, "that is not an ed25519 private key")
		os.Exit(1)
	}
	// The same three things the clinic checks, in the same order: version, address, hash.
	signed := *version + "\n" + *link + "\n" + hash
	sig := ed25519.Sign(ed25519.PrivateKey(priv), []byte(signed))

	out, err := json.MarshalIndent(map[string]string{
		"version":   *version,
		"url":       *link,
		"sha256":    hash,
		"notes":     *notes,
		"signature": base64.RawURLEncoding.EncodeToString(sig),
	}, "", "  ")
	must(err)
	fmt.Println(string(out))
}

func must(err error) {
	if err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
}
