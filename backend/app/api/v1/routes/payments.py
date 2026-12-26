from fastapi import APIRouter, Request

from app.api.deps import CurrentUser, DbSession
from app.core.ratelimit import limiter
from app.schemas.payment import PaymentConfigOut, PaymentRequestOut, SubmitPaymentRequest
from app.services.payments import get_payment_config, list_user_payments, submit_payment_request

router = APIRouter(prefix="/payments", tags=["payments"])


@router.get("/config", response_model=PaymentConfigOut)
async def payment_config() -> PaymentConfigOut:
    return get_payment_config()


@router.get("/mine", response_model=list[PaymentRequestOut])
async def my_payments(user: CurrentUser, db: DbSession) -> list[PaymentRequestOut]:
    return await list_user_payments(db, user)


@router.post("", response_model=PaymentRequestOut, status_code=201)
@limiter.limit("10/hour")
async def create_payment(
    request: Request,
    body: SubmitPaymentRequest,
    user: CurrentUser,
    db: DbSession,
) -> PaymentRequestOut:
    del request
    return await submit_payment_request(db, user, body)
