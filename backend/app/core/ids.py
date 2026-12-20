import uuid

# Fixed namespace for deterministic UUIDv5 derivation of ingested export rows.
# Changing this would change derived UUIDs on fresh imports; never modify once deployed.
IBA_EXPORT_NAMESPACE = uuid.UUID("c4f1d690-2b35-4d9a-9e84-7b1f0f7a9c12")


def export_uuid(entity: str, slug: str) -> uuid.UUID:
    """Derive a deterministic UUIDv5 for an exported entity row."""
    return uuid.uuid5(IBA_EXPORT_NAMESPACE, f"{entity}:{slug}")


def parse_uuid(value: str) -> uuid.UUID | None:
    """Return a UUID if `value` is a valid canonical UUID string, else None."""
    try:
        return uuid.UUID(value)
    except ValueError:
        return None
