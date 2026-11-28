#!/usr/bin/env python3
"""Builds password-protected.pdf: a one-page PDF encrypted with the standard
security handler (V=2, R=3, RC4 128-bit). User password: "secret".
Pure standard library; run `python3 make-password-pdf.py` in this folder. Output is deterministic."""
import hashlib
import struct

PAD = bytes.fromhex('28BF4E5E4E758A4164004E56FFFA01082E2E00B6D0683E802F0CA9FE6453697A')


def rc4(key: bytes, data: bytes) -> bytes:
    s = list(range(256))
    j = 0
    for i in range(256):
        j = (j + s[i] + key[i % len(key)]) % 256
        s[i], s[j] = s[j], s[i]
    out = bytearray()
    i = j = 0
    for b in data:
        i = (i + 1) % 256
        j = (j + s[i]) % 256
        s[i], s[j] = s[j], s[i]
        out.append(b ^ s[(s[i] + s[j]) % 256])
    return bytes(out)


def pad(pw: bytes) -> bytes:
    return (pw + PAD)[:32]


def rc4_rounds(key: bytes, data: bytes) -> bytes:
    data = rc4(key, data)
    for i in range(1, 20):
        data = rc4(bytes(b ^ i for b in key), data)
    return data


user_pw, owner_pw = b'secret', b'owner-secret'
file_id = hashlib.md5(b'lomi-password-fixture').digest()
perms = -4  # all permissions, as the usual signed 32-bit value

h = hashlib.md5(pad(owner_pw)).digest()
for _ in range(50):
    h = hashlib.md5(h).digest()
o = rc4_rounds(h[:16], pad(user_pw))

k = hashlib.md5(pad(user_pw) + o + struct.pack('<i', perms) + file_id).digest()
for _ in range(50):
    k = hashlib.md5(k[:16]).digest()
key = k[:16]
u = rc4_rounds(key, hashlib.md5(PAD + file_id).digest()) + b'\0' * 16


def encrypt_stream(num: int, data: bytes) -> bytes:
    okey = hashlib.md5(key + struct.pack('<I', num)[:3] + b'\0\0').digest()[:16]
    return rc4(okey, data)


content = encrypt_stream(4, b'BT /F1 18 Tf 72 720 Td (Hello, this page is protected.) Tj ET')
objs = {
    1: b'<< /Type /Catalog /Pages 2 0 R >>',
    2: b'<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    3: b'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    4: b'<< /Length %d >>\nstream\n' % len(content) + content + b'\nendstream',
    5: b'<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    6: b'<< /Filter /Standard /V 2 /R 3 /Length 128 /P %d /O <%s> /U <%s> >>' % (perms, o.hex().encode(), u.hex().encode()),
}
out = bytearray(b'%PDF-1.4\n')
offsets = {}
for n, body in objs.items():
    offsets[n] = len(out)
    out += b'%d 0 obj\n' % n + body + b'\nendobj\n'
xref = len(out)
out += b'xref\n0 7\n0000000000 65535 f \n'
for n in range(1, 7):
    out += b'%010d 00000 n \n' % offsets[n]
out += b'trailer\n<< /Size 7 /Root 1 0 R /Encrypt 6 0 R /ID [<%s> <%s>] >>\nstartxref\n%d\n%%%%EOF\n' % (
    file_id.hex().encode(), file_id.hex().encode(), xref)
open('password-protected.pdf', 'wb').write(out)
