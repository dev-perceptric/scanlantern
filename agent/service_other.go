//go:build !windows

package main

// runIfService is only for Windows, where the Service Control Manager starts the agent.
func runIfService() (bool, error) { return false, nil }
