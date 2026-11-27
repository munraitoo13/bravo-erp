"""Transactional SMTP email sender and PT-BR message builders."""

import asyncio
import smtplib
from dataclasses import dataclass
from email.message import EmailMessage
from functools import lru_cache

import structlog

from src.core.config import get_settings

logger: structlog.stdlib.BoundLogger = structlog.get_logger(__name__)


@dataclass(frozen=True)
class EmailMessagePayload:
    """Immutable email payload for transactional SMTP dispatch."""

    to_email: str
    subject: str
    text_body: str
    html_body: str | None = None


class EmailSender:
    """Async wrapper around Python stdlib smtplib offloaded to a worker thread."""

    def _send_sync(self, payload: EmailMessagePayload) -> None:
        settings = get_settings()
        msg = EmailMessage()
        msg["Subject"] = payload.subject
        msg["From"] = f"{settings.smtp_from_name} <{settings.smtp_from_email}>"
        msg["To"] = payload.to_email
        msg.set_content(payload.text_body)
        if payload.html_body:
            msg.add_alternative(payload.html_body, subtype="html")

        if settings.smtp_use_ssl:
            with smtplib.SMTP_SSL(settings.smtp_host, settings.smtp_port, timeout=15) as smtp:
                if settings.smtp_username:
                    smtp.login(settings.smtp_username, settings.smtp_password)
                smtp.send_message(msg)
            return

        with smtplib.SMTP(settings.smtp_host, settings.smtp_port, timeout=15) as smtp:
            if settings.smtp_use_tls:
                smtp.starttls()
            if settings.smtp_username:
                smtp.login(settings.smtp_username, settings.smtp_password)
            smtp.send_message(msg)

    async def send_email(self, payload: EmailMessagePayload) -> bool:
        """Send an email via SMTP, or log and no-op when SMTP_HOST is unconfigured."""
        settings = get_settings()
        if not settings.smtp_configured:
            logger.info(
                "email_skipped_smtp_unconfigured",
                to_email=payload.to_email,
                subject=payload.subject,
            )
            return False

        await asyncio.to_thread(self._send_sync, payload)
        logger.info(
            "email_sent",
            to_email=payload.to_email,
            subject=payload.subject,
            smtp_host=settings.smtp_host,
        )
        return True


@lru_cache(maxsize=1)
def get_email_sender() -> EmailSender:
    """Return cached singleton EmailSender instance."""
    return EmailSender()


def build_password_reset_email(
    *,
    to_email: str,
    full_name: str,
    organization_name: str,
    reset_url: str,
    expire_minutes: int,
) -> EmailMessagePayload:
    """Build PT-BR password recovery email payload."""
    subject = f"[{organization_name}] Redefinição de senha — Bravo ERP"
    text_body = (
        f"Olá, {full_name}.\n\n"
        f"Recebemos uma solicitação para redefinir a senha da sua conta na empresa "
        f"{organization_name}.\n\n"
        f"Acesse o link abaixo para definir uma nova senha (válido por {expire_minutes} minutos):\n"
        f"{reset_url}\n\n"
        "Se você não solicitou esta alteração, ignore este e-mail."
    )
    html_body = (
        f"<p>Olá, <strong>{full_name}</strong>.</p>"
        f"<p>Recebemos uma solicitação para redefinir a senha da sua conta na empresa "
        f"<strong>{organization_name}</strong>.</p>"
        f'<p><a href="{reset_url}">Clique aqui para definir uma nova senha</a> '
        f"(válido por {expire_minutes} minutos).</p>"
        "<p>Se você não solicitou esta alteração, ignore este e-mail.</p>"
    )
    return EmailMessagePayload(
        to_email=to_email,
        subject=subject,
        text_body=text_body,
        html_body=html_body,
    )


def build_quote_sent_email(
    *,
    to_email: str,
    customer_name: str,
    organization_name: str,
    public_quote_url: str,
    total_brl: str,
) -> EmailMessagePayload:
    """Build PT-BR commercial proposal notification email for the customer."""
    subject = f"Proposta Comercial — {organization_name}"
    text_body = (
        f"Olá, {customer_name}.\n\n"
        f"A empresa {organization_name} enviou uma proposta técnica e comercial "
        f"no valor total de {total_brl}.\n\n"
        f"Visualize os itens, baixe o PDF e aprove online pelo link seguro:\n"
        f"{public_quote_url}\n"
    )
    html_body = (
        f"<p>Olá, <strong>{customer_name}</strong>.</p>"
        f"<p>A empresa <strong>{organization_name}</strong> enviou uma proposta técnica e "
        f"comercial no valor total de <strong>{total_brl}</strong>.</p>"
        f'<p><a href="{public_quote_url}">Visualizar e aprovar proposta</a></p>'
    )
    return EmailMessagePayload(
        to_email=to_email,
        subject=subject,
        text_body=text_body,
        html_body=html_body,
    )


def build_warranty_expiring_email(
    *,
    to_email: str,
    owner_name: str,
    organization_name: str,
    customer_name: str,
    warranty_expires_at: str,
    dashboard_url: str,
) -> EmailMessagePayload:
    """Build PT-BR 11-month preventive maintenance / warranty renewal alert for OWNER."""
    subject = f"[{organization_name}] Alerta de garantia (11 meses) — {customer_name}"
    text_body = (
        f"Olá, {owner_name}.\n\n"
        f"A garantia da instalação do cliente {customer_name} vence em {warranty_expires_at}.\n"
        f"Acesse o painel para agendar manutenção preventiva ou renovação:\n"
        f"{dashboard_url}\n"
    )
    html_body = (
        f"<p>Olá, <strong>{owner_name}</strong>.</p>"
        f"<p>A garantia da instalação do cliente <strong>{customer_name}</strong> vence em "
        f"<strong>{warranty_expires_at}</strong>.</p>"
        f'<p><a href="{dashboard_url}">Abrir painel de garantias</a></p>'
    )
    return EmailMessagePayload(
        to_email=to_email,
        subject=subject,
        text_body=text_body,
        html_body=html_body,
    )
