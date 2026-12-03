//go:build windows

package main

import (
	"os/exec"
	"strings"
)

// On Windows the clinic computer is named by its machine ID, which is set when Windows is installed
// and does not change when a network adapter or a docking station does. It also cannot be carried to
// another computer by copying the folder, which is what keeps the licence tied to this one machine.
func machineID() string {
	out, err := exec.Command("reg", "query", `HKLM\SOFTWARE\Microsoft\Cryptography`, "/v", "MachineGuid").Output()
	if err != nil {
		return ""
	}
	fields := strings.Fields(string(out))
	if len(fields) == 0 {
		return ""
	}
	id := fields[len(fields)-1]
	if len(id) < 10 {
		return ""
	}
	return strings.ToLower(id)
}
