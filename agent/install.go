//go:build !windows

package main

import (
	"context"
	"errors"
	"fmt"
	"os"
	"os/exec"
	"runtime"
	"time"
)

const (
	binPath  = "/usr/local/bin/scanlantern-agent"
	envPath  = "/etc/scanlantern-agent.env"
	unitPath = "/etc/systemd/system/scanlantern-agent.service"
)

// The service runs as a throwaway user with no extra rights. It needs none: it only opens normal TCP connections.
const unit = `[Unit]
Description=ScanLantern internal agent
After=network-online.target
Wants=network-online.target

[Service]
EnvironmentFile=` + envPath + `
ExecStart=` + binPath + ` run
Restart=always
RestartSec=10
DynamicUser=yes
NoNewPrivileges=yes
ProtectSystem=strict
ProtectHome=yes
PrivateTmp=yes
CapabilityBoundingSet=
RestrictAddressFamilies=AF_INET AF_INET6 AF_UNIX

[Install]
WantedBy=multi-user.target
`

// install checks the token, copies the agent to /usr/local/bin, and starts it as a systemd service.
func install(cfg config) error {
	if runtime.GOOS != "linux" {
		return errors.New("install works on Linux (systemd) and Windows; on macOS use 'run'")
	}
	if os.Geteuid() != 0 {
		return errors.New("install needs root: run it with sudo")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	reply, err := newClient(cfg).hello(ctx)
	if err != nil {
		return fmt.Errorf("checking the token failed: %w", err)
	}
	self, err := os.Executable()
	if err != nil {
		return err
	}
	if self != binPath {
		if err := copyFile(self, binPath, 0o755); err != nil {
			return fmt.Errorf("copying the agent to %s: %w", binPath, err)
		}
	}
	env := settingsText(cfg)
	if err := os.WriteFile(envPath, []byte(env), 0o600); err != nil {
		return err
	}
	if err := os.WriteFile(unitPath, []byte(unit), 0o644); err != nil {
		return err
	}
	for _, args := range [][]string{{"daemon-reload"}, {"enable", "--now", "scanlantern-agent"}, {"restart", "scanlantern-agent"}} {
		if out, err := exec.Command("systemctl", args...).CombinedOutput(); err != nil {
			return fmt.Errorf("systemctl %v: %v: %s", args, err, out)
		}
	}
	fmt.Printf("Installed and started agent %q. Check it with: systemctl status scanlantern-agent\n", reply.Name)
	return nil
}

func uninstall() error {
	if os.Geteuid() != 0 {
		return errors.New("uninstall needs root: run it with sudo")
	}
	_ = exec.Command("systemctl", "disable", "--now", "scanlantern-agent").Run()
	for _, path := range []string{unitPath, envPath, binPath} {
		if err := os.Remove(path); err != nil && !errors.Is(err, os.ErrNotExist) {
			return err
		}
	}
	_ = exec.Command("systemctl", "daemon-reload").Run()
	fmt.Println("Removed the ScanLantern agent.")
	return nil
}
