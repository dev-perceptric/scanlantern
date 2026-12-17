//go:build windows

package main

import (
	"context"
	"errors"
	"fmt"
	"log"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"time"

	"golang.org/x/sys/windows"
	"golang.org/x/sys/windows/svc"
	"golang.org/x/sys/windows/svc/eventlog"
	"golang.org/x/sys/windows/svc/mgr"
)

const (
	serviceName    = "ScanLanternAgent"
	serviceDisplay = "ScanLantern internal agent"
	serviceAbout   = "Scans this network for ScanLantern. Only makes outgoing HTTPS calls to ScanLantern."
	// LocalService has the fewest rights of the built-in accounts. The agent only opens normal TCP connections.
	serviceAccount = `NT AUTHORITY\LocalService`
	stopWait       = 20 * time.Second
	restartDelay   = 10 * time.Second
	resetAfter     = 24 * 60 * 60 // seconds
)

func programDir() string   { return filepath.Join(os.Getenv("ProgramFiles"), "ScanLantern") }
func dataDir() string      { return filepath.Join(os.Getenv("ProgramData"), "ScanLantern") }
func winBinPath() string   { return filepath.Join(programDir(), "scanlantern-agent.exe") }
func settingsPath() string { return filepath.Join(dataDir(), "agent.conf") }

func elevated() bool { return windows.GetCurrentProcessToken().IsElevated() }

// lockDown lets only SYSTEM and Administrators change the file, and LocalService read it. The token is in it.
func lockDown(path string) error {
	out, err := exec.Command("icacls", path, "/inheritance:r", "/grant:r", "*S-1-5-18:F", "*S-1-5-32-544:F", "*S-1-5-19:R").CombinedOutput()
	if err != nil {
		return fmt.Errorf("icacls: %v: %s", err, strings.TrimSpace(string(out)))
	}
	return nil
}

// install checks the token, copies the agent to Program Files, and runs it as a Windows service that starts on boot.
func install(cfg config) error {
	if !elevated() {
		return errors.New("install needs an administrator PowerShell: right-click PowerShell and pick 'Run as administrator'")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	reply, err := newClient(cfg).hello(ctx)
	if err != nil {
		return fmt.Errorf("checking the token failed: %w", err)
	}
	m, err := mgr.Connect()
	if err != nil {
		return fmt.Errorf("opening the service manager: %w", err)
	}
	defer m.Disconnect()
	existing, err := m.OpenService(serviceName)
	if err == nil {
		stopService(existing)
		existing.Close()
	}
	for _, dir := range []string{programDir(), dataDir()} {
		if err := os.MkdirAll(dir, 0o755); err != nil {
			return err
		}
	}
	self, err := os.Executable()
	if err != nil {
		return err
	}
	if !strings.EqualFold(filepath.Clean(self), winBinPath()) {
		if err := copyFile(self, winBinPath(), 0o755); err != nil {
			return fmt.Errorf("copying the agent to %s: %w", winBinPath(), err)
		}
	}
	if err := os.WriteFile(settingsPath(), []byte(settingsText(cfg)), 0o600); err != nil {
		return err
	}
	if err := lockDown(settingsPath()); err != nil {
		return err
	}
	service, err := m.OpenService(serviceName)
	if err != nil {
		service, err = m.CreateService(serviceName, winBinPath(), mgr.Config{
			DisplayName:      serviceDisplay,
			Description:      serviceAbout,
			StartType:        mgr.StartAutomatic,
			DelayedAutoStart: true,
			ServiceStartName: serviceAccount,
		})
		if err != nil {
			return fmt.Errorf("making the service: %w", err)
		}
	}
	defer service.Close()
	restart := mgr.RecoveryAction{Type: mgr.ServiceRestart, Delay: restartDelay}
	if err := service.SetRecoveryActions([]mgr.RecoveryAction{restart, restart, restart}, resetAfter); err != nil {
		return fmt.Errorf("setting restart on failure: %w", err)
	}
	_ = service.SetRecoveryActionsOnNonCrashFailures(true)
	if err := eventlog.InstallAsEventCreate(serviceName, eventlog.Error|eventlog.Warning|eventlog.Info); err != nil && !strings.Contains(err.Error(), "exists") {
		return fmt.Errorf("adding the event log source: %w", err)
	}
	if err := service.Start(); err != nil {
		return fmt.Errorf("starting the service: %w", err)
	}
	fmt.Printf("Installed and started agent %q as the Windows service %s.\nCheck it with: Get-Service %s\nLogs are in Event Viewer, Windows Logs, Application, source %s.\n", reply.Name, serviceName, serviceName, serviceName)
	return nil
}

func uninstall() error {
	if !elevated() {
		return errors.New("uninstall needs an administrator PowerShell")
	}
	m, err := mgr.Connect()
	if err != nil {
		return fmt.Errorf("opening the service manager: %w", err)
	}
	defer m.Disconnect()
	if service, err := m.OpenService(serviceName); err == nil {
		stopService(service)
		if err := service.Delete(); err != nil {
			service.Close()
			return fmt.Errorf("removing the service: %w", err)
		}
		service.Close()
	}
	_ = eventlog.Remove(serviceName)
	if err := os.RemoveAll(dataDir()); err != nil {
		return err
	}
	if err := os.Remove(winBinPath()); err != nil && !errors.Is(err, os.ErrNotExist) {
		fmt.Printf("Removed the service. Delete %s by hand once this window closes.\n", programDir())
		return nil
	}
	_ = os.Remove(programDir())
	fmt.Println("Removed the ScanLantern agent.")
	return nil
}

// stopService asks the service to stop and waits up to 20 seconds for it.
func stopService(service *mgr.Service) {
	status, err := service.Control(svc.Stop)
	deadline := time.Now().Add(stopWait)
	for err == nil && status.State != svc.Stopped && time.Now().Before(deadline) {
		time.Sleep(300 * time.Millisecond)
		status, err = service.Query()
	}
}

type agentService struct{ cfg config }

// Execute is called by the Service Control Manager. It runs the agent until Windows asks it to stop.
func (a agentService) Execute(_ []string, requests <-chan svc.ChangeRequest, status chan<- svc.Status) (bool, uint32) {
	status <- svc.Status{State: svc.StartPending}
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	done := make(chan error, 1)
	go func() { done <- runContext(ctx, a.cfg) }()
	status <- svc.Status{State: svc.Running, Accepts: svc.AcceptStop | svc.AcceptShutdown}
	for {
		select {
		case err := <-done:
			if err != nil {
				log.Printf("agent stopped with an error: %v", err)
				return true, 1
			}
			return false, 0
		case request := <-requests:
			switch request.Cmd {
			case svc.Interrogate:
				status <- request.CurrentStatus
			case svc.Stop, svc.Shutdown:
				status <- svc.Status{State: svc.StopPending}
				cancel()
				select {
				case <-done:
				case <-time.After(stopWait):
				}
				return false, 0
			}
		}
	}
}

// eventWriter sends log lines to the Windows event log.
type eventWriter struct{ log *eventlog.Log }

func (w eventWriter) Write(p []byte) (int, error) {
	message := strings.TrimSpace(string(p))
	lower := strings.ToLower(message)
	if strings.Contains(lower, "error") || strings.Contains(lower, "failed") {
		return len(p), w.log.Warning(1, message)
	}
	return len(p), w.log.Info(1, message)
}

// runIfService runs the agent as a service when Windows started it as one.
func runIfService() (bool, error) {
	isService, err := svc.IsWindowsService()
	if err != nil || !isService {
		return false, nil
	}
	if events, err := eventlog.Open(serviceName); err == nil {
		defer events.Close()
		log.SetFlags(0)
		log.SetOutput(eventWriter{events})
	}
	file, err := os.Open(settingsPath())
	if err != nil {
		return true, fmt.Errorf("reading %s: %w (run install again)", settingsPath(), err)
	}
	settings, err := readSettings(file)
	file.Close()
	if err != nil {
		return true, err
	}
	cfg, err := configFromSettings(settings)
	if err != nil {
		return true, err
	}
	return true, svc.Run(serviceName, agentService{cfg: cfg})
}
