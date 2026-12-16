package main

import (
	"context"
	"net"
	"strings"
	"testing"
)

func TestAddresses(t *testing.T) {
	ips, err := addresses("192.168.1.0/24")
	if err != nil || len(ips) != 254 || ips[0].String() != "192.168.1.1" || ips[253].String() != "192.168.1.254" {
		t.Fatalf("got %d addresses, err %v", len(ips), err)
	}
	if one, err := addresses("10.0.0.7"); err != nil || len(one) != 1 || one[0].String() != "10.0.0.7" {
		t.Fatalf("single address: %v %v", one, err)
	}
	for _, bad := range []string{"8.8.8.0/24", "10.0.0.0/16", "172.15.255.0/24", "fd00::/64", "nonsense"} {
		if _, err := addresses(bad); err == nil {
			t.Errorf("%s should be refused", bad)
		}
	}
}

func TestClean(t *testing.T) {
	got := clean("SSH-2.0-OpenSSH_9.2\r\n\x00\x01junk")
	if got != "SSH-2.0-OpenSSH_9.2 junk" {
		t.Fatalf("got %q", got)
	}
	if len(clean(strings.Repeat("a", 500))) != maxBanner {
		t.Fatal("not cut short")
	}
}

func TestHTTPBanner(t *testing.T) {
	got := httpBanner("HTTP/1.1 200 OK\r\nContent-Type: text/html\r\nServer: nginx/1.24\r\n\r\n")
	if got != "HTTP/1.1 200 OK, Server: nginx/1.24" {
		t.Fatalf("got %q", got)
	}
}

// TestScanFindsOpenPort scans a listener on loopback. Loopback isn't private, so this calls the scan parts directly.
func TestScanFindsOpenPort(t *testing.T) {
	listener, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	defer listener.Close()
	go func() {
		for {
			conn, err := listener.Accept()
			if err != nil {
				return
			}
			_, _ = conn.Write([]byte("220 test FTP ready\r\n"))
			conn.Close()
		}
	}()
	port := listener.Addr().(*net.TCPAddr).Port
	ip := net.ParseIP("127.0.0.1")
	if !alive(context.Background(), ip, []int{1, port}) {
		t.Fatal("loopback should look alive")
	}
	conn, err := dial(context.Background(), ip, port, connectWait)
	if err != nil {
		t.Fatal(err)
	}
	if banner := grabBanner(conn, ip, port); banner != "220 test FTP ready" {
		t.Fatalf("banner %q", banner)
	}
}

func TestScanRefusesPublicJob(t *testing.T) {
	r := scanNetwork(context.Background(), job{Network: "1.1.1.0/24", Ports: []int{80}}, 10)
	if r.Error == "" || len(r.Hosts) != 0 {
		t.Fatalf("public network should be refused: %+v", r)
	}
}
