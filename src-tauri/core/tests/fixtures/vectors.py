"""Regenerates the crypto test vectors with libraries unrelated to the Rust code.

    pip install cryptography argon2-cffi
    python vectors.py
"""

import base64
import hashlib
import hmac
from pathlib import Path

from argon2.low_level import Type, hash_secret_raw
from cryptography.hazmat.primitives import hashes, padding
from cryptography.hazmat.primitives.ciphers import Cipher, algorithms, modes
from cryptography.hazmat.primitives.kdf.hkdf import HKDFExpand

here = Path(__file__).parent


def b64(data: bytes) -> str:
    return base64.b64encode(data).decode()


key = bytes(range(64))
iv = bytes(range(0xA0, 0xB0))
padder = padding.PKCS7(128).padder()
padded = padder.update(b"FAL_KEY=abc123") + padder.finalize()
encryptor = Cipher(algorithms.AES(key[:32]), modes.CBC(iv)).encryptor()
data = encryptor.update(padded) + encryptor.finalize()
mac = hmac.new(key[32:], iv + data, hashlib.sha256).digest()
(here / "encstring.txt").write_text(f"2.{b64(iv)}|{b64(data)}|{b64(mac)}\n")

master = hash_secret_raw(
    b"correct horse battery staple",
    bytes(range(16)),
    time_cost=3,
    memory_cost=64 * 1024,
    parallelism=4,
    hash_len=32,
    type=Type.ID,
)
stretched = b"".join(
    HKDFExpand(hashes.SHA256(), 32, info).derive(master) for info in (b"enc", b"mac")
)
(here / "kdf.txt").write_text(b64(stretched) + "\n")
