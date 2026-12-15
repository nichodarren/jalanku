"""Pengiriman tautan verifikasi, diadaptasi dari mailer.py MVP Yosua."""

import logging
import smtplib
import ssl
from email.message import EmailMessage

from jalanku.core import GalatDomain, pengaturan

log = logging.getLogger(__name__)


class _EmailTidakTersedia(GalatDomain):
    kode_http = 503


def kirim_verifikasi(email: str, token: str) -> None:
    """Kirim via SMTP dengan TLS; mode dev bisa memakai tautan di log."""
    cfg = pengaturan()
    tautan = f"{cfg.url_dasar}/#/verifikasi/{token}"
    if not cfg.smtp_host:
        if cfg.mode == "prod":
            raise _EmailTidakTersedia("Pengiriman email belum tersedia. Silakan minta tautan baru nanti.")
        if cfg.mode == "dev":
            log.warning("Tautan verifikasi lokal: %s", tautan)
        return
    pesan = EmailMessage()
    pesan["From"] = cfg.email_pengirim
    pesan["To"] = email
    pesan["Subject"] = "Verifikasi email JalanKu"
    pesan.set_content(f"Buka tautan ini untuk memverifikasi akun JalanKu:\n{tautan}\nTautan berlaku 24 jam.")
    try:
        with smtplib.SMTP(cfg.smtp_host, cfg.smtp_port, timeout=15) as smtp:
            smtp.starttls(context=ssl.create_default_context())
            if cfg.smtp_user:
                smtp.login(cfg.smtp_user, cfg.smtp_password or "")
            smtp.send_message(pesan)
    except (smtplib.SMTPException, OSError) as galat:
        raise _EmailTidakTersedia("Email belum terkirim. Silakan minta tautan baru.") from galat
