"""Network utilities for trusted-proxy client IP extraction."""

import ipaddress

from fastapi import Request

from src.core.config import get_settings

type IPNetwork = ipaddress.IPv4Network | ipaddress.IPv6Network


def _parse_trusted_networks() -> tuple[IPNetwork, ...]:
    """Parse configured trusted proxy CIDRs, ignoring malformed entries."""
    networks: list[IPNetwork] = []
    for raw_cidr in get_settings().trusted_proxies:
        try:
            networks.append(ipaddress.ip_network(raw_cidr.strip(), strict=False))
        except ValueError:
            continue
    return tuple(networks)


def _is_trusted_proxy(remote_host: str) -> bool:
    """Return True if remote_host belongs to a configured trusted proxy CIDR."""
    try:
        remote_ip = ipaddress.ip_address(remote_host)
    except ValueError:
        return False
    return any(remote_ip in net for net in _parse_trusted_networks())


def extract_client_ip(request: Request) -> str | None:
    """Extract client IP, trusting X-Forwarded-For only from configured proxy CIDRs."""
    remote_host = request.client.host if request.client is not None else None
    if remote_host and _is_trusted_proxy(remote_host):
        forwarded = request.headers.get("x-forwarded-for")
        if forwarded:
            first_hop = forwarded.split(",")[0].strip()
            if first_hop:
                return first_hop
    return remote_host
