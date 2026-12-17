// Command scanlantern-agent scans private networks from inside and reports to ScanLantern.
//
// It only makes outgoing HTTPS calls to ScanLantern: it asks for work every 30 seconds,
// scans the private network it is given, and sends back the devices and open ports it found.
package main

import (
	"errors"
	"flag"
	"fmt"
	"log"
	"net/url"
	"os"
	"runtime"
	"strings"
)

// version is set at build time with -ldflags "-X main.version=...".
var version = "dev"

const defaultURL = "https://scanlantern.com"

type config struct {
	token       string
	baseURL     string
	concurrency int
}

func usage() {
	fmt.Fprintf(os.Stderr, `ScanLantern internal agent %s

Usage:
  scanlantern-agent run --token TOKEN        Run in the foreground
  scanlantern-agent install --token TOKEN    Install as a service that starts on boot, and start it
                                             (systemd on Linux; a Windows service on Windows)
  scanlantern-agent uninstall                Stop and remove the service
  scanlantern-agent version                  Print the version

The token can also come from the SCANLANTERN_TOKEN environment variable.
`, version)
}

func main() {
	log.SetFlags(log.LstdFlags)
	if handled, err := runIfService(); handled {
		if err != nil {
			log.Printf("error: %v", err)
			os.Exit(1)
		}
		return
	}
	if len(os.Args) < 2 {
		usage()
		os.Exit(2)
	}
	command, args := os.Args[1], os.Args[2:]
	var err error
	switch command {
	case "run":
		var cfg config
		if cfg, err = parseConfig(command, args); err == nil {
			err = run(cfg)
		}
	case "install":
		var cfg config
		if cfg, err = parseConfig(command, args); err == nil {
			err = install(cfg)
		}
	case "uninstall":
		err = uninstall()
	case "version", "--version", "-v":
		fmt.Printf("scanlantern-agent %s %s/%s\n", version, runtime.GOOS, runtime.GOARCH)
	default:
		usage()
		os.Exit(2)
	}
	if err != nil {
		log.Printf("error: %v", err)
		os.Exit(1)
	}
}

func parseConfig(command string, args []string) (config, error) {
	flags := flag.NewFlagSet(command, flag.ContinueOnError)
	token := flags.String("token", os.Getenv("SCANLANTERN_TOKEN"), "agent token from the Agents page")
	base := flags.String("url", envOr("SCANLANTERN_URL", defaultURL), "ScanLantern address")
	concurrency := flags.Int("concurrency", 200, "connections at once")
	allowHTTP := flags.Bool("allow-http", false, "allow a plain http:// address (testing only)")
	if err := flags.Parse(args); err != nil {
		return config{}, err
	}
	cfg := config{token: strings.TrimSpace(*token), baseURL: strings.TrimRight(*base, "/"), concurrency: *concurrency}
	if !strings.HasPrefix(cfg.token, "sla_") {
		return config{}, errors.New("no agent token: pass --token with the token from the Agents page")
	}
	parsed, err := url.Parse(cfg.baseURL)
	if err != nil || parsed.Host == "" || (parsed.Scheme != "https" && !(parsed.Scheme == "http" && *allowHTTP)) {
		return config{}, fmt.Errorf("the address must start with https://, got %q", cfg.baseURL)
	}
	if cfg.concurrency < 1 || cfg.concurrency > 2000 {
		return config{}, errors.New("--concurrency must be between 1 and 2000")
	}
	return cfg, nil
}

func envOr(name, fallback string) string {
	if value := os.Getenv(name); value != "" {
		return value
	}
	return fallback
}
