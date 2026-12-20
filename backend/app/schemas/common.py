from app.schemas.base import CamelModel


class PaginatedResponse[T](CamelModel):
    items: list[T]
    total: int
    limit: int
    offset: int
    has_more: bool
