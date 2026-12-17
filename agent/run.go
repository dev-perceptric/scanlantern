package main

import (
	"context"
	"errors"
	"log"
	"os"
	"os/signal"
	"syscall"
	"time"
)

const (
	defaultPoll    = 30 * time.Second
	heartbeatEvery = 60 * time.Second
	maxBackoff     = 5 * time.Minute
)

// run says hello, then asks for work until Ctrl+C or SIGTERM.
func run(cfg config) error {
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	return runContext(ctx, cfg)
}

// runContext says hello, then asks for work until ctx ends. The Windows service calls it directly.
func runContext(ctx context.Context, cfg config) error {
	c := newClient(cfg)
	reply, err := helloUntilReady(ctx, c)
	if err != nil {
		return err
	}
	poll := defaultPoll
	if reply.PollSeconds > 0 {
		poll = time.Duration(reply.PollSeconds) * time.Second
	}
	log.Printf("connected to %s as agent %q (version %s); asking for work every %s", cfg.baseURL, reply.Name, version, poll)
	backoff := poll
	for ctx.Err() == nil {
		j, err := c.next(ctx)
		switch {
		case errors.Is(err, errBadToken):
			return err
		case err != nil:
			log.Printf("asking for work failed: %v (trying again in %s)", err, backoff)
			sleep(ctx, backoff)
			backoff = min(backoff*2, maxBackoff)
			continue
		case j == nil:
			backoff = poll
			sleep(ctx, poll)
			continue
		}
		backoff = poll
		doJob(ctx, c, cfg, *j)
	}
	log.Printf("stopped")
	return nil
}

func helloUntilReady(ctx context.Context, c *client) (helloReply, error) {
	backoff := 5 * time.Second
	for {
		reply, err := c.hello(ctx)
		if err == nil || errors.Is(err, errBadToken) {
			return reply, err
		}
		if ctx.Err() != nil {
			return reply, ctx.Err()
		}
		log.Printf("can't reach ScanLantern yet: %v (trying again in %s)", err, backoff)
		sleep(ctx, backoff)
		backoff = min(backoff*2, maxBackoff)
	}
}

// doJob scans one network while sending heartbeats, then reports. A 404 heartbeat means the scan was closed, so it stops.
func doJob(parent context.Context, c *client, cfg config, j job) {
	timeout := time.Duration(j.TimeoutSeconds) * time.Second
	if timeout <= 0 {
		timeout = 45 * time.Minute
	}
	ctx, cancel := context.WithTimeout(parent, timeout)
	defer cancel()
	go func() {
		ticker := time.NewTicker(heartbeatEvery)
		defer ticker.Stop()
		for {
			select {
			case <-ctx.Done():
				return
			case <-ticker.C:
				if err := c.heartbeat(ctx, j.ScanID); errors.Is(err, errNotFound) {
					log.Printf("scan %s was closed on the server; stopping it", j.ScanID)
					cancel()
					return
				}
			}
		}
	}()
	log.Printf("scanning %s (%d ports per device)", j.Network, len(j.Ports))
	started := time.Now()
	r := scanNetwork(ctx, j, cfg.concurrency)
	if parent.Err() != nil {
		return
	}
	if ctx.Err() != nil && r.Error == "" {
		r.Error = "the scan ran out of time; results are partial"
	}
	sendCtx, sendCancel := context.WithTimeout(parent, 2*time.Minute)
	defer sendCancel()
	if err := c.report(sendCtx, j.ScanID, r); err != nil {
		log.Printf("sending results for %s failed: %v", j.Network, err)
		return
	}
	log.Printf("finished %s in %s: %d devices", j.Network, time.Since(started).Round(time.Second), len(r.Hosts))
}

func sleep(ctx context.Context, d time.Duration) {
	select {
	case <-ctx.Done():
	case <-time.After(d):
	}
}
