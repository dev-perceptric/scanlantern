package main

import (
	"context"
	"crypto/tls"
	"encoding/binary"
	"errors"
	"fmt"
	"net"
	"sort"
	"strconv"
	"strings"
	"sync"
	"syscall"
	"time"
)

const (
	minPrefix      = 22 // the biggest network one job may be: 1,024 addresses
	discoverWait   = 800 * time.Millisecond
	connectWait    = 1200 * time.Millisecond
	bannerWait     = 1500 * time.Millisecond
	maxBanner      = 200
	nameLookupWait = 1500 * time.Millisecond
)

// report is what the agent sends back.
type report struct {
	Hosts []hostResult `json:"hosts"`
	Error string       `json:"error"`
}

type hostResult struct {
	IP    string       `json:"ip"`
	Name  string       `json:"name"`
	Ports []portResult `json:"ports"`
}

type portResult struct {
	Port   int    `json:"port"`
	Banner string `json:"banner"`
}

// privateNets are the only ranges the agent scans, whatever the server asks.
var privateNets = mustCIDRs("10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16", "100.64.0.0/10")

func mustCIDRs(list ...string) []*net.IPNet {
	out := make([]*net.IPNet, 0, len(list))
	for _, item := range list {
		_, network, err := net.ParseCIDR(item)
		if err != nil {
			panic(err)
		}
		out = append(out, network)
	}
	return out
}

func isPrivate(ip net.IP) bool {
	for _, network := range privateNets {
		if network.Contains(ip) {
			return true
		}
	}
	return false
}

// addresses lists the addresses to scan in a private IPv4 network, without the network and broadcast addresses.
func addresses(cidr string) ([]net.IP, error) {
	if !strings.Contains(cidr, "/") {
		cidr += "/32"
	}
	ip, network, err := net.ParseCIDR(cidr)
	if err != nil || ip.To4() == nil {
		return nil, fmt.Errorf("%q isn't an IPv4 network", cidr)
	}
	ones, bits := network.Mask.Size()
	if ones < minPrefix {
		return nil, fmt.Errorf("%s is bigger than /%d", cidr, minPrefix)
	}
	first := binary.BigEndian.Uint32(network.IP.To4())
	size := uint32(1) << uint(bits-ones)
	last := first + size - 1
	if !isPrivate(uint32ToIP(first)) || !isPrivate(uint32ToIP(last)) {
		return nil, fmt.Errorf("%s isn't a private network; the agent only scans private ranges", cidr)
	}
	if size > 2 {
		first, last = first+1, last-1
	}
	out := make([]net.IP, 0, last-first+1)
	for value := first; value <= last; value++ {
		out = append(out, uint32ToIP(value))
	}
	return out, nil
}

func uint32ToIP(value uint32) net.IP {
	ip := make(net.IP, 4)
	binary.BigEndian.PutUint32(ip, value)
	return ip
}

// answered is true when a device is at the address: it accepted the connection or actively refused it.
func answered(err error) bool {
	return err == nil || errors.Is(err, syscall.ECONNREFUSED) || strings.Contains(strings.ToLower(err.Error()), "refused")
}

func dial(ctx context.Context, ip net.IP, port int, wait time.Duration) (net.Conn, error) {
	dialer := net.Dialer{Timeout: wait}
	return dialer.DialContext(ctx, "tcp", net.JoinHostPort(ip.String(), strconv.Itoa(port)))
}

// alive tries the discovery ports one by one and stops at the first sign of a device.
func alive(ctx context.Context, ip net.IP, ports []int) bool {
	for _, port := range ports {
		if ctx.Err() != nil {
			return false
		}
		conn, err := dial(ctx, ip, port, discoverWait)
		if conn != nil {
			conn.Close()
		}
		if answered(err) {
			return true
		}
	}
	return false
}

// pool runs work on every item with at most `size` running at once.
func pool[T any](ctx context.Context, items []T, size int, work func(T)) {
	var wg sync.WaitGroup
	slots := make(chan struct{}, size)
	for _, item := range items {
		if ctx.Err() != nil {
			break
		}
		slots <- struct{}{}
		wg.Add(1)
		go func(item T) {
			defer wg.Done()
			defer func() { <-slots }()
			work(item)
		}(item)
	}
	wg.Wait()
}

// scanNetwork finds devices, then checks every port on each one and reads what open ports say first.
func scanNetwork(ctx context.Context, j job, concurrency int) report {
	ips, err := addresses(j.Network)
	if err != nil {
		return report{Hosts: []hostResult{}, Error: err.Error()}
	}
	var mu sync.Mutex
	var found []net.IP
	pool(ctx, ips, concurrency, func(ip net.IP) {
		if alive(ctx, ip, j.DiscoveryPorts) {
			mu.Lock()
			found = append(found, ip)
			mu.Unlock()
		}
	})

	type probe struct {
		host int
		port int
	}
	results := make([]hostResult, len(found))
	probes := make([]probe, 0, len(found)*len(j.Ports))
	for index, ip := range found {
		results[index] = hostResult{IP: ip.String(), Ports: []portResult{}}
		for _, port := range j.Ports {
			probes = append(probes, probe{host: index, port: port})
		}
	}
	pool(ctx, probes, concurrency, func(p probe) {
		conn, err := dial(ctx, found[p.host], p.port, connectWait)
		if err != nil {
			return
		}
		banner := grabBanner(conn, found[p.host], p.port)
		mu.Lock()
		results[p.host].Ports = append(results[p.host].Ports, portResult{Port: p.port, Banner: banner})
		mu.Unlock()
	})
	indexes := make([]int, len(results))
	for index := range results {
		indexes[index] = index
	}
	pool(ctx, indexes, concurrency, func(index int) {
		results[index].Name = reverseName(ctx, found[index])
	})
	for index := range results {
		ports := results[index].Ports
		sort.Slice(ports, func(a, b int) bool { return ports[a].Port < ports[b].Port })
	}
	sort.Slice(results, func(a, b int) bool {
		return binary.BigEndian.Uint32(net.ParseIP(results[a].IP).To4()) < binary.BigEndian.Uint32(net.ParseIP(results[b].IP).To4())
	})
	out := report{Hosts: results}
	if ctx.Err() != nil {
		out.Error = "the scan was stopped before it finished; results are partial"
	}
	return out
}

var (
	httpPorts = map[int]bool{80: true, 81: true, 3000: true, 5000: true, 8000: true, 8008: true, 8080: true, 8081: true, 8088: true, 8888: true, 9000: true, 9090: true}
	tlsPorts  = map[int]bool{443: true, 636: true, 993: true, 995: true, 465: true, 4443: true, 5986: true, 6443: true, 8443: true, 9443: true, 10000: true}
)

// grabBanner reads what a service says first. Web servers get a HEAD request; TLS services name their certificate.
func grabBanner(conn net.Conn, ip net.IP, port int) string {
	defer conn.Close()
	if tlsPorts[port] {
		return tlsBanner(conn)
	}
	_ = conn.SetDeadline(time.Now().Add(bannerWait))
	buf := make([]byte, 512)
	if httpPorts[port] {
		_, _ = fmt.Fprintf(conn, "HEAD / HTTP/1.0\r\nHost: %s\r\nUser-Agent: scanlantern-agent/%s\r\n\r\n", ip, version)
		n, _ := conn.Read(buf)
		return httpBanner(string(buf[:n]))
	}
	n, _ := conn.Read(buf)
	return clean(string(buf[:n]))
}

func tlsBanner(conn net.Conn) string {
	_ = conn.SetDeadline(time.Now().Add(bannerWait))
	// The agent only reads the certificate's name to list it; it never sends data over this connection.
	session := tls.Client(conn, &tls.Config{InsecureSkipVerify: true}) //nolint:gosec // inventory only
	if err := session.Handshake(); err != nil {
		return ""
	}
	certs := session.ConnectionState().PeerCertificates
	if len(certs) == 0 {
		return "TLS"
	}
	cert := certs[0]
	expired := ""
	if time.Now().After(cert.NotAfter) {
		expired = ", expired"
	}
	return clean(fmt.Sprintf("TLS, certificate %s%s", cert.Subject.CommonName, expired))
}

// httpBanner keeps the status line and the Server header.
func httpBanner(answer string) string {
	lines := strings.Split(answer, "\n")
	if len(lines) == 0 || !strings.HasPrefix(lines[0], "HTTP/") {
		return clean(answer)
	}
	parts := []string{strings.TrimSpace(lines[0])}
	for _, line := range lines[1:] {
		if strings.HasPrefix(strings.ToLower(line), "server:") {
			parts = append(parts, strings.TrimSpace(line))
		}
	}
	return clean(strings.Join(parts, ", "))
}

// clean keeps printable text only, on one line, and cuts it short.
func clean(text string) string {
	var b strings.Builder
	space := false
	for _, r := range text {
		printable := r >= 0x20 && r < 0x7f
		if !printable || r == ' ' {
			if !space && b.Len() > 0 {
				b.WriteByte(' ')
			}
			space = true
			continue
		}
		b.WriteRune(r)
		space = false
	}
	out := strings.TrimSpace(b.String())
	if len(out) > maxBanner {
		out = out[:maxBanner]
	}
	return out
}

func reverseName(ctx context.Context, ip net.IP) string {
	lookupCtx, cancel := context.WithTimeout(ctx, nameLookupWait)
	defer cancel()
	names, err := net.DefaultResolver.LookupAddr(lookupCtx, ip.String())
	if err != nil || len(names) == 0 {
		return ""
	}
	return strings.TrimSuffix(names[0], ".")
}
