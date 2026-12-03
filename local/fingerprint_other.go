//go:build !windows

package main

// Only Windows has the machine ID used to name the computer; elsewhere (and in testing) the
// network cards are used instead.
func machineID() string { return "" }
