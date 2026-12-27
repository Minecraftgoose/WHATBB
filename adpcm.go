package main

// IMA ADPCM 16 kHz / 40 ms / 640 采样 / 326 字节帧
// 与 APK 内 ImaAdpcmCodec 逐字节对齐（步长表、索引表、nibble 顺序、predictor 写法）

var indexTable = [16]int{-1, -1, -1, -1, 2, 4, 6, 8, -1, -1, -1, -1, 2, 4, 6, 8}

var stepTable = [89]int{
	7, 8, 9, 10, 11, 12, 13, 14, 16, 17, 19, 21, 23, 25, 28, 31, 34, 37,
	41, 45, 50, 55, 60, 66, 73, 80, 88, 97, 107, 118, 130, 143, 157, 173,
	190, 209, 230, 253, 279, 307, 337, 371, 408, 449, 494, 544, 598, 658,
	724, 796, 876, 963, 1060, 1166, 1282, 1411, 1552, 1707, 1878, 2066,
	2272, 2499, 2749, 3024, 3327, 3660, 4026, 4428, 4871, 5358, 5894,
	6484, 7132, 7845, 8630, 9493, 10442, 11487, 12635, 13899, 15289,
	16818, 18500, 20350, 22385, 24623, 27086, 29794, 32767,
}

const frameSamples = 640
const pktSize = 6 + frameSamples/2

func clampi(v, a, b int) int {
	if v < a {
		return a
	}
	if v > b {
		return b
	}
	return v
}

func encodePacket(pcm []int16, startIndex int) ([]byte, int) {
	out := make([]byte, pktSize)
	predictor := int(pcm[0])
	idx := clampi(startIndex, 0, 88)
	out[0] = 1
	out[1] = byte(frameSamples >> 8)
	out[2] = byte(frameSamples & 0xFF)
	out[3] = byte(uint16(predictor) >> 8)
	out[4] = byte(predictor)
	out[5] = byte(idx)
	p, low := 6, byte(0)
	half := false
	for i := 1; i < frameSamples; i++ {
		d := int(pcm[i]) - predictor
		n := 0
		if d < 0 {
			n = 8
			d = -d
		}
		step := stepTable[idx]
		diff := step >> 3
		if d >= step {
			n |= 4
			d -= step
			diff += step
		}
		if d >= step>>1 {
			n |= 2
			d -= step >> 1
			diff += step >> 1
		}
		if d >= step>>2 {
			n |= 1
			diff += step >> 2
		}
		if n&8 != 0 {
			predictor -= diff
		} else {
			predictor += diff
		}
		predictor = clampi(predictor, -32768, 32767)
		idx = clampi(idx+indexTable[n], 0, 88)
		if !half {
			low = byte(n & 15)
			half = true
		} else {
			out[p] = low | byte(n&15)<<4
			p++
			half = false
		}
	}
	if half {
		out[p] = low & 15
	}
	return out, idx
}

func decodePacket(pkt []byte) []int16 {
	n := (len(pkt) - 6) * 2
	if n <= 0 {
		return nil
	}
	out := make([]int16, n)
	predictor := int(pkt[3])<<8 | int(pkt[4])
	if predictor > 32767 {
		predictor -= 65536
	}
	idx := clampi(int(pkt[5]), 0, 88)
	k := 1
	out[0] = int16(predictor)
	for j := 6; j < len(pkt) && k < n; j++ {
		b := pkt[j]
		for _, nib := range []byte{b & 15, b >> 4} {
			if k >= n {
				break
			}
			step := stepTable[idx]
			diff := step >> 3
			if nib&4 != 0 {
				diff += step
			}
			if nib&2 != 0 {
				diff += step >> 1
			}
			if nib&1 != 0 {
				diff += step >> 2
			}
			if nib&8 != 0 {
				predictor -= diff
			} else {
				predictor += diff
			}
			predictor = clampi(predictor, -32768, 32767)
			idx = clampi(idx+indexTable[nib], 0, 88)
			out[k] = int16(predictor)
			k++
		}
	}
	return out
}
