#!/usr/bin/env python3

import argparse
import os
import struct

RT_ICON, RT_GROUP_ICON, RT_VERSION = 3, 14, 16
LANG_ICON, LANG_VER = 1033, 2052
SUBDIR = 0x80000000

def align4(b):
    return b + b'\0' * ((-len(b)) & 3)

def wstr(s):
    return s.encode('utf-16-le') + b'\0\0'

def block(key, value=b'', vlen=0, typ=1, children=b''):

    body = align4(struct.pack('<HHH', 0, vlen, typ) + wstr(key)) + value + children
    body = align4(body)
    return struct.pack('<H', len(body)) + body[2:]

def ver_tuple(v):
    parts = [int(x) if x.isdigit() else 0 for x in v.split('.')[:4]]
    parts += [0] * (4 - len(parts))
    return tuple(parts)

def version_resource(version, filename):
    a, b, c, d = ver_tuple(version)
    fv = f'{version}.0' if version.count('.') == 2 else version
    fixed = struct.pack('<13I',
                        0xFEEF04BD, 0x00010000,
                        (a << 16) | b, (c << 16) | d,
                        (a << 16) | b, (c << 16) | d,
                        0x3F, 0, 0x40004, 1, 0, 0, 0)
    strings = [
        ('CompanyName', 'WHAT BB'),
        ('FileDescription', 'WHAT BB 对讲机'),
        ('FileVersion', fv),
        ('InternalName', 'WHAT_BB'),
        ('LegalCopyright', 'Copyright (C) 2026 Minecraftgoose'),
        ('OriginalFilename', filename),
        ('ProductName', 'WHAT BB'),
        ('ProductVersion', fv),
    ]
    table = block('080404B0', children=b''.join(
        block(k, wstr(v), len(wstr(v)) // 2, 1) for k, v in strings))
    sfi = block('StringFileInfo', children=table)
    var = block('Translation', struct.pack('<I', 0x04B00804), 4, 0)
    vfi = block('VarFileInfo', children=var)
    return block('VS_VERSION_INFO', fixed, len(fixed), 0, sfi + vfi)

def read_ico(path):
    d = open(path, 'rb').read()
    _, typ, n = struct.unpack_from('<HHH', d, 0)
    assert typ == 1 and n > 0, 'not a valid .ico'
    out = []
    for i in range(n):
        o = 6 + 16 * i
        w, h, cc, res, planes, bits, size, off = struct.unpack_from('<BBBBHHII', d, o)
        out.append(((w, h, cc, res, planes, bits, size), d[off:off + size]))
    return out

def build_rsrc(icons, verdata):

    icon_entries = [(2 + i, meta[6], img) for i, (meta, img) in enumerate(icons)]
    grp = struct.pack('<HHH', 0, 1, len(icons)) + b''.join(
        struct.pack('<BBBBHHIH', meta[0], meta[1], meta[2], meta[3], meta[4], meta[5], meta[6], 2 + i)
        for i, (meta, _) in enumerate(icons))
    blobs = [img for _, _, img in icon_entries] + [grp, verdata]

    tree = []
    def add(buf):
        off = sum(len(x) for x in tree)
        tree.append(buf)
        return off

    def directory(entries):

        b = struct.pack('<IIHHHH', 0, 0, 0, 0, 0, len(entries))
        for i, off in entries:
            b += struct.pack('<II', i, off)
        return add(b)

    root_pos = add(b'\0' * (16 + 3 * 8))
    type_pos = {}
    for t, n in ((RT_ICON, len(icons)), (RT_GROUP_ICON, 1), (RT_VERSION, 1)):
        type_pos[t] = add(b'\0' * (16 + n * 8))
    lang_pos = []
    for i in range(len(icons)):
        lang_pos.append(add(b'\0' * (16 + 8)))
    lang_pos.append(add(b'\0' * (16 + 8)))
    lang_pos.append(add(b'\0' * (16 + 8)))
    de_off = sum(len(x) for x in tree)
    tree.append(b'\0' * (16 * len(blobs)))
    data_offs = []
    for blob in blobs:
        off = sum(len(x) for x in tree)
        data_offs.append(off)
        tree.append(align4(blob))

    tree[0] = struct.pack('<IIHHHH', 0, 0, 0, 0, 0, 3) + b''.join(
        struct.pack('<II', t, type_pos[t] | SUBDIR) for t in (RT_ICON, RT_GROUP_ICON, RT_VERSION))
    tree[1] = struct.pack('<IIHHHH', 0, 0, 0, 0, 0, len(icons)) + b''.join(
        struct.pack('<II', 2 + i, lang_pos[i] | SUBDIR) for i in range(len(icons)))
    tree[2] = struct.pack('<IIHHHH', 0, 0, 0, 0, 0, 1) + struct.pack('<II', 1, lang_pos[len(icons)] | SUBDIR)
    tree[3] = struct.pack('<IIHHHH', 0, 0, 0, 0, 0, 1) + struct.pack('<II', 1, lang_pos[len(icons) + 1] | SUBDIR)
    de_table = bytearray()
    for i, (lang, size) in enumerate(
            [(LANG_ICON, meta[6]) for meta, _ in icons] + [(LANG_ICON, len(grp)), (LANG_VER, len(verdata))]):
        lang_idx = i
        de_table += struct.pack('<IIII', data_offs[i], size, 0, 0)

        de = de_off + 16 * i
        tree[4 + lang_idx] = struct.pack('<IIHHHH', 0, 0, 0, 0, 0, 1) + struct.pack('<II', lang, de)

    tree = tree[:4 + len(lang_pos)] + [bytes(de_table)] + tree[4 + len(lang_pos) + 1:]

    assert sum(len(x) for x in tree[:4 + len(lang_pos)]) == de_off
    sec = align4(b''.join(tree))
    relocs = [de_off + 16 * i for i in range(len(blobs))]
    return sec, relocs

def make_syso(sec, relocs, machine, reltype):
    rel = b''.join(struct.pack('<IIH', off, 0, reltype) for off in relocs)
    pts = 60 + len(sec) + len(rel)
    hdr = struct.pack('<HHIIIHH', machine, 1, 0, pts, 1, 0, 0x0104)
    sh = b'.rsrc\0\0\0' + struct.pack('<6I2HI', 0, 0, len(sec), 60, 60 + len(sec), 0,
                                      len(relocs), 0, 0x40000040)
    sym = b'.rsrc\0\0\0' + struct.pack('<IhHBB', 0, 1, 0, 3, 0)
    assert pts == 60 + len(sec) + len(rel)
    return hdr + sh + sec + rel + sym + struct.pack('<I', 4)

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--version', required=True, help='tag 去掉 v，如 1.7.0')
    ap.add_argument('--icon', default='src/app.ico')
    ap.add_argument('--srcdir', default='src')
    a = ap.parse_args()
    icons = read_ico(a.icon)
    ver = version_resource(a.version, 'WHAT_BB.exe')
    sec, relocs = build_rsrc(icons, ver)
    for arch, machine, rt in (('amd64', 0x8664, 0x3), ('386', 0x14C, 0x7)):
        p = os.path.join(a.srcdir, f'rsrc_windows_{arch}.syso')
        open(p, 'wb').write(make_syso(sec, relocs, machine, rt))
        print(f'{p}: .rsrc={len(sec)} bytes, {len(relocs)} relocations, version={a.version}')

if __name__ == '__main__':
    main()
