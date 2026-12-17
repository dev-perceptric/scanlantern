package main

import (
	"strings"
	"testing"
)

func TestSettingsRoundTrip(t *testing.T) {
	cfg := config{token: "sla_abc123", baseURL: "https://scanlantern.com", concurrency: 200}
	settings, err := readSettings(strings.NewReader("# saved by install\n\n" + settingsText(cfg)))
	if err != nil {
		t.Fatal(err)
	}
	got, err := configFromSettings(settings)
	if err != nil {
		t.Fatal(err)
	}
	if got.token != cfg.token || got.baseURL != cfg.baseURL {
		t.Fatalf("got %+v, want %+v", got, cfg)
	}
}

func TestSettingsRejectsBadLinesAndTokens(t *testing.T) {
	if _, err := readSettings(strings.NewReader("no equals sign")); err == nil {
		t.Fatal("expected an error for a line with no =")
	}
	if _, err := configFromSettings(map[string]string{"SCANLANTERN_TOKEN": "wrong"}); err == nil {
		t.Fatal("expected an error for a token without sla_")
	}
	if _, err := configFromSettings(map[string]string{"SCANLANTERN_TOKEN": "sla_x", "SCANLANTERN_URL": "http://evil.example"}); err == nil {
		t.Fatal("expected an error for a plain http address")
	}
}
