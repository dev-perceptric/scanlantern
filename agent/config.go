package main

import (
	"bufio"
	"fmt"
	"io"
	"os"
	"strings"
)

// readSettings reads KEY=VALUE lines, like the service settings file. Blank lines and # comments are skipped.
func readSettings(r io.Reader) (map[string]string, error) {
	settings := map[string]string{}
	scanner := bufio.NewScanner(r)
	for line := 1; scanner.Scan(); line++ {
		text := strings.TrimSpace(scanner.Text())
		if text == "" || strings.HasPrefix(text, "#") {
			continue
		}
		key, value, ok := strings.Cut(text, "=")
		if !ok {
			return nil, fmt.Errorf("line %d: expected KEY=VALUE", line)
		}
		settings[strings.TrimSpace(key)] = strings.TrimSpace(value)
	}
	return settings, scanner.Err()
}

// settingsText is what install writes: the token and the ScanLantern address.
func settingsText(cfg config) string {
	return fmt.Sprintf("SCANLANTERN_TOKEN=%s\nSCANLANTERN_URL=%s\n", cfg.token, cfg.baseURL)
}

// configFromSettings checks the settings like the command line flags would.
func configFromSettings(settings map[string]string) (config, error) {
	args := []string{"--token", settings["SCANLANTERN_TOKEN"]}
	if url := settings["SCANLANTERN_URL"]; url != "" {
		args = append(args, "--url", url)
	}
	return parseConfig("run", args)
}

// copyFile copies the agent binary into place by writing a new file and renaming it over the old one.
func copyFile(from, to string, mode os.FileMode) error {
	in, err := os.Open(from)
	if err != nil {
		return err
	}
	defer in.Close()
	tmp := to + ".new"
	out, err := os.OpenFile(tmp, os.O_CREATE|os.O_WRONLY|os.O_TRUNC, mode)
	if err != nil {
		return err
	}
	if _, err := io.Copy(out, in); err != nil {
		out.Close()
		return err
	}
	if err := out.Close(); err != nil {
		return err
	}
	return os.Rename(tmp, to)
}
