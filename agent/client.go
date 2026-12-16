package main

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"runtime"
	"time"
)

// errNotFound means the server no longer knows the job: it was closed, so the agent stops working on it.
var errNotFound = errors.New("job not found")

// errBadToken means the token is wrong or the agent was removed. Retrying won't help.
var errBadToken = errors.New("the server refused this agent token; make a new agent on the Agents page")

type client struct {
	cfg  config
	http *http.Client
}

func newClient(cfg config) *client {
	return &client{cfg: cfg, http: &http.Client{Timeout: 2 * time.Minute}}
}

// job is what the server hands out: one private network and the ports to check.
type job struct {
	ScanID         string `json:"scanId"`
	Network        string `json:"network"`
	DiscoveryPorts []int  `json:"discoveryPorts"`
	Ports          []int  `json:"ports"`
	TimeoutSeconds int    `json:"timeoutSeconds"`
}

type helloReply struct {
	AgentID     string `json:"agentId"`
	Name        string `json:"name"`
	PollSeconds int    `json:"pollSeconds"`
}

// post sends JSON and decodes the JSON answer into out. It returns (false, nil) on 204 No Content.
func (c *client) post(ctx context.Context, path string, body any, out any) (bool, error) {
	payload, err := json.Marshal(body)
	if err != nil {
		return false, err
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, c.cfg.baseURL+path, bytes.NewReader(payload))
	if err != nil {
		return false, err
	}
	req.Header.Set("Authorization", "Bearer "+c.cfg.token)
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("User-Agent", fmt.Sprintf("scanlantern-agent/%s (%s/%s)", version, runtime.GOOS, runtime.GOARCH))
	res, err := c.http.Do(req)
	if err != nil {
		return false, err
	}
	defer res.Body.Close()
	data, _ := io.ReadAll(io.LimitReader(res.Body, 1<<20))
	switch {
	case res.StatusCode == http.StatusNoContent:
		return false, nil
	case res.StatusCode == http.StatusUnauthorized:
		return false, errBadToken
	case res.StatusCode == http.StatusNotFound:
		return false, errNotFound
	case res.StatusCode >= 300:
		return false, fmt.Errorf("%s answered %d: %s", path, res.StatusCode, bytes.TrimSpace(data))
	}
	if out != nil {
		if err := json.Unmarshal(data, out); err != nil {
			return false, fmt.Errorf("%s sent a bad answer: %w", path, err)
		}
	}
	return true, nil
}

func (c *client) hello(ctx context.Context) (helloReply, error) {
	host, _ := os.Hostname()
	var reply helloReply
	_, err := c.post(ctx, "/api/agent/hello", map[string]string{"version": version, "hostname": host, "os": runtime.GOOS + "/" + runtime.GOARCH}, &reply)
	return reply, err
}

func (c *client) next(ctx context.Context) (*job, error) {
	var j job
	got, err := c.post(ctx, "/api/agent/jobs/next", map[string]string{}, &j)
	if err != nil || !got {
		return nil, err
	}
	return &j, nil
}

func (c *client) heartbeat(ctx context.Context, scanID string) error {
	_, err := c.post(ctx, "/api/agent/jobs/"+scanID+"/heartbeat", map[string]string{}, nil)
	return err
}

func (c *client) report(ctx context.Context, scanID string, r report) error {
	_, err := c.post(ctx, "/api/agent/jobs/"+scanID+"/result", r, nil)
	return err
}
