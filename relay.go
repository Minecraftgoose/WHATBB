package main

// 浏览器侧 WebSocket 帧编解码；支持分片与控制帧。
// 客户端发来的帧一定带掩码，回给客户端的帧不掩码。

import (
	"encoding/binary"
	"fmt"
	"io"
	"net"
	"sync"
)

type wsConn struct {
	c    net.Conn
	buf  []byte
	mu   sync.Mutex
	dead bool
}

func newWSConn(c net.Conn, rest []byte) *wsConn { return &wsConn{c: c, buf: rest} }

func (w *wsConn) rd(n int) ([]byte, error) {
	for len(w.buf) < n {
		tmp := make([]byte, 65536)
		k, err := w.c.Read(tmp)
		if k > 0 {
			w.buf = append(w.buf, tmp[:k]...)
		}
		if err != nil {
			return nil, err
		}
	}
	r := w.buf[:n]
	w.buf = w.buf[n:]
	return r, nil
}

// read 返回 (opcode, 完整消息 payload)。分片自动拼装。
func (w *wsConn) read() (byte, []byte, error) {
	var frag []byte
	var fragOp byte
	for {
		h, err := w.rd(2)
		if err != nil {
			return 0, nil, err
		}
		fin := h[0]&0x80 != 0
		op := h[0] & 0x0F
		n := uint64(h[1] & 0x7F)
		masked := h[1]&0x80 != 0
		switch n {
		case 126:
			x, err := w.rd(2)
			if err != nil {
				return 0, nil, err
			}
			n = uint64(binary.BigEndian.Uint16(x))
		case 127:
			x, err := w.rd(8)
			if err != nil {
				return 0, nil, err
			}
			n = binary.BigEndian.Uint64(x)
		}
		if n > 8<<20 {
			return 0, nil, fmt.Errorf("帧过大")
		}
		var mk []byte
		if masked {
			mk, err = w.rd(4)
			if err != nil {
				return 0, nil, err
			}
		}
		p, err := w.rd(int(n))
		if err != nil {
			return 0, nil, err
		}
		p = append([]byte(nil), p...)
		if masked {
			for i := range p {
				p[i] ^= mk[i%4]
			}
		}
		switch op {
		case 0x8:
			return 0x8, nil, io.EOF
		case 0x9:
			w.send(0xA, p)
			continue
		case 0xA:
			continue
		case 0x0:
			frag = append(frag, p...)
			if fin {
				return fragOp, frag, nil
			}
			continue
		default:
			if len(frag) > 0 {
				frag = append(frag, p...)
				if fin {
					return fragOp, frag, nil
				}
				continue
			}
			if !fin {
				fragOp, frag = op, append([]byte(nil), p...)
				continue
			}
			return op, p, nil
		}
	}
}

func (w *wsConn) send(op byte, p []byte) error {
	w.mu.Lock()
	defer w.mu.Unlock()
	if w.dead {
		return io.EOF
	}
	h := []byte{0x80 | op}
	n := len(p)
	switch {
	case n < 126:
		h = append(h, byte(n))
	case n < 65536:
		b := make([]byte, 2)
		binary.BigEndian.PutUint16(b, uint16(n))
		h = append(h, 126)
		h = append(h, b...)
	default:
		b := make([]byte, 8)
		binary.BigEndian.PutUint64(b, uint64(n))
		h = append(h, 127)
		h = append(h, b...)
	}
	_, err := w.c.Write(append(h, p...))
	if err != nil {
		w.dead = true
	}
	return err
}
